// Car models built from each car's real dimensions and a side profile traced from photos
// (see src/data/carDesigns.js). Bodies are lofted cross-sections with wheel arches cut out of
// the silhouette, a glass greenhouse with painted roof and pillars, and per-car faces:
// grille, lights, bumpers, badges, wheels.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { DESIGNS, GENERIC } from '../data/carDesigns.js';
import { clampPose } from './wheelFit.js';

const mats = {};
function M() {
  if (mats.ready) return mats;
  mats.tire = new THREE.MeshStandardMaterial({ color: 0x141414, roughness: 0.9 });
  mats.sidewall = new THREE.MeshStandardMaterial({ color: 0x1b1b1b, roughness: 0.85 });
  mats.black = new THREE.MeshStandardMaterial({ color: 0x0b0c0e, roughness: 0.55, metalness: 0.1 });
  mats.trim = new THREE.MeshStandardMaterial({ color: 0x18191b, roughness: 0.75 });
  mats.liner = new THREE.MeshStandardMaterial({ color: 0x0a0a0a, roughness: 1, side: THREE.DoubleSide });
  mats.glass = new THREE.MeshPhysicalMaterial({ color: 0x0b1116, metalness: 0.3, roughness: 0.02, clearcoat: 1, envMapIntensity: 2.2 });
  mats.chrome = new THREE.MeshStandardMaterial({ color: 0xe8e8e8, metalness: 1, roughness: 0.12 });
  mats.head = new THREE.MeshStandardMaterial({ color: 0x8a949e, metalness: 1, roughness: 0.12, emissive: 0xdde8ff, emissiveIntensity: 0.04 });
  mats.drl = new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xffffff, emissiveIntensity: 1.2 });
  mats.amber = new THREE.MeshStandardMaterial({ color: 0xffa020, emissive: 0xff8a00, emissiveIntensity: 0.3 });
  mats.disc = new THREE.MeshStandardMaterial({ color: 0x6f6f6f, metalness: 0.8, roughness: 0.45 });
  mats.tailHousing = new THREE.MeshStandardMaterial({ color: 0x1a0505, roughness: 0.3, metalness: 0.3 });
  mats.grille = new THREE.MeshStandardMaterial({ color: 0x0c0d0f, roughness: 0.45, metalness: 0.3, polygonOffset: true, polygonOffsetFactor: -2 });
  mats.lampHousing = new THREE.MeshStandardMaterial({ color: 0x121418, roughness: 0.15, metalness: 0.6, polygonOffset: true, polygonOffsetFactor: -2 });
  mats.plate = new THREE.MeshStandardMaterial({ color: 0xf2f2ee, roughness: 0.6 });
  mats.shadow = new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.5, depthWrite: false });
  mats.ready = true;
  return mats;
}

const rimMats = new Map();
function rimMat(color) {
  if (!rimMats.has(color)) rimMats.set(color, new THREE.MeshStandardMaterial({ color, metalness: 0.85, roughness: 0.3 }));
  return rimMats.get(color);
}

let shadowTex;
function shadowTexture() {
  if (shadowTex) return shadowTex;
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d');
  const grd = g.createRadialGradient(32, 32, 6, 32, 32, 32);
  grd.addColorStop(0, 'rgba(0,0,0,1)');
  grd.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = grd;
  g.fillRect(0, 0, 64, 64);
  shadowTex = new THREE.CanvasTexture(c);
  return shadowTex;
}

// Smooth lookup through profile points: monotone cubic (Fritsch-Carlson), so curves pass
// through every traced point without overshooting.
function curve(points) {
  const P = points.slice().sort((a, b) => a[0] - b[0]);
  const n = P.length;
  const dx = [], m = [], t = new Array(n).fill(0);
  for (let i = 0; i < n - 1; i++) {
    dx.push(P[i + 1][0] - P[i][0] || 1e-6);
    m.push((P[i + 1][1] - P[i][1]) / dx[i]);
  }
  if (n > 1) {
    t[0] = m[0];
    t[n - 1] = m[n - 2];
    for (let i = 1; i < n - 1; i++) t[i] = m[i - 1] * m[i] <= 0 ? 0 : (3 * (dx[i - 1] + dx[i])) / ((2 * dx[i] + dx[i - 1]) / m[i - 1] + (dx[i] + 2 * dx[i - 1]) / m[i]);
  }
  return (x) => {
    if (x <= P[0][0]) return P[0][1];
    if (x >= P[n - 1][0]) return P[n - 1][1];
    let i = 0;
    while (x > P[i + 1][0]) i++;
    const h = dx[i], u = (x - P[i][0]) / h;
    const h00 = 2 * u ** 3 - 3 * u ** 2 + 1, h10 = u ** 3 - 2 * u ** 2 + u, h01 = -2 * u ** 3 + 3 * u ** 2, h11 = u ** 3 - u ** 2;
    return h00 * P[i][1] + h10 * h * t[i] + h01 * P[i + 1][1] + h11 * h * t[i + 1];
  };
}

// Superellipse ring for a cross-section: bottom y0, top y1, half widths at bottom/middle/top.
function ring(st, n) {
  const out = [];
  const cy = (st.y0 + st.y1) / 2;
  const hh = (st.y1 - st.y0) / 2;
  const e = 2 / st.n;
  for (let k = 0; k < n; k++) {
    const a = (k / n) * Math.PI * 2;
    const c = Math.cos(a);
    const s = Math.sin(a);
    // lower half is squarer (sharp sills and arch lips), upper half follows n
    const ee = s < 0 && st.nb ? 2 / st.nb : e;
    const px = Math.sign(c) * Math.pow(Math.abs(c), ee);
    const py = Math.sign(s) * Math.pow(Math.abs(s), ee);
    const w = py >= 0 ? st.hw + (st.topHw - st.hw) * Math.pow(py, st.crown ?? 1.5) : st.hw - (st.hw - (st.botHw ?? st.hw)) * -py;
    out.push([px * w, cy + py * hh, st.z]);
  }
  return out;
}

