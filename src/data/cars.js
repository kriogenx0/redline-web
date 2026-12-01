// The car list. Specs are from manufacturer data for US-market trims.
// gears: forward ratios; final: final drive; cvt cars use stepped virtual ratios.
// mass kg, torque Nm, lengths m. front = share of weight on the front axle.
const lbft = (v) => Math.round(v * 1.35582);

// dims: published length, width, height, front overhang, tire diameter and width (m), used to
// size the 3D models.
export const CARS = [
  {
    id: 'ae86-trueno-1986', make: 'Toyota', model: 'Sprinter Trueno AE86', year: 1986, body: 'hatch', drive: 'RWD',
    mass: 940, hp: 128, hpRpm: 6600, tq: 149, tqRpm: 5800, idle: 850, redline: 7600, cyl: 4,
    aspiration: 'NA', gears: [3.587, 2.022, 1.384, 1.0, 0.861], final: 4.3,
    wheelbase: 2.40, track: 1.355, front: 0.53, cgHeight: 0.5, cd: 0.35, area: 1.8, tireRadius: 0.29,
    dims: { L: 4.205, W: 1.625, H: 1.335, fOH: 0.82, tireD: 0.578, tireW: 0.185 },
    price: 9000, color: '#f2f2ee', lsd: false, transmission: 'manual',
  },
  {
    id: 'mx5-nd-2022', make: 'Mazda', model: 'MX-5 Miata Club', year: 2022, body: 'roadster', drive: 'RWD',
    mass: 1060, hp: 181, hpRpm: 7000, tq: lbft(151), tqRpm: 4000, idle: 800, redline: 7500, cyl: 4,
    aspiration: 'NA', gears: [5.09, 2.99, 2.03, 1.53, 1.21, 1.0], final: 2.86,
    wheelbase: 2.31, track: 1.5, front: 0.5, cgHeight: 0.45, cd: 0.33, area: 1.8, tireRadius: 0.31,
    dims: { L: 3.915, W: 1.735, H: 1.235, fOH: 0.76, tireD: 0.616, tireW: 0.205 },
    price: 31000, color: '#b3001b', lsd: true, tire: 'sport', transmission: 'manual',
  },
  {
    id: 's2000-ap2-2006', make: 'Honda', model: 'S2000', year: 2006, body: 'roadster', drive: 'RWD',
    mass: 1270, hp: 237, hpRpm: 7800, tq: lbft(162), tqRpm: 6800, idle: 900, redline: 8000, cyl: 4,
    aspiration: 'NA', gears: [3.133, 2.045, 1.481, 1.161, 0.971, 0.811], final: 4.1,
    wheelbase: 2.40, track: 1.47, front: 0.5, cgHeight: 0.46, cd: 0.33, area: 1.8, tireRadius: 0.31,
    dims: { L: 4.135, W: 1.75, H: 1.285, fOH: 0.78, tireD: 0.628, tireW: 0.225 },
    price: 28000, color: '#c8ccd0', lsd: true, tire: 'sport', transmission: 'manual',
  },
  {
    id: 'silvia-s15-2000', make: 'Nissan', model: 'Silvia S15 Spec-R', year: 2000, body: 'coupe', drive: 'RWD',
    mass: 1250, hp: 247, hpRpm: 6400, tq: 274, tqRpm: 4800, idle: 800, redline: 7500, cyl: 4,
    aspiration: 'turbo', boost: 0.8, gears: [3.626, 2.2, 1.541, 1.213, 1.0, 0.767], final: 4.375,
    wheelbase: 2.525, track: 1.48, front: 0.55, cgHeight: 0.48, cd: 0.29, area: 1.9, tireRadius: 0.31,
    dims: { L: 4.445, W: 1.695, H: 1.285, fOH: 0.87, tireD: 0.625, tireW: 0.215 },
    price: 24000, color: '#d4d7da', lsd: true, transmission: 'manual',
  },
  {
    id: 'civic-type-r-fk8-2019', make: 'Honda', model: 'Civic Type R', year: 2019, body: 'hatch', drive: 'FWD',
    mass: 1415, hp: 306, hpRpm: 6500, tq: lbft(295), tqRpm: 2500, idle: 800, redline: 7000, cyl: 4,
    aspiration: 'turbo', boost: 1.4, gears: [3.625, 2.115, 1.529, 1.125, 0.911, 0.734], final: 4.111,
    wheelbase: 2.70, track: 1.60, front: 0.62, cgHeight: 0.5, cd: 0.33, area: 2.1, tireRadius: 0.33,
    dims: { L: 4.557, W: 1.877, H: 1.434, fOH: 0.92, tireD: 0.655, tireW: 0.245 },
    price: 37000, color: '#f4f4f2', lsd: true, tire: 'sport', transmission: 'manual',
  },
  {
    id: 'wrx-sti-gd-2004', make: 'Subaru', model: 'Impreza WRX STI', year: 2004, body: 'sedan', drive: 'AWD',
    mass: 1495, hp: 300, hpRpm: 6000, tq: lbft(300), tqRpm: 4000, idle: 800, redline: 7000, cyl: 4,
    aspiration: 'turbo', boost: 1.0, gears: [3.636, 2.235, 1.521, 1.137, 0.971, 0.756], final: 3.9,
    wheelbase: 2.525, track: 1.48, front: 0.6, cgHeight: 0.5, cd: 0.33, area: 2.1, tireRadius: 0.32,
    dims: { L: 4.465, W: 1.74, H: 1.425, fOH: 0.93, tireD: 0.634, tireW: 0.225 },
    price: 30000, color: '#1f3fa6', lsd: true, tire: 'sport', transmission: 'manual',
  },
  {
    id: 'lancer-evo-ix-2006', make: 'Mitsubishi', model: 'Lancer Evolution IX MR', year: 2006, body: 'sedan', drive: 'AWD',
    mass: 1490, hp: 286, hpRpm: 6500, tq: lbft(289), tqRpm: 3500, idle: 850, redline: 7000, cyl: 4,
    aspiration: 'turbo', boost: 1.3, gears: [2.909, 1.944, 1.434, 1.1, 0.868, 0.693], final: 4.583,
    wheelbase: 2.625, track: 1.515, front: 0.6, cgHeight: 0.5, cd: 0.35, area: 2.1, tireRadius: 0.32,
    dims: { L: 4.49, W: 1.77, H: 1.45, fOH: 0.94, tireD: 0.644, tireW: 0.235 },
    price: 34000, color: '#d9dde2', lsd: true, tire: 'sport', transmission: 'manual',
  },
  {
    id: 'rx7-fd-1993', make: 'Mazda', model: 'RX-7', year: 1993, body: 'coupe', drive: 'RWD',
    mass: 1280, hp: 255, hpRpm: 6500, tq: lbft(217), tqRpm: 5000, idle: 900, redline: 8000, cyl: 4,
    aspiration: 'turbo', boost: 0.7, gears: [3.483, 2.015, 1.391, 1.0, 0.762], final: 4.1,
    wheelbase: 2.425, track: 1.46, front: 0.5, cgHeight: 0.44, cd: 0.29, area: 1.8, tireRadius: 0.32,
    dims: { L: 4.295, W: 1.76, H: 1.23, fOH: 0.88, tireD: 0.631, tireW: 0.225 },
    price: 35000, color: '#c41a1a', lsd: true, tire: 'sport', transmission: 'manual',
  },
  {
    id: 'supra-mk4-1994', make: 'Toyota', model: 'Supra Turbo', year: 1994, body: 'coupe', drive: 'RWD',
    mass: 1585, hp: 320, hpRpm: 5600, tq: lbft(315), tqRpm: 4000, idle: 750, redline: 6800, cyl: 6,
    aspiration: 'turbo', boost: 0.8, gears: [3.827, 2.36, 1.685, 1.312, 1.0, 0.793], final: 3.266,
    wheelbase: 2.55, track: 1.52, front: 0.53, cgHeight: 0.47, cd: 0.32, area: 1.9, tireRadius: 0.32,
    dims: { L: 4.515, W: 1.81, H: 1.275, fOH: 0.98, tireD: 0.636, tireW: 0.255 },
    price: 60000, color: '#e8b800', lsd: true, tire: 'sport', transmission: 'manual',
  },
  {
    id: 'gr-supra-2021', make: 'Toyota', model: 'GR Supra 3.0', year: 2021, body: 'coupe', drive: 'RWD',
    mass: 1540, hp: 382, hpRpm: 5800, tq: lbft(368), tqRpm: 1800, idle: 700, redline: 6500, cyl: 6,
    aspiration: 'turbo', boost: 1.2, gears: [5.25, 3.36, 2.17, 1.72, 1.32, 1.0, 0.82, 0.64], final: 3.15,
    wheelbase: 2.47, track: 1.59, front: 0.5, cgHeight: 0.46, cd: 0.32, area: 2.0, tireRadius: 0.34,
    dims: { L: 4.379, W: 1.854, H: 1.292, fOH: 0.89, tireD: 0.675, tireW: 0.275 },
    price: 52000, color: '#d0d4d8', lsd: true, tire: 'sport', transmission: 'auto',
  },
  {
    id: 'skyline-r34-1999', make: 'Nissan', model: 'Skyline GT-R V-Spec', year: 1999, body: 'coupe', drive: 'AWD',
    mass: 1560, hp: 276, hpRpm: 6800, tq: 392, tqRpm: 4400, idle: 800, redline: 8000, cyl: 6,
    aspiration: 'turbo', boost: 0.9, gears: [3.827, 2.36, 1.685, 1.312, 1.0, 0.793], final: 4.111,
    wheelbase: 2.665, track: 1.48, front: 0.58, cgHeight: 0.48, cd: 0.34, area: 2.0, tireRadius: 0.33,
    dims: { L: 4.6, W: 1.785, H: 1.36, fOH: 0.97, tireD: 0.653, tireW: 0.245 },
    price: 120000, color: '#2a3f8f', lsd: true, tire: 'sport', transmission: 'manual',
  },
  {
    id: 'gtr-r35-2017', make: 'Nissan', model: 'GT-R', year: 2017, body: 'coupe', drive: 'AWD',
    mass: 1752, hp: 565, hpRpm: 6800, tq: lbft(467), tqRpm: 3300, idle: 750, redline: 7100, cyl: 6,
    aspiration: 'turbo', boost: 1.0, gears: [4.056, 2.301, 1.595, 1.248, 1.001, 0.796], final: 3.7,
    wheelbase: 2.78, track: 1.59, front: 0.54, cgHeight: 0.47, cd: 0.26, area: 2.1, tireRadius: 0.35,
    dims: { L: 4.71, W: 1.895, H: 1.37, fOH: 0.98, tireD: 0.708, tireW: 0.285 },
    price: 115000, color: '#8c9096', lsd: true, tire: 'sport', transmission: 'auto',
  },
  {
    id: 'mustang-gt-2017', make: 'Ford', model: 'Mustang GT', year: 2017, body: 'muscle', drive: 'RWD',
    mass: 1720, hp: 435, hpRpm: 6500, tq: lbft(400), tqRpm: 4250, idle: 750, redline: 7000, cyl: 8,
    aspiration: 'NA', gears: [3.66, 2.43, 1.69, 1.32, 1.0, 0.65], final: 3.55,
    wheelbase: 2.72, track: 1.58, front: 0.53, cgHeight: 0.5, cd: 0.35, area: 2.2, tireRadius: 0.34,
    dims: { L: 4.784, W: 1.916, H: 1.381, fOH: 0.92, tireD: 0.687, tireW: 0.255 },
    price: 36000, color: '#e2621b', lsd: true, tire: 'sport', transmission: 'manual',
  },
  {
    id: 'challenger-srt-2015', make: 'Dodge', model: 'Challenger SRT 392', year: 2015, body: 'muscle', drive: 'RWD',
    mass: 1920, hp: 485, hpRpm: 6100, tq: lbft(475), tqRpm: 4100, idle: 700, redline: 6400, cyl: 8,
    aspiration: 'NA', gears: [2.66, 1.78, 1.3, 1.0, 0.74, 0.5], final: 3.92,
    wheelbase: 2.946, track: 1.6, front: 0.56, cgHeight: 0.52, cd: 0.36, area: 2.4, tireRadius: 0.36,
    dims: { L: 5.023, W: 1.923, H: 1.449, fOH: 1.03, tireD: 0.729, tireW: 0.245 },
    price: 45000, color: '#141414', lsd: true, tire: 'sport', transmission: 'manual',
  },
  {
    id: 'm3-e46-2003', make: 'BMW', model: 'M3', year: 2003, body: 'coupe', drive: 'RWD',
    mass: 1570, hp: 333, hpRpm: 7900, tq: lbft(262), tqRpm: 4900, idle: 800, redline: 8000, cyl: 6,
    aspiration: 'NA', gears: [4.23, 2.53, 1.67, 1.23, 1.0, 0.83], final: 3.62,
    wheelbase: 2.73, track: 1.51, front: 0.52, cgHeight: 0.48, cd: 0.32, area: 2.0, tireRadius: 0.33,
    dims: { L: 4.492, W: 1.78, H: 1.372, fOH: 0.84, tireD: 0.661, tireW: 0.255 },
    price: 30000, color: '#1c4fa0', lsd: true, tire: 'sport', transmission: 'manual',
  },
  {
    id: 'corvette-c7-2014', make: 'Chevrolet', model: 'Corvette Stingray', year: 2014, body: 'coupe', drive: 'RWD',
    mass: 1496, hp: 455, hpRpm: 6000, tq: lbft(460), tqRpm: 4600, idle: 650, redline: 6600, cyl: 8,
    aspiration: 'NA', gears: [2.29, 1.61, 1.21, 1.0, 0.82, 0.67, 0.56], final: 3.42,
    wheelbase: 2.71, track: 1.6, front: 0.5, cgHeight: 0.44, cd: 0.29, area: 2.0, tireRadius: 0.34,
    dims: { L: 4.495, W: 1.877, H: 1.235, fOH: 0.95, tireD: 0.679, tireW: 0.285 },
    price: 60000, color: '#b81414', lsd: true, tire: 'sport', transmission: 'manual',
  },
  {
    id: 'porsche-911-gt3-2018', make: 'Porsche', model: '911 GT3', year: 2018, body: 'coupe', drive: 'RWD',
    mass: 1430, hp: 500, hpRpm: 8250, tq: lbft(339), tqRpm: 6000, idle: 900, redline: 9000, cyl: 6,
    aspiration: 'NA', gears: [3.75, 2.38, 1.72, 1.34, 1.11, 0.96], final: 3.76,
    wheelbase: 2.457, track: 1.55, front: 0.39, cgHeight: 0.45, cd: 0.33, area: 1.95, tireRadius: 0.35,
    dims: { L: 4.562, W: 1.852, H: 1.271, fOH: 1.0, tireD: 0.691, tireW: 0.305 },
    price: 145000, color: '#e8e8e4', lsd: true, tire: 'semi', transmission: 'manual',
  },
];

// Cars from earlier versions that may still be in saved garages: refunded on load.
export const RETIRED = {
  'camry-se-2023': 28000, 'corolla-le-2023': 22000, 'civic-lx-2023': 24000, 'accord-sport-2021': 31000,
  'rav4-xle-2023': 30000, 'f150-xlt-27-2022': 45000, 'silverado-53-2022': 47000, 'mustang-gt-2022': 38000,
  'golf-gti-mk7-2018': 28000,
};

export const carById = (id) => CARS.find((c) => c.id === id);
export const carName = (c) => `${c.year} ${c.make} ${c.model}`;
