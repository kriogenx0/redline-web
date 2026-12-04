// Aftermarket wheels (src/data/wheels.js). A wheel is a tire, a rim barrel and lip, and a face
// cut from a flat disc: the gaps between spokes are holes in an extruded shape, so every style
// is one mesh with bevelled edges. fitWheels() swaps them onto a built car (detailed or
// procedural), sized to that car's own tires.
import * as THREE from 'three';
import { wheelById, finishById } from '../data/wheels.js';

const geoCache = new Map();
const matCache = new Map();
const mats = {};
function M() {
  if (mats.tire) return mats;
  mats.tire = new THREE.MeshStandardMaterial({ color: 0x151515, roughness: 0.92 });
  mats.barrel = new THREE.MeshStandardMaterial({ color: 0x2a2c30, roughness: 0.5, metalness: 0.6, side: THREE.DoubleSide });
  mats.lug = new THREE.MeshStandardMaterial({ color: 0xd0d0d0, roughness: 0.2, metalness: 1 });
  mats.disc = new THREE.MeshStandardMaterial({ color: 0x77787a, roughness: 0.42, metalness: 0.85 });
  mats.caliper = new THREE.MeshStandardMaterial({ color: 0xb0161c, roughness: 0.45, metalness: 0.2 });
  return mats;
}
function finishMat(f) {
  if (!matCache.has(f.id)) matCache.set(f.id, new THREE.MeshStandardMaterial({ color: f.color, metalness: f.metal, roughness: f.rough, envMapIntensity: 1.3 }));
  return matCache.get(f.id);
}

// ---------- face outlines ----------
// polar (angle, radius) -> 2D point
const P = (a, r) => new THREE.Vector2(Math.cos(a) * r, Math.sin(a) * r);
// a closed path through polar points, subdividing each edge so long edges follow the circle
function polarPath(pts, sub = 4) {
  const path = new THREE.Path();
  const out = [];
  for (let i = 0; i < pts.length; i++) {
    const [a0, r0] = pts[i];
    const [a1, r1] = pts[(i + 1) % pts.length];
    for (let k = 0; k < sub; k++) out.push(P(a0 + ((a1 - a0) * k) / sub, r0 + ((r1 - r0) * k) / sub));
  }
  path.setFromPoints(out);
  path.closePath();
  return path;
}
// shrink a polar polygon toward its centre (in 2D) so neighbouring holes leave a spoke between
function shrink(pts, k) {
  const xy = pts.map(([a, r]) => P(a, r));
  const c = xy.reduce((s, p) => s.add(p), new THREE.Vector2()).multiplyScalar(1 / xy.length);
  const path = new THREE.Path();
  path.setFromPoints(xy.map((p) => c.clone().lerp(p, 1 - k)));
  path.closePath();
  return path;
}

// The gaps between N spokes whose width runs from wHub at r0 to wRim at r1 (metres).
function spokeGaps(n, r0, r1, wHub, wRim, phase = 0, slot = 0) {
  const g = (Math.PI * 2) / n;
  const holes = [];
  const K = 6;
  for (let i = 0; i < n; i++) {
    const a0 = phase + i * g, a1 = a0 + g;
    const left = [], right = [];
    for (let k = 0; k <= K; k++) {
      const r = r0 + ((r1 - r0) * k) / K;
      const w = Math.min(wHub + ((wRim - wHub) * k) / K, 2 * r * Math.sin(g / 2) * 0.82);
      const d = Math.asin(Math.min(0.99, w / 2 / r));
      left.push([a0 + d, r]);
      right.unshift([a1 - d, r]);
    }
    // round the outer corners a little with a mid point on the rim arc
    holes.push(polarPath([...left, [(left[K][0] + right[0][0]) / 2, r1 + (r1 - r0) * 0.02], ...right], 3));
    if (slot) {
      // split spoke: a thin slot down the middle of the spoke that follows this gap
      const sl = [], sr = [];
      for (let k = 0; k <= K; k++) {
        const r = r0 + (r1 - r0) * (0.22 + (0.74 * k) / K);
        const w = slot * (0.5 + (0.5 * k) / K);
        const d = Math.asin(w / 2 / r);
        sl.push([a1 - d, r]);
        sr.unshift([a1 + d, r]);
      }
      holes.push(polarPath([...sl, ...sr], 2));
    }
  }
  return holes;
}

// Crossing spokes: two families of diagonals from the hub to the rim make inner triangles,
// diamonds and outer triangles.
function meshGaps(n, r0, r1) {
  const g = (Math.PI * 2) / n;
  const R = (t) => r0 + (r1 - r0) * t;
  const holes = [];
  for (let i = 0; i < n; i++) {
    const a = i * g;
    holes.push(shrink([[a, R(0)], [a + g, R(0)], [a + g / 2, R(0.5)]], 0.34));
    holes.push(shrink([[a, R(0.04)], [a + g / 2, R(0.5)], [a, R(0.96)], [a - g / 2, R(0.5)]], 0.3));
    holes.push(shrink([[a + g / 2, R(0.5)], [a + g, R(1)], [a, R(1)]], 0.34));
  }
  return holes;
}

