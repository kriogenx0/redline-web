// Computer drivers: a speed profile from track curvature, a simple racing line, pure-pursuit steering.
import { clamp, G, wrapAngle } from './math.js';

const profiles = new WeakMap();

function gripEstimate(spec, track) {
  const surf = track.surface;
  const tg = spec.tireGrip;
  const tire = surf.snow ? tg.snow : surf.loose ? tg.loose * spec.looseMul : tg.asphalt;
  return surf.mu * tire * spec.gripMul * 0.93;
}

// Racing line offsets (left +) per centerline point.
export function racingLine(track) {
  if (track._line) return track._line;
  const n = track.n;
  const line = new Float64Array(n);
  const k = (i) => track.curv[track.idx(i)];
  for (let i = 0; i < n; i++) {
    let near = 0;
    let ahead = 0;
    for (let j = -6; j <= 6; j++) near += k(i + j);
    for (let j = 10; j <= 30; j++) ahead += k(i + j);
    near /= 13;
    ahead /= 21;
    const hw = track.halfW[i] - 1.6;
    line[i] = clamp(near * 260 - ahead * 140, -1, 1) * hw * 0.75;
  }
  // smooth
  const out = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    let s = 0;
    for (let j = -20; j <= 20; j++) s += line[track.idx(i + j)];
    out[i] = s / 41;
  }
  track._line = out;
  return out;
}

export function speedProfile(track, spec) {
  let byTrack = profiles.get(track);
  if (!byTrack) profiles.set(track, (byTrack = new Map()));
  const mu = gripEstimate(spec, track);
  const key = `${Math.round(mu * 50)}:${Math.round(spec.downforce * 10)}`;
  if (byTrack.has(key)) return byTrack.get(key);
  const n = track.n;
  const v = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    let kmax = 0;
    for (let j = -2; j <= 2; j++) kmax = Math.max(kmax, Math.abs(track.curv[track.idx(i + j)]));
    const tb = Math.tan(track.bank[i]);
    const m = (mu + tb) / Math.max(0.2, 1 - mu * tb);
    v[i] = kmax < 1e-5 ? 120 : Math.min(120, Math.sqrt((m * G) / kmax));
  }
  const brake = mu * G * 0.78;
  // backward passes (twice for closed tracks so the wrap propagates)
  for (let pass = 0; pass < (track.closed ? 2 : 1); pass++) {
    for (let i = n - 1; i >= 0; i--) {
      const j = track.idx(i + 1);
      if (!track.closed && i === n - 1) continue;
      const ds = Math.max(0.5, Math.hypot(track.x[j] - track.x[i], track.z[j] - track.z[i]));
      v[i] = Math.min(v[i], Math.sqrt(v[j] * v[j] + 2 * brake * ds));
    }
  }
  byTrack.set(key, v);
  return v;
}

export class Driver {
  constructor(vehicle, track, { skill = 0.93, lane = 0, seed = 1 } = {}) {
    this.car = vehicle;
    this.track = track;
    this.skill = skill;
    this.lane = lane;
    this.laneTarget = lane;
    this.hint = { i: -1 };
    this.stuck = 0;
    this.profile = speedProfile(track, vehicle.spec);
    this.line = racingLine(track);
    this.wobble = (seed % 100) / 100;
  }

