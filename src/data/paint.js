// Paint jobs: a base colour, a finish (how the paint takes the light) and an optional livery
// (stripes or a second colour) painted in a second, accent colour. Saved per garage entry as
// `paint: { color, finish, livery, accent }`; entry.color mirrors paint.color for older code.

export const PAINT_COLORS = [
  '#c0141c', '#8e0f1a', '#e2621b', '#f3c623', '#c8e02a', '#2f8f4e', '#0f4d3a', '#1fb5a8',
  '#5aa9ff', '#1f5fd1', '#2a4a8b', '#141c3a', '#6a2c91', '#d64a9b', '#f4f4f2', '#d9dde2',
  '#8a8f99', '#4a4e56', '#1c1c20', '#0a0a0b', '#8a6a3a', '#b89c6e',
];

// metal/rough/coat/coatRough feed MeshPhysicalMaterial; pearl adds a thin-film colour shift.
// 'satin' is the factory paint every car has had so far.
export const PAINT_FINISHES = [
  { id: 'satin', name: 'Factory', price: 0, metal: 0.25, rough: 0.4, coat: 0.8, coatRough: 0.1 },
  { id: 'gloss', name: 'Gloss', price: 800, metal: 0.05, rough: 0.3, coat: 1, coatRough: 0.04 },
  { id: 'metallic', name: 'Metallic', price: 1500, metal: 0.65, rough: 0.34, coat: 1, coatRough: 0.05 },
  { id: 'pearl', name: 'Pearl', price: 2500, metal: 0.35, rough: 0.32, coat: 1, coatRough: 0.05, pearl: 1 },
  { id: 'matte', name: 'Matte', price: 2000, metal: 0.05, rough: 0.78, coat: 0, coatRough: 0.5 },
  { id: 'chrome', name: 'Chrome', price: 9000, metal: 1, rough: 0.08, coat: 0.6, coatRough: 0.05 },
];

// kind is the pattern the paint shader draws (src/render/paint.js)
export const LIVERIES = [
  { id: 'none', name: 'Solid', price: 0, kind: 0 },
  { id: 'stripes', name: 'Twin stripes', price: 1200, kind: 1 },
  { id: 'center', name: 'Center stripe', price: 900, kind: 2 },
  { id: 'side', name: 'Side stripe', price: 700, kind: 3 },
  { id: 'twotone', name: 'Two-tone', price: 1500, kind: 4 },
  { id: 'roof', name: 'Contrast roof', price: 1000, kind: 5 },
  { id: 'hood', name: 'Black hood', price: 600, kind: 6 },
];

export const ACCENTS = ['#0a0a0b', '#f4f4f2', '#c0141c', '#f3c623', '#1f5fd1', '#e2621b', '#2f8f4e', '#8a8f99'];

// a fresh coat costs this on top of the finish and livery
export const REPAINT_PRICE = 400;

export const finishById = (id) => PAINT_FINISHES.find((f) => f.id === id) ?? PAINT_FINISHES[0];
export const liveryById = (id) => LIVERIES.find((l) => l.id === id) ?? LIVERIES[0];

// Accepts a paint object, a bare colour string (older saves, the dealer) or nothing.
export function normalizePaint(p, fallback = '#c22') {
  if (!p || typeof p === 'string') return { color: p || fallback, finish: 'satin', livery: 'none', accent: '#0a0a0b' };
  return { color: p.color ?? fallback, finish: finishById(p.finish).id, livery: liveryById(p.livery).id, accent: p.accent ?? '#0a0a0b' };
}

export const samePaint = (a, b) => a.color.toLowerCase() === b.color.toLowerCase() && a.finish === b.finish && a.livery === b.livery && (a.livery === 'none' || a.accent.toLowerCase() === b.accent.toLowerCase());

// What it costs to go from the current paint to a new one: nothing if it's unchanged.
export function paintCost(from, to) {
  if (samePaint(from, to)) return 0;
  return REPAINT_PRICE + finishById(to.finish).price + liveryById(to.livery).price;
}

// A rival's paint: mostly plain, some metallic or pearl, about a third with a livery.
export function randomPaint(r = Math.random) {
  const pick = (a) => a[Math.floor(r() * a.length)];
  const color = pick(PAINT_COLORS);
  const fr = r();
  const finish = fr < 0.45 ? 'satin' : fr < 0.65 ? 'metallic' : fr < 0.8 ? 'gloss' : fr < 0.9 ? 'pearl' : fr < 0.98 ? 'matte' : 'chrome';
  let livery = 'none';
  if (r() < 0.35) livery = pick(LIVERIES.slice(1)).id;
  let accent = pick(ACCENTS);
  if (accent.toLowerCase() === color.toLowerCase()) accent = color === '#0a0a0b' ? '#f4f4f2' : '#0a0a0b';
  return { color, finish, livery, accent };
}
