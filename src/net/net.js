// Online play with friends. Two transports share one protocol:
//  - "room": the Claude artifact room (everyone who has this game open).
//    Only presence is used, so every viewer (not just editors) can play.
//  - "peer": PeerJS room codes for the standalone build (GitHub Pages etc.).
// Each player publishes one small state object ~12 times a second: avatar,
// car, outfit, a rolling list of recent events (chat, horn, wave, race) and,
// for the world host, the time of day and weather. Remote players are drawn
// with interpolation; their cars collide with ours.
import { LOOKS } from '../people/avatars.js';
import * as THREE from 'three';
import { Human } from '../player/human.js';
import { seatOnBike } from '../player/player.js';
import { buildHeliMesh, animateHeli } from '../gameplay/aircraft.js';
import { buildCanopy, poseCanopy } from '../player/chute.js';
import { Vehicle } from '../vehicles/vehicle.js';
import { MODEL_BY_ID } from '../vehicles/models.js';
import { clamp, lerp, wrapAngle } from '../utils/math.js';
import { WEATHERS } from '../env/environment.js';
import { esc } from '../ui/ui.js';
import { TRACKS } from '../missions/missions.js';
import { log, bus } from '../core/log.js';

const STATES = ['idle', 'walk', 'run', 'jump', 'fall', 'sit', 'wave', 'phone', 'swim', 'down', 'getup', 'dance', 'lie', 'talk', 'listen', 'cheer', 'clap', 'photo', 'drink', 'crouch', 'sittable', 'laugh', 'shrug', 'skydive', 'chute'];
const COLORS = ['#3fe0d0', '#ffd166', '#ef476f', '#7ab8ff', '#c77dff', '#5fe08a', '#ff9f43', '#f78fb3'];
const SEND_HZ = 12;
const r2 = (v) => Math.round(v * 100) / 100;
const HEX = /^#[0-9a-fA-F]{6}$/;

// ------------------------------------------------------------------ transports
class RoomTransport {
  constructor(room, name) { this.room = room; this.kind = 'room'; this.label = name ? `공유 방 "${name}"` : 'Claude 공유 방'; this.roomName = name || null; }
  get connected() { try { return this.room.connected(); } catch { return false; } }
  send(state) {
    // presence is capped at 4 KiB: drop the oldest events until it fits
    const enc = new TextEncoder();
    while (enc.encode(JSON.stringify(state)).length > 3600 && state.ev && state.ev.length) state.ev = state.ev.slice(1);
    const r = this.room.presence({ hz: state });
    if (r && r.catch) r.catch((e) => { if (!this.warned) { this.warned = true; log.warn('presence failed', e?.code || e); } });
  }
  peers() {
    const out = [];
    for (const p of this.room.peers()) {
      if (p.sameTab) continue;
      const st = p.presence && p.presence.hz;
      if (!st || typeof st !== 'object') continue;
      out.push({ id: p.peer, state: st, guest: p.guest, me: p.isMe });
    }
    return out;
  }
  myId() { const me = this.room.peers().find((p) => p.sameTab); return me ? me.peer : 'me'; }
  close() { try { this.room.presence({ hz: null }); if (this.roomName && this.room.leave) this.room.leave(); } catch { /* ignore */ } }
}

