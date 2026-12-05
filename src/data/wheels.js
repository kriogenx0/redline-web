// Aftermarket wheels. 'stock' keeps the wheels the car's model came with; the rest replace
// them with a rim built in src/render/wheels.js, sized to the car's own tires.
//   spokes: spoke count; kind: how the face is cut (see the builder); dish: how far the face
//   sits inside the lip (deep-dish look); concave: how far the spokes sink toward the hub
//   mass: kg per wheel versus the car's stock wheel. Lighter wheels spin up and stop faster
//   (rotating inertia) and follow bumps better (unsprung mass); see src/sim/spec.js
export const WHEELS = [
  { id: 'stock', name: 'Stock', price: 0 },
  { id: 'six', name: 'Six-spoke forged', kind: 'spoke', spokes: 6, hub: 0.07, rim: 0.05, concave: 0.025, mass: -3.2, price: 2400 },
  { id: 'mesh', name: 'Cross mesh', kind: 'mesh', spokes: 10, mass: -1.0, price: 2800 },
  { id: 'five', name: 'Five-spoke', kind: 'spoke', spokes: 5, hub: 0.08, rim: 0.045, concave: 0.012, mass: -1.6, price: 1600 },
  { id: 'split', name: 'Split five-spoke', kind: 'split', spokes: 5, hub: 0.075, rim: 0.05, concave: 0.018, mass: -1.8, price: 2000 },
  { id: 'multi', name: 'Multi-spoke', kind: 'spoke', spokes: 15, hub: 0.022, rim: 0.016, concave: 0.01, mass: -2.2, price: 2200 },
  { id: 'dish', name: 'Deep dish', kind: 'spoke', spokes: 8, hub: 0.035, rim: 0.028, dish: 0.045, face: 0.8, mass: 0.8, price: 2600 },
  { id: 'fan', name: 'Turbofan', kind: 'fan', spokes: 18, mass: -1.2, price: 3000 },
  { id: 'rally', name: 'Rally', kind: 'holes', spokes: 8, mass: 0.6, price: 900 },
];

export const WHEEL_FINISHES = [
  { id: 'silver', name: 'Silver', color: '#c4c8cc', metal: 0.85, rough: 0.28 },
  { id: 'gunmetal', name: 'Gunmetal', color: '#3c4046', metal: 0.8, rough: 0.35 },
  { id: 'black', name: 'Gloss black', color: '#141518', metal: 0.4, rough: 0.2 },
  { id: 'bronze', name: 'Bronze', color: '#8a6a3a', metal: 0.85, rough: 0.32 },
  { id: 'gold', name: 'Gold', color: '#c9a548', metal: 0.9, rough: 0.25 },
  { id: 'white', name: 'White', color: '#e8e9ea', metal: 0.1, rough: 0.35 },
  { id: 'chrome', name: 'Chrome', color: '#f2f2f2', metal: 1, rough: 0.06 },
  { id: 'red', name: 'Red', color: '#a8141a', metal: 0.5, rough: 0.3 },
];

export const wheelById = (id) => WHEELS.find((w) => w.id === id) ?? WHEELS[0];
export const finishById = (id) => WHEEL_FINISHES.find((f) => f.id === id) ?? WHEEL_FINISHES[0];

// A random set for a rival: about a third keep their stock wheels.
export function randomWheels(r = Math.random) {
  if (r() < 0.35) return { style: 'stock', finish: 'silver' };
  return { style: WHEELS[1 + Math.floor(r() * (WHEELS.length - 1))].id, finish: WHEEL_FINISHES[Math.floor(r() * WHEEL_FINISHES.length)].id };
}
