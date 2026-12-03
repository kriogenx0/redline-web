// Every place you can drive: real circuits (outlines from map data), US ovals built from
// published length and banking, drag strips, and generated rally/off-road/cone/derby venues.
import { rng, hashString } from '../sim/math.js';

const MILE = 1609.34;

// Build a path from straights ('s', length) and arcs ('a', degrees left, radius).
// Any small closing error is spread along the path.
export function turtle(segs, { close = true, step = 6 } = {}) {
  let x = 0;
  let z = 0;
  let h = 0;
  const pts = [[x, z]];
  for (const seg of segs) {
    if (seg[0] === 's') {
      const n = Math.max(1, Math.round(seg[1] / step));
      for (let i = 0; i < n; i++) {
        x += (Math.sin(h) * seg[1]) / n;
        z += (Math.cos(h) * seg[1]) / n;
        pts.push([x, z]);
      }
    } else {
      const ang = (seg[1] * Math.PI) / 180;
      const len = Math.abs(ang) * seg[2];
      const n = Math.max(2, Math.round(len / step));
      for (let i = 0; i < n; i++) {
        h += ang / n; // positive = left turn
        x += (Math.sin(h) * len) / n;
        z += (Math.cos(h) * len) / n;
        pts.push([x, z]);
      }
    }
  }
  if (close) {
    const ex = pts[pts.length - 1][0] - pts[0][0];
    const ez = pts[pts.length - 1][1] - pts[0][1];
    const n = pts.length - 1;
    for (let i = 0; i <= n; i++) {
      pts[i][0] -= (ex * i) / n;
      pts[i][1] -= (ez * i) / n;
    }
    pts.pop();
  }
  return pts;
}

function ovalSegments(shape, L) {
  switch (shape) {
    case 'paperclip': {
      const R = L * 0.07;
      const S = (L - 2 * Math.PI * R) / 2;
      return [['s', S], ['a', 180, R], ['s', S], ['a', 180, R]];
    }
    case 'rect': {
      const R = L * 0.064;
      const S = (L - 2 * Math.PI * R) * 0.4;
      const C = (L - 2 * Math.PI * R) * 0.1;
      return [['s', S], ['a', 90, R], ['s', C], ['a', 90, R], ['s', S], ['a', 90, R], ['s', C], ['a', 90, R]];
    }
    case 'tri': {
      const R = L * 0.105;
      const Rd = L * 0.35;
      const dog = (Math.PI / 6) * Rd;
      const rest = L - 2 * Math.PI * R * (165 / 180) - dog;
      const B = rest * 0.52;
      const F = (rest - B) / 2;
      return [['s', B], ['a', 165, R], ['s', F], ['a', 30, Rd], ['s', F], ['a', 165, R]];
    }
    case 'dogleg': {
      const R = L * 0.11;
      const Rd = L * 0.2;
      const dog = (Math.PI / 4) * Rd;
      const rest = L - 2 * Math.PI * R * (157.5 / 180) - dog;
      const B = rest * 0.5;
      const F = (rest - B) / 2;
      return [['s', B], ['a', 157.5, R], ['s', F], ['a', 45, Rd], ['s', F], ['a', 157.5, R]];
    }
    case 'triangle': {
      const R = [L * 0.07, L * 0.05, L * 0.08];
      const arcs = R.reduce((a, r) => a + (2 * Math.PI * r) / 3, 0);
      const rest = L - arcs;
      return [['s', rest * 0.42], ['a', 120, R[0]], ['s', rest * 0.33], ['a', 120, R[1]], ['s', rest * 0.25], ['a', 120, R[2]]];
    }
    case 'egg': {
      const R1 = L * 0.085;
      const R2 = L * 0.11;
      const S = (L - Math.PI * (R1 + R2)) / 2;
      return [['s', S], ['a', 180, R1], ['s', S], ['a', 180, R2]];
    }
    case 'round': {
      const R = L * 0.13;
      const S = (L - 2 * Math.PI * R) / 2;
      return [['s', S], ['a', 180, R], ['s', S], ['a', 180, R]];
    }
    default: {
      const R = L * 0.1;
      const S = (L - 2 * Math.PI * R) / 2;
      return [['s', S], ['a', 180, R], ['s', S], ['a', 180, R]];
    }
  }
}

