// Runs inside headless Chromium: loads Rocketbox FBX files with three.js and
// exports compact GLBs (one per avatar, one per animation set).
import * as THREE from 'three';
import { FBXLoader } from 'three/addons/loaders/FBXLoader.js';
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js';

const EMPTY_PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=';
function loader() {
  const mgr = new THREE.LoadingManager();
  mgr.setURLModifier((u) => (/\.(tga|png|jpg|jpeg|dds|tif|psd)$/i.test(u) ? EMPTY_PNG : u));
  return new FBXLoader(mgr);
}

// Atlas regions in glTF image space (origin top-left): x0, y0, w, h
const REGION = { body: [0, 0, 2 / 3, 1], head: [2 / 3, 0, 1 / 3, 0.5], opacity: [2 / 3, 0.5, 1 / 3, 0.5] };
const FACE = /(Eye|Mouth|Lip|lip|Tongue|Jaw|Eyebrow|Cheek|Masseter|Caninus|Nose)/;

// Greedy keyframe reduction: drop a key when linear interpolation between the
// last kept key and the next key reproduces it within tol.
function reduceKeys(times, vals, size, tol) {
  const n = times.length;
  if (n <= 2) return [times, vals];
  const keep = [0];
  let a = 0;
  for (let i = 1; i < n - 1; i++) {
    // test whether keys a..i+1 are all within tol of the line a -> i+1
    const b = i + 1;
    let ok = true;
    for (let j = a + 1; j < b && ok; j++) {
      const f = (times[j] - times[a]) / (times[b] - times[a]);
      for (let k = 0; k < size; k++) {
        const v = vals[a * size + k] + (vals[b * size + k] - vals[a * size + k]) * f;
        if (Math.abs(v - vals[j * size + k]) > tol) { ok = false; break; }
      }
    }
    if (!ok) { keep.push(i); a = i; }
  }
  keep.push(n - 1);
  const t2 = new Float32Array(keep.length), v2 = new Float32Array(keep.length * size);
  keep.forEach((idx, o) => { t2[o] = times[idx]; for (let k = 0; k < size; k++) v2[o * size + k] = vals[idx * size + k]; });
  return [t2, v2];
}

function toB64(buf) {
  let s = '';
  const b = new Uint8Array(buf);
  for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode.apply(null, b.subarray(i, i + 0x8000));
  return btoa(s);
}
function exportGLB(root, animations = []) {
  return new Promise((res, rej) => new GLTFExporter().parse(root, (r) => res(toB64(r)), rej, { binary: true, onlyVisible: false, animations }));
}

window.exportAvatar = async (rel) => {
  const obj = await loader().loadAsync('http://local/dl/' + rel);
  obj.animations = [];
  let mesh = null;
  const drop = [];
  obj.traverse((o) => {
    if (o.isSkinnedMesh) mesh = mesh || o;
    else if (o.isLight || (o.isMesh && !o.isSkinnedMesh)) drop.push(o);
  });
  drop.forEach((o) => o.parent.remove(o));
  for (const c of [...obj.children]) if (!c.isBone && !c.isSkinnedMesh && c.name !== 'Bip01') obj.remove(c);
  const g = mesh.geometry;
  const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
  const kind = mats.map((m) => (/opacity/i.test(m.name) ? 'opacity' : /head/i.test(m.name) ? 'head' : 'body'));
  const uv = g.attributes.uv;
  const info = { verts: uv.count, ranges: {} };
  const groups = g.groups.length ? g.groups : [{ start: 0, count: g.index ? g.index.count : uv.count, materialIndex: 0 }];
  if (g.index) throw new Error('expected non-indexed FBX geometry');
  for (const gr of groups) {
    const k = kind[gr.materialIndex] || 'body';
    const [x0, y0, w, h] = REGION[k];
    const r = (info.ranges[k] = info.ranges[k] || [9, 9, -9, -9]);
    for (let i = gr.start; i < gr.start + gr.count; i++) {
      const u = uv.getX(i), v = uv.getY(i);
      r[0] = Math.min(r[0], u); r[1] = Math.min(r[1], v); r[2] = Math.max(r[2], u); r[3] = Math.max(r[3], v);
      const uu = Math.min(1, Math.max(0, u)), vv = Math.min(1, Math.max(0, v));
      uv.setXY(i, x0 + uu * w, y0 + (1 - vv) * h);
    }
  }
  g.clearGroups();
  g.deleteAttribute('color');
  mesh.material = new THREE.MeshStandardMaterial({ name: 'avatar' });
  // skin weights: keep the 4 strongest, renormalise
  const sw = g.attributes.skinWeight;
  for (let i = 0; i < sw.count; i++) {
    const s = sw.getX(i) + sw.getY(i) + sw.getZ(i) + sw.getW(i);
    if (s > 0) sw.setXYZW(i, sw.getX(i) / s, sw.getY(i) / s, sw.getZ(i) / s, sw.getW(i) / s);
  }
  const box = new THREE.Box3().setFromObject(obj);
  obj.scale.setScalar(0.01);
  obj.name = 'avatar';
  let hip = 0;
  obj.traverse((o) => { if (o.name === 'Bip01') hip = o.position.y; });
  info.height = +(box.max.y / 100).toFixed(3);
  info.hip = +(hip / 100).toFixed(3);
  info.tris = uv.count / 3;
  info.glb = await exportGLB(obj);
  return info;
};

