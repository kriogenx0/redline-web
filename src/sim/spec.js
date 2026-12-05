// Turns a catalog car plus installed parts and tuning into the numbers the physics uses.
import { PARTS, TIRES } from '../data/parts.js';
import { chassisFor } from '../data/chassis.js';
import { resolveTune, tireKindFor, driveFor, diffFor, gearsFor } from './tuning.js';
import { clamp } from './math.js';

const RPM_TO_RAD = (Math.PI * 2) / 60;

// A fresh tune stores nothing: every setting uses the stock value (see tuning.js).
export function defaultTune() {
  return {};
}

function part(parts, cat) {
  return PARTS[cat].levels[parts?.[cat] ?? 0] ?? PARTS[cat].levels[0];
}

// Build a smooth torque curve from published peak figures.
export function torqueCurve(car) {
  const hpW = car.hp * 745.7;
  const tAtHp = hpW / (car.hpRpm * RPM_TO_RAD);
  const peak = Math.max(car.tq, tAtHp);
  const pts = [
    [0, peak * 0.45],
    [car.idle, peak * 0.62],
    [Math.min(car.tqRpm, car.hpRpm - 200), peak],
  ];
  // Turbo engines hold a plateau between peak torque and peak power.
  if (car.aspiration === 'turbo' && car.tqRpm < car.hpRpm - 1500) {
    // hold peak torque until it meets the power curve
    const meet = (hpW / peak) / RPM_TO_RAD;
    pts.push([Math.min(car.hpRpm - 1200, meet * 0.97), peak * 0.99]);
  }
  pts.push([car.hpRpm, tAtHp]);
  pts.push([car.redline + 1200, tAtHp * 0.62]);
  pts.sort((a, b) => a[0] - b[0]);
  return pts;
}

export function sampleCurve(pts, rpm) {
  if (rpm <= pts[0][0]) return pts[0][1];
  for (let i = 1; i < pts.length; i++) {
    if (rpm <= pts[i][0]) {
      const [x0, y0] = pts[i - 1];
      const [x1, y1] = pts[i];
      const t = (rpm - x0) / (x1 - x0);
      const s = t * t * (3 - 2 * t);
      return y0 + (y1 - y0) * (0.35 * t + 0.65 * s);
    }
  }
  return pts[pts.length - 1][1];
}

export const smoothstep = (a, b, x) => {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};

// Rotating and unsprung mass of one stock wheel and tire, from the car's size.
function stockWheel(car) {
  const tireW = car.dims?.tireW ?? 0.215;
  const wheelTire = 14 + car.tireRadius * 22 + (tireW - 0.2) * 40; // rim + tire, kg
  return { wheelTire, hub: 14 + car.mass * 0.008 }; // hub, upright, brake and half the links
}

