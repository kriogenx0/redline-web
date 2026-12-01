// Real 3D car models (glTF). Each model is loaded once, sized to the real car's dimensions,
// split into a body and four wheels (so wheels steer and spin), and cloned per car with its
// own paint and brake lights.
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { modelFor } from '../data/carModels.js';
import { designFor } from './carModel.js';

const loader = new GLTFLoader();
loader.setMeshoptDecoder(MeshoptDecoder);
const templates = new Map(); // id -> template group
const pending = new Map(); // id -> promise
const listeners = new Set();

export const hasModel = (id) => !!modelFor(id);
export const modelReady = (id) => templates.has(id);
export function onModelReady(cb) {
  listeners.add(cb);
  return () => listeners.delete(cb);
}

// Start (or reuse) loading a car's model. Resolves to true when it is ready, false if the car
// has no model or it failed to load (the procedural model is used then).
export function loadCarModel(car, base = './') {
  const m = modelFor(car.id);
  if (!m) return Promise.resolve(false);
  if (templates.has(car.id)) return Promise.resolve(true);
  if (!pending.has(car.id)) {
    pending.set(
      car.id,
      loader
        .loadAsync(base + m.file)
        .then((gltf) => {
          templates.set(car.id, prepare(gltf.scene, car, m));
          for (const cb of listeners) cb(car.id);
          return true;
        })
        .catch((e) => {
          console.warn('car model failed', car.id, e);
          return false;
        }),
    );
  }
  return pending.get(car.id);
}

const luminance = (c) => 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b;
function triArea(geo) {
  const p = geo.attributes.position;
  if (!p) return 0;
  const idx = geo.index;
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
  let area = 0;
  const n = idx ? idx.count : p.count;
  const step = Math.max(3, Math.floor(n / 3 / 2000) * 3); // sample large meshes
  for (let i = 0; i + 2 < n; i += step) {
    const i0 = idx ? idx.getX(i) : i, i1 = idx ? idx.getX(i + 1) : i + 1, i2 = idx ? idx.getX(i + 2) : i + 2;
    a.fromBufferAttribute(p, i0); b.fromBufferAttribute(p, i1); c.fromBufferAttribute(p, i2);
    area += b.sub(a).cross(c.sub(a)).length() / 2;
  }
  return (area * step) / 3;
}

function prepare(scene, car, m) {
  const d = designFor(car);
  // keep the file's own node names out of the way of ours
  scene.traverse((o) => { if (o.name) o.name = 'm:' + o.name; });
  const root = new THREE.Group();
  const body = new THREE.Group();
  body.name = 'body';
  root.add(body);
  const inner = new THREE.Group();
  inner.add(scene);
  inner.rotation.y = m.yaw ?? 0;
  body.add(inner);
  root.updateMatrixWorld(true);
  // size to the real length, sit the tires on the ground, center on the wheelbase like the
  // procedural model (so the physics reference point matches)
  let box = new THREE.Box3().setFromObject(inner);
  const size = box.getSize(new THREE.Vector3());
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
  const meshes = [];
  scene.traverse((o) => { if (o.isMesh) meshes.push(o); });
  const mb = new THREE.Box3(), c = new THREE.Vector3(), sz = new THREE.Vector3();
  for (const o of meshes) {
    mb.setFromObject(o);
    mb.getCenter(c);
    mb.getSize(sz);
    if (sz.y > R * 2.4 || sz.z > R * 2.4 || c.y > R * 1.6) continue;
    hubs.forEach(([side, z], i) => {
      if (Math.sign(c.x) === side && Math.abs(c.x) > d.W * 0.25 && Math.abs(c.z - z) < R * 0.8) groups[i].push(o);
    });
  }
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
    wheels.push({ holder, wheel, left: side > 0, front, sign: 1 });
  });

  // materials: find the paint (by name, else the biggest coloured surface) and brake lights
  const area = new Map();
  body.traverse((o) => {
    if (!o.isMesh) return;
    o.castShadow = true;
    o.receiveShadow = false;
    const mats = Array.isArray(o.material) ? o.material : [o.material];
    for (const mt of mats) area.set(mt, (area.get(mt) ?? 0) + triArea(o.geometry) * s * s / mats.length);
  });
  for (const w of wheels) w.holder.traverse((o) => { if (o.isMesh) o.castShadow = true; });
  const paintRe = m.paint ? new RegExp(m.paint, 'i') : /(car_?paint|paint|body|exterior)/i;
  const glassRe = /(glass|window|windscreen|lens|light|lamp|chrome|tire|tyre|rubber|interior|plastic|black|grille|mirror)/i;
  let paints = [...area.keys()].filter((mt) => paintRe.test(mt.name) && !glassRe.test(mt.name));
  if (!paints.length) {
    const cands = [...area.entries()].filter(([mt]) => !glassRe.test(mt.name) && !mt.transparent && mt.color && luminance(mt.color) > 0.06).sort((a, b) => b[1] - a[1]);
    if (cands.length) paints = [cands[0][0]];
  }
  const lightRe = m.lights ? new RegExp(m.lights, 'i') : /(tail|brake|rear_?light|stop_?light|taillight)/i;
  const tails = [...area.keys()].filter((mt) => lightRe.test(mt.name));
  for (const mt of [...area.keys()]) {
    if (mt.isMeshStandardMaterial) mt.envMapIntensity = /glass|window|windscreen/i.test(mt.name) ? 2.2 : /chrome|metal|rim|wheel/i.test(mt.name) ? 1.8 : 1.3;
  }
  // merge to one mesh per material: models often have hundreds of parts
  merge(body);
  for (const w of wheels) merge(w.wheel.userData.spin);
  root.userData = { wheels, bodyGroup: body, paints, tails, length: L, width: d.W, height: d.H, model: true };

  // contact shadow
  const blob = new THREE.Mesh(new THREE.PlaneGeometry(d.W * 1.25, L * 1.08), new THREE.MeshBasicMaterial({ color: 0, transparent: true, opacity: 0.5, depthWrite: false }));
  blob.material.map = blobTex();
  blob.rotation.x = -Math.PI / 2;
  blob.position.set(0, 0.03, cgShift);
  blob.renderOrder = 1;
  root.add(blob);
  return root;
}

function merge(root) {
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
    const mesh = new THREE.Mesh(merged, mat);
    mesh.castShadow = true;
    root.add(mesh);
  }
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

// A copy of a loaded model with its own paint colour and brake-light material.
export function instantiate(car, color) {
  const t = templates.get(car.id);
  const g = t.clone(true);
  const map = new Map();
  for (const p of t.userData.paints) {
    // real car paint: metallic base under a glossy clearcoat
    const c = new THREE.MeshPhysicalMaterial({ color: new THREE.Color(color), metalness: 0.5, roughness: 0.42, clearcoat: 1, clearcoatRoughness: 0.03, envMapIntensity: 1.8, normalMap: p.normalMap ?? null, side: p.side });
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
    return { holder, wheel, left: w.left, front: w.front, sign: 1 };
  });
  const paint = map.values().next().value ?? null;
  g.userData = { ...t.userData, wheels, bodyGroup: body, paint, tailMat: tails[0] ?? null, tailMats: tails };
  return g;
}
