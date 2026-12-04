// Real 3D car models (glTF). Each model is loaded once, sized to the real car's dimensions,
// split into a body and four wheels (so wheels steer and spin), and cloned per car with its
// own paint and brake lights.
import * as THREE from 'three';
import { makePaint } from './paint.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { modelFor } from '../data/carModels.js';
import { designFor } from './carModel.js';
import { measureFit } from './wheelFit.js';

const loader = new GLTFLoader();
loader.setMeshoptDecoder(MeshoptDecoder);
const templates = new Map(); // id (or id + ':lod') -> template group
const pending = new Map(); // same key -> promise
const listeners = new Set();
const key = (id, lod) => (lod ? id + ':lod' : id);

export const hasModel = (id) => !!modelFor(id);
// lod: the light version (about 50k triangles) used for rivals on track and on low graphics
export const modelReady = (id, lod = false) => templates.has(key(id, lod));
export function onModelReady(cb) {
  listeners.add(cb);
  return () => listeners.delete(cb);
}

// Start (or reuse) loading a car's model. Resolves to true when it is ready, false if the car
// has no model or it failed to load (the procedural model is used then).
export function loadCarModel(car, base = './', lod = false) {
  const m = modelFor(car.id);
  if (!m) return Promise.resolve(false);
  const k = key(car.id, lod);
  if (templates.has(k)) return Promise.resolve(true);
  if (!pending.has(k)) {
    const file = lod ? m.file.replace('models/', 'models/lod/') : m.file;
    pending.set(
      k,
      loader
        .loadAsync(base + file)
        .then((gltf) => {
          templates.set(k, prepare(gltf.scene, car, m));
          for (const cb of listeners) cb(car.id, lod);
          return true;
        })
        .catch((e) => {
          console.warn('car model failed', k, e);
          return false;
        }),
    );
  }
  return pending.get(k);
}

const luminance = (c) => 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b;

function triArea(geo, mw) {
  const p = geo.attributes.position;
  if (!p) return 0;
  const idx = geo.index;
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
  let area = 0;
  const n = idx ? idx.count : p.count;
  const step = Math.max(3, Math.floor(n / 3 / 2000) * 3); // sample large meshes
  for (let i = 0; i + 2 < n; i += step) {
    const i0 = idx ? idx.getX(i) : i, i1 = idx ? idx.getX(i + 1) : i + 1, i2 = idx ? idx.getX(i + 2) : i + 2;
    a.fromBufferAttribute(p, i0).applyMatrix4(mw); b.fromBufferAttribute(p, i1).applyMatrix4(mw); c.fromBufferAttribute(p, i2).applyMatrix4(mw);
    area += b.sub(a).cross(c.sub(a)).length() / 2;
  }
  return (area * step) / 3;
}

// Some files put all four wheels (or tires, rims, brakes) in one mesh. Cut those meshes
// into one per corner so each wheel can spin and steer on its own.
const wheelRe = /(tire|tyre|rubber|rim|wheel|brake|disc|disk|caliper|calliper|lug|bolt|nut|spoke|hub)/i;
function splitWheels(scene, d, cgShift, mb, sz) {
  const todo = [];
  scene.traverse((o) => {
    if (!o.isMesh || Array.isArray(o.material) || !o.geometry.index) return;
    mb.setFromObject(o);
    mb.getSize(sz);
    const low = sz.y < d.wheelD * 1.3 && (mb.min.y + mb.max.y) / 2 < d.wheelD * 0.7;
    if ((wheelRe.test(o.material.name ?? '') || low) && (sz.z > d.WB * 0.5 || sz.x > d.W * 0.5)) todo.push(o);
  });
  const v = new THREE.Vector3();
  for (const o of todo) {
    const geo = o.geometry, pos = geo.attributes.position, idx = geo.index;
    const parts = [[], [], [], []];
    for (let i = 0; i < idx.count; i += 3) {
      let x = 0, z = 0;
      for (let k = 0; k < 3; k++) { v.fromBufferAttribute(pos, idx.getX(i + k)).applyMatrix4(o.matrixWorld); x += v.x; z += v.z; }
      parts[(x > 0 ? 0 : 1) + (z / 3 > cgShift ? 0 : 2)].push(idx.getX(i), idx.getX(i + 1), idx.getX(i + 2));
    }
    if (parts.filter((p) => p.length).length < 2) continue;
    for (const p of parts) {
      if (!p.length) continue;
      const g0 = geo.clone();
      g0.setIndex(p);
      g0.clearGroups();
      const g = g0.toNonIndexed();
      g.computeBoundingBox();
      g.computeBoundingSphere();
      const mesh = new THREE.Mesh(g, o.material);
      mesh.name = o.name + ':part';
      mesh.position.copy(o.position);
      mesh.quaternion.copy(o.quaternion);
      mesh.scale.copy(o.scale);
      o.parent.add(mesh);
      mesh.updateMatrixWorld(true);
    }
    o.removeFromParent();
  }
}

