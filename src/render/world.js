// Builds the 3D scenery for a track: ground, road ribbon, kerbs, barriers, trees, stands.
import * as THREE from 'three';
import { rng, hashString } from '../sim/math.js';
import { buildTrackside } from './trackside.js';
import { groundTextures, wallTextures, kerbTextures } from './textures.js';

const texCache = new Map();
// Ground surfaces with a color map, small-scale bumps (normal map) and varied shine (roughness
// map), so sunlight picks out the stones in the asphalt and the blades in the grass.
function surfaceMaterial(kind, quality = 'high') {
  const key = kind + ':' + quality;
  if (texCache.has(key)) return texCache.get(key);
  const t = groundTextures(kind, quality);
  const mat = new THREE.MeshStandardMaterial({ map: t.map, normalMap: t.normalMap, roughnessMap: t.roughnessMap, roughness: 1, metalness: 0 });
  const ns = kind === 'asphalt' || kind === 'concrete' ? 0.6 : 0.9;
  mat.normalScale.set(ns, ns);
  antiTile(mat, kind);
  texCache.set(key, mat);
  return mat;
}

// How strongly each surface's brightness wanders over tens of meters.
const PATCHINESS = { grass: 0.8, mud: 0.4, dirt: 0.4, sand: 0.32, snow: 0.14, gravel: 0.3, asphalt: 0.18, concrete: 0.2, prepped: 0.1 };

// Breaks up the visible repeat of a tiled ground texture. Every few tiles the texture is
// sampled at a different offset, blended smoothly across the seams (after Inigo Quilez's
// "texture repetition" trick), and the color drifts lighter and darker in irregular patches
// tens of meters across. Color, bumps and shine all use the same offsets, so they stay in step.
function antiTile(mat, kind, extra = '') {
  const amount = (PATCHINESS[kind] ?? 0.2).toFixed(3);
  mat.onBeforeCompile = (sh) => {
    sh.fragmentShader = sh.fragmentShader
      .replace(
        'void main() {',
        `float atHash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
        float atNoise(vec2 p) {
          vec2 i = floor(p);
          vec2 f = fract(p);
          f = f * f * (3.0 - 2.0 * f);
          return mix(mix(atHash(i), atHash(i + vec2(1.0, 0.0)), f.x), mix(atHash(i + vec2(0.0, 1.0)), atHash(i + vec2(1.0)), f.x), f.y);
        }
        vec4 atSample(sampler2D t, vec2 uv, vec2 a, vec2 b, float w) {
          vec2 dx = dFdx(uv);
          vec2 dy = dFdy(uv);
          return mix(textureGrad(t, uv + a, dx, dy), textureGrad(t, uv + b, dx, dy), w);
        }
        void main() {`,
      )
      .replace(
        '#include <map_fragment>',
        `float atK = atNoise(vMapUv * 0.37) * 8.0;
        float atI = floor(atK);
        vec2 atA = sin(vec2(3.0, 7.0) * atI);
        vec2 atB = sin(vec2(3.0, 7.0) * (atI + 1.0));
        float atW = smoothstep(0.25, 0.75, fract(atK));
        ${THREE.ShaderChunk.map_fragment.replace('texture2D( map, vMapUv )', 'atSample( map, vMapUv, atA, atB, atW )')}
        // the same texture at a third the scale, mixed in, hides the tile grid up close
        diffuseColor.rgb = mix(diffuseColor.rgb, atSample(map, vMapUv * 0.31 + 0.5, atB, atA, atW).rgb, 0.35);
        float atM = (atNoise(vMapUv * 0.41 + 3.7) - 0.5) + 0.7 * (atNoise(vMapUv * 0.093 + 11.0) - 0.5);
        diffuseColor.rgb *= 1.0 + ${amount} * atM;
        diffuseColor.rgb *= mix(vec3(1.0), vec3(1.2, 1.05, 0.7), ${amount} * smoothstep(0.4, 0.8, atNoise(vMapUv * 0.06 + 5.0)));
        ${extra}`,
      )
      .replace('#include <roughnessmap_fragment>', THREE.ShaderChunk.roughnessmap_fragment.replace('texture2D( roughnessMap, vRoughnessMapUv )', 'atSample( roughnessMap, vRoughnessMapUv, atA, atB, atW )'))
      .replace('#include <normal_fragment_maps>', THREE.ShaderChunk.normal_fragment_maps.replaceAll('texture2D( normalMap, vNormalMapUv )', 'atSample( normalMap, vNormalMapUv, atA, atB, atW )'));
  };
  mat.customProgramCacheKey = () => `antitile:${amount}:${extra}`;
  return mat;
}

