// Builds the 3D scenery for a track: ground, road ribbon, kerbs, barriers, trees, stands.
import * as THREE from 'three';
import { rng, hashString } from '../sim/math.js';
import { buildTrackside } from './trackside.js';

const COLORS = {
  asphalt: '#3b3d42',
  concrete: '#8d8d88',
  dirt: '#7a5a3c',
  gravel: '#8f8576',
  grass: '#4f7536',
  sand: '#c9ad7a',
  snow: '#e9eef3',
  mud: '#4f3b28',
  prepped: '#2a2a2c',
  kerb: '#c33',
};

function noiseTexture(base, { size = 256, grain = 26, streaks = false, repeat = 1, patches = 0 } = {}) {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const g = c.getContext('2d');
  g.fillStyle = base;
  g.fillRect(0, 0, size, size);
  const r = rng(hashString(base) + size);
  // soft lighter and darker patches so open ground isn't one flat color under strong sun
  for (let k = 0; k < patches; k++) {
    const x = r() * size;
    const y = r() * size;
    const rad = size * (0.05 + r() * 0.18);
    const light = r() < 0.5;
    for (const ox of [-size, 0, size]) {
      for (const oy of [-size, 0, size]) {
        const grd = g.createRadialGradient(x + ox, y + oy, 0, x + ox, y + oy, rad);
        grd.addColorStop(0, light ? 'rgba(255,240,170,0.10)' : 'rgba(20,30,0,0.13)');
        grd.addColorStop(1, 'rgba(0,0,0,0)');
        g.fillStyle = grd;
        g.fillRect(x + ox - rad, y + oy - rad, rad * 2, rad * 2);
      }
    }
  }
  const img = g.getImageData(0, 0, size, size);
  const d = img.data;
  for (let i = 0; i < d.length; i += 4) {
    const n = (r() - 0.5) * grain;
    d[i] = Math.max(0, Math.min(255, d[i] + n));
    d[i + 1] = Math.max(0, Math.min(255, d[i + 1] + n));
    d[i + 2] = Math.max(0, Math.min(255, d[i + 2] + n));
  }
  g.putImageData(img, 0, 0);
  if (streaks) {
    g.globalAlpha = 0.06;
    for (let k = 0; k < 40; k++) {
      g.fillStyle = r() < 0.5 ? '#000' : '#fff';
      g.fillRect(r() * size, 0, 1 + r() * 3, size);
    }
    g.globalAlpha = 1;
  }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  t.repeat.set(repeat, repeat);
  return t;
}

const texCache = new Map();
function surfaceMaterial(kind) {
  if (texCache.has(kind)) return texCache.get(kind);
  const base = COLORS[kind] ?? COLORS.asphalt;
  const map = noiseTexture(base, { grain: kind === 'asphalt' ? 22 : 40, streaks: kind === 'asphalt' || kind === 'dirt', patches: ['grass', 'sand', 'dirt', 'mud', 'snow', 'gravel'].includes(kind) ? 26 : 0 });
  const mat = new THREE.MeshStandardMaterial({ map, roughness: kind === 'snow' ? 0.7 : 0.95, metalness: 0 });
  texCache.set(kind, mat);
  return mat;
}

export function themeFor(track, venue) {
  const s = track.surfaceName;
  if (s === 'snow') return 'snow';
  if (s === 'sand') return 'desert';
  if (venue?.type === 'stage' && /canyon/i.test(venue.name)) return 'desert';
  if (/Bahrain|Yas|Losail|Jeddah|Las Vegas|Phoenix|Kyalami|Mexico|Rodr/i.test(venue?.name ?? '')) return 'desert';
  if (/Marina|Monaco|Baku|Vegas|Miami/i.test(venue?.name ?? '')) return 'city';
  return 'green';
}