// Move the triangles of mesh o that lie inside a wheel (a cylinder along x around c) into a
// new mesh, which is returned; o keeps the rest. o itself if all of it is inside, null if none.
function carve(o, c, r, hw) {
  if (Array.isArray(o.material)) return null;
  const geo = o.geometry, pos = geo.attributes.position;
  const n = geo.index ? geo.index.count : pos.count;
  const at = (i) => (geo.index ? geo.index.getX(i) : i);
  const v = new THREE.Vector3();
  const inside = [], rest = [];
  for (let i = 0; i < n; i += 3) {
    let ok = true;
    for (let k = 0; k < 3 && ok; k++) {
      v.fromBufferAttribute(pos, at(i + k)).applyMatrix4(o.matrixWorld);
      ok = Math.abs(v.x - c.x) < hw && Math.hypot(v.y - c.y, v.z - c.z) < r;
    }
    (ok ? inside : rest).push(at(i), at(i + 1), at(i + 2));
  }
  if (inside.length < 3) return null;
  if (rest.length < 3) return o; // all of it is in the wheel (its bounds counted unused vertices)
  const make = (ids) => {
    const g = geo.clone();
    g.setIndex(ids);
    g.clearGroups();
    return g;
  };
  const mesh = new THREE.Mesh(make(inside), o.material);
  o.geometry = make(rest);
  mesh.name = o.name + ':wheel';
  mesh.castShadow = o.castShadow;
  o.parent.add(mesh);
  mesh.position.copy(o.position);
  mesh.quaternion.copy(o.quaternion);
  mesh.scale.copy(o.scale);
  mesh.updateMatrixWorld(true);
  return mesh;
}