// Every number the physics uses, from the catalog car, fitted parts, tuning and wheels.
// See src/sim/vehicle.js for how each one is used.
export function buildSpec(car, parts = {}, tune = defaultTune(), wheels = null) {
  const eng = part(parts, 'engine');
  const exh = part(parts, 'exhaust');
  const tur = part(parts, 'turbo');
  const ecu = part(parts, 'ecu');
  const nos = part(parts, 'nitrous');
  const wt = part(parts, 'weight');
  const sus = part(parts, 'suspension');
  const box = part(parts, 'transmission');
  const dtr = part(parts, 'drivetrain');
  const brk = part(parts, 'brakes');
  const aero = part(parts, 'aero');
  const t = resolveTune(car, parts, tune);
  const ch = chassisFor(car);

  // --- engine and turbo ---
  const stockBoost = car.aspiration === 'turbo' ? car.boost ?? 1 : 0;
  const addBoost = tur.boost ?? 0;
  const turbo = stockBoost > 0 || addBoost > 0;
  const spoolStart = car.aspiration === 'turbo' ? Math.max(1200, car.tqRpm - 600) : 2600;
  const spoolFull = (car.aspiration === 'turbo' ? car.tqRpm : 4200) + (tur.spool ?? 0);
  const powerMul = (eng.power ?? 1) * (exh.power ?? 1) * (ecu.power ?? 1);
  const redline = car.redline + (eng.rev ?? 0) + (ecu.rev ?? 0);
  const maxBoost = (stockBoost + addBoost) * (1 + (turbo ? ecu.boostTrim ?? 0 : 0));

  // --- gearbox ---
  const gears = gearsFor(car, parts).map((g, i) => t[`gear${i + 1}`] ?? g);

  // --- mass and balance ---
  const drive = driveFor(car, parts);
  const ballast = t.ballast ?? 0;
  const massMul = wt.mass ?? 1;
  const bodyMass = car.mass * massMul + (dtr.mass ?? 0) + 4 * (wheels?.mass ?? 0);
  const mass = bodyMass + ballast;
  // front weight share: ballast sits between the axles, -1 rear axle .. +1 front axle
  const front = (bodyMass * car.front + ballast * (0.5 + (t.ballastPos ?? 0) * 0.45)) / mass;
  const rideF = (t.rideF ?? 0) / 1000;
  const rideR = (t.rideR ?? 0) / 1000;
  const lower = (sus.lower ?? 0) - (rideF + rideR) / 2;
  const cgHeight = Math.max(0.28, (car.cgHeight * bodyMass - (wt.cgDrop ?? 0) * bodyMass + 0.22 * ballast) / mass - lower);

  // --- wheels and unsprung mass ---
  const sw = stockWheel(car);
  const wheelTire = Math.max(8, sw.wheelTire + (wheels?.mass ?? 0));
  const unsprungF = wheelTire + sw.hub + (brk.unsprung ?? 0);
  const unsprungR = wheelTire + sw.hub * 0.9;
  const sprung = mass - 2 * (unsprungF + unsprungR);
  const L = car.wheelbase;

  // --- tires ---
  const tireKind = tireKindFor(car, parts);
  const tc = TIRES[tireKind];
  const tireW = car.dims?.tireW ?? 0.215;

  // --- springs, dampers and anti-roll bars (all as rates at the wheel) ---
  const hzMul = sus.hz ?? 1;
  const cornerF = (sprung * front) / 2;
  const cornerR = (sprung * (1 - front)) / 2;
  const w2 = (hz) => (2 * Math.PI * hz) ** 2;
  const kF = w2(ch.hz[0] * hzMul) * cornerF * (t.springF ?? 1);
  const kR = w2(ch.hz[1] * hzMul) * cornerR * (t.springR ?? 1);
  const [zb, zr] = sus.damp ?? [0.25, 0.4]; // share of critical damping, bump / rebound
  const crit = (k, m) => 2 * Math.sqrt(k * m);
  const springRoll = ((kF + kR) * car.track * car.track) / 2;
  const arbTotal = ch.arb * (sus.arb ?? 1) * springRoll; // Nm/rad
  const arbF = (arbTotal * ch.arbF * (t.arbF ?? 1)) / (car.track * car.track);
  const arbR = (arbTotal * (1 - ch.arbF) * (t.arbR ?? 1)) / (car.track * car.track);
  const travel = ch.travel * (sus.travel ?? 1);

  // --- aero ---
  const clF = (ch.lift[0] + (aero.clF ?? 0) * (aero.clF ? t.aeroF ?? 1 : 1));
  const clR = (ch.lift[1] + (aero.clR ?? 0) * (aero.clR ? t.aeroR ?? 1 : 1));
  const downforce = Math.max(0, -(clF + clR));

  // --- diff ---
  const dsp = diffFor(car, parts);
  const diff = { type: dsp.type, preload: t.lsdPreload ?? dsp.preload, accel: t.lsdAccel ?? dsp.accel, decel: t.lsdDecel ?? dsp.decel };

  const tireGrip = tc;
  return {
    id: car.id,
    car,
    mass,
    sprung,
    front,
    inertia: (bodyMass * Math.pow(massMul, 0.3) + ballast * 0.4) * L * L * 0.42,
    pitchInertia: sprung * L * L * 0.2,
    rollInertia: sprung * car.track * car.track * 0.2,
    wheelbase: L,
    a: L * (1 - front), // cg to front axle
    b: L * front, // cg to rear axle
    track: car.track,
    cgHeight,
    radius: car.tireRadius,
    wheelInertia: wheelTire * car.tireRadius * car.tireRadius * 0.62 + 0.15,
    unsprung: [unsprungF, unsprungR],
    curve: torqueCurve(car),
    powerMul,
    top: (eng.top ?? 0) + (exh.top ?? 0),
    low: (eng.low ?? 0) + (exh.low ?? 0),
    stockBoost,
    maxBoost,
    boostSet: t.boost ?? 1,
    turbo,
    boostLag: (car.aspiration === 'turbo' ? 0.25 + (tur.lag ?? 0) * 0.6 : tur.lag ?? 0.4) * (1 - (exh.spoolGain ?? 0)),
    spoolStart,
    spoolFull,
    throttleRate: 9 * (ecu.throttle ?? 1) / (eng.inertia ?? 1),
    nos: nos.nos ? nos.nos * 1000 : 0, // extra watts... see engine
    nosBottle: nos.bottle ?? 0,
    idle: car.idle,
    redline,
    limiter: redline + 150,
    engineInertia: 0.18 * (eng.inertia ?? 1),
    engineBrake: 0.12,
    cyl: car.cyl,
    loud: exh.loud ?? 0,
    gears,
    final: car.final * (t.finalDrive ?? 1),
    reverse: car.gears[0] * 1.1,
    shiftTime: box.shift ?? (car.transmission === 'manual' ? 0.25 : 0.32),
    drive,
    frontShare: drive === 'FWD' ? 1 : drive === 'RWD' ? 0 : drive === '4WD' ? 0.5 : t.split ?? 0.4,
    centerLock: drive === 'AWD' ? 45 : 0,
    diff,
    lock: diff.accel, // kept for older callers
    tire: tireKind,
    tireGrip,
    tireWidth: tireW,
    fzNominal: 4100 * (tireW / 0.225) * (car.tireRadius / 0.32),
    press: [t.pressF - tc.psi, t.pressR - tc.psi], // psi from the recommended hot pressure
    gripMul: 1,
    looseMul: 1,
    // suspension
    springK: [kF, kR],
    damp: { bump: [crit(kF, cornerF) * zb * (t.bumpF ?? 1), crit(kR, cornerR) * zb * (t.bumpR ?? 1)], rebound: [crit(kF, cornerF) * zr * (t.reboundF ?? 1), crit(kR, cornerR) * zr * (t.reboundR ?? 1)], knee: sus.knee ?? 0.12 },
    arbK: [arbF, arbR],
    travel: [Math.max(0.02, travel - (sus.lower ?? 0) * 0.6 + rideF * 0.8), Math.max(0.02, travel - (sus.lower ?? 0) * 0.6 + rideR * 0.8)],
    rideOffset: [rideF - (sus.lower ?? 0), rideR - (sus.lower ?? 0)],
    camber: [t.camberF ?? ch.camber[0], t.camberR ?? ch.camber[1]],
    camberGain: [ch.front.camberGain, ch.rear.camberGain],
    toe: [t.toeF ?? ch.toe[0], t.toeR ?? ch.toe[1]],
    rollCentre: [ch.front.rc - (sus.lower ?? 0) * 0.5 + rideF, ch.rear.rc - (sus.lower ?? 0) * 0.5 + rideR],
    antiDive: ch.front.antiDive,
    antiSquat: ch.rear.antiSquat,
    layout: [ch.f, ch.r],
    rollStiff: ((kF + kR) * car.track * car.track) / 2 + (arbF + arbR) * car.track * car.track,
    rollFront: (kF * car.track * car.track / 2 + arbF * car.track * car.track) / (((kF + kR) * car.track * car.track) / 2 + (arbF + arbR) * car.track * car.track),
    // brakes
    brakeTorque: mass * 9.81 * car.tireRadius * 1.25 * (brk.brake ?? 1) * (t.brakeForce ?? 1),
    brakeBias: clamp(0.64 + (t.brakeBias ?? 0), 0.4, 0.85),
    brakeHeat: [3600 * (brk.heatMass ?? 1) * (mass / 1400), 2400 * (brk.heatMass ?? 1) * (mass / 1400)], // J/K per axle
    brakeFade: brk.fade ?? 520,
    // aero
    cd: car.cd * (aero.drag ?? 1) + 0.045 * downforce,
    area: car.area,
    clF,
    clR,
    downforce,
    maxSteer: 0.62 - Math.min(0.2, car.wheelbase * 0.03),
  };
}

