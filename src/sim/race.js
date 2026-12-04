// A race session: grid, countdown, laps, positions, collisions, and the rules for each mode.
import { clamp } from './math.js';
import { Driver, DerbyDriver } from './ai.js';

export const DT = 1 / 400;

export class Entrant {
  constructor({ vehicle, name, isPlayer = false, color, paint = null, skill, wheels = null }) {
    this.vehicle = vehicle;
    this.paint = paint;
    this.wheels = wheels;
    this.name = name;
    this.isPlayer = isPlayer;
    this.color = color;
    this.skill = skill;
    this.hint = { i: -1 };
    this.lap = 0;
    this.s = 0;
    this.lastS = 0;
    this.progress = 0;
    this.lapStart = 0;
    this.lapTimes = [];
    this.bestLap = Infinity;
    this.finished = false;
    this.finishTime = null;
    this.place = 0;
    this.driver = null;
    this.input = { throttle: 0, brake: 0, steer: 0 };
    this.offTrack = 0;
    this.wrongWay = false;
    this.penalty = 0;
  }
}

export class Session {
  // opts: { mode: race|trial|free|drag|drift|stage|derby, laps, distance (drag m) }
  constructor(track, entrants, opts = {}) {
    this.track = track;
    this.entrants = entrants;
    this.mode = opts.mode ?? 'race';
    this.laps = opts.laps ?? 3;
    this.dragDistance = opts.distance ?? 402.3;
    this.time = -3.5; // countdown
    this.state = 'countdown';
    this.events = [];
    this.drift = { score: 0, combo: 0, chain: 0, grace: 0, best: 0, angle: 0 };
    this.cones = [];
    this.coneHits = 0;
    this.tree = { stage: 0, green: 0, foul: false, reaction: null };
    entrants.forEach((e, i) => {
      e.vehicle.idNum = i;
      e.vehicle.damageMul = this.mode === 'derby' ? 2.2 : 0.6;
    });
    this.grid();
    if (track.def?.cones) this.placeCones();
    this.dragStart = 40;
    if (this.mode === 'drag') this.time = -4;
  }

  get player() {
    return this.entrants.find((e) => e.isPlayer);
  }

  emit(type, data = {}) {
    this.events.push({ type, ...data });
  }

  grid() {
    const tr = this.track;
    const es = this.entrants;
    // player starts at the back in races (classic), front in solo modes
    if (this.mode === 'derby' || tr.kind === 'arena') {
      es.forEach((e, i) => {
        const a = (i / es.length) * Math.PI * 2;
        const p = tr.poseAt(a, 0);
        e.vehicle.reset(p.x, p.z, p.yaw);
        e.driver = e.isPlayer ? null : new DerbyDriver(e.vehicle, tr, { seed: i * 31 + 7, aggression: e.skill ?? 0.8 });
      });
      return;
    }
    if (this.mode === 'drag') {
      es.forEach((e, i) => {
        const p = tr.poseAt(this.dragStartS ?? 40, i === 0 ? -3.2 : 3.2);
        e.vehicle.reset(p.x, p.z, p.yaw);
        e.lane = i === 0 ? -3.2 : 3.2;
      });
      return;
    }
    const startS = tr.closed ? 0 : 12;
    es.forEach((e, i) => {
      const row = Math.floor(i / 2);
      const col = i % 2;
      const back = tr.closed ? 10 + row * 9 : 0;
      const lat = es.length > 1 ? (col === 0 ? 2.6 : -2.6) : 0;
      const s = tr.closed ? -back : startS;
      const p = tr.poseAt(s, Math.min(Math.abs(lat), tr.width / 2 - 1.4) * Math.sign(lat));
      e.vehicle.reset(p.x, p.z, p.yaw);
      e.lap = tr.closed ? -1 : 0;
      e.hint.i = -1;
      const q = tr.nearest(e.vehicle.x, e.vehicle.z, e.hint);
      e.s = q.s;
      e.lastS = q.s;
      if (!e.isPlayer) e.driver = new Driver(e.vehicle, tr, { skill: e.skill ?? 0.93, lane: lat * 0.4, seed: i * 17 + 3 });
    });
  }

