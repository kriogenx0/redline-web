// Wheel fitment for the detailed models: keeps tires out of the bodywork.
// Measured once per model from the body's vertices around each wheel:
//  - a tire size for aftermarket sets that clears the fenders at rest
//  - how far the front wheels can steer, and the body roll and pitch, before a tire would
//    poke through the bodywork (for the stock tires and for aftermarket sets)
// Parts already inside a wheel at rest on its inner side (suspension, brake ducts, liners) are
// left out, and so is the inner third of the tire, which the arch hides.
import * as THREE from 'three';

const TOL = 0.004; // metres of overlap that never shows

// body vertices near each wheel, in the car's frame at rest; one per 6 mm cell, which keeps
// this quick on models with a million vertices
function gather(body, wheels) {
  body.updateMatrixWorld(true);
  const near = wheels.map(() => []);
  const seen = wheels.map(() => new Set());
  const boxes = wheels.map((w) => {
    const P = w.holder.position, R = w.dims.R + 0.3;
    return [P.x - R, P.x + R, P.y - R, P.y + R, P.z - R, P.z + R];
  });
  const v = new THREE.Vector3();
  const cell = 0.006;
  body.traverse((o) => {
    if (!o.isMesh || !o.visible) return;
    const mats = Array.isArray(o.material) ? o.material : [o.material];
    if (mats.every((m) => m.transparent && m.opacity < 0.6)) return;
    const p = o.geometry.attributes.position;
    for (let i = 0; i < p.count; i++) {
      v.fromBufferAttribute(p, i).applyMatrix4(o.matrixWorld);
      for (let k = 0; k < boxes.length; k++) {
        const b = boxes[k];
        if (v.x < b[0] || v.x > b[1] || v.y < b[2] || v.y > b[3] || v.z < b[4] || v.z > b[5]) continue;
        const key = Math.round(v.x / cell) * 1e8 + Math.round(v.y / cell) * 1e4 + Math.round(v.z / cell);
        if (seen[k].has(key)) continue;
        seen[k].add(key);
        near[k].push(v.x, v.y, v.z);
      }
    }
  });
  return near.map((a) => new Float32Array(a));
}

const M = new THREE.Matrix4(), E = new THREE.Euler(), v = new THREE.Vector3();
// Deepest overlap of the body with wheel w's tire (dims) in a pose; skip marks rest-inside
// vertices to ignore. With collect, returns the per-vertex overlaps at rest instead.
function overlap(pts, w, dims, steer, pitch, roll, skip, collect) {
  const { R, tw, dx = 0 } = dims;
  const out = w.left ? 1 : -1;
  const P = w.holder.position;
  M.makeRotationFromEuler(E.set(pitch, 0, roll));
  const c = Math.cos(-steer), s = Math.sin(-steer);
  let worst = 0;
  for (let i = 0, k = 0; i < pts.length; i += 3, k++) {
    if (skip && skip[k]) continue;
    v.set(pts[i], pts[i + 1], pts[i + 2]);
    if (pitch || roll) v.applyMatrix4(M);
    const x0 = v.x - P.x, y = v.y - P.y, z0 = v.z - P.z;
    const x = c * x0 + s * z0, z = -s * x0 + c * z0;
    const lx = out * (x - dx);
    const lat = tw / 2 - Math.abs(lx), rad = R - Math.hypot(y, z);
    if (lat <= 0 || rad <= 0) continue;
    if (collect) { collect.push(k, lx, lat, rad); continue; }
    if (lx < -tw * 0.17) continue; // inner third: hidden in the arch
    const d = Math.min(lat, rad);
    if (d > worst) worst = d;
  }
  return worst;
}

// the largest angle in [0, max] (by step) at which test(angle) stays clear
function limit(max, step, test) {
  let ok = 0;
  for (let a = step; a <= max + 1e-9; a += step) {
    if (test(a) > TOL) break;
    ok = a;
  }
  return ok;
}

// Steering first, then body roll with the wheels straight or at either lock, then pitch with
// any of those: so every combination the sim can ask for stays clear.
function limits(wheels, near, dimsOf, skips) {
  const worst = (steer, pitch, roll) => Math.max(...wheels.map((w, i) => overlap(near[i], w, dimsOf(i), w.front ? steer : 0, pitch, roll, skips[i])));
  const st = [-1, 1].map((sgn) => limit(0.6, 0.02, (a) => worst(sgn * a, 0, 0)));
  const steers = [0, -st[0], st[1]];
  const rl = [-1, 1].map((sgn) => limit(0.08, 0.005, (a) => Math.max(...steers.map((s) => worst(s, 0, sgn * a)))));
  const rolls = [0, -rl[0], rl[1]];
  const pt = [-1, 1].map((sgn) => limit(0.06, 0.005, (a) => Math.max(...steers.flatMap((s) => rolls.map((r) => worst(s, sgn * a, r))))));
  return { steer: st, roll: rl, pitch: pt };
}

// Vertices inside the tire at rest. On the inner half they are mechanicals and are ignored.
// On the outer half they are bodywork over the tire: ignored for the stock tires (whose size
// is only an estimate and which the model was built around), but they shrink an aftermarket tire.
function restSkip(pts, w, dims, all) {
  const hits = [];
  overlap(pts, w, dims, 0, 0, 0, null, hits);
  const skip = new Uint8Array(pts.length / 3);
  const outer = [];
  for (let j = 0; j < hits.length; j += 4) {
    const [k, lx, lat, rad] = hits.slice(j, j + 4);
    if (all || lx < 0 || Math.min(lat, rad) <= TOL) skip[k] = 1;
    else outer.push([lat, rad]);
  }
  return { skip, outer };
}

// Measure a prepared model (wheels carry .dims for the stock tire). Sets w.fitDims (the
// aftermarket tire size) and returns { stock, after } limits: steer, roll and pitch, each
// [how far negative, how far positive] in radians.
export function measureFit(body, wheels) {
  if (!wheels.every((w) => w.dims)) return null;
  const near = gather(body, wheels);
  const stockSkips = wheels.map((w, i) => restSkip(near[i], w, w.dims, true).skip);
  // aftermarket: shrink the tire until it clears the bodywork at rest (within reason)
  const afterSkips = wheels.map((w, i) => {
    const { outer } = restSkip(near[i], w, w.dims);
    let needR = 0, needW = 0;
    for (const [lat, rad] of outer) {
      if (rad <= lat * 2) needR = Math.max(needR, rad);
      else needW = Math.max(needW, lat);
    }
    const d = w.dims;
    const R = d.R - Math.min(needR ? needR + TOL : 0, d.R * 0.06);
    const tw = d.tw - Math.min(needW ? 2 * (needW + TOL) : 0, d.tw * 0.2);
    w.fitDims = { ...d, R, tw, rimR: Math.min(d.rimR, R * 0.76) };
    return restSkip(near[i], w, w.fitDims, needR > d.R * 0.06 || needW * 2 > d.tw * 0.2).skip;
  });
  return {
    stock: limits(wheels, near, (i) => wheels[i].dims, stockSkips),
    after: limits(wheels, near, (i) => wheels[i].fitDims, afterSkips),
  };
}

// Keep a pose inside the measured limits.
export function clampPose(lim, steer, pitch, roll) {
  if (!lim) return [steer, pitch, roll];
  const cl = (a, [neg, pos]) => Math.max(-neg, Math.min(pos, a));
  return [cl(steer, lim.steer), cl(pitch, lim.pitch), cl(roll, lim.roll)];
}