// name | city, state | miles | shape | turn banking | straight banking | surface
const OVAL_TABLE = `
Daytona International Speedway|Daytona Beach, FL|2.5|tri|31|18|asphalt
Talladega Superspeedway|Talladega, AL|2.66|tri|33|16|asphalt
Indianapolis Motor Speedway (oval)|Speedway, IN|2.5|rect|9|0|asphalt
Charlotte Motor Speedway|Concord, NC|1.5|tri|24|5|asphalt
Texas Motor Speedway|Fort Worth, TX|1.5|tri|24|5|asphalt
Las Vegas Motor Speedway|Las Vegas, NV|1.5|tri|20|9|asphalt
Atlanta Motor Speedway|Hampton, GA|1.54|tri|28|5|asphalt
Kansas Speedway|Kansas City, KS|1.5|tri|17|10|asphalt
Chicagoland Speedway|Joliet, IL|1.5|tri|18|11|asphalt
Homestead-Miami Speedway|Homestead, FL|1.5|round|20|4|asphalt
Michigan International Speedway|Brooklyn, MI|2.0|tri|18|12|asphalt
Auto Club Speedway|Fontana, CA|2.0|tri|14|11|asphalt
Pocono Raceway|Long Pond, PA|2.5|triangle|12|0|asphalt
Darlington Raceway|Darlington, SC|1.366|egg|24|6|asphalt
Dover Motor Speedway|Dover, DE|1.0|oval|24|9|concrete
Nashville Superspeedway|Lebanon, TN|1.33|tri|14|9|concrete
Bristol Motor Speedway|Bristol, TN|0.533|oval|26|6|concrete
Martinsville Speedway|Ridgeway, VA|0.526|paperclip|12|0|asphalt
Phoenix Raceway|Avondale, AZ|1.0|dogleg|10|3|asphalt
Richmond Raceway|Richmond, VA|0.75|dogleg|14|8|asphalt
New Hampshire Motor Speedway|Loudon, NH|1.058|paperclip|7|1|asphalt
World Wide Technology Raceway|Madison, IL|1.25|egg|11|3|asphalt
Iowa Speedway|Newton, IA|0.875|dogleg|14|10|asphalt
North Wilkesboro Speedway|North Wilkesboro, NC|0.625|oval|14|3|asphalt
Rockingham Speedway|Rockingham, NC|1.017|oval|25|8|asphalt
The Milwaukee Mile|West Allis, WI|1.0|oval|9|4|asphalt
Bowman Gray Stadium|Winston-Salem, NC|0.25|paperclip|0|0|asphalt
Eldora Speedway|Rossburg, OH|0.5|oval|24|8|dirt
Knoxville Raceway|Knoxville, IA|0.5|oval|12|4|dirt
Williams Grove Speedway|Mechanicsburg, PA|0.5|oval|10|3|dirt
Volusia Speedway Park|Barberville, FL|0.5|oval|19|5|dirt
Lucas Oil Speedway|Wheatland, MO|0.375|oval|14|4|dirt
Bristol Dirt Track|Bristol, TN|0.533|oval|19|5|dirt
Port Royal Speedway|Port Royal, PA|0.5|oval|8|2|dirt
`;

export const OVALS = OVAL_TABLE.trim().split('\n').map((line) => {
  const [name, location, miles, shape, bank, straightBank, surface] = line.split('|');
  const length = parseFloat(miles) * MILE;
  return {
    id: 'oval-' + name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/-$/, ''),
    name,
    location,
    country: 'United States',
    region: 'US',
    type: surface === 'dirt' ? 'dirt-oval' : 'oval',
    length,
    miles: parseFloat(miles),
    def: () => ({
      kind: 'circuit',
      points: turtle(ovalSegments(shape, length)),
      width: surface === 'dirt' ? 16 : length > 3000 ? 20 : 16,
      bank: parseFloat(bank),
      bankDir: 1,
      straightBank: parseFloat(straightBank),
      bankCurv: 1 / (length * 0.12),
      surface: surface === 'dirt' ? 'dirt' : surface,
      runoff: surface === 'dirt' ? 'dirt' : 'grass',
      runoffWidth: 6,
      kerbs: false,
      apron: true,
    }),
  };
});

