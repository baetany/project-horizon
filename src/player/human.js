// Procedural humanoid characters. Every person (player, friends, citizens) is
// drawn by one CrowdRenderer: each body part is an InstancedMesh, so a whole
// crowd costs ~11 draw calls. Animation is procedural (walk/run cycles,
// jumping, sitting, waving, falling) driven by speed and state.
import * as THREE from 'three';
import { rng } from '../utils/math.js';

const SKINS = ['#f1c9a5', '#e0ac87', '#c68a62', '#a86b45', '#7a4a2c', '#5a3622', '#f5d6bd', '#d9a074'];
const HAIRS = ['#1d1510', '#3a2416', '#5a3a1e', '#8a5a2a', '#c9a060', '#e8d6a0', '#6a6a6a', '#b23a2a', '#2a2a40'];
const SHIRTS = ['#e94f4f', '#2f6fd6', '#f2f2ee', '#1f1f24', '#36b37e', '#f2b13b', '#8a5ad6', '#ef7fb0', '#3fc6e0', '#6b7a8a', '#c86a3a', '#2a4a6a', '#e0d0b0'];
const PANTS = ['#2a3a5a', '#1f1f24', '#6b5a48', '#3a4a3a', '#8a8a92', '#c8b8a0', '#4a3a6a', '#e8e4dc'];
const SHOES = ['#f2f2ee', '#1f1f24', '#6a4a2a', '#c8452f', '#3a5aa0'];

function capsule(r, len) {
  const g = new THREE.CapsuleGeometry(r, len, 3, 8);
  g.translate(0, -len / 2, 0); // pivot at top
  return g;
}
function boxG(w, h, d, py = 0) { const g = new THREE.BoxGeometry(w, h, d); g.translate(0, py, 0); return g; }

const PARTS = {
  pelvis: () => boxG(0.34, 0.2, 0.21, 0.0),
  torso: () => { const g = new THREE.CapsuleGeometry(0.17, 0.24, 4, 10); g.scale(1.15, 1, 0.68); g.translate(0, 0.27, 0); return g; },
  head: () => { const g = new THREE.SphereGeometry(0.118, 14, 10); g.scale(0.92, 1.08, 1.0); g.translate(0, 0.13, 0); return g; },
  hairShort: () => { const g = new THREE.SphereGeometry(0.127, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.55); g.scale(0.95, 1.05, 1.05); g.translate(0, 0.15, -0.008); return g; },
  hairLong: () => {
    const a = new THREE.SphereGeometry(0.13, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.6); a.scale(0.96, 1.08, 1.08); a.translate(0, 0.15, -0.01);
    const b = new THREE.BoxGeometry(0.24, 0.3, 0.09); b.translate(0, 0.03, -0.085);
    return mergeGeos([a, b]);
  },
  uarm: () => capsule(0.052, 0.22),
  farm: () => capsule(0.046, 0.2),
  hand: () => { const g = new THREE.SphereGeometry(0.052, 8, 6); g.scale(0.8, 1.1, 0.6); g.translate(0, -0.04, 0); return g; },
  thigh: () => capsule(0.074, 0.34),
  shin: () => capsule(0.058, 0.36),
  foot: () => boxG(0.1, 0.08, 0.25, -0.04).translate(0, 0, 0.05),
};

