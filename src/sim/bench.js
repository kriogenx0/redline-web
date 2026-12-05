// Physics test bench: standard manoeuvres run on the vehicle model with a robot driver and
// no driver aids. Used by the tests (test/physics.test.js) and by tools/physics-bench.mjs,
// which prints how each upgrade and tuning change moves the numbers.
import { Vehicle } from './vehicle.js';
import { SURFACES } from './track.js';
import { clamp, G } from './math.js';

const DT = 1 / 400;
const flat = (surface = 'asphalt') => ({ surfaceAt: () => SURFACES[surface] });

function bare(spec) {
  const v = new Vehicle(spec);
  Object.assign(v.assists, { abs: false, tcs: false, stability: false, autoShift: true });
  return v;
}

// Steering input that gives this road-wheel angle at the current speed.
const steerFor = (v, delta) => clamp((delta * (1 + Math.max(0, v.u) / 28)) / v.spec.maxSteer, -1, 1);

// Set the car rolling at speed in a gear that suits it.
function rolling(v, speed) {
  v.u = speed;
  for (const w of v.wheels) w.w = speed / v.spec.radius;
  const sp = v.spec;
  let g = 1;
  while (g < sp.gears.length && (speed / sp.radius) * sp.gears[g - 1] * sp.final * 9.549 > sp.redline * 0.82) g++;
  v.gear = g;
  v.pendingGear = g;
}

// Cruise control: throttle/brake to hold a speed.
function hold(v, target) {
  const e = target - v.u;
  return e > 0 ? { throttle: clamp(e * 0.6 + 0.12, 0, 1), brake: 0 } : { throttle: 0, brake: clamp(-e * 0.3, 0, 1) };
}

// Drive around a circle of radius R, counter-clockwise (left turn), speeding up slowly until
// the car can no longer hold the line. Returns the best steady lateral acceleration (g) and
// the front-minus-rear slip angle at the limit (deg; + = understeer).
export function skidpad(spec, { R = 45, surface = 'asphalt', ramp = 0.15 } = {}) {
  const v = bare(spec);
  const env = flat(surface);
  v.x = R;
  v.z = 0;
  // heading +z from (-R, 0): left = (cos yaw, -sin yaw) = (1, 0), so the centre is on our left
  v.x = -R;
  let speed = 8;
  rolling(v, speed);
  let best = 0;
  let balance = 0;
  let steerAt = [];
  let t = 0;
  let lost = 0;
  while (t < 120) {
    const d = Math.hypot(v.x, v.z);
    const err = d - R; // + = outside the line
    // heading error against the tangent (counter-clockwise around the origin)
    const tx = v.z / d;
    const tz = -v.x / d;
    const [fx, fz] = v.forward;
    const [lx, lz] = v.left;
    const head = Math.atan2(tx * lx + tz * lz, tx * fx + tz * fz); // + = the line bends to our left
    const kin = Math.atan(spec.wheelbase / R);
    const delta = kin + err * 0.06 + head * 0.9 - v.r * 0.02;
    const input = { ...hold(v, speed), steer: steerFor(v, delta) };
    v.step(DT, input, env);
    t += DT;
    speed += ramp * DT;
    const ay = (v.u * v.u) / R / G;
    if (Math.abs(err) < 1.5 && t > 4) {
      if (ay > best) {
        best = ay;
        const af = (Math.abs(v.wheels[0].alpha) + Math.abs(v.wheels[1].alpha)) / 2;
        const ar = (Math.abs(v.wheels[2].alpha) + Math.abs(v.wheels[3].alpha)) / 2;
        balance = (Math.atan(af) - Math.atan(ar)) * 57.3;
      }
      steerAt.push([ay, v.steer]);
      lost = 0;
    } else if (t > 4 && (lost += DT) > 1.5) break;
  }
  // understeer gradient: extra road-wheel steer per g between 0.3 g and 0.6 g (deg/g)
  const near = (g) => steerAt.reduce((a, p) => (Math.abs(p[0] - g) < Math.abs(a[0] - g) ? p : a), [99, 0]);
  const lo = near(0.3);
  const hi = near(0.6);
  const gradient = hi[0] < 50 && lo[0] < 50 ? ((hi[1] - lo[1]) * 57.3) / Math.max(0.05, hi[0] - lo[0]) : NaN;
  return { g: best, balance, gradient };
}

// Step steer at speed: how fast and how much the car yaws.
export function stepSteer(spec, { speed = 30, delta = 0.035 } = {}) {
  const v = bare(spec);
  const env = flat();
  rolling(v, speed);
  for (let i = 0; i < 400; i++) v.step(DT, { ...hold(v, speed), steer: 0 }, env);
  let t = 0;
  const trace = [];
  while (t < 3) {
    v.step(DT, { ...hold(v, speed), steer: steerFor(v, delta) }, env);
    t += DT;
    trace.push([t, v.r]);
  }
  const final = trace[trace.length - 1][1];
  const peak = Math.max(...trace.map((p) => p[1]));
  const t90 = trace.find((p) => p[1] >= final * 0.9)?.[0] ?? NaN;
  return { yawRate: final, t90, overshoot: peak / final - 1 };
}