  placeCones() {
    const tr = this.track;
    for (let s = 6; s < tr.length - 4; s += 9) {
      for (const side of [-1, 1]) {
        const p = tr.poseAt(s, side * (tr.width / 2 + 0.4));
        this.cones.push({ x: p.x, z: p.z, hit: false, vx: 0, vz: 0, y: 0, spin: 0 });
      }
    }
  }

  standings() {
    const es = this.entrants.slice();
    if (this.mode === 'derby') {
      es.sort((a, b) => (a.vehicle.wrecked ? 1 : 0) - (b.vehicle.wrecked ? 1 : 0) || (b.wreckTime ?? 1e9) - (a.wreckTime ?? 1e9) || a.vehicle.damage - b.vehicle.damage);
    } else {
      es.sort((a, b) => {
        if (a.finished && b.finished) return a.finishTime - b.finishTime;
        if (a.finished) return -1;
        if (b.finished) return 1;
        return b.progress - a.progress;
      });
    }
    es.forEach((e, i) => (e.place = i + 1));
    return es;
  }

  // Advance by frame time; playerInput applies to the player entrant.
  update(frameDt, playerInput) {
    const steps = Math.min(40, Math.max(1, Math.round(frameDt / DT)));
    for (let k = 0; k < steps; k++) this.step(DT, playerInput);
  }

  step(dt, playerInput) {
    const tr = this.track;
    const prev = this.time;
    this.time += dt;
    const racing = this.time >= 0;
    if (prev < 0 && racing && this.mode !== 'drag') this.emit('go');
    if (this.mode !== 'drag' && !racing) {
      const c = Math.ceil(-this.time);
      if (Math.ceil(-prev) !== c) this.emit('count', { n: c });
    }
    if (this.mode === 'drag') this.dragTree(prev);
    const others = this.entrants.map((e) => e.vehicle).filter((v) => !v.wrecked);
    for (const e of this.entrants) {
      const v = e.vehicle;
      let input;
      if (e.isPlayer) input = playerInput ?? { throttle: 0, brake: 0, steer: 0 };
      else if (e.driver) {
        e.driver.active = this.time > 1;
        input = e.driver.input(dt, others);
      }
      else if (this.mode === 'drag') input = this.dragAI(e);
      else input = { throttle: 0, brake: 1, steer: 0 };
      if (e.finished && !e.isPlayer) input = { throttle: 0, brake: 0.5, steer: input.steer };
      if (v.wrecked) input = { throttle: 0, brake: 0.3, steer: 0 };
      const held = !racing;
      if (held) input = { ...input, throttle: e.isPlayer ? input.throttle : 0.3, brake: 1, hold: true };
      e.input = input;
      v.step(dt, input, tr);
      if (held) {
        // keep the car on the grid, but let the engine rev
        v.u = 0;
        v.v = 0;
        v.r = 0;
        for (const w of v.wheels) w.w = 0;
      }
      this.walls(e);
      if (tr.kind !== 'arena') this.progressFor(e, dt);
      if (e.driver?.needsReset?.()) this.resetEntrant(e);
    }
    this.collide();
    if (this.cones.length) this.hitCones(dt);
    if (this.mode === 'drift' && racing) this.scoreDrift(dt);
    if (this.mode === 'derby' && racing) this.derbyRules();
  }

  progressFor(e, dt) {
    const tr = this.track;
    const v = e.vehicle;
    const q = tr.nearest(v.x, v.z, e.hint);
    const L = tr.length;
    e.lat = q.lat;
    const on = Math.abs(q.lat) <= tr.halfW[q.i] + 0.5;
    e.offTrack = on ? 0 : e.offTrack + dt;
    // heading vs track direction
    const tx = tr.tx[q.i];
    const tz = tr.tz[q.i];
    const [vx, vz] = v.worldVelocity();
    e.wrongWay = vx * tx + vz * tz < -3;
    if (tr.closed) {
      const ds = q.s - e.lastS;
      if (ds < -L / 2) {
        e.lap += 1;
        this.lapDone(e);
      } else if (ds > L / 2) e.lap -= 1;
      e.lastS = q.s;
      e.s = q.s;
      e.progress = e.lap * L + q.s;
      if (this.mode === 'race' && e.lap >= this.laps && !e.finished && this.time > 0) this.finish(e);
      if ((this.mode === 'trial' || this.mode === 'drift') && e.isPlayer && e.lap >= this.laps && !e.finished) this.finish(e);
    } else {
      e.s = q.s;
      e.progress = q.s;
      if (this.mode === 'drag') {
        if (q.s >= this.dragStart + this.dragDistance && !e.finished && this.time > 0) {
          e.trap = v.speed;
          this.finish(e);
        }
      } else if (q.s >= L - 6 && !e.finished && this.time > 0) {
        this.finish(e);
      }
    }
  }

