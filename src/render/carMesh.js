// Procedural car bodies: an extruded side profile with rounded edges, a glass cabin and detailed wheels.
import * as THREE from 'three';

// Side profiles as [x along length 0..1, height m] (lower body) and cabin outlines.
const STYLES = {
  sedan: { len: 1.72, h: 1.45, body: [[0, 0.32], [0.02, 0.62], [0.2, 0.78], [0.33, 0.82], [0.75, 0.84], [0.96, 0.82], [1, 0.62], [1, 0.32]], cabin: [[0.3, 0.82], [0.43, 1.4], [0.68, 1.42], [0.84, 0.86]] },
  hatch: { len: 1.62, h: 1.45, body: [[0, 0.32], [0.02, 0.62], [0.22, 0.8], [0.35, 0.84], [0.9, 0.88], [0.995, 0.86], [1, 0.32]], cabin: [[0.32, 0.84], [0.47, 1.42], [0.88, 1.42], [0.985, 0.9]] },
  suv: { len: 1.68, h: 1.7, body: [[0, 0.42], [0.02, 0.8], [0.22, 0.98], [0.32, 1.0], [0.95, 1.02], [1, 0.96], [1, 0.42]], cabin: [[0.3, 1.0], [0.42, 1.66], [0.92, 1.66], [0.985, 1.06]] },
  pickup: { len: 1.6, h: 1.86, body: [[0, 0.5], [0.01, 1.02], [0.2, 1.14], [0.3, 1.16], [1, 1.14], [1, 0.5]], cabin: [[0.32, 1.16], [0.4, 1.84], [0.62, 1.84], [0.63, 1.16]], bed: true },
  coupe: { len: 1.7, h: 1.32, body: [[0, 0.3], [0.02, 0.56], [0.26, 0.72], [0.36, 0.76], [0.8, 0.8], [0.98, 0.8], [1, 0.6], [1, 0.3]], cabin: [[0.34, 0.76], [0.5, 1.28], [0.66, 1.28], [0.92, 0.82]] },
  muscle: { len: 1.75, h: 1.38, body: [[0, 0.32], [0.015, 0.66], [0.3, 0.82], [0.38, 0.84], [0.82, 0.86], [0.99, 0.86], [1, 0.66], [1, 0.32]], cabin: [[0.38, 0.84], [0.53, 1.34], [0.67, 1.34], [0.92, 0.88]] },
  roadster: { len: 1.72, h: 1.23, body: [[0, 0.3], [0.02, 0.56], [0.25, 0.7], [0.4, 0.74], [0.85, 0.78], [0.99, 0.78], [1, 0.58], [1, 0.3]], cabin: [[0.42, 0.74], [0.5, 1.12], [0.68, 1.15], [0.78, 0.78]], soft: true },
};

const shared = {};
function mats() {
  if (shared.ready) return shared;
  shared.tire = new THREE.MeshStandardMaterial({ color: 0x151515, roughness: 0.92 });
  shared.rim = new THREE.MeshStandardMaterial({ color: 0xc8cbd0, metalness: 0.9, roughness: 0.28 });
  shared.dark = new THREE.MeshStandardMaterial({ color: 0x0d0e10, roughness: 0.6, metalness: 0.2 });
  shared.glass = new THREE.MeshPhysicalMaterial({ color: 0x0b1015, metalness: 0.1, roughness: 0.05, transmission: 0, transparent: true, opacity: 0.88, clearcoat: 1 });
  shared.head = new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xfff4d8, emissiveIntensity: 0.6 });
  shared.chrome = new THREE.MeshStandardMaterial({ color: 0xdddddd, metalness: 1, roughness: 0.15 });
  shared.caliper = new THREE.MeshStandardMaterial({ color: 0xc41d1d, roughness: 0.4 });
  shared.disc = new THREE.MeshStandardMaterial({ color: 0x777777, metalness: 0.8, roughness: 0.45 });
  shared.shadow = new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.45, depthWrite: false });
  shared.ready = true;
  return shared;
}

function shadowTexture() {
  if (shared.shadowTex) return shared.shadowTex;
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d');
  const grd = g.createRadialGradient(32, 32, 4, 32, 32, 32);
  grd.addColorStop(0, 'rgba(0,0,0,1)');
  grd.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = grd;
  g.fillRect(0, 0, 64, 64);
  shared.shadowTex = new THREE.CanvasTexture(c);
  return shared.shadowTex;
}

