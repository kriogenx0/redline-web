// Trackside detail on paved circuits: tire walls and catch fencing on the outside of corners,
// braking boards before them, and marshal posts. Ovals get a catch fence the whole way round
// the outside wall. Everything is instanced or merged into a few meshes.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

// Stretches of track that turn hard enough to need run-off protection.
export function cornerZones(track, min = 0.008) {
  const n = track.n;
  const zones = [];
  let start = -1;
  for (let k = 0; k <= n; k++) {
    const on = k < n && Math.abs(track.curv[k]) > min;
    if (on && start < 0) start = k;
    if (!on && start >= 0) {
      if (k - start >= 3) {
        let sum = 0;
        for (let j = start; j < k; j++) sum += track.curv[j];
        const prev = zones[zones.length - 1];
        // join bends of the same direction that are only a few meters apart
        if (prev && start - prev.to < 6 && Math.sign(sum) === prev.dir) prev.to = k;
        else zones.push({ from: start, to: k, dir: Math.sign(sum) });
      }
      start = -1;
    }
  }
  if (!track.closed) return zones;
  // a corner running across the start line is one corner
  const a = zones[0];
  const b = zones[zones.length - 1];
  if (zones.length > 1 && a.from === 0 && b.to === n && a.dir === b.dir) {
    b.to = n + a.to;
    zones.shift();
  }
  return zones;
}

function chainLinkTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d');
  g.strokeStyle = 'rgba(205,210,214,1)';
  g.lineWidth = 3;
  g.beginPath();
  for (let k = -64; k <= 128; k += 16) {
    g.moveTo(k, 0);
    g.lineTo(k + 64, 64);
    g.moveTo(k, 64);
    g.lineTo(k + 64, 0);
  }
  g.stroke();
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

