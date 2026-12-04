// Procedural ground textures: a color map, a normal map for the small bumps (stones in the
// asphalt, grass blades, pebbles) and a roughness map, all tileable. Built once per surface
// on a canvas, no image downloads.
import * as THREE from 'three';
import { rng } from '../sim/math.js';

// Tileable value noise: a random lattice of period p cells over the texture, smoothly blended.
function lattice(r, p) {
  const g = new Float32Array(p * p);
  for (let i = 0; i < g.length; i++) g[i] = r();
  return (u, v) => {
    // u, v in [0, 1)
    const x = u * p;
    const y = v * p;
    const xi = Math.floor(x);
    const yi = Math.floor(y);
    const fx = x - xi;
    const fy = y - yi;
    const sx = fx * fx * (3 - 2 * fx);
    const sy = fy * fy * (3 - 2 * fy);
    const x0 = ((xi % p) + p) % p;
    const y0 = ((yi % p) + p) % p;
    const x1 = (x0 + 1) % p;
    const y1 = (y0 + 1) % p;
    const a = g[y0 * p + x0];
    const b = g[y0 * p + x1];
    const c = g[y1 * p + x0];
    const d = g[y1 * p + x1];
    return a + (b - a) * sx + (c - a) * sy + (a - b - c + d) * sx * sy;
  };
}

// Fractal noise in [0, 1]: octaves from period p0 up, each twice as fine and half as strong.
function fbm(r, p0, octaves) {
  const ls = [];
  for (let o = 0; o < octaves; o++) ls.push(lattice(r, p0 << o));
  return (u, v) => {
    let s = 0;
    let w = 0.5;
    let t = 0;
    for (const l of ls) {
      s += l(u, v) * w;
      t += w;
      w *= 0.5;
    }
    return s / t;
  };
}

const clamp01 = (x) => (x < 0 ? 0 : x > 1 ? 1 : x);

// A canvas surface the recipes paint into: color (0-255), height (0-1), roughness (0-1).
class Surface {
  constructor(size, seed) {
    this.size = size;
    this.r = rng(seed);
    this.col = new Float32Array(size * size * 3);
    this.h = new Float32Array(size * size);
    this.rough = new Float32Array(size * size);
  }

  each(fn) {
    const n = this.size;
    for (let y = 0; y < n; y++) {
      for (let x = 0; x < n; x++) fn(x, y, (y * n + x), x / n, y / n);
    }
  }

  // a soft round bump (stone, pebble, clump) that wraps around the edges
  blob(cx, cy, rad, height, color, rough, mix = 1) {
    const n = this.size;
    const R = Math.ceil(rad);
    for (let dy = -R; dy <= R; dy++) {
      for (let dx = -R; dx <= R; dx++) {
        const d = Math.hypot(dx, dy) / rad;
        if (d >= 1) continue;
        const k = Math.sqrt(1 - d * d);
        const x = (((Math.round(cx) + dx) % n) + n) % n;
        const y = (((Math.round(cy) + dy) % n) + n) % n;
        const i = y * n + x;
        if (height >= 0) this.h[i] = Math.max(this.h[i], height * k);
        else this.h[i] = Math.min(this.h[i], 1 + height * k);
        const m = mix * Math.min(1, k * 2.5);
        for (let c = 0; c < 3; c++) this.col[i * 3 + c] += (color[c] - this.col[i * 3 + c]) * m;
        if (rough != null) this.rough[i] += (rough - this.rough[i]) * m;
      }
    }
  }

  // a thin stroke (grass blade) from (x, y) along angle a
  stroke(x, y, a, len, height, color, mix) {
    const n = this.size;
    const steps = Math.ceil(len);
    for (let s = 0; s <= steps; s++) {
      const t = s / steps;
      const px = (((Math.round(x + Math.cos(a) * len * t) % n) + n) % n);
      const py = (((Math.round(y + Math.sin(a) * len * t) % n) + n) % n);
      const i = py * n + px;
      const hh = height * (1 - t * 0.6);
      this.h[i] = Math.max(this.h[i], hh);
      const m = mix * (1 - t * 0.4);
      for (let c = 0; c < 3; c++) this.col[i * 3 + c] += (color[c] - this.col[i * 3 + c]) * m;
    }
  }

