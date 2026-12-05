// Upgrade parts. Each category has levels; level 0 is stock.
export const PARTS = {
  engine: {
    label: 'Engine', levels: [
      { name: 'Stock', price: 0 },
      { name: 'Street tune', price: 1500, power: 1.08, top: 0.02, info: 'Intake, plugs and a re-map: a little more torque everywhere' },
      { name: 'Sport build', price: 4500, power: 1.16, rev: 300, top: 0.06, low: 0.03, inertia: 0.92, info: 'Hotter cams and ported head: power moves up the rev range, a little softer low down' },
      { name: 'Race build', price: 12000, power: 1.3, rev: 700, top: 0.12, low: 0.08, inertia: 0.75, info: 'Forged internals, race cams and a light flywheel: revs higher and faster, peaky' },
    ],
  },
  exhaust: {
    label: 'Intake & exhaust', levels: [
      { name: 'Stock', price: 0 },
      { name: 'Sport exhaust', price: 800, power: 1.04, top: 0.02, loud: 1, spoolGain: 0.06 },
      { name: 'Race intake & exhaust', price: 2200, power: 1.08, top: 0.05, low: 0.02, loud: 2, spoolGain: 0.12 },
    ],
  },
  turbo: {
    label: 'Turbo', levels: [
      { name: 'Stock', price: 0 },
      { name: 'Stage 1 turbo', price: 3500, boost: 0.35, lag: 0.35, spool: 0 },
      { name: 'Stage 2 turbo', price: 7000, boost: 0.65, lag: 0.55, spool: 300 },
      { name: 'Big single turbo', price: 12000, boost: 1.0, lag: 0.9, spool: 800 },
    ],
  },
  ecu: {
    label: 'ECU', levels: [
      { name: 'Stock', price: 0 },
      { name: 'ECU tune', price: 900, power: 1.05, rev: 200, boostTrim: 0.1, throttle: 1.4 },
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
      { name: 'Stage 1', price: 1200, mass: 0.95, cgDrop: 0.004, ballast: true },
      { name: 'Stage 2', price: 4000, mass: 0.9, cgDrop: 0.01, ballast: true },
      { name: 'Stage 3', price: 9000, mass: 0.85, cgDrop: 0.018, ballast: true },
    ],
  },
  suspension: {
    label: 'Suspension', levels: [
      { name: 'Stock', price: 0 },
      { name: 'Sport springs', price: 1800, lower: 0.03, hz: 1.2, arb: 1.3, damp: [0.3, 0.48], travel: 0.85, adjust: ['height', 'arb', 'align'] },
      { name: 'Race coilovers', price: 5000, lower: 0.05, hz: 1.5, arb: 1.5, damp: [0.36, 0.6], travel: 0.75, camberRange: 5, adjust: ['height', 'springs', 'dampers', 'arb', 'align'] },
      { name: 'Rally long-travel', price: 4000, lower: -0.04, hz: 0.85, arb: 0.75, damp: [0.36, 0.52], travel: 1.7, knee: 0.3, camberRange: 4, adjust: ['height', 'springs', 'dampers', 'arb', 'align'] },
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
      { name: 'Sequential race', price: 8000, close: 0.8, shift: 0.05, gearTune: true },
    ],
  },
  diff: {
    label: 'Differential', levels: [
      { name: 'Stock', price: 0 },
      { name: '1.5-way LSD', price: 1500, lsd: { preload: 60, accel: 0.4, decel: 0.2 }, lsdTune: ['preload', 'accel'] },
      { name: '2-way LSD', price: 2500, lsd: { preload: 120, accel: 0.55, decel: 0.55 }, lsdTune: ['preload', 'accel', 'decel'] },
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
      { name: 'Sport pads & lines', price: 1200, brake: 1.15, fade: 640, heatMass: 1.05 },
      { name: 'Big brake kit', price: 4000, brake: 1.35, fade: 720, heatMass: 1.6, unsprung: 2 },
    ],
  },
  aero: {
    label: 'Aero', levels: [
      { name: 'Stock', price: 0 },
      { name: 'Lip & spoiler', price: 1000, clF: -0.08, clR: -0.17, drag: 1.02 },
      { name: 'Full aero kit', price: 4500, clF: -0.36, clR: -0.56, drag: 1.06 },
    ],
  },
};

