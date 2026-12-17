// Missions: tutorial, taxi fares, café delivery, street races against AI
// rivals, photo assignments, tour guide, safe-driving challenge and friend
// races. One mission runs at a time; each has start / progress / success /
// fail, rewards (money + XP) and saved best results.
import * as THREE from 'three';
import { LANDMARKS } from '../world/layout.js';
import { MODEL_BY_ID } from '../vehicles/models.js';
import { clamp, rng, wrapAngle } from '../utils/math.js';
import { esc, fmtT } from '../ui/ui.js';
import { bus, log } from '../core/log.js';
import { installContracts } from './contracts.js';

// ---------------------------------------------------------------- 3D beacons
class Beacons {
  constructor(scene) {
    this.list = [];
    const geo = new THREE.CylinderGeometry(2.2, 2.2, 60, 20, 1, true); geo.translate(0, 30, 0);
    const ring = new THREE.RingGeometry(2.6, 3.4, 32); ring.rotateX(-Math.PI / 2);
    for (let i = 0; i < 6; i++) {
      const mat = new THREE.MeshBasicMaterial({ color: 0xff4d6d, transparent: true, opacity: 0.28, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, fog: false });
      const m = new THREE.Mesh(geo, mat);
      const r = new THREE.Mesh(ring, new THREE.MeshBasicMaterial({ color: 0xff4d6d, transparent: true, opacity: 0.8, depthWrite: false, fog: false }));
      m.visible = r.visible = false; m.frustumCulled = false;
      scene.add(m, r);
      this.list.push({ m, r });
    }
  }
  set(points, ground, t) {
    this.list.forEach((b, i) => {
      const p = points[i];
      b.m.visible = b.r.visible = !!p;
      if (!p) return;
      const y = p.y ?? ground.at(p.x, p.z, 999);
      b.m.position.set(p.x, y, p.z); b.r.position.set(p.x, y + 0.12, p.z);
      const s = p.size || 1;
      b.m.scale.set(s, p.short ? 0.12 : 1, s); b.r.scale.set(s, 1, s);
      const c = p.color || 0xff4d6d;
      b.m.material.color.set(c); b.r.material.color.set(c);
      // fade the column when the camera is close or inside it, so the screen never turns into a red wash
      const cam = this.cam?.position;
      const near = cam ? Math.min(1, Math.max(0, (Math.hypot(cam.x - p.x, cam.z - p.z) - 2.5 * s) / (10 * s))) : 1;
      b.m.material.opacity = (0.22 + 0.08 * Math.sin(t * 3)) * (0.12 + 0.88 * near * near);
    });
  }
}

// ---------------------------------------------------------------- definitions
export const MISSION_DEFS = [
  { id: 'tutorial', name: '노바 시티 첫날', giver: 'home', desc: '걷기, 차 타기, 운전, 지도 사용법을 배워요', reward: 500, xp: 80, minLevel: 1 },
  { id: 'taxi', name: '노바 택시', giver: 'taxi', desc: '손님을 태우고 목적지까지 빠르고 안전하게 모셔요 (연속 운행)', reward: 0, xp: 0, minLevel: 1, repeat: true },
  { id: 'delivery', name: '선라이즈 커피 배달', giver: 'cafe', desc: '커피 3잔을 쏟지 않고 시간 안에 배달해요', reward: 450, xp: 60, minLevel: 1, repeat: true },
  { id: 'photo', name: '포토 클럽 의뢰', giver: 'photo', desc: '지정된 명소를 사진으로 찍어 와요 (P 키 사진 모드)', reward: 350, xp: 50, minLevel: 1, repeat: true },
  { id: 'tour', name: '관광 가이드', giver: 'tour', desc: '관광객을 태우고 명소 3곳을 부드럽게 안내해요', reward: 700, xp: 90, minLevel: 2, repeat: true },
  { id: 'race', name: '스트리트 밋 레이스', giver: 'race', desc: 'AI 라이벌과 체크포인트 레이스를 벌여요', reward: 0, xp: 0, minLevel: 1, repeat: true },
  { id: 'safe', name: '안전 운전 챌린지', giver: 'cityHall', desc: '제한 시간 안에 사고 없이, 과속 없이 목적지까지 운전해요', reward: 600, xp: 70, minLevel: 1, repeat: true },
];
const DEF = Object.fromEntries(MISSION_DEFS.map((d) => [d.id, d]));

export const TRACKS = [
  { id: 'ocean', name: '오션 스프린트', desc: '해안 대로를 따라 남북으로 질주', pts: [[940, -820], [940, -390], [940, 0], [940, 390], [940, 700]], prize: [1500, 800, 400], laps: 1 },
  { id: 'downtown', name: '다운타운 서킷', desc: '고층 빌딩 사이 사각 서킷 2바퀴', pts: [[-130, -130], [260, -130], [260, 260], [-130, 260], [-130, -130]], prize: [1800, 900, 450], laps: 2 },
  { id: 'hill', name: '스카이라인 힐클라임', desc: '구불구불한 산길로 천문대까지', pts: [[-390, -1080], [-330, -1670]], prize: [2500, 1200, 600], laps: 1 },
  { id: 'loop', name: '호라이즌 루프', desc: '고속도로 루프 고속 레이스', pts: [[-800, 940], [-1260, 400], [-1260, -400], [-800, -1260]], prize: [3000, 1500, 700], laps: 1 },
];

