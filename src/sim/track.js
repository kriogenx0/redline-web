// Track geometry: a smoothed centerline with width, banking, elevation and surfaces.
// kinds: circuit (closed loop), stage (point to point), drag (straight), arena (walled bowl).
import { clamp } from './math.js';

export const SURFACES = {
  asphalt: { kind: 'asphalt', mu: 1.1, roll: 0.012, loose: false, snow: false },
  kerb: { kind: 'kerb', mu: 1.0, roll: 0.014, loose: false, snow: false, bump: 0.12 },
  concrete: { kind: 'concrete', mu: 1.05, roll: 0.012, loose: false, snow: false },
  dirt: { kind: 'dirt', mu: 0.72, roll: 0.03, loose: true, snow: false, bump: 0.05 },
  gravel: { kind: 'gravel', mu: 0.62, roll: 0.05, loose: true, snow: false, bump: 0.08 },
  grass: { kind: 'grass', mu: 0.5, roll: 0.06, loose: true, snow: false, bump: 0.06 },
  sand: { kind: 'sand', mu: 0.45, roll: 0.16, loose: true, snow: false, bump: 0.04 },
  snow: { kind: 'snow', mu: 0.38, roll: 0.04, loose: true, snow: true, bump: 0.03 },
  mud: { kind: 'mud', mu: 0.42, roll: 0.09, loose: true, snow: false, bump: 0.1 },
  prepped: { kind: 'prepped', mu: 1.35, roll: 0.012, loose: false, snow: false }, // drag strip launch pad
};

// Linear resample of a polyline at even arc-length spacing.
function linearResample(points, spacing, closed) {
  const m = points.length;
  const P = points.map((p) => [p[0], p[1], p[2] ?? 0]);
  const cum = [0];
  const segs = closed ? m : m - 1;
  for (let i = 1; i <= segs; i++) {
    const a = P[i - 1];
    const b = P[i % m];
    cum.push(cum[i - 1] + Math.hypot(b[0] - a[0], b[1] - a[1]));
  }
  const total = cum[segs];
  const count = Math.max(2, Math.round(total / spacing));
  const step = total / count;
  const out = [];
  let j = 0;
  for (let k = 0; k < (closed ? count : count + 1); k++) {
    const s = Math.min(k * step, total);
    while (j < segs - 1 && cum[j + 1] < s) j++;
    const a = P[j];
    const b = P[(j + 1) % m];
    const seg = cum[j + 1] - cum[j] || 1;
    const t = clamp((s - cum[j]) / seg, 0, 1);
    out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]);
  }
  return out;
}

// Resample to even spacing and round off the corners of a coarse outline.
export function resample(points, spacing, closed, smooth = 3) {
  let pts = linearResample(points, Math.max(spacing, 6), closed);
  const n = pts.length;
  for (let pass = 0; pass < 2; pass++) {
    const nx = [];
    for (let i = 0; i < n; i++) {
      let sx = 0;
      let sz = 0;
      let sy = 0;
      let w = 0;
      for (let k = -smooth; k <= smooth; k++) {
        let j = i + k;
        if (closed) j = ((j % n) + n) % n;
        else if (j < 0 || j >= n) continue;
        const wk = smooth + 1 - Math.abs(k);
        sx += pts[j][0] * wk;
        sz += pts[j][1] * wk;
        sy += pts[j][2] * wk;
        w += wk;
      }
      nx.push([sx / w, sz / w, sy / w]);
    }
    if (!closed) {
      nx[0] = pts[0];
      nx[n - 1] = pts[n - 1];
    }
    pts = nx;
  }
  return linearResample(pts, spacing, closed);
}

// Smooth an array of numbers along the track (wraps when closed).
function smoothValues(vals, radius, closed) {
  const n = vals.length;
  const out = new Array(n);
  for (let i = 0; i < n; i++) {
    let s = 0;
    let w = 0;
    for (let k = -radius; k <= radius; k++) {
      let j = i + k;
      if (closed) j = ((j % n) + n) % n;
      else if (j < 0 || j >= n) continue;
      const wk = radius + 1 - Math.abs(k);
      s += vals[j] * wk;
      w += wk;
    }
    out[i] = s / w;
  }
  return out;
}