function prepare(scene, car, m) {
  const d = designFor(car);
  // keep the file's own node names out of the way of ours
  scene.traverse((o) => { if (o.name) o.name = 'm:' + o.name; });
  // baked ground-shadow planes would lift the car off the road (we draw our own blob)
  const drop = [];
  scene.traverse((o) => {
    if (!o.isMesh) return;
    const mats = Array.isArray(o.material) ? o.material : [o.material];
    if (mats.every((mt) => /shadow|ground|floor|plane/i.test(mt.name ?? '')) || /shadow|ground_?plane/i.test(o.name) || (m.hide && new RegExp(m.hide).test(o.name))) drop.push(o);
  });
  for (const o of drop) o.removeFromParent();
  const root = new THREE.Group();
  const body = new THREE.Group();
  body.name = 'body';
  root.add(body);
  const inner = new THREE.Group();
  const upright = new THREE.Group();
  upright.add(scene);
  inner.add(upright);
  inner.rotation.y = m.yaw ?? 0;
  body.add(inner);
  root.updateMatrixWorld(true);
  // size to the real length, sit the tires on the ground, center on the wheelbase like the
  // procedural model (so the physics reference point matches)
  let box = new THREE.Box3().setFromObject(inner);
  let size = box.getSize(new THREE.Vector3());
  if (size.y > size.x && size.y > size.z) {
    // modelled z-up: stand it on its wheels
    upright.rotation.x = -Math.PI / 2;
    root.updateMatrixWorld(true);
    box = new THREE.Box3().setFromObject(inner);
    size = box.getSize(new THREE.Vector3());
  }
  if (size.x > size.z) {
    // modelled along x: turn it so the length runs along z (m.yaw then picks the end)
    inner.rotation.y += Math.PI / 2;
    root.updateMatrixWorld(true);
    box = new THREE.Box3().setFromObject(inner);
    size = box.getSize(new THREE.Vector3());
  }
  const s = (m.scale ?? 1) * (d.L / size.z);
  inner.scale.setScalar(s);
  root.updateMatrixWorld(true);
  box = new THREE.Box3().setFromObject(inner);
  const L = box.max.z - box.min.z;
  const fFront = d.fOH / d.L;
  const fRear = (d.fOH + d.WB) / d.L;
  const zFront = box.max.z - fFront * L;
  const zRear = box.max.z - fRear * L;
  const cgShift = car.wheelbase * (1 - car.front) - d.WB / 2;
  inner.position.set(-(box.min.x + box.max.x) / 2, -box.min.y, -(zFront + zRear) / 2 + cgShift);
  root.updateMatrixWorld(true);

  // wheels: meshes whose bounds sit within a wheel-sized box around each expected hub
  const R = d.wheelD / 2;
  const hubs = [
    [1, d.WB / 2 + cgShift, true], [-1, d.WB / 2 + cgShift, true],
    [1, -d.WB / 2 + cgShift, false], [-1, -d.WB / 2 + cgShift, false],
  ];
  const groups = hubs.map(() => []);
  const mb = new THREE.Box3(), c = new THREE.Vector3(), sz = new THREE.Vector3();
  splitWheels(scene, d, cgShift, mb, sz);
  const meshes = [];
  scene.traverse((o) => { if (o.isMesh) meshes.push(o); });
  // candidates: wheel-sized or smaller, low down, out to the side; sorted biggest first
  const cands = [];
  for (const o of meshes) {
    mb.setFromObject(o);
    mb.getCenter(c);
    mb.getSize(sz);
    if (sz.y > R * 2.6 || sz.z > R * 2.6 || sz.x > d.W * 0.4 || c.y > R * 1.6 || Math.abs(c.x) < d.W * 0.2) continue;
    cands.push({ o, c: c.clone(), h: Math.max(sz.y, sz.z), w: sz.x });
  }
  cands.sort((a, b) => b.h - a.h);
  const tires = [];
  hubs.forEach(([side, z, front], i) => {
    const mine = cands.filter((k) => Math.sign(k.c.x) === side && (k.c.z > cgShift) === front && Math.abs(k.c.z - z) < d.WB * 0.35);
    // the tire is the biggest round thing in that corner; take what sits on its axle
    const tire = mine.find((k) => k.h > R * 1.4);
    if (!tire) return;
    tires[i] = tire;
    for (const k of mine) if (Math.hypot(k.c.y - tire.c.y, k.c.z - tire.c.z) < R * 0.6) groups[i].push(k.o);
  });
  const wheels = [];
  const found = groups.every((g) => g.length);
  hubs.forEach(([side, z, front], i) => {
    const holder = new THREE.Group();
    holder.name = 'wheel' + i;
    const wheel = new THREE.Group();
    wheel.name = 'tire';
    const spin = new THREE.Group();
    spin.name = 'spin';
    wheel.add(spin);
    holder.add(wheel);
    let center = new THREE.Vector3(side * (d.W / 2 - d.tireW / 2 - 0.05), R, z);
    if (found) {
      const wb = new THREE.Box3();
      for (const o of groups[i]) wb.expandByObject(o);
      wb.getCenter(center);
      center.y = Math.max(center.y, (wb.max.y - wb.min.y) / 2);
    }
    holder.position.copy(center);
    root.add(holder);
    root.updateMatrixWorld(true);
    if (found) for (const o of groups[i]) spin.attach(o);
    wheel.userData.spin = spin;
    // the tire's size, for swapping in aftermarket wheels (render/wheels.js)
    let dims = null;
    if (found) {
      // trust the model's tire within reason: some files' biggest round part in the corner is
      // a fender liner or suspension, so keep to the car's published tire size
      const t = tires[i];
      const clamp = THREE.MathUtils.clamp;
      const tR = clamp(t.h / 2, R * 0.92, R * 1.1);
      const rimR = clamp(Math.max(((d.rimIn ?? 17) * 0.0254) / 2, tR * 0.7), tR * 0.6, tR * 0.76);
      dims = { R: tR, tw: clamp(t.w, d.tireW * 0.85, d.tireW * 1.25), rimR, dx: clamp(t.c.x - center.x, -0.04, 0.04) };
      // loose wheel parts outside the groups (calipers, rim stripes): fixed to this corner so
      // an aftermarket set can hide them too
      const axle = center.clone().add(new THREE.Vector3(dims.dx, 0, 0));
      const tb = new THREE.Box3().setFromCenterAndSize(axle, new THREE.Vector3(dims.tw + 0.12, tR * 2 + 0.06, tR * 2 + 0.06));
      const ob = new THREE.Box3();
      for (const o of meshes) {
        if (groups.some((gr) => gr.includes(o)) || o.parent?.name === 'spin') continue;
        ob.setFromObject(o);
        if (ob.isEmpty() || !tb.intersectsBox(ob)) continue;
        const named = !Array.isArray(o.material) && wheelRe.test(o.material.name ?? '');
        if (tb.containsBox(ob) || (named && ob.getCenter(c).distanceTo(axle) < 0.15 && ob.getSize(sz).y < tR * 2.4 && sz.z < tR * 2.4 && sz.x < dims.tw * 1.6)) wheel.attach(o);
        else {
          // a bigger mesh with a bit of this wheel in it: cut out the triangles inside the tire
          const cut = carve(o, axle, tR * 0.97, dims.tw / 2 + 0.04);
          if (cut) wheel.attach(cut);
        }
      }
    }
    wheels.push({ holder, wheel, left: side > 0, front, sign: 1, dims });
  });

  // fix up colours: per-model tints for files that lost their textures, and tires that
  // came out grey
  const tints = Object.entries(m.tint ?? {}).map(([re, hex]) => [new RegExp(re, 'i'), hex]);
  const seen = new Set();
  root.traverse((o) => {
    if (!o.isMesh) return;
    for (const mt of Array.isArray(o.material) ? o.material : [o.material]) {
      if (seen.has(mt) || !mt.color) continue;
      seen.add(mt);
      // transmission makes three render the whole scene a second time each frame; plain
      // see-through glass looks the same at driving distance
      if (mt.transmission > 0) {
        mt.transparent = true;
        mt.opacity = Math.min(mt.opacity, 0.35);
        mt.depthWrite = false;
        mt.transmission = 0;
      }
      const t = tints.find(([re]) => re.test(mt.name ?? ''));
      if (t) mt.color.setHex(t[1]);
      else if (/(tire|tyre|rubber)/i.test(mt.name ?? '') && !/rim/i.test(mt.name) && !mt.map && luminance(mt.color) > 0.05) mt.color.setHex(0x161616);
    }
  });

  // materials: find the paint (by name, else the biggest coloured surface) and brake lights
  const area = new Map();
  body.traverse((o) => {
    if (!o.isMesh) return;
    o.castShadow = true;
    o.receiveShadow = false;
    const mats = Array.isArray(o.material) ? o.material : [o.material];
    for (const mt of mats) area.set(mt, (area.get(mt) ?? 0) + triArea(o.geometry, o.matrixWorld) / mats.length);
  });
  for (const w of wheels) w.holder.traverse((o) => { if (o.isMesh) o.castShadow = true; });
  const paintRe = m.paint ? new RegExp(m.paint, 'i') : /(car_?paint|paint|body|exterior|primary|carcolou?r|^m:?colou?r)/i;
  const glassRe = /(glass|window|windscreen|lens|light|lamp|chrome|tire|tyre|rubber|interior|plastic|black|grille|mirror|steering|seat|dash|plate|shadow|trim|carbon|(?<![a-z])rims?(?![a-z])|wheel|brake|disc|caliper|logo|badge|emblem|decal|engine)/i;
  let paints = [...area.keys()].filter((mt) => paintRe.test(mt.name) && !glassRe.test(mt.name));
  if (!paints.length) {
    const cands = [...area.entries()].filter(([mt]) => !glassRe.test(mt.name) && !mt.transparent && mt.color && luminance(mt.color) > 0.06).sort((a, b) => b[1] - a[1]);
    if (cands.length) paints = [cands[0][0]];
  }
  const lightRe = m.lights ? new RegExp(m.lights, 'i') : /(tail|brake|rear_?light|stop_?light|taillight)/i;
  const tails = [...area.keys()].filter((mt) => lightRe.test(mt.name));
  for (const mt of [...area.keys()]) {
    if (mt.isMeshStandardMaterial) mt.envMapIntensity = /glass|window|windscreen/i.test(mt.name) ? 1.6 : /chrome|metal|rim|wheel/i.test(mt.name) ? 1.4 : 1.0;
  }
  // merge to one mesh per material: models often have hundreds of parts
  merge(body, new Set(paints));
  for (const w of wheels) merge(w.wheel.userData.spin);
  // where the paint is, in car space: liveries are laid out across this box (render/paint.js)
  const paintBox = new THREE.Box3();
  const paintSet = new Set(paints);
  body.traverse((o) => { if (o.isMesh && paintSet.has(o.material)) { o.geometry.computeBoundingBox(); paintBox.union(o.geometry.boundingBox); } });
  const debug = { mats: [...area.entries()].sort((a, b) => b[1] - a[1]).slice(0, 24).map(([mt, a]) => `${mt.name}:${a.toFixed(2)}:${mt.color?.getHexString()}${mt.map ? ':map' : ''}`), paints: paints.map((p) => p.name), tails: tails.map((t) => t.name), wheelParts: groups.map((g) => g.length), found, wheelMats: [...new Set(groups.flat().flatMap((o) => (Array.isArray(o.material) ? o.material : [o.material]).map((mt) => `${mt.name}:${mt.color?.getHexString()}:${mt.map ? 'map' : '-'}`)))].slice(0, 8), dropped: drop.length };
  const fit = found ? measureFit(body, wheels) : null;
  root.userData = { debug, wheels, bodyGroup: body, paints, tails, length: L, width: d.W, height: d.H, model: true, fit, limits: fit?.stock ?? null, paintBox: paintBox.isEmpty() ? null : paintBox };

  // contact shadow
  const blob = new THREE.Mesh(new THREE.PlaneGeometry(d.W * 1.25, L * 1.08), new THREE.MeshBasicMaterial({ color: 0, transparent: true, opacity: 0.5, depthWrite: false }));
  blob.material.map = blobTex();
  blob.rotation.x = -Math.PI / 2;
  blob.position.set(0, 0.03, cgShift);
  blob.renderOrder = 1;
  root.add(blob);
  return root;
}