// Interpolate a polyline [[x, y]] at x (x ascending or descending handled).
function interp(pts, x) {
  const P = pts.slice().sort((a, b) => a[0] - b[0]);
  if (x <= P[0][0]) return P[0][1];
  for (let i = 1; i < P.length; i++) {
    if (x <= P[i][0]) {
      const t = (x - P[i - 1][0]) / (P[i][0] - P[i - 1][0] || 1);
      return P[i - 1][1] + (P[i][1] - P[i - 1][1]) * t;
    }
  }
  return P[P.length - 1][1];
}

// Loft a closed tube through cross-sections. stations: [{ z, y0, y1, hw, n, topHw }]
function loftGeometry(stations, ring = 20) {
  const pos = [];
  const idx = [];
  for (const st of stations) {
    const cy = (st.y0 + st.y1) / 2;
    const hh = (st.y1 - st.y0) / 2;
    for (let k = 0; k < ring; k++) {
      const a = (k / ring) * Math.PI * 2;
      const c = Math.cos(a);
      const sn = Math.sin(a);
      const e = 2 / st.n;
      const px = Math.sign(c) * Math.pow(Math.abs(c), e);
      const py = Math.sign(sn) * Math.pow(Math.abs(sn), e);
      // narrower toward the top (tumblehome)
      const w = py > 0 ? st.hw + (st.topHw - st.hw) * py : st.hw * (1 - 0.06 * -py);
      pos.push(px * w, cy + py * hh, st.z);
    }
  }
  const S = stations.length;
  for (let i = 0; i < S - 1; i++) {
    for (let k = 0; k < ring; k++) {
      const a = i * ring + k;
      const b = i * ring + ((k + 1) % ring);
      const c = (i + 1) * ring + k;
      const d = (i + 1) * ring + ((k + 1) % ring);
      idx.push(a, c, b, b, c, d);
    }
  }
  // caps
  for (const [i, flip] of [[0, true], [S - 1, false]]) {
    const st = stations[i];
    const center = pos.length / 3;
    pos.push(0, (st.y0 + st.y1) / 2, st.z);
    for (let k = 0; k < ring; k++) {
      const a = i * ring + k;
      const b = i * ring + ((k + 1) % ring);
      if (flip) idx.push(center, b, a);
      else idx.push(center, a, b);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

function bodyStations(st, length, width, clearance) {
  const top = st.body.filter(([, y], i) => i > 0 && i < st.body.length - 1);
  const out = [];
  const N = 28;
  for (let i = 0; i <= N; i++) {
    const f = i / N; // 0 = front
    const ease = Math.min(1, Math.min(f, 1 - f) / 0.12);
    const taper = 0.78 + 0.22 * Math.sin((ease * Math.PI) / 2);
    const yTop = interp(top, Math.min(0.999, Math.max(0.001, f)));
    const endDrop = 1 - Math.pow(1 - ease, 2) * 0.35;
    out.push({ z: (0.5 - f) * length, y0: clearance, y1: clearance + (yTop - clearance) * endDrop, hw: (width / 2) * taper, topHw: (width / 2) * taper * 0.9, n: 5 });
  }
  return out;
}

function cabinStations(st, length, width, beltAt) {
  const [a, b, c, d] = st.cabin;
  const out = [];
  const N = 16;
  const top = (x) => {
    if (x <= b[0]) return a[1] + ((b[1] - a[1]) * (x - a[0])) / (b[0] - a[0]);
    if (x <= c[0]) return b[1] + ((c[1] - b[1]) * (x - b[0])) / (c[0] - b[0] || 1);
    return c[1] + ((d[1] - c[1]) * (x - c[0])) / (d[0] - c[0]);
  };
  for (let i = 0; i <= N; i++) {
    const x = a[0] + ((d[0] - a[0]) * i) / N;
    const y0 = beltAt(x) - 0.04;
    const y1 = Math.max(y0 + 0.03, top(x));
    out.push({ z: (0.5 - x) * length, y0, y1, hw: width / 2, topHw: width / 2 * 0.86, n: 6 });
  }
  return out;
}

function profileShape(points, length) {
  const s = new THREE.Shape();
  points.forEach(([x, y], i) => {
    const px = (0.5 - x) * length;
    if (i === 0) s.moveTo(px, y);
    else s.lineTo(px, y);
  });
  s.closePath();
  return s;
}

function extrude(points, length, width, bevel) {
  const shape = profileShape(points, length);
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: width - bevel * 2,
    bevelEnabled: true,
    bevelThickness: bevel,
    bevelSize: bevel,
    bevelSegments: 4,
    curveSegments: 6,
  });
  geo.translate(0, 0, -(width - bevel * 2) / 2);
  // shape x is along length; rotate so length is along +z
  geo.rotateY(-Math.PI / 2);
  geo.computeVertexNormals();
  return geo;
}

export function createWheel(radius, width, { spokes = 5, caliper = false } = {}) {
  const m = mats();
  const g = new THREE.Group();
  const tire = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, width, 28, 1), m.tire);
  tire.rotation.z = Math.PI / 2;
  tire.castShadow = true;
  g.add(tire);
  const torus = new THREE.Mesh(new THREE.TorusGeometry(radius - width * 0.18, width * 0.2, 8, 28), m.tire);
  torus.rotation.y = Math.PI / 2;
  g.add(torus);
  const spin = new THREE.Group();
  const rimR = radius * 0.66;
  const rim = new THREE.Mesh(new THREE.CylinderGeometry(rimR, rimR, width * 1.02, 24, 1, true), m.rim);
  rim.rotation.z = Math.PI / 2;
  spin.add(rim);
  const face = new THREE.Mesh(new THREE.CircleGeometry(rimR * 0.98, 24), m.dark);
  face.rotation.y = Math.PI / 2;
  face.position.x = width * 0.35;
  spin.add(face);
  for (let i = 0; i < spokes; i++) {
    const sp = new THREE.Mesh(new THREE.BoxGeometry(0.03, rimR * 1.8, 0.055), m.rim);
    sp.rotation.x = (i / spokes) * Math.PI;
    sp.position.x = width * 0.45;
    spin.add(sp);
  }
  const hub = new THREE.Mesh(new THREE.CylinderGeometry(rimR * 0.2, rimR * 0.2, 0.06, 12), m.chrome);
  hub.rotation.z = Math.PI / 2;
  hub.position.x = width * 0.48;
  spin.add(hub);
  g.add(spin);
  const disc = new THREE.Mesh(new THREE.CylinderGeometry(rimR * 0.85, rimR * 0.85, 0.03, 20), m.disc);
  disc.rotation.z = Math.PI / 2;
  disc.position.x = width * 0.1;
  g.add(disc);
  if (caliper) {
    const cal = new THREE.Mesh(new THREE.BoxGeometry(0.08, rimR * 0.5, rimR * 0.35), m.caliper);
    cal.position.set(width * 0.22, rimR * 0.55, 0);
    g.add(cal);
  }
  g.userData.spin = spin;
  return g;
}

