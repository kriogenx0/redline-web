// Every upgrade and tuning setting must change how the car drives, in the direction a real
// car would. These run the physics bench's manoeuvres (src/sim/bench.js).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { carById } from '../src/data/cars.js';
import { buildSpec } from '../src/sim/spec.js';
import { tuneSchema, resolveTune } from '../src/sim/tuning.js';
import { Vehicle } from '../src/sim/vehicle.js';
import { SURFACES } from '../src/sim/track.js';
import { PARTS } from '../src/data/parts.js';
import * as B from '../src/sim/bench.js';

const spec = (id, parts = {}, tune = {}, wheels) => buildSpec(carById(id), parts, tune, wheels);
const flat = { surfaceAt: () => SURFACES.asphalt };

test('ride model: loads add up to the weight and move under braking, cornering and downforce', () => {
  const sp = spec('m3-e46-2003', { aero: 2 });
  const v = new Vehicle(sp);
  v.u = 40;
  for (const w of v.wheels) w.w = 40 / sp.radius;
  v.gear = 5;
  for (let i = 0; i < 1200; i++) v.step(1 / 400, { throttle: 0.55 }, flat);
  const sum = v.wheels.reduce((a, w) => a + w.fz, 0);
  assert.ok(Math.abs(sum - (sp.mass * 9.81 + v.downforce)) / sum < 0.03, `loads ${sum} vs ${sp.mass * 9.81 + v.downforce}`);
  assert.ok(v.wheels[0].comp > 0.002, 'downforce compresses the springs');
  const front0 = v.wheels[0].fz + v.wheels[1].fz;
  for (let i = 0; i < 300; i++) v.step(1 / 400, { brake: 0.8 }, flat);
  assert.ok(v.wheels[0].fz + v.wheels[1].fz > front0 * 1.25, 'weight moves forward under braking');
  assert.ok(v.pitch > 0.005, 'the nose dives');
  for (let i = 0; i < 1200; i++) v.step(1 / 400, { throttle: 0.5, steer: 0.3 }, flat);
  assert.ok(v.wheels[1].fz > v.wheels[0].fz * 1.6, 'the outside tire takes the load in a left turn');
  assert.ok(v.roll > 0.005, 'the body rolls');
});

test('anti-roll bars move the balance: front bar = understeer, rear bar = oversteer', () => {
  const base = { suspension: 2 };
  const soft = B.stepSteer(spec('s2000-ap2-2006', base));
  const front = B.stepSteer(spec('s2000-ap2-2006', base, { arbF: 2.2 }));
  const rear = B.stepSteer(spec('s2000-ap2-2006', base, { arbR: 2.2 }));
  assert.ok(front.yawRate < soft.yawRate * 0.97, `front bar ${front.yawRate} vs ${soft.yawRate}`);
  assert.ok(rear.yawRate > soft.yawRate * 1.05, `rear bar ${rear.yawRate} vs ${soft.yawRate}`);
});

test('negative camber adds cornering grip up to a point and costs braking', () => {
  const g = (c) => B.skidpad(spec('s2000-ap2-2006', { suspension: 2 }, { camberF: c, camberR: c })).g;
  const zero = g(0);
  const good = g(-2.5);
  const lots = g(-5);
  assert.ok(good > zero * 1.01, `-2.5 ${good} vs 0 ${zero}`);
  assert.ok(lots < good, `-5 ${lots} vs -2.5 ${good}`);
  const stop = (c) => B.stop(spec('s2000-ap2-2006', { suspension: 2 }, { camberF: c, camberR: c }));
  assert.ok(stop(-5) > stop(0) + 0.5);
});

test('tire pressure away from the recommended pressure costs grip; compounds rank', () => {
  const tc = spec('m3-e46-2003').tireGrip;
  const g = (p) => B.skidpad(spec('m3-e46-2003', {}, { pressF: p, pressR: p })).g;
  const ok = g(tc.psi);
  assert.ok(g(tc.psi - 7) < ok * 0.97);
  assert.ok(g(tc.psi + 6) < ok * 0.995);
  const street = B.skidpad(spec('m3-e46-2003', { tires: 1 })).g;
  const slick = B.skidpad(spec('m3-e46-2003', { tires: 3 })).g;
  assert.ok(slick > street * 1.12, `slick ${slick} street ${street}`);
});

test('a clutch LSD stops the inside wheel spinning and drives harder out of a corner', () => {
  const open = B.cornerExit(spec('ae86-trueno-1986'));
  const lsd = B.cornerExit(spec('ae86-trueno-1986', { diff: 2 }));
  assert.ok(open.inside > 1, `open diff inside spin ${open.inside}`);
  assert.ok(lsd.inside < open.inside * 0.2);
  assert.ok(lsd.gain > open.gain);
  assert.ok(lsd.slipAngle > open.slipAngle, 'locked rear pushes the tail out under power');
});

test('weight reduction: quicker, and more grip per kilo; ballast moves the balance', () => {
  assert.ok(B.accel(spec('m3-e46-2003', { weight: 3 })) < B.accel(spec('m3-e46-2003')) - 0.2);
  assert.ok(B.skidpad(spec('m3-e46-2003', { weight: 3 })).g > B.skidpad(spec('m3-e46-2003')).g);
  const front = B.skidpad(spec('m3-e46-2003', { weight: 3 }, { ballast: 150, ballastPos: 1 }));
  const rear = B.skidpad(spec('m3-e46-2003', { weight: 3 }, { ballast: 150, ballastPos: -1 }));
  assert.ok(front.balance > rear.balance, 'ballast up front = more understeer');
});

