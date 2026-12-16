// Stunt jumps and driving effects.
// - Kicker ramps (layout STUNTS): leave a ramp fast enough and the game goes
//   into slow motion with a side camera; land far enough, upright and on dry
//   ground for a cash bonus (bigger the first time).
// - Tyre marks on the road when a car slides or brakes hard, tyre smoke and
//   sand/dirt dust, and sparks on hard impacts.
import * as THREE from 'three';
import { STUNTS, WORLD, rampProfile } from '../world/layout.js';
import { bus } from '../core/log.js';
import { clamp, wrapAngle } from '../utils/math.js';

const MAX_MARKS = 1600;   // quads in the tyre-mark ring buffer
const MARK_W = 0.27;

function hazard(x, x0, y0, w, h, band = 20) {
  x.save(); x.beginPath(); x.rect(x0, y0, w, h); x.clip();
  x.fillStyle = '#f0b922'; x.fillRect(x0, y0, w, h);
  x.fillStyle = '#16171a';
  for (let k = -h; k < w + h; k += band) {
    x.beginPath(); x.moveTo(x0 + k, y0); x.lineTo(x0 + k + band / 2, y0); x.lineTo(x0 + k + band / 2 - h, y0 + h); x.lineTo(x0 + k - h, y0 + h); x.fill();
  }
  x.restore();
}

export class StuntSystem {
  constructor(game) {
    this.game = game;
    this.jump = null;
    this.onRamp = null;
    this.prev = new Map();   // vehicle -> last tyre-mark points
    this.smokeAcc = 0;
    this.R = Math.random;
    this.buildRamps();
    this.initMarks();
    bus.on('carHit', (e) => this.onHit(e));
  }