const TOUR_FACTS = {
  novaTower: '노바 타워는 340m 높이로, 맑은 날엔 바다 건너 섬까지 보여요.',
  cityHall: '시청 돔은 도시가 처음 생길 때 세운 건물이라 가장 오래됐어요.',
  pier: '선셋 피어의 대관람차는 밤마다 다른 색으로 빛나요.',
  pastelRow: '파스텔 로우는 아르데코 양식 호텔들이 바다를 바라보며 서 있는 거리예요.',
  lighthouse: '노스포인트 등대는 지금도 밤마다 배들에게 길을 알려줘요.',
  observatory: '그리핀 천문대에서는 도시 불빛과 별을 한 번에 볼 수 있어요.',
  novaSign: 'NOVA 사인은 글자 하나가 10m가 넘는 도시의 상징이에요.',
  port: '노바 항구의 크레인은 하루에 컨테이너 수천 개를 옮겨요.',
  arena: '노바 아레나는 주말마다 경기와 콘서트로 붐벼요.',
  hillsViewpoint: '힐스 전망대는 일몰 사진 명소로 유명해요.',
};

// ---------------------------------------------------------------- racer AI
class Racer {
  constructor(v, path, skill, lanes) { this.v = v; this.path = path; this.lanes = lanes; this.idx = 0; this.skill = skill; this.progress = 0; this.done = false; this.finishT = 0; this.lat = null; this.blockT = 0; }
  drive(dt, game, rubber) {
    const v = this.v, P = this.path, LN = this.lanes;
    // advance path index to nearest ahead point
    while (this.idx < P.length - 1) {
      const a = P[this.idx], b = P[this.idx + 1];
      const dx = b[0] - a[0], dz = b[1] - a[1];
      if ((v.x - a[0]) * dx + (v.z - a[1]) * dz > dx * dx + dz * dz) this.idx++; else break;
    }
    const look = 7 + v.speed * 0.55;
    let acc = 0, li = Math.min(this.idx + 1, P.length - 1), tx = P[li][0], tz = P[li][1];
    for (let i = this.idx; i < P.length - 1; i++) {
      const seg = Math.hypot(P[i + 1][0] - P[i][0], P[i + 1][1] - P[i][1]);
      if (acc + seg > look) { const t = (look - acc) / seg; tx = P[i][0] + (P[i + 1][0] - P[i][0]) * t; tz = P[i][1] + (P[i + 1][1] - P[i][1]) * t; li = i; break; }
      acc += seg;
    }
    // lane choice: inner (fast) lane unless something is in the way
    const L = LN ? LN[li] : null;
    let slowTo = Infinity;
    if (L) {
      const fwx = Math.sin(v.yaw), fwz = Math.cos(v.yaw);
      const C = P[this.idx];
      const blockedAt = (lat) => {
        let worst = Infinity;
        game.vehicles.near(v.x, v.z, 45, (o) => {
          if (o === v || o.removed) return;
          const ahead = (o.x - v.x) * fwx + (o.z - v.z) * fwz;
          if (ahead < 2 || ahead > 14 + v.speed * 0.9) return;
          const latO = (o.x - C[0]) * L.rx + (o.z - C[1]) * L.rz;
          if (Math.abs(latO - lat) < 2.3) worst = Math.min(worst, ahead);
        });
        return worst;
      };
      if (this.lat === null) this.lat = L.inner;
      this.laneT = (this.laneT || 0) - dt;
      if (this.laneT <= 0) {
        this.laneT = 0.4;
        const bi = blockedAt(L.inner), bo = L.outer !== L.inner ? blockedAt(L.outer) : bi;
        this.want = bi === Infinity ? L.inner : bo === Infinity ? L.outer : bi >= bo ? L.inner : L.outer;
        this.blockDist = bi !== Infinity && bo !== Infinity ? Math.max(bi, bo) : Infinity;
      }
      this.lat += clamp((this.want ?? L.inner) - this.lat, -dt * 3, dt * 3);
      tx += L.rx * this.lat; tz += L.rz * this.lat;
      if (this.blockDist < Infinity) slowTo = Math.max(4, this.blockDist * 0.9);
    }
    const want = Math.atan2(tx - v.x, tz - v.z);
    const err = wrapAngle(want - v.yaw);
    v.ctrl.steer = clamp(-err * 2.4, -1, 1);
    // corner speed from heading change in the next ~45 m
    let turn = 0, dist = 0;
    for (let i = this.idx; i < P.length - 2 && dist < 45 + v.speed; i++) {
      const a1 = Math.atan2(P[i + 1][0] - P[i][0], P[i + 1][1] - P[i][1]), a2 = Math.atan2(P[i + 2][0] - P[i + 1][0], P[i + 2][1] - P[i + 1][1]);
      turn = Math.max(turn, Math.abs(wrapAngle(a2 - a1)) * (1 - dist / (60 + v.speed)));
      dist += Math.hypot(P[i + 1][0] - P[i][0], P[i + 1][1] - P[i][1]);
    }
    const vMax = turn > 0.05 ? clamp(Math.sqrt(9 * v.stats.grip * 10 / Math.max(turn, 0.05)), 9, 90) : 90;
    const target = Math.min(vMax, v.stats.top, slowTo) * this.skill * rubber;
    if (v.speed < target - 1) { v.ctrl.throttle = 1; v.ctrl.brake = 0; } else if (v.speed > target + 3) { v.ctrl.throttle = 0; v.ctrl.brake = 0.8; } else { v.ctrl.throttle = 0.4; v.ctrl.brake = 0; }
    v.ctrl.handbrake = 0;
    v.lights = game.env.night > 0.4;
    // stuck recovery: hop forward along the racing lane
    if (v.speed < 1 && !this.done) {
      this.stuckT = (this.stuckT || 0) + dt;
      if (this.stuckT > 2.5) {
        this.stuckT = 0;
        const j = Math.min(this.idx + 2, P.length - 1), p = P[j], l2 = LN ? LN[j] : null, off = l2 ? l2.inner : 0;
        v.x = p[0] + (l2 ? l2.rx * off : 0); v.z = p[1] + (l2 ? l2.rz * off : 0); v.vx = v.vz = 0; v.yaw = want; v.y = game.ground.at(v.x, v.z, 999);
      }
    } else this.stuckT = 0;
  }
}