export class Track {
  // def: { id, name, kind, points [[x,z,y?]], width, closed, surface, runoff, bank (deg, applied in turns) or banks[], wall, spacing }
  constructor(def) {
    this.def = def;
    this.id = def.id;
    this.name = def.name;
    this.kind = def.kind ?? 'circuit';
    this.closed = def.closed ?? this.kind === 'circuit';
    this.width = def.width ?? 12;
    this.surface = SURFACES[def.surface ?? 'asphalt'];
    this.surfaceName = def.surface ?? 'asphalt';
    this.runoff = def.runoff ?? 'grass';
    this.runoffWidth = def.runoffWidth ?? (this.kind === 'stage' ? 3 : 14);
    this.walls = def.walls ?? true;
    this.mixed = def.mixed ?? null; // [[startFraction, endFraction, surface]]
    this.cones = def.cones ?? null;
    const spacing = def.spacing ?? 4;
    const pts = resample(def.points, spacing, this.closed);
    const n = pts.length;
    this.n = n;
    this.x = new Float64Array(n);
    this.z = new Float64Array(n);
    this.y = new Float64Array(n);
    this.tx = new Float64Array(n);
    this.tz = new Float64Array(n);
    this.s = new Float64Array(n + 1);
    this.curv = new Float64Array(n);
    this.bank = new Float64Array(n); // radians, positive raises the outside of the turn
    this.halfW = new Float64Array(n);
    for (let i = 0; i < n; i++) {
      this.x[i] = pts[i][0];
      this.z[i] = pts[i][1];
      this.y[i] = pts[i][2] ?? 0;
    }
    if (def.smoothY !== false) {
      const ys = smoothValues(Array.from(this.y), 6, this.closed);
      for (let i = 0; i < n; i++) this.y[i] = ys[i];
    }
    for (let i = 0; i < n; i++) {
      const a = this.idx(i - 1);
      const b = this.idx(i + 1);
      let dx = this.x[b] - this.x[a];
      let dz = this.z[b] - this.z[a];
      const l = Math.hypot(dx, dz) || 1;
      this.tx[i] = dx / l;
      this.tz[i] = dz / l;
    }
    let s = 0;
    for (let i = 0; i < n; i++) {
      this.s[i] = s;
      const j = this.idx(i + 1);
      if (!this.closed && i === n - 1) break;
      s += Math.hypot(this.x[j] - this.x[i], this.z[j] - this.z[i]);
    }
    this.length = s;
    this.s[n] = s;
    // curvature: positive = turning left
    const raw = [];
    for (let i = 0; i < n; i++) {
      const a = this.idx(i - 2);
      const b = this.idx(i + 2);
      const h1 = Math.atan2(this.tx[a], this.tz[a]);
      const h2 = Math.atan2(this.tx[b], this.tz[b]);
      let d = h2 - h1;
      while (d > Math.PI) d -= 2 * Math.PI;
      while (d < -Math.PI) d += 2 * Math.PI;
      raw.push(d / (spacing * 4));
    }
    const curv = smoothValues(raw, 3, this.closed);
    for (let i = 0; i < n; i++) this.curv[i] = curv[i];
    // banking
    const bankDeg = def.bank ?? 0;
    const banks = [];
    for (let i = 0; i < n; i++) {
      if (def.banks) banks.push(def.banks[i] ?? 0);
      else if (bankDeg) {
        const k = Math.abs(this.curv[i]);
        const full = def.bankCurv ?? 0.004;
        banks.push((Math.min(1, k / full) * bankDeg + (def.straightBank ?? 0) * (1 - Math.min(1, k / full))) * (Math.PI / 180));
      } else banks.push(0);
    }
    const sb = smoothValues(banks, 8, this.closed);
    const dirs = smoothValues(Array.from(this.curv), 60, this.closed);
    this.bankDir = new Float64Array(n);
    for (let i = 0; i < n; i++) {
      this.bankDir[i] = def.bankDir ?? (dirs[i] >= 0 ? 1 : -1);
      this.bank[i] = sb[i];
      this.halfW[i] = this.width / 2;
    }
    // start line
    this.startIndex = def.startIndex ?? 0;
    if (def.reverse) this.reverseDirection();
  }

