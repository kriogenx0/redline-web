// Turns a catalog car plus installed parts and tuning into the numbers the physics uses.
import { PARTS, TIRES } from '../data/parts.js';
import { clamp } from './math.js';

const RPM_TO_RAD = (Math.PI * 2) / 60;

export function defaultTune() {
  return { finalDrive: 1, brakeBias: 0, downforce: 1 };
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

export function buildSpec(car, parts = {}, tune = defaultTune()) {
  const eng = part(parts, 'engine');
  const exh = part(parts, 'exhaust');
  const tur = part(parts, 'turbo');
  const ecu = part(parts, 'ecu');
  const nos = part(parts, 'nitrous');
  const wt = part(parts, 'weight');
  const sus = part(parts, 'suspension');
  const tire = part(parts, 'tires');
  const box = part(parts, 'transmission');
  const diff = part(parts, 'diff');
  const dt = part(parts, 'drivetrain');
  const brk = part(parts, 'brakes');
  const aero = part(parts, 'aero');

  const stockBoost = car.aspiration === 'turbo' ? car.boost ?? 1 : 0;
  const addBoost = tur.boost ?? 0;
  const turbo = stockBoost > 0 || addBoost > 0;
  const spoolStart = car.aspiration === 'turbo' ? Math.max(1200, car.tqRpm - 600) : 2600;
  const spoolFull = (car.aspiration === 'turbo' ? car.tqRpm : 4200) + (tur.spool ?? 0);
  const powerMul = (eng.power ?? 1) * (exh.power ?? 1) * (ecu.power ?? 1);
  const redline = car.redline + (eng.rev ?? 0) + (ecu.rev ?? 0);

  let gears = car.gears.slice();
  if (box.close) {
    // Pull the ratios toward the top gear so the steps are smaller.
    const top = gears[gears.length - 1];
    gears = gears.map((g) => top + (g - top) * box.close);
  }
  const drive = dt.drive ?? car.drive;
  const mass = car.mass * (wt.mass ?? 1) + (dt.mass ?? 0);
  const tireKind = parts?.tires ? tire.tire : car.tire ?? 'street';
  const t = TIRES[tireKind];
  const lower = sus.lower ?? 0;

  return {
    id: car.id,
    car,
    mass,
    inertia: mass * (car.wheelbase * car.wheelbase) * 0.42,
    wheelbase: car.wheelbase,
    a: car.wheelbase * (1 - car.front), // cg to front axle
    b: car.wheelbase * car.front, // cg to rear axle
    track: car.track,
    cgHeight: Math.max(0.3, car.cgHeight - lower),
    radius: car.tireRadius,
    wheelInertia: 1.2 + car.tireRadius * 2,
    curve: torqueCurve(car),
    powerMul,
    stockBoost,
    maxBoost: stockBoost + addBoost,
    turbo,
    boostLag: car.aspiration === 'turbo' ? 0.25 + (tur.lag ?? 0) * 0.6 : tur.lag ?? 0.4,
    spoolStart,
    spoolFull,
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
    final: car.final * tune.finalDrive,
    reverse: car.gears[0] * 1.1,
    shiftTime: box.shift ?? (car.transmission === 'manual' ? 0.25 : 0.32),
    drive,
    frontShare: drive === 'FWD' ? 1 : drive === 'RWD' ? 0 : drive === '4WD' ? 0.5 : 0.4,
    lock: diff.lock ?? (car.lsd ? 0.35 : 0),
    tire: tireKind,
    tireGrip: t,
    gripMul: sus.grip ?? 1,
    looseMul: sus.loose ?? 1,
    rollStiff: sus.roll ?? 1,
    rollFront: 0.55,
    brakeTorque: mass * 9.81 * car.tireRadius * 1.25 * (brk.brake ?? 1),
    brakeBias: clamp(0.64 + (tune.brakeBias ?? 0), 0.4, 0.85),
    cd: car.cd * (aero.drag ?? 1),
    area: car.area,
    downforce: (aero.down ?? 0) * (tune.downforce ?? 1),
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
  return na * (1 + boost * 0.6) * spec.powerMul * throttle;
}

// Performance points: a rough single number for matching rivals.
export function performancePoints(spec) {
  const p = peakPower(spec).hp;
  const grip = spec.tireGrip.asphalt * spec.gripMul;
  const pw = p / (spec.mass / 1000);
  return Math.round(pw * 2.2 * grip + grip * 120 + spec.downforce * 25);
}