// Turbofan: curved blade slots.
function fanGaps(n, r0, r1) {
  const g = (Math.PI * 2) / n;
  const holes = [];
  const K = 6;
  for (let i = 0; i < n; i++) {
    const L = [], Rt = [];
    for (let k = 0; k <= K; k++) {
      const t = k / K;
      const r = r0 + (r1 - r0) * (0.05 + 0.9 * t);
      const c = i * g + 0.55 * t * t;
      const hw = g * (0.18 + 0.12 * t);
      L.push([c - hw, r]);
      Rt.unshift([c + hw, r]);
    }
    holes.push(polarPath([...L, ...Rt], 2));
  }
  return holes;
}

function holeGaps(n, rMid, size) {
  const holes = [];
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2;
    const h = new THREE.Path();
    h.absarc(Math.cos(a) * rMid, Math.sin(a) * rMid, size, 0, Math.PI * 2, true);
    holes.push(h);
  }
  return holes;
}

// The face of a rim: an extruded disc with the style's holes, lying in the y-z plane and
// facing +x, its outer face at x = 0. Concave styles sink toward the hub.
function faceGeometry(st, faceR, rimR, segs) {
  const shape = new THREE.Shape();
  shape.absarc(0, 0, faceR, 0, Math.PI * 2, false);
  const r0 = rimR * 0.3, r1 = faceR * 0.88;
  let holes;
  if (st.kind === 'mesh') holes = meshGaps(st.spokes, r0, r1);
  else if (st.kind === 'fan') holes = fanGaps(st.spokes, r0, r1);
  else if (st.kind === 'holes') holes = holeGaps(st.spokes, (r0 + r1) / 2, Math.min((r1 - r0) * 0.32, ((r0 + r1) / 2) * Math.sin(Math.PI / st.spokes) * 0.7));
  else holes = spokeGaps(st.spokes, r0, r1, st.hub, st.rim, Math.PI / 2, st.kind === 'split' ? 0.014 : 0);
  shape.holes.push(...holes);
  const depth = st.kind === 'holes' ? 0.008 : 0.022;
  const geo = new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: true, bevelThickness: 0.004, bevelSize: 0.003, bevelSegments: 1, curveSegments: segs });
  geo.translate(0, 0, -depth - 0.004);
  geo.rotateY(Math.PI / 2); // extrusion (z) -> x; outer face at x ~ 0
  const cc = st.concave ?? 0;
  if (cc) {
    const p = geo.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const r = Math.hypot(p.getY(i), p.getZ(i));
      p.setX(i, p.getX(i) - cc * Math.max(0, 1 - r / faceR) ** 1.4);
    }
  }
  geo.computeVertexNormals();
  return geo;
}

function tireGeometry(R, tw, rimR, segs) {
  const sh = Math.min(0.04, tw * 0.17);
  const prof = [new THREE.Vector2(rimR * 0.99, -tw / 2 + 0.012), new THREE.Vector2(R - sh, -tw / 2 + 0.004)];
  for (let i = 0; i <= 5; i++) {
    const a = -Math.PI / 2 + (i / 5) * (Math.PI / 2);
    prof.push(new THREE.Vector2(R - sh + Math.cos(a) * sh, -tw / 2 + sh + Math.sin(a) * sh));
  }
  for (let i = 0; i <= 5; i++) {
    const a = (i / 5) * (Math.PI / 2);
    prof.push(new THREE.Vector2(R - sh + Math.cos(a) * sh, tw / 2 - sh + Math.sin(a) * sh));
  }
  prof.push(new THREE.Vector2(R - sh, tw / 2 - 0.004), new THREE.Vector2(rimR * 0.99, tw / 2 - 0.012));
  const g = new THREE.LatheGeometry(prof, segs);
  g.rotateZ(Math.PI / 2);
  return g;
}