// Build a strip between lateral offsets a and b (left +) along the track.
function strip(track, a, b, { yLift = 0, step = 1, uScale = 0.1, vScale = 0.25, from = 0, to = null, heightFn = null } = {}) {
  const n = track.n;
  const end = to ?? (track.closed ? n : n - 1);
  const pos = [];
  const uv = [];
  const idx = [];
  let row = 0;
  for (let k = from; k <= end; k += step) {
    const i = track.idx(k);
    const nx = track.tz[i];
    const nz = -track.tx[i];
    const cx = track.x[i];
    const cz = track.z[i];
    let la = typeof a === 'function' ? a(i) : a;
    let lb = typeof b === 'function' ? b(i) : b;
    if (la < lb) [la, lb] = [lb, la];
    const ax = cx + nx * la;
    const az = cz + nz * la;
    const bx = cx + nx * lb;
    const bz = cz + nz * lb;
    const h = heightFn ?? ((x, z, lat) => heightAtLat(track, i, lat));
    pos.push(ax, h(ax, az, la) + yLift, az, bx, h(bx, bz, lb) + yLift, bz);
    const s = track.s[i] + (k >= n ? track.length : 0);
    uv.push(la * vScale, s * uScale, lb * vScale, s * uScale);
    if (row > 0) {
      const p = (row - 1) * 2;
      idx.push(p, p + 1, p + 2, p + 1, p + 3, p + 2);
    }
    row++;
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  return geo;
}

function heightAtLat(track, i, lat) {
  const hw = track.halfW[i];
  const l = Math.max(-hw - 2, Math.min(hw + 2, lat));
  let h = track.y[i] + Math.max(0, hw - track.bankDir[i] * l) * Math.tan(track.bank[i]);
  if (track.def.edgeRise) h += Math.min(Math.max(0, Math.abs(lat) - hw), 30) * track.def.edgeRise;
  return h;
}

export function buildWorld(track, venue, quality) {
  const root = new THREE.Group();
  const seed = hashString(track.id ?? track.name ?? 'x');
  const r = rng(seed);
  const theme = themeFor(track, venue);
  const b = track.bounds();
  const cx = (b.minX + b.maxX) / 2;
  const cz = (b.minZ + b.maxZ) / 2;
  const span = Math.max(b.maxX - b.minX, b.maxZ - b.minZ) + 1200;
  const groundKind = theme === 'snow' ? 'snow' : theme === 'desert' ? 'sand' : track.runoff === 'mud' ? 'mud' : 'grass';
  const groundMat = surfaceMaterial(groundKind).clone();
  groundMat.map = groundMat.map.clone();
  groundMat.map.repeat.set(span / 18, span / 18);
  groundMat.map.needsUpdate = true;
  let minY = 0;
  if (track.kind !== 'arena') for (let i = 0; i < track.n; i++) minY = Math.min(minY, track.y[i]);
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(span, span), groundMat);
  ground.rotation.x = -Math.PI / 2;
  ground.position.set(cx, minY - 0.25, cz);
  ground.receiveShadow = true;
  root.add(ground);

  if (track.kind === 'arena') {
    buildArena(root, track);
    return { root, theme };
  }

  const roadMat = surfaceMaterial(track.surfaceName);
  const runMat = surfaceMaterial(track.runoff === 'concrete' ? 'concrete' : track.runoff);
  // runoff (under the road so the road sits on top)
  const hw = (i) => track.halfW[i];
  const wall = (i) => track.wallAt(i);
  const run1 = new THREE.Mesh(strip(track, (i) => hw(i) - 0.2, (i) => wall(i) + 0.5, { yLift: 0.01 }), runMat);
  const run2 = new THREE.Mesh(strip(track, (i) => -wall(i) - 0.5, (i) => -hw(i) + 0.2, { yLift: 0.01 }), runMat);
  run1.receiveShadow = run2.receiveShadow = true;
  root.add(run1, run2);
  const road = new THREE.Mesh(strip(track, (i) => hw(i), (i) => -hw(i), { yLift: 0.05, uScale: 0.08, vScale: 0.08 }), roadMat);
  road.receiveShadow = true;
  root.add(road);
  if (track.mixed) {
    for (const [a, bb, s] of track.mixed) {
      const from = Math.floor(a * track.n);
      const to = Math.floor(bb * track.n);
      const m = new THREE.Mesh(strip(track, (i) => hw(i), (i) => -hw(i), { yLift: 0.07, from, to }), surfaceMaterial(s));
      m.receiveShadow = true;
      root.add(m);
    }
  }
  // edge lines on paved tracks
  if (track.surfaceName === 'asphalt' || track.surfaceName === 'concrete') {
    const lineMat = new THREE.MeshStandardMaterial({ color: 0xeeeeee, roughness: 0.8 });
    for (const side of [1, -1]) {
      const l = new THREE.Mesh(strip(track, (i) => side * (hw(i) - 0.25), (i) => side * (hw(i) - 0.55), { yLift: 0.08 }), lineMat);
      root.add(l);
    }
    if (track.kind === 'drag') {
      const c = new THREE.Mesh(strip(track, 0.12, -0.12, { yLift: 0.08 }), lineMat);
      root.add(c);
    }
  }
  // kerbs where the track bends hard
  if (track.def.kerbs !== false && track.surfaceName === 'asphalt') {
    const kerbTex = (() => {
      const c = document.createElement('canvas');
      c.width = 4;
      c.height = 32;
      const g = c.getContext('2d');
      g.fillStyle = '#d22';
      g.fillRect(0, 0, 4, 16);
      g.fillStyle = '#eee';
      g.fillRect(0, 16, 4, 16);
      const t = new THREE.CanvasTexture(c);
      t.wrapS = t.wrapT = THREE.RepeatWrapping;
      t.colorSpace = THREE.SRGBColorSpace;
      t.magFilter = THREE.NearestFilter;
      return t;
    })();
    const kerbMat = new THREE.MeshStandardMaterial({ map: kerbTex, roughness: 0.7 });
    let start = -1;
    for (let k = 0; k <= track.n; k++) {
      const i = track.idx(k);
      const on = k < track.n && Math.abs(track.curv[i]) > 0.006;
      if (on && start < 0) start = k;
      if (!on && start >= 0) {
        if (k - start > 3) {
          const inside = Math.sign(track.curv[track.idx(Math.floor((start + k) / 2))]);
          for (const side of [inside, -inside]) {
            const geo = strip(track, (j) => side * hw(j), (j) => side * (hw(j) + 1.2), { yLift: 0.09, from: start, to: k, uScale: 0.25 });
            root.add(new THREE.Mesh(geo, kerbMat));
          }
        }
        start = -1;
      }
    }
  }
  // barriers
  if (track.walls !== false) {
    const isStage = track.kind === 'stage';
    const wallMat = new THREE.MeshStandardMaterial({
      color: isStage ? (theme === 'snow' ? 0xf2f5f8 : 0x5d4b33) : track.def.apron ? 0xdedede : 0xb9bcc0,
      roughness: 0.85,
    });
    const wallH = isStage ? 0.7 : track.def.apron ? 1.3 : 1.0;
    for (const side of [1, -1]) {
      const pos = [];
      const idx = [];
      let row = 0;
      const end = track.closed ? track.n : track.n - 1;
      for (let k = 0; k <= end; k += 2) {
        const i = track.idx(k);
        const w = side * (track.wallAt(i) + 0.3);
        const x = track.x[i] + track.tz[i] * w;
        const z = track.z[i] - track.tx[i] * w;
        const y = heightAtLat(track, i, w);
        pos.push(x, y - 0.3, z, x, y + wallH, z);
        if (row > 0) {
          const p = (row - 1) * 2;
          if (side > 0) idx.push(p, p + 2, p + 1, p + 1, p + 2, p + 3);
          else idx.push(p, p + 1, p + 2, p + 1, p + 3, p + 2);
        }
        row++;
      }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      geo.setIndex(idx);
      geo.computeVertexNormals();
      const mesh = new THREE.Mesh(geo, wallMat);
      mesh.material.side = THREE.DoubleSide;
      mesh.castShadow = quality !== 'low';
      mesh.receiveShadow = true;
      root.add(mesh);
    }
  }
  buildTrackside(root, track, quality, heightAtLat, track.def.apron ? 1.3 : 1.0);
  // start / finish
  const check = (() => {
    const c = document.createElement('canvas');
    c.width = c.height = 16;
    const g = c.getContext('2d');
    for (let y = 0; y < 4; y++) for (let x = 0; x < 4; x++) {
      g.fillStyle = (x + y) % 2 ? '#111' : '#fff';
      g.fillRect(x * 4, y * 4, 4, 4);
    }
    const t = new THREE.CanvasTexture(c);
    t.magFilter = THREE.NearestFilter;
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    return t;
  })();
  const lineAt = (s) => {
    const p = track.poseAt(s, 0);
    const i = p.i;
    const w = track.halfW[i] * 2;
    const tex = check.clone();
    tex.repeat.set(w / 1.2, 1);
    tex.needsUpdate = true;
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, 1.6), new THREE.MeshStandardMaterial({ map: tex, roughness: 0.8 }));
    m.rotation.x = -Math.PI / 2;
    m.rotation.z = p.yaw + Math.PI / 2;
    m.position.set(p.x, track.y[i] + 0.1, p.z);
    m.rotation.order = 'YXZ';
    m.rotation.set(-Math.PI / 2, 0, 0);
    const holder = new THREE.Group();
    holder.position.set(p.x, track.y[i] + 0.1, p.z);
    holder.rotation.y = p.yaw;
    m.position.set(0, 0, 0);
    m.rotation.set(-Math.PI / 2, 0, 0);
    holder.add(m);
    // gantry
    const postMat = new THREE.MeshStandardMaterial({ color: 0x333333, roughness: 0.5, metalness: 0.5 });
    for (const sd of [-1, 1]) {
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.35, 6, 0.35), postMat);
      post.position.set(sd * (w / 2 + 1.2), 3, 0);
      post.castShadow = true;
      holder.add(post);
    }
    const beam = new THREE.Mesh(new THREE.BoxGeometry(w + 2.8, 0.9, 0.4), new THREE.MeshStandardMaterial({ color: 0xb01010, roughness: 0.6 }));
    beam.position.y = 6;
    beam.castShadow = true;
    holder.add(beam);
    root.add(holder);
  };
  if (track.kind === 'drag') {
    lineAt(40);
    lineAt(40 + 402.3);
    buildTree(root, track);
  } else if (track.closed) lineAt(0);
  else {
    lineAt(12);
    lineAt(track.length - 6);
  }

  // trees and stands
  if (quality !== 'low' || true) scatterTrees(root, track, theme, r, quality);
  if (track.def.apron || venue?.type === 'drag') buildStands(root, track, r);
  if (theme === 'city') buildCity(root, track, r);
  return { root, theme };
}