// Tire compounds. mu: grip on each surface (multiplies the surface's own friction).
//   lat / lon: lateral and longitudinal grip (drag radials launch hard, corner poorly)
//   angle: slip angle at peak grip (tan); slip: slip ratio at peak traction/braking
//   slide: grip left when fully sliding, as a share of peak (lower = snappier breakaway)
//   sens: load sensitivity (grip lost per extra share of nominal load)
//   temp / window: best tread temperature (C) and how wide the working window is
//   relax: relaxation length (m): how far the tire rolls before side force builds
//   kz: vertical stiffness (N/m); psi: recommended hot pressure
//   camber: how far the sidewall leans the tread out under full side load (deg); soft
//   sidewalls need more static negative camber to keep the loaded tire flat
export const TIRES = {
  street: { label: 'All-season', asphalt: 0.92, loose: 0.92, snow: 0.95, lat: 1, lon: 1, angle: 0.165, slip: 0.13, slide: 0.86, sens: 0.15, temp: 55, window: 65, relax: 0.48, kz: 190000, psi: 33, camber: 2.4 },
  sport: { label: 'Sport', asphalt: 1.0, loose: 0.88, snow: 0.8, lat: 1, lon: 1, angle: 0.145, slip: 0.12, slide: 0.83, sens: 0.13, temp: 70, window: 55, relax: 0.4, kz: 205000, psi: 34, camber: 2.0 },
  semi: { label: 'Semi-slick', asphalt: 1.1, loose: 0.8, snow: 0.6, lat: 1, lon: 1, angle: 0.12, slip: 0.105, slide: 0.79, sens: 0.12, temp: 82, window: 42, relax: 0.32, kz: 225000, psi: 32, camber: 1.6 },
  slick: { label: 'Slick', asphalt: 1.22, loose: 0.7, snow: 0.45, lat: 1, lon: 1, angle: 0.1, slip: 0.095, slide: 0.75, sens: 0.11, temp: 92, window: 32, relax: 0.24, kz: 250000, psi: 27, camber: 1.2 },
  drag: { label: 'Drag radial', asphalt: 1.05, loose: 0.75, snow: 0.5, lat: 0.82, lon: 1.35, angle: 0.18, slip: 0.16, slide: 0.86, sens: 0.16, temp: 70, window: 50, relax: 0.55, kz: 160000, psi: 20, camber: 2.6 },
  rally: { label: 'Rally gravel', asphalt: 0.88, loose: 1.08, snow: 1.0, lat: 1, lon: 1, angle: 0.17, slip: 0.14, slide: 0.9, sens: 0.14, temp: 60, window: 60, relax: 0.46, kz: 195000, psi: 30, camber: 2.2 },
  offroad: { label: 'Off-road', asphalt: 0.82, loose: 1.12, snow: 1.02, lat: 1, lon: 1, angle: 0.19, slip: 0.16, slide: 0.92, sens: 0.14, temp: 50, window: 70, relax: 0.56, kz: 175000, psi: 28, camber: 2.5 },
  snow: { label: 'Snow', asphalt: 0.8, loose: 0.95, snow: 1.35, lat: 1, lon: 1, angle: 0.2, slip: 0.16, slide: 0.9, sens: 0.14, temp: 30, window: 60, relax: 0.5, kz: 180000, psi: 32, camber: 2.2 },
};

export function stockParts() {
  const p = {};
  for (const k of Object.keys(PARTS)) p[k] = 0;
  return p;
}

export function partPrice(cat, level) {
  return PARTS[cat].levels[level]?.price ?? 0;
}