  // ------------------------------------------------------------ ramps
  buildRamps() {
    const g = this.game;
    const top = document.createElement('canvas'); top.width = 128; top.height = 256;
    let x = top.getContext('2d');
    x.fillStyle = '#3a3d42'; x.fillRect(0, 0, 128, 256);
    for (let i = 0; i < 1400; i++) { x.fillStyle = `rgba(${Math.random() < 0.5 ? '255,255,255' : '0,0,0'},${Math.random() * 0.08})`; x.fillRect(Math.random() * 128, Math.random() * 256, 4, 1.5); }
    // diamond tread plate
    x.strokeStyle = 'rgba(255,255,255,0.07)'; x.lineWidth = 1;
    for (let yy = 0; yy < 256; yy += 8) for (let xx = (yy / 8) % 2 * 4; xx < 128; xx += 8) { x.beginPath(); x.moveTo(xx, yy); x.lineTo(xx + 3, yy + 3); x.stroke(); }
    hazard(x, 0, 0, 12, 256, 16); hazard(x, 116, 0, 12, 256, 16);
    // chevrons pointing at the lip (canvas top = far end)
    x.strokeStyle = 'rgba(245,245,240,0.85)'; x.lineWidth = 7; x.lineJoin = 'miter';
    for (const cy of [70, 130, 190]) { x.beginPath(); x.moveTo(36, cy + 22); x.lineTo(64, cy); x.lineTo(92, cy + 22); x.stroke(); }
    hazard(x, 0, 0, 128, 10, 16);
    const side = document.createElement('canvas'); side.width = 256; side.height = 32;
    x = side.getContext('2d'); hazard(x, 0, 0, 256, 32, 32);
    const mk = (c) => { const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; t.wrapS = t.wrapT = THREE.RepeatWrapping; return t; };
    const topMat = new THREE.MeshStandardMaterial({ map: mk(top), roughness: 0.5, metalness: 0.45, side: THREE.DoubleSide });
    const sideMat = new THREE.MeshStandardMaterial({ map: mk(side), roughness: 0.65, metalness: 0.15, side: THREE.DoubleSide });
    this.ramps = new THREE.Group(); this.ramps.name = 'stuntRamps';
    for (const r of g.ground.ramps) {
      const N = 12, W2 = r.W / 2;
      const P = (lx, lz, y) => [r.x + r.fx * lz - r.fz * lx, y, r.z + r.fz * lz + r.fx * lx];
      const tp = [], tu = [], ti = [], sp = [], su = [], si = [];
      for (let i = 0; i <= N; i++) {
        const t = i / N, y = r.base + r.H * rampProfile(t) + 0.03;
        tp.push(...P(-W2, t * r.L, y), ...P(W2, t * r.L, y)); tu.push(0, t, 1, t);
        if (i < N) { const a = i * 2; ti.push(a, a + 2, a + 1, a + 1, a + 2, a + 3); }
      }
      // two side walls and the back of the lip
      const bottom = r.base - 0.5;
      for (const s of [-1, 1]) {
        const o = sp.length / 3;
        for (let i = 0; i <= N; i++) {
          const t = i / N, y = r.base + r.H * rampProfile(t) + 0.03;
          sp.push(...P(s * W2, t * r.L, bottom), ...P(s * W2, t * r.L, y)); su.push(t * r.L / 3, 0, t * r.L / 3, (y - bottom) / 0.75);
          if (i < N) { const a = o + i * 2; si.push(a, a + 2, a + 1, a + 1, a + 2, a + 3); }
        }
      }
      { const o = sp.length / 3, y = r.base + r.H + 0.03;
        sp.push(...P(-W2, r.L, bottom), ...P(W2, r.L, bottom), ...P(-W2, r.L, y), ...P(W2, r.L, y)); su.push(0, 0, r.W / 3, 0, 0, (y - bottom) / 0.75, r.W / 3, (y - bottom) / 0.75);
        si.push(o, o + 1, o + 2, o + 2, o + 1, o + 3); }
      const geo = (p, u, i) => { const gm = new THREE.BufferGeometry(); gm.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); gm.setAttribute('uv', new THREE.Float32BufferAttribute(u, 2)); gm.setIndex(i); gm.computeVertexNormals(); return gm; };
      const mt = new THREE.Mesh(geo(tp, tu, ti), topMat), ms = new THREE.Mesh(geo(sp, su, si), sideMat);
      for (const m of [mt, ms]) { m.castShadow = true; m.receiveShadow = true; this.ramps.add(m); }
    }
    g.scene.add(this.ramps);
  }

  // ------------------------------------------------------------ per frame
  update(dt) {
    const g = this.game;
    if (g.titleMode) return;
    this.effects(dt);
    const v = g.player.vehicle;
    if (this.jump) return this.updateJump(dt, v);
    if (!v || !dt) { this.onRamp = null; return; }
    if (v.grounded) {
      const hit = g.ground.rampAt(v.x, v.z);
      if (hit && hit.t > 0.15) {
        const along = v.vx * hit.r.fx + v.vz * hit.r.fz;
        if (along > 9) this.onRamp = { r: hit.r, at: g.time };
      }
    } else if (this.onRamp && g.time - this.onRamp.at < 0.7) this.startJump(this.onRamp.r, v);
  }

  startJump(r, v) {
    const g = this.game;
    this.onRamp = null;
    const j = this.jump = { r, v, x0: v.x, z0: v.z, t: 0, st: 0, slow: false, cam: null };
    if ((g.timeScale || 1) === 1 && !g.crime?.endKind) { g.timeScale = 0.4; j.slow = true; }
    if (!g.debugCam && !g.photo?.on && !g.story?.cine) {
      const range = clamp(v.speed * 1.5, 18, 70), side = 12 + range * 0.1;
      j.cam = { x: r.x + r.fx * (r.L + range * 0.5) - r.fz * side, y: r.base + 2.6, z: r.z + r.fz * (r.L + range * 0.5) + r.fx * side };
      j.cam.y = Math.max(j.cam.y, g.ground.at(j.cam.x, j.cam.z) + 1.6, WORLD.seaLevel + 1.5);
    }
    g.audio?.sfx('jump');
  }

  updateJump(dt, v) {
    const g = this.game, j = this.jump, r = j.r;
    j.t += g.realDt || dt; j.st += dt;
    if (j.cam && v) {
      const yaw = Math.atan2(v.x - j.cam.x, v.z - j.cam.z);
      const pitch = Math.atan2(j.cam.y - (v.y + 0.8), Math.hypot(v.x - j.cam.x, v.z - j.cam.z));
      g.debugCam = { x: j.cam.x, y: j.cam.y, z: j.cam.z, yaw, pitch };
    }
    if (!v || v !== j.v) return this.endJump(null);
    if (v.grounded && j.st > 0.15) {
      const d = (v.x - j.x0) * r.fx + (v.z - j.z0) * r.fz;
      const lat = Math.abs(-(v.x - r.x) * r.fz + (v.z - r.z) * r.fx);
      const upright = Math.abs(wrapAngle(v.yaw - r.yaw)) < 1.3;
      return this.endJump(d >= r.need && !v.inWater && upright && lat < 30 && v.health > 0.05 ? d : -d);
    }
    if (j.st > 4.5 || v.inWater) this.endJump(-1);
  }

  endJump(dist) {
    const g = this.game, j = this.jump;
    this.jump = null;
    if (j.slow && g.timeScale === 0.4) g.timeScale = 1;
    if (j.cam && g.debugCam) g.debugCam = null;
    if (dist == null) return;
    if (dist > 0) {
      const s = g.state; s.stunts = s.stunts || [];
      const first = !s.stunts.includes(j.r.id);
      if (first) s.stunts.push(j.r.id);
      const pay = first ? 750 : 150;
      g.ui.big('스턴트 점프 성공', `${Math.round(dist)}m 비행  ·  ${s.stunts.length} / ${STUNTS.length}`, 3);
      g.progress.addMoney(pay, first ? '처음 성공한 스턴트' : '스턴트 보너스');
      g.progress.addXp(first ? 60 : 15);
      g.audio?.sfx('star');
    } else {
      g.ui.toast(dist < -1 ? `스턴트 점프 실패 (${Math.round(-dist)}m, ${j.r.need}m 이상 날아야 해요)` : '스턴트 점프 실패', 'warn');
    }
  }

  // ------------------------------------------------------------ tyre marks, smoke, sparks
  initMarks() {
    const n = MAX_MARKS;
    this.mPos = new Float32Array(n * 12);
    this.mCol = new Float32Array(n * 16);
    const idx = new Uint16Array(n * 6);
    for (let i = 0; i < n; i++) { const a = i * 4; idx.set([a, a + 1, a + 2, a + 1, a + 3, a + 2], i * 6); } // counter-clockwise seen from above
    const geo = new THREE.BufferGeometry();
    this.aPos = new THREE.BufferAttribute(this.mPos, 3).setUsage(THREE.DynamicDrawUsage);
    this.aCol = new THREE.BufferAttribute(this.mCol, 4).setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute('position', this.aPos); geo.setAttribute('color', this.aCol); geo.setIndex(new THREE.BufferAttribute(idx, 1));
    const mat = new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 });
    this.marks = new THREE.Mesh(geo, mat);
    this.marks.frustumCulled = false; this.marks.renderOrder = 1; this.marks.name = 'tyreMarks';
    this.game.scene.add(this.marks);
    this.mi = 0;
  }

  quad(ax, ay, az, bx, by, bz, ia, ib) {
    const dx = bx - ax, dz = bz - az, l = Math.hypot(dx, dz) || 1;
    const px = -dz / l * MARK_W / 2, pz = dx / l * MARK_W / 2;
    const i = this.mi; this.mi = (this.mi + 1) % MAX_MARKS;
    this.mPos.set([ax - px, ay, az - pz, ax + px, ay, az + pz, bx - px, by, bz - pz, bx + px, by, bz + pz], i * 12);
    const c = 0.018;
    this.mCol.set([c, c, c, ia, c, c, c, ia, c, c, c, ib, c, c, c, ib], i * 16);
    this.aPos.addUpdateRange(i * 12, 12); this.aCol.addUpdateRange(i * 16, 16);
    this.dirty = true;
  }

  effects(dt) {
    const g = this.game;
    if (!dt) return;
    const cam = g.camera.position;
    const seen = new Set();
    for (const v of g.vehicles.list) {
      if (v.removed || (v.kind !== 'player' && v.kind !== 'ai' && v.kind !== 'crashed' && v.kind !== 'remote')) continue;
      if (Math.abs(v.x - cam.x) > 140 || Math.abs(v.z - cam.z) > 140) continue;
      const fx = Math.sin(v.yaw), fz = Math.cos(v.yaw), m = v.model;
      const hard = v.grounded && v.speed > 3 && !v.inWater ? v.skid : 0;
      const marks = hard > 0.3 && v.surface === 'road';
      if (marks) {
        seen.add(v);
        const zr = m.wheelZ[1], t = m.track * 0.92;
        const pts = [];
        for (const s of [-1, 1]) {
          const wx = v.x + fx * zr - fz * t * s, wz = v.z + fz * zr + fx * t * s;
          pts.push(wx, g.ground.at(wx, wz, v.y + 0.8, 0.6) + 0.075, wz); // road paint sits at +0.06
        }
        const inten = clamp((hard - 0.2) * 1.3, 0.2, 0.85);
        const pr = this.prev.get(v);
        if (pr && Math.hypot(pts[0] - pr.p[0], pts[2] - pr.p[2]) > 0.3) {
          if (Math.hypot(pts[0] - pr.p[0], pts[2] - pr.p[2]) < 4) {
            this.quad(pr.p[0], pr.p[1], pr.p[2], pts[0], pts[1], pts[2], pr.i, inten);
            this.quad(pr.p[3], pr.p[4], pr.p[5], pts[3], pts[4], pts[5], pr.i, inten);
          }
          this.prev.set(v, { p: pts, i: inten });
        } else if (!pr) this.prev.set(v, { p: pts, i: 0 });
      }
      // smoke from spinning or locked tyres, dust off-road
      const crime = g.crime;
      if (!crime) continue;
      let rate = 0, col = 0xbdbdbd;
      if (hard > 0.5 && v.surface === 'road') rate = (hard - 0.4) * 22;
      else if (v.surface !== 'road' && v.grounded && v.speed > 7) { rate = Math.min(14, v.speed * 0.45); col = v.surface === 'sand' ? 0xd8c49a : 0xa89676; }
      if (rate > 0) {
        v._smoke = (v._smoke || 0) + dt * rate;
        while (v._smoke > 1) {
          v._smoke -= 1;
          const s = this.R() < 0.5 ? -1 : 1, zr = m.wheelZ[1], t = m.track;
          const wx = v.x + fx * zr - fz * t * s, wz = v.z + fz * zr + fx * t * s;
          crime.spark(wx + (this.R() - 0.5) * 0.6, v.y + 0.35, wz + (this.R() - 0.5) * 0.6, col, 1.1 + this.R() * 0.9, 1.2 + this.R() * 0.8, 0.5 + this.R() * 0.5, false);
        }
      }
    }
    for (const k of this.prev.keys()) if (!seen.has(k)) this.prev.delete(k);
    if (this.dirty) { this.aPos.needsUpdate = true; this.aCol.needsUpdate = true; this.dirty = false; }
  }

  // a hard hit on a motorcycle throws the rider off
  throwRider(v, sp) {
    const g = this.game, p = g.player;
    const keep = v.speed; v.speed = 0; g.vehicles.exit(); v.speed = keep;
    if (p.vehicle) return;
    v.dumped = true;
    const l = Math.hypot(v.vx, v.vz) || 1, d = Math.min(4, 1.5 + sp * 0.12);
    const x = p.x + v.vx / l * d, z = p.z + v.vz / l * d;
    const r = g.col.resolveCircle(x, z, 0.35, g.ground.at(x, z, p.y + 1) + 0.35, 1.4);
    if (!r.hit) p.place(x, z, Math.atan2(v.vx, v.vz) + Math.PI);
    p.downT = 2.4;
    g.crime?.hurtPlayer(Math.min(0.45, 0.05 + (sp - 12) * 0.02));
    g.audio?.sfx('hurt');
  }

  onHit(e) {
    const g = this.game, v = e.v;
    if (v && v.model.bike && v === g.player.vehicle && e.speed > 12) this.throwRider(v, e.speed);
    if (!v || e.speed < 6 || !g.crime) return;
    const cam = g.camera.position;
    if (Math.hypot(v.x - cam.x, v.z - cam.z) > 90) return;
    let x, z;
    if (e.other) { x = (v.x + e.other.x) / 2; z = (v.z + e.other.z) / 2; }
    else { const h = v.model.W / 2 + 0.2; x = v.x - (e.nx || 0) * h; z = v.z - (e.nz || 0) * h; }
    const n = Math.min(18, Math.round(e.speed * 0.7));
    for (let i = 0; i < n; i++) {
      g.crime.spark(x + (this.R() - 0.5) * 1.4, v.y + 0.4 + this.R() * 0.6, z + (this.R() - 0.5) * 1.4, this.R() < 0.6 ? 0xffc870 : 0xfff2c8, 0.16 + this.R() * 0.22, 0.2 + this.R() * 0.35, 1 + this.R() * 3);
    }
    if (e.speed > 12) for (let i = 0; i < 4; i++) g.crime.spark(x + (this.R() - 0.5) * 1.2, v.y + 0.5, z + (this.R() - 0.5) * 1.2, 0x8a8a8a, 0.9 + this.R(), 0.9, 0.8, false);
  }
}