// ---------------------------------------------------------------- system
export class MissionSystem {
  constructor(game) {
    this.game = game;
    this.cur = null;
    this.beacons = new Beacons(game.scene); this.beacons.cam = game.camera;
    this.R = rng(Date.now() & 0xffff);
    this.offerCool = 0;
    this.tracks = TRACKS.map((t) => this.buildTrack(t));
    bus.on('carHit', (e) => { if (this.cur?.onHit && e.v === game.player.vehicle) this.cur.onHit(e.speed); });
    bus.on('pedHit', () => { if (this.cur?.onPedHit) this.cur.onPedHit(); });
    bus.on('photo', (info) => { if (this.cur?.onPhoto) this.cur.onPhoto(info); });
    bus.on('enterVehicle', () => this.cur?.onEnter?.());
    bus.on('exitVehicle', () => this.cur?.onExit?.());
  }

  buildTrack(t) {
    const net = this.game.net;
    let path = [];
    for (let i = 0; i < t.pts.length - 1; i++) {
      const r = net.route(t.pts[i][0], t.pts[i][1], t.pts[i + 1][0], t.pts[i + 1][1]) || [t.pts[i], t.pts[i + 1]];
      path = path.concat(i ? r.slice(1) : r);
    }
    // resample every ~6 m for smooth AI and checkpoints
    const out = [path[0]];
    for (let i = 1; i < path.length; i++) {
      const a = out[out.length - 1], b = path[i], d = Math.hypot(b[0] - a[0], b[1] - a[1]);
      const n = Math.floor(d / 6);
      for (let k = 1; k <= n; k++) out.push([a[0] + (b[0] - a[0]) * k / Math.max(n, 1), a[1] + (b[1] - a[1]) * k / Math.max(n, 1)]);
      if (Math.hypot(b[0] - out[out.length - 1][0], b[1] - out[out.length - 1][1]) > 0.5) out.push(b);
    }
    let len = 0; for (let i = 1; i < out.length; i++) len += Math.hypot(out[i][0] - out[i - 1][0], out[i][1] - out[i - 1][1]);
    // checkpoints every ~140 m
    const cps = []; let acc = 0;
    for (let i = 1; i < out.length; i++) { acc += Math.hypot(out[i][0] - out[i - 1][0], out[i][1] - out[i - 1][1]); if (acc > 140 || i === out.length - 1) { cps.push({ x: out[i][0], z: out[i][1], i }); acc = 0; } }
    // per-point lane offsets so AI racers drive in the right-hand lanes
    // (the route follows the road center, which on boulevards is a median)
    const lanes = out.map((pt, i) => {
      const q = out[Math.min(i + 2, out.length - 1)], o = out[Math.max(i - 2, 0)];
      let dx = q[0] - o[0], dz = q[1] - o[1]; const l = Math.hypot(dx, dz) || 1; dx /= l; dz /= l;
      const e = net.nearestEdge(pt[0], pt[1], 25);
      const sp = e && e.edge.spec;
      const inner = sp ? sp.median / 2 + sp.laneW * 0.5 : 1.7;
      const outer = sp && sp.lanes > 1 ? sp.median / 2 + sp.laneW * 1.5 : inner;
      return { rx: -dz, rz: dx, inner, outer };
    });
    return { ...t, path: out, lanes, cps, length: len };
  }

  rec(id) { const m = this.game.state.missions; return (m[id] = m[id] || { done: 0, best: null }); }
  saveData() { return null; }
  loadData() { /* missions are saved through state.missions */ }

  // ---------------------------------------------------------------- UI
  listHtml() {
    const g = this.game, s = g.state;
    const rows = MISSION_DEFS.map((d) => {
      const r = s.missions[d.id];
      const lock = s.level < d.minLevel;
      const giver = g.city.pois[d.giver];
      return `<div class="mrow"><div><b>${esc(d.name)}</b> ${r?.done ? `<span class="pill done">완료 ${r.done}회</span>` : ''}<div class="meta">${esc(d.desc)}${giver ? ' · 장소: ' + esc(giver.label) : ''}</div></div>
        <button class="btn alt" data-mission="${d.id}" ${lock ? 'disabled' : ''}>${lock ? `Lv ${d.minLevel}` : '위치 안내'}</button></div>`;
    }).join('');
    const cur = this.cur ? `<div class="mrow" style="border-color:var(--coral)"><div><b>진행 중: ${esc(this.cur.title)}</b><div class="meta">${esc(this.cur.obj || '')}</div></div><button class="btn" id="mAbort">포기</button></div>` : '';
    setTimeout(() => { const b = document.getElementById('mAbort'); if (b) b.onclick = () => { this.fail('임무를 포기했어요'); g.ui.closePanel(); }; }, 0);
    return `<div class="list">${cur}${rows}</div>`;
  }

  gotoGiver(id) {
    const d = DEF[id], p = this.game.city.pois[d.giver];
    if (id === 'tutorial') { this.startTutorial(); return; }
    if (p) { this.game.ui.setWaypoint(p.x, p.z, p.label); this.game.ui.toast('GPS: ' + p.label + '로 가세요', 'info'); }
  }

