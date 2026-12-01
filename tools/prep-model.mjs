#!/usr/bin/env node
// Download an openly licensed car model from Sketchfab and shrink it for the game.
//
//   SKETCHFAB_API_TOKEN=... node tools/prep-model.mjs <sketchfab-uid> <car-id> [target-triangles]
//
// Writes public/models/<car-id>.glb (meshopt geometry, WebP textures at most 1024 px,
// simplified to about target-triangles, default 120000) and prints the licence and author
// for src/data/carModels.js. Wheels are kept as separate meshes so the game can spin them.
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

const [uid, id, target = '120000'] = process.argv.slice(2);
const token = process.env.SKETCHFAB_API_TOKEN;
if (!uid || !id) throw new Error('usage: prep-model.mjs <uid> <car-id> [target-triangles]');
if (!token) throw new Error('SKETCHFAB_API_TOKEN is not set');
const api = (path) => fetch('https://api.sketchfab.com/v3' + path, { headers: { Authorization: 'Token ' + token } }).then((r) => {
  if (!r.ok) throw new Error(path + ' ' + r.status);
  return r.json();
});

const info = await api('/models/' + uid);
const lic = info.license?.label ?? '?';
if (!/CC0|Attribution|Public/i.test(lic)) throw new Error('not an open licence: ' + lic);
const dl = await api('/models/' + uid + '/download');
const pick = dl.glb ?? dl.gltf;
const work = mkdtempSync(join(tmpdir(), 'car-'));
const file = join(work, dl.glb ? 'model.glb' : 'model.zip');
writeFileSync(file, Buffer.from(await (await fetch(pick.url)).arrayBuffer()));
let input = file;
if (!dl.glb) {
  execFileSync('unzip', ['-q', '-o', file, '-d', join(work, 'x')]);
  const find = (d) => readdirSync(d).flatMap((f) => (statSync(join(d, f)).isDirectory() ? find(join(d, f)) : [join(d, f)]));
  input = find(join(work, 'x')).find((f) => /\.(gltf|glb)$/i.test(f));
}
const faces = info.faceCount || 200000;
const ratio = Math.min(1, Math.max(0.02, +target / faces)).toFixed(3);
const out = resolve('public/models', id + '.glb');
execFileSync('npx', ['-y', '@gltf-transform/cli@4', 'optimize', input, out,
  '--compress', 'meshopt', '--texture-compress', 'webp', '--texture-size', '1024',
  '--simplify', ratio < 1 ? 'true' : 'false', '--simplify-ratio', ratio, '--simplify-error', '0.002',
  '--join', 'false', '--flatten', 'false', '--instance', 'false', '--palette', 'false'], { stdio: 'inherit' });
console.log(JSON.stringify({
  id, file: 'models/' + id + '.glb', bytes: statSync(out).size,
  credit: { title: info.name, author: info.user?.displayName || info.user?.username, url: info.viewerUrl, license: lic },
}, null, 2));