class PeerTransport {
  constructor() { this.kind = 'peer'; this.peer = null; this.conns = new Map(); this.states = new Map(); this.isHost = false; this.code = ''; this.label = 'PeerJS'; this.ok = false; }
  async start(code, host) {
    const { Peer } = await import('peerjs');
    this.code = code; this.isHost = host;
    const id = host ? 'novahz-' + code : undefined;
    this.label = `방 코드 ${code}` + (host ? ' (방장)' : '');
    return new Promise((resolve, reject) => {
      const peer = this.peer = id ? new Peer(id, { debug: 0 }) : new Peer({ debug: 0 });
      const to = setTimeout(() => reject(new Error('연결 시간이 초과됐어요')), 15000);
      peer.on('open', (myId) => {
        this.me = myId;
        if (host) { clearTimeout(to); this.ok = true; resolve(); return; }
        const c = peer.connect('novahz-' + code, { reliable: false, serialization: 'json' });
        c.on('open', () => { clearTimeout(to); this.ok = true; this.addConn(c); resolve(); });
        c.on('error', (e) => { clearTimeout(to); reject(e); });
      });
      peer.on('connection', (c) => { c.on('open', () => this.addConn(c)); });
      peer.on('error', (e) => { clearTimeout(to); reject(new Error(e.type === 'unavailable-id' ? '이미 사용 중인 방 코드예요' : e.type === 'peer-unavailable' ? '그 방을 찾을 수 없어요' : (e.message || e.type))); });
      peer.on('disconnected', () => { try { peer.reconnect(); } catch { /* ignore */ } });
    });
  }
  addConn(c) {
    this.conns.set(c.peer, c);
    c.on('data', (d) => {
      if (!d || typeof d !== 'object') return;
      if (d.bundle && !this.isHost) { this.states = new Map(Object.entries(d.bundle).filter(([k]) => k !== this.me)); return; }
      if (d.hz) this.states.set(c.peer, d.hz);
    });
    c.on('close', () => { this.conns.delete(c.peer); this.states.delete(c.peer); });
  }
  get connected() { return this.ok && (this.isHost || this.conns.size > 0); }
  send(state) {
    if (this.isHost) {
      const bundle = { [this.me]: state };
      for (const [k, v] of this.states) bundle[k] = v;
      for (const c of this.conns.values()) { try { c.send({ bundle }); } catch { /* ignore */ } }
    } else for (const c of this.conns.values()) { try { c.send({ hz: state }); } catch { /* ignore */ } }
  }
  peers() { return [...this.states].map(([id, state]) => ({ id, state })); }
  myId() { return this.me || 'me'; }
  close() { try { this.peer?.destroy(); } catch { /* ignore */ } }
}