// A copy of a surface material that keeps the anti-repeat shader (clones drop onBeforeCompile).
function surfaceCopy(kind, quality, extra = '') {
  return antiTile(surfaceMaterial(kind, quality).clone(), kind, extra);
}

// Mown grass beside the track: alternating light and dark stripes along it, about 2 m wide.
function mownMaterial(kind, quality) {
  return surfaceCopy(kind, quality, 'diffuseColor.rgb *= 1.0 + 0.09 * smoothstep(-0.25, 0.25, sin(vMapUv.x * 6.2832));');
}

// Gentle color drift over tens of meters (vertex colors), so the tiled texture doesn't repeat
// visibly into the distance.
function macroTint(geo, scale, amount, seed) {
  const pos = geo.attributes.position;
  const r = rng(seed);
  const g = [];
  for (let k = 0; k < 64; k++) g.push(r());
  const n1 = (x) => {
    const i = Math.floor(x);
    const f = x - i;
    const a = g[((i % 64) + 64) % 64];
    const b = g[(((i + 1) % 64) + 64) % 64];
    return a + (b - a) * f * f * (3 - 2 * f);
  };
  const col = new Float32Array(pos.count * 3);
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i) / scale;
    const z = (pos.getZ(i) || pos.getY(i)) / scale;
    const v = (n1(x) + n1(z + 17.3) + n1((x + z) * 0.7 + 5.1)) / 3;
    const k = 1 + (v - 0.5) * 2 * amount;
    col.set([k, k, k * (1 - (v - 0.5) * amount * 0.6)], i * 3);
  }
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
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