test('aero: more grip at speed, less top speed; lower ride height adds downforce', () => {
  const stock = spec('m3-e46-2003');
  const kit = spec('m3-e46-2003', { aero: 2 });
  assert.ok(B.skidpad(kit, { R: 220, ramp: 0.4 }).g > B.skidpad(stock, { R: 220, ramp: 0.4 }).g * 1.05);
  assert.ok(B.topSpeed(kit) < B.topSpeed(stock) - 2);
  const v = (s) => {
    const c = new Vehicle(s);
    c.u = 60;
    c.step(1 / 400, { throttle: 0.5 }, flat);
    return c.downforce;
  };
  assert.ok(v(spec('m3-e46-2003', { aero: 2, suspension: 2 }, { rideF: -35, rideR: -35 })) > v(kit) * 1.05);
});

test('brakes heat up and fade; a big brake kit holds on', () => {
  const stock = B.fade(spec('mustang-gt-2017'));
  const bbk = B.fade(spec('mustang-gt-2017', { brakes: 2 }));
  assert.ok(stock.temp > spec('mustang-gt-2017').brakeFade, `stock reaches ${stock.temp}`);
  assert.ok(stock.last > stock.first + 0.5, `stock fades ${stock.first} -> ${stock.last}`);
  assert.ok(bbk.last < stock.last);
});

test('bigger turbos make more boost but spool later', () => {
  const s1 = B.spool(spec('silvia-s15-2000', { turbo: 1 }));
  const big = B.spool(spec('silvia-s15-2000', { turbo: 3 }));
  assert.ok(big > s1 + 0.4, `big ${big} vs stage 1 ${s1}`);
  assert.ok(spec('silvia-s15-2000', { turbo: 3 }).maxBoost > spec('silvia-s15-2000', { turbo: 1 }).maxBoost);
});

test('rally suspension beats stiff coilovers on rough gravel; coilovers win on tarmac', () => {
  const g = (parts, surface, R) => B.skidpad(spec('wrx-sti-gd-2004', { ...parts, tires: surface === 'gravel' ? 5 : 0 }), { R, surface, ramp: 0.25 }).g;
  assert.ok(g({ suspension: 3 }, 'gravel', 120) > g({ suspension: 2 }, 'gravel', 120) * 1.04);
  assert.ok(g({ suspension: 2 }, 'asphalt', 45) > g({ suspension: 3 }, 'asphalt', 45));
});

test('lighter wheels accelerate quicker', () => {
  const t = (mass) => B.accel(spec('mx5-nd-2022', {}, {}, { mass }), { from: 15, to: 30 });
  assert.ok(t(-3.2) < t(0));
  assert.ok(t(3) > t(0));
});

test('tires heat up when they slide', () => {
  const sp = spec('silvia-s15-2000', {}, { brakeBias: 0.15 });
  const v = new Vehicle(sp);
  Object.assign(v.assists, { tcs: false, stability: false, autoShift: false });
  const t0 = v.wheels[2].temp;
  for (let i = 0; i < 400 * 6; i++) {
    v.step(1 / 400, { throttle: 1, brake: 0.5 }, flat); // a burnout on the front brakes
    v.u = 0;
    v.v = 0;
  }
  assert.ok(v.wheels[2].temp > t0 + 25, `rear tire ${v.wheels[2].temp}`);
  assert.ok(v.wheels[0].temp < v.wheels[2].temp - 20, 'the braked front tires stay cool');
});

test('every tuning control resolves within range and changes the spec', () => {
  const car = carById('wrx-sti-gd-2004');
  const parts = { suspension: 2, diff: 2, transmission: 2, aero: 2, weight: 1, turbo: 1 };
  for (const g of tuneSchema(car, parts)) {
    for (const c of g.controls) {
      const v = c.def === c.max ? c.min : c.max;
      const extra = c.key === 'ballastPos' ? { ballast: 100 } : {};
      const sp = buildSpec(car, parts, { ...extra, [c.key]: v });
      const base = buildSpec(car, parts, extra);
      assert.notDeepEqual(JSON.stringify({ ...sp, car: 0, curve: 0 }), JSON.stringify({ ...base, car: 0, curve: 0 }), `${c.key} has no effect`);
      assert.ok(resolveTune(car, parts, { [c.key]: 1e9 })[c.key] <= Math.max(c.max, c.def));
    }
  }
});

test('every part level changes the physics', () => {
  const car = carById('silvia-s15-2000');
  const base = JSON.stringify({ ...buildSpec(car, {}), car: 0 });
  for (const [k, p] of Object.entries(PARTS)) {
    p.levels.forEach((_, i) => {
      if (!i || (k === 'tires' && p.levels[i].tire === (car.tire ?? 'street'))) return;
      assert.notEqual(JSON.stringify({ ...buildSpec(car, { [k]: i }), car: 0 }), base, `${k} ${i}`);
    });
  }
});

test('older saves (one downforce slider, final drive, bias) still load', () => {
  const sp = spec('gtr-r35-2017', { aero: 2 }, { finalDrive: 1.1, brakeBias: 0.05, downforce: 1.4 });
  const ref = spec('gtr-r35-2017', { aero: 2 });
  assert.ok(sp.final > ref.final);
  assert.ok(sp.brakeBias > ref.brakeBias);
  assert.ok(sp.downforce > ref.downforce * 1.2);
});