function merge(root, smooth = new Set()) {
  root.updateMatrixWorld(true);
  const inv = new THREE.Matrix4().copy(root.matrixWorld).invert();
  const meshes = [];
  root.traverse((o) => { if (o.isMesh && !o.isSkinnedMesh && !o.morphTargetInfluences) meshes.push(o); });
  if (meshes.length < 2) return;
  const buckets = new Map();
  for (const o of meshes) {
    const rel = new THREE.Matrix4().multiplyMatrices(inv, o.matrixWorld);
    let geo = o.geometry.index ? o.geometry.toNonIndexed() : o.geometry.clone();
    // quantized/normalized attributes from compressed files: make everything float first
    for (const k of Object.keys(geo.attributes)) {
      const a = geo.attributes[k];
      if (!(a.array instanceof Float32Array) || a.isInterleavedBufferAttribute) {
        const f = new Float32Array(a.count * a.itemSize);
        for (let i = 0; i < a.count; i++) for (let c = 0; c < a.itemSize; c++) f[i * a.itemSize + c] = a.getComponent(i, c);
        geo.setAttribute(k, new THREE.BufferAttribute(f, a.itemSize));
      }
    }
    geo.applyMatrix4(rel);
    if (rel.determinant() < 0) {
      // mirrored parts: flip winding so they don't render inside out
      const p = geo.attributes.position;
      for (const k of Object.keys(geo.attributes)) {
        const a = geo.attributes[k];
        for (let i = 0; i < p.count; i += 3) for (let c = 0; c < a.itemSize; c++) {
          const t = a.array[(i + 1) * a.itemSize + c];
          a.array[(i + 1) * a.itemSize + c] = a.array[(i + 2) * a.itemSize + c];
          a.array[(i + 2) * a.itemSize + c] = t;
        }
      }
    }
    const mats = Array.isArray(o.material) ? o.material : [o.material];
    const groups = Array.isArray(o.material) && geo.groups.length ? geo.groups : [{ start: 0, count: geo.attributes.position.count, materialIndex: 0 }];
    for (const gr of groups) {
      const mat = mats[gr.materialIndex];
      const sub = new THREE.BufferGeometry();
      for (const k of ['position', 'normal', 'uv']) {
        const a = geo.attributes[k];
        if (a) sub.setAttribute(k, new THREE.BufferAttribute(a.array.slice(gr.start * a.itemSize, (gr.start + gr.count) * a.itemSize), a.itemSize));
      }
      if (!sub.attributes.normal) sub.computeVertexNormals();
      if (!buckets.has(mat)) buckets.set(mat, []);
      buckets.get(mat).push(sub);
    }
  }
  for (const o of meshes) o.parent.remove(o);
  for (const [mat, geos] of buckets) {
    const withUv = geos.some((g) => g.attributes.uv);
    for (const g of geos) {
      if (withUv && !g.attributes.uv) g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2));
      if (!withUv) g.deleteAttribute('uv');
    }
    const merged = mergeGeometries(geos, false);
    if (!merged) continue;
    // body panels are often separate shells or have split normals along each seam: average
    // normals across shared edges so the paint reads as one smooth surface (sharp creases kept)
    if (smooth.has(mat)) smoothNormals(merged, 50);
    const mesh = new THREE.Mesh(merged, mat);
    mesh.castShadow = true;
    root.add(mesh);
  }
}