  // Mission offer panel at a giver POI.
  offer(kind) {
    const g = this.game, ui = g.ui;
    if (this.cur) { ui.toast('이미 진행 중인 임무가 있어요: ' + this.cur.title, 'warn'); return; }
    if (kind === 'race') {
      ui.openPanel('스트리트 밋 레이스', `<div class="list">${this.tracks.map((t, i) => {
        const r = g.state.missions['race_' + t.id];
        return `<div class="mrow"><div><b>${esc(t.name)}</b> ${r?.best ? `<span class="pill done">최고 ${fmtT(r.best)}</span>` : ''}<div class="meta">${esc(t.desc)} · ${(t.length / 1000 * t.laps).toFixed(1)}km · 1등 $${t.prize[0].toLocaleString()}</div></div>
        <div class="row"><button class="btn" data-race="${i}">AI와 레이스</button>${g.mp?.connected ? `<button class="btn alt" data-frace="${i}">친구와 레이스</button>` : ''}</div></div>`;
      }).join('')}</div><p class="meta" style="color:var(--dim)">차에 탄 상태에서 시작해요. 내 차가 없으면 대회용 차를 빌려줘요.</p>`);
      document.getElementById('panelBody').onclick = (e) => {
        const b = e.target.closest('button'); if (!b) return;
        if (b.dataset.race) { ui.closePanel(); this.start('race', { track: +b.dataset.race }); }
        if (b.dataset.frace) { ui.closePanel(); g.mp.proposeRace(+b.dataset.frace); }
      };
      return;
    }
    const d = DEF[kind];
    const r = g.state.missions[kind];
    ui.openPanel(d.name, `<p>${esc(d.desc)}</p>${r?.best ? `<p class="meta">최고 기록: ${typeof r.best === 'number' ? fmtT(r.best) : esc(r.best)}</p>` : ''}
      <div class="row"><button class="btn" id="mStart">시작하기</button><button class="btn alt" id="mNo">다음에</button></div>`);
    document.getElementById('mStart').onclick = () => { ui.closePanel(); this.start(kind); };
    document.getElementById('mNo').onclick = () => ui.closePanel();
  }

  // ---------------------------------------------------------------- lifecycle
  start(kind, opts = {}) {
    const g = this.game;
    if (this.cur) this.abort(true);
    const f = this['m_' + kind];
    if (!f) { log.warn('unknown mission', kind); return; }
    const m = { kind, t: 0, title: DEF[kind]?.name || kind, obj: '', targets: [], timer: null, progress: null };
    this.cur = m;
    try { f.call(this, m, opts); } catch (e) { log.error('mission start failed', e); this.cur = null; return; }
    if (this.cur === m) { g.audio?.sfx('missionStart'); bus.emit('missionStart', kind); }
  }

  complete(money, xp, sub = '') {
    const g = this.game, m = this.cur;
    if (!m) return;
    m.cleanup?.();
    this.cur = null;
    const r = this.rec(m.recId || m.kind);
    r.done++;
    if (m.best != null && (r.best == null || m.best < r.best)) r.best = m.best;
    g.ui.big('임무 성공!', (sub ? sub + ' · ' : '') + `+$${Math.round(money).toLocaleString()} · +${xp} XP`, 4);
    g.state.money += Math.round(money);
    g.progress.addXp(xp);
    g.audio?.sfx('missionPass');
    g.ui.setMission(null); g.ui.markers = []; this.beacons.set([], g.ground, 0);
    g.saves.autosave('mission');
    bus.emit('missionComplete', m.kind);
  }

  fail(reason) {
    const g = this.game, m = this.cur;
    if (!m) return;
    m.cleanup?.();
    this.cur = null;
    g.ui.big('임무 실패', reason, 3.5);
    g.audio?.sfx('missionFail');
    g.ui.setMission(null); g.ui.markers = []; this.beacons.set([], g.ground, 0);
    bus.emit('missionFail', m.kind);
  }

  abort(silent) {
    if (!this.cur) return;
    this.cur.cleanup?.();
    this.cur = null;
    if (!silent) this.game.ui.toast('임무를 취소했어요', 'info');
    this.game.ui?.setMission(null);
    if (this.game.ui) this.game.ui.markers = [];
    this.beacons.set([], this.game.ground, 0);
  }

  update(dt) {
    const g = this.game, m = this.cur;
    if (!m) return;
    m.t += dt;
    if (m.timer != null && !m.timerPaused) {
      m.timer -= dt;
      if (m.timer <= 0) { m.timer = 0; this.fail(m.timeoutMsg || '시간이 다 됐어요'); return; }
    }
    try { m.step?.(dt); } catch (e) { log.error('mission step', e); this.fail('오류로 임무가 중단됐어요'); return; }
    if (this.cur !== m) return;
    g.ui.setMission({ title: m.title, obj: m.obj, timer: m.timer, progress: m.progress });
    g.ui.markers = m.targets.map((t) => ({ x: t.x, z: t.z, color: t.mapColor }));
    this.beacons.set(m.targets, g.ground, g.time);
  }