// Full-throttle acceleration from rest.
export function accel(spec, { from = 0, to = 26.82, surface = 'asphalt', max = 40 } = {}) {
  const v = bare(spec);
  v.assists.tcs = true; // launch on traction control, like a magazine road test
  const env = flat(surface);
  if (from) rolling(v, from);
  let t = 0;
  while (v.u < to && t < max) {
    v.step(DT, { throttle: 1 }, env);
    t += DT;
  }
  return t;
}

// Straight-line stop from speed (m). With ABS by default, like a road test.
export function stop(spec, { from = 26.82, abs = true, surface = 'asphalt', v: car } = {}) {
  const v = car ?? bare(spec);
  v.assists.abs = abs;
  const env = flat(surface);
  if (!car) rolling(v, from);
  else {
    v.u = from;
    v.v = v.r = 0;
    for (const w of v.wheels) w.w = from / v.spec.radius;
  }
  const d0 = v.distance;
  let n = 0;
  while (v.u > 0.1 && n++ < 20000) v.step(DT, { brake: 1 }, env);
  return v.distance - d0;
}

// Repeated hard stops from high speed with a short cool-down: brake fade.
export function fade(spec, { from = 44.7, stops = 10, gap = 6 } = {}) {
  const v = bare(spec);
  v.assists.abs = true;
  const env = flat();
  const out = [];
  for (let k = 0; k < stops; k++) {
    out.push(stop(spec, { from, v }));
    rolling(v, from);
    for (let t = 0; t < gap; t += DT) v.step(DT, { ...hold(v, from), steer: 0 }, env);
  }
  return { first: out[0], last: out[out.length - 1], temp: Math.max(...v.brakeTemp) };
}

// Turbo response: time to 90% of the boost the engine will make, from 3,000 rpm in third.
export function spool(spec) {
  if (!spec.turbo) return NaN;
  const v = bare(spec);
  v.assists.autoShift = false;
  const sp = spec;
  const g = Math.min(3, sp.gears.length);
  const speed = (3000 / 9.549 / (sp.gears[g - 1] * sp.final)) * sp.radius;
  rolling(v, speed);
  v.gear = v.pendingGear = g;
  let t = 0;
  const env = flat();
  let best = 0;
  const trace = [];
  while (t < 6 && v.rpm < sp.redline * 0.95) {
    v.step(DT, { throttle: 1 }, env);
    t += DT;
    best = Math.max(best, v.boost);
    trace.push([t, v.boost]);
  }
  return trace.find((p) => p[1] >= sp.maxBoost * sp.boostSet * 0.9 * 0.9)?.[0] ?? NaN;
}

// Top speed on the flat (m/s).
export function topSpeed(spec) {
  const v = bare(spec);
  const env = flat();
  rolling(v, 30);
  let t = 0;
  let last = 0;
  while (t < 240) {
    for (let i = 0; i < 400; i++) v.step(DT, { throttle: 1 }, env);
    t += 1;
    if (Math.abs(v.u - last) < 0.004) break;
    last = v.u;
  }
  return v.u;
}

// Power out of a slow corner: full throttle on a tight radius in second gear. Returns the
// speed gained in 2 s (m/s) and how much faster the inside driven wheel spins than the
// outside one (m/s).
export function cornerExit(spec, { R = 25 } = {}) {
  const v = bare(spec);
  v.assists.autoShift = false;
  const env = flat();
  v.x = -R;
  const speed = Math.sqrt(0.55 * G * R);
  rolling(v, speed);
  v.gear = v.pendingGear = 2;
  let t = 0;
  let inside = 0;
  let n = 0;
  const u0 = speed;
  let yawGain = 0;
  while (t < 2) {
    const d = Math.hypot(v.x, v.z);
    const err = d - R;
    const tx = v.z / d;
    const tz = -v.x / d;
    const [fx, fz] = v.forward;
    const [lx, lz] = v.left;
    const head = Math.atan2(tx * lx + tz * lz, tx * fx + tz * fz);
    const delta = Math.atan(spec.wheelbase / R) + err * 0.06 + head * 0.9;
    v.step(DT, { throttle: t < 0.6 ? 0.25 : 1, steer: steerFor(v, delta) }, env);
    t += DT;
    if (t > 0.6) {
      const rear = spec.frontShare < 1;
      const [a, b] = rear ? [2, 3] : [0, 1];
      inside += (v.wheels[a].w - v.wheels[b].w) * spec.radius;
      yawGain = Math.max(yawGain, Math.atan2(v.v, Math.abs(v.u)) * 57.3);
      n++;
    }
  }
  return { gain: v.u - u0, inside: inside / n, slipAngle: yawGain };
}

// Every manoeuvre for one spec.
export function report(spec) {
  const pad = skidpad(spec);
  const step = stepSteer(spec);
  const ex = cornerExit(spec);
  const fd = fade(spec);
  return {
    zeroTo60: accel(spec),
    stop60: stop(spec),
    lateralG: pad.g,
    balance: pad.balance,
    usGradient: pad.gradient,
    kerbG: skidpad(spec, { surface: 'kerb' }).g,
    gravelG: skidpad(spec, { surface: 'gravel' }).g,
    yawT90: step.t90,
    yawOvershoot: step.overshoot,
    exitGain: ex.gain,
    insideSpin: ex.inside,
    fadeFirst: fd.first,
    fadeLast: fd.last,
    brakeTemp: fd.temp,
    spool: spool(spec),
    top: topSpeed(spec),
  };
}