function rubberEdge() {
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 4;
  const g = c.getContext('2d');
  const grd = g.createLinearGradient(0, 0, 64, 0);
  grd.addColorStop(0, '#000');
  grd.addColorStop(0.35, '#ccc');
  grd.addColorStop(0.5, '#fff');
  grd.addColorStop(0.65, '#ccc');
  grd.addColorStop(1, '#000');
  g.fillStyle = grd;
  g.fillRect(0, 0, 64, 4);
  return new THREE.CanvasTexture(c);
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
  const groundMat = surfaceCopy(groundKind, quality);
  groundMat.vertexColors = true;
  let minY = 0;
  if (track.kind !== 'arena') for (let i = 0; i < track.n; i++) minY = Math.min(minY, track.y[i]);
  const groundGeo = new THREE.PlaneGeometry(span, span, 96, 96);
  // one texture tile per 8 m, with slow patches of lusher and drier ground on top
  const guv = groundGeo.attributes.uv;
  for (let i = 0; i < guv.count; i++) guv.setXY(i, guv.getX(i) * (span / 8), guv.getY(i) * (span / 8));
  macroTint(groundGeo, 40, 0.2, seed);
  const ground = new THREE.Mesh(groundGeo, groundMat);
  ground.rotation.x = -Math.PI / 2;
  ground.position.set(cx, minY - 0.25, cz);
  ground.receiveShadow = true;
  root.add(ground);

  if (track.kind === 'arena') {
    buildArena(root, track);
    return { root, theme };
  }

  const roadMat = surfaceCopy(track.surfaceName, quality);
  roadMat.vertexColors = true;
  const runKind = track.runoff === 'concrete' ? 'concrete' : track.runoff;
  const runMat = runKind === 'grass' && track.kind !== 'stage' ? mownMaterial(runKind, quality) : surfaceCopy(runKind, quality);
  runMat.vertexColors = true;
  // runoff (under the road so the road sits on top); one tile per 4 m each way
  const hw = (i) => track.halfW[i];
  const wall = (i) => track.wallAt(i);
  const run1 = new THREE.Mesh(strip(track, (i) => hw(i) - 0.2, (i) => wall(i) + 0.5, { yLift: 0.01, uScale: 0.25 }), runMat);
  const run2 = new THREE.Mesh(strip(track, (i) => -wall(i) - 0.5, (i) => -hw(i) + 0.2, { yLift: 0.01, uScale: 0.25 }), runMat);
  macroTint(run1.geometry, 40, 0.2, seed);
  macroTint(run2.geometry, 40, 0.2, seed);
  run1.receiveShadow = run2.receiveShadow = true;
  root.add(run1, run2);
  // road: one tile per 5 m, darker and lighter stretches where it was laid at different times
  const roadGeo = strip(track, (i) => hw(i), (i) => -hw(i), { yLift: 0.05, uScale: 0.2, vScale: 0.2 });
  macroTint(roadGeo, 45, 0.1, seed + 1);
  const road = new THREE.Mesh(roadGeo, roadMat);
  road.receiveShadow = true;
  root.add(road);
  // the racing line: rubber laid down by thousands of laps darkens and smooths the middle
  if (track.surfaceName === 'asphalt' && track.kind !== 'stage') {
    const rub = strip(track, (i) => hw(i) * 0.55, (i) => -hw(i) * 0.55, { yLift: 0.055 });
    const ruv = rub.attributes.uv;
    for (let k = 0; k < ruv.count; k++) ruv.setX(k, k % 2);
    const rubMat = new THREE.MeshStandardMaterial({ color: 0x0c0c0e, roughness: 0.55, transparent: true, opacity: 0.45, alphaMap: rubberEdge(), depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 });
    const rubber = new THREE.Mesh(rub, rubMat);
    rubber.receiveShadow = true;
    rubber.renderOrder = 1;
    root.add(rubber);
  }
  if (track.mixed) {
    for (const [a, bb, s] of track.mixed) {
      const from = Math.floor(a * track.n);
      const to = Math.floor(bb * track.n);
      const m = new THREE.Mesh(strip(track, (i) => hw(i), (i) => -hw(i), { yLift: 0.07, from, to }), surfaceMaterial(s, quality));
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
    const kt = kerbTextures();
    const kerbMat = new THREE.MeshStandardMaterial({ map: kt.map, normalMap: kt.normalMap, roughnessMap: kt.roughnessMap, roughness: 1 });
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
    const wallCol = isStage ? (theme === 'snow' ? 0xf2f5f8 : 0x5d4b33) : track.def.apron ? 0xdedede : 0xb9bcc0;
    const wt = wallTextures(wallCol);
    const wallMat = new THREE.MeshStandardMaterial({ map: wt.map, normalMap: wt.normalMap, roughnessMap: wt.roughnessMap, roughness: 1 });
    const wallH = isStage ? 0.7 : track.def.apron ? 1.3 : 1.0;
    for (const side of [1, -1]) {
      const pos = [];
      const uv = [];
      const idx = [];
      let row = 0;
      let run = 0;
      let px = null;
      let pz = null;
      const end = track.closed ? track.n : track.n - 1;
      for (let k = 0; k <= end; k += 2) {
        const i = track.idx(k);
        const w = side * (track.wallAt(i) + 0.3);
        const x = track.x[i] + track.tz[i] * w;
        const z = track.z[i] - track.tx[i] * w;
        const y = heightAtLat(track, i, w);
        if (px !== null) run += Math.hypot(x - px, z - pz);
        px = x;
        pz = z;
        pos.push(x, y - 0.3, z, x, y + wallH, z);
        // a joint between concrete panels every 4 m
        uv.push(run / 4, 0, run / 4, 1);
        if (row > 0) {
          const p = (row - 1) * 2;
          if (side > 0) idx.push(p, p + 2, p + 1, p + 1, p + 2, p + 3);
          else idx.push(p, p + 1, p + 2, p + 1, p + 3, p + 2);
        }
        row++;
      }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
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
  if (track.kind !== 'arena') scatterClutter(root, track, theme, r, quality);
  if (track.def.apron || venue?.type === 'drag') buildStands(root, track, r);
  if (theme === 'city') buildCity(root, track, r);
  return { root, theme };
}

// Bushes, tufts and rocks dotted over the open ground, so it reads as a real field rather than
// one repeating texture.
function scatterClutter(root, track, theme, r, quality) {
  const count = quality === 'low' ? 1200 : quality === 'medium' ? 3000 : 5000;
  const kinds = [];
  const bush = new THREE.IcosahedronGeometry(0.7, 0);
  bush.scale(1, 0.55, 1);
  bush.translate(0, 0.15, 0);
  const rock = new THREE.DodecahedronGeometry(0.45, 0);
  rock.scale(1, 0.5, 0.8);
  rock.translate(0, 0.05, 0);
  const tuft = new THREE.ConeGeometry(0.35, 0.5, 5);
  tuft.translate(0, 0.2, 0);
  const plant = theme === 'desert' ? 0x6e6a3a : theme === 'snow' ? 0x3e5340 : 0x3d5e2a;
  const stone = theme === 'snow' ? 0x8a8f96 : theme === 'desert' ? 0x9a7f5e : 0x7c7a72;
  if (theme !== 'snow') kinds.push({ geo: bush, color: plant, share: theme === 'desert' ? 0.35 : 0.45, hue: 0.04 });
  if (theme === 'green') kinds.push({ geo: tuft, color: 0x5d7a33, share: 0.35, hue: 0.05 });
  kinds.push({ geo: rock, color: stone, share: theme === 'green' ? 0.2 : 0.65, hue: 0 });
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const sc = new THREE.Vector3();
  const pos = new THREE.Vector3();
  const color = new THREE.Color();
  const hint = { i: -1 };
  for (const k of kinds) {
    const n = Math.round(count * k.share);
    const mesh = new THREE.InstancedMesh(k.geo, new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 1, flatShading: true }), n);
    mesh.castShadow = quality === 'high';
    mesh.receiveShadow = true;
    const base = new THREE.Color(k.color);
    let placed = 0;
    for (let tries = 0; tries < n * 4 && placed < n; tries++) {
      // clustered: pick a clump center, then a few items around it
      const i = Math.floor(r() * track.n);
      const side = r() < 0.5 ? -1 : 1;
      const d = track.wallAt(i) + 2 + Math.pow(r(), 2.2) * 120;
      const clump = 1 + Math.floor(r() * 5);
      for (let c = 0; c < clump && placed < n; c++) {
        const x = track.x[i] + track.tz[i] * d * side + (r() - 0.5) * 8;
        const z = track.z[i] - track.tx[i] * d * side + (r() - 0.5) * 8;
        hint.i = -1;
        const nq = track.nearest(x, z, hint);
        if (Math.abs(nq.lat) < track.wallAt(nq.i) + 1.5) continue;
        const s = 0.6 + r() * 1.4;
        pos.set(x, track.y[nq.i] - 0.25, z);
        q.setFromEuler(new THREE.Euler((r() - 0.5) * 0.3, r() * 6.28, (r() - 0.5) * 0.3));
        sc.set(s * (0.8 + r() * 0.5), s * (0.7 + r() * 0.6), s * (0.8 + r() * 0.5));
        m.compose(pos, q, sc);
        mesh.setMatrixAt(placed, m);
        color.copy(base).offsetHSL((r() - 0.5) * k.hue, (r() - 0.5) * 0.1, (r() - 0.5) * 0.08);
        mesh.setColorAt(placed, color);
        placed++;
      }
    }
    mesh.count = placed;
    root.add(mesh);
  }
}

function scatterTrees(root, track, theme, r, quality) {
  const count = quality === 'low' ? 500 : quality === 'medium' ? 1100 : 1800;
  const trunkGeo = new THREE.CylinderGeometry(0.18, 0.25, 2.2, 6);
  trunkGeo.translate(0, 1.1, 0);
  let crownGeo;
  let crownMat;
  const spots = [];
  const crownY = theme === 'desert' ? 0.6 : theme === 'snow' || track.kind === 'stage' ? 4.5 : 4.6;
  const crownR = theme === 'desert' ? 1.1 : theme === 'snow' || track.kind === 'stage' ? 1.8 : 2.6;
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
    spots.push([x, track.y[nq.i] - 0.2, z, s * crownY, s * crownR]);
    color.setHSL(0.27 + (r() - 0.5) * 0.06, 0.4, 0.3 + r() * 0.12);
    crowns.setColorAt(placed, color);
    placed++;
  }
  trunks.count = crowns.count = placed;
  // where each crown sits, for the far-away ground shadows the shadow map doesn't reach
  root.userData.treeSpots = spots;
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
  const mat = surfaceMaterial(arena.surfaceName, 'high');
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
