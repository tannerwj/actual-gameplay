// node scans.js <download-dir>: shrink Poly Haven (CC0) scans to web size.
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { dedup, prune, flatten, join, weld, simplify, textureCompress, meshopt, getBounds, dequantize } from '@gltf-transform/functions';
import { MeshoptSimplifier, MeshoptEncoder, MeshoptDecoder } from 'meshoptimizer';
import sharp from 'sharp';
import fs from 'node:fs';
import path from 'node:path';

const src = process.argv[2], out = path.resolve('../../public/assets'), only = process.argv[3];
await MeshoptSimplifier.ready; await MeshoptEncoder.ready;
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.encoder': MeshoptEncoder, 'meshopt.decoder': MeshoptDecoder });

// [model, name, triangles, texture size]
const MODELS = [['namaqualand_cliff_02', 'cliff', 4600, 1024], ['coastal_cliff_01', 'ridge', 7000, 1024], ['coast_rocks_05', 'rocks', 5000, 512], ['Barrel_01', 'barrel', 2600, 512], ['wooden_crate_02', 'crate', 3600, 1024]];
for (const [k, name, tris, px] of MODELS) {
  if (only && only !== name) continue;
  const doc = await io.read(`${src}/models/${k}/${k}.gltf`); await doc.transform(dedup(), flatten(), join(), weld());
  const count = () => doc.getRoot().listMeshes().flatMap(m => m.listPrimitives()).reduce((a, p) => a + p.getIndices().getCount() / 3, 0), n0 = count();
  if (n0 > tris) await doc.transform(simplify({ simplifier: MeshoptSimplifier, ratio: tris / n0, error: .05, lockBorder: false }));
  await doc.transform(prune(), textureCompress({ encoder: sharp, targetFormat: 'webp', resize: [px, px], quality: 82 }), meshopt({ encoder: MeshoptEncoder, level: 'medium' }));
  await io.write(`${out}/${name}.glb`, doc); const b = getBounds(doc.getRoot().listScenes()[0]);
  console.log(name, Math.round(n0), '->', Math.round(count()), 'tris', (fs.statSync(`${out}/${name}.glb`).size / 1024 | 0) + 'KB', 'min', b.min.map(v => +v.toFixed(2)), 'max', b.max.map(v => +v.toFixed(2)));
}

// Skies: upper hemisphere only, Reinhard-compressed so 8-bit WebP still carries the sun.
function readHDR(f) {
  const b = fs.readFileSync(f); let p = 0; const line = () => { let e = b.indexOf(10, p), s = b.toString('latin1', p, e); p = e + 1; return s; };
  let l; while ((l = line()) !== '') ; const [, h, , w] = line().split(' ').map(Number), px = new Float32Array(w * h * 3), row = new Uint8Array(w * 4);
  for (let y = 0; y < h; y++) { p += 4; for (let c = 0; c < 4; c++) for (let x = 0; x < w;) { let n = b[p++]; if (n > 128) { const v = b[p++]; for (n -= 128; n--;) row[c * w + x++] = v; } else for (; n--;) row[c * w + x++] = b[p++]; }
    for (let x = 0; x < w; x++) { const f = 2 ** (row[3 * w + x] - 136); for (let c = 0; c < 3; c++) px[(y * w + x) * 3 + c] = row[c * w + x] * f; } }
  return { w, h, px };
}
const SKIES = [['kloppenheim_06_puresky', 'sky0'], ['kloofendal_48d_partly_cloudy_puresky', 'sky1'], ['belfast_sunset_puresky', 'sky2'], ['table_mountain_1_puresky', 'sky3']], info = {};
if (!only || only === 'sky') for (const [k, name] of SKIES) {
  const { w, h, px } = readHDR(`${src}/hdr/${k}.hdr`), H = h / 2 + 32, lum = i => px[i * 3] * .3 + px[i * 3 + 1] * .59 + px[i * 3 + 2] * .11;
  const ls = []; let best = 0, bi = 0; for (let i = 0; i < w * h / 2; i++) { const v = lum(i); if (i % 37 === 0) ls.push(v); if (v > best) { best = v; bi = i; } }
  ls.sort((a, b) => a - b); const scale = .5 / ls[ls.length >> 1], buf = Buffer.alloc(w * H * 3); for (let i = 0; i < w * H * 3; i++) { const v = px[i] * scale; buf[i] = Math.round(255 * (v / (1 + v)) ** (1 / 2.2) + Math.random() - .5); }
  await sharp(buf, { raw: { width: w, height: H, channels: 3 } }).webp({ quality: 93 }).toFile(`${out}/${name}.webp`);
  const u = (bi % w + .5) / w, v = (Math.floor(bi / w) + .5) / h; info[name] = { sunU: +u.toFixed(4), sunElev: +(90 - v * 180).toFixed(1), peak: +(best * scale).toFixed(0), rows: H / h };
  console.log(name, k, (fs.statSync(`${out}/${name}.webp`).size / 1024 | 0) + 'KB', JSON.stringify(info[name]));
}
const TEX = [['asphalt_02', 'road', 1024], ['cliff_side', 'rock', 1024], ['aerial_grass_rock', 'turf', 1024], ['snow_02', 'snow', 512], ['rusty_metal_02', 'wear', 512], ['coast_sand_01', 'sand', 512], ['green_metal_rust', 'paint', 512], ['leather_red_02', 'hide', 512]];
if (!only || only === 'tex') for (const [k, name, px] of TEX) for (const m of ['diff', 'nor', 'arm']) { const f = `${src}/tex/${k}_${m}.jpg`; if (fs.existsSync(f)) await sharp(f).resize(px, px).webp({ quality: m === 'nor' ? 88 : 80 }).toFile(`${out}/${name}_${m}.webp`); else console.log('no', f); }
