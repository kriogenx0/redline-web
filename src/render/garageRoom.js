// The garage your cars live in: a dark detailing-shop workshop around the turntable, lit by
// a honeycomb of hexagon light tubes across the ceiling, with a glossy dark floor, a painted
// work bay, walls of tool chests, tire racks, oil drums and a roll-up door. Everything is
// procedural (canvas textures, simple shapes).
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import * as THREE from 'three';

const SIZE = 26; // room width and depth, metres (the showroom camera orbits at up to 9.5 m)
const HEIGHT = 4.6; // low enough that the hexagon lights show above the walls

function canvasTex(w, h, draw, repeat = [1, 1]) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(...repeat);
  t.anisotropy = 8;
  return t;
}

// a seeded random so the room looks the same every visit
function rand(seed) {
  let s = seed;
  return () => ((s = (s * 16807) % 2147483647) / 2147483647);
}

function concrete() {
  const r = rand(7);
  return canvasTex(512, 512, (g, w, h) => {
    g.fillStyle = '#2a2c30';
    g.fillRect(0, 0, w, h);
    for (let i = 0; i < 9000; i++) {
      const v = 30 + r() * 26;
      g.fillStyle = `rgba(${v},${v + 2},${v + 5},${0.12 + r() * 0.2})`;
      g.fillRect(r() * w, r() * h, 1 + r() * 2, 1 + r() * 2);
    }
    // soft stains
    for (let i = 0; i < 14; i++) {
      const x = r() * w, y = r() * h, rad = 20 + r() * 70;
      const grd = g.createRadialGradient(x, y, 0, x, y, rad);
      grd.addColorStop(0, `rgba(12,12,14,${0.15 + r() * 0.15})`);
      grd.addColorStop(1, 'rgba(12,12,14,0)');
      g.fillStyle = grd;
      g.fillRect(x - rad, y - rad, rad * 2, rad * 2);
    }
    // saw-cut control joints
    g.strokeStyle = 'rgba(8,8,10,0.8)';
    g.lineWidth = 2;
    g.strokeRect(1, 1, w - 2, h - 2);
  }, [SIZE / 4, SIZE / 4]);
}

function wallTex() {
  return canvasTex(512, 512, (g, w, h) => {
    // corrugated steel panels above a dark wainscot
    const wain = h * (1.2 / HEIGHT);
    for (let x = 0; x < w; x += 16) {
      const grd = g.createLinearGradient(x, 0, x + 16, 0);
      grd.addColorStop(0, '#2c2f33');
      grd.addColorStop(0.5, '#3a3d42');
      grd.addColorStop(1, '#26292d');
      g.fillStyle = grd;
      g.fillRect(x, 0, 16, h - wain);
    }
    g.fillStyle = '#141518';
    g.fillRect(0, h - wain, w, wain);
    g.fillStyle = '#e3262e';
    g.fillRect(0, h - wain - 6, w, 6);
  }, [SIZE / 6, 1]);
}