// ------------------------------------------------------------------ remote player
class Remote {
  constructor(id, game) {
    this.id = id; this.game = game;
    this.human = new Human(hashStr(id), { priority: 2 });
    this.snaps = []; // {t, p:[x,y,z,yaw], car}
    this.name = '친구'; this.color = '#3fe0d0';
    this.x = 0; this.y = 0; this.z = 0; this.yaw = 0;
    this.car = null; this.lastSeq = 0; this.state = {};
    this.tag = makeTag();
    game.scene.add(this.tag);
    this.seen = performance.now();
  }
  push(st) {
    this.state = st;
    this.seen = performance.now();
    if (st.n) this.name = String(st.n).slice(0, 14);
    if (HEX.test(st.col)) this.color = st.col;
    const last = this.snaps[this.snaps.length - 1];
    const key = JSON.stringify(st.p) + JSON.stringify(st.car && [st.car.x, st.car.z, st.car.yaw]) + JSON.stringify(st.air && [st.air.x, st.air.y, st.air.z, st.air.yaw]) + (st.ch | 0);
    if (last && last.key === key) return;
    const air = st.air && ['x', 'y', 'z', 'yaw', 'pi', 'ro', 'sp'].every((k) => Number.isFinite(st.air[k])) ? st.air : null;
    this.snaps.push({ t: performance.now(), p: st.p, car: st.car, air, ch: st.ch === 2 ? 2 : st.ch === 1 ? 1 : 0, a: st.a, sp: st.sp, key });
    if (this.snaps.length > 12) this.snaps.shift();
    if (st.look) {
      const h = this.human, L = st.look;
      if (HEX.test(L.sh)) h.shirt.set(L.sh); if (HEX.test(L.pa)) h.pants.set(L.pa); if (HEX.test(L.ha)) h.hair.set(L.ha); if (HEX.test(L.so)) h.shoes.set(L.so);
      if (['short', 'long', 'none'].includes(L.hs)) h.hairStyle = L.hs;
      if (typeof L.av === 'string' && LOOKS.some((l) => l.id === L.av)) { h.avatar = L.av; h.sex = L.av[0]; }
    }
    this.human.weapon = ['pistol', 'smg', 'shotgun', 'rifle', 'bat'].includes(st.wp) ? st.wp : null;
    this.human.aim = Array.isArray(st.am) && st.am.length === 3 && st.am.every(Number.isFinite) ? { x: st.am[0], y: st.am[1], z: st.am[2] } : null;
  }
  update(dt) {
    const g = this.game;
    const rt = performance.now() - 140;
    const S = this.snaps;
    if (!S.length) return;
    let a = S[0], b = S[S.length - 1];
    for (let i = 0; i < S.length - 1; i++) if (S[i].t <= rt && S[i + 1].t >= rt) { a = S[i]; b = S[i + 1]; break; }
    const k = b.t > a.t ? clamp((rt - a.t) / (b.t - a.t), 0, 1.2) : 1;
    const P = (s) => s.p || [0, 0, 0, 0];
    const pa = P(a), pb = P(b);
    this.x = lerp(pa[0], pb[0], k); this.y = lerp(pa[1], pb[1], k); this.z = lerp(pa[2], pb[2], k);
    this.yaw = pa[3] + wrapAngle(pb[3] - pa[3]) * k;
    const h = this.human;
    h.x = this.x; h.y = this.y; h.z = this.z; h.yaw = this.yaw;
    h.speed = b.sp || 0;
    const ns = STATES[b.a | 0] || 'idle';
    if (ns !== h.state) { h.state = ns; h.stateT = 0; }
    h.stateT += dt;
    // car
    const ca = a.car, cb = b.car;
    if (cb && MODEL_BY_ID[cb.m]) {
      if (!this.car || this.car.model.id !== cb.m) {
        if (this.car) g.vehicles.remove(this.car);
        this.car = new Vehicle(MODEL_BY_ID[cb.m], { kind: 'remote', color: HEX.test(cb.c) ? cb.c : '#ffffff', x: +cb.x || 0, z: +cb.z || 0, y: +cb.y || 0, yaw: +cb.yaw || 0 });
        this.car.remoteOf = this;
        g.vehicles.list.push(this.car);
      }
      const v = this.car, from = ca && ca.m === cb.m ? ca : cb;
      const ox = v.x, oz = v.z;
      v.x = lerp(from.x, cb.x, k); v.y = lerp(from.y, cb.y, k); v.z = lerp(from.z, cb.z, k);
      v.yaw = from.yaw + wrapAngle(cb.yaw - from.yaw) * k;
      v.pitch = cb.pi || 0; v.roll = cb.ro || 0; v.steer = cb.st || 0;
      v.speed = Math.abs(cb.spd || 0); v.speedSigned = cb.spd || 0;
      v.vx = dt > 0 ? (v.x - ox) / dt : 0; v.vz = dt > 0 ? (v.z - oz) / dt : 0;
      if (Math.hypot(v.vx, v.vz) > 120) { v.vx = 0; v.vz = 0; }
      v.spin += v.speedSigned * dt / v.model.wr;
      const f = cb.fl | 0;
      v.lights = !!(f & 1); v.brakeLight = !!(f & 2); v.indL = !!(f & 4); v.indR = !!(f & 8); v.reversing = !!(f & 16);
      if (HEX.test(cb.c)) v.paint.set(cb.c); if (HEX.test(cb.r)) v.rim.set(cb.r);
      v.glow = HEX.test(cb.g) ? (v.glow || new THREE.Color()).set(cb.g) : null;
      v.spoiler = !!cb.s; v.damage = clamp(+cb.d || 0, 0, 1);
      if (v.model.bike) seatOnBike(h, v); else h.visible = false;
      this.inCar = true;
    } else {
      if (this.car) { g.vehicles.remove(this.car); this.car = null; }
      h.visible = true; h.roll = 0; this.inCar = false;
    }
    // helicopter
    const aa = a.air, ab = b.air;
    if (ab && !this.car) {
      if (!this.heli) { this.heli = buildHeliMesh(0xf2f3f5, new THREE.Color(this.color).getHex()); g.scene.add(this.heli); }
      const from = aa || ab, m = this.heli;
      m.visible = true;
      m.position.set(lerp(from.x, ab.x, k), lerp(from.y, ab.y, k), lerp(from.z, ab.z, k));
      m.rotation.set(lerp(from.pi, ab.pi, k), from.yaw + wrapAngle(ab.yaw - from.yaw) * k, lerp(from.ro, ab.ro, k), 'YXZ');
      animateHeli(m, clamp(ab.sp, 0, 1), g.realDt || dt, g.time);
      if (b.ch) this.inAir = false; else { h.visible = false; this.inAir = true; }
    } else {
      if (this.heli) this.heli.visible = false;
      this.inAir = false;
    }
    // parachute canopy
    if (b.ch === 2 && !this.car && !this.inAir) {
      if (!this.canopy) { this.canopy = buildCanopy(this.color); g.scene.add(this.canopy); }
      this.canopyK = Math.min(1, (this.canopyK || 0) + dt * 1.3);
      poseCanopy(this.canopy, this.x, this.y, this.z, this.yaw, 0, this.canopyK);
    } else if (this.canopy) { this.canopy.visible = false; this.canopyK = 0; }
    // name tag
    const ty = this.car ? this.car.y + this.car.model.height + 0.8 : this.inAir ? this.y + 4.6 : this.y + 2.3;
    const tx = this.car ? this.car.x : this.x, tz = this.car ? this.car.z : this.z;
    this.tag.position.set(tx, ty, tz);
    if (this.tag.userData.text !== this.name || this.tag.userData.color !== this.color) setTag(this.tag, this.name, this.color);
    const d = g.camera.position.distanceTo(this.tag.position);
    const s = clamp(d * 0.045, 0.6, 12);
    this.tag.scale.set(s * 2.6, s * 0.65, 1);
  }
  get px() { return this.car ? this.car.x : this.x; }
  mapAngle() { return wrapAngle(Math.PI - (this.car ? this.car.yaw : this.yaw)); }
  dispose() { if (this.car) this.game.vehicles.remove(this.car); if (this.heli) this.game.scene.remove(this.heli); if (this.canopy) this.game.scene.remove(this.canopy); this.game.scene.remove(this.tag); this.tag.material.map?.dispose(); this.tag.material.dispose(); }
}