// Geometry for one wheel style at one size, shared by every car that uses it.
function wheelGeos(st, R, tw, rimR, quality) {
  const k = [st.id, R.toFixed(3), tw.toFixed(3), rimR.toFixed(3), quality].join(':');
  if (geoCache.has(k)) return geoCache.get(k);
  const segs = quality === 'low' ? 20 : 40;
  const lipX = tw / 2 - 0.012;
  const dish = st.dish ?? 0;
  const faceR = rimR * (st.face ?? 0.965);
  const out = { lipX, dish };
  out.tire = tireGeometry(R, tw, rimR, segs);
  out.barrel = new THREE.CylinderGeometry(rimR * 0.985, rimR * 0.985, tw * 0.9, segs, 1, true);
  out.barrel.rotateZ(Math.PI / 2);
  out.lip = new THREE.TorusGeometry(rimR * 0.985, 0.011, 8, segs);
  out.lip.rotateY(Math.PI / 2);
  out.face = faceGeometry(st, faceR, rimR, quality === 'low' ? 8 : 14);
  if (dish) {
    // the polished dish: a flat ring from the lip in to the face's edge, and its wall
    out.dishRing = new THREE.RingGeometry(faceR * 0.98, rimR * 0.99, segs, 1);
    out.dishRing.rotateY(Math.PI / 2);
    out.dishWall = new THREE.CylinderGeometry(faceR, faceR, dish, segs, 1, true);
    out.dishWall.rotateZ(Math.PI / 2);
  }
  out.hub = new THREE.CylinderGeometry(rimR * 0.13, rimR * 0.2, 0.03, 20);
  out.hub.rotateZ(Math.PI / 2);
  out.lug = new THREE.CylinderGeometry(0.009, 0.009, 0.018, 6);
  out.lug.rotateZ(Math.PI / 2);
  out.disc = new THREE.CylinderGeometry(rimR * 0.78, rimR * 0.78, 0.026, 32);
  out.disc.rotateZ(Math.PI / 2);
  out.caliper = new THREE.BoxGeometry(0.06, rimR * 0.42, rimR * 0.3);
  geoCache.set(k, out);
  return out;
}

// Build one wheel's parts: { spin } turns with the wheel, { fixed } (brakes) does not.
// Local +x faces out of the car.
export function buildAftermarket(styleId, finishId, R, tw, rimR, quality = 'high') {
  const st = wheelById(styleId);
  const fin = finishMat(finishById(finishId));
  const m = M();
  const G = wheelGeos(st, R, tw, rimR, quality);
  const spin = new THREE.Group();
  const fixed = new THREE.Group();
  const add = (parent, geo, mat, x = 0) => {
    const o = new THREE.Mesh(geo, mat);
    o.position.x = x;
    o.castShadow = true;
    parent.add(o);
    return o;
  };
  add(spin, G.tire, m.tire);
  add(spin, G.barrel, m.barrel);
  add(spin, G.lip, st.dish ? finishMat(finishById('chrome')) : fin, G.lipX);
  const faceX = G.lipX - 0.004 - G.dish;
  add(spin, G.face, fin, faceX);
  if (G.dishRing) {
    add(spin, G.dishRing, finishMat(finishById('chrome')), G.lipX - 0.002);
    add(spin, G.dishWall, finishMat(finishById('chrome')), G.lipX - G.dish / 2);
  }
  const hubX = faceX - (st.concave ?? 0);
  add(spin, G.hub, fin, hubX);
  if (quality !== 'low') {
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2;
      const l = add(spin, G.lug, m.lug, hubX + 0.016);
      l.position.y = Math.cos(a) * rimR * 0.1;
      l.position.z = Math.sin(a) * rimR * 0.1;
    }
  }
  add(fixed, G.disc, m.disc, -tw * 0.05);
  const cal = add(fixed, G.caliper, m.caliper, tw * 0.08);
  cal.position.set(tw * 0.08, rimR * 0.48, -rimR * 0.22);
  return { spin, fixed };
}

// Swap a built car's wheels for an aftermarket set. wheels: { style, finish }; 'stock' (or a
// car whose wheels could not be found in its model) keeps what the model has.
export function fitWheels(group, wheels, quality = 'high') {
  if (!wheels || !wheels.style || wheels.style === 'stock') return group;
  const ud = group.userData;
  if (!ud.wheels.every((w) => w.dims)) return group;
  for (const w of ud.wheels) {
    // detailed models carry a size measured to clear their fenders (render/wheelFit.js)
    const { R, tw, rimR, dx = 0 } = w.fitDims ?? w.dims;
    const spin = w.wheel.userData.spin;
    w.wheel.traverse((o) => { if (o.isMesh) o.visible = false; });
    const { spin: s, fixed } = buildAftermarket(wheels.style, wheels.finish, R, tw, rimR, quality);
    // detailed models keep both sides' wheels unrotated, so the right side faces -x
    const flip = !w.left && Math.abs(w.wheel.rotation.y) < 1;
    for (const part of [s, fixed]) {
      if (flip) part.rotation.y = Math.PI;
      part.position.x = dx;
    }
    spin.add(s);
    w.wheel.add(fixed);
  }
  ud.wheelSet = wheels.style;
  if (ud.fit) ud.limits = ud.fit.after;
  return group;
}
