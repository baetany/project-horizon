// Realistic people. Skinned, motion-captured characters (converted from the
// MIT-licensed Microsoft Rocketbox library by tools/humans/convert.mjs) are
// streamed in the background. PeopleRenderer gives the nearest people a real
// skinned body with blended animations and draws everybody else with the cheap
// instanced CrowdRenderer, so a busy street stays affordable on a laptop.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { clone as cloneSkinned } from 'three/addons/utils/SkeletonUtils.js';
import { buildWeaponMesh } from '../gameplay/weapons.js';

const _qa = new THREE.Quaternion(), _qb = new THREE.Quaternion(), _qp = new THREE.Quaternion();
const _va = new THREE.Vector3(), _vb = new THREE.Vector3(), _vc = new THREE.Vector3(), _vd = new THREE.Vector3();
const _aim = new THREE.Vector3(), _chest = new THREE.Vector3(), _tR = new THREE.Vector3(), _tL = new THREE.Vector3();
const _right = new THREE.Vector3(), _pole = new THREE.Vector3(), _up = new THREE.Vector3(0, 1, 0), _m4 = new THREE.Matrix4();
const _vp = new THREE.Vector3(), _ax = new THREE.Vector3();
import { log } from '../core/log.js';

const BASE = 'assets/people/';

// Who appears where. Every id exists in assets/people/manifest.json.
export const POOLS = {
  casual: {
    f: ['f_casual1', 'f_casual2', 'f_casual3', 'f_casual4', 'f_casual5', 'f_casual6', 'f_casual7', 'f_party2'],
    m: ['m_casual1', 'm_casual2', 'm_casual3', 'm_casual4', 'm_casual5', 'm_casual6', 'm_casual7', 'm_casual8'],
  },
  business: { f: ['f_business1', 'f_business2', 'f_casual4'], m: ['m_business1', 'm_business2', 'm_casual4'] },
  beach: { f: ['f_swim', 'f_swim', 'f_party1', 'f_casual5', 'f_sport'], m: ['m_swim', 'm_swim', 'm_casual1', 'm_sport', 'm_casual7'] },
  sport: { f: ['f_sport', 'f_casual7'], m: ['m_sport', 'm_casual1'] },
  work: { f: ['f_mechanic', 'f_casual6'], m: ['m_delivery', 'm_casual2', 'm_casual5'] },
  family: { f: ['f_casual1', 'f_casual3', 'f_child', 'f_casual2'], m: ['m_casual3', 'm_elder', 'm_child', 'm_casual6'] },
};

// Looks the player can wear (style shop / character select).
export const LOOKS = [
  { id: 'm_casual4', name: '라이언 (하늘색 셔츠)', price: 0 },
  { id: 'f_casual1', name: '에밀리 (핑크 셔츠)', price: 0 },
  { id: 'm_casual5', name: '대니얼 (검은 티셔츠)', price: 0 },
  { id: 'f_casual3', name: '소피아 (분홍 블라우스)', price: 0 },
  { id: 'm_casual6', name: '마커스 (데님 재킷)', price: 600 },
  { id: 'f_party1', name: '클로이 (나시와 반바지)', price: 600 },
  { id: 'm_casual8', name: '케빈 (트랙 재킷)', price: 800 },
  { id: 'f_casual7', name: '나디아 (민트 티셔츠)', price: 800 },
  { id: 'm_casual3', name: '루카스 (빨간 니트)', price: 900 },
  { id: 'f_party2', name: '마리솔 (파티룩)', price: 1200 },
  { id: 'm_sport', name: '조던 (러닝 셔츠)', price: 1200 },
  { id: 'f_sport', name: '하루 (운동복)', price: 1200 },
  { id: 'm_business2', name: '에단 (네이비 정장)', price: 3000 },
  { id: 'f_business1', name: '그레이스 (블랙 정장)', price: 3000 },
  { id: 'm_swim', name: '노아 (수영복)', price: 500 },
  { id: 'f_swim', name: '릴리 (비키니)', price: 500 },
];

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);