  textures(normalStrength) {
    const n = this.size;
    const mk = (fill) => {
      const c = document.createElement('canvas');
      c.width = c.height = n;
      const g = c.getContext('2d');
      const img = g.createImageData(n, n);
      fill(img.data);
      g.putImageData(img, 0, 0);
      const t = new THREE.CanvasTexture(c);
      t.wrapS = t.wrapT = THREE.RepeatWrapping;
      t.anisotropy = 16;
      return t;
    };
    const map = mk((d) => {
      for (let i = 0; i < n * n; i++) {
        d[i * 4] = this.col[i * 3];
        d[i * 4 + 1] = this.col[i * 3 + 1];
        d[i * 4 + 2] = this.col[i * 3 + 2];
        d[i * 4 + 3] = 255;
      }
    });
    map.colorSpace = THREE.SRGBColorSpace;
    const H = (x, y) => this.h[(((y % n) + n) % n) * n + (((x % n) + n) % n)];
    const normalMap = mk((d) => {
      for (let y = 0; y < n; y++) {
        for (let x = 0; x < n; x++) {
          const dx = (H(x + 1, y) - H(x - 1, y)) * normalStrength;
          const dy = (H(x, y + 1) - H(x, y - 1)) * normalStrength;
          const l = Math.hypot(dx, dy, 1);
          const i = (y * n + x) * 4;
          // canvas rows run down, texture v runs up: flip the y slope
          d[i] = (-dx / l * 0.5 + 0.5) * 255;
          d[i + 1] = (dy / l * 0.5 + 0.5) * 255;
          d[i + 2] = (1 / l * 0.5 + 0.5) * 255;
          d[i + 3] = 255;
        }
      }
    });
    const roughnessMap = mk((d) => {
      for (let i = 0; i < n * n; i++) {
        const v = clamp01(this.rough[i]) * 255;
        d[i * 4] = d[i * 4 + 1] = d[i * 4 + 2] = v;
        d[i * 4 + 3] = 255;
      }
    });
    return { map, normalMap, roughnessMap };
  }
}

const hex = (h) => [(h >> 16) & 255, (h >> 8) & 255, h & 255];
const shade = (c, k) => c.map((v) => Math.max(0, Math.min(255, v * k)));

// base: surface color; patches: low-frequency tone variation; grain: per-pixel noise
function fillBase(S, base, { patches = 0.12, grain = 0.05, p0 = 4, warm = null } = {}) {
  const low = fbm(S.r, p0, 5);
  const tint = warm ? fbm(S.r, p0 * 2, 3) : null;
  S.each((x, y, i, u, v) => {
    const k = 1 + (low(u, v) - 0.5) * 2 * patches + (S.r() - 0.5) * 2 * grain;
    let c = shade(base, k);
    if (tint) {
      const t = clamp01((tint(u, v) - 0.45) * 3);
      c = c.map((ch, j) => ch + (warm[j] - ch) * t * 0.18);
    }
    S.col.set(c, i * 3);
    S.h[i] = low(u, v) * 0.15;
  });
}