export const DRAG_STRIPS = `
Auto Club Raceway at Pomona|Pomona, CA|US
Gainesville Raceway|Gainesville, FL|US
Lucas Oil Indianapolis Raceway Park|Brownsburg, IN|US
zMAX Dragway|Concord, NC|US
Bristol Dragway|Bristol, TN|US
Old Bridge Township Raceway Park|Englishtown, NJ|US
Texas Motorplex|Ennis, TX|US
Route 66 Raceway|Joliet, IL|US
Atlanta Dragway|Commerce, GA|US
Maple Grove Raceway|Mohnton, PA|US
Summit Motorsports Park|Norwalk, OH|US
Bandimere Speedway|Morrison, CO|US
Pacific Raceways|Kent, WA|US
Sonoma Raceway Drag Strip|Sonoma, CA|US
World Wide Technology Raceway Drag Strip|Madison, IL|US
Las Vegas Motor Speedway Strip|Las Vegas, NV|US
Houston Raceway Park|Baytown, TX|US
Santa Pod Raceway|Podington|World
Sydney Dragway|Eastern Creek|World
`.trim().split('\n').map((line) => {
  const [name, location, region] = line.split('|');
  return {
    id: 'drag-' + name.toLowerCase().replace(/[^a-z0-9]+/g, '-'),
    name,
    location,
    region,
    country: region === 'US' ? 'United States' : '',
    type: 'drag',
    length: 402.3,
    def: () => ({
      kind: 'drag',
      closed: false,
      points: [[0, -40], [0, 700]],
      width: 14,
      surface: 'concrete',
      runoff: 'concrete',
      runoffWidth: 4,
      kerbs: false,
      spacing: 4,
    }),
  };
});

// ---- generated venues ----

function loop(seed, { radius = 300, wobble = 0.35, count = 14, hills = 0, squash = 0.7 } = {}) {
  const r = rng(seed);
  const pts = [];
  for (let i = 0; i < count; i++) {
    const a = (i / count) * Math.PI * 2;
    const rad = radius * (1 - wobble / 2 + r() * wobble);
    pts.push([Math.sin(a) * rad, Math.cos(a) * rad * squash, hills * (r() - 0.5)]);
  }
  return pts;
}

function stagePath(seed, { length = 4000, twist = 0.6, climb = 0, roughness = 18 } = {}) {
  const r = rng(seed);
  const pts = [[0, 0, 0]];
  let h = 0;
  let x = 0;
  let z = 0;
  let y = 0;
  const step = 40;
  let turn = 0;
  for (let d = 0; d < length; d += step) {
    if (r() < 0.25) turn = (r() - 0.5) * twist;
    h += turn;
    // keep a general direction so the stage doesn't cross itself
    h *= 0.93;
    x += Math.sin(h) * step;
    z += Math.cos(h) * step;
    y += (climb * step) / 1000 + (r() - 0.5) * roughness * 0.2;
    pts.push([x, z, y]);
  }
  return pts;
}

function figure8(size) {
  const pts = [];
  const n = 64;
  for (let i = 0; i < n; i++) {
    const t = (i / n) * Math.PI * 2;
    pts.push([Math.sin(t) * size * 0.55, Math.sin(t) * Math.cos(t) * size * 0.9]);
  }
  return pts;
}

function coneCourse(seed) {
  const r = rng(seed);
  const segs = [];
  for (let i = 0; i < 9; i++) {
    segs.push(['s', 20 + r() * 40]);
    const ang = (r() < 0.5 ? -1 : 1) * (40 + r() * 110);
    segs.push(['a', ang, 10 + r() * 14]);
  }
  return turtle(segs, { close: false, step: 4 });
}