function hashStr(s) { let h = 7; for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0; return h; }
function makeTag() {
  const c = document.createElement('canvas'); c.width = 256; c.height = 64;
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, depthTest: false, transparent: true }));
  s.renderOrder = 10; s.userData.canvas = c;
  return s;
}
function setTag(s, text, color) {
  const c = s.userData.canvas, ctx = c.getContext('2d');
  ctx.clearRect(0, 0, 256, 64);
  ctx.fillStyle = 'rgba(8,14,28,0.72)';
  ctx.beginPath(); ctx.roundRect(4, 8, 248, 48, 22); ctx.fill();
  ctx.fillStyle = color; ctx.font = '700 28px "Noto Sans KR", sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText(text, 128, 33);
  s.material.map.needsUpdate = true;
  s.userData.text = text; s.userData.color = color;
}

// ------------------------------------------------------------------ net system
export class Net {
  constructor(game) {
    this.game = game;
    this.t = null; // transport
    this.remotes = new Map();
    this.stale = new Map();
    this.events = []; this.seq = 0;
    this.sendT = 0;
    this.status = '혼자 플레이 중';
    this.roomApi = null; this.roomTried = false;
    this.myColor = COLORS[(Math.random() * COLORS.length) | 0];
    this.raceInvite = null;
    this.friendRace = null;
    const list = this.remotes;
    game.remotes = {
      forEach: (fn) => list.forEach((r) => { if (performance.now() - r.seen < 8000) fn(r); }),
      blocked: (x, z, rad) => { for (const r of list.values()) if (!r.inCar && Math.abs(r.x - x) < rad && Math.abs(r.z - z) < rad) return true; return false; },
      count: () => list.size,
    };
    this.probeRoom();
  }

  get connected() { return !!this.t && this.t.connected; }
  // Somebody else is the world host (controls time & weather).
  get isGuest() { return !!this.hostId && this.hostId !== this.myId(); }
  myId() { return this.t ? this.t.myId() : 'me'; }

  async probeRoom() {
    try {
      if (!window.claude || typeof window.claude.use !== 'function') return;
      const room = await window.claude.use('room');
      if (!room) return;
      this.roomApi = room;
      // Auto-join the shared lobby so friends who open the same game meet.
      this.useRoom(room, null);
    } catch (e) { log.warn('room unavailable', e?.message || e); }
  }

  useRoom(api, name) {
    this.t?.close();
    this.t = new RoomTransport(api, name);
    this.status = this.t.label;
    try { api.onPeers(() => {}, () => {}); } catch { /* ignore */ }
  }

  async joinNamedRoom(code) {
    if (!this.roomApi) return false;
    try {
      const r = await this.roomApi.join(code);
      this.t?.close();
      this.t = new RoomTransport(r, code);
      this.status = this.t.label;
      this.game.ui.toast('공유 방 ' + code + '에 들어갔어요', 'good');
      return true;
    } catch (e) { this.game.ui.toast('방에 들어가지 못했어요: ' + (e.message || e.code), 'warn'); return false; }
  }