function mergeGeos(list) {
  const pos = [], nor = [];
  for (const g0 of list) {
    const g = g0.index ? g0.toNonIndexed() : g0;
    pos.push(...g.attributes.position.array); nor.push(...g.attributes.normal.array);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  return g;
}

// Appearance + animation state for one person.
export class Human {
  constructor(seed = 1, opts = {}) {
    const R = rng(seed * 7919 + 13);
    this.skin = new THREE.Color(opts.skin || R.pick(SKINS));
    this.hair = new THREE.Color(opts.hair || R.pick(HAIRS));
    this.shirt = new THREE.Color(opts.shirt || R.pick(SHIRTS));
    this.pants = new THREE.Color(opts.pants || R.pick(PANTS));
    this.shoes = new THREE.Color(opts.shoes || R.pick(SHOES));
    this.longSleeve = opts.longSleeve ?? R.chance(0.35);
    this.hairStyle = opts.hairStyle ?? (R.chance(0.45) ? 'long' : R.chance(0.85) ? 'short' : 'none');
    this.height = opts.height || R.range(0.92, 1.08);
    this.build = opts.build || R.range(0.9, 1.12);
    this.seed = seed;
    this.sex = opts.sex || (R.chance(0.5) ? 'f' : 'm');
    this.avatar = opts.avatar || null; // fixed realistic body id (player, friends, story cast)
    this.role = opts.role || null;     // casting pool for citizens (see people/avatars.js)
    this.priority = opts.priority || 0;
    this.x = 0; this.y = 0; this.z = 0; this.yaw = 0;
    this.speed = 0;         // ground speed (m/s), drives the gait
    this.phase = R() * 10;
    this.state = 'idle';    // idle, walk, run, jump, fall, sit, wave, phone, swim, down
    this.stateT = 0;
    this.lean = 0;          // forward lean from acceleration
    this.airT = 0;
    this.fallDir = 0;
    this.visible = true;
    this.lookYaw = 0;
  }
  setColors(o) {
    for (const k of ['skin', 'hair', 'shirt', 'pants', 'shoes']) if (o[k]) this[k].set(o[k]);
    if (o.hairStyle) this.hairStyle = o.hairStyle;
    if (o.longSleeve !== undefined) this.longSleeve = o.longSleeve;
  }
}
export const PALETTES = { SKINS, HAIRS, SHIRTS, PANTS, SHOES };

const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _v = new THREE.Vector3(), _s = new THREE.Vector3(1, 1, 1);
const tmp = [];
for (let i = 0; i < 8; i++) tmp.push(new THREE.Matrix4());

function local(x, y, z, rx, ry, rz, out) {
  _e.set(rx, ry, rz, 'YXZ');
  _q.setFromEuler(_e);
  _v.set(x, y, z);
  return out.compose(_v, _q, _s);
}

export class CrowdRenderer {
  constructor(scene, capacity = 160) {
    this.capacity = capacity;
    this.meshes = {};
    this.mat = new THREE.MeshStandardMaterial({ roughness: 0.75, metalness: 0 });
    for (const [name, fn] of Object.entries(PARTS)) {
      const geo = fn();
      const count = ['uarm', 'farm', 'hand', 'thigh', 'shin', 'foot'].includes(name) ? capacity * 2 : capacity;
      const m = new THREE.InstancedMesh(geo, this.mat, count);
      m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      m.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(count * 3), 3);
      m.castShadow = true; m.receiveShadow = true;
      m.frustumCulled = false;
      m.count = 0;
      scene.add(m);
      this.meshes[name] = m;
    }
    this.n = {};
  }

  begin() { for (const k in this.meshes) this.n[k] = 0; }
  put(part, matrix, color) {
    const m = this.meshes[part];
    const i = this.n[part];
    if (i >= m.instanceMatrix.count) return;
    m.setMatrixAt(i, matrix);
    m.instanceColor.setXYZ(i, color.r, color.g, color.b);
    this.n[part] = i + 1;
  }
  end() {
    for (const k in this.meshes) {
      const m = this.meshes[k];
      m.count = this.n[k];
      m.instanceMatrix.needsUpdate = true;
      m.instanceColor.needsUpdate = true;
    }
  }

  // Compute the pose and emit all parts for one human.
  draw(h, t, detail = 1) {
    if (!h.visible) return;
    const st0 = h.state;
    const st = st0 === 'lie' ? 'down' : st0 === 'talk' || st0 === 'listen' || st0 === 'cheer' || st0 === 'clap' || st0 === 'photo' || st0 === 'drink' || st0 === 'laugh' || st0 === 'shrug' ? 'idle' : st0 === 'sittable' || st0 === 'crouch' || st0 === 'ride' ? 'sit' : st0 === 'skydive' ? 'swim' : st0 === 'chute' || st0 === 'surrender' ? 'idle' : st0;
    const hs = h.height, bw = h.build;
    const sp = h.speed;
    const run = Math.min(1, Math.max(0, (sp - 2.2) / 3));
    const walk = Math.min(1, sp / 1.2);
    const ph = h.phase;
    const sinP = Math.sin(ph), cosP = Math.cos(ph);
    let hipY = 0.92, bob = 0, lean = h.lean * 0.5 + run * 0.22 + walk * 0.04, twist = 0, roll = 0;
    let thL = 0, thR = 0, knL = 0, knR = 0, shL = 0, shR = 0, elL = 0.15, elR = 0.15, abL = 0.08, abR = 0.08;
    let headPitch = 0, headYaw = h.lookYaw || 0, rootPitch = 0, rootRoll = 0, rootDrop = 0;
    if (st === 'walk' || st === 'run' || (st === 'idle' && sp > 0.15)) {
      const A = 0.42 + run * 0.5, K = 0.55 + run * 0.9;
      thL = sinP * A; thR = -sinP * A;
      knL = Math.max(0, -Math.sin(ph - 0.6)) * K + 0.05; knR = Math.max(0, Math.sin(ph - 0.6)) * K + 0.05;
      shL = sinP * (0.35 + run * 0.55); shR = -sinP * (0.35 + run * 0.55);
      elL = elR = 0.25 + run * 1.1;
      bob = Math.abs(cosP) * (0.025 + run * 0.05) - 0.02;
      twist = sinP * 0.12 * (0.5 + run);
      roll = cosP * 0.03;
    } else if (st === 'idle') {
      const br = Math.sin(t * 1.6 + ph) * 0.012;
      bob = br; shL = 0.05 + br; shR = 0.05 - br; abL = 0.12; abR = 0.12;
      headYaw += Math.sin(t * 0.4 + ph) * 0.25;
    } else if (st === 'jump') {
      thL = -0.5; thR = 0.3; knL = 1.2; knR = 0.6; shL = -0.6; shR = -0.4; abL = abR = 0.6; elL = elR = 0.6;
    } else if (st === 'sit') {
      hipY = 0.5; thL = thR = 1.45; knL = knR = 1.5; shL = shR = -0.4; elL = elR = 1.0; lean = -0.05;
    } else if (st === 'wave') {
      shR = -2.6; abR = 0.25; elR = 0.4 + Math.sin(t * 9) * 0.35; shL = 0.05; abL = 0.1;
      headPitch = -0.1;
    } else if (st === 'phone') {
      shR = -1.0; elR = 2.2; abR = 0.25; headPitch = 0.25;
      if (sp > 0.2) { const A = 0.4; thL = sinP * A; thR = -sinP * A; knL = Math.max(0, -Math.sin(ph - 0.6)) * 0.55; knR = Math.max(0, Math.sin(ph - 0.6)) * 0.55; shL = sinP * 0.3; }
    } else if (st === 'swim') {
      hipY = 0.1; rootPitch = 1.25; shL = -2.6 + Math.sin(t * 4) * 0.8; shR = -2.6 - Math.sin(t * 4) * 0.8; thL = Math.sin(t * 6) * 0.3; thR = -thL; elL = elR = 0.2;
    } else if (st === 'fall' || st === 'down') {
      const k = st === 'down' ? 1 : Math.min(1, h.stateT / 0.45);
      rootPitch = -k * 1.45; rootDrop = k * 0.0;
      shL = -k * 2.2; shR = -k * 1.8; abL = abR = 0.5 * k; thL = 0.3 * k; thR = -0.2 * k; knL = 0.4 * k; knR = 0.2 * k;
      hipY = 0.92 - k * 0.78;
    } else if (st === 'getup') {
      const k = 1 - Math.min(1, h.stateT / 0.8);
      rootPitch = -k * 1.45; hipY = 0.92 - k * 0.78; knL = knR = 0.8 * k; thL = thR = 0.6 * k;
    } else if (st === 'dance') {
      bob = Math.abs(Math.sin(t * 6)) * 0.06; shL = -1.6 + Math.sin(t * 6) * 0.6; shR = -1.6 - Math.sin(t * 6) * 0.6; abL = abR = 0.4;
      thL = Math.sin(t * 6) * 0.25; thR = -thL; twist = Math.sin(t * 3) * 0.3;
    }
    // Root transform
    const root = tmp[0];
    _e.set(rootPitch, h.yaw, rootRoll, 'YXZ'); _q.setFromEuler(_e);
    root.compose(_v.set(h.x, h.y - rootDrop, h.z), _q, _s.set(hs, hs, hs));
    _s.set(1, 1, 1);
    // Pelvis
    const pelvis = tmp[1].multiplyMatrices(root, local(0, hipY + bob, 0, 0, twist * 0.4, roll, tmp[7]));
    this.put('pelvis', _scale(pelvis, bw, 1, 1), h.pants);
    // Torso
    const torso = tmp[2].multiplyMatrices(pelvis, local(0, 0.08, 0, lean, -twist, -roll * 0.5, tmp[7]));
    this.put('torso', _scale(torso, bw, 1, 1), h.shirt);
    // Head
    const head = tmp[3].multiplyMatrices(torso, local(0, 0.55, 0.0, headPitch - lean * 0.5, headYaw, 0, tmp[7]));
    this.put('head', head, h.skin);
    if (h.hairStyle === 'long') this.put('hairLong', head, h.hair);
    else if (h.hairStyle === 'short') this.put('hairShort', head, h.hair);
    if (detail < 0.5) {
      // simplified: legs and arms as straight pieces
    }
    // Arms
    for (const side of [-1, 1]) {
      const sh = side < 0 ? shL : shR, ab = side < 0 ? abL : abR, el = side < 0 ? elL : elR;
      const ua = tmp[4].multiplyMatrices(torso, local(side * 0.215 * bw, 0.47, 0, sh, 0, side * ab, tmp[7]));
      this.put('uarm', ua, h.shirt);
      const fa = tmp[5].multiplyMatrices(ua, local(0, -0.27, 0, -el, 0, 0, tmp[7]));
      this.put('farm', fa, h.longSleeve ? h.shirt : h.skin);
      const hand = tmp[6].multiplyMatrices(fa, local(0, -0.25, 0, 0, 0, 0, tmp[7]));
      this.put('hand', hand, h.skin);
    }
    // Legs
    for (const side of [-1, 1]) {
      const th = side < 0 ? thL : thR, kn = side < 0 ? knL : knR;
      const thigh = tmp[4].multiplyMatrices(pelvis, local(side * 0.095 * bw, -0.05, 0, -th, 0, side * 0.03, tmp[7]));
      this.put('thigh', thigh, h.pants);
      const shin = tmp[5].multiplyMatrices(thigh, local(0, -0.42, 0, kn, 0, 0, tmp[7]));
      this.put('shin', shin, h.pants);
      const foot = tmp[6].multiplyMatrices(shin, local(0, -0.43, 0, -kn * 0.6 + th * 0.3, 0, 0, tmp[7]));
      this.put('foot', foot, h.shoes);
    }
  }
}

const _sm = new THREE.Matrix4();
function _scale(m, sx, sy, sz) { return _sm.copy(m).scale(_v.set(sx, sy, sz)); }

// Advance gait phase by distance travelled (keeps feet from sliding).
export function advanceGait(h, dt) {
  const stride = h.speed > 2.5 ? 2.1 : 1.25;
  h.phase += (h.speed * dt / stride) * Math.PI * 2 * 0.5 * (h.speed > 2.5 ? 1.15 : 1.0);
  h.stateT += dt;
}