export class AvatarLibrary {
  constructor() {
    this.loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
    this.manifest = null;
    this.templates = new Map();
    this.pending = new Map();
    this.queue = [];
    this.busy = 0;
    this.clips = { f: null, m: null };
    this.animHip = { f: 92, m: 92 };
    this.sitHip = { f: 50, m: 50 };
    this.ready = false;
    this.failed = false;
    this.loaded = 0;
    this.urls = null;
  }

  async start(priority = []) {
    try {
      const res = await fetch(BASE + 'manifest.json');
      if (!res.ok) throw new Error('manifest ' + res.status);
      this.manifest = await res.json();
      // hosted builds keep the models as separate assets; urls.json maps file name to url
      try { const u = await fetch(BASE + 'urls.json'); if (u.ok) this.urls = await u.json(); } catch (e) { /* local build */ }
      const [af, am] = await Promise.all(['f', 'm'].map((s) => this.loader.loadAsync(this.url('anim_' + s + '.glb'))));
      this.setClips('f', af.animations);
      this.setClips('m', am.animations);
      for (const id of priority) this.request(id, true);
      this.ready = true;
      for (const id of Object.keys(this.manifest.avatars)) this.request(id);
      log.info('people library ready', { avatars: Object.keys(this.manifest.avatars).length });
    } catch (e) {
      this.failed = true;
      log.warn('realistic people unavailable, using simple bodies', e);
    }
  }

  setClips(sex, list) {
    const map = new Map();
    for (const c of list) map.set(c.name, c);
    this.clips[sex] = map;
    const idle = map.get('idle');
    const t = idle && idle.tracks.find((k) => k.name === 'Bip01.position');
    if (t) { let s = 0; for (let i = 1; i < t.values.length; i += 3) s += t.values[i]; this.animHip[sex] = s / (t.values.length / 3); }
    // pelvis height when seated (riders sit on the saddle with this pose)
    const sit = map.get('sit'), ts = sit && sit.tracks.find((k) => k.name === 'Bip01.position');
    if (ts) { let s = 0; for (let i = 1; i < ts.values.length; i += 3) s += ts.values[i]; this.sitHip[sex] = s / (ts.values.length / 3); }
  }

  url(file) { return (this.urls && this.urls[file]) || BASE + file; }

  has(id) { return !!(this.manifest && this.manifest.avatars[id]); }

  // queue a download; urgent ones jump the queue
  request(id, urgent = false) {
    if (!this.has(id) || this.templates.has(id) || this.pending.has(id)) return;
    const job = { id };
    this.pending.set(id, job);
    if (urgent) this.queue.unshift(job); else this.queue.push(job);
    this.pump();
  }

  pump() {
    while (this.busy < 2 && this.queue.length) {
      const job = this.queue.shift();
      this.busy++;
      const info = this.manifest.avatars[job.id];
      this.loader.loadAsync(this.url(info.file)).then((gltf) => {
        this.templates.set(job.id, this.makeTemplate(job.id, info, gltf));
        this.loaded++;
      }).catch((e) => log.warn('avatar failed ' + job.id, e)).finally(() => {
        this.busy--; this.pending.delete(job.id); this.pump();
      });
    }
  }

  makeTemplate(id, info, gltf) {
    const scene = gltf.scene;
    let mesh = null;
    scene.traverse((o) => {
      if (o.isSkinnedMesh) {
        mesh = mesh || o;
        o.castShadow = true;
        o.receiveShadow = false;
        const m = o.material;
        m.envMapIntensity = 0.7;
        m.alphaTest = 0.45;
        m.transparent = false;
        if (m.map) m.map.anisotropy = 4;
      }
    });
    if (mesh) {
      mesh.geometry.computeBoundingSphere();
      mesh.geometry.boundingSphere.radius *= 1.35;
    }
    return { id, sex: info.sex, hip: info.hip, height: info.height, scene, clips: null };
  }

  get(id) {
    const t = this.templates.get(id);
    if (!t) this.request(id, true);
    return t || null;
  }