  async peerHost(code) {
    const p = new PeerTransport();
    try { await p.start(code, true); this.t?.close(); this.t = p; this.status = p.label; this.game.ui.toast('방을 만들었어요. 친구에게 코드 ' + code + '를 알려주세요', 'good'); return true; }
    catch (e) { p.close(); this.game.ui.toast('방 만들기 실패: ' + e.message, 'warn'); return false; }
  }
  async peerJoin(code) {
    const p = new PeerTransport();
    try { await p.start(code, false); this.t?.close(); this.t = p; this.status = p.label; this.game.ui.toast('방 ' + code + '에 접속했어요', 'good'); return true; }
    catch (e) { p.close(); this.game.ui.toast('접속 실패: ' + e.message, 'warn'); return false; }
  }
  leave() {
    this.t?.close(); this.t = null; this.status = '혼자 플레이 중';
    for (const r of this.remotes.values()) r.dispose();
    this.remotes.clear();
    if (this.roomApi) this.useRoom(this.roomApi, null);
  }

  // ---------------------------------------------------------------- events
  event(type, data = null) {
    this.events.push([++this.seq, type, data]);
    if (this.events.length > 12) this.events.shift();
    this.sendT = 0; // send soon
  }
  chat(msg) {
    msg = String(msg).replace(/[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u2028-\u202e\u2060-\u206f\ufeff]/g, '').slice(0, 100);
    if (!msg) return;
    this.event('chat', msg);
    if (this.connected) this.game.ui.chatLine(this.myName(), msg, this.myColor);
  }
  myName() { return (this.game.settings.playerName || '').trim() || '플레이어'; }
  syncWorld() { this.sendT = 0; }
  sendLook() { this.sendT = 0; }

  buildState() {
    const g = this.game, p = g.player, v = p.vehicle, o = g.state.outfit;
    const st = {
      v: 1, n: this.myName(), col: this.myColor, hb: Math.floor(Date.now() / 2000), // heartbeat: state changes at least every 2 s
      p: [r2(p.x), r2(p.y), r2(p.z), r2(p.yaw)], a: Math.max(0, STATES.indexOf(p.human.state)), sp: r2(p.human.speed || 0),
      look: { sh: o.shirt, pa: o.pants, ha: o.hair, so: o.shoes, hs: o.hairStyle, av: o.avatar },
      ev: this.events,
      ps: p.passengerOf?.remoteOf?.id || null,
      wp: p.human.weapon || null, am: p.human.aim ? [r2(p.human.aim.x), r2(p.human.aim.y), r2(p.human.aim.z)] : null,
    };
    if (v) {
      st.p = [r2(v.x), r2(v.y), r2(v.z), r2(v.yaw)];
      const c = v.customization();
      st.car = { m: v.model.id, c: c.color, r: c.rim, g: c.glow, s: v.spoiler ? 1 : 0, d: r2(v.damage), x: r2(v.x), y: r2(v.y), z: r2(v.z), yaw: r2(v.yaw), pi: r2(v.pitch), ro: r2(v.roll), st: r2(v.steer), spd: r2(v.speedSigned),
        fl: (v.lights ? 1 : 0) | (v.brakeLight ? 2 : 0) | (v.indL ? 4 : 0) | (v.indR ? 8 : 0) | (v.reversing ? 16 : 0) };
    }
    if (g.aircraft && (p.aircraft || (g.aircraft.h.pilotless && !g.aircraft.h.wreck))) st.air = g.aircraft.netState();
    if (p.chute) st.ch = p.chute.open ? 2 : 1;
    if (!this.isGuest) st.w = { h: r2(g.env.hour), w: g.env.weather };
    if (this.friendRace) st.race = { tr: this.friendRace.track, pr: r2(this.friendRace.prog || 0), fin: r2(this.friendRace.fin || 0) };
    return st;
  }