// Smooth vertex normals over every triangle that touches the same point (welded within ~1/4000
// of the part's size). Each face counts by its corner angle at the point, not its area: with
// area weights a long sliver next to a small face tilts the normal and the paint shows a zigzag
// of light and dark triangles. Faces bent more than creaseDeg are left out so real creases stay
// sharp, with a soft edge so faces near the limit don't flip in and out in a checker pattern.
export function smoothNormals(geo, creaseDeg = 50) {
  const pos = geo.attributes.position.array;
  const n = pos.length / 3;
  geo.computeBoundingBox();
  const size = geo.boundingBox.getSize(new THREE.Vector3()).length() || 1;
  const q = 4000 / size;
  const ids = new Int32Array(n);
  const table = new Map();
  for (let i = 0; i < n; i++) {
    const k = `${Math.round(pos[i * 3] * q)},${Math.round(pos[i * 3 + 1] * q)},${Math.round(pos[i * 3 + 2] * q)}`;
    let id = table.get(k);
    if (id === undefined) table.set(k, (id = table.size));
    ids[i] = id;
  }
  // unit face normals, and each corner's angle
  const faces = n / 3;
  const unit = new Float32Array(faces * 3);
  const corner = new Float32Array(n);
  const e1 = new THREE.Vector3(), e2 = new THREE.Vector3();
  const P = (i, v) => v.set(pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2]);
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
  for (let f = 0; f < faces; f++) {
    P(f * 3, a); P(f * 3 + 1, b); P(f * 3 + 2, c);
    e1.subVectors(b, a); e2.subVectors(c, a);
    const nx = e1.y * e2.z - e1.z * e2.y, ny = e1.z * e2.x - e1.x * e2.z, nz = e1.x * e2.y - e1.y * e2.x;
    const l = Math.hypot(nx, ny, nz);
    if (l > 0) unit.set([nx / l, ny / l, nz / l], f * 3);
    corner[f * 3] = e1.angleTo(e2) || 0;
    corner[f * 3 + 1] = e1.subVectors(a, b).angleTo(e2.subVectors(c, b)) || 0;
    corner[f * 3 + 2] = Math.max(0, Math.PI - corner[f * 3] - corner[f * 3 + 1]);
  }
  // corners around each welded point
  const count = new Int32Array(table.size + 1);
  for (let i = 0; i < n; i++) count[ids[i] + 1]++;
  for (let i = 1; i <= table.size; i++) count[i] += count[i - 1];
  const fill = count.slice();
  const around = new Int32Array(n);
  for (let i = 0; i < n; i++) around[fill[ids[i]]++] = i;
  const hard = Math.cos(THREE.MathUtils.degToRad(creaseDeg));
  const soft = Math.cos(THREE.MathUtils.degToRad(creaseDeg * 0.7));
  const out = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    const f = (i / 3) | 0;
    let x = 0, y = 0, z = 0;
    for (let j = count[ids[i]]; j < count[ids[i] + 1]; j++) {
      const k = around[j];
      const g = (k / 3) | 0;
      const d = unit[f * 3] * unit[g * 3] + unit[f * 3 + 1] * unit[g * 3 + 1] + unit[f * 3 + 2] * unit[g * 3 + 2];
      if (d <= hard) continue;
      const t = Math.min(1, (d - hard) / (soft - hard));
      const w = corner[k] * t * t * (3 - 2 * t);
      x += unit[g * 3] * w; y += unit[g * 3 + 1] * w; z += unit[g * 3 + 2] * w;
    }
    const l = Math.hypot(x, y, z);
    if (l > 1e-8) out.set([x / l, y / l, z / l], i * 3);
    else out.set([unit[f * 3], unit[f * 3 + 1], unit[f * 3 + 2]], i * 3);
  }
  geo.setAttribute('normal', new THREE.BufferAttribute(out, 3));
  return geo;
}

