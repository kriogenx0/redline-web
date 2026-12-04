// Tire marks, tire smoke and dust.
import * as THREE from 'three';

// Soft-edged strip: alpha falls off toward both sides of the mark, like rubber laid by a tire.
function edgeTexture() {
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 4;
  const g = c.getContext('2d');
  const grd = g.createLinearGradient(0, 0, 64, 0);
  grd.addColorStop(0, 'rgba(255,255,255,0)');
  grd.addColorStop(0.2, 'rgba(255,255,255,0.85)');
  grd.addColorStop(0.5, 'rgba(255,255,255,1)');
  grd.addColorStop(0.8, 'rgba(255,255,255,0.85)');
  grd.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grd;
  g.fillRect(0, 0, 64, 4);
  const t = new THREE.CanvasTexture(c);
  return t;
}

// Tire marks: a ring buffer of quads per wheel. Darker the harder the tire slides.
export class Skids {
  constructor(scene) {
    this.max = 5000;
    const geo = new THREE.BufferGeometry();
    this.pos = new Float32Array(this.max * 6 * 3);
    this.col = new Float32Array(this.max * 6 * 4);
    const uv = new Float32Array(this.max * 6 * 2);
    const side = [0, 1, 0, 1, 1, 0];
    for (let i = 0; i < this.max * 6; i++) uv[i * 2] = side[i % 6];
    geo.setAttribute('position', new THREE.BufferAttribute(this.pos, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(this.col, 4));
    geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    const map = edgeTexture();
    // both sides: the winding flips with the direction the car slides
    const mat = new THREE.MeshBasicMaterial({ vertexColors: true, map, transparent: true, depthWrite: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -4 });
    this.mesh = new THREE.Mesh(geo, mat);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 2;
    scene.add(this.mesh);
    this.head = 0;
    this.last = new Map();
  }

  clear() {
    this.pos.fill(0);
    this.col.fill(0);
    this.head = 0;
    this.last.clear();
    this.mesh.geometry.attributes.position.needsUpdate = true;
    this.mesh.geometry.attributes.color.needsUpdate = true;
  }

  // strength 0..1: how hard the tire is sliding
  add(car, wheel, x, y, z, on, loose, strength = 1, width = 0.24) {
    const key = car.group.id * 4 + wheel;
    const prev = this.last.get(key);
    if (!on) {
      this.last.delete(key);
      return;
    }
    if (!prev) {
      this.last.set(key, [x, y, z, 0, 0]);
      return;
    }
    const dx = x - prev[0];
    const dz = z - prev[2];
    const d = Math.hypot(dx, dz);
    if (d < 0.3) return;
    const w = width / 2;
    const nx = (-dz / d) * w;
    const nz = (dx / d) * w;
    const i = this.head;
    this.head = (this.head + 1) % this.max;
    const o = i * 18;
    const quad = [
      prev[0] + nx, prev[1], prev[2] + nz,
      prev[0] - nx, prev[1], prev[2] - nz,
      x + nx, y, z + nz,
      prev[0] - nx, prev[1], prev[2] - nz,
      x - nx, y, z - nz,
      x + nx, y, z + nz,
    ];
    this.pos.set(quad, o);
    // fade in at the start of a slide so marks don't begin with a hard edge
    const ramp = Math.min(1, prev[3] + 0.25);
    const a0 = prev[4];
    const a1 = ramp * (0.25 + 0.75 * strength);
    const base = loose ? [0.22, 0.16, 0.1] : [0.025, 0.025, 0.028];
    const maxA = loose ? 0.45 : 0.62;
    const alpha = [a0, a0, a1, a0, a1, a1];
    for (let k = 0; k < 6; k++) this.col.set([...base, alpha[k] * maxA], i * 24 + k * 4);
    const g = this.mesh.geometry;
    g.attributes.position.needsUpdate = true;
    g.attributes.color.needsUpdate = true;
    this.last.set(key, [x, y, z, ramp, a1]);
  }
}

// A puffy smoke sprite: several overlapping soft blobs instead of one round dot.
function puffTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d');
  let seed = 7;
  const r = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  for (let k = 0; k < 14; k++) {
    const a = r() * Math.PI * 2;
    const d = r() * 26;
    const x = 64 + Math.cos(a) * d;
    const y = 64 + Math.sin(a) * d;
    const rad = 22 + r() * 24;
    const grd = g.createRadialGradient(x, y, 0, x, y, rad);
    grd.addColorStop(0, 'rgba(255,255,255,0.32)');
    grd.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = grd;
    g.fillRect(0, 0, 128, 128);
  }
  // fade the square's edges to nothing
  g.globalCompositeOperation = 'destination-in';
  const m = g.createRadialGradient(64, 64, 20, 64, 64, 64);
  m.addColorStop(0, 'rgba(0,0,0,1)');
  m.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = m;
  g.fillRect(0, 0, 128, 128);
  return new THREE.CanvasTexture(c);
}