  lapDone(e) {
    if (this.time <= 0 || e.lap <= 0) {
      e.lapStart = Math.max(0, this.time);
      return;
    }
    const t = this.time - e.lapStart;
    e.lapStart = this.time;
    e.lapTimes.push(t);
    if (t < e.bestLap) {
      e.bestLap = t;
      if (e.isPlayer) this.emit('bestlap', { time: t });
    }
    if (e.isPlayer) this.emit('lap', { lap: e.lap, time: t });
  }

  finish(e) {
    e.finished = true;
    e.finishTime = this.time + e.penalty;
    if (e.isPlayer) {
      this.state = 'finished';
      this.emit('finish', { time: e.finishTime });
    }
  }

  resetEntrant(e) {
    const tr = this.track;
    if (tr.kind === 'arena') return;
    const q = tr.nearest(e.vehicle.x, e.vehicle.z, e.hint);
    const p = tr.poseAt(q.s, 0);
    e.vehicle.reset(p.x, p.z, p.yaw);
    e.vehicle.u = 0;
    if (e.driver) e.driver.stuck = 0;
    e.hint.i = -1;
    e.lastS = tr.nearest(p.x, p.z, e.hint).s;
  }

  walls(e) {
    const tr = this.track;
    const v = e.vehicle;
    const halfWidth = v.spec.track / 2 + 0.25;
    if (tr.kind === 'arena') {
      const r = Math.hypot(v.x, v.z);
      const lim = tr.radius - halfWidth - 0.6;
      if (r > lim) {
        const nx = v.x / r;
        const nz = v.z / r;
        v.x -= nx * (r - lim);
        v.z -= nz * (r - lim);
        this.bounce(v, -nx, -nz, e);
      }
      return;
    }
    if (tr.walls === false) return;
    const q = tr.nearest(v.x, v.z, e.hint);
    const wall = tr.wallAt(q.i);
    const pen = Math.abs(q.lat) + halfWidth - wall;
    if (pen > 0) {
      const sgn = Math.sign(q.lat) || 1;
      // normal pointing back toward the track
      const nx = -q.nx * sgn;
      const nz = -q.nz * sgn;
      v.x += nx * pen;
      v.z += nz * pen;
      this.bounce(v, nx, nz, e);
    }
    if (!tr.closed) {
      // end caps on stages
      if (q.s <= 0.5 && q.t < 0) v.u = Math.max(0, v.u);
    }
  }

  bounce(v, nx, nz, e) {
    const [vx, vz] = v.worldVelocity();
    const vn = vx * nx + vz * nz;
    if (vn >= 0) return;
    const e0 = 0.25;
    const tx = -nz;
    const tz = nx;
    const vt = vx * tx + vz * tz;
    const nvn = -vn * e0;
    const nvt = vt * (1 - Math.min(0.5, (-vn / Math.max(1, Math.abs(vt))) * 0.5));
    v.setWorldVelocity(tx * nvt + nx * nvn, tz * nvt + nz * nvn);
    v.r *= 0.6;
    v.applyImpact(-vn);
    if (-vn > 1.5) this.emit('impact', { speed: -vn, x: v.x, z: v.z, player: e?.isPlayer, wall: true });
    if (this.mode === 'drift' && e?.isPlayer && -vn > 2) this.dropCombo('wall');
  }