  // Animation clips for one body. The hip height track is scaled to the
  // body's own proportions so short and tall people both touch the ground.
  clipsFor(tpl) {
    if (tpl.clips) return tpl.clips;
    const base = this.clips[tpl.sex] || this.clips.f;
    const ratio = (tpl.hip * 100) / this.animHip[tpl.sex];
    const out = new Map();
    for (const [name, c] of base) {
      if (Math.abs(ratio - 1) < 0.012) { out.set(name, c); continue; }
      const tracks = c.tracks.map((t) => {
        if (t.name !== 'Bip01.position') return t;
        const v = t.values.slice();
        for (let i = 0; i < v.length; i++) v[i] *= ratio;
        return new THREE.VectorKeyframeTrack(t.name, t.times, v);
      });
      out.set(name, new THREE.AnimationClip(name, c.duration, tracks));
    }
    tpl.clips = out;
    return out;
  }

  clipSpeed(sex, name) { return this.manifest?.clips?.[sex]?.[name]?.speed || 1; }

  // Pick a body for a citizen: sticky, from the role's pool, among loaded ones.
  pickFor(h) {
    if (h.avatar) return h.avatar;
    if (h._av) return h._av;
    const pool = POOLS[h.role] || POOLS.casual;
    const sexes = pool.f && pool.m ? [h.sex || 'f', h.sex === 'f' ? 'm' : 'f'] : pool.f ? ['f'] : ['m'];
    for (const s of sexes) {
      const list = pool[s];
      if (!list) continue;
      const start = Math.abs(h.seed | 0) % list.length;
      for (let k = 0; k < list.length; k++) {
        const id = list[(start + k) % list.length];
        if (this.templates.has(id)) return (h._av = id);
        this.request(id);
      }
    }
    return null;
  }
}

// --------------------------------------------------------------------------
const LOCO = ['walk', 'walkfast', 'jog', 'run'];

export class PeopleRenderer {
  constructor(game, crowd, lib) {
    this.g = game;
    this.crowd = crowd;
    this.lib = lib;
    this.req = [];
    this.inst = new Map();
    this.pool = new Map();
    this.count = 0;
    this.frame = 0;
    this.t = 0; this.lastT = 0;
    this.max = 24; this.radius = 60; this.shadowDist = 30;
    this.root = new THREE.Group();
    this.root.name = 'people';
    game.scene.add(this.root);
  }

  setQuality(q) {
    this.max = q.people ?? 24;
    this.radius = q.peopleDist ?? 60;
    this.shadowDist = q.shadows ? (q.peopleShadow ?? 30) : 0;
  }

  begin() { this.req.length = 0; }

  draw(h, t, detail = 1) {
    this.t = t;
    if (h && h.visible) { this.req.push(h); h._detail = detail; }
  }

  end() {
    const dt = clamp(this.t - this.lastT, 0, 0.1);
    this.lastT = this.t;
    this.frame++;
    const cam = this.g.camera.position;
    const lib = this.lib;
    const R2 = this.radius * this.radius;
    const list = this.req;
    for (const h of list) {
      const dx = h.x - cam.x, dy = h.y - cam.y, dz = h.z - cam.z;
      h._d2 = dx * dx + dy * dy + dz * dz;
      h._score = h._d2 * (this.inst.has(h) ? 0.75 : 1) - (h.priority || 0) * 1e7;
    }
    list.sort((a, b) => a._score - b._score);
    this.crowd.begin();
    let used = 0, made = 0;
    for (const h of list) {
      let inst = this.inst.get(h);
      let want = lib.ready && used < this.max && (h._d2 < R2 || h.priority > 0);
      if (want && inst && inst.id !== lib.pickFor(h)) { this.release(h, inst); inst = null; }
      if (want && !inst) {
        const id = lib.pickFor(h);
        const tpl = id && lib.get(id);
        if (tpl && (made < 2 || h.priority)) { inst = this.acquire(h, tpl); made++; } else want = false;
      }
      if (want && inst) {
        used++;
        inst.frame = this.frame;
        this.pose(inst, h, dt);
      } else {
        if (inst) this.release(h, inst);
        this.crowd.draw(h, this.t, h._detail ?? 1);
      }
    }
    for (const [h, inst] of this.inst) if (inst.frame !== this.frame) this.release(h, inst);
    this.crowd.end();
    this.active = used;
  }