const KIND = {
  smoke: { col: [0.86, 0.86, 0.87], a: 0.2, size: 0.9, grow: 3.0, life: 2.2, rise: 0.6 },
  snow: { col: [0.95, 0.97, 1], a: 0.25, size: 0.9, grow: 1.6, life: 1.2, rise: 0.5 },
  sand: { col: [0.78, 0.66, 0.46], a: 0.22, size: 1.0, grow: 2.8, life: 2.2, rise: 0.5 },
  dirt: { col: [0.55, 0.43, 0.3], a: 0.22, size: 1.0, grow: 2.6, life: 2.0, rise: 0.5 },
  gravel: { col: [0.62, 0.56, 0.48], a: 0.2, size: 0.9, grow: 2.4, life: 1.8, rise: 0.5 },
  mud: { col: [0.35, 0.27, 0.18], a: 0.2, size: 0.7, grow: 1.2, life: 1.0, rise: 0.3 },
  grass: { col: [0.42, 0.4, 0.27], a: 0.14, size: 0.7, grow: 1.4, life: 1.0, rise: 0.3 },
  wreck: { col: [0.12, 0.12, 0.12], a: 0.35, size: 1.2, grow: 3.5, life: 3.0, rise: 1.6 },
};

// Tire smoke and dust: camera-facing sprites lit by the same sun and sky as the scene, so the
// smoke is bright in sunshine and greyer in shade instead of a flat painted-on color.
export class Smoke {
  constructor(scene) {
    this.max = 900;
    const base = new THREE.PlaneGeometry(1, 1);
    const geo = new THREE.InstancedBufferGeometry();
    geo.index = base.index;
    geo.setAttribute('position', base.attributes.position);
    geo.setAttribute('uv', base.attributes.uv);
    this.center = new Float32Array(this.max * 3);
    this.colors = new Float32Array(this.max * 4);
    this.sizes = new Float32Array(this.max * 2); // size, rotation
    this.aCenter = new THREE.InstancedBufferAttribute(this.center, 3).setUsage(THREE.DynamicDrawUsage);
    this.aColor = new THREE.InstancedBufferAttribute(this.colors, 4).setUsage(THREE.DynamicDrawUsage);
    this.aSize = new THREE.InstancedBufferAttribute(this.sizes, 2).setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute('aCenter', this.aCenter);
    geo.setAttribute('aColor', this.aColor);
    geo.setAttribute('aSize', this.aSize);
    geo.instanceCount = 0;
    this.light = new THREE.Color(1, 1, 1);
    const mat = new THREE.ShaderMaterial({
      uniforms: { map: { value: puffTexture() }, light: { value: this.light } },
      vertexShader: `attribute vec3 aCenter; attribute vec4 aColor; attribute vec2 aSize;
        varying vec4 vColor; varying vec2 vUv; varying float vFade;
        void main(){
          vColor = aColor; vUv = uv;
          vec4 mv = viewMatrix * vec4(aCenter, 1.0);
          float c = cos(aSize.y), s = sin(aSize.y);
          mv.xy += mat2(c, s, -s, c) * position.xy * aSize.x;
          // thin out puffs right in front of the lens instead of filling the screen with grey
          vFade = smoothstep(0.8, 4.0, -mv.z);
          gl_Position = projectionMatrix * mv;
        }`,
      fragmentShader: `uniform sampler2D map; uniform vec3 light;
        varying vec4 vColor; varying vec2 vUv; varying float vFade;
        void main(){
          float a = texture2D(map, vUv).a * vColor.a * vFade;
          if (a < 0.003) discard;
          gl_FragColor = vec4(vColor.rgb * light, a);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
      transparent: true,
      depthWrite: false,
    });
    this.mesh = new THREE.Mesh(geo, mat);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 3;
    scene.add(this.mesh);
    this.parts = [];
  }

  // Light reaching the smoke: some direct sun (smoke scatters it all around) plus sky light.
  setLight(sunColor, sunIntensity, sunElev, skyColor, skyIntensity) {
    const s = Math.max(0.35, Math.sin(sunElev));
    this.light.copy(sunColor).multiplyScalar((sunIntensity * s * 0.75) / Math.PI);
    this.light.add(skyColor.clone().multiplyScalar(skyIntensity));
  }

  clear() {
    this.parts = [];
    this.mesh.geometry.instanceCount = 0;
  }

  // vx, vz: velocity the puff starts with (a share of the car's)
  emit(x, y, z, kind, strength, vx = 0, vz = 0) {
    if (this.parts.length >= this.max) this.parts.shift();
    const k = KIND[kind] ?? KIND.dirt;
    const j = () => Math.random() - 0.5;
    this.parts.push({
      x, y, z, gy: y - 0.35,
      vx: vx + j() * 1.6, vy: k.rise * (0.6 + Math.random() * 0.8), vz: vz + j() * 1.6,
      life: 0, max: k.life * (0.7 + Math.random() * 0.6),
      size: k.size * (0.7 + 0.5 * strength), grow: k.grow, rot: Math.random() * 6.28, spin: j() * 0.8,
      col: k.col, a: k.a * (0.35 + 0.65 * strength),
    });
  }

  update(dt) {
    const ps = this.parts;
    let n = 0;
    for (const p of ps) {
      p.life += dt;
      if (p.life >= p.max) continue;
      const drag = Math.exp(-dt * 2.2);
      p.vx *= drag;
      p.vz *= drag;
      p.vy *= Math.exp(-dt * 0.5);
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.z += p.vz * dt;
      p.rot += p.spin * dt;
      const t = p.life / p.max;
      // quick fade in, long fade out, and puffs spread as they age
      const a = p.a * Math.min(1, p.life / 0.12) * (1 - t) * (1 - t);
      const size = p.size * (1 + p.grow * Math.sqrt(t));
      // keep growing puffs from sinking into the road, where their flat bottoms show as hard lines
      this.center.set([p.x, Math.max(p.y, p.gy + size * 0.42), p.z], n * 3);
      this.colors.set([p.col[0], p.col[1], p.col[2], a], n * 4);
      this.sizes[n * 2] = size;
      this.sizes[n * 2 + 1] = p.rot;
      ps[n++] = p;
    }
    ps.length = n;
    this.mesh.geometry.instanceCount = n;
    this.aCenter.needsUpdate = true;
    this.aColor.needsUpdate = true;
    this.aSize.needsUpdate = true;
  }
}

// Ground shadows of trees beyond the reach of the shadow map, which only covers the ~180 m
// around the car. Each is a soft ellipse cast away from the sun; close to the car they fade out
// so the real shadows take over without doubling up.
export class FarShadows {
  constructor(spots, sunDir, inner, outer) {
    const elev = Math.max(0.15, Math.asin(Math.min(1, sunDir.y)));
    const hx = -sunDir.x;
    const hz = -sunDir.z;
    const hl = Math.hypot(hx, hz) || 1;
    const dx = hx / hl;
    const dz = hz / hl;
    const n = spots.length;
    const data = new Float32Array(n * 4); // x, z, y, radius
    for (let i = 0; i < n; i++) {
      const [x, y, z, cy, cr] = spots[i];
      const off = cy / Math.tan(elev);
      data.set([x + dx * off, z + dz * off, y + 0.06, cr], i * 4);
    }
    const base = new THREE.PlaneGeometry(1, 1);
    base.rotateX(-Math.PI / 2);
    const geo = new THREE.InstancedBufferGeometry();
    geo.index = base.index;
    geo.setAttribute('position', base.attributes.position);
    geo.setAttribute('uv', base.attributes.uv);
    geo.setAttribute('aSpot', new THREE.InstancedBufferAttribute(data, 4));
    geo.instanceCount = n;
    this.center = new THREE.Vector3();
    const mat = new THREE.ShaderMaterial({
      uniforms: {
        center: { value: this.center },
        dir: { value: new THREE.Vector2(dx, dz) },
        stretch: { value: 1 / Math.sin(elev) },
        fade: { value: new THREE.Vector2(inner, outer) },
        strength: { value: 0.42 },
      },
      vertexShader: `attribute vec4 aSpot; uniform vec2 dir; uniform float stretch;
        varying vec2 vUv; varying vec3 vWorld;
        void main(){
          vUv = uv;
          // long axis along the shadow direction
          vec2 along = dir * position.z * aSpot.w * 2.0 * stretch;
          vec2 across = vec2(-dir.y, dir.x) * position.x * aSpot.w * 2.0;
          vec3 p = vec3(aSpot.x + along.x + across.x, aSpot.z, aSpot.y + along.y + across.y);
          vWorld = p;
          gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
        }`,
      fragmentShader: `uniform vec3 center; uniform vec2 fade; uniform float strength;
        varying vec2 vUv; varying vec3 vWorld;
        void main(){
          float r = length(vUv - 0.5) * 2.0;
          float a = (1.0 - smoothstep(0.15, 1.0, r)) * strength;
          a *= smoothstep(fade.x, fade.y, distance(vWorld.xz, center.xz));
          if (a < 0.004) discard;
          gl_FragColor = vec4(0.0, 0.0, 0.0, a);
        }`,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      polygonOffset: true,
      polygonOffsetFactor: -3,
    });
    this.mesh = new THREE.Mesh(geo, mat);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 1;
  }

  // the point the shadow map is centered on
  update(center) {
    this.center.copy(center);
  }

  dispose() {
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
  }
}
