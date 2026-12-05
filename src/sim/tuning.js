// The tuning sheet: every setting the player can change in the garage, which parts unlock it,
// its range and stock value. buildSpec (spec.js) turns the values into physics parameters;
// the garage Tuning tab draws one slider per control.
//
// A saved tune only stores the settings the player moved. Anything missing uses the stock
// value for the car and its current parts, so changing parts never leaves stale numbers.
import { PARTS, TIRES } from '../data/parts.js';
import { chassisFor } from '../data/chassis.js';
import { clamp } from './math.js';

const lvl = (parts, cat) => PARTS[cat].levels[parts?.[cat] ?? 0] ?? PARTS[cat].levels[0];
const pct = (v) => `${Math.round(v * 100)}%`;
const sgn = (v, d = 1) => `${v > 0 ? '+' : ''}${v.toFixed(d)}`;

export function tireKindFor(car, parts) {
  return parts?.tires ? lvl(parts, 'tires').tire : car.tire ?? 'street';
}

// Drive layout after parts.
export function driveFor(car, parts) {
  return lvl(parts, 'drivetrain').drive ?? car.drive;
}

// Stock LSD for the car (or the fitted aftermarket one).
export function diffFor(car, parts) {
  const d = lvl(parts, 'diff');
  if (d.lsd) return { type: 'clutch', ...d.lsd, tune: d.lsdTune ?? [] };
  return car.lsd ? { type: 'viscous', preload: 25, accel: 0, decel: 0, tune: [] } : { type: 'open', preload: 8, accel: 0, decel: 0, tune: [] };
}

export function gearsFor(car, parts) {
  const box = lvl(parts, 'transmission');
  let gears = car.gears.slice();
  if (box.close) {
    // pull the ratios toward top gear so the steps are smaller
    const top = gears[gears.length - 1];
    gears = gears.map((g) => top + (g - top) * box.close);
  }
  return gears;
}