function loft(stations, n = 28, caps = true, classify = null) {
  const pos = [];
  const lists = [[], [], []];
  for (const st of stations) for (const p of ring(st, n)) pos.push(...p);
  const S = stations.length;
  for (let i = 0; i < S - 1; i++) {
    for (let k = 0; k < n; k++) {
      const a = i * n + k;
      const b = i * n + ((k + 1) % n);
      const c = (i + 1) * n + k;
      const d = (i + 1) * n + ((k + 1) % n);
      // stations run front (+z) to back (-z); wind so normals face out
      const mi = classify ? classify(i, ((k + 0.5) / n) * Math.PI * 2) : 0;
      lists[mi].push(a, c, b, b, c, d);
    }
  }
  if (caps) {
    for (const [i, front] of [[0, true], [S - 1, false]]) {
      const st = stations[i];
      const ci = pos.length / 3;
      pos.push(0, (st.y0 + st.y1) / 2, st.z);
      for (let k = 0; k < n; k++) {
        const a = i * n + k;
        const b = i * n + ((k + 1) % n);
        if (front) lists[0].push(ci, a, b);
        else lists[0].push(ci, b, a);
      }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  const idx = [];
  lists.forEach((l, mi) => {
    if (l.length) g.addGroup(idx.length, l.length, mi);
    idx.push(...l);
  });
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

// A flat shape (in x/y) extruded slightly and placed on the front or rear face.
function plate(shapePts, depth, mat) {
  const s = new THREE.Shape();
  shapePts.forEach(([x, y], i) => (i ? s.lineTo(x, y) : s.moveTo(x, y)));
  s.closePath();
  const g = new THREE.ExtrudeGeometry(s, { depth, bevelEnabled: true, bevelThickness: depth * 0.3, bevelSize: Math.min(0.012, depth * 0.4), bevelSegments: 2 });
  return new THREE.Mesh(g, mat);
}

function roundRect(w, h, r) {
  const pts = [];
  const seg = 5;
  const corners = [
    [w / 2 - r, h / 2 - r, 0],
    [-w / 2 + r, h / 2 - r, Math.PI / 2],
    [-w / 2 + r, -h / 2 + r, Math.PI],
    [w / 2 - r, -h / 2 + r, (3 * Math.PI) / 2],
  ];
  for (const [cx, cy, a0] of corners) for (let i = 0; i <= seg; i++) {
    const a = a0 + (i / seg) * (Math.PI / 2);
    pts.push([cx + Math.cos(a) * r, cy + Math.sin(a) * r]);
  }
  return pts;
}

// ---------- wheels ----------
export function buildWheel(d, quality) {
  const m = M();
  const R = d.wheelD / 2;
  const tw = d.tireW;
  const rimR = (d.rimIn * 0.0254) / 2;
  const g = new THREE.Group();
  const segs = quality === 'low' ? 18 : 30;
  // tire with rounded shoulders: lathe profile
  const prof = [];
  const sh = Math.min(0.035, tw * 0.15);
  prof.push(new THREE.Vector2(rimR * 0.98, -tw / 2 + 0.01));
  prof.push(new THREE.Vector2(R - sh, -tw / 2));
  for (let i = 0; i <= 4; i++) {
    const a = -Math.PI / 2 + (i / 4) * (Math.PI / 2);
    prof.push(new THREE.Vector2(R - sh + Math.cos(a) * sh, -tw / 2 + sh + Math.sin(a) * sh));
  }
  for (let i = 0; i <= 4; i++) {
    const a = (i / 4) * (Math.PI / 2);
    prof.push(new THREE.Vector2(R - sh + Math.cos(a) * sh, tw / 2 - sh + Math.sin(a) * sh));
  }
  prof.push(new THREE.Vector2(R - sh, tw / 2));
  prof.push(new THREE.Vector2(rimR * 0.98, tw / 2 - 0.01));
  const tg = new THREE.LatheGeometry(prof, segs);
  tg.rotateZ(Math.PI / 2);
  const tire = new THREE.Mesh(tg, m.tire);
  tire.castShadow = true;
  g.add(tire);
  const spin = new THREE.Group();
  const rm = rimMat(d.rimColor ?? 0xb8bcc2);
  // rim barrel and lip
  const barrel = new THREE.Mesh(new THREE.CylinderGeometry(rimR, rimR, tw * 0.92, segs, 1, true), m.black);
  barrel.rotation.z = Math.PI / 2;
  spin.add(barrel);
  const lip = new THREE.Mesh(new THREE.TorusGeometry(rimR * 0.985, 0.012, 6, segs), rm);
  lip.rotation.y = Math.PI / 2;
  lip.position.x = tw * 0.44;
  spin.add(lip);
  const face = new THREE.Mesh(new THREE.CircleGeometry(rimR * 0.97, segs), m.trim);
  face.rotation.y = Math.PI / 2;
  face.position.x = tw * 0.3;
  spin.add(face);
  // spokes
  const n = d.spokes ?? 5;
  const twin = d.spokeStyle === 'twin';
  const spokeW = d.spokeStyle === 'thin' ? 0.03 : twin ? 0.032 : 0.06;
  for (let i = 0; i < n; i++) {
    for (const off of twin ? [-0.09, 0.09] : [0]) {
      const sp = new THREE.Mesh(new THREE.BoxGeometry(0.035, rimR * 0.92, spokeW), rm);
      sp.geometry.translate(0, rimR * 0.46, 0);
      sp.rotation.x = (i / n) * Math.PI * 2 + off;
      sp.position.x = tw * 0.42;
      spin.add(sp);
    }
  }
  const hub = new THREE.Mesh(new THREE.CylinderGeometry(rimR * 0.22, rimR * 0.25, 0.05, 16), rm);
  hub.rotation.z = Math.PI / 2;
  hub.position.x = tw * 0.42;
  spin.add(hub);
  const cap = new THREE.Mesh(new THREE.CylinderGeometry(rimR * 0.1, rimR * 0.1, 0.012, 12), m.chrome);
  cap.rotation.z = Math.PI / 2;
  cap.position.x = tw * 0.45;
  spin.add(cap);
  g.add(spin);
  // brake disc and caliper (do not spin)
  const disc = new THREE.Mesh(new THREE.CylinderGeometry(rimR * 0.8, rimR * 0.8, 0.025, 24), m.disc);
  disc.rotation.z = Math.PI / 2;
  disc.position.x = tw * 0.1;
  g.add(disc);
  if (quality !== 'low') {
    const cal = new THREE.Mesh(new THREE.BoxGeometry(0.07, rimR * 0.45, rimR * 0.3), new THREE.MeshStandardMaterial({ color: d.caliper ?? 0x2a2a2a, roughness: 0.5 }));
    cal.position.set(tw * 0.2, rimR * 0.5, -rimR * 0.2);
    g.add(cal);
  }
  spin.name = 'spin';
  g.userData.spin = spin;
  return g;
}

// ---------- body ----------
const fitted = new Map();
// The traced design for a car, or the generic one for its body type stretched to the car's
// published dimensions.
export function designFor(car) {
  if (DESIGNS[car.id]) return DESIGNS[car.id];
  const g = GENERIC[car.body] ?? GENERIC.sedan;
  const dm = car.dims;
  if (!dm) return g;
  if (!fitted.has(car.id)) {
    const k = dm.H / g.H;
    const sy = (pts) => pts.map(([f, y]) => [f, y * k]);
    fitted.set(car.id, {
      ...g, L: dm.L, W: dm.W, H: dm.H, WB: car.wheelbase, fOH: dm.fOH, wheelD: dm.tireD, tireW: dm.tireW,
      clear: g.clear * k, spoiler: g.spoiler && [g.spoiler[0], g.spoiler[1] * k, g.spoiler[2], g.spoiler[3]], top: sy(g.top), bottom: g.bottom && sy(g.bottom), glass: g.glass && sy(g.glass), track: undefined,
      face: { ...g.face, lights: g.face?.lights && [g.face.lights[0], g.face.lights[1], g.face.lights[2] * k, g.face.lights[3], g.face.lights[4], g.face.lights[5]] },
    });
  }
  return fitted.get(car.id);
}

function buildTemplate(car, color, quality) {
  const m = M();
  const d = designFor(car);
  const L = d.L;
  const W = d.W;
  const R = d.wheelD / 2;
  const fFront = d.fOH / L; // front axle as fraction of length from the nose
  const fRear = (d.fOH + d.WB) / L;
  const zOf = (f) => (0.5 - f) * L; // +z is forward
  const top = curve(d.top);
  const bottom = curve(d.bottom ?? [[0, d.clear + 0.12], [0.06, d.clear], [0.94, d.clear], [1, d.clear + 0.14]]);
  const plan = (f) => {
    const nose = d.plan?.nose ?? 0.8;
    const tail = d.plan?.tail ?? 0.86;
    const nf = d.plan?.noseLen ?? 0.11;
    const tf = d.plan?.tailLen ?? 0.08;
    if (f < nf) return nose + (1 - nose) * Math.sqrt(1 - (1 - f / nf) ** 2);
    if (f > 1 - tf) return tail + (1 - tail) * Math.sqrt(1 - (1 - (1 - f) / tf) ** 2);
    return 1;
  };
  const archR = R + (d.archGap ?? 0.045);
  const archBottom = (f) => {
    let y = bottom(f);
    for (const fc of [fFront, fRear]) {
      const dx = (f - fc) * L;
      if (Math.abs(dx) < archR) y = Math.max(y, R + Math.sqrt(archR * archR - dx * dx) * 0.98 - (d.archDrop ?? 0));
    }
    return y;
  };

  const group = new THREE.Group();
  const body = new THREE.Group();
  group.add(body);
  const paint = new THREE.MeshPhysicalMaterial({ color: new THREE.Color(color), metalness: Math.min(d.metallic ?? 0.25, 0.3), roughness: 0.4, clearcoat: 0.8, clearcoatRoughness: 0.1, envMapIntensity: 1.0 });

  // ---- lower body ----
  const N = quality === 'low' ? 70 : 140;
  const fs = [];
  for (let i = 0; i <= N; i++) fs.push(i / N);
  // extra stations at the arch edges so the cut-outs stay crisp
  for (const fc of [fFront, fRear]) for (const s of [-1, -0.97, -0.9, 0.9, 0.97, 1]) fs.push(fc + (s * archR) / L);
  fs.sort((a, b) => a - b);
  const stations = [];
  const fs0 = [];
  for (const f of fs) {
    if (f < 0 || f > 1) continue;
    fs0.push(bottom(f));
    const y0 = archBottom(f);
    let y1 = top(f);
    if (y1 < y0 + 0.04) y1 = y0 + 0.04;
    const hw = (W / 2) * plan(f);
    // rounder corners toward the bumpers
    const nf = d.plan?.noseLen ?? 0.11;
    const tf = d.plan?.tailLen ?? 0.08;
    const endT = f < nf ? f / nf : f > 1 - tf ? (1 - f) / tf : 1;
    const nBase = d.sectionN ?? 7;
    const n = d.boxy ? nBase : 4.5 + (nBase - 4.5) * Math.sqrt(endT);
    stations.push({ z: zOf(f), y0, y1, hw, topHw: hw * (d.shoulder ?? 0.9), botHw: hw * 0.985, n, nb: 16, crown: d.crown ?? 4 });
  }
  // underside and the lip inside the wheel arches are dark
  const lowerGeo = loft(stations, quality === 'low' ? 20 : 32, true, (i, ang) => (Math.sin(ang) < -0.25 ? 1 : 0));
  const lower = new THREE.Mesh(lowerGeo, [paint, m.black]);
  lower.castShadow = true;
  body.add(lower);

  // arch liners: dark half tubes inside the cut-outs so you can't see into the body
  for (const fc of [fFront, fRear]) {
    const g = new THREE.CylinderGeometry(archR - 0.005, archR - 0.005, W * 0.92, 24, 1, true, -0.25, Math.PI + 0.5);
    g.rotateZ(Math.PI / 2);
    const liner = new THREE.Mesh(g, m.liner);
    liner.position.set(0, R, zOf(fc));
    body.add(liner);
    // inner walls close the arch tunnel behind each wheel
    const inner = (d.track ?? W - d.tireW - 0.06) / 2 - d.tireW * 0.75;
    for (const side of [-1, 1]) {
      const wall = new THREE.Mesh(new THREE.CircleGeometry(archR, 24), m.liner);
      wall.rotation.y = Math.PI / 2;
      wall.position.set(side * inner, R, zOf(fc));
      body.add(wall);
    }
  }
  // black cladding along the sills and arches (crossovers)
  {
    const ch = d.cladding ?? 0.07;
    const cl = stations.map((st, i) => ({ ...st, y1: Math.min(st.y1, st.y0 + (d.cladding || st.y0 < fs0[i] + 0.02 ? ch : 0.002)), hw: st.hw + 0.008, topHw: st.hw + 0.006, botHw: st.botHw + 0.006 }));
    const clad = new THREE.Mesh(loft(cl.filter((_, i) => i % 2 === 0), 16), m.trim);
    body.add(clad);
  }

  // ---- greenhouse ----
  // One loft from the belt line to the roof. Each face is assigned glass, roof or pillar
  // material by where it sits: windshield and backlight on top, side windows between pillars.
  const gh = d.glass;
  if (gh) {
    const [a, rf, rr, c] = gh;
    const roofAt = curve([a, rf, ...gh.slice(4), rr, c], 0);
    const gw = (f) => (W / 2) * plan(f) * (d.shoulder ?? 0.9);
    const roofMat = d.blackRoof ? m.black : paint;
    const n = 32;
    const G = quality === 'low' ? 30 : 60;
    const st = [];
    for (let i = 0; i <= G; i++) {
      const f = a[0] + ((c[0] - a[0]) * i) / G;
      const y0 = top(f) - 0.04;
      const y1 = Math.max(y0 + 0.03, roofAt(f, 0.004));
      const hw = gw(f) * 0.985;
      st.push({ f, z: zOf(f), y0, y1, hw, topHw: hw * (d.tumble ?? 0.78), n: 9, crown: 0.9 });
    }
    const pos = [];
    for (const s of st) for (const p of ring(s, n)) pos.push(...p);
    const lists = [[], [], []]; // glass, roof, pillar-black
    const pillarAt = (f) => (d.pillars ?? []).find(([p0, p1]) => f >= p0 && f <= p1);
    for (let i = 0; i < st.length - 1; i++) {
      const f = (st[i].f + st[i + 1].f) / 2;
      for (let k = 0; k < n; k++) {
        const ang = ((k + 0.5) / n) * Math.PI * 2;
        const sy = Math.sin(ang);
        const py = Math.sign(sy) * Math.pow(Math.abs(sy), 2 / 9); // height within the section, -1..1
        const cx = Math.abs(Math.cos(ang));
        let mi;
        if (py < -0.5) mi = 2; // underside (hidden)
        else if (py < 0.93) {
          // side windows, broken by pillars
          const p = pillarAt(f);
          if (p) mi = p[2] === 'black' ? 2 : 1;
          else if (f < a[0] + 0.012 || f > c[0] - 0.012) mi = 1;
          else mi = py > 0.86 || py < -0.3 ? 2 : 0; // thin black frame around the side glass
        } else if (Math.pow(cx, 2 / 9) > 0.9) mi = f > rf[0] && f < rr[0] ? 1 : 2; // roof edges and A/C pillars
        else mi = f < rf[0] - 0.004 || f > rr[0] + 0.004 ? 0 : 1;
        if (mi === 1 && d.blackRoof) mi = 2;
        const A = i * n + k, B = i * n + ((k + 1) % n), C = (i + 1) * n + k, D = (i + 1) * n + ((k + 1) % n);
        lists[mi].push(A, C, B, B, C, D);
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    const idx = [];
    lists.forEach((l, mi) => {
      geo.addGroup(idx.length, l.length, mi);
      idx.push(...l);
    });
    geo.setIndex(idx);
    geo.computeVertexNormals();
    const cabin = new THREE.Mesh(geo, [m.glass, paint, m.black]);
    cabin.castShadow = true;
    body.add(cabin);
    // belt-line trim
    const trimSt = [];
    for (let i = 0; i <= 24; i++) {
      const f = a[0] + 0.01 + ((c[0] - a[0] - 0.02) * i) / 24;
      const y = top(f);
      const hw = gw(f);
      trimSt.push({ z: zOf(f), y0: y - 0.03, y1: y - 0.008, hw: hw + 0.006, topHw: hw + 0.004, n: 10, crown: 1 });
    }
    body.add(new THREE.Mesh(loft(trimSt, 16), d.chromeTrim ? m.chrome : m.black));
    // mirrors on the doors just behind the A-pillar base
    for (const side of [-1, 1]) {
      const fm = a[0] + 0.03;
      const ym = top(fm) + 0.07;
      const shape = new THREE.Mesh(new THREE.SphereGeometry(0.1, 14, 10), d.blackMirrors ? m.black : paint);
      shape.scale.set(1.05, 0.62, 0.36);
      shape.position.set(side * (gw(fm) + 0.13), ym, zOf(fm) - 0.07);
      shape.castShadow = true;
      body.add(shape);
      const arm = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.03, 0.06), m.black);
      arm.position.set(side * (gw(fm) + 0.03), ym - 0.03, zOf(fm) - 0.05);
      body.add(arm);
    }
    if (d.roofRails) {
      for (const side of [-1, 1]) {
        const f0 = rf[0] + 0.03, f1 = rr[0] - 0.02;
        const pts = [];
        for (let i = 0; i <= 10; i++) {
          const f = f0 + ((f1 - f0) * i) / 10;
          pts.push(new THREE.Vector3(side * gw(f) * (d.tumble ?? 0.8) * 0.85, roofAt(f, 0) + 0.035, zOf(f)));
        }
        const rail = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 20, 0.02, 6), m.black);
        body.add(rail);
      }
    }
  }

  // ---- pickup bed ----
  if (d.bed) {
    const [b0, b1] = d.bed;
    const yRail = top((b0 + b1) / 2);
    const len = (b1 - b0) * L;
    const inner = new THREE.Mesh(new THREE.BoxGeometry(W * 0.84, 0.02, len - 0.12), m.black);
    inner.position.set(0, yRail - 0.45, zOf((b0 + b1) / 2));
    body.add(inner);
    // inner walls: dark boxes that hide the solid lower body inside the bed
    const cav = new THREE.Mesh(new THREE.BoxGeometry(W * 0.84, 0.44, len - 0.12), m.trim);
    cav.position.set(0, yRail - 0.22 + 0.005, zOf((b0 + b1) / 2));
    body.add(cav);
  }

  // ---- spoiler ----
  if (d.spoiler) {
    const [sf, ys, wFrac, kind] = d.spoiler;
    const sp = new THREE.Mesh(new THREE.BoxGeometry(W * wFrac, kind === 'roof' ? 0.03 : 0.025, kind === 'roof' ? 0.2 : 0.12), kind === 'roof' ? paint : m.black);
    sp.position.set(0, ys, zOf(sf));
    sp.rotation.x = kind === 'roof' ? 0.15 : -0.12;
    body.add(sp);
  }

  // ---- front and rear faces ----
  lower.updateMatrixWorld(true);
  const ctx = { top, bottom, zOf, plan, W, L, hull: lower, stations };
  buildFace(body, d, paint, ctx);
  buildRear(body, d, paint, ctx);

  // ---- door lines and handles ----
  if (quality !== 'low' && gh) {
    const seam = new THREE.BoxGeometry(0.006, 0.052, 0.005);
    for (const f of d.doors ?? []) {
      const y0 = archBottom(f) + 0.04;
      const y1 = top(f) - 0.035;
      for (const dir of ['L', 'R']) for (let y = y0; y < y1; y += 0.05) place(ctx, body, new THREE.Mesh(seam, m.black), zOf(f), y, dir, { sink: 0.001, follow: 1 });
    }
    for (const f of d.handles ?? []) {
      for (const dir of ['L', 'R']) {
        const h = new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.03, 0.025), d.chromeTrim ? m.chrome : paint);
        place(ctx, body, h, zOf(f), top(f) - 0.1, dir, { sink: -0.004, follow: 1 });
      }
    }
  }

  // ---- wheels ----
  const wheels = [];
  const track = d.track ?? W - d.tireW - 0.06;
  [[fFront, 1], [fFront, -1], [fRear, 1], [fRear, -1]].forEach(([fc, side], i) => {
    const holder = new THREE.Group();
    const w = buildWheel(d, quality);
    if (side < 0) w.rotation.y = Math.PI;
    holder.add(w);
    holder.position.set((side * track) / 2, R, zOf(fc));
    group.add(holder);
    holder.name = 'wheel' + i;
    w.name = 'tire';
    wheels.push({ holder, wheel: w, left: side > 0, front: i < 2, dims: { R, tw: d.tireW, rimR: (d.rimIn * 0.0254) / 2 } });
  });

  // center the model on the physics reference: midpoint between axles adjusted to the cg
  const cgShift = car.wheelbase * (1 - car.front) - d.WB / 2; // cg ahead of mid-wheelbase
  const mid = zOf((fFront + fRear) / 2);
  group.children.forEach((ch) => (ch.position.z += -mid + cgShift));

  const blob = new THREE.Mesh(new THREE.PlaneGeometry(W * 1.25, L * 1.08), m.shadow.clone());
  blob.material.map = shadowTexture();
  blob.rotation.x = -Math.PI / 2;
  blob.position.set(0, 0.03, -mid + cgShift);
  blob.renderOrder = 1;
  group.add(blob);

  const tail = body.userData.tailMat;
  body.name = 'body';
  bake(body);
  for (const w of wheels) bake(w.wheel.userData.spin);
  group.userData = { wheels, bodyGroup: body, tailMat: tail, paint, length: L, width: W, height: d.H };
  return group;
}