const GENERATED = [
  // rally stages
  ...[
    ['Pine Ridge', 'gravel', 11, 4800, 0],
    ['Red Rock Canyon', 'gravel', 12, 5200, 8],
    ['Frost Pass', 'snow', 13, 4200, 15],
    ['Coastal Hills', 'asphalt', 14, 4500, 5],
    ['Forest Mud Run', 'mud', 15, 3600, 0],
    ['Desert Wash', 'sand', 16, 5000, 2],
  ].map(([name, surface, seed, length, climb]) => ({
    id: 'stage-' + name.toLowerCase().replace(/\s+/g, '-'),
    name: `${name} stage`,
    location: 'Generated',
    region: 'Generated',
    type: 'stage',
    surfaceLabel: surface,
    length,
    def: () => ({
      kind: 'stage',
      closed: false,
      points: stagePath(seed, { length, climb, twist: surface === 'asphalt' ? 0.5 : 0.7 }),
      width: 7.5,
      surface,
      runoff: surface === 'snow' ? 'snow' : surface === 'asphalt' ? 'grass' : 'grass',
      runoffWidth: 4,
      kerbs: false,
      trees: true,
    }),
  })),
  // rallycross
  ...[
    ['Lydden Bend Rallycross', 21],
    ['Riverbank Rallycross', 22],
  ].map(([name, seed]) => ({
    id: 'rx-' + seed,
    name,
    location: 'Generated',
    region: 'Generated',
    type: 'rallycross',
    length: 1100,
    def: () => ({
      kind: 'circuit',
      points: loop(seed, { radius: 160, count: 11, wobble: 0.45 }),
      width: 12,
      surface: 'asphalt',
      mixed: [[0.35, 0.7, 'gravel']],
      runoff: 'grass',
      runoffWidth: 6,
      kerbs: false,
    }),
  })),
  // off-road
  ...[
    ['Dust Bowl Off-Road Park', 31, 'dirt'],
    ['Big Mud Off-Road Park', 32, 'mud'],
    ['Dune Valley Off-Road', 33, 'sand'],
  ].map(([name, seed, surface]) => ({
    id: 'offroad-' + seed,
    name,
    location: 'Generated',
    region: 'Generated',
    type: 'offroad',
    length: 2600,
    def: () => ({
      kind: 'circuit',
      points: loop(seed, { radius: 380, count: 16, wobble: 0.5, hills: 26 }),
      width: 14,
      surface,
      runoff: surface,
      runoffWidth: 10,
      kerbs: false,
      smoothY: true,
      trees: surface !== 'sand',
    }),
  })),
  // figure eight
  ...[
    ['Speedbowl Figure 8', 360, 'asphalt'],
    ['County Fair Figure 8', 260, 'dirt'],
  ].map(([name, size, surface]) => ({
    id: 'fig8-' + size,
    name,
    location: 'Generated',
    region: 'Generated',
    type: 'figure8',
    length: size * 2.6,
    def: () => ({ kind: 'circuit', points: figure8(size), width: 14, surface, runoff: surface === 'dirt' ? 'dirt' : 'grass', runoffWidth: 6, kerbs: false }),
  })),
  // autocross
  ...[41, 42, 43].map((seed, i) => ({
    id: 'autox-' + seed,
    name: `Autocross lot ${String.fromCharCode(65 + i)}`,
    location: 'Generated',
    region: 'Generated',
    type: 'autocross',
    length: 900,
    def: () => ({
      kind: 'stage',
      closed: false,
      points: coneCourse(seed),
      width: 7,
      surface: 'concrete',
      runoff: 'concrete',
      runoffWidth: 30,
      kerbs: false,
      cones: true,
      walls: false,
    }),
  })),
  // hill climb
  ...[
    ['Summit Hill Climb', 51, 6000, 110],
    ['Quarry Hill Climb', 52, 2500, 90],
  ].map(([name, seed, length, climb]) => ({
    id: 'hill-' + seed,
    name,
    location: 'Generated',
    region: 'Generated',
    type: 'hillclimb',
    length,
    def: () => ({
      kind: 'stage',
      closed: false,
      points: stagePath(seed, { length, climb, twist: 0.9, roughness: 4 }),
      width: 7.5,
      surface: 'asphalt',
      runoff: 'gravel',
      runoffWidth: 3,
      kerbs: false,
      trees: true,
    }),
  })),
  // drift pad
  {
    id: 'drift-pad',
    name: 'Drift pad',
    location: 'Generated',
    region: 'Generated',
    type: 'drift',
    length: 900,
    def: () => ({ kind: 'circuit', points: loop(61, { radius: 140, count: 9, wobble: 0.5 }), width: 18, surface: 'asphalt', runoff: 'concrete', runoffWidth: 20, kerbs: false }),
  },
  // derby arenas
  ...[
    ['County Fair Derby Arena', 38, 'dirt'],
    ['Mud Pit Derby Arena', 32, 'mud'],
    ['Stadium Derby Arena', 50, 'concrete'],
  ].map(([name, radius, surface]) => ({
    id: 'arena-' + radius,
    name,
    location: 'Generated',
    region: 'Generated',
    type: 'arena',
    length: 0,
    def: () => ({ kind: 'arena', radius, surface }),
  })),
];