function pegboard() {
  const r = rand(3);
  return canvasTex(1024, 384, (g, w, h) => {
    g.fillStyle = '#3d4249';
    g.fillRect(0, 0, w, h);
    g.fillStyle = '#2a2e33';
    for (let y = 12; y < h; y += 24) for (let x = 12; x < w; x += 24) g.fillRect(x - 2, y - 2, 4, 4);
    // tool silhouettes
    g.lineCap = 'round';
    const tools = ['wrench', 'wrench', 'hammer', 'screwdriver', 'screwdriver', 'pliers', 'wrench', 'socket'];
    let x = 40;
    while (x < w - 60) {
      const t = tools[Math.floor(r() * tools.length)];
      const y = 60 + r() * 60;
      g.strokeStyle = g.fillStyle = ['#c8ccd2', '#d23a32', '#e0b23a', '#9fa5ad'][Math.floor(r() * 4)];
      if (t === 'wrench') {
        const len = 120 + r() * 120;
        g.lineWidth = 10;
        g.beginPath(); g.moveTo(x, y); g.lineTo(x, y + len); g.stroke();
        g.lineWidth = 7;
        g.beginPath(); g.arc(x, y - 6, 13, 0.6, Math.PI * 2 - 0.6 + Math.PI); g.stroke();
        x += 34;
      } else if (t === 'hammer') {
        g.lineWidth = 11;
        g.beginPath(); g.moveTo(x, y + 20); g.lineTo(x, y + 200); g.stroke();
        g.fillStyle = '#7c8189';
        g.fillRect(x - 30, y, 60, 26);
        x += 70;
      } else if (t === 'screwdriver') {
        g.lineWidth = 16;
        g.beginPath(); g.moveTo(x, y); g.lineTo(x, y + 60); g.stroke();
        g.strokeStyle = '#c8ccd2';
        g.lineWidth = 5;
        g.beginPath(); g.moveTo(x, y + 60); g.lineTo(x, y + 150); g.stroke();
        x += 30;
      } else if (t === 'pliers') {
        g.lineWidth = 8;
        g.beginPath(); g.moveTo(x - 12, y + 150); g.lineTo(x, y + 40); g.lineTo(x + 12, y + 150); g.stroke();
        g.fillStyle = '#9fa5ad';
        g.fillRect(x - 8, y, 16, 44);
        x += 46;
      } else {
        for (let k = 0; k < 6; k++) {
          g.beginPath(); g.arc(x + k * 26, y + 250, 9 + k, 0, Math.PI * 2); g.fill();
        }
        x += 170;
      }
    }
  });
}

function drawers(color) {
  return canvasTex(256, 256, (g, w, h) => {
    g.fillStyle = color;
    g.fillRect(0, 0, w, h);
    const rows = [0, 0.12, 0.24, 0.36, 0.5, 0.66, 0.84, 1];
    for (let i = 0; i < rows.length - 1; i++) {
      const y0 = rows[i] * h + 3, y1 = rows[i + 1] * h - 3;
      g.fillStyle = 'rgba(0,0,0,0.25)';
      g.fillRect(6, y1 - 2, w - 12, 3);
      g.fillStyle = '#c9ccd1';
      g.fillRect(w * 0.15, y0 + (y1 - y0) * 0.18, w * 0.7, 5);
    }
  });
}

function rollDoor() {
  return canvasTex(256, 512, (g, w, h) => {
    for (let y = 0; y < h; y += 14) {
      const grd = g.createLinearGradient(0, y, 0, y + 14);
      grd.addColorStop(0, '#c9ccd0');
      grd.addColorStop(0.6, '#e2e4e6');
      grd.addColorStop(1, '#8f9398');
      g.fillStyle = grd;
      g.fillRect(0, y, w, 14);
    }
  });
}

function signTex() {
  return canvasTex(1024, 256, (g, w, h) => {
    g.fillStyle = '#0c0d10';
    g.fillRect(0, 0, w, h);
    g.font = 'italic 800 150px Inter, system-ui, sans-serif';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.shadowColor = '#ff2a2a';
    g.shadowBlur = 30;
    g.fillStyle = '#ff3b3b';
    g.fillText('REDLINE', w / 2, h / 2 + 8);
    g.shadowBlur = 0;
    g.fillStyle = '#ffd5d5';
    g.fillText('REDLINE', w / 2, h / 2 + 8);
  });
}

function hazard() {
  return canvasTex(256, 32, (g, w, h) => {
    g.fillStyle = '#f2c230';
    g.fillRect(0, 0, w, h);
    g.fillStyle = '#16171a';
    for (let x = -h; x < w; x += 2 * h) {
      g.beginPath();
      g.moveTo(x, h); g.lineTo(x + h, 0); g.lineTo(x + 2 * h, 0); g.lineTo(x + h, h);
      g.fill();
    }
  });
}