// Put a flat part on the body surface. A ray is cast toward the body from the front (dir 1),
// rear (dir -1) or side (dir 'L'/'R') at (x, y) or (z, y); the part is laid on the hit point,
// tilted toward the surface normal. Parts are modelled facing +z.
const _ray = new THREE.Raycaster();
const _q = new THREE.Quaternion();
const _n = new THREE.Vector3();
function place(ctx, body, mesh, x, y, dir, { wrap = 0, sink = 0.006, follow = 0.7 } = {}) {
  const hull = ctx.hull;
  let hit;
  for (let t = 0; t < 12 && !hit; t++) {
    const xx = x * (1 - t * 0.04);
    if (dir === 'L' || dir === 'R') {
      const sx = dir === 'L' ? 1 : -1;
      _ray.set(new THREE.Vector3(sx * 5, y, x), new THREE.Vector3(-sx, 0, 0));
    } else _ray.set(new THREE.Vector3(xx, y, dir * 10), new THREE.Vector3(0, 0, -dir));
    hit = _ray.intersectObject(hull, false)[0];
  }
  const pivot = new THREE.Group();
  const yaw = dir === 'L' ? Math.PI / 2 : dir === 'R' ? -Math.PI / 2 : dir > 0 ? 0 : Math.PI;
  const base = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), yaw);
  if (!hit) {
    pivot.position.set(x, y, dir === 1 ? ctx.zOf(0) : ctx.zOf(1));
    pivot.quaternion.copy(base);
  } else {
    _n.copy(hit.face.normal).transformDirection(hull.matrixWorld);
    // normal in the part's own frame, blended toward straight out so parts don't lie flat
    const local = _n.clone().applyQuaternion(base.clone().invert());
    local.lerp(new THREE.Vector3(0, 0, 1), 1 - follow).normalize();
    if (typeof dir === 'number' && wrap) local.x = Math.sign(x) * Math.max(Math.abs(local.x), Math.sin(wrap)) * dir;
    local.normalize();
    _q.setFromUnitVectors(new THREE.Vector3(0, 0, 1), local);
    pivot.quaternion.copy(base).multiply(_q);
    pivot.position.copy(hit.point).addScaledVector(_n, -sink);
  }
  pivot.add(mesh);
  body.add(pivot);
  return pivot;
}