  acquire(h, tpl) {
    let pool = this.pool.get(tpl.id);
    let inst = pool && pool.pop();
    if (!inst) inst = this.create(tpl);
    inst.holder.visible = true;
    inst.mixer.stopAllAction();
    inst.cur = null; inst.curName = ''; inst.acc = 0.2; inst.slot = (Math.random() * 3) | 0;
    this.inst.set(h, inst);
    return inst;
  }

  release(h, inst) {
    this.inst.delete(h);
    inst.holder.visible = false;
    if (inst.wpn) { this.root.remove(inst.wpn.obj); inst.wpn = null; }
    let pool = this.pool.get(inst.id);
    if (!pool) this.pool.set(inst.id, (pool = []));
    pool.push(inst);
    // keep memory bounded: drop spare bodies when too many are parked
    if (this.count > this.max * 2 + 8 && pool.length > 1) {
      const old = pool.shift();
      old.mixer.stopAllAction();
      this.root.remove(old.holder);
      old.mesh?.skeleton?.dispose?.();
      this.count--;
    }
  }

  create(tpl) {
    const model = cloneSkinned(tpl.scene);
    let mesh = null;
    model.traverse((o) => { if (o.isSkinnedMesh) mesh = o; });
    const holder = new THREE.Object3D();
    const tilt = new THREE.Object3D();
    holder.add(tilt);
    tilt.add(model);
    model.position.y = -tpl.hip;
    tilt.position.y = tpl.hip;
    this.root.add(holder);
    this.count++;
    const inst = { id: tpl.id, tpl, sex: tpl.sex, holder, tilt, model, mesh, mixer: new THREE.AnimationMixer(model), actions: new Map(), clips: this.lib.clipsFor(tpl), cur: null, curName: '', acc: 0, frame: 0, slot: 0 };
    return inst;
  }

  action(inst, name) {
    let a = inst.actions.get(name);
    if (!a) {
      const clip = inst.clips.get(name) || inst.clips.get('idle');
      a = inst.mixer.clipAction(clip);
      inst.actions.set(name, a);
    }
    return a;
  }

  play(inst, name, rate = 1, fade = 0.25, freezeAt = -1) {
    const a = this.action(inst, name);
    if (inst.curName !== name) {
      const prev = inst.cur;
      a.reset();
      a.enabled = true;
      a.setEffectiveWeight(1);
      if (freezeAt >= 0) a.time = freezeAt * a.getClip().duration;
      else if (prev && LOCO.includes(name) && LOCO.includes(inst.curName)) {
        // keep the stride phase when switching between gaits
        a.time = (prev.time / prev.getClip().duration) * a.getClip().duration;
      } else if (!prev) a.time = Math.random() * a.getClip().duration;
      a.play();
      if (prev) prev.crossFadeTo(a, fade, false);
      inst.cur = a; inst.curName = name;
    }
    a.timeScale = freezeAt >= 0 ? 0 : rate;
  }