function box(w, h, d, mat, x, y, z, parent, shadow = true) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
  m.position.set(x, y + h / 2, z);
  m.castShadow = shadow;
  m.receiveShadow = true;
  parent.add(m);
  return m;
}

function tire(r, w, parent, x, y, z, rx = Math.PI / 2, ry = 0) {
  const geo = new THREE.TorusGeometry(r - w * 0.35, w * 0.45, 10, 28);
  geo.scale(1, 1, w / (w * 0.9));
  const m = new THREE.Mesh(geo, TIRE);
  m.rotation.set(rx, ry, 0);
  m.position.set(x, y, z);
  m.castShadow = true;
  parent.add(m);
}
let TIRE;

// A run of tool chests against a wall: rolling cabinets with top boxes and a steel worktop.
// (cx, wz): centre of the run on the wall line; ry turns it to face into the room.
function toolWall(room, cx, wz, ry, n, front, side, front2, side2, steel) {
  const run = new THREE.Group();
  const W = 1.5;
  for (let i = 0; i < n; i++) {
    const x = (i - (n - 1) / 2) * (W + 0.04);
    const [f, sd] = i % 4 === 3 ? [front2, side2] : [front, side];
    const tall = i % 3 === 1;
    // box faces: +x, -x, +y, -y, +z (front), -z
    box(W, 1.0, 0.62, [sd, sd, steel, sd, f, sd], x, 0.1, 0.36, run);
    box(W + 0.02, 0.04, 0.66, steel, x, 1.1, 0.36, run);
    if (tall) box(W, 1.2, 0.5, [sd, sd, sd, sd, f, sd], x, 1.14, 0.3, run);
    else box(W, 0.48, 0.5, [sd, sd, steel, sd, f, sd], x, 1.14, 0.3, run);
    for (const dx of [-W / 2 + 0.1, W / 2 - 0.1]) {
      const c = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.04, 12), TIRE);
      c.rotation.z = Math.PI / 2;
      c.position.set(x + dx, 0.05, 0.6);
      run.add(c);
    }
  }
  run.rotation.y = ry;
  run.position.set(cx, 0, wz);
  room.add(run);
}

// A honeycomb of hexagon light tubes (pointy-top hexes, edges shared between neighbours)
// filling a w x d rectangle at height y, with a border tube round it. One merged mesh.
function hexLights(w, d, r, t, y) {
  const geos = [];
  const seen = new Set();
  const dx = Math.sqrt(3) * r, dz = 1.5 * r;
  const corners = (cx, cz) => [...Array(6)].map((_, k) => {
    const a = Math.PI / 6 + (k * Math.PI) / 3;
    return [cx + Math.cos(a) * r, cz + Math.sin(a) * r];
  });
  const tube = (x0, z0, x1, z1) => {
    const len = Math.hypot(x1 - x0, z1 - z0);
    const g = new THREE.BoxGeometry(t, t * 0.6, len + t * 0.6);
    g.rotateY(Math.atan2(x1 - x0, z1 - z0));
    g.translate((x0 + x1) / 2, y, (z0 + z1) / 2);
    geos.push(g);
  };
  const rows = Math.floor(d / 2 / dz) - 1, cols = Math.floor(w / 2 / dx) - 1;
  for (let j = -rows; j <= rows; j++) {
    for (let i = -cols; i <= cols; i++) {
      const cx = i * dx + (j & 1 ? dx / 2 : 0), cz = j * dz;
      const cs = corners(cx, cz);
      for (let k = 0; k < 6; k++) {
        const [a, b] = [cs[k], cs[(k + 1) % 6]];
        const key = [Math.round((a[0] + b[0]) * 50), Math.round((a[1] + b[1]) * 50)].join(',');
        if (seen.has(key)) continue;
        seen.add(key);
        tube(a[0], a[1], b[0], b[1]);
      }
    }
  }
  // border
  const bx = (cols + 1) * dx, bz = (rows + 1) * dz;
  tube(-bx, -bz, bx, -bz);
  tube(-bx, bz, bx, bz);
  tube(-bx, -bz, -bx, bz);
  tube(bx, -bz, bx, bz);
  const mesh = new THREE.Mesh(mergeGeometries(geos), new THREE.MeshBasicMaterial({ color: 0xf6f8ff, toneMapped: false }));
  mesh.name = 'hexLights';
  return mesh;
}