// A flat outline (world x/y, as seen from the front or rear) projected onto the body surface
// so grilles and lamps follow the curve of the bumper instead of floating as flat plates.
function inPoly(x, y, pts) {
  let c = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const [xi, yi] = pts[i], [xj, yj] = pts[j];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) c = !c;
  }
  return c;
}
// Where the body surface is, seen from the front (dir 1) or rear (dir -1) at (x, y): walk the
// lofted sections from that end until (x, y) falls inside one, then interpolate.
function insideSection(st, x, y) {
  if (y < st.y0 || y > st.y1) return false;
  const cy = (st.y0 + st.y1) / 2, hh = (st.y1 - st.y0) / 2;
  const py = (y - cy) / hh;
  const w = py >= 0 ? st.hw + (st.topHw - st.hw) * Math.pow(py, st.crown ?? 1.5) : st.hw - (st.hw - (st.botHw ?? st.hw)) * -py;
  const n = py < 0 && st.nb ? st.nb : st.n;
  return Math.pow(Math.abs(x / w), n) + Math.pow(Math.abs(py), n) <= 1;
}
function surfaceZ(ctx, x, y, dir) {
  const S = ctx.stations;
  const N = S.length;
  let prev = null;
  for (let k = 0; k < N; k++) {
    const st = dir > 0 ? S[k] : S[N - 1 - k];
    if (insideSection(st, x, y)) {
      if (!prev) return st.z;
      // refine between the last outside section and this one
      let lo = 0, hi = 1;
      for (let it = 0; it < 6; it++) {
        const t = (lo + hi) / 2;
        const mid = { z: 0, y0: prev.y0 + (st.y0 - prev.y0) * t, y1: prev.y1 + (st.y1 - prev.y1) * t, hw: prev.hw + (st.hw - prev.hw) * t, topHw: prev.topHw + (st.topHw - prev.topHw) * t, botHw: prev.botHw + (st.botHw - prev.botHw) * t, n: prev.n + (st.n - prev.n) * t, nb: st.nb, crown: st.crown };
        if (insideSection(mid, x, y)) hi = t;
        else lo = t;
      }
      return prev.z + (st.z - prev.z) * hi;
    }
    prev = st;
    if (k > N * 0.45) break;
  }
  return null;
}
// Clip a polygon to an axis-aligned cell (Sutherland-Hodgman).
function clipToCell(poly, x0, y0, x1, y1) {
  const edges = [[(p) => p[0] >= x0, (a, b) => [x0, a[1] + ((b[1] - a[1]) * (x0 - a[0])) / (b[0] - a[0])]], [(p) => p[0] <= x1, (a, b) => [x1, a[1] + ((b[1] - a[1]) * (x1 - a[0])) / (b[0] - a[0])]], [(p) => p[1] >= y0, (a, b) => [a[0] + ((b[0] - a[0]) * (y0 - a[1])) / (b[1] - a[1]), y0]], [(p) => p[1] <= y1, (a, b) => [a[0] + ((b[0] - a[0]) * (y1 - a[1])) / (b[1] - a[1]), y1]]];
  let out = poly;
  for (const [inside, cross] of edges) {
    const inp = out;
    out = [];
    for (let i = 0; i < inp.length; i++) {
      const a = inp[(i + inp.length - 1) % inp.length], b = inp[i];
      if (inside(b)) {
        if (!inside(a)) out.push(cross(a, b));
        out.push(b);
      } else if (inside(a)) out.push(cross(a, b));
    }
    if (!out.length) break;
  }
  return out;
}
// A flat outline (world x/y as seen from the front or rear) laid onto the body surface, so
// grilles and lamps follow the curve of the bumper instead of floating as flat plates.
function decal(ctx, body, pts, dir, mat, off = 0.004, cell = 0.035) {
  let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
  for (const [x, y] of pts) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
  // keep the outline counter-clockwise
  let area = 0;
  for (let i = 0; i < pts.length; i++) { const a = pts[i], b = pts[(i + 1) % pts.length]; area += a[0] * b[1] - b[0] * a[1]; }
  const poly = area < 0 ? pts.slice().reverse() : pts;
  const nx = Math.max(1, Math.ceil((x1 - x0) / cell)), ny = Math.max(1, Math.ceil((y1 - y0) / cell));
  const pos = [];
  const cache = new Map();
  const vz = (x, y) => {
    const key = x.toFixed(4) + ',' + y.toFixed(4);
    if (!cache.has(key)) cache.set(key, surfaceZ(ctx, x, y, dir));
    return cache.get(key);
  };
  for (let i = 0; i < nx; i++) for (let j = 0; j < ny; j++) {
    const c = clipToCell(poly, x0 + ((x1 - x0) * i) / nx, y0 + ((y1 - y0) * j) / ny, x0 + ((x1 - x0) * (i + 1)) / nx, y0 + ((y1 - y0) * (j + 1)) / ny);
    if (c.length < 3) continue;
    const zs = c.map(([x, y]) => vz(x, y));
    if (zs.some((z) => z === null)) continue;
    for (let k = 1; k < c.length - 1; k++) {
      const tri = dir > 0 ? [0, k, k + 1] : [0, k + 1, k];
      for (const t of tri) pos.push(c[t][0], c[t][1], zs[t]);
    }
  }
  if (!pos.length) return null;
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.computeVertexNormals();
  // lift off the paint along the face normals
  const P = g.attributes.position, Nn = g.attributes.normal;
  for (let i = 0; i < P.count; i++) P.setXYZ(i, P.getX(i) + Nn.getX(i) * off, P.getY(i) + Nn.getY(i) * off, P.getZ(i) + Nn.getZ(i) * off);
  const mesh = new THREE.Mesh(g, mat);
  body.add(mesh);
  return mesh;
}
const shift = (pts, dx, dy, k = 1, rot = 0) => pts.map(([x, y]) => {
  const c = Math.cos(rot), s = Math.sin(rot);
  return [dx + (x * c - y * s) * k, dy + (x * s + y * c) * k];
});