function boardTexture(text) {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 96;
  const g = c.getContext('2d');
  g.fillStyle = '#f4f4f2';
  g.fillRect(0, 0, 128, 96);
  g.strokeStyle = '#1a1a1a';
  g.lineWidth = 6;
  g.strokeRect(5, 5, 118, 86);
  g.fillStyle = '#1a1a1a';
  g.font = 'bold 72px sans-serif';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText(text, 64, 52);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export function buildTrackside(root, track, quality, heightAtLat, wallH) {
  if (track.walls === false || track.kind === 'stage' || track.kind === 'drag') return;
  if (track.surfaceName !== 'asphalt' && track.surfaceName !== 'concrete') return;
  const n = track.n;
  const at = (k) => track.idx(((k % n) + n) % n);
  const oval = !!track.def.apron;
  const zones = cornerZones(track);

  // fence runs: [from, to, side] in track points; side is the lateral sign (left +)
  const fences = [];
  if (oval) {
    let sum = 0;
    for (let i = 0; i < n; i++) sum += track.curv[i];
    fences.push([0, n, -Math.sign(sum || 1)]);
  } else {
    for (const z of zones) fences.push([z.from - 8, z.to + 12, -z.dir]);
    // the main straight has fences on both sides, for the grandstands and pit wall
    if (track.closed) for (const side of [1, -1]) fences.push([-40, 30, side]);
  }

  // catch fence: a chain-link panel on top of the wall with posts every 4 m
  const fenceH = oval ? 4.5 : 3;
  const linkMat = new THREE.MeshStandardMaterial({ map: chainLinkTexture(), alphaTest: 0.45, alphaToCoverage: true, side: THREE.DoubleSide, roughness: 0.5, metalness: 0.6 });
  const postGeos = [];
  const fenceGeos = [];
  const post = new THREE.CylinderGeometry(0.05, 0.05, fenceH, 6);
  for (const [from, to, side] of fences) {
    const pos = [];
    const uv = [];
    const idx = [];
    let row = 0;
    let u = 0;
    let px = null;
    let pz = null;
    for (let k = from; k <= to; k++) {
      if (!track.closed && (k < 0 || k >= n)) continue;
      const i = at(k);
      const w = side * (track.wallAt(i) + 0.3);
      const x = track.x[i] + track.tz[i] * w;
      const z = track.z[i] - track.tx[i] * w;
      const y = heightAtLat(track, i, w) + wallH;
      if (px !== null) u += Math.hypot(x - px, z - pz);
      px = x;
      pz = z;
      pos.push(x, y, z, x, y + fenceH, z);
      uv.push(u / 0.9, 0, u / 0.9, fenceH / 0.9);
      if (row > 0) {
        const p = (row - 1) * 2;
        idx.push(p, p + 2, p + 1, p + 1, p + 2, p + 3);
      }
      row++;
      const pg = post.clone();
      pg.translate(x, y + fenceH / 2, z);
      postGeos.push(pg);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    geo.setIndex(idx);
    geo.computeVertexNormals();
    fenceGeos.push(geo);
  }
  if (fenceGeos.length) {
    root.add(new THREE.Mesh(mergeGeometries(fenceGeos), linkMat));
    const posts = new THREE.Mesh(mergeGeometries(postGeos), new THREE.MeshStandardMaterial({ color: 0x8c9196, roughness: 0.45, metalness: 0.7 }));
    posts.castShadow = quality !== 'low';
    root.add(posts);
  }
  if (oval) return;

  // tire walls: stacks of three old tires against the barrier where cars go off
  if (quality !== 'low') {
    const spots = [];
    for (const z of zones) {
      for (let k = z.from - 4; k <= z.to + 8; k++) {
        if (!track.closed && (k < 0 || k >= n - 1)) continue;
        const i = at(k);
        const j = at(k + 1);
        const side = -z.dir;
        for (let f = 0; f < 1; f += 0.165) {
          // between points i and j, a stack every ~0.66 m
          const w = side * (track.wallAt(i) - 0.35);
          const x = track.x[i] + (track.x[j] - track.x[i]) * f + track.tz[i] * w;
          const zz = track.z[i] + (track.z[j] - track.z[i]) * f - track.tx[i] * w;
          spots.push([x, heightAtLat(track, i, w), zz]);
        }
      }
    }
    const tire = new THREE.CylinderGeometry(0.33, 0.33, 0.25, 12, 1, false);
    const tires = new THREE.InstancedMesh(tire, new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.9 }), spots.length * 3);
    const m = new THREE.Matrix4();
    const col = new THREE.Color();
    let c = 0;
    spots.forEach(([x, y, z], s) => {
      for (let h = 0; h < 3; h++) {
        m.makeTranslation(x, y + 0.125 + h * 0.25, z);
        tires.setMatrixAt(c, m);
        // painted bands: every few stacks the top tire is white so the wall reads at speed
        const white = h === 2 && Math.floor(s / 4) % 2 === 0;
        tires.setColorAt(c, white ? col.setHex(0xd8d8d4) : col.setHex(0x1b1b1c));
        c++;
      }
    });
    tires.castShadow = true;
    tires.receiveShadow = true;
    root.add(tires);
  }

  // braking boards 150, 100 and 50 m before corners that follow a straight
  const boardMats = ['3', '2', '1'].map((t) => new THREE.MeshStandardMaterial({ map: boardTexture(t), roughness: 0.7 }));
  const boardGeo = new THREE.PlaneGeometry(1.1, 0.82);
  const legGeo = new THREE.CylinderGeometry(0.04, 0.04, 1.2, 6);
  const legMat = new THREE.MeshStandardMaterial({ color: 0x555a60, roughness: 0.5, metalness: 0.6 });
  zones.forEach((z, zi) => {
    const prev = zones[(zi - 1 + zones.length) % zones.length];
    const straight = zi === 0 && track.closed ? z.from + n - prev.to : z.from - (prev?.to ?? -1e9);
    if (zones.length > 1 && straight < 45) return;
    const s0 = track.s[at(z.from)];
    const side = -z.dir;
    [150, 100, 50].forEach((d, b) => {
      const p = track.poseAt(s0 - d, side * (track.halfW[at(z.from)] + 3));
      const g = new THREE.Group();
      g.position.set(p.x, heightAtLat(track, p.i, side * (track.halfW[p.i] + 3)), p.z);
      g.rotation.y = p.yaw + Math.PI;
      const board = new THREE.Mesh(boardGeo, boardMats[b]);
      board.position.y = 1.4;
      const back = new THREE.Mesh(boardGeo, legMat);
      back.position.set(0, 1.4, -0.01);
      back.rotation.y = Math.PI;
      const leg = new THREE.Mesh(legGeo, legMat);
      leg.position.y = 0.6;
      g.add(board, back, leg);
      g.traverse((o) => { if (o.isMesh) o.castShadow = true; });
      root.add(g);
    });
  });

  // marshal posts behind the barrier every 350 m or so
  const hutMat = new THREE.MeshStandardMaterial({ color: 0xe8792a, roughness: 0.7 });
  const roofMat = new THREE.MeshStandardMaterial({ color: 0xe9e9e6, roughness: 0.6 });
  for (let s = 175; s < track.length - 100; s += 350) {
    const pi = track.poseAt(s).i;
    const side = track.curv[pi] > 0 ? -1 : 1;
    const lat = side * (track.wallAt(pi) + 3);
    const p = track.poseAt(s, lat);
    const g = new THREE.Group();
    g.position.set(p.x, heightAtLat(track, p.i, lat), p.z);
    g.rotation.y = p.yaw;
    const box = new THREE.Mesh(new THREE.BoxGeometry(2.2, 2.3, 2.2), hutMat);
    box.position.y = 1.15;
    const roof = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.15, 2.6), roofMat);
    roof.position.y = 2.38;
    g.add(box, roof);
    g.traverse((o) => {
      if (o.isMesh) o.castShadow = o.receiveShadow = true;
    });
    root.add(g);
  }
}