  // ---------------------------------------------------------------- frame
  update(dt) {
    const g = this.game;
    if (!this.t) return;
    const now = performance.now();
    this.sendT -= dt;
    if (this.sendT <= 0 && !g.titleMode) { this.sendT = 1 / SEND_HZ; try { this.t.send(this.buildState()); } catch (e) { log.warn('send failed', e); } }
    const seen = new Set();
    let peers = [];
    try { peers = this.t.peers(); } catch { peers = []; }
    const ids = [this.myId()];
    for (const pr of peers) {
      const st = pr.state;
      if (!st || st.v !== 1 || !Array.isArray(st.p) || st.p.length < 4 || !st.p.every(Number.isFinite)) continue;
      // a peer whose state stopped changing (closed tab, lost connection) stays gone
      if (this.stale.get(pr.id) === st) continue;
      this.stale.delete(pr.id);
      seen.add(pr.id); ids.push(pr.id);
      let r = this.remotes.get(pr.id);
      if (!r) {
        r = new Remote(pr.id, g); this.remotes.set(pr.id, r);
        g.ui.toast(`${String(st.n || '친구').slice(0, 14)} 님이 도시에 들어왔어요`, 'good');
        g.audio?.sfx('chat');
      }
      if (r.state !== st) { r.push(st); this.handleEvents(r, st); }
    }
    for (const [id, r] of this.remotes) {
      if (!seen.has(id) || now - r.seen > 15000) {
        if (seen.has(id)) this.stale.set(id, r.state);
        g.ui.toast(`${r.name} 님이 나갔어요`, 'info'); r.dispose(); this.remotes.delete(id);
        if (g.player.passengerOf === r.car) this.leavePassenger();
      }
    }
    // world host = smallest id among players
    ids.sort();
    // world host (time & weather): the room creator for room codes, else the smallest id
    this.hostId = this.t.kind === 'peer' ? (this.t.isHost ? this.myId() : 'novahz-' + this.t.code) : ids[0];
    if (this.isGuest) {
      const h = this.remotes.get(this.hostId);
      const w = h?.state?.w;
      if (w && Number.isFinite(w.h)) {
        if (Math.abs(wrapAngle((w.h - g.env.hour) / 24 * Math.PI * 2)) > 0.08) g.env.setHour(w.h);
        if (WEATHERS[w.w] && w.w !== g.env.weather) g.env.setWeather(w.w);
        g.env.autoWeather = false;
      }
    } else g.env.autoWeather = g.settings.autoWeather !== false;
    for (const r of this.remotes.values()) r.update(dt);
    this.updatePassenger(dt);
    const hud = document.getElementById('hudNet');
    const n = this.remotes.size;
    hud.hidden = !this.connected;
    hud.textContent = `온라인 · 함께하는 친구 ${n}명`;
  }

  // Keep friends moving (and keep sending) while the pause menu is open.
  pausedUpdate(dt) { this.update(dt); }

  handleEvents(r, st) {
    const ev = Array.isArray(st.ev) ? st.ev : [];
    const g = this.game;
    for (const e of ev) {
      if (!Array.isArray(e) || !(e[0] > r.lastSeq)) continue;
      r.lastSeq = e[0];
      if (r.fresh === undefined) continue; // skip the backlog on first contact
      const [, type, data] = e;
      if (type === 'chat' && typeof data === 'string') { g.ui.chatLine(r.name, data.slice(0, 120), r.color); g.audio?.sfx('chat'); }
      else if (type === 'wave') { g.ui.toast(`${r.name} 님이 손을 흔들어요`, 'info'); r.human.state = 'wave'; r.human.stateT = 0; }
      else if (type === 'fire') g.crime?.remoteFire(r, data);
      else if (type === 'horn') g.audio?.sfx('horn', { x: r.px, z: r.car ? r.car.z : r.z, vol: 0.8 });
      else if (type === 'raceInvite' && data && Number.isInteger(data.track) && TRACKS[data.track]) this.gotInvite(r, data.track, String(data.id || '').slice(0, 12));
      else if (type === 'raceGo' && data && this.pendingRace === data.id) this.startFriendRace(data.track, false);
      else if (type === 'raceAccept' && data && this.myInvite && data.id === this.myInvite.id) { this.event('raceGo', { id: this.myInvite.id, track: this.myInvite.track }); this.startFriendRace(this.myInvite.track, true); this.myInvite = null; }
    }
    r.fresh = true;
  }