  // helpers
  focus() { const p = this.game.player; return p.vehicle || p; }
  near(t, r) { const f = this.focus(); return Math.hypot(f.x - t.x, f.z - t.z) < r; }
  roadPointNear(x, z, minD, maxD) {
    const g = this.game, R = this.R;
    for (let i = 0; i < 40; i++) {
      const a = R() * Math.PI * 2, d = R.range(minD, maxD);
      const e = g.net.nearestEdge(x + Math.cos(a) * d, z + Math.sin(a) * d, 60);
      if (!e || e.edge.type === 'highway' || e.edge.type === 'mountain') continue;
      // curb side of the road (right side of the edge direction)
      const off = e.edge.spec.half + 1.2;
      const px = e.x - e.dz * off, pz = e.z + e.dx * off;
      if (g.col.insideBuilding(px, pz, 0.5)) continue;
      return { x: px, z: pz, road: { x: e.x - e.dz * (off - 2.6), z: e.z + e.dx * (off - 2.6) } };
    }
    return null;
  }

  // ================================================================ tutorial
  startTutorial() {
    if (this.game.state.tutorialDone && this.cur?.kind !== 'tutorial') { /* replay allowed */ }
    this.start('tutorial');
  }
  m_tutorial(m) {
    const g = this.game, ui = g.ui;
    const garage = g.city.pois.garage, cafe = g.city.pois.cafe;
    let step = 0;
    const steps = [
      { obj: 'WASD로 걷고 마우스로 둘러보세요. 표시된 차고로 가세요', target: () => ({ x: garage.x + 5, z: garage.z - 4 }), done: () => this.near({ x: garage.x + 5, z: garage.z - 4 }, 7) },
      { obj: '내 차에 다가가 F 키로 타세요', target: () => { const v = g.places.activeVehicle(); return v ? { x: v.x, z: v.z, short: true, color: 0x3fe0d0 } : null; }, done: () => !!g.player.vehicle },
      { obj: 'W 가속, S 브레이크/후진, A D 조향, Space 핸드브레이크. 해변의 선라이즈 커피로 운전하세요 (지도 M)', target: () => ({ x: cafe.x, z: cafe.z }), done: () => this.near(cafe, 18), enter: () => ui.setWaypoint(cafe.x, cafe.z, '선라이즈 커피') },
    ];
    const enterStep = () => { steps[step].enter?.(); m.obj = steps[step].obj; };
    enterStep();
    ui.subtitle('튜토리얼: 화면 위 목표를 따라가 보세요. 언제든 ESC로 일시정지할 수 있어요.', 5);
    m.step = () => {
      const s = steps[step];
      const t = s.target();
      m.targets = t ? [t] : [];
      m.progress = step / steps.length;
      if (s.done()) {
        step++;
        g.audio?.sfx('checkpoint');
        if (step >= steps.length) { g.state.tutorialDone = true; ui.clearWaypoint(); this.complete(DEF.tutorial.reward, DEF.tutorial.xp, '이제 자유롭게 도시를 즐겨보세요. 휴대폰(G)에서 임무를 찾을 수 있어요'); return; }
        enterStep();
      }
    };
  }

  // ================================================================ taxi
  m_taxi(m) {
    const g = this.game, ui = g.ui;
    m.title = '노바 택시';
    let phase = 'find', pax = null, dest = null, fare = 0, comfort = 1, served = 0, earned = 0;
    const newFare = () => {
      const f = this.focus();
      pax = this.roadPointNear(f.x, f.z, 120, 380);
      if (!pax) { this.fail('근처에 손님이 없어요'); return; }
      phase = 'pickup'; comfort = 1;
      m.timer = null;
      ui.toast('새 손님 호출! 표시된 곳으로 가세요', 'info');
    };
    m.onHit = (sp) => { if (phase === 'ride' && sp > 4) { comfort = Math.max(0, comfort - sp * 0.025); ui.subtitle(['손님: 으악, 조심해요!', '손님: 살살 운전해 주세요!', '손님: 사고 나는 줄 알았어요!'][served % 3], 2); } };
    m.onPedHit = () => { if (phase === 'ride') comfort = Math.max(0, comfort - 0.3); };
    m.onExit = () => { if (phase === 'ride') { this.fail('손님을 두고 내렸어요'); } else if (served > 0) this.complete(0, 0, `택시 영업 종료 · 손님 ${served}명, 총 수입 $${earned}`); };
    if (!g.player.vehicle) {
      // lend a company taxi next to the depot
      const d = g.city.pois.taxi;
      const v = g.vehicles.spawn('taxi', { x: d.x, z: d.z + 4, yaw: Math.PI / 2, kind: 'parked', color: '#f6c431' });
      v.company = true;
      ui.toast('회사 택시를 빌려줬어요. F로 타세요', 'info');
      m.targets = [{ x: v.x, z: v.z, short: true, color: 0x3fe0d0 }];
      phase = 'board';
    } else newFare();
    m.obj = '택시에 타세요';
    m.step = () => {
      const v = g.player.vehicle;
      if (phase === 'board') { if (v) newFare(); return; }
      if (!v) { m.obj = '차에 다시 타세요'; return; }
      if (phase === 'pickup') {
        m.obj = '손님을 태우러 가세요 (가까이 가서 정차)';
        m.targets = [{ x: pax.x, z: pax.z, short: true, color: 0xffd166 }];
        if (this.near(pax, 9) && v.speed < 1.5) {
          const f = this.focus();
          const d = this.roadPointNear(f.x, f.z, 350, 950);
          if (!d) { this.fail('목적지를 찾지 못했어요'); return; }
          dest = d; phase = 'ride';
          const dist = Math.hypot(d.x - pax.x, d.z - pax.z);
          fare = Math.round(60 + dist * 0.45 * (v.model.id === 'taxi' ? 1.25 : 1));
          m.timer = Math.round(25 + dist / 11);
          ui.subtitle(['손님: 안녕하세요! 여기로 가 주세요.', '손님: 좀 급해요, 부탁해요!', '손님: 천천히 가도 괜찮아요.'][served % 3], 3);
          ui.setWaypoint(d.x, d.z, '손님 목적지');
          g.audio?.sfx('door');
        }
      } else if (phase === 'ride') {
        m.obj = `손님을 목적지까지 · 요금 $${fare} · 승차감 ${Math.round(comfort * 100)}%`;
        m.targets = [{ x: dest.x, z: dest.z, short: true }];
        m.progress = comfort;
        if (v.speed > 33) comfort = Math.max(0, comfort - 0.02 * (1 / 60));
        if (this.near(dest, 10) && v.speed < 1.5) {
          const tip = Math.round(fare * (0.1 + comfort * 0.4) * (m.timer > 15 ? 1.3 : 1));
          served++; earned += fare + tip;
          g.state.stats.taxi++;
          g.progress.addMoney(fare + tip, `요금 $${fare} + 팁 $${tip}`);
          g.progress.addXp(25 + Math.round(comfort * 20));
          ui.clearWaypoint();
          ui.subtitle('손님: 감사합니다! 좋은 하루 보내세요.', 2.5);
          g.audio?.sfx('door');
          phase = 'find'; m.timer = null;
          setTimeout(() => { if (this.cur === m) newFare(); }, 2500);
        }
      } else if (phase === 'find') { m.obj = '다음 손님을 기다리는 중... (내리면 영업 종료)'; m.targets = []; }
    };
    m.cleanup = () => { ui.clearWaypoint(); };
  }