export function buildGarageRoom(quality = 'high') {
  const room = new THREE.Group();
  room.name = 'garage';
  TIRE = new THREE.MeshStandardMaterial({ color: 0x151515, roughness: 0.9 });
  const H = SIZE / 2;

  // floor: polished sealed concrete, with a painted work bay under the car
  const floor = new THREE.Mesh(
    new THREE.PlaneGeometry(SIZE, SIZE),
    new THREE.MeshStandardMaterial({ map: concrete(), roughness: 0.42, metalness: 0, envMapIntensity: 0.9 }),
  );
  floor.rotation.x = -Math.PI / 2;
  floor.receiveShadow = true;
  room.add(floor);
  const bay = new THREE.Mesh(new THREE.PlaneGeometry(3.8, 6.6), new THREE.MeshStandardMaterial({ color: 0x1a1b1e, roughness: 0.5, envMapIntensity: 0.8, polygonOffset: true, polygonOffsetFactor: -1 }));
  bay.rotation.x = -Math.PI / 2;
  bay.position.y = 0.002;
  bay.receiveShadow = true;
  room.add(bay);
  const hz = hazard();
  for (const [w, x, z, rot] of [[3.8, 0, 3.3, 0], [3.8, 0, -3.3, 0], [6.6, 1.9, 0, Math.PI / 2], [6.6, -1.9, 0, Math.PI / 2]]) {
    const t = hz.clone();
    t.repeat.set(w / 0.9, 1);
    t.needsUpdate = true;
    const s = new THREE.Mesh(new THREE.PlaneGeometry(w + 0.12, 0.12), new THREE.MeshStandardMaterial({ map: t, roughness: 0.5, polygonOffset: true, polygonOffsetFactor: -2 }));
    s.rotation.set(-Math.PI / 2, 0, rot);
    s.position.set(x, 0.003, z);
    s.receiveShadow = true;
    room.add(s);
  }

  // walls (they cast no shadow, so the key light still reaches the car)
  const wallMat = new THREE.MeshStandardMaterial({ map: wallTex(), roughness: 0.55, metalness: 0.4, envMapIntensity: 0.6 });
  for (const [x, z, ry] of [[0, -H, 0], [0, H, Math.PI], [-H, 0, Math.PI / 2], [H, 0, -Math.PI / 2]]) {
    const w = new THREE.Mesh(new THREE.PlaneGeometry(SIZE, HEIGHT), wallMat);
    w.position.set(x, HEIGHT / 2, z);
    w.rotation.y = ry;
    w.receiveShadow = true;
    room.add(w);
  }

  // ceiling: matte black, so the light grid stands out
  const ceil = new THREE.Mesh(new THREE.PlaneGeometry(SIZE, SIZE), new THREE.MeshStandardMaterial({ color: 0x0b0c0e, roughness: 0.9 }));
  ceil.rotation.x = Math.PI / 2;
  ceil.position.y = HEIGHT;
  room.add(ceil);

  // back wall: a pegboard over a long run of tool chests
  const peg = new THREE.Mesh(new THREE.PlaneGeometry(8, 1.6), new THREE.MeshStandardMaterial({ map: pegboard(), roughness: 0.7 }));
  peg.position.set(0, 2.75, -H + 0.03);
  room.add(peg);
  const steel = new THREE.MeshStandardMaterial({ color: 0x9aa0a8, roughness: 0.3, metalness: 0.85 });
  const red = new THREE.MeshStandardMaterial({ map: drawers('#b3141c'), roughness: 0.3, metalness: 0.5 });
  const redPlain = new THREE.MeshStandardMaterial({ color: 0xb3141c, roughness: 0.3, metalness: 0.5 });
  const black = new THREE.MeshStandardMaterial({ map: drawers('#18191c'), roughness: 0.35, metalness: 0.4 });
  const blackPlain = new THREE.MeshStandardMaterial({ color: 0x18191c, roughness: 0.35, metalness: 0.4 });
  toolWall(room, 0, -H, 0, 9, red, redPlain, black, blackPlain, steel);
  // left wall: the sign, a tire rack and oil drums
  const sign = new THREE.Mesh(new THREE.PlaneGeometry(5.2, 1.3), new THREE.MeshBasicMaterial({ map: signTex(), toneMapped: false }));
  sign.position.set(-H + 0.04, 3.55, 0);
  sign.rotation.y = Math.PI / 2;
  room.add(sign);
  for (const z of [-4.5, -2.7]) {
    box(0.6, 2.6, 0.06, steel, -H + 0.4, 0, z - 0.85, room);
    box(0.6, 2.6, 0.06, steel, -H + 0.4, 0, z + 0.85, room);
    for (const y of [0.45, 1.35, 2.25]) {
      box(0.6, 0.04, 1.76, steel, -H + 0.4, y - 0.36, z, room, false);
      for (const dz of [-0.55, 0, 0.55]) tire(0.33, 0.24, room, -H + 0.4, y, z + dz, 0, 0);
    }
  }
  const drum = (color, x, z) => {
    const d = new THREE.Mesh(new THREE.CylinderGeometry(0.29, 0.29, 0.88, 24), new THREE.MeshStandardMaterial({ color, roughness: 0.45, metalness: 0.4 }));
    d.position.set(x, 0.44, z);
    d.castShadow = true;
    room.add(d);
  };
  drum(0x1f5fbf, -H + 0.5, 3.2);
  drum(0xd23a32, -H + 0.5, 3.85);
  drum(0x2b2d31, -H + 1.1, 3.5);
  // stacked spare tires on the floor
  for (let i = 0; i < 4; i++) tire(0.32, 0.23, room, -H + 0.7, 0.12 + i * 0.235, 5.4, Math.PI / 2, 0);
  for (let i = 0; i < 3; i++) tire(0.34, 0.25, room, -H + 1.45, 0.13 + i * 0.255, 5.9, Math.PI / 2, 0);

  // right wall: a roll-up door with daylight round its edges
  const door = new THREE.Mesh(new THREE.PlaneGeometry(5.4, 3.7), new THREE.MeshStandardMaterial({ map: rollDoor(), roughness: 0.45, metalness: 0.6, envMapIntensity: 0.5 }));
  door.position.set(H - 0.03, 1.85, -1);
  door.rotation.y = -Math.PI / 2;
  room.add(door);
  const frame = new THREE.MeshStandardMaterial({ color: 0x2a2d31, roughness: 0.5, metalness: 0.5 });
  box(0.12, 3.8, 0.18, frame, H - 0.06, 0, -3.76, room, false);
  box(0.12, 3.8, 0.18, frame, H - 0.06, 0, 1.76, room, false);
  box(0.12, 0.3, 5.7, frame, H - 0.06, 3.7, -1, room, false);
  // an air compressor and a jack by the door
  box(0.5, 0.9, 0.5, new THREE.MeshStandardMaterial({ color: 0xe0b23a, roughness: 0.4, metalness: 0.3 }), H - 0.5, 0, 3.2, room);
  box(0.35, 0.18, 1.1, redPlain, H - 0.8, 0, 4.4, room);

  // front wall: more tool chests, in black
  toolWall(room, 0, H, Math.PI, 7, black, blackPlain, red, redPlain, steel);

  // the hexagon light grid across the ceiling, framed by a light border
  room.add(hexLights(SIZE - 2.4, SIZE - 2.4, 1.05, 0.07, HEIGHT - 0.06));

  if (quality === 'low') room.traverse((o) => { if (o.isMesh) o.castShadow = false; });
  return room;
}