function scatterTrees(root, track, theme, r, quality) {
  const count = quality === 'low' ? 500 : quality === 'medium' ? 1100 : 1800;
  const trunkGeo = new THREE.CylinderGeometry(0.18, 0.25, 2.2, 6);
  trunkGeo.translate(0, 1.1, 0);
  let crownGeo;
  let crownMat;
  if (theme === 'desert') {
    crownGeo = new THREE.DodecahedronGeometry(1.1, 0);
    crownGeo.translate(0, 0.6, 0);
    crownMat = new THREE.MeshStandardMaterial({ color: 0x6f7a3d, roughness: 1 });
  } else if (theme === 'snow' || track.kind === 'stage') {
    crownGeo = new THREE.ConeGeometry(2.2, 7, 7);
    crownGeo.translate(0, 5.6, 0);
    crownMat = new THREE.MeshStandardMaterial({ color: theme === 'snow' ? 0x2e4a3a : 0x24452a, roughness: 1 });
  } else {
    crownGeo = new THREE.IcosahedronGeometry(2.6, 1);
    crownGeo.translate(0, 4.6, 0);
    crownMat = new THREE.MeshStandardMaterial({ color: 0x3b6b2d, roughness: 1 });
  }
  const trunkMat = new THREE.MeshStandardMaterial({ color: 0x5a4030, roughness: 1 });
  const trunks = new THREE.InstancedMesh(trunkGeo, trunkMat, count);
  const crowns = new THREE.InstancedMesh(crownGeo, crownMat, count);
  trunks.castShadow = crowns.castShadow = quality !== 'low';
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const sc = new THREE.Vector3();
  const pos = new THREE.Vector3();
  const color = new THREE.Color();
  let placed = 0;
  const hint = { i: -1 };
  for (let tries = 0; tries < count * 4 && placed < count; tries++) {
    const i = Math.floor(r() * track.n);
    const side = r() < 0.5 ? -1 : 1;
    const d = track.wallAt(i) + 6 + Math.pow(r(), 1.6) * 160;
    const x = track.x[i] + track.tz[i] * d * side + (r() - 0.5) * 20;
    const z = track.z[i] - track.tx[i] * d * side + (r() - 0.5) * 20;
    hint.i = -1;
    const nq = track.nearest(x, z, hint);
    if (Math.abs(nq.lat) < track.wallAt(nq.i) + 5) continue;
    const s = 0.7 + r() * 0.8;
    pos.set(x, track.y[nq.i] - 0.2, z);
    q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), r() * 6.28);
    sc.set(s, s * (0.85 + r() * 0.4), s);
    m.compose(pos, q, sc);
    trunks.setMatrixAt(placed, m);
    crowns.setMatrixAt(placed, m);
    color.setHSL(0.27 + (r() - 0.5) * 0.06, 0.4, 0.3 + r() * 0.12);
    crowns.setColorAt(placed, color);
    placed++;
  }
  trunks.count = crowns.count = placed;
  root.add(trunks, crowns);
}