let tex;
function blobTex() {
  if (tex) return tex;
  const cv = document.createElement('canvas');
  cv.width = cv.height = 64;
  const g = cv.getContext('2d');
  const grd = g.createRadialGradient(32, 32, 6, 32, 32, 32);
  grd.addColorStop(0, 'rgba(0,0,0,1)');
  grd.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = grd;
  g.fillRect(0, 0, 64, 64);
  tex = new THREE.CanvasTexture(cv);
  return tex;
}

// A copy of a loaded model with its own paint job (colour string or paint object, see
// data/paint.js) and brake-light material.
export function instantiate(car, paint, lod = false) {
  const t = templates.get(key(car.id, lod)) ?? templates.get(key(car.id, !lod));
  const g = t.clone(true);
  const map = new Map();
  for (const p of t.userData.paints) {
    // the factory finish is a mostly diffuse base with a little metallic flake under a
    // satin-smooth clearcoat; a mirror-like coat shows every dent in the mesh as blotches
    const c = makePaint(paint, { box: t.userData.paintBox, normalMap: p.normalMap ?? null, side: p.side });
    map.set(p, c);
  }
  const tails = [];
  for (const tl of t.userData.tails) {
    const c = tl.clone();
    c.emissive = new THREE.Color(0xff1010);
    c.emissiveIntensity = 0.3;
    tails.push(c);
    map.set(tl, c);
  }
  g.traverse((o) => {
    if (!o.isMesh) return;
    if (Array.isArray(o.material)) o.material = o.material.map((mt) => map.get(mt) ?? mt);
    else if (map.has(o.material)) o.material = map.get(o.material);
  });
  const body = g.getObjectByName('body');
  const wheels = t.userData.wheels.map((w, i) => {
    const holder = g.getObjectByName('wheel' + i);
    const wheel = holder.getObjectByName('tire');
    wheel.userData = { spin: wheel.getObjectByName('spin') };
    return { holder, wheel, left: w.left, front: w.front, sign: 1, dims: w.dims, fitDims: w.fitDims };
  });
  const paintMat = map.values().next().value ?? null;
  g.userData = { ...t.userData, wheels, bodyGroup: body, paint: paintMat, tailMat: tails[0] ?? null, tailMats: tails };
  return g;
}