function buildFace(body, d, paint, ctx) {
  const m = M();
  const f = d.face ?? {};
  const { W } = ctx;
  const P = (mesh, x, y, o) => place(ctx, body, mesh, x, y, 1, o);
  if (f.grille) {
    const [gw, gh, gy, shape] = f.grille;
    const w = W * gw;
    let pts;
    if (shape === 'trap') pts = [[-w / 2, gh / 2], [w / 2, gh / 2], [w * 0.38, -gh / 2], [-w * 0.38, -gh / 2]];
    else if (shape === 'trapUp') pts = [[-w * 0.4, gh / 2], [w * 0.4, gh / 2], [w / 2, -gh / 2], [-w / 2, -gh / 2]];
    else if (shape === 'hex') pts = [[-w * 0.42, gh / 2], [w * 0.42, gh / 2], [w / 2, 0], [w * 0.38, -gh / 2], [-w * 0.38, -gh / 2], [-w / 2, 0]];
    else pts = roundRect(w, gh, Math.min(gh, w) * (shape === 'round' ? 0.45 : 0.1));
    decal(ctx, body, shift(pts, 0, gy), 1, m.grille);
    for (let i = 0; i < (f.grilleBars ?? 0); i++) {
      const bar = new THREE.Mesh(new THREE.BoxGeometry(w * 0.96, 0.035, 0.03), f.chromeBars ? m.chrome : m.trim);
      bar.position.z = 0.04;
      P(bar, 0, gy - gh / 2 + (gh * (i + 1)) / (f.grilleBars + 1));
    }
    if (f.crossbar) {
      const bar = new THREE.Mesh(new THREE.BoxGeometry(w * 1.04, f.crossbar[1], 0.05), f.crossbar[2] === 'paint' ? paint : m.chrome);
      bar.position.z = 0.04;
      P(bar, 0, f.crossbar[0]);
    }
  }
  if (f.lowerGrille) {
    const [gw, gh, gy, shape] = f.lowerGrille;
    const w = W * gw;
    const pts = shape === 'trap' ? [[-w / 2, gh / 2], [w / 2, gh / 2], [w * 0.4, -gh / 2], [-w * 0.4, -gh / 2]] : roundRect(w, gh, gh * 0.25);
    decal(ctx, body, shift(pts, 0, gy), 1, m.grille);
  }
  if (f.lights) {
    const [lw, lh, ly, lx, slant, kind] = f.lights;
    for (const side of [-1, 1]) {
      let pts;
      if (kind === 'round') {
        pts = [];
        for (let i = 0; i < 20; i++) pts.push([(Math.cos((i / 20) * Math.PI * 2) * lw) / 2, (Math.sin((i / 20) * Math.PI * 2) * lh) / 2]);
      } else if (kind === 'blade') pts = [[-lw / 2, -lh / 2], [lw * 0.2, -lh / 2], [lw / 2, lh * 0.1], [lw / 2, lh / 2], [-lw / 2, lh * 0.1]];
      else pts = roundRect(lw, lh, lh * 0.25);
      // pts are drawn for the left (+x) lamp: inner end at -x; mirror for the right
      const shape = pts.map(([x, y]) => [x * side, y]);
      const rot = -slant * side;
      decal(ctx, body, shift(shape, side * lx, ly, 1.0, rot), 1, m.lampHousing, 0.004);
      decal(ctx, body, shift(shape.map(([x, y]) => [x * 0.9, y * 0.62]), side * lx, ly + lh * 0.08, 1, rot), 1, m.head, 0.007);
      if (f.drl !== false) {
        const dy = f.drlY ?? -lh * 0.34;
        decal(ctx, body, shift(roundRect(lw * 0.82, 0.014, 0.006).map(([x, y]) => [x + side * lw * 0.04, y]), side * lx, ly + dy, 1, rot), 1, m.drl, 0.009);
      }
    }
  }
  if (f.fog) {
    const [fw, fh, fy, fx] = f.fog;
    for (const side of [-1, 1]) decal(ctx, body, shift(roundRect(fw, fh, fh * 0.4), side * fx, fy), 1, m.grille);
  }
  const badge = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 0.012, 18), m.chrome);
  badge.rotation.x = Math.PI / 2;
  badge.position.z = 0.04;
  P(badge, 0, f.badgeY ?? (f.grille ? f.grille[2] : 0.65));
  if (f.stripe) {
    const s = new THREE.Mesh(new THREE.BoxGeometry(W * 0.7, 0.012, 0.01), new THREE.MeshStandardMaterial({ color: f.stripe, emissive: f.stripe, emissiveIntensity: 0.3 }));
    s.position.z = 0.035;
    P(s, 0, f.stripeY);
  }
  if (d.bed) {
    // pickups: big bumper
    const bump = new THREE.Mesh(new THREE.BoxGeometry(W * 0.9, 0.2, 0.08), d.chromeTrim ? m.chrome : m.trim);
    P(bump, 0, ctx.bottom(0, 0) + 0.18, { sink: -0.02 });
  }
}