function buildStands(root, track, r) {
  const mat = new THREE.MeshStandardMaterial({ color: 0x8a8f99, roughness: 0.8 });
  const seatMat = new THREE.MeshStandardMaterial({ color: 0x2c4f8a, roughness: 0.7 });
  const startS = track.kind === 'drag' ? 40 : 0;
  const len = track.kind === 'drag' ? 400 : Math.min(500, track.length * 0.2);
  for (let s = startS - len / 2; s < startS + len / 2; s += 40) {
    const p = track.poseAt(s, -(track.wallAt(track.poseAt(s).i) + 12));
    const g = new THREE.Group();
    g.position.set(p.x, track.y[p.i], p.z);
    g.rotation.y = p.yaw;
    for (let k = 0; k < 6; k++) {
      const step = new THREE.Mesh(new THREE.BoxGeometry(6 + k * 2, 0.9, 38), k % 2 ? seatMat : mat);
      step.position.set(-k * 1.2 - 3, k * 0.9 + 0.45, 0);
      step.castShadow = true;
      step.receiveShadow = true;
      g.add(step);
    }
    root.add(g);
  }
}

function buildCity(root, track, r) {
  const mats = [0x8b8f98, 0x6d7380, 0xa49b8f, 0x56606e].map((c) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.85 }));
  const hint = { i: -1 };
  for (let k = 0; k < 140; k++) {
    const i = Math.floor(r() * track.n);
    const side = r() < 0.5 ? -1 : 1;
    const d = track.wallAt(i) + 14 + r() * 60;
    const x = track.x[i] + track.tz[i] * d * side;
    const z = track.z[i] - track.tx[i] * d * side;
    hint.i = -1;
    const nq = track.nearest(x, z, hint);
    const w = 12 + r() * 18;
    if (Math.abs(nq.lat) < track.wallAt(nq.i) + w * 0.75) continue;
    const h = 10 + Math.pow(r(), 2) * 70;
    const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, w * (0.7 + r() * 0.6)), mats[k % mats.length]);
    b.position.set(x, track.y[nq.i] + h / 2 - 0.2, z);
    b.rotation.y = Math.atan2(track.tx[i], track.tz[i]);
    b.castShadow = true;
    b.receiveShadow = true;
    root.add(b);
  }
}