  input(dt, others = []) {
    const car = this.car;
    const tr = this.track;
    const q = tr.nearest(car.x, car.z, this.hint);
    const u = Math.max(0, car.u);
    const sp = car.spec;
    const look = 5 + u * 0.42;
    const sAhead = q.s + look;
    // traffic: move over if someone is close ahead in our lane
    let block = 0;
    for (const o of others) {
      if (o === car) continue;
      const dx = o.x - car.x;
      const dz = o.z - car.z;
      const [fx, fz] = car.forward;
      const [lx, lz] = car.left;
      const ahead = dx * fx + dz * fz;
      const side = dx * lx + dz * lz;
      if (ahead > 0 && ahead < 14 + u * 0.4 && Math.abs(side) < 2.6) {
        block = side > 0 ? -1 : 1;
        if (o.u < car.u - 1) this.laneTarget = clamp(this.lane + block * 3.2, -tr.width / 2 + 1.5, tr.width / 2 - 1.5);
      }
    }
    if (!block) this.laneTarget += (this.lane - this.laneTarget) * Math.min(1, dt * 0.5);
    const i = q.i;
    const ai = tr.idx(i + Math.round(look / 4));
    const lineOff = this.line[ai] * (tr.kind === 'stage' ? 0.5 : 1);
    const lat = clamp(lineOff + this.laneTarget, -tr.halfW[ai] + 1.2, tr.halfW[ai] - 1.2);
    const p = tr.poseAt(sAhead, lat);
    const dx = p.x - car.x;
    const dz = p.z - car.z;
    const [fx, fz] = car.forward;
    const [lx, lz] = car.left;
    const ly = dx * lx + dz * lz;
    const lx2 = dx * fx + dz * fz;
    const L2 = lx2 * lx2 + ly * ly;
    const curvature = (2 * ly) / Math.max(1, L2);
    let delta = Math.atan(curvature * sp.wheelbase);
    // yaw control: steer against any yaw rate beyond what the path needs (catches slides
    // before they grow, like a driver's counter-steer)
    delta += (u * curvature - car.r) * 0.1;
    const speedFactor = 1 / (1 + u / 28);
    const steer = clamp(delta / (sp.maxSteer * speedFactor), -1, 1);

    // speed
    const k = tr.idx(i + Math.round((3 + u * 0.15) / 4));
    let target = Math.min(this.profile[i], this.profile[k]) * this.skill;
    if (tr.kind === 'stage' && !tr.closed) {
      if (q.s > tr.length - 2) target = 0;
    }
    let throttle = 0;
    let brake = 0;
    const err = target - u;
    if (err > 0) throttle = clamp(err * 0.6 + 0.4, 0, 1);
    else brake = clamp(-err * 0.18, 0, 1);
    if (err > -1.5 && err <= 0) {
      throttle = 0.25;
      brake = 0;
    }
    // ease off if sliding a lot
    const beta = Math.abs(Math.atan2(car.v, Math.max(1, Math.abs(car.u))));
    if (beta > 0.05) throttle *= clamp(1 - (beta - 0.05) * 9, 0, 1);
    if (Math.abs(q.lat) > tr.halfW[i] + 1) throttle = Math.min(throttle, 0.7);

    // recovery
    if (u < 1.5 && this.active) this.stuck += dt;
    else this.stuck = Math.max(0, this.stuck - dt);
    // pointing the wrong way?
    const heading = Math.atan2(tr.tx[i], tr.tz[i]);
    const off = Math.abs(wrapAngle(car.yaw - heading));
    if (off > 2.2 && u < 4 && this.active) this.stuck += dt;
    return { throttle, brake, steer, handbrake: 0, counterHelp: 0.6 };
  }

  needsReset() {
    return this.stuck > 3.5;
  }
}

// Derby driver: aims at the nearest running car.
export class DerbyDriver {
  constructor(vehicle, arena, { aggression = 0.8, seed = 1 } = {}) {
    this.car = vehicle;
    this.arena = arena;
    this.aggression = aggression;
    this.target = null;
    this.retarget = 0;
    this.reverse = 0;
    this.seed = seed;
  }

  input(dt, others) {
    const car = this.car;
    this.retarget -= dt;
    if (!this.target || this.target.wrecked || this.retarget <= 0) {
      let best = null;
      let bd = Infinity;
      for (const o of others) {
        if (o === car || o.wrecked) continue;
        const d = Math.hypot(o.x - car.x, o.z - car.z) * (0.7 + ((this.seed * 13 + (o.idNum ?? 0) * 7) % 10) / 15);
        if (d < bd) {
          bd = d;
          best = o;
        }
      }
      this.target = best;
      this.retarget = 3 + (this.seed % 3);
    }
    if (!this.target) return { throttle: 0, brake: 1, steer: 0 };
    // back up after a hit to build speed again
    if (this.reverse > 0) {
      this.reverse -= dt;
      return { throttle: 0, brake: 1, steer: 0.4 };
    }
    const t = this.target;
    const lead = 0.4;
    const [tvx, tvz] = t.worldVelocity();
    const dx = t.x + tvx * lead - car.x;
    const dz = t.z + tvz * lead - car.z;
    const [fx, fz] = car.forward;
    const [lx, lz] = car.left;
    const ahead = dx * fx + dz * fz;
    const side = dx * lx + dz * lz;
    const ang = Math.atan2(side, ahead);
    const steer = clamp(ang * 2, -1, 1);
    // near the wall: turn toward the center
    const r = Math.hypot(car.x, car.z);
    let s = steer;
    if (r > this.arena.radius - 8) {
      const cx = -car.x * fx - car.z * fz;
      const cs = -car.x * lx - car.z * lz;
      s = clamp(Math.atan2(cs, cx) * 2, -1, 1);
    }
    if (car.lastImpact > 0.5 && Math.random() < 0.5) this.reverse = 0.9;
    const dist = Math.hypot(dx, dz);
    const throttle = dist < 4 ? 1 : clamp(0.55 + this.aggression * 0.45, 0, 1);
    return { throttle, brake: 0, steer: s, counterHelp: 0 };
  }

  needsReset() {
    return false;
  }
}
