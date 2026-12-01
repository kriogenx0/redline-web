// Converts the F1 circuit outlines (github.com/bacinger/f1-circuits, MIT licence)
// into local metric centerlines in public/data/tracks.json.
// Usage: node scripts/import-tracks.js [path/to/f1-circuits.geojson]
import { readFileSync, writeFileSync, existsSync, mkdirSync } from 'node:fs';

const src = process.argv[2] ?? '.cache/f1-circuits.geojson';
if (!existsSync(src)) {
  console.error(`Missing ${src}. Download https://raw.githubusercontent.com/bacinger/f1-circuits/master/f1-circuits.geojson`);
  process.exit(1);
}
const COUNTRY = {
  au: 'Australia', bh: 'Bahrain', cn: 'China', es: 'Spain', mc: 'Monaco', ca: 'Canada', fr: 'France', at: 'Austria',
  gb: 'United Kingdom', de: 'Germany', hu: 'Hungary', be: 'Belgium', it: 'Italy', sg: 'Singapore', ru: 'Russia',
  jp: 'Japan', us: 'United States', mx: 'Mexico', br: 'Brazil', ae: 'United Arab Emirates', pt: 'Portugal',
  my: 'Malaysia', tr: 'Turkey', nl: 'Netherlands', sa: 'Saudi Arabia', qa: 'Qatar', az: 'Azerbaijan', ar: 'Argentina',
  za: 'South Africa',
};
const geo = JSON.parse(readFileSync(src, 'utf8'));
const tracks = [];
for (const f of geo.features) {
  const p = f.properties;
  let coords = f.geometry.type === 'LineString' ? f.geometry.coordinates : f.geometry.coordinates.flat();
  const lat0 = coords.reduce((a, c) => a + c[1], 0) / coords.length;
  const lon0 = coords.reduce((a, c) => a + c[0], 0) / coords.length;
  const kx = 111320 * Math.cos((lat0 * Math.PI) / 180);
  const kz = 110540;
  // x east, z south (so north is -z in the game world)
  let pts = coords.map(([lon, lat]) => [(lon - lon0) * kx, -(lat - lat0) * kz]);
  const first = pts[0];
  const last = pts[pts.length - 1];
  if (Math.hypot(first[0] - last[0], first[1] - last[1]) < 1) pts.pop();
  let len = 0;
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i];
    const b = pts[(i + 1) % pts.length];
    len += Math.hypot(b[0] - a[0], b[1] - a[1]);
  }
  const cc = (p.id ?? '').slice(0, 2);
  const street = /street|corniche|marina bay|monaco|baku|las vegas|albert park|miami|madring|gilles/i.test(p.Name);
  tracks.push({
    id: `f1-${p.id}`,
    name: p.Name,
    location: p.Location,
    country: COUNTRY[cc] ?? cc.toUpperCase(),
    region: cc === 'us' ? 'US' : 'World',
    type: street ? 'street' : 'road',
    length: Math.round(len),
    official: p.length,
    width: street ? 11 : 13,
    altitude: p.altitude ?? 0,
    points: pts.map(([x, z]) => [Math.round(x * 10) / 10, Math.round(z * 10) / 10]),
    source: 'f1',
  });
}
tracks.sort((a, b) => a.name.localeCompare(b.name));
mkdirSync('public/data', { recursive: true });
writeFileSync('public/data/tracks.json', JSON.stringify({ generated: new Date().toISOString().slice(0, 10), tracks }));
console.log(`Wrote ${tracks.length} tracks to public/data/tracks.json`);