  // ================================================================ delivery
  m_delivery(m) {
    const g = this.game, ui = g.ui;
    const cafe = g.city.pois.cafe;
    const R = this.R;
    const spots = (g.city.houseSpots || []).concat(Object.values(g.city.pois)).filter((p) => { const d = Math.hypot(p.x - cafe.x, p.z - cafe.z); return d > 200 && d < 1100; });
    const drops = [];
    for (let i = 0; i < 3 && spots.length; i++) drops.push(spots.splice(R.int(0, spots.length - 1), 1)[0]);
    if (drops.length < 3) { this.fail('배달할 곳을 찾지 못했어요'); return; }
    let k = 0, coffee = 1;
    m.timer = 200; m.title = '선라이즈 커피 배달';
    m.onHit = (sp) => { if (sp > 4) { coffee = Math.max(0, coffee - sp * 0.03); ui.toast('커피가 쏟아지고 있어요!', 'warn'); if (coffee <= 0) this.fail('커피를 다 쏟았어요'); } };
    ui.setWaypoint(drops[0].x, drops[0].z, '배달지');
    m.step = () => {
      const d = drops[k];
      m.obj = `배달 ${k + 1}/3 · 커피 상태 ${Math.round(coffee * 100)}% · 차나 걸어서 배달`;
      m.progress = coffee;
      m.targets = [{ x: d.x, z: d.z, short: true, color: 0xffb347 }];
      const v = g.player.vehicle;
      if (v && v.airTime > 0.6) { coffee = Math.max(0, coffee - 0.004); }
      if (this.near(d, v ? 12 : 5) && (!v || v.speed < 2)) {
        k++; g.audio?.sfx('checkpoint');
        g.progress.addMoney(60, '배달 팁');
        if (k >= 3) {
          g.state.stats.deliveries += 3;
          m.best = 200 - m.timer;
          ui.clearWaypoint();
          this.complete(DEF.delivery.reward * (0.6 + coffee * 0.4), DEF.delivery.xp, `남은 시간 ${fmtT(m.timer)}`);
          return;
        }
        ui.setWaypoint(drops[k].x, drops[k].z, '배달지');
        m.timer += 25;
      }
    };
    m.cleanup = () => ui.clearWaypoint();
  }

  // ================================================================ photo
  m_photo(m) {
    const g = this.game, ui = g.ui;
    const done = new Set(g.state.missions.photo?.shots || []);
    const pool = LANDMARKS.filter((l) => l.photo && !done.has(l.id));
    const list = pool.length ? pool : LANDMARKS.filter((l) => l.photo);
    const target = list[(this.R() * list.length) | 0];
    m.title = '포토 클럽 의뢰';
    m.obj = `"${target.name}" 사진을 찍어 오세요. 근처에서 P로 사진 모드, 클릭으로 촬영`;
    m.targets = [{ x: target.x, z: target.z, color: 0x4cc9f0, mapColor: '#4cc9f0' }];
    ui.setWaypoint(target.x, target.z, target.name);
    m.onPhoto = (info) => {
      if (info.landmarks.includes(target.id)) {
        const r = this.rec('photo'); r.shots = r.shots || []; if (!r.shots.includes(target.id)) r.shots.push(target.id);
        ui.clearWaypoint();
        this.complete(DEF.photo.reward + Math.round(info.quality * 200), DEF.photo.xp, `${target.name} 사진 완성 · 구도 점수 ${Math.round(info.quality * 100)}`);
      } else ui.toast(`${target.name}이(가) 화면 가운데 잘 보이게 찍어 주세요`, 'warn');
    };
    m.step = () => {};
    m.cleanup = () => ui.clearWaypoint();
  }