function buildRear(body, d, paint, ctx) {
  const m = M();
  const r = d.rear ?? {};
  const { W } = ctx;
  const P = (mesh, x, y, o) => place(ctx, body, mesh, x, y, -1, o);
  const tail = new THREE.MeshStandardMaterial({ color: 0xb0000c, emissive: 0xff1010, emissiveIntensity: 0.45, roughness: 0.2, metalness: 0.1 });
  body.userData.tailMat = tail;
  if (r.panel) decal(ctx, body, roundRect(W * r.panel[0], r.panel[1], 0.03).map(([x, y]) => [x, y + r.panel[2]]), -1, m.lampHousing, 0.003);
  if (r.lights) {
    const [tw, th, ty, tx, kind] = r.lights;
    for (const side of [-1, 1]) {
      if (kind === 'tri') {
        for (let k = -1; k <= 1; k++) decal(ctx, body, shift(roundRect(tw / 4.5, th, 0.012), side * (tx + (k * tw) / 3.2), ty), -1, tail, 0.006);
        continue;
      }
      let pts;
      if (kind === 'vertical') pts = roundRect(tw, th, tw * 0.2);
      else if (kind === 'wedge') pts = [[-tw / 2, th / 2], [tw / 2, th / 2], [tw / 2, -th / 2], [-tw * 0.1, -th / 2], [-tw / 2, th * 0.05]];
      else pts = roundRect(tw, th, th * 0.3);
      const shape = pts.map(([x, y]) => [x * side, y]);
      decal(ctx, body, shift(shape, side * tx, ty, 1.08), -1, m.tailHousing, 0.004);
      decal(ctx, body, shift(shape, side * tx, ty, 0.88), -1, tail, 0.007);
    }
    if (r.bar) {
      const bar = new THREE.Mesh(new THREE.BoxGeometry(W * r.bar, 0.025, 0.02), r.barRed ? tail : m.chrome);
      bar.position.z = 0.02;
      P(bar, 0, ty + (r.barY ?? 0));
    }
  }
  const plateM = new THREE.Mesh(new THREE.BoxGeometry(0.31, 0.155, 0.01), m.plate);
  plateM.position.z = 0.012;
  P(plateM, 0, r.plateY ?? 0.8);
  const diff = new THREE.Mesh(new THREE.BoxGeometry(W * 0.78, 0.1, 0.05), m.black);
  P(diff, 0, ctx.bottom(1, 0) + 0.06, { width: W * 0.78 });
  if (r.bumper) {
    const bump = new THREE.Mesh(new THREE.BoxGeometry(W * 0.92, 0.16, 0.12), m.trim);
    P(bump, 0, ctx.bottom(1, 0) + 0.12, { sink: -0.03 });
  }
  for (const ex of r.exhaust ?? []) {
    const pipe = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 0.14, 14, 1, true), m.chrome);
    pipe.rotation.x = Math.PI / 2;
    pipe.material.side = THREE.DoubleSide;
    P(pipe, ex, d.clear + 0.1, { sink: -0.02 });
  }
}