  reverseDirection() {
    for (const k of ['x', 'z', 'y', 'bank']) this[k].reverse();
    for (let i = 0; i < this.n; i++) {
      this.curv[i] = 0;
    }
  }

  idx(i) {
    const n = this.n;
    if (this.closed) return ((i % n) + n) % n;
    return clamp(i, 0, n - 1);
  }

  // Nearest centerline position. hint = { i } caches the last index.
  nearest(x, z, hint) {
    const n = this.n;
    let best = -1;
    let bestD = Infinity;
    if (!hint || hint.i < 0 || hint.i >= n) {
      for (let i = 0; i < n; i += 2) {
        const d = (this.x[i] - x) ** 2 + (this.z[i] - z) ** 2;
        if (d < bestD) {
          bestD = d;
          best = i;
        }
      }
    } else {
      best = hint.i;
      bestD = (this.x[best] - x) ** 2 + (this.z[best] - z) ** 2;
      // walk downhill in both directions
      for (const dir of [1, -1]) {
        let i = best;
        for (let k = 0; k < 40; k++) {
          const j = this.idx(i + dir);
          if (j === i) break;
          const d = (this.x[j] - x) ** 2 + (this.z[j] - z) ** 2;
          if (d < bestD) {
            bestD = d;
            best = j;
            i = j;
          } else break;
        }
      }
      // fell far off (e.g. reset)? do a global search
      if (bestD > 60 * 60) {
        hint.i = -1;
        return this.nearest(x, z, hint);
      }
    }
    // refine on the segment best..best+1 or best-1..best
    let i0 = best;
    const fx = x - this.x[best];
    const fz = z - this.z[best];
    let along = fx * this.tx[best] + fz * this.tz[best];
    if (along < 0 && (this.closed || best > 0)) {
      i0 = this.idx(best - 1);
    }
    const i1 = this.idx(i0 + 1);
    let sx = this.x[i1] - this.x[i0];
    let sz = this.z[i1] - this.z[i0];
    const sl = Math.hypot(sx, sz) || 1;
    sx /= sl;
    sz /= sl;
    let t = ((x - this.x[i0]) * sx + (z - this.z[i0]) * sz) / sl;
    if (!this.closed && ((i0 === 0 && t < 0) || (i1 === this.n - 1 && t > 1))) {
      // beyond the ends of a stage: keep t unclamped for distance
    } else t = clamp(t, 0, 1);
    const cx = this.x[i0] + sx * sl * t;
    const cz = this.z[i0] + sz * sl * t;
    // left normal = (tz, -tx) for heading (tx,tz)
    const lat = (x - cx) * sz + (z - cz) * -sx;
    if (hint) hint.i = best;
    const s = this.s[i0] + sl * t;
    return { i: i0, t, lat, s, cx, cz, nx: sz, nz: -sx };
  }

  surfaceAt(x, z, hint) {
    const q = this.nearest(x, z, hint);
    const d = Math.abs(q.lat);
    const hw = this.halfW[q.i];
    if (d <= hw) {
      if (this.mixed) {
        const f = q.s / this.length;
        for (const [a, b, sname] of this.mixed) if (f >= a && f < b) return SURFACES[sname];
      }
      if (this.kind === 'drag' && q.s < 60) return SURFACES.prepped;
      return this.surface;
    }
    if (this.def.kerbs !== false && this.surfaceName === 'asphalt' && d <= hw + 1.2 && Math.abs(this.curv[q.i]) > 0.006) return SURFACES.kerb;
    return SURFACES[this.runoff] ?? SURFACES.grass;
  }

