// Upgrade parts. Each category has levels; level 0 is stock.
export const PARTS = {
  engine: {
    label: 'Engine', levels: [
      { name: 'Stock', price: 0 },
      { name: 'Street tune', price: 1500, power: 1.08 },
      { name: 'Sport build', price: 4500, power: 1.16, rev: 300 },
      { name: 'Race build', price: 12000, power: 1.3, rev: 700, inertia: 0.8 },
    ],
  },
  exhaust: {
    label: 'Intake & exhaust', levels: [
      { name: 'Stock', price: 0 },
      { name: 'Sport exhaust', price: 800, power: 1.04, loud: 1 },
      { name: 'Race intake & exhaust', price: 2200, power: 1.08, loud: 2 },
    ],
  },
  turbo: {
    label: 'Turbo', levels: [
      { name: 'Stock', price: 0 },
      { name: 'Stage 1 turbo', price: 3500, boost: 0.35, lag: 0.35 },
      { name: 'Stage 2 turbo', price: 7000, boost: 0.65, lag: 0.55 },
      { name: 'Big single turbo', price: 12000, boost: 1.0, lag: 0.9, spool: 800 },
    ],
  },
  ecu: {
    label: 'ECU', levels: [
      { name: 'Stock', price: 0 },
      { name: 'ECU tune', price: 900, power: 1.05, rev: 200 },
    ],
  },
  nitrous: {
    label: 'Nitrous', levels: [
      { name: 'None', price: 0 },
      { name: '50 shot', price: 1200, nos: 37, bottle: 12 },
      { name: '100 shot', price: 2000, nos: 75, bottle: 10 },
    ],
  },
  weight: {
    label: 'Weight reduction', levels: [
      { name: 'Stock', price: 0 },
      { name: 'Stage 1', price: 1200, mass: 0.95 },
      { name: 'Stage 2', price: 4000, mass: 0.9 },
      { name: 'Stage 3', price: 9000, mass: 0.85 },
    ],
  },
  suspension: {
    label: 'Suspension', levels: [
      { name: 'Stock', price: 0 },
      { name: 'Sport springs', price: 1800, lower: 0.03, roll: 1.2, grip: 1.02 },
      { name: 'Race coilovers', price: 5000, lower: 0.05, roll: 1.45, grip: 1.05 },
      { name: 'Rally long-travel', price: 4000, lower: -0.04, roll: 0.95, loose: 1.12 },
    ],
  },
  tires: {
    label: 'Tires', levels: [
      { name: 'All-season', price: 0, tire: 'street' },
      { name: 'Sport', price: 900, tire: 'sport' },
      { name: 'Semi-slick', price: 1600, tire: 'semi' },
      { name: 'Racing slick', price: 2600, tire: 'slick' },
      { name: 'Drag radial', price: 1400, tire: 'drag' },
      { name: 'Rally gravel', price: 1200, tire: 'rally' },
      { name: 'Off-road', price: 1400, tire: 'offroad' },
      { name: 'Snow', price: 1000, tire: 'snow' },
    ],
  },
  transmission: {
    label: 'Transmission', levels: [
      { name: 'Stock', price: 0 },
      { name: 'Close-ratio', price: 3000, close: 0.85, shift: 0.15 },
      { name: 'Sequential race', price: 8000, close: 0.8, shift: 0.05 },
    ],
  },
  diff: {
    label: 'Differential', levels: [
      { name: 'Stock', price: 0 },
      { name: '1.5-way LSD', price: 1500, lock: 0.45 },
      { name: '2-way LSD', price: 2500, lock: 0.8 },
    ],
  },
  drivetrain: {
    label: 'Drivetrain', levels: [
      { name: 'Stock', price: 0 },
      { name: 'AWD conversion', price: 8000, drive: 'AWD', mass: 60 },
    ],
  },
  brakes: {
    label: 'Brakes', levels: [
      { name: 'Stock', price: 0 },
      { name: 'Sport pads & lines', price: 1200, brake: 1.15 },
      { name: 'Big brake kit', price: 4000, brake: 1.35 },
    ],
  },
  aero: {
    label: 'Aero', levels: [
      { name: 'Stock', price: 0 },
      { name: 'Lip & spoiler', price: 1000, down: 0.25, drag: 1.02 },
      { name: 'Full aero kit', price: 4500, down: 0.9, drag: 1.1 },
    ],
  },
};

// Grip of each tire on each surface (multiplies the surface's own friction).
// lon/lat split lets drag radials launch hard but corner poorly.
export const TIRES = {
  street: { label: 'All-season', asphalt: 0.92, loose: 0.92, snow: 0.95, lat: 1, lon: 1 },
  sport: { label: 'Sport', asphalt: 1.0, loose: 0.88, snow: 0.8, lat: 1, lon: 1 },
  semi: { label: 'Semi-slick', asphalt: 1.1, loose: 0.8, snow: 0.6, lat: 1, lon: 1 },
  slick: { label: 'Slick', asphalt: 1.22, loose: 0.7, snow: 0.45, lat: 1, lon: 1 },
  drag: { label: 'Drag radial', asphalt: 1.05, loose: 0.75, snow: 0.5, lat: 0.82, lon: 1.35 },
  rally: { label: 'Rally gravel', asphalt: 0.88, loose: 1.08, snow: 1.0, lat: 1, lon: 1 },
  offroad: { label: 'Off-road', asphalt: 0.82, loose: 1.12, snow: 1.02, lat: 1, lon: 1 },
  snow: { label: 'Snow', asphalt: 0.8, loose: 0.95, snow: 1.35, lat: 1, lon: 1 },
};

export function stockParts() {
  const p = {};
  for (const k of Object.keys(PARTS)) p[k] = 0;
  return p;
}

export function partPrice(cat, level) {
  return PARTS[cat].levels[level]?.price ?? 0;
}