// Builds a bone-only skeleton (from an avatar file) and exports the given
// animation files as named clips on it.
window.exportAnims = async (skeletonRel, list) => {
  const skel = await loader().loadAsync('http://local/dl/' + skeletonRel);
  const root = new THREE.Group();
  root.name = 'avatar';
  let bip = null;
  skel.traverse((o) => { if (o.name === 'Bip01' && o.isBone) bip = bip || o; });
  root.add(bip);
  const clips = [];
  const meta = {};
  for (const it of list) {
    const obj = await loader().loadAsync('http://local/dl/' + it.file);
    const src = obj.animations[0];
    const fps = it.fps || 15;
    let dur = Math.min(src.duration, it.maxDur || 12);
    const tracks = [];
    let speed = 0;
    for (const t of src.tracks) {
      const [node, prop] = t.name.split('.');
      if (!node.startsWith('Bip01') || node === 'Bip01_Footsteps' || FACE.test(node)) continue;
      if (prop === 'scale') continue;
      if (prop === 'position' && node !== 'Bip01') continue;
      // resample at a fixed rate over [0, dur]
      const n = Math.max(2, Math.round(dur * fps) + 1);
      const times = new Float32Array(n);
      const size = t.getValueSize();
      const vals = new Float32Array(n * size);
      const interp = t.createInterpolant(new Float32Array(size));
      for (let i = 0; i < n; i++) {
        const tt = (i / (n - 1)) * dur;
        times[i] = tt;
        const r = interp.evaluate(tt);
        for (let k = 0; k < size; k++) vals[i * size + k] = r[k];
      }
      if (prop === 'position') {
        // remove forward travel (root motion) but keep the bob
        const dx = vals[(n - 1) * 3] - vals[0], dz = vals[(n - 1) * 3 + 2] - vals[2];
        speed = Math.hypot(dx, dz) / 100 / dur;
        const x0 = vals[0], z0 = vals[2];
        for (let i = 0; i < n; i++) {
          const f = i / (n - 1);
          vals[i * 3] -= x0 + dx * f;
          vals[i * 3 + 2] -= z0 + dz * f;
        }
        const [t2, v2] = reduceKeys(times, vals, 3, 0.35);
        tracks.push(new THREE.VectorKeyframeTrack(t.name, t2, v2));
      } else {
        // keep quaternions continuous
        for (let i = 1; i < n; i++) {
          const a = (i - 1) * 4, b = i * 4;
          if (vals[a] * vals[b] + vals[a + 1] * vals[b + 1] + vals[a + 2] * vals[b + 2] + vals[a + 3] * vals[b + 3] < 0) for (let k = 0; k < 4; k++) vals[b + k] = -vals[b + k];
        }
        const fingers = /Finger/.test(node);
        const [t2, v2] = reduceKeys(times, vals, 4, fingers ? 0.02 : 0.0025);
        tracks.push(new THREE.QuaternionKeyframeTrack(t.name, t2, v2));
      }
    }
    const clip = new THREE.AnimationClip(it.name, dur, tracks);
    clip.optimize();
    clips.push(clip);
    meta[it.name] = { dur: +dur.toFixed(3), speed: +speed.toFixed(3) };
  }
  return { glb: await exportGLB(root, clips), meta };
};
window.ready = true;