// Peak power in hp at the crank with full boost, for display.
export function peakPower(spec) {
  let best = 0;
  let bestRpm = 0;
  for (let rpm = 1000; rpm <= spec.redline; rpm += 50) {
    const t = engineTorque(spec, rpm, 1, spec.maxBoost * smoothstep(spec.spoolStart, spec.spoolFull, rpm));
    const p = (t * rpm * RPM_TO_RAD) / 745.7;
    if (p > best) {
      best = p;
      bestRpm = rpm;
    }
  }
  return { hp: best, rpm: bestRpm };
}

// Torque at the crank for a given rpm, throttle and current boost (bar).
export function engineTorque(spec, rpm, throttle, boost) {
  const base = sampleCurve(spec.curve, rpm);
  // The catalog curve already includes stock boost; strip it to get the naturally aspirated base.
  const stockAtRpm = spec.stockBoost * smoothstep(spec.spoolStart, spec.spoolFull, rpm);
  const na = base / (1 + stockAtRpm * 0.6);
  // Cams, ports and exhaust move torque up the rev range: a gain toward peak power and
  // beyond, a loss low down.
  const x = clamp((rpm - spec.idle) / Math.max(500, spec.redline - spec.idle), 0, 1.2);
  const shape = 1 + (spec.top ?? 0) * (x * x - 0.55) - (spec.low ?? 0) * Math.max(0, 1 - x * 1.6);
  return na * (1 + boost * 0.6) * spec.powerMul * shape * throttle;
}

// Performance points: a rough single number for matching rivals.
export function performancePoints(spec) {
  const p = peakPower(spec).hp;
  const grip = spec.tireGrip.asphalt * spec.gripMul;
  const pw = p / (spec.mass / 1000);
  return Math.round(pw * 2.2 * grip + grip * 120 + spec.downforce * 25);
}