function buildArena(root, arena) {
  const mat = surfaceMaterial(arena.surfaceName);
  const floor = new THREE.Mesh(new THREE.CircleGeometry(arena.radius + 4, 64), mat);
  floor.rotation.x = -Math.PI / 2;
  floor.position.y = 0.02;
  floor.receiveShadow = true;
  root.add(floor);
  const wall = new THREE.Mesh(
    new THREE.CylinderGeometry(arena.radius, arena.radius, 1.6, 64, 1, true),
    new THREE.MeshStandardMaterial({ color: 0xcfd2d6, roughness: 0.8, side: THREE.DoubleSide }),
  );
  wall.position.y = 0.8;
  wall.receiveShadow = true;
  root.add(wall);
  // tire stacks along the wall
  const tireGeo = new THREE.TorusGeometry(0.35, 0.15, 6, 12);
  tireGeo.rotateX(Math.PI / 2);
  const tires = new THREE.InstancedMesh(tireGeo, new THREE.MeshStandardMaterial({ color: 0x111111, roughness: 0.9 }), 400);
  const m = new THREE.Matrix4();
  let n = 0;
  for (let a = 0; a < Math.PI * 2 && n < 396; a += 0.7 / arena.radius) {
    for (let h = 0; h < 3 && n < 400; h++) {
      m.makeTranslation(Math.sin(a) * (arena.radius - 0.6), 0.15 + h * 0.3, Math.cos(a) * (arena.radius - 0.6));
      tires.setMatrixAt(n++, m);
    }
  }
  tires.count = n;
  root.add(tires);
  // stands
  const seat = new THREE.MeshStandardMaterial({ color: 0x8a3030, roughness: 0.8 });
  for (let k = 0; k < 5; k++) {
    const ring = new THREE.Mesh(new THREE.CylinderGeometry(arena.radius + 4 + k * 1.6, arena.radius + 4 + k * 1.6, 0.8, 64, 1, true), seat);
    ring.position.y = 1.2 + k * 0.9;
    ring.material.side = THREE.DoubleSide;
    root.add(ring);
  }
}