  collide() {
    const vs = this.entrants.map((e) => e.vehicle);
    const n = vs.length;
    for (let a = 0; a < n; a++) {
      for (let b = a + 1; b < n; b++) {
        const A = vs[a];
        const Bv = vs[b];
        const dx = Bv.x - A.x;
        const dz = Bv.z - A.z;
        if (dx * dx + dz * dz > 100) continue;
        this.collidePair(A, Bv, a, b);
      }
    }
  }

  circles(v) {
    const len = v.spec.wheelbase + 1.7;
    const r = v.spec.track / 2 + 0.2;
    const out = [];
    for (const f of [-0.33, 0, 0.33]) out.push([...v.toWorld(f * len, 0), r]);
    return out;
  }

  collidePair(A, B, ia, ib) {
    let best = null;
    for (const ca of this.circles(A)) {
      for (const cb of this.circles(B)) {
        const dx = cb[0] - ca[0];
        const dz = cb[1] - ca[1];
        const d = Math.hypot(dx, dz);
        const pen = ca[2] + cb[2] - d;
        if (pen > 0 && (!best || pen > best.pen)) best = { pen, nx: dx / (d || 1), nz: dz / (d || 1), px: (ca[0] + cb[0]) / 2, pz: (ca[1] + cb[1]) / 2 };
      }
    }
    if (!best) return;
    const { pen, nx, nz, px, pz } = best;
    const ma = A.spec.mass;
    const mb = B.spec.mass;
    const wa = mb / (ma + mb);
    const wb = ma / (ma + mb);
    A.x -= nx * pen * wa;
    A.z -= nz * pen * wa;
    B.x += nx * pen * wb;
    B.z += nz * pen * wb;
    const [avx, avz] = A.worldVelocity();
    const [bvx, bvz] = B.worldVelocity();
    const rel = (bvx - avx) * nx + (bvz - avz) * nz;
    if (rel >= 0) return;
    const restitution = 0.3;
    const j = (-(1 + restitution) * rel) / (1 / ma + 1 / mb);
    A.setWorldVelocity(avx - (j / ma) * nx, avz - (j / ma) * nz);
    B.setWorldVelocity(bvx + (j / mb) * nx, bvz + (j / mb) * nz);
    // spin from off-center hits
    const spin = (v, sx, sz, dir) => {
      const rx = px - v.x;
      const rz = pz - v.z;
      const torque = (rx * nz - rz * nx) * j * dir;
      // world yaw positive = left turn; cross in x/z plane with y up gives opposite sign
      v.r -= (torque / v.spec.inertia) * 0.6;
    };
    spin(A, nx, nz, -1);
    spin(B, nx, nz, 1);
    const speed = -rel;
    // in derby the car that hits with its front takes less damage
    const frontHit = (v, dirx, dirz) => {
      const [fx, fz] = v.forward;
      return fx * dirx + fz * dirz > 0.6;
    };
    const aFront = frontHit(A, nx, nz);
    const bFront = frontHit(B, -nx, -nz);
    A.applyImpact(speed * (aFront ? 0.45 : 1));
    B.applyImpact(speed * (bFront ? 0.45 : 1));
    const pa = this.entrants[ia];
    const pb = this.entrants[ib];
    if (speed > 1) this.emit('impact', { speed, x: px, z: pz, player: pa.isPlayer || pb.isPlayer, car: true });
    if (this.mode === 'derby' && speed > 4) {
      if (aFront && !bFront) pa.hitsDealt = (pa.hitsDealt ?? 0) + 1;
      if (bFront && !aFront) pb.hitsDealt = (pb.hitsDealt ?? 0) + 1;
    }
  }

  hitCones(dt) {
    const p = this.player;
    for (const c of this.cones) {
      if (c.hit) {
        c.x += c.vx * dt;
        c.z += c.vz * dt;
        c.vx *= 1 - dt * 2;
        c.vz *= 1 - dt * 2;
        c.spin += dt * 4;
        continue;
      }
      for (const e of this.entrants) {
        const v = e.vehicle;
        if (Math.abs(c.x - v.x) > 4 || Math.abs(c.z - v.z) > 4) continue;
        for (const [cx, cz, r] of this.circles(v)) {
          if (Math.hypot(c.x - cx, c.z - cz) < r + 0.2) {
            c.hit = true;
            const [vx, vz] = v.worldVelocity();
            c.vx = vx * 1.2;
            c.vz = vz * 1.2;
            if (e === p && this.time > 0) {
              this.coneHits += 1;
              p.penalty += 2;
              this.emit('cone', {});
            }
            break;
          }
        }
      }
    }
  }