  // ================================================================ tour guide
  m_tour(m) {
    const g = this.game, ui = g.ui;
    if (!g.player.vehicle) { ui.toast('차를 타고 와서 다시 말을 걸어 주세요', 'warn'); this.cur = null; return; }
    const office = g.city.pois.tour;
    const cand = LANDMARKS.filter((l) => TOUR_FACTS[l.id]).sort((a, b) => Math.hypot(a.x - office.x, a.z - office.z) - Math.hypot(b.x - office.x, b.z - office.z)).slice(0, 6);
    const stops = [];
    while (stops.length < 3 && cand.length) stops.push(cand.splice((this.R() * Math.min(cand.length, 4)) | 0, 1)[0]);
    let k = 0, comfort = 1, slowT = 0, lastV = 0;
    m.title = '관광 가이드';
    m.timer = 420;
    ui.subtitle('관광객: 안녕하세요! 오늘 잘 부탁드려요.', 3);
    ui.setWaypoint(stops[0].x, stops[0].z, stops[0].name);
    m.onHit = (sp) => { if (sp > 3) { comfort = Math.max(0, comfort - sp * 0.03); ui.subtitle('관광객: 깜짝이야! 안전 운전 부탁해요.', 2); } };
    m.onExit = () => this.fail('관광객을 두고 내렸어요');
    m.step = (dt) => {
      const v = g.player.vehicle; if (!v) return;
      const s = stops[k];
      const a = Math.abs(v.speed - lastV) / Math.max(dt, 1e-3); lastV = v.speed;
      if (a > 9) comfort = Math.max(0, comfort - 0.004);
      if (v.speed > 25) comfort = Math.max(0, comfort - 0.0015);
      m.progress = comfort;
      m.obj = `명소 ${k + 1}/3: ${s.name} · 근처에서 천천히 (시속 30km 이하) · 만족도 ${Math.round(comfort * 100)}%`;
      m.targets = [{ x: s.x, z: s.z, color: 0x06d6a0, size: 2 }];
      if (this.near(s, 90) && v.speed < 8.4) {
        slowT += dt;
        if (slowT > 0.2 && slowT - dt <= 0.2) ui.subtitle('가이드: ' + TOUR_FACTS[s.id], 6);
        if (slowT > 5) {
          slowT = 0; k++; g.audio?.sfx('checkpoint'); g.progress.addXp(10);
          if (k >= 3) { ui.clearWaypoint(); m.best = 420 - m.timer; this.complete(DEF.tour.reward * (0.5 + comfort * 0.7), DEF.tour.xp, `관광객 만족도 ${Math.round(comfort * 100)}%`); return; }
          ui.setWaypoint(stops[k].x, stops[k].z, stops[k].name);
        }
      } else slowT = Math.max(0, slowT - dt * 0.5);
    };
    m.cleanup = () => ui.clearWaypoint();
  }

  // ================================================================ safe driving
  m_safe(m) {
    const g = this.game, ui = g.ui;
    if (!g.player.vehicle) { ui.toast('차를 타고 와서 다시 시도해 주세요', 'warn'); this.cur = null; return; }
    const f = this.focus();
    const d = this.roadPointNear(f.x, f.z, 700, 1100);
    if (!d) { this.fail('코스를 만들지 못했어요'); return; }
    const route = g.net.route(f.x, f.z, d.x, d.z);
    let len = 0; if (route) for (let i = 1; i < route.length; i++) len += Math.hypot(route[i][0] - route[i - 1][0], route[i][1] - route[i - 1][1]);
    m.timer = Math.round(30 + len / 10.5);
    m.title = '안전 운전 챌린지';
    let strikes = 0, overT = 0;
    ui.setWaypoint(d.x, d.z, '도착지');
    m.onHit = (sp) => { if (sp > 3) { strikes++; ui.toast(`충돌 경고 ${strikes}/3`, 'warn'); if (strikes >= 3) this.fail('충돌이 너무 많았어요'); } };
    m.onPedHit = () => this.fail('보행자와 부딪혔어요');
    m.step = (dt) => {
      const v = g.player.vehicle; if (!v) { m.obj = '차에 다시 타세요'; return; }
      const limit = 70 / 3.6;
      if (v.speed > limit) { overT += dt; if (overT > 3) { overT = 0; strikes++; ui.toast(`과속 경고 ${strikes}/3 (제한 70km/h)`, 'warn'); if (strikes >= 3) { this.fail('과속이 너무 많았어요'); return; } } } else overT = Math.max(0, overT - dt);
      m.obj = `사고 없이 도착하기 · 제한속도 70km/h · 경고 ${strikes}/3`;
      m.targets = [{ x: d.x, z: d.z, short: true }];
      if (this.near(d, 12)) { m.best = m.t; ui.clearWaypoint(); this.complete(DEF.safe.reward + (3 - strikes) * 100, DEF.safe.xp, `경고 ${strikes}회`); }
    };
    m.cleanup = () => ui.clearWaypoint();
  }