  // ---------------------------------------------------------------- friend race
  proposeRace(track) {
    if (!this.connected || !this.remotes.size) { this.game.ui.toast('함께 접속한 친구가 없어요', 'warn'); return; }
    const id = Math.random().toString(36).slice(2, 8);
    this.myInvite = { id, track };
    this.event('raceInvite', { track, id });
    this.game.ui.toast('친구에게 레이스 초대를 보냈어요. 수락을 기다리는 중...', 'info');
  }
  gotInvite(r, track, id) {
    const g = this.game, T = TRACKS[track];
    if (g.missions.cur) { g.ui.toast(`${r.name} 님이 레이스에 초대했지만 지금은 임무 중이에요`, 'info'); return; }
    g.ui.toast(`${r.name} 님이 ${T.name} 레이스에 초대했어요! 휴대폰(G)이 아니라 지금 뜨는 창에서 수락하세요`, 'info');
    g.ui.openPanel('레이스 초대', `<p><b>${esc(r.name)}</b> 님이 <b>${esc(T.name)}</b> 레이스를 하자고 해요.</p><div class="row"><button class="btn" id="raceYes">수락</button><button class="btn alt" id="raceNo">거절</button></div>`);
    document.getElementById('raceYes').onclick = () => { this.pendingRace = id; this.event('raceAccept', { id }); g.ui.closePanel(); g.ui.toast('수락했어요. 곧 출발 위치로 이동해요', 'good'); };
    document.getElementById('raceNo').onclick = () => g.ui.closePanel();
  }
  startFriendRace(track, isHost) {
    this.pendingRace = null;
    this.friendRace = { track, prog: 0, fin: 0 };
    this.game.missions.start('race', { track, friend: true, isHost });
  }
  reportRace(prog, fin) { if (this.friendRace) { this.friendRace.prog = prog; if (fin) this.friendRace.fin = fin; } }
  friendRaceAhead(myProg) {
    for (const r of this.remotes.values()) { const rc = r.state.race; if (rc && this.friendRace && rc.tr === this.friendRace.track && (rc.fin > 0 || rc.pr > myProg)) return true; }
    return false;
  }

  // ---------------------------------------------------------------- passenger
  tryBoardFriend() {
    const g = this.game, p = g.player;
    for (const r of this.remotes.values()) {
      if (!r.car) continue;
      if (Math.hypot(r.car.x - p.x, r.car.z - p.z) < 4.5) {
        if (r.car.speed > 3) { g.ui.toast('친구 차가 멈추면 탈 수 있어요', 'warn'); return true; }
        p.passengerOf = r.car;
        g.camRig.setMode('car');
        g.ui.toast(`${r.name} 님 차에 동승했어요 (F로 내리기)`, 'good');
        g.audio?.sfx('door');
        return true;
      }
    }
    return false;
  }
  leavePassenger() {
    const g = this.game, p = g.player, v = p.passengerOf;
    p.passengerOf = null;
    g.camRig.setMode('foot');
    if (v) { const fx = Math.sin(v.yaw), fz = Math.cos(v.yaw); p.place(v.x - fz * 2.2, v.z + fx * 2.2, v.yaw); }
    g.audio?.sfx('door');
  }
  updatePassenger() {
    const g = this.game, p = g.player, v = p.passengerOf;
    if (!v) return;
    if (v.removed) { this.leavePassenger(); return; }
    p.x = v.x; p.y = v.y; p.z = v.z; p.human.visible = false;
    // the driver sees who rides along
    for (const r of this.remotes.values()) if (r.state.ps === this.myId() && !r._rideToast) { r._rideToast = true; }
  }
  lateUpdate() {
    // show passengers riding with me
    const g = this.game, v = g.player.vehicle;
    for (const r of this.remotes.values()) {
      if (r.state.ps && v && r.state.ps === this.myId()) { r.human.visible = false; if (!r._toldRide) { r._toldRide = true; g.ui.toast(`${r.name} 님이 내 차에 탔어요`, 'good'); } }
      else r._toldRide = false;
    }
  }
  drawPeople(crowd, t) { for (const r of this.remotes.values()) if (r.human.visible) crowd.draw(r.human, t, 1); }