const RECIPES = {
  asphalt(S) {
    const base = hex(0x3a3c40);
    fillBase(S, base, { patches: 0.1, grain: 0.06, p0: 4 });
    const rough = fbm(S.r, 8, 3);
    S.each((x, y, i, u, v) => (S.rough[i] = 0.78 + rough(u, v) * 0.16));
    const n = S.size;
    // aggregate: light and dark stones bound in the tar
    for (let k = 0; k < n * n * 0.03; k++) {
      const g = 62 + S.r() * 34;
      S.blob(S.r() * n, S.r() * n, 0.6 + S.r() * 0.9, 0.4 + S.r() * 0.4, [g, g, g * 0.98], 0.66, 0.3 + S.r() * 0.35);
    }
    for (let k = 0; k < n * n * 0.004; k++) S.blob(S.r() * n, S.r() * n, 0.5 + S.r() * 0.6, -0.25, shade(base, 0.8), 0.95, 0.4);
    return S.textures(2.5);
  },
  prepped(S) {
    const base = hex(0x2a2a2c);
    fillBase(S, base, { patches: 0.06, grain: 0.03 });
    S.each((x, y, i) => (S.rough[i] = 0.55 + S.r() * 0.1));
    return S.textures(1.5);
  },
  concrete(S) {
    const base = hex(0x9a9993);
    fillBase(S, base, { patches: 0.1, grain: 0.04, p0: 3 });
    S.each((x, y, i) => (S.rough[i] = 0.82 + S.r() * 0.1));
    const n = S.size;
    for (let k = 0; k < n * n * 0.01; k++) S.blob(S.r() * n, S.r() * n, 0.6 + S.r(), -0.3, shade(base, 0.7), 0.9, 0.5);
    for (let k = 0; k < 18; k++) S.blob(S.r() * n, S.r() * n, 10 + S.r() * 30, 0.05, shade(base, 0.82), 0.9, 0.18);
    return S.textures(2);
  },
  grass(S) {
    const base = hex(0x4c7a33);
    fillBase(S, base, { patches: 0.07, grain: 0.04, p0: 4, warm: hex(0x8a8a3c) });
    S.each((x, y, i) => (S.rough[i] = 0.92));
    const n = S.size;
    // blades seen from above: short strokes, lighter tips and darker gaps
    for (let k = 0; k < n * n * 0.12; k++) {
      const x = S.r() * n;
      const y = S.r() * n;
      const i = (Math.floor(y) * n + Math.floor(x)) * 3;
      const own = [S.col[i], S.col[i + 1], S.col[i + 2]];
      const light = S.r() < 0.55;
      S.stroke(x, y, S.r() * Math.PI * 2, 2 + S.r() * 4, 0.4 + S.r() * 0.6, shade(own, light ? 1.25 + S.r() * 0.2 : 0.7), 0.6);
    }
    return S.textures(3);
  },
  dirt(S) {
    const base = hex(0x7a5a3c);
    fillBase(S, base, { patches: 0.18, grain: 0.05, p0: 3 });
    S.each((x, y, i) => (S.rough[i] = 0.93));
    const n = S.size;
    for (let k = 0; k < n * n * 0.006; k++) {
      const g = 0.8 + S.r() * 0.6;
      S.blob(S.r() * n, S.r() * n, 1 + S.r() * 2.5, 0.6, shade(base, g), 0.85, 0.8);
    }
    return S.textures(3);
  },
  gravel(S) {
    const base = hex(0x8a8172);
    fillBase(S, base, { patches: 0.08, grain: 0.05, p0: 4 });
    S.each((x, y, i) => (S.rough[i] = 0.9));
    const n = S.size;
    for (let k = 0; k < n * n * 0.03; k++) {
      const g = 0.7 + S.r() * 0.6;
      const c = shade(base, g).map((v, j) => v * (j === 2 ? 0.95 : 1));
      S.blob(S.r() * n, S.r() * n, 1.5 + S.r() * 3, 0.5 + S.r() * 0.5, c, 0.75, 1);
    }
    return S.textures(4);
  },
  sand(S) {
    const base = hex(0xc9ad7a);
    const ripple = fbm(S.r, 6, 2);
    fillBase(S, base, { patches: 0.1, grain: 0.05, p0: 3 });
    S.each((x, y, i, u, v) => {
      const w = Math.sin((v * 12 + ripple(u, v) * 3) * Math.PI * 2);
      S.h[i] += w * 0.15;
      S.rough[i] = 0.95;
    });
    return S.textures(2);
  },
  snow(S) {
    const base = hex(0xe9eef3);
    fillBase(S, base, { patches: 0.05, grain: 0.02, p0: 3 });
    S.each((x, y, i) => (S.rough[i] = 0.55 + S.r() * 0.2));
    const n = S.size;
    for (let k = 0; k < n * n * 0.004; k++) S.blob(S.r() * n, S.r() * n, 2 + S.r() * 4, 0.4, shade(base, 0.97), 0.6, 0.6);
    return S.textures(1.5);
  },
  mud(S) {
    const base = hex(0x4f3b28);
    const wet = fbm(S.r, 3, 4);
    fillBase(S, base, { patches: 0.15, grain: 0.04, p0: 3 });
    S.each((x, y, i, u, v) => {
      const w = clamp01((wet(u, v) - 0.5) * 4);
      // puddles: darker and much smoother
      S.rough[i] = 0.9 - w * 0.6;
      S.col.set(shade([S.col[i * 3], S.col[i * 3 + 1], S.col[i * 3 + 2]], 1 - w * 0.3), i * 3);
      S.h[i] = S.h[i] * (1 - w);
    });
    return S.textures(3);
  },
};