// Merge every mesh under root into one mesh per material (with transforms baked in) so a
// car costs a handful of draw calls instead of a few hundred.
function bake(root) {
  root.updateMatrixWorld(true);
  const inv = new THREE.Matrix4().copy(root.matrixWorld).invert();
  const buckets = new Map();
  const meshes = [];
  root.traverse((o) => { if (o.isMesh && o !== root) meshes.push(o); });
  for (const o of meshes) {
    const rel = new THREE.Matrix4().multiplyMatrices(inv, o.matrixWorld);
    let geo = o.geometry.index ? o.geometry.toNonIndexed() : o.geometry.clone();
    for (const k of Object.keys(geo.attributes)) if (k !== 'position' && k !== 'normal') geo.deleteAttribute(k);
    if (!geo.attributes.normal) geo.computeVertexNormals();
    geo.applyMatrix4(rel);
    const parts = [];
    if (Array.isArray(o.material)) {
      for (const gr of geo.groups) {
        const sub = new THREE.BufferGeometry();
        for (const k of ['position', 'normal']) {
          const a = geo.attributes[k];
          sub.setAttribute(k, new THREE.BufferAttribute(a.array.slice(gr.start * 3, (gr.start + gr.count) * 3), 3));
        }
        parts.push([o.material[gr.materialIndex], sub]);
      }
    } else parts.push([o.material, geo]);
    for (const [mat, g] of parts) {
      g.clearGroups();
      if (!buckets.has(mat)) buckets.set(mat, []);
      buckets.get(mat).push(g);
    }
  }
  for (const o of meshes) o.parent.remove(o);
  for (const ch of root.children.slice()) if (ch.isGroup && !ch.children.length) root.remove(ch);
  for (const [mat, geos] of buckets) {
    const merged = mergeGeometries(geos, false);
    if (!merged) continue;
    const mesh = new THREE.Mesh(merged, mat);
    mesh.castShadow = mat !== M().liner;
    root.add(mesh);
  }
}