// Build a car group. Returns { group, wheels: [group x4], body, brake material, update(vehicle) }
export function createCar(spec, color = '#c22', quality = 'high') {
  const m = mats();
  const car = spec.car;
  const st = STYLES[car.body] ?? STYLES.sedan;
  const length = Math.max(car.wheelbase * st.len, car.wheelbase + 1.6);
  const width = car.track + 0.28;
  const group = new THREE.Group();
  const bodyGroup = new THREE.Group();
  group.add(bodyGroup);
  const paint = new THREE.MeshPhysicalMaterial({ color: new THREE.Color(color), metalness: 0.3, roughness: 0.38, clearcoat: 0.8, clearcoatRoughness: 0.12, envMapIntensity: 0.7 });
  const rideLift = car.body === 'pickup' || car.body === 'suv' ? 0.08 : 0;
  const clearance = st.body[0][1] - 0.05;
  const body = new THREE.Mesh(loftGeometry(bodyStations(st, length, width, clearance), 24), paint);
  body.castShadow = true;
  body.receiveShadow = false;
  bodyGroup.add(body);
  // wheelbase offset: center the wheels a bit behind the body center
  const front = car.wheelbase * (1 - car.front);
  const rear = car.wheelbase * car.front;
  const shift = (front - rear) / 2;
  bodyGroup.position.z = shift * 0.3;
  // cabin glass + roof
  const cabinW = width * (st.soft ? 0.84 : 0.8);
  const beltTop = st.body.filter((p, i) => i > 0 && i < st.body.length - 1);
  const cabin = new THREE.Mesh(loftGeometry(cabinStations(st, length, cabinW, (x) => interp(beltTop, x)), 20), m.glass);
  cabin.castShadow = true;
  bodyGroup.add(cabin);
  if (!st.soft) {
    // painted roof panel over the glass
    const [, b1, c1] = st.cabin;
    const roofSt = [];
    for (let i = 0; i <= 8; i++) {
      const x = b1[0] + 0.01 + ((c1[0] - b1[0] - 0.02) * i) / 8;
      const y = b1[1] + ((c1[1] - b1[1]) * i) / 8;
      roofSt.push({ z: (0.5 - x) * length, y0: y - 0.03, y1: y + 0.035, hw: cabinW / 2 * 0.86, topHw: cabinW / 2 * 0.8, n: 6 });
    }
    const roof = new THREE.Mesh(loftGeometry(roofSt, 16), paint);
    roof.castShadow = true;
    bodyGroup.add(roof);
  }
  if (st.bed) {
    const bedFloor = new THREE.Mesh(new THREE.BoxGeometry(width * 0.84, 0.03, length * 0.33), m.dark);
    bedFloor.position.set(0, 1.11, -length * 0.31);
    bodyGroup.add(bedFloor);
  }
  // grille, lights, mirrors
  const frontZ = length / 2;
  const noseH = st.body[1][1];
  const grille = new THREE.Mesh(new THREE.BoxGeometry(width * 0.5, 0.16, 0.04), m.dark);
  grille.position.set(0, noseH * 0.75, frontZ + 0.02);
  bodyGroup.add(grille);
  for (const sx of [-1, 1]) {
    const hl = new THREE.Mesh(new THREE.BoxGeometry(width * 0.2, 0.08, 0.05), m.head);
    hl.position.set(sx * width * 0.33, noseH * 0.92, frontZ - 0.03);
    bodyGroup.add(hl);
    const mir = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.1, 0.08), paint);
    mir.position.set(sx * (width / 2 + 0.05), st.cabin[0][1] + 0.12, -(st.cabin[0][0] - 0.5) * length - 0.15);
    bodyGroup.add(mir);
  }
  const tailMat = new THREE.MeshStandardMaterial({ color: 0x550000, emissive: 0xff1a1a, emissiveIntensity: 0.25 });
  const rearH = st.body[st.body.length - 2][1];
  for (const sx of [-1, 1]) {
    const tl = new THREE.Mesh(new THREE.BoxGeometry(width * 0.24, 0.08, 0.05), tailMat);
    tl.position.set(sx * width * 0.32, rearH * 0.88, -frontZ + 0.02);
    bodyGroup.add(tl);
  }
  // under-tray to hide the gap
  const tray = new THREE.Mesh(new THREE.BoxGeometry(width * 0.92, 0.12, length * 0.92), m.dark);
  tray.position.y = st.body[0][1] + 0.02;
  bodyGroup.add(tray);
  bodyGroup.position.y = rideLift;

  // wheels
  const R = car.tireRadius;
  const tw = 0.2 + R * 0.12;
  const wheels = [];
  const offs = [
    [front, car.track / 2],
    [front, -car.track / 2],
    [-rear, car.track / 2],
    [-rear, -car.track / 2],
  ];
  offs.forEach(([fz, lx], i) => {
    const holder = new THREE.Group();
    const w = createWheel(R, tw, { spokes: car.body === 'pickup' ? 6 : 5, caliper: quality !== 'low' });
    if (lx < 0) w.rotation.y = Math.PI; // outer face outward
    holder.add(w);
    // in our world, body-left (+lateral) is +x in the car's local frame with forward +z
    holder.position.set(lx, R, fz - shift * 0.0 + 0);
    group.add(holder);
    wheels.push({ holder, wheel: w, left: lx > 0, front: i < 2 });
  });
  // place body relative to axles: body center between axles adjusted
  bodyGroup.position.z = (front - rear) / 2 - 0.0;
  // the profile is centered; shift so the front overhang is shorter
  bodyGroup.position.z = (front - rear) / 2 + (length - car.wheelbase) * 0.02;

  // blob shadow
  const blob = new THREE.Mesh(new THREE.PlaneGeometry(width * 1.4, length * 1.15), m.shadow.clone());
  blob.material.map = shadowTexture();
  blob.rotation.x = -Math.PI / 2;
  blob.position.y = 0.03;
  blob.renderOrder = 1;
  group.add(blob);

  group.userData = { wheels, bodyGroup, tailMat, paint, length, width, height: st.h };
  return group;
}

// Pose a car group from the vehicle state.
export function updateCar(group, v) {
  const ud = group.userData;
  group.position.set(v.x, v.y, v.z);
  group.rotation.set(0, v.yaw, 0);
  ud.bodyGroup.rotation.set(v.pitch, 0, v.roll);
  for (let i = 0; i < 4; i++) {
    const w = ud.wheels[i];
    const ws = v.wheels[i];
    w.holder.rotation.y = w.front ? v.steer : 0;
    // spin: rotate around local x
    w.wheel.userData.spin.rotation.x = (w.left ? 1 : -1) * ws.angle;
  }
  ud.tailMat.emissiveIntensity = v.brake > 0.05 ? 2.2 : 0.25;
  if (v.damage > 0 && ud.paint && !ud.dentShown && v.damage > 0.5) {
    ud.paint.roughness = 0.6;
    ud.dentShown = true;
  }
}