const cache = new Map();
// { map, normalMap, roughnessMap } for a surface kind. Low quality gets smaller textures.
export function groundTextures(kind, quality = 'high') {
  const k = RECIPES[kind] ? kind : 'asphalt';
  const size = quality === 'low' ? 256 : 512;
  const key = `${k}:${size}`;
  if (!cache.has(key)) cache.set(key, RECIPES[k](new Surface(size, 9157 + k.length * 131 + k.charCodeAt(0))));
  return cache.get(key);
}

// Concrete barrier: panels with a joint every few meters, grime toward the bottom.
export function wallTextures(color = 0xb9bcc0) {
  const key = 'wall:' + color;
  if (cache.has(key)) return cache.get(key);
  const S = new Surface(256, 77 + color);
  const base = hex(color);
  fillBase(S, base, { patches: 0.08, grain: 0.04, p0: 2 });
  S.each((x, y, i, u, v) => {
    // v = 0 at the top of the canvas = top of the wall
    const grime = clamp01((v - 0.55) / 0.45);
    S.col.set(shade([S.col[i * 3], S.col[i * 3 + 1], S.col[i * 3 + 2]], 1 - grime * 0.35), i * 3);
    S.rough[i] = 0.85;
    if (x < 3 || x > 252) {
      S.h[i] = 0;
      S.col.set(shade(base, 0.55), i * 3);
    } else S.h[i] += 0.5;
    if (v < 0.04) S.h[i] = 0.3;
  });
  const t = S.textures(3);
  cache.set(key, t);
  return t;
}

// Red and white kerb blocks with grooves across them; worn and rubber-marked.
export function kerbTextures() {
  if (cache.has('kerb')) return cache.get('kerb');
  const S = new Surface(256, 4242);
  const red = hex(0xc22a24);
  const white = hex(0xe8e6e0);
  const wear = fbm(S.r, 4, 4);
  S.each((x, y, i, u, v) => {
    const c = v < 0.5 ? red : white;
    const k = 0.92 + wear(u, v) * 0.12 + (S.r() - 0.5) * 0.04;
    // rubber laid down on the edge cars run over
    const rub = clamp01((wear(u * 2, v) - 0.55) * 3) * 0.45;
    S.col.set(shade(c, k * (1 - rub)), i * 3);
    S.rough[i] = 0.6 + rub * 0.2;
    S.h[i] = 0.5 + 0.5 * Math.sin(v * Math.PI * 2 * 8);
  });
  const t = S.textures(2);
  cache.set('kerb', t);
  return t;
}