const templates = new Map();
// Build (or reuse) the model for a car and give this copy its own paint and brake lights.
export function buildCar(car, color = '#c22', quality = 'high') {
  const key = car.id + '|' + quality;
  if (!templates.has(key)) templates.set(key, buildTemplate(car, '#808080', quality));
  const t = templates.get(key);
  const g = t.clone(true);
  const paint = t.userData.paint.clone();
  paint.color = new THREE.Color(color);
  const tail = t.userData.tailMat.clone();
  g.traverse((o) => {
    if (!o.isMesh) return;
    if (o.material === t.userData.paint) o.material = paint;
    else if (o.material === t.userData.tailMat) o.material = tail;
    else if (o.material === M().shadow || o.userData.blob) o.material = o.material.clone();
  });
  const body = g.getObjectByName('body');
  const wheels = t.userData.wheels.map((w, i) => {
    const holder = g.getObjectByName('wheel' + i);
    const wheel = holder.getObjectByName('tire');
    wheel.userData = { spin: wheel.getObjectByName('spin') };
    return { holder, wheel, left: w.left, front: w.front, sign: w.left ? 1 : -1, dims: w.dims };
  });
  g.userData = { ...t.userData, wheels, bodyGroup: body, tailMat: tail, paint };
  return g;
}

// Pose a car group from the vehicle state.
export function updateCar(group, v) {
  const ud = group.userData;
  group.position.set(v.x, v.y, v.z);
  group.rotation.set(0, v.yaw, 0);
  // the body leans and the front wheels turn only as far as the tires clear the bodywork
  const [steer, pitch, roll] = clampPose(ud.limits, v.steer, v.pitch, v.roll);
  ud.bodyGroup.rotation.set(pitch, 0, roll);
  for (let i = 0; i < 4; i++) {
    const w = ud.wheels[i];
    const ws = v.wheels[i];
    w.holder.rotation.y = w.front ? steer : 0;
    w.wheel.userData.spin.rotation.x = (w.sign ?? 1) * ws.angle;
  }
  if (ud.tailMat) ud.tailMat.emissiveIntensity = v.brake > 0.05 ? 2.4 : 0.3;
}