// Every control, grouped for the Tuning tab. Returns [{ id, label, note?, controls: [...] }].
// control: { key, label, min, max, step, def, fmt(v), tip }
export function tuneSchema(car, parts = {}) {
  const ch = chassisFor(car);
  const sus = lvl(parts, 'suspension');
  const adj = new Set(sus.adjust ?? []);
  const tk = tireKindFor(car, parts);
  const tire = TIRES[tk];
  const drive = driveFor(car, parts);
  const diff = diffFor(car, parts);
  const tur = lvl(parts, 'turbo');
  const aero = lvl(parts, 'aero');
  const box = lvl(parts, 'transmission');
  const wt = lvl(parts, 'weight');
  const turbo = car.aspiration === 'turbo' || (tur.boost ?? 0) > 0;
  const groups = [];

  groups.push({
    id: 'tires', label: `Tires (${tire.label})`, controls: [
      { key: 'pressF', label: 'Pressure front', min: tire.psi - 8, max: tire.psi + 6, step: 0.5, def: tire.psi, fmt: (v) => `${v.toFixed(1)} psi`, tip: 'Higher: sharper response and less heat, but a smaller contact patch. Lower: more give, more heat.' },
      { key: 'pressR', label: 'Pressure rear', min: tire.psi - 8, max: tire.psi + 6, step: 0.5, def: tire.psi, fmt: (v) => `${v.toFixed(1)} psi`, tip: 'Hot pressures rise with tire temperature; best grip is at the recommended hot pressure.' },
    ],
  });

  const camberRange = sus.camberRange ?? (adj.has('align') ? 1 : 0.5);
  const camber = (i, axle) => {
    const stock = ch.camber[i];
    const fixed = (axle === 'rear' ? ch.r : ch.f) === 'liveaxle';
    if (fixed) return null;
    const lo = sus.camberRange ? -sus.camberRange : stock - camberRange;
    const hi = sus.camberRange ? 0.5 : Math.min(0.5, stock + camberRange);
    return { key: i ? 'camberR' : 'camberF', label: `Camber ${axle}`, min: lo, max: hi, step: 0.1, def: stock, fmt: (v) => `${v.toFixed(1)}°`, tip: 'Negative camber keeps the loaded outside tire flat in corners. Too much costs braking and traction in a straight line.' };
  };
  groups.push({
    id: 'align', label: 'Alignment', note: adj.has('align') ? '' : 'Fit sport springs or coilovers for more camber range.', controls: [
      camber(0, 'front'),
      camber(1, 'rear'),
      { key: 'toeF', label: 'Toe front', min: -0.6, max: 0.4, step: 0.05, def: ch.toe[0], fmt: (v) => `${v > 0 ? 'in ' : v < 0 ? 'out ' : ''}${Math.abs(v).toFixed(2)}°`, tip: 'Toe-out sharpens turn-in; toe-in calms the front. Any toe scrubs speed and heats the tires.' },
      { key: 'toeR', label: 'Toe rear', min: -0.3, max: 0.6, step: 0.05, def: ch.toe[1], fmt: (v) => `${v > 0 ? 'in ' : v < 0 ? 'out ' : ''}${Math.abs(v).toFixed(2)}°`, tip: 'Rear toe-in makes the car stable under power and braking; toe-out makes it rotate (and snap).' },
    ].filter(Boolean),
  });

  if (adj.size > 1) {
    const ride = sus.lower < 0 ? [-30, 50] : adj.has('springs') ? [-40, 30] : [-20, 10];
    const c = [
      { key: 'rideF', label: 'Ride height front', min: ride[0], max: ride[1], step: 1, def: 0, fmt: (v) => `${sgn(v, 0)} mm`, tip: 'Lower: lower centre of gravity and more downforce, but less bump travel before the bump stops.' },
      { key: 'rideR', label: 'Ride height rear', min: ride[0], max: ride[1], step: 1, def: 0, fmt: (v) => `${sgn(v, 0)} mm`, tip: 'Rear higher than front (rake) shifts aero grip forward.' },
    ];
    if (adj.has('springs')) {
      c.push({ key: 'springF', label: 'Springs front', min: 0.6, max: 1.8, step: 0.05, def: 1, fmt: pct, tip: 'Stiffer: less roll and dive, quicker response, but the tire skips over bumps.' });
      c.push({ key: 'springR', label: 'Springs rear', min: 0.6, max: 1.8, step: 0.05, def: 1, fmt: pct, tip: 'A stiffer end takes more of the load transfer and loses grip first.' });
    }
    if (adj.has('dampers')) {
      c.push({ key: 'bumpF', label: 'Bump damping front', min: 0.5, max: 2, step: 0.05, def: 1, fmt: pct, tip: 'How fast the front compresses: more = quicker turn-in, harsher over kerbs.' });
      c.push({ key: 'bumpR', label: 'Bump damping rear', min: 0.5, max: 2, step: 0.05, def: 1, fmt: pct, tip: 'Firm rear bump limits squat under power.' });
      c.push({ key: 'reboundF', label: 'Rebound damping front', min: 0.5, max: 2, step: 0.05, def: 1, fmt: pct, tip: 'How fast the front extends: more holds the nose down on corner entry.' });
      c.push({ key: 'reboundR', label: 'Rebound damping rear', min: 0.5, max: 2, step: 0.05, def: 1, fmt: pct, tip: 'Too much rebound lets a wheel hang in the air after a bump.' });
    }
    if (adj.has('arb')) {
      c.push({ key: 'arbF', label: 'Anti-roll bar front', min: 0, max: 2.5, step: 0.05, def: 1, fmt: pct, tip: 'Stiffer front bar: less roll, more understeer.' });
      c.push({ key: 'arbR', label: 'Anti-roll bar rear', min: 0, max: 2.5, step: 0.05, def: 1, fmt: pct, tip: 'Stiffer rear bar: the car rotates more (oversteer). On FWD it unloads the inside front less, so traction improves.' });
    }
    groups.push({ id: 'suspension', label: 'Suspension', controls: c });
  } else groups.push({ id: 'suspension', label: 'Suspension', note: 'Fit sport springs, coilovers or rally suspension to adjust ride height, springs, dampers and anti-roll bars.', controls: [] });

  const gears = gearsFor(car, parts);
  const gc = [{ key: 'finalDrive', label: 'Final drive', min: 0.8, max: 1.25, step: 0.01, def: 1, fmt: (v) => `${(car.final * v).toFixed(2)} (${v.toFixed(2)}x)`, tip: 'Shorter (higher number): harder acceleration, lower top speed.' }];
  if (box.gearTune) {
    gears.forEach((g, i) => gc.push({ key: `gear${i + 1}`, label: `Gear ${i + 1}`, min: +(g * 0.7).toFixed(2), max: +(g * 1.3).toFixed(2), step: 0.01, def: +g.toFixed(3), fmt: (v) => v.toFixed(2), tip: i ? 'Close the gap to the next gear to keep the engine in its power band.' : 'A shorter first gear launches harder but may spin the tires.' }));
  }
  groups.push({ id: 'gearbox', label: 'Gearbox', note: box.gearTune ? '' : 'The sequential race gearbox lets you set every ratio.', controls: gc });

  const dc = [];
  if (diff.tune.includes('preload')) dc.push({ key: 'lsdPreload', label: 'LSD initial torque', min: 0, max: 300, step: 5, def: diff.preload, fmt: (v) => `${Math.round(v)} Nm`, tip: 'Lock with no throttle or brake: more is stable but resists turning in.' });
  if (diff.tune.includes('accel')) dc.push({ key: 'lsdAccel', label: 'LSD acceleration lock', min: 0, max: 0.9, step: 0.05, def: diff.accel, fmt: pct, tip: 'Under power: more lock = better traction out of corners; on RWD, more power oversteer; on FWD, more pull in the wheel.' });
  if (diff.tune.includes('decel')) dc.push({ key: 'lsdDecel', label: 'LSD braking lock', min: 0, max: 0.9, step: 0.05, def: diff.decel, fmt: pct, tip: 'Off throttle: more lock = stable on entry, but more understeer.' });
  if (drive === 'AWD') dc.push({ key: 'split', label: 'Torque to the front', min: 0.1, max: 0.6, step: 0.01, def: car.drive === 'AWD' ? 0.4 : 0.35, fmt: pct, tip: 'Less to the front: the AWD car rotates more on power like a RWD car.' });
  groups.push({ id: 'diff', label: 'Differential', note: dc.length ? '' : `${diff.type === 'open' ? 'Open differential' : 'Factory limited slip'}: fit an aftermarket LSD to adjust it.`, controls: dc });

  groups.push({
    id: 'brakes', label: 'Brakes', controls: [
      { key: 'brakeBias', label: 'Brake bias (front)', min: -0.15, max: 0.15, step: 0.01, def: 0, fmt: (v) => `${Math.round((0.64 + v) * 100)}%`, tip: 'More front: stable but long stops and understeer on entry. More rear: the car rotates under braking.' },
      { key: 'brakeForce', label: 'Brake pressure', min: 0.7, max: 1.15, step: 0.01, def: 1, fmt: pct, tip: 'Less pressure makes it harder to lock the wheels without ABS.' },
    ],
  });

  const ac = [];
  if (aero.clF) {
    ac.push({ key: 'aeroF', label: 'Downforce front', min: 0.3, max: 1.5, step: 0.05, def: 1, fmt: pct, tip: 'More front downforce: more turn-in grip at speed.' });
    ac.push({ key: 'aeroR', label: 'Downforce rear', min: 0.3, max: 1.5, step: 0.05, def: 1, fmt: pct, tip: 'More rear downforce: stable at speed, but more drag.' });
  }
  groups.push({ id: 'aero', label: 'Aero', note: ac.length ? '' : 'Fit an aero kit to adjust front and rear downforce.', controls: ac });

  if (turbo) groups.push({ id: 'turbo', label: 'Turbo', controls: [{ key: 'boost', label: 'Boost', min: 0.5, max: 1, step: 0.01, def: 1, fmt: pct, tip: 'Lower boost: less power, easier to put down.' }] });

  if (wt.ballast) {
    groups.push({
      id: 'ballast', label: 'Ballast', controls: [
        { key: 'ballast', label: 'Ballast', min: 0, max: 150, step: 5, def: 0, fmt: (v) => `${Math.round(v)} kg`, tip: 'Low-mounted weight: slower, but you can move the balance.' },
        { key: 'ballastPos', label: 'Ballast position', min: -1, max: 1, step: 0.05, def: 0, fmt: (v) => (Math.abs(v) < 0.03 ? 'middle' : v > 0 ? `front ${Math.round(v * 100)}%` : `rear ${Math.round(-v * 100)}%`), tip: 'Forward adds front grip under braking and understeer; rearward adds traction.' },
      ],
    });
  }
  return groups;
}

// Resolve every tune value (stored or stock) and clamp to its range.
export function resolveTune(car, parts, tune = {}) {
  const out = {};
  for (const g of tuneSchema(car, parts)) {
    for (const c of g.controls) {
      let v = tune?.[c.key];
      // older saves had one downforce slider for both ends
      if (v == null && (c.key === 'aeroF' || c.key === 'aeroR')) v = tune?.downforce;
      out[c.key] = clamp(v ?? c.def, Math.min(c.min, c.def), Math.max(c.max, c.def));
    }
  }
  return out;
}