  scoreDrift(dt) {
    const p = this.player;
    if (!p || p.finished) return;
    const v = p.vehicle;
    const d = this.drift;
    const beta = Math.atan2(v.v, Math.max(0.5, v.u));
    const deg = Math.abs(beta) * 57.3;
    d.angle = deg;
    const onTrack = p.offTrack < 0.2;
    if (deg > 12 && deg < 100 && v.u > 7 && onTrack) {
      d.grace = 1.4;
      d.chain += dt;
      const mult = 1 + Math.min(4, Math.floor(d.chain / 2));
      d.combo += deg * v.u * dt * 0.35 * mult;
      d.mult = mult;
    } else if (d.combo > 0) {
      d.grace -= dt;
      if (!onTrack || deg > 110) this.dropCombo('off');
      else if (d.grace <= 0) {
        d.score += Math.round(d.combo);
        this.emit('driftBank', { points: Math.round(d.combo) });
        d.best = Math.max(d.best, d.combo);
        d.combo = 0;
        d.chain = 0;
        d.mult = 1;
      }
    }
  }

  dropCombo(reason) {
    const d = this.drift;
    if (d.combo > 0) this.emit('driftLost', { points: Math.round(d.combo), reason });
    d.combo = 0;
    d.chain = 0;
    d.mult = 1;
  }

  derbyRules() {
    let alive = 0;
    for (const e of this.entrants) {
      const v = e.vehicle;
      if (!v.wrecked && v.damage >= 1) {
        v.wrecked = true;
        e.wreckTime = this.time;
        this.emit('wrecked', { name: e.name, player: e.isPlayer });
      }
      if (!v.wrecked) alive++;
    }
    const p = this.player;
    if (this.state !== 'finished' && (alive <= 1 || p.vehicle.wrecked || this.time > 240)) {
      this.state = 'finished';
      for (const e of this.entrants) if (!e.vehicle.wrecked) e.finishTime = this.time;
      this.emit('finish', { time: this.time });
    }
  }

  // Christmas tree for drags: pre-stage, three ambers, green.
  dragTree(prev) {
    const t = this.time;
    const tree = this.tree;
    const stage = t < -1.5 ? 0 : t < -1 ? 1 : t < -0.5 ? 2 : t < 0 ? 3 : 4;
    if (stage !== tree.stage) {
      tree.stage = stage;
      this.emit(stage === 4 ? 'go' : 'amber', { n: stage });
    }
    const p = this.player;
    // reaction: time from green until the player is on the throttle (pre-loading counts as a perfect launch)
    if (p && t >= 0 && tree.reaction == null && (p.input?.throttle ?? 0) > 0.5) tree.reaction = t;
  }

  dragAI(e) {
    if (this.time < 0) return { throttle: 0.4, brake: 1, steer: 0 };
    if (e.reactionDelay == null) e.reactionDelay = 0.1 + Math.random() * 0.25;
    if (this.time < e.reactionDelay) return { throttle: 0.4, brake: 1, steer: 0 };
    const tr = this.track;
    const v = e.vehicle;
    const q = tr.nearest(v.x, v.z, e.hint);
    const err = (e.lane ?? 0) - q.lat;
    const heading = Math.atan2(tr.tx[q.i], tr.tz[q.i]);
    let dy = v.yaw - heading;
    while (dy > Math.PI) dy -= Math.PI * 2;
    while (dy < -Math.PI) dy += Math.PI * 2;
    const steer = clamp(err * 0.08 - dy * 2.5, -0.3, 0.3);
    const slip = Math.max(...v.wheels.map((w) => w.kappa ?? 0));
    const throttle = e.finished ? 0 : slip > 0.2 ? 0.75 : 1;
    return { throttle, brake: e.finished ? 0.6 : 0, steer };
  }
}
