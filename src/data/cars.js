// The car list. Specs are from manufacturer data for US-market trims.
// gears: forward ratios; final: final drive; cvt cars use stepped virtual ratios.
// mass kg, torque Nm, lengths m. front = share of weight on the front axle.
const lbft = (v) => Math.round(v * 1.35582);

export const CARS = [
  {
    id: 'camry-se-2023', make: 'Toyota', model: 'Camry SE', year: 2023, body: 'sedan', drive: 'FWD',
    mass: 1500, hp: 203, hpRpm: 6600, tq: lbft(184), tqRpm: 5000, idle: 700, redline: 6800, cyl: 4,
    aspiration: 'NA', gears: [5.52, 2.85, 1.85, 1.43, 1.22, 1.0, 0.82, 0.69], final: 2.80,
    wheelbase: 2.825, track: 1.58, front: 0.61, cgHeight: 0.55, cd: 0.28, area: 2.2, tireRadius: 0.34,
    price: 28000, color: '#9a1b22', lsd: false, transmission: 'auto',
  },
  {
    id: 'corolla-le-2023', make: 'Toyota', model: 'Corolla LE', year: 2023, body: 'sedan', drive: 'FWD',
    mass: 1365, hp: 169, hpRpm: 6600, tq: lbft(151), tqRpm: 4400, idle: 700, redline: 6600, cyl: 4,
    aspiration: 'NA', gears: [3.38, 2.2, 1.55, 1.18, 0.92, 0.72], final: 4.2,
    wheelbase: 2.70, track: 1.53, front: 0.61, cgHeight: 0.54, cd: 0.27, area: 2.1, tireRadius: 0.32,
    price: 22000, color: '#d9dde2', lsd: false, transmission: 'auto',
  },
  {
    id: 'civic-lx-2023', make: 'Honda', model: 'Civic LX Sedan', year: 2023, body: 'sedan', drive: 'FWD',
    mass: 1340, hp: 158, hpRpm: 6500, tq: lbft(138), tqRpm: 4200, idle: 700, redline: 6700, cyl: 4,
    aspiration: 'NA', gears: [3.3, 2.15, 1.52, 1.16, 0.91, 0.71], final: 4.33,
    wheelbase: 2.735, track: 1.55, front: 0.61, cgHeight: 0.52, cd: 0.28, area: 2.1, tireRadius: 0.32,
    price: 24000, color: '#2a4a8b', lsd: false, transmission: 'auto',
  },
  {
    id: 'accord-sport-2021', make: 'Honda', model: 'Accord Sport 1.5T', year: 2021, body: 'sedan', drive: 'FWD',
    mass: 1480, hp: 192, hpRpm: 5500, tq: lbft(192), tqRpm: 1600, idle: 700, redline: 6500, cyl: 4,
    aspiration: 'turbo', boost: 1.0, gears: [3.2, 2.1, 1.5, 1.15, 0.9, 0.7], final: 4.6,
    wheelbase: 2.83, track: 1.59, front: 0.6, cgHeight: 0.54, cd: 0.29, area: 2.2, tireRadius: 0.34,
    price: 29000, color: '#1c1c20', lsd: false, transmission: 'auto',
  },
  {
    id: 'rav4-xle-2023', make: 'Toyota', model: 'RAV4 XLE AWD', year: 2023, body: 'suv', drive: 'AWD',
    mass: 1620, hp: 203, hpRpm: 6600, tq: lbft(184), tqRpm: 5000, idle: 700, redline: 6800, cyl: 4,
    aspiration: 'NA', gears: [5.25, 3.03, 1.95, 1.46, 1.22, 1.0, 0.81, 0.67], final: 3.08,
    wheelbase: 2.69, track: 1.61, front: 0.58, cgHeight: 0.68, cd: 0.33, area: 2.7, tireRadius: 0.36,
    price: 31000, color: '#5d6b57', lsd: false, transmission: 'auto',
  },
  {
    id: 'f150-xlt-27-2022', make: 'Ford', model: 'F-150 XLT 2.7 EcoBoost', year: 2022, body: 'pickup', drive: '4WD',
    mass: 2060, hp: 325, hpRpm: 5000, tq: lbft(400), tqRpm: 2750, idle: 650, redline: 6000, cyl: 6,
    aspiration: 'turbo', boost: 1.1, gears: [4.7, 2.99, 2.15, 1.77, 1.52, 1.28, 1.0, 0.85, 0.69, 0.64], final: 3.55,
    wheelbase: 3.68, track: 1.72, front: 0.57, cgHeight: 0.78, cd: 0.45, area: 3.6, tireRadius: 0.40,
    price: 45000, color: '#2f5f9e', lsd: false, transmission: 'auto',
  },
  {
    id: 'silverado-53-2022', make: 'Chevrolet', model: 'Silverado 1500 5.3 V8', year: 2022, body: 'pickup', drive: 'RWD',
    mass: 2170, hp: 355, hpRpm: 5600, tq: lbft(383), tqRpm: 4100, idle: 600, redline: 6000, cyl: 8,
    aspiration: 'NA', gears: [4.7, 2.99, 2.15, 1.77, 1.52, 1.28, 1.0, 0.85, 0.69, 0.64], final: 3.23,
    wheelbase: 3.74, track: 1.73, front: 0.57, cgHeight: 0.8, cd: 0.46, area: 3.7, tireRadius: 0.40,
    price: 42000, color: '#b8b9ba', lsd: true, transmission: 'auto',
  },
  {
    id: 'mustang-gt-2022', make: 'Ford', model: 'Mustang GT', year: 2022, body: 'muscle', drive: 'RWD',
    mass: 1745, hp: 450, hpRpm: 7000, tq: lbft(410), tqRpm: 4600, idle: 750, redline: 7500, cyl: 8,
    aspiration: 'NA', gears: [3.66, 2.43, 1.69, 1.32, 1.0, 0.65], final: 3.55,
    wheelbase: 2.72, track: 1.58, front: 0.53, cgHeight: 0.5, cd: 0.35, area: 2.2, tireRadius: 0.34,
    price: 38000, color: '#e2621b', lsd: true, tire: 'sport', transmission: 'manual',
  },
  {
    id: 'mx5-nd-2022', make: 'Mazda', model: 'MX-5 Miata Club', year: 2022, body: 'roadster', drive: 'RWD',
    mass: 1060, hp: 181, hpRpm: 7000, tq: lbft(151), tqRpm: 4000, idle: 800, redline: 7500, cyl: 4,
    aspiration: 'NA', gears: [5.09, 2.99, 2.03, 1.53, 1.21, 1.0], final: 2.86,
    wheelbase: 2.31, track: 1.5, front: 0.5, cgHeight: 0.45, cd: 0.33, area: 1.8, tireRadius: 0.31,
    price: 31000, color: '#b3001b', lsd: true, tire: 'sport', transmission: 'manual',
  },
  {
    id: 'golf-gti-mk7-2018', make: 'Volkswagen', model: 'Golf GTI', year: 2018, body: 'hatch', drive: 'FWD',
    mass: 1380, hp: 220, hpRpm: 6200, tq: lbft(258), tqRpm: 1500, idle: 750, redline: 6800, cyl: 4,
    aspiration: 'turbo', boost: 1.2, gears: [3.77, 2.09, 1.47, 1.1, 1.11, 0.92], final: 3.94,
    wheelbase: 2.63, track: 1.54, front: 0.61, cgHeight: 0.5, cd: 0.31, area: 2.2, tireRadius: 0.33,
    price: 28000, color: '#e6e6e6', lsd: false, tire: 'sport', transmission: 'manual',
  },
];
// The GTI's 5th gear in the real box is 1.11 with a different final; keep ratios monotonic for the sim.
CARS[9].gears = [3.77, 2.09, 1.47, 1.1, 0.88, 0.73];

export const carById = (id) => CARS.find((c) => c.id === id);
export const carName = (c) => `${c.year} ${c.make} ${c.model}`;