// The 20 racing tracks the game offers: the circuits and ovals most often raced in
// major series and racing games. Other circuits stay in the data but aren't listed.
export const FEATURED_TRACKS = [
  'f1-de-1927', // Nürburgring
  'f1-be-1925', // Spa-Francorchamps
  'f1-jp-1962', // Suzuka
  'f1-gb-1948', // Silverstone
  'f1-it-1922', // Monza
  'f1-mc-1929', // Monaco
  'f1-br-1940', // Interlagos
  'f1-us-2012', // Circuit of the Americas
  'f1-es-1991', // Barcelona-Catalunya
  'f1-it-1953', // Imola
  'f1-at-1969', // Red Bull Ring
  'f1-de-1932', // Hockenheimring
  'f1-us-1956', // Watkins Glen
  'f1-ca-1978', // Circuit Gilles-Villeneuve
  'f1-nl-1948', // Zandvoort
  'oval-daytona-international-speedway',
  'oval-talladega-superspeedway',
  'oval-indianapolis-motor-speedway-oval',
  'oval-bristol-motor-speedway',
  'oval-eldora-speedway', // dirt
];

// One venue for each of the other event types (drag strips are all the same quarter mile).
export const SPECIAL_VENUES = [
  'drag-auto-club-raceway-at-pomona',
  'stage-pine-ridge',
  'rx-21',
  'offroad-31',
  'fig8-360',
  'autox-41',
  'hill-51',
  'drift-pad',
  'arena-38',
];

const LISTED = new Set([...FEATURED_TRACKS, ...SPECIAL_VENUES]);

export class Venues {
  constructor(real = [], { everything = false } = {}) {
    this.real = real.map((t) => ({
      ...t,
      def: () => ({ kind: 'circuit', points: t.points, width: t.width, surface: 'asphalt', runoff: 'grass', runoffWidth: 14 }),
    }));
    const all = [...this.real, ...OVALS, ...DRAG_STRIPS, ...GENERATED];
    this.all = everything ? all : all.filter((v) => LISTED.has(v.id));
  }

  byId(id) {
    return this.all.find((v) => v.id === id);
  }

  ofTypes(types) {
    return this.all.filter((v) => types.includes(v.type));
  }
}

export async function loadVenues(base = './') {
  try {
    const res = await fetch(`${base}data/tracks.json`);
    const json = await res.json();
    return new Venues(json.tracks);
  } catch (e) {
    console.warn('Could not load real tracks', e);
    return new Venues([]);
  }
}

export const seedFor = (id) => hashString(id);