  // Height of the ground including banking.
  heightAt(x, z, hint) {
    const q = this.nearest(x, z, hint);
    const j = this.idx(q.i + 1);
    const yc = this.y[q.i] + (this.y[j] - this.y[q.i]) * clamp(q.t, 0, 1);
    const hw = this.halfW[q.i];
    const bank = this.bank[q.i];
    const lat = clamp(q.lat, -hw - 2, hw + 2);
    let h = yc;
    // the outside of the turn is raised: left turn (curv > 0) -> right side (lat < 0) higher
    if (bank) h += Math.max(0, hw - this.bankDir[q.i] * lat) * Math.tan(bank);
    if (this.def.edgeRise) {
      const out = Math.max(0, Math.abs(q.lat) - hw);
      h += Math.min(out, 30) * this.def.edgeRise;
    }
    return h;
  }

  slopeAt(x, z, hint) {
    const e = 0.75;
    const h = { i: hint?.i ?? -1 };
    const hx1 = this.heightAt(x + e, z, h);
    const hx0 = this.heightAt(x - e, z, h);
    const hz1 = this.heightAt(x, z + e, h);
    const hz0 = this.heightAt(x, z - e, h);
    return [(hx1 - hx0) / (2 * e), (hz1 - hz0) / (2 * e)];
  }

  // Distance from centerline at which the barrier sits.
  wallAt(i) {
    return this.halfW[i] + this.runoffWidth;
  }

  // Pose at distance s along the track, offset sideways (left +).
  poseAt(s, lateral = 0) {
    const L = this.length;
    if (this.closed) s = ((s % L) + L) % L;
    else s = clamp(s, 0, L);
    // binary search
    let lo = 0;
    let hi = this.n - 1;
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      if (this.s[mid] <= s) lo = mid;
      else hi = mid - 1;
    }
    const i = lo;
    const j = this.idx(i + 1);
    const seg = (this.s[i + 1] ?? this.length) - this.s[i] || 1;
    const t = clamp((s - this.s[i]) / seg, 0, 1);
    const x = this.x[i] + (this.x[j] - this.x[i]) * t;
    const z = this.z[i] + (this.z[j] - this.z[i]) * t;
    const tx = this.tx[i];
    const tz = this.tz[i];
    const yaw = Math.atan2(tx, tz);
    return { x: x + tz * lateral, z: z - tx * lateral, yaw, i };
  }

  bounds() {
    let minX = Infinity;
    let maxX = -Infinity;
    let minZ = Infinity;
    let maxZ = -Infinity;
    for (let i = 0; i < this.n; i++) {
      minX = Math.min(minX, this.x[i]);
      maxX = Math.max(maxX, this.x[i]);
      minZ = Math.min(minZ, this.z[i]);
      maxZ = Math.max(maxZ, this.z[i]);
    }
    return { minX, maxX, minZ, maxZ };
  }
}

// Round walled arena for demolition derby.
export class Arena {
  constructor(def) {
    this.def = def;
    this.id = def.id;
    this.name = def.name;
    this.kind = 'arena';
    this.radius = def.radius ?? 45;
    this.surface = SURFACES[def.surface ?? 'dirt'];
    this.surfaceName = def.surface ?? 'dirt';
    this.length = 0;
    this.closed = true;
    this.n = 0;
  }
  surfaceAt() {
    return this.surface;
  }
  heightAt(x, z) {
    const r = Math.hypot(x, z);
    return Math.max(0, r - this.radius + 6) * 0.12;
  }
  slopeAt(x, z) {
    const r = Math.hypot(x, z) || 1;
    if (r < this.radius - 6) return [0, 0];
    return [(x / r) * 0.12, (z / r) * 0.12];
  }
  poseAt(s, lateral = 0) {
    const a = s;
    const r = this.radius * 0.7 + lateral;
    return { x: Math.sin(a) * r, z: Math.cos(a) * r, yaw: a + Math.PI, i: 0 };
  }
  bounds() {
    const r = this.radius;
    return { minX: -r, maxX: r, minZ: -r, maxZ: r };
  }
}