  pose(inst, h, dt) {
    const lib = this.lib;
    inst.holder.position.set(h.x, h.y, h.z);
    inst.holder.rotation.y = h.yaw;
    const sex = inst.sex;
    const hip = inst.tpl.hip;
    const sp = h.speed || 0;
    const st = h.state;
    let pitch = 0, hipY = hip, roll = 0;
    const loco = () => {
      if (sp < 0.15) return this.play(inst, h.idleClip || (h.priority ? 'idle' : ['idle', 'idle2', 'wait'][Math.abs(h.seed | 0) % 3]), 1);
      const name = sp < 1.32 ? 'walk' : sp < 2.0 ? 'walkfast' : sp < 4.2 ? 'jog' : 'run';
      this.play(inst, name, clamp(sp / lib.clipSpeed(sex, name), 0.55, 1.7), 0.3);
    };
    switch (st) {
      case 'walk': case 'run': case 'idle': loco(); break;
      case 'jump': this.play(inst, 'run', 0, 0.15, 0.3); break;
      case 'swim': this.play(inst, 'jog', 0.55); pitch = 1.3; hipY = 0.08; break;
      case 'skydive': this.play(inst, 'cheer', 0, 0.3, 0.45); pitch = 1.4; break; // belly down, arms out
      case 'surrender': this.play(inst, 'cheer', 0, 0.25, 0.45); break; // hands up
      case 'chute': this.play(inst, 'cheer', 0, 0.3, 0.45); roll = h.roll || 0; break; // hanging, hands on the toggles
      case 'lie': this.play(inst, 'idle', 0, 0.2, 0.1); pitch = -Math.PI / 2; hipY = 0.13; break;
      case 'fall': case 'down': {
        const k = st === 'down' ? 1 : Math.min(1, h.stateT / 0.45);
        this.play(inst, 'idle', 0, 0.2, 0.2); pitch = -1.5 * k; hipY = hip - k * (hip - 0.14); break;
      }
      case 'stagger': {
        // rocked back by a punch: lean away and dip, then come back up
        const k = Math.sin(Math.PI * Math.min(1, (h.stateT || 0) / 0.42));
        this.play(inst, 'idle', 0, 0.12, 0.2); pitch = -0.34 * k * (h.staggerDir || 1); roll = (h.staggerSide || 0) * 0.16 * k; hipY = hip - 0.05 * k; break;
      }
      case 'getup': {
        const k = 1 - Math.min(1, h.stateT / 0.8);
        this.play(inst, 'crouch', 1, 0.3); pitch = -1.5 * k; hipY = hip - k * (hip - 0.14); break;
      }
      case 'call': this.play(inst, 'phone'); break; // on the phone to the police
      case 'phone': if (sp > 0.2) loco(); else this.play(inst, Math.abs(h.seed | 0) % 2 ? 'phone' : 'text'); break;
      case 'ride': {
        // h.x/y/z is the (leaned) saddle point. Pivot the body about a point above the
        // seated pelvis so the hips stay on the saddle while the body leans with the bike.
        this.play(inst, 'sit', 1, 0.25);
        const pd = hip - hip * (lib.sitHip[sex] || 50) / (lib.animHip[sex] || 92);
        const r = h.roll || 0, lat = -Math.sin(r) * pd;
        inst.holder.position.set(h.x + Math.cos(h.yaw) * lat, h.y + Math.cos(r) * pd - hip, h.z - Math.sin(h.yaw) * lat);
        pitch = h.ridePitch ?? 0.32; roll = r;
        break;
      }
      default:
        if (inst.clips.has(st)) this.play(inst, st, 1, 0.3); else loco();
    }
    inst.tilt.position.y = hipY;
    inst.tilt.rotation.order = 'ZYX'; // lean (z) applies after the forward bend (x)
    inst.tilt.rotation.x = pitch;
    inst.tilt.rotation.z = roll;
    if (inst.mesh) inst.mesh.castShadow = h._d2 < this.shadowDist * this.shadowDist;
    // far people animate at a lower rate
    inst.acc += dt;
    const every = h.priority || h._d2 < 400 ? 1 : h._d2 < 2500 ? 2 : 3;
    if ((this.frame + inst.slot) % every === 0 && inst.acc > 0) {
      inst.mixer.update(inst.acc);
      inst.acc = 0;
    }
    if (h.aim || h.punchT > 0 || h.guard || h.weapon || inst.wpn) this.arms(inst, h);
  }

  // ---------------------------------------------------------------- arms
  bonesOf(inst) {
    if (!inst.bones) {
      const B = {};
      inst.model.traverse((o) => { if (o.isBone) B[o.name] = o; });
      inst.bones = { rU: B.Bip01_R_UpperArm, rF: B.Bip01_R_Forearm, rH: B.Bip01_R_Hand, lU: B.Bip01_L_UpperArm, lF: B.Bip01_L_Forearm, lH: B.Bip01_L_Hand, chest: B.Bip01_Spine2 || B.Bip01_Spine1, neck: B.Bip01_Neck };
    }
    return inst.bones;
  }

  // Rotate `bone` (blend w) so that the direction to `child` points along dir (world).
  pointBone(bone, child, dir, w = 1) {
    bone.getWorldQuaternion(_qa);
    _va.copy(child.position).normalize().applyQuaternion(_qa);
    _qb.setFromUnitVectors(_va, dir).multiply(_qa);
    bone.parent.getWorldQuaternion(_qp).invert();
    _qb.premultiply(_qp);
    if (w >= 1) bone.quaternion.copy(_qb); else bone.quaternion.slerp(_qb, w);
    bone.updateMatrixWorld(true);
  }

