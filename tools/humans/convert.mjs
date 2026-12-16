// Converts Microsoft Rocketbox avatars (MIT licence) into small game-ready GLBs.
//   node tools/humans/convert.mjs [--only id,id] [--anims] [--size 1024]
// Needs: files.txt (list of repo paths) and a download cache dir (RB_DIR).
import fs from 'fs';
import path from 'path';
import { execFileSync } from 'child_process';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS, EXTTextureWebP } from '@gltf-transform/extensions';
import { weld, dedup, prune, quantize, meshopt } from '@gltf-transform/functions';
import { MeshoptEncoder, MeshoptDecoder } from 'meshoptimizer';
import { openPage } from './browser.mjs';

const HERE = path.dirname(new URL(import.meta.url).pathname);
const ROOT = path.resolve(HERE, '../..');
const RB = process.env.RB_DIR || '/tmp/claude-0/s/195623880418/scratchpad/rb';
const DL = path.join(RB, 'dl');
const OUT = path.join(ROOT, 'assets/people');
const BASE = 'https://raw.githubusercontent.com/microsoft/Microsoft-Rocketbox/master/';
const cfg = JSON.parse(fs.readFileSync(path.join(HERE, 'config.json'), 'utf8'));
const files = fs.readFileSync(path.join(RB, 'files.txt'), 'utf8').split('\n').filter(Boolean);
const args = process.argv.slice(2);
const opt = (k, d) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : d; };
const only = opt('--only', '') ? opt('--only', '').split(',') : null;
const SIZE = +opt('--size', 1024);
const doAnims = args.includes('--anims');
const keepTga = args.includes('--keep');
fs.mkdirSync(OUT, { recursive: true });

function dl(rel) {
  const out = path.join(DL, rel);
  if (fs.existsSync(out) && fs.statSync(out).size > 0) return out;
  fs.mkdirSync(path.dirname(out), { recursive: true });
  execFileSync('curl', ['-sSf', '--retry', '3', '-o', out, BASE + rel.split('/').map(encodeURIComponent).join('/')]);
  return out;
}

await MeshoptEncoder.ready;
await MeshoptDecoder.ready;
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.encoder': MeshoptEncoder, 'meshopt.decoder': MeshoptDecoder });

const { browser, page } = await openPage({ page: path.join(HERE, 'page'), three: path.join(ROOT, 'node_modules/three'), dl: DL });
await page.waitForFunction(() => window.ready, null, { timeout: 60000 });

const manifestPath = path.join(OUT, 'manifest.json');
const manifest = fs.existsSync(manifestPath) ? JSON.parse(fs.readFileSync(manifestPath, 'utf8')) : { avatars: {}, clips: {} };

for (const [id, where] of Object.entries(cfg.avatars)) {
  if (only && !only.includes(id)) continue;
  const name = where.split('/')[1];
  const dir = `Assets/Avatars/${where}/`;
  const fbx = files.find((f) => f === `${dir}Export/${name}.fbx`);
  if (!fbx) { console.log('!! no fbx for', id); continue; }
  const texs = files.filter((f) => f.startsWith(dir + 'Textures/') && /_(body_color|head_color|opacity_color|body_normal|head_normal)\.tga$/i.test(f));
  const prefix = (texs.find((f) => /_body_color\.tga$/i.test(f)) || '').split('/').pop().replace(/_body_color\.tga$/i, '');
  const t0 = Date.now();
  dl(fbx);
  texs.forEach(dl);
  const texDir = path.join(DL, dir, 'Textures');
  const cPath = path.join(RB, `${id}_c.webp`), nPath = path.join(RB, `${id}_n.webp`);
  execFileSync('python3', ['-I', path.join(HERE, 'atlas.py'), texDir, prefix, cPath, nPath, String(SIZE)]);
  const info = await page.evaluate((rel) => window.exportAvatar(rel), fbx);
  const doc = await io.readBinary(Buffer.from(info.glb, 'base64'));
  doc.createExtension(EXTTextureWebP).setRequired(true);
  const mat = doc.getRoot().listMaterials()[0];
  const ct = doc.createTexture('color').setImage(fs.readFileSync(cPath)).setMimeType('image/webp');
  const nt = doc.createTexture('normal').setImage(fs.readFileSync(nPath)).setMimeType('image/webp');
  mat.setBaseColorTexture(ct).setNormalTexture(nt).setAlphaMode('MASK').setAlphaCutoff(0.45)
    .setRoughnessFactor(0.78).setMetallicFactor(0).setDoubleSided(true);
  await doc.transform(weld(), dedup(), prune(), quantize(), meshopt({ encoder: MeshoptEncoder, level: 'medium' }));
  const out = path.join(OUT, `${id}.glb`);
  fs.writeFileSync(out, await io.writeBinary(doc));
  manifest.avatars[id] = { file: `${id}.glb`, src: name, sex: id[0], height: info.height, hip: info.hip, tris: info.tris };
  console.log(id, name, 'tris', info.tris, 'h', info.height, 'hip', info.hip, 'uv', JSON.stringify(info.ranges), 'kb', (fs.statSync(out).size / 1024) | 0, 'in', ((Date.now() - t0) / 1000).toFixed(1) + 's');
  if (!keepTga) texs.forEach((f) => fs.rmSync(path.join(DL, f), { force: true }));
}

if (doAnims) {
  const pick = (base) => ['static', 'xy', 'xyz'].map((k) => files.find((f) => f === `Assets/Animations/all_animations_max_motextr_${k}/${base}.max.fbx`)).find(Boolean);
  for (const sex of ['f', 'm']) {
    const list = [];
    for (const [name, [base, maxDur, fps]] of Object.entries(cfg.clips)) {
      const file = pick(`${sex}_${base}`) || pick(`${sex === 'f' ? 'm' : 'f'}_${base}`);
      if (!file) { console.log('!! missing clip', sex, base); continue; }
      dl(file);
      list.push({ name, file, maxDur, fps: fps || 12 });
    }
    const skel = files.find((f) => f === (sex === 'f' ? 'Assets/Avatars/Adults/Female_Adult_01/Export/Female_Adult_01.fbx' : 'Assets/Avatars/Adults/Male_Adult_01/Export/Male_Adult_01.fbx'));
    dl(skel);
    const r = await page.evaluate(([s, l]) => window.exportAnims(s, l), [skel, list]);
    const doc = await io.readBinary(Buffer.from(r.glb, 'base64'));
    await doc.transform(dedup(), prune({ keepLeaves: true }), meshopt({ encoder: MeshoptEncoder, level: 'medium' }));
    const out = path.join(OUT, `anim_${sex}.glb`);
    fs.writeFileSync(out, await io.writeBinary(doc));
    manifest.clips[sex] = r.meta;
    console.log('anims', sex, list.length, 'kb', (fs.statSync(out).size / 1024) | 0);
  }
}
fs.writeFileSync(manifestPath, JSON.stringify(manifest, null, 1));
await browser.close();