  // ================================================================ race
  m_race(m, opts) {
    const g = this.game, ui = g.ui;
    const T = this.tracks[opts.track ?? 0];
    m.title = T.name; m.recId = 'race_' + T.id;
    const start = T.path[0], next = T.path[Math.min(4, T.path.length - 1)];
    const yaw = Math.atan2(next[0] - start[0], next[1] - start[1]);
    const fx = Math.sin(yaw), fz = Math.cos(yaw);
    // player's car on the grid
    let v = g.player.vehicle;
    if (!v) {
      const cur = g.places.activeVehicle();
      if (cur && Math.hypot(cur.x - g.player.x, cur.z - g.player.z) < 60) v = cur;
      else { v = g.vehicles.spawn('vanta', { x: start[0], z: start[1], yaw, kind: 'parked', color: '#ef476f' }); v.company = true; }
      g.vehicles.enter(v);
    }
    // grid slots in the right-hand lanes (the route itself follows the road center)
    const L0 = T.lanes[0];
    const two = L0.outer - L0.inner > 1;
    const slots = two ? [[L0.inner, 0], [L0.outer, 0], [L0.inner, 1], [L0.outer, 1]] : [[L0.inner, 0], [L0.inner, 1], [L0.inner, 2], [L0.inner, 3]];
    const place = (veh, slot) => {
      const [lat, row] = slots[slot];
      veh.x = start[0] + L0.rx * lat - fx * row * 9; veh.z = start[1] + L0.rz * lat - fz * row * 9;
      veh.yaw = yaw; veh.vx = veh.vz = 0; veh.wR = 0; veh.y = g.ground.at(veh.x, veh.z, 999);
    };
    place(v, opts.friend && !opts.isHost ? 1 : 0);
    g.camRig.yaw = yaw;
    // AI rivals
    const racers = [];
    if (!opts.friend) {
      // rivals drive cars close in top speed to the player's car
      const myTop = v.stats.top;
      const pool = ['vanta', 'orion', 'kestrel', 'atlas', 'volt', 'marlin', 'regent', 'pico', 'rhino']
        .sort((a, b) => Math.abs(MODEL_BY_ID[a].stats.top - myTop) - Math.abs(MODEL_BY_ID[b].stats.top - myTop));
      const ids = pool.slice(0, 3);
      const strength = clamp(0.84 + g.state.level * 0.015, 0.85, 0.97);
      for (let i = 0; i < 3; i++) {
        const id = ids[i];
        const rv = g.vehicles.spawn(id, { x: 0, z: 0, kind: 'ai', color: MODEL_BY_ID[id].paints[(i + 1) % MODEL_BY_ID[id].paints.length] });
        place(rv, i + 1);
        rv.raceName = ['레드 스파크', '나이트 울프', '블루 제트'][i];
        racers.push(new Racer(rv, T.path, strength + i * 0.02, T.lanes));
      }
    }
    let cp = 0, lap = 1, count = 3.5, finished = false, pIdx = 0;
    const total = T.cps.length * T.laps;
    m.timerPaused = true;
    m.obj = '준비...';
    ui.clearWaypoint();
    m.onExit = () => this.fail('레이스 중에 차에서 내렸어요');
    m.step = (dt) => {
      if (count > 0) {
        const prev = Math.ceil(count);
        count -= dt;
        v.vx *= 0.5; v.vz *= 0.5;
        if (Math.ceil(count) !== prev && count > 0) { ui.big(String(Math.ceil(count)), T.name, 0.9); g.audio?.sfx('count'); }
        if (count <= 0) { ui.big('출발!', '', 1); g.audio?.sfx('go'); m.raceT = 0; }
        m.targets = [T.cps[0]];
        return;
      }
      m.raceT += dt;
      // player's fine progress along the path, capped at the next checkpoint
      while (pIdx < T.path.length - 1) {
        const a = T.path[pIdx], b = T.path[pIdx + 1], dx = b[0] - a[0], dz = b[1] - a[1];
        if ((v.x - a[0]) * dx + (v.z - a[1]) * dz > dx * dx + dz * dz) pIdx++; else break;
      }
      const capIdx = T.cps[cp] ? T.cps[cp].i : T.path.length;
      const fineProg = lap - 1 + Math.min(pIdx, capIdx) / T.path.length;
      for (const r of racers) {
        if (r.done) { r.v.ctrl.throttle = 0; r.v.ctrl.brake = 1; continue; }
        // gentle catch-up: leaders ease off a little, stragglers push a little
        const rubber = clamp(1 - ((r.progress || 0) - fineProg) * 2.5, 0.86, 1.08);
        r.drive(dt, g, rubber);
        const prog = (r.lap || 1) - 1 + r.idx / T.path.length;
        if (r.idx >= T.path.length - 2) { r.lap = (r.lap || 1) + 1; if (r.lap > T.laps) { r.done = true; r.finishT = m.raceT; } else r.idx = 0; }
        r.progress = prog;
      }
      const target = T.cps[cp];
      m.targets = [{ ...target, color: 0xffd166 }, T.cps[cp + 1] ? { ...T.cps[cp + 1], color: 0xff4d6d, short: true } : null].filter(Boolean);
      if (this.near(target, 14)) {
        cp++; g.audio?.sfx('checkpoint');
        if (cp >= T.cps.length) {
          if (lap >= T.laps) finished = true;
          else { lap++; cp = 0; pIdx = 0; ui.toast(`${lap}바퀴째!`, 'info'); }
        }
      }
      const myProg = finished ? lap : fineProg;
      const ahead = racers.filter((r) => r.done || r.progress > myProg).length + (opts.friend && g.mp.friendRaceAhead(myProg) ? 1 : 0);
      const pos = ahead + 1, n = racers.length + 1 + (opts.friend ? 1 : 0);
      m.obj = `${pos}위 / ${n} · 체크포인트 ${Math.min(total, (lap - 1) * T.cps.length + cp + 1)}/${total} · ${fmtT(m.raceT)}`;
      m.progress = ((lap - 1) * T.cps.length + cp) / total;
      if (opts.friend) g.mp.reportRace(myProg, finished ? m.raceT : 0);
      if (finished) {
        m.best = m.raceT;
        const prize = T.prize[Math.min(pos - 1, 2)] || 0;
        if (pos === 1) g.state.stats.races++;
        this.complete(prize, pos === 1 ? 120 : pos === 2 ? 70 : 40, `${pos}위로 완주 · 기록 ${fmtT(m.raceT)}`);
      }
    };
    m.cleanup = () => { for (const r of racers) g.vehicles.remove(r.v); };
  }
}
installContracts(MissionSystem);