  // Two-bone IK: upper arm + forearm reach `target`, elbow bends toward `pole`.
  reach(bU, bF, bH, target, pole, w = 1) {
    bU.getWorldPosition(_vb); bF.getWorldPosition(_vc); bH.getWorldPosition(_vd);
    const lu = _vb.distanceTo(_vc), lf = _vc.distanceTo(_vd);
    _va.subVectors(target, _vb);
    const d = Math.min(Math.max(_va.length(), 0.05), lu + lf - 0.002);
    _va.normalize();
    const cosA = Math.min(1, Math.max(-1, (lu * lu + d * d - lf * lf) / (2 * lu * d))), sinA = Math.sqrt(1 - cosA * cosA);
    const pd = pole.dot(_va);
    _vc.copy(pole).addScaledVector(_va, -pd).normalize();
    const elbowDir = _vd.copy(_va).multiplyScalar(cosA).addScaledVector(_vc, sinA).normalize();
    this.pointBone(bU, bF, elbowDir, w);
    bF.getWorldPosition(_vc);
    // not _va: pointBone uses _va as scratch, which would wipe the direction out
    _vb.subVectors(target, _vc).normalize();
    this.pointBone(bF, bH, _vb, w);
  }

  arms(inst, h) {
    const b = this.bonesOf(inst);
    if (!b.rU || !b.lU || !b.chest) return;
    inst.holder.updateMatrixWorld(true);
    const yaw = h.yaw;
    _right.set(-Math.cos(yaw), 0, Math.sin(yaw));
    const wid = h.weapon && h.weapon !== 'fist' ? h.weapon : null;
    const long = wid === 'rifle' || wid === 'shotgun' || wid === 'smg';
    if (h.aim && h.state !== 'down' && h.state !== 'swim') {
      _aim.set(h.aim.x, h.aim.y, h.aim.z).normalize();
      b.chest.getWorldPosition(_chest);
      _chest.y += 0.12;
      if (long) {
        _tR.copy(_chest).addScaledVector(_aim, 0.16).addScaledVector(_right, 0.13).addScaledVector(_up, 0.02);
        _tL.copy(_tR).addScaledVector(_aim, 0.3).addScaledVector(_right, -0.06).addScaledVector(_up, -0.03);
      } else if (wid) {
        _tR.copy(_chest).addScaledVector(_aim, 0.46).addScaledVector(_right, 0.05).addScaledVector(_up, 0.03);
        _tL.copy(_tR).addScaledVector(_right, -0.05).addScaledVector(_up, -0.04).addScaledVector(_aim, -0.02);
      } else {
        _tR.copy(_chest).addScaledVector(_aim, 0.5).addScaledVector(_right, 0.12);
        _tL.copy(_chest).addScaledVector(_aim, 0.3).addScaledVector(_right, -0.14);
      }
      _pole.copy(_right).multiplyScalar(0.6).addScaledVector(_up, -1).normalize();
      this.reach(b.rU, b.rF, b.rH, _tR, _pole, 1);
      _pole.copy(_right).multiplyScalar(-0.6).addScaledVector(_up, -1).normalize();
      this.reach(b.lU, b.lF, b.lH, _tL, _pole, 1);
    } else if (wid === 'bat' && h.punchT > 0) {
      const dur = h.punchDur || 0.4;
      const k = Math.sin(Math.PI * Math.min(1, Math.max(0, 1 - h.punchT / dur)));
      b.chest.getWorldPosition(_chest);
      _aim.set(Math.sin(yaw), 0, Math.cos(yaw));
      // horizontal swing: from the right side across the front
      const s = 1 - h.punchT / dur;
      _aim.applyAxisAngle(_up, 1.2 - s * 2.4);
      _tR.copy(_chest).addScaledVector(_aim, 0.62).addScaledVector(_up, 0.05);
      _pole.copy(_right).multiplyScalar(0.8).addScaledVector(_up, -0.6).normalize();
      this.reach(b.rU, b.rF, b.rH, _tR, _pole, k);
    } else if ((h.punchT > 0 || h.guard) && h.state !== 'down' && h.state !== 'fall' && h.state !== 'swim') {
      // bare fists: guard up by the chin, then a left jab, a straight right or a right hook
      b.chest.getWorldPosition(_chest);
      _aim.set(Math.sin(yaw), 0, Math.cos(yaw));
      const guard = h.guard ? 1 : 0;
      _tR.copy(_chest).addScaledVector(_aim, 0.24).addScaledVector(_right, 0.12).addScaledVector(_up, 0.15);
      _tL.copy(_chest).addScaledVector(_aim, 0.29).addScaledVector(_right, -0.11).addScaledVector(_up, 0.17);
      let wR = guard, wL = guard, poleR = 0.4, poleRUp = -1;
      if (h.punchT > 0) {
        const dur = h.punchDur || 0.4, s = clamp(1 - h.punchT / dur, 0, 1);
        // fast out, slower back
        const k = s < 0.4 ? Math.sin((s / 0.4) * Math.PI / 2) : Math.cos(((s - 0.4) / 0.6) * Math.PI / 2);
        const kind = h.punchKind || 'cross';
        if (kind === 'jab') {
          _vp.copy(_chest).addScaledVector(_aim, 0.7).addScaledVector(_right, -0.05).addScaledVector(_up, 0.2);
          _tL.lerp(_vp, k); wL = Math.max(wL, k);
        } else if (kind === 'hook') {
          // the fist comes round from the side on a flat arc
          _ax.copy(_aim).applyAxisAngle(_up, 1.15 - s * 1.5);
          _vp.copy(_chest).addScaledVector(_ax, 0.5).addScaledVector(_right, 0.04).addScaledVector(_up, 0.2);
          _tR.lerp(_vp, Math.min(1, k * 1.2)); wR = Math.max(wR, k); poleR = 1; poleRUp = -0.15;
        } else {
          _vp.copy(_chest).addScaledVector(_aim, 0.72).addScaledVector(_right, 0.03).addScaledVector(_up, 0.19);
          _tR.lerp(_vp, k); wR = Math.max(wR, k);
        }
      }
      if (wR > 0) {
        _pole.copy(_right).multiplyScalar(poleR).addScaledVector(_up, poleRUp).normalize();
        this.reach(b.rU, b.rF, b.rH, _tR, _pole, wR);
      }
      if (wL > 0) {
        _pole.copy(_right).multiplyScalar(-0.4).addScaledVector(_up, -1).normalize();
        this.reach(b.lU, b.lF, b.lH, _tL, _pole, wL);
      }
    }
    // weapon mesh in the right hand
    if (inst.wpn && inst.wpn.id !== wid) { this.root.remove(inst.wpn.obj); inst.wpn = null; }
    if (wid && !inst.wpn) {
      const obj = buildWeaponMesh(wid);
      if (obj) { this.root.add(obj); inst.wpn = { id: wid, obj }; }
    }
    if (inst.wpn) {
      const o = inst.wpn.obj;
      o.visible = inst.holder.visible;
      b.rH.getWorldPosition(_va);
      b.rH.getWorldQuaternion(_qa);
      _vb.set(1, 0, 0).applyQuaternion(_qa); // along the hand
      _vc.set(0, 1, 0).applyQuaternion(_qa);
      _va.addScaledVector(_vb, 0.075);
      o.position.copy(_va);
      if (h.aim && wid !== 'bat') {
        _vd.copy(_va).add(_aim);
        _m4.lookAt(_vd, _va, _up);
      } else {
        _vd.copy(_va).add(wid === 'bat' ? _vc.multiplyScalar(-1) : _vb);
        _m4.lookAt(_vd, _va, _up);
      }
      o.quaternion.setFromRotationMatrix(_m4);
      h.muzzle = h.muzzle || new THREE.Vector3();
      h.muzzle.copy(_va).addScaledVector(h.aim ? _aim : _vb, wid === 'pistol' ? 0.17 : 0.5);
    }
  }
}
