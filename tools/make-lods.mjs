// Make the light versions of the car models used for opponents on track (and for every car
// on low graphics): about 30k triangles and 512px textures, in public/models/lod.
//   node tools/make-lods.mjs [car-id ...]
import { execFileSync } from 'node:child_process';
import { mkdirSync, readdirSync, statSync } from 'node:fs';
import { resolve } from 'node:path';

const TARGET = 30000;
const cli = (args, opts = {}) => execFileSync('npx', ['-y', '@gltf-transform/cli@4', ...args], { encoding: 'utf8', ...opts });
mkdirSync('public/models/lod', { recursive: true });
const ids = process.argv.slice(2).length ? process.argv.slice(2) : readdirSync('public/models').filter((f) => f.endsWith('.glb')).map((f) => f.slice(0, -4));
for (const id of ids) {
  const input = resolve('public/models', id + '.glb');
  const csv = cli(['inspect', input, '--format', 'csv']);
  const row = csv.split('\n').find((l) => /^0,/.test(l) && /,\d+,\d+,\d+$/.test(l));
  const tris = +row.split(',').at(-3) / 3;
  const ratio = Math.min(1, TARGET / tris).toFixed(3);
  const out = resolve('public/models/lod', id + '.glb');
  cli(['optimize', input, out, '--compress', 'meshopt', '--texture-compress', 'webp', '--texture-size', '512',
    '--simplify', 'true', '--simplify-ratio', ratio, '--simplify-error', process.env.LOD_ERROR || '0.01',
    '--join', 'false', '--flatten', 'false', '--instance', 'false', '--palette', 'false'], { stdio: ['ignore', 'ignore', 'inherit'] });
  console.log(id, Math.round(tris), '->', ratio, Math.round(statSync(out).size / 1024) + ' KB');
}
