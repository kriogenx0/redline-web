import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { CARS, carById } from '../src/data/cars.js';
import { PARTS } from '../src/data/parts.js';
import { buildSpec, peakPower, performancePoints } from '../src/sim/spec.js';
import { Vehicle } from '../src/sim/vehicle.js';
import { Track, Arena } from '../src/sim/track.js';
import { Venues, FEATURED_TRACKS, SPECIAL_VENUES } from '../src/data/venues.js';
import { EVENTS } from '../src/data/events.js';
import { Session, Entrant } from '../src/sim/race.js';

const real = JSON.parse(readFileSync(new URL('../public/data/tracks.json', import.meta.url))).tracks;
const venues = new Venues(real);

function zeroToSixty(car, parts = {}) {
  const v = new Vehicle(buildSpec(car, parts));
  let t = 0;
  while (v.u * 2.23694 < 60 && t < 30) {
    v.step(1 / 500, { throttle: 1 }, null);
    t += 1 / 500;
  }
  return t;
}

test('the roster has sane published power', () => {
  assert.equal(CARS.length, 17);
  assert.equal(new Set(CARS.map((c) => c.id)).size, CARS.length);
  for (const c of CARS) {
    const hp = peakPower(buildSpec(c, {})).hp;
    assert.ok(Math.abs(hp - c.hp) / c.hp < 0.08, `${c.model} ${hp} vs ${c.hp}`);
  }
});

test('0-60 times are in a realistic range', () => {
  const must = zeroToSixty(carById('mustang-gt-2017'));
  const ae86 = zeroToSixty(carById('ae86-trueno-1986'));
  assert.ok(must > 3.8 && must < 6.0, `Mustang ${must}`);
  assert.ok(ae86 > 7.0 && ae86 < 10.5, `AE86 ${ae86}`);
  assert.ok(must < ae86);
});

test('upgrades add power and lower lap-time potential', () => {
  const car = carById('civic-type-r-fk8-2019');
  const stock = buildSpec(car, {});
  const built = buildSpec(car, { engine: 3, turbo: 2, exhaust: 2, ecu: 1, tires: 3 });
  assert.ok(peakPower(built).hp > peakPower(stock).hp * 1.6);
  assert.ok(performancePoints(built) > performancePoints(stock));
  assert.ok(zeroToSixty(car, { engine: 3, turbo: 2, exhaust: 2, ecu: 1, tires: 3 }) < zeroToSixty(car));
});

test('every part level builds a valid spec', () => {
  const car = carById('wrx-sti-gd-2004');
  for (const [k, p] of Object.entries(PARTS)) {
    p.levels.forEach((_, i) => {
      const s = buildSpec(car, { [k]: i });
      assert.ok(s.mass > 500 && isFinite(peakPower(s).hp), `${k} ${i}`);
    });
  }
});

test('braking from 60 mph stops in a realistic distance', () => {
  const sp = buildSpec(carById('s2000-ap2-2006'), {});
  const v = new Vehicle(sp);
  v.u = 26.82;
  for (const w of v.wheels) w.w = v.u / sp.radius;
  v.gear = 4;
  let n = 0;
  while (v.u > 0.1 && n++ < 5000) v.step(1 / 500, { brake: 1 }, null);
  assert.ok(v.distance > 30 && v.distance < 45, `${v.distance}`);
});

test('gravel has less grip than tarmac', () => {
  const sp = buildSpec(carById('s2000-ap2-2006'), {});
  const stopOn = (surface) => {
    const tr = new Track({ kind: 'drag', closed: false, points: [[0, -50], [0, 2000]], width: 40, surface, walls: false });
    const v = new Vehicle(sp, { x: 0, z: 0 });
    v.u = 26.82;
    for (const w of v.wheels) w.w = v.u / sp.radius;
    v.gear = 4;
    let n = 0;
    while (v.u > 0.1 && n++ < 8000) v.step(1 / 500, { brake: 1 }, tr);
    return v.distance;
  };
  assert.ok(stopOn('gravel') > stopOn('asphalt') * 1.3);
});

test('venues: real circuits, US ovals, drag strips and generated venues for every event', () => {
  assert.ok(real.length >= 40);
  for (const ev of EVENTS) assert.ok(venues.ofTypes(ev.venues).length > 0, ev.id);
  const racing = venues.ofTypes(['road', 'street', 'oval', 'dirt-oval']);
  assert.equal(racing.length, FEATURED_TRACKS.length);
  assert.equal(racing.length, 20);
  for (const id of [...FEATURED_TRACKS, ...SPECIAL_VENUES]) assert.ok(venues.byId(id), id);
  assert.ok(new Venues(real, { everything: true }).all.length > venues.all.length);
  const daytona = venues.all.find((v) => /Daytona/.test(v.name));
  const t = new Track(daytona.def());
  assert.ok(Math.abs(t.length - 4023) < 120, `${t.length}`);
});

test('real circuit lengths match the published figures', () => {
  for (const r of real) {
    const t = new Track({ kind: 'circuit', points: r.points, width: r.width });
    assert.ok(Math.abs(t.length - r.official) / r.official < 0.08, `${r.name}: ${t.length} vs ${r.official}`);
  }
});

function runRace(venueName, mode, cars = [0, 7]) {
  const v = venues.all.find((x) => x.name.includes(venueName));
  const def = v.def();
  const tr = def.kind === 'arena' ? new Arena(def) : new Track(def);
  const ents = cars.map((ci) => new Entrant({ vehicle: new Vehicle(buildSpec(CARS[ci], {})), name: CARS[ci].model, skill: 0.95 }));
  const s = new Session(tr, ents, { mode, laps: 1 });
  let t = 0;
  while (t < 400 && !ents.every((e) => e.finished || e.vehicle.wrecked) && s.state !== 'finished') {
    s.update(1 / 60, null);
    t += 1 / 60;
  }
  return { s, ents, t };
}

test('computer drivers finish a lap of a real circuit', () => {
  const { ents } = runRace('Red Bull Ring', 'race');
  for (const e of ents) assert.ok(e.finished, `${e.name} did not finish`);
});

test('computer drivers finish a banked oval lap quickly', () => {
  const { ents } = runRace('Bristol Motor', 'race');
  for (const e of ents) {
    assert.ok(e.finished);
    assert.ok(e.finishTime < 60, `${e.name} ${e.finishTime}`);
  }
});

test('demolition derby ends with one car running', () => {
  const v = venues.all.find((x) => x.type === 'arena');
  const tr = new Arena(v.def());
  const ents = [0, 1, 2, 3].map((ci) => new Entrant({ vehicle: new Vehicle(buildSpec(CARS[ci], {})), name: String(ci), skill: 1 }));
  // give the first car a player slot that just sits still
  ents[0].isPlayer = true;
  const s = new Session(tr, ents, { mode: 'derby' });
  let t = 0;
  while (t < 260 && s.state !== 'finished') {
    s.update(1 / 30, { throttle: 0, brake: 0, steer: 0 });
    t += 1 / 30;
  }
  assert.equal(s.state, 'finished');
});