  // ---------------------------------------------------------------- panel
  openPanel(ui, fromTitle) {
    const g = this.game;
    const inArtifact = !!this.roomApi;
    const peers = [...this.remotes.values()].map((r) => `<div class="mrow"><span style="color:${esc(r.color)}">${esc(r.name)}</span><span class="meta">${r.inCar ? '운전 중' : '걷는 중'} · ${Math.round(Math.hypot(r.px - g.player.x, (r.car ? r.car.z : r.z) - g.player.z))}m</span></div>`).join('') || '<p class="meta" style="color:var(--dim)">아직 함께 접속한 친구가 없어요.</p>';
    ui.openPanel('친구와 함께 플레이', `
      <div class="list">
        <div class="mrow"><div><b>상태</b><div class="meta">${esc(this.connected ? this.status + ' · 연결됨' : this.t ? this.status + ' · 연결 중' : '혼자 플레이 중')}</div></div>${this.t && this.t.kind === 'peer' ? '<button class="btn alt" id="nLeave">나가기</button>' : ''}</div>
        <div class="set-row"><span>내 이름</span><input type="text" id="nName" maxlength="14" value="${esc(g.settings.playerName || '')}" placeholder="이름 입력"><button class="btn alt" id="nNameOk">저장</button></div>
        ${inArtifact ? `
        <div class="mrow" style="display:block"><b>방법 1. 이 게임 링크로 같이 하기 (추천)</b>
          <div class="meta" style="margin:6px 0 10px">공유 버튼으로 친구를 초대하고, 친구가 같은 게임 페이지를 열면 자동으로 같은 도시에서 만나요. 친구도 Claude에 로그인해야 해요.</div>
          <div class="row"><claude-share></claude-share><claude-people></claude-people></div>
          <div class="row" style="margin-top:10px"><input type="text" id="nRoom" maxlength="20" placeholder="비밀 방 이름 (선택)"><button class="btn alt" id="nRoomGo">비밀 방 입장</button></div>
          <div class="meta" style="margin-top:6px">비밀 방: 친구와 같은 이름을 넣으면 둘만의 방에서 만나요 (영문 소문자, 숫자).</div></div>` : ''}
        <div class="mrow" style="display:block"><b>${inArtifact ? '방법 2. ' : ''}방 코드로 같이 하기 (PeerJS)</b>
          <div class="meta" style="margin:6px 0 10px">${inArtifact ? 'Claude 공유 화면에서는 직접 연결이 막혀 있을 수 있어요. 게임을 다른 웹사이트(예: GitHub Pages)에 올렸을 때 쓰세요.' : '한 명이 방을 만들고, 다른 친구가 같은 코드를 입력해요.'}</div>
          <div class="row"><button class="btn" id="nHost">방 만들기</button><input type="text" id="nCode" maxlength="6" placeholder="코드 6자리" style="width:120px"><button class="btn alt" id="nJoin">코드로 접속</button></div>
          <div id="nCodeShow"></div></div>
        <div><b>함께하는 친구</b></div>${peers}
        <p class="meta" style="color:var(--dim)">같이 할 수 있는 것: 서로 보기, 채팅(Enter), 손 흔들기(Q), 경적(H), 친구 차에 동승(F), 친구와 레이스(스트리트 밋), 같은 날씨와 시간.</p>
      </div>`, fromTitle ? null : () => ui.pause());
    const $ = (id) => document.getElementById(id);
    $('nNameOk').onclick = () => { g.settings.playerName = ($('nName').value || '').trim().slice(0, 14); import('../save/settings.js').then((m) => m.saveSettings(g.settings)); ui.toast('이름을 저장했어요', 'good'); this.sendT = 0; };
    if ($('nRoomGo')) $('nRoomGo').onclick = async () => { const code = ($('nRoom').value || '').toLowerCase().replace(/[^a-z0-9_.-]/g, '').slice(0, 20); if (!code) return; if (await this.joinNamedRoom('hz-' + code)) this.openPanel(ui, fromTitle); };
    $('nHost').onclick = async () => {
      const code = String(Math.floor(100000 + Math.random() * 900000));
      $('nCodeShow').innerHTML = `<div class="code">${code}</div><div class="meta">연결 중...</div>`;
      if (await this.peerHost(code)) $('nCodeShow').innerHTML = `<div class="code">${code}</div><div class="meta">친구에게 이 코드를 알려주세요</div>`;
      else $('nCodeShow').innerHTML = '';
    };
    $('nJoin').onclick = async () => { const code = ($('nCode').value || '').replace(/\D/g, '').slice(0, 6); if (code.length !== 6) { ui.toast('6자리 숫자 코드를 입력하세요', 'warn'); return; } if (await this.peerJoin(code)) this.openPanel(ui, fromTitle); };
    if ($('nLeave')) $('nLeave').onclick = () => { this.leave(); this.openPanel(ui, fromTitle); };
  }
}
void bus;