function buildTree(root, track) {
  const p = track.poseAt(40, 0);
  const g = new THREE.Group();
  g.position.set(p.x, 0, p.z);
  g.rotation.y = p.yaw;
  const pole = new THREE.Mesh(new THREE.BoxGeometry(0.3, 3.4, 0.3), new THREE.MeshStandardMaterial({ color: 0x222222 }));
  pole.position.set(0, 1.7, 3);
  g.add(pole);
  const lights = [];
  const colors = [0xffb000, 0xffb000, 0xffb000, 0x00ff40, 0xff0000];
  colors.forEach((c, k) => {
    for (const sd of [-1, 1]) {
      const mat = new THREE.MeshStandardMaterial({ color: 0x111111, emissive: c, emissiveIntensity: 0.05 });
      const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.13, 10, 8), mat);
      bulb.position.set(sd * 0.32, 3.1 - k * 0.42, 3);
      g.add(bulb);
      lights.push({ mat, stage: k, side: sd });
    }
  });
  root.add(g);
  root.userData.tree = lights;
}

export function setTreeLights(root, stage, foul) {
  const lights = root.userData.tree;
  if (!lights) return;
  for (const l of lights) {
    let on = false;
    if (l.stage < 3) on = stage === l.stage + 1 || (stage >= 1 && stage <= 3 && l.stage < stage);
    if (l.stage === 3) on = stage >= 4 && !foul;
    if (l.stage === 4) on = foul;
    l.mat.emissiveIntensity = on ? 3 : 0.05;
  }
}
