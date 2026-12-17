// Heists: the jewellery store (smash the display cases), the bank (hold the
// lobby while the vault drill runs) and the armoured cash truck that drives
// the city now and then (stop it, open the back, grab the cash).
import * as THREE from 'three';
import { clamp } from '../utils/math.js';
import { isGun } from './weapons.js';
import { signTexture } from './crime.js';
import { U } from '../core/materials.js';
import { GRID_X } from '../world/layout.js';
import { bus } from '../core/log.js';

const $ = (id) => document.getElementById(id);
// [kind, block i, block j, label, sign, sub, bg, fg, x offset]
const HEIST_SITES = [
  ['jewel', 9, 9, '벨라 주얼리', 'BELLA', '보석 · 시계', '#1d1a16', '#e6c35c', -14],
  ['bank', 7, 6, '노바 퍼스트 뱅크', 'NOVA FIRST', '은행', '#0f3b2a', '#f1f3ee', 0],
  ['dice', 9, 11, '럭키 세븐 (뒷골목 도박장)', 'LUCKY 7', '회원 전용', '#1a0f24', '#d0a5ff', 30],
];
const TRUCK_EVERY = [200, 330];

export class Heists {
  constructor(game) {
    this.game = game;
    this.R = game.crime.R;
    this.sites = [];
    this.active = null;     // running heist
    this.cool = {};         // site id -> game time when it can be robbed again
    this.truck = null;      // { v, stopped, open, guards, t }
    this.truckT = 90 + this.R() * 60;
    this.alarmT = 0;
    this.build();
    this.elBar = document.createElement('div');
    this.elBar.id = 'heistBar'; this.elBar.hidden = true;
    this.elBar.innerHTML = '<span id="heistTxt"></span><div><i id="heistFill"></i></div>';
    $('hud').appendChild(this.elBar);
    bus.on('playerMelee', ({ test }) => {
      const a = this.active;
      if (!a || a.kind !== 'jewel') return;
      const c = a.s.cases.find((o) => !o.smashed && test(o.x, o.z));
      if (c) this.smashCase(c, a.s);
    });
    bus.on('fighterDown', ({ f, byPlayer }) => { if (byPlayer && f.team === 'guard') this.game.crime.raise('guardDown', 2); });
  }

  // ---------------------------------------------------------------- places
  build() {
    const g = this.game, city = g.city, nx = GRID_X.length - 1;
    const glass = new THREE.MeshPhysicalMaterial({ color: 0xdff3ff, roughness: 0.05, transmission: 0, transparent: true, opacity: 0.32, metalness: 0, envMapIntensity: 1.2 });
    const wood = new THREE.MeshStandardMaterial({ color: 0xe9e4da, roughness: 0.35 });
    const brass = new THREE.MeshStandardMaterial({ color: 0xc9a227, roughness: 0.3, metalness: 1 });
    const velvet = new THREE.MeshStandardMaterial({ color: 0x3a0f1a, roughness: 0.9 });
    const gold = new THREE.MeshStandardMaterial({ color: 0xffd36b, roughness: 0.25, metalness: 1, emissive: 0x3a2a00, emissiveIntensity: 0.5 });
    const gem = new THREE.MeshStandardMaterial({ color: 0xbfe8ff, roughness: 0.05, metalness: 0.2, emissive: 0x2a5d80, emissiveIntensity: 0.8 });
    for (const [kind, i, j, label, sign, sub, bg, fg, off] of HEIST_SITES) {
      const b = city.blocks[j * nx + i];
      if (!b) continue;
      const x = b.cx + off, z = b.oz0 + b.sw.N * 0.5, y = g.ground.at(x, z, 999);
      const s = { id: kind, kind, x, z, y, label, b, face: b.lz0, cases: [], guards: [] };
      this.sites.push(s);
      const poi = { x, z, label, icon: kind, text: (inCar) => (inCar ? null : this.siteText(s)), onInteract: () => this.siteInteract(s) };
      city.pois['heist_' + kind] = poi;
      // facade sign that glows at night
      const mat = new THREE.MeshStandardMaterial({ map: signTexture(sign, sub, bg, fg), roughness: 0.5 });
      mat.onBeforeCompile = (sh) => {
        sh.uniforms.uNight = U.uNight;
        sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform float uNight;')
          .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n totalEmissiveRadiance += diffuseColor.rgb * (0.15 + uNight * 1.4);');
      };
      const sg = new THREE.Mesh(new THREE.PlaneGeometry(kind === 'bank' ? 8 : kind === 'dice' ? 3.2 : 6.4, kind === 'bank' ? 2 : kind === 'dice' ? 0.8 : 1.6), mat);
      sg.position.set(x, y + (kind === 'bank' ? 5.2 : kind === 'dice' ? 2.9 : 4.2), b.lz0 - 0.25); sg.rotation.y = Math.PI;
      g.scene.add(sg);
      if (kind === 'bank') {
        // columns and steps in front of the doors
        const stone = new THREE.MeshStandardMaterial({ color: 0xd9d4c8, roughness: 0.7 });
        for (const k of [-3.6, -1.2, 1.2, 3.6]) { const c = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.32, 4.4, 14), stone); c.position.set(x + k, y + 2.2, b.lz0 - 1.4); c.castShadow = true; g.scene.add(c); }
        const lintel = new THREE.Mesh(new THREE.BoxGeometry(9.2, 0.5, 1.8), stone); lintel.position.set(x, y + 4.6, b.lz0 - 0.95); lintel.castShadow = true; g.scene.add(lintel);
        const step = new THREE.Mesh(new THREE.BoxGeometry(9.2, 0.16, 1.9), stone); step.position.set(x, y + 0.08, b.lz0 - 0.95); step.receiveShadow = true; g.scene.add(step);
        const door = new THREE.Mesh(new THREE.BoxGeometry(2.4, 2.8, 0.1), new THREE.MeshStandardMaterial({ color: 0x1b2a24, roughness: 0.3, metalness: 0.6 })); door.position.set(x, y + 1.4, b.lz0 - 0.06); g.scene.add(door);
      } else if (kind === 'dice') {
        // a plain steel door with a peephole and a bouncer
        const door = new THREE.Mesh(new THREE.BoxGeometry(1.3, 2.3, 0.08), new THREE.MeshStandardMaterial({ color: 0x2b2b30, roughness: 0.5, metalness: 0.7 })); door.position.set(x, y + 1.15, b.lz0 - 0.05); g.scene.add(door);
        s.bouncer = { x: x + 1.4, z: b.lz0 - 0.8 };
      } else {
        // awning and four display windows along the facade
        const aw = new THREE.Mesh(new THREE.BoxGeometry(11, 0.18, 1.8), new THREE.MeshStandardMaterial({ color: 0x14110e, roughness: 0.6 }));
        aw.position.set(x, y + 3.3, b.lz0 - 0.9); aw.castShadow = true; g.scene.add(aw);
        for (let k = 0; k < 4; k++) {
          const cx = x - 4.2 + k * 2.8, cz = b.lz0 - 0.45;
          const base = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.9, 0.75), wood); base.position.set(cx, y + 0.45, cz); base.castShadow = true; g.scene.add(base);
          const top = new THREE.Mesh(new THREE.BoxGeometry(2.1, 0.04, 0.68), velvet); top.position.set(cx, y + 0.92, cz); g.scene.add(top);
          const rim = new THREE.Mesh(new THREE.BoxGeometry(2.24, 0.05, 0.79), brass); rim.position.set(cx, y + 0.88, cz); g.scene.add(rim);
          const items = new THREE.Group();
          for (let n = 0; n < 5; n++) {
            const ring = new THREE.Mesh(n % 2 ? new THREE.TorusGeometry(0.07, 0.018, 8, 18) : new THREE.OctahedronGeometry(0.06), n % 2 ? gold : gem);
            ring.position.set(cx - 0.8 + n * 0.4, y + 1.0, cz); ring.rotation.x = n % 2 ? Math.PI / 2.3 : 0; items.add(ring);
          }
          g.scene.add(items);
          const lid = new THREE.Mesh(new THREE.BoxGeometry(2.14, 0.5, 0.7), glass); lid.position.set(cx, y + 1.18, cz); g.scene.add(lid);
          s.cases.push({ x: cx, z: cz - 0.6, lid, items, smashed: false });
        }
      }
    }
  }

  siteText(s) {
    const armed = isGun(this.game.crime.weapon);
    if (this.active?.s === s) return null;
    const cool = this.cool[s.id] > this.game.time;
    if (s.kind === 'jewel') return armed && !cool ? `${s.label} 털기` : `${s.label} 둘러보기`;
    if (s.kind === 'bank') return armed && !cool ? `${s.label} 금고 털기` : `${s.label} ATM`;
    if (s.kind === 'dice') return '뒷골목 도박장 들어가기 (주사위)';
    return s.label;
  }

  siteInteract(s) {
    const g = this.game, armed = isGun(g.crime.weapon), cool = this.cool[s.id] > g.time;
    if (s.kind === 'dice') return this.openDice(s);
    if (this.active || g.missions.cur) { if (g.missions.cur) g.ui.toast('지금 하는 일을 먼저 끝내세요', 'info'); return; }
    if (!armed || cool) {
      if (s.kind === 'jewel') g.ui.subtitle(cool ? '점원: 경찰 조사 중이라 오늘은 영업 안 해요.' : '점원: 천천히 둘러보세요. 저 다이아몬드는 $48,000이에요.', 3.5);
      else g.ui.subtitle(cool ? 'ATM 화면: 점검 중입니다.' : `ATM 화면: 잔액 $${Math.round(g.state.money).toLocaleString()}`, 3);
      return;
    }
    if (s.kind === 'jewel') this.startJewel(s); else this.startBank(s);
  }

  // ---------------------------------------------------------------- dice den
  openDice(s, last = '') {
    const g = this.game, ui = g.ui, cr = g.crime;
    if (cr.level > 0) { ui.subtitle('문지기: 경찰 달고 온 놈은 안 받아. 꺼져.', 2.5); return; }
    const money = g.state.money;
    const bets = [100, 500, 1000, 5000];
    const picks = [['odd', '홀', 2], ['even', '짝', 2], ['high', '8 이상', 2.4], ['low', '6 이하', 2.4], ['seven', '딱 7', 5], ['double', '같은 눈', 5.5]];
    this.diceBet = this.diceBet || 100;
    ui.openPanel(s.label, `<p class="lead">주사위 두 개를 굴려요. 맞히면 건 돈의 배수를 돌려받아요. 가진 돈 $${Math.round(money).toLocaleString()}</p>
      ${last ? `<div class="dice-res">${last}</div>` : ''}
      <div class="row" style="margin:8px 0">${bets.map((b) => `<button class="btn ${b === this.diceBet ? '' : 'alt'}" data-bet="${b}">$${b.toLocaleString()}</button>`).join('')}</div>
      <div class="list">${picks.map(([k, n, x]) => `<div class="mrow"><div><b>${n}</b><div class="meta">${x}배</div></div><button class="btn" data-roll="${k}">굴리기</button></div>`).join('')}</div>
      <p class="meta">불법 도박장이라 가끔 경찰이 단속 나와요.</p>`);
    document.getElementById('panelBody').onclick = (e) => {
      const t = e.target.closest('button'); if (!t) return;
      if (t.dataset.bet) { this.diceBet = +t.dataset.bet; return this.openDice(s, last); }
      const k = t.dataset.roll; if (!k) return;
      const bet = this.diceBet;
      if (!g.progress.spend(bet, '도박')) return;
      g.audio?.sfx('dice');
      const a = 1 + Math.floor(this.R() * 6), b = 1 + Math.floor(this.R() * 6), sum = a + b;
      const win = { odd: sum % 2 === 1, even: sum % 2 === 0, high: sum >= 8, low: sum <= 6, seven: sum === 7, double: a === b }[k];
      const mult = picks.find((p) => p[0] === k)[2];
      const face = ['⚀', '⚁', '⚂', '⚃', '⚄', '⚅'];
      let msg = `<span class="dice">${face[a - 1]} ${face[b - 1]}</span> 합 ${sum} · `;
      if (win) { const pay = Math.round(bet * mult); g.progress.addMoney(pay, '도박 당첨'); setTimeout(() => g.audio?.sfx('cash'), 550); msg += `<b style="color:#3ecf7a">당첨! +$${pay.toLocaleString()}</b>`; }
      else { setTimeout(() => g.audio?.sfx('dry'), 550); msg += `<b style="color:#ff6b6b">꽝 -$${bet.toLocaleString()}</b>`; }
      g.state.stats.gamble = (g.state.stats.gamble || 0) + 1;
      // a raid now and then
      if (this.R() < 0.04) { ui.closePanel(); ui.toast('경찰 단속이다! 도망쳐요!', 'warn'); g.crime.raise('threat', 1); return; }
      this.openDice(s, msg);
    };
  }

  guardsAt(s, n, weapon) {
    const g = this.game, out = [];
    for (let k = 0; k < n; k++) {
      const side = k % 2 ? 1 : -1, x = s.x + side * (3 + k), z = s.face - 2.6 - (k > 1 ? 1.5 : 0);
      out.push(g.underworld.spawn({ team: 'guard', x, z, yaw: Math.PI, avatar: k % 2 ? 'm_business1' : 'm_police', weapon: k === 2 ? 'smg' : weapon, acc: 0.24, loot: 40, alerted: true, group: 'heist_' + s.id, tag: 'guard', leash: 60, keep: 8 }));
    }
    return out;
  }

  // ---------------------------------------------------------------- jewellery
  startJewel(s) {
    const g = this.game;
    this.active = { s, kind: 'jewel', t: 0, take: 0, alarm: true };
    s.guards = this.guardsAt(s, 2, 'pistol');
    g.ui.subtitle('점원: 꺄악! 알람 눌렀어요! 경찰이 곧 와요!', 3);
    g.ui.toast('진열장 4개를 깨서 보석을 챙기세요 (가까이서 E 또는 주먹·방망이)', 'info');
    g.crime.report('heist', s.x, s.z, 6);
    g.crime.panic(s.x, s.z, 35);
    g.audio?.sfx('alarm', { x: s.x, z: s.z });
  }
  smashCase(c, s) {
    const g = this.game;
    c.smashed = true; c.lid.visible = false; c.items.visible = false;
    g.audio?.sfx('glass', { x: c.x, z: c.z });
    g.crime.spark(c.x, s.y + 1.2, c.z + 0.6, 0xd8f0ff, 0.4, 0.35, 1);
    const cash = 900 + Math.round(this.R() * 900);
    this.active.take += cash;
    g.progress.addMoney(cash, '보석');
    g.audio?.sfx('cash');
  }
  updateJewel(dt) {
    const a = this.active, s = a.s, g = this.game, p = g.player, cr = g.crime;
    const left = s.cases.filter((c) => !c.smashed);
    // nearest case under reach
    let near = null, nd = 1.9;
    for (const c of left) { const d = Math.hypot(p.x - c.x, p.z - c.z); if (d < nd) { nd = d; near = c; } }
    if (near && !p.vehicle) {
      g.ui.prompt('interact', '진열장 깨기', 3);
      if (g.input.pressed('interact')) { p.human.punchT = 0.45; this.smashCase(near, s); }
    }
    this.bar(`진열장 ${s.cases.length - left.length} / ${s.cases.length}  ·  $${a.take.toLocaleString()}`, 1 - left.length / s.cases.length);
    const d = Math.hypot(p.x - s.x, p.z - s.z);
    if (!left.length) {
      cr.raise('heist', 3);
      g.progress.addXp?.(60);
      g.ui.big('보석상 털기 성공', `$${a.take.toLocaleString()} · 경찰을 따돌리세요`, 3);
      return this.finish(15 * 60);
    }
    if (d > 45 || cr.endKind) { g.ui.toast(a.take ? `보석상에서 도망쳤어요 ($${a.take.toLocaleString()})` : '보석상 털기 실패', 'warn'); return this.finish(8 * 60); }
  }

  // ---------------------------------------------------------------- bank
  startBank(s) {
    const g = this.game;
    this.active = { s, kind: 'bank', t: 0, dur: 32, take: 0 };
    s.guards = this.guardsAt(s, 3, 'pistol');
    g.ui.subtitle('은행원: 쏘지 마세요! 금고는 시간 잠금이라 바로 안 열려요...', 3.5);
    g.ui.toast('드릴이 금고를 뚫는 동안 은행 앞을 지키세요 (10m 안)', 'info');
    g.crime.raise('heist', 3);
    g.crime.panic(s.x, s.z, 50);
  }
  updateBank(dt) {
    const a = this.active, s = a.s, g = this.game, p = g.player, cr = g.crime;
    const f = p.vehicle || p;
    const d = Math.hypot(f.x - s.x, f.z - (s.face - 2));
    if (d < 10 && !p.vehicle) {
      a.t += dt;
      a.drillT = (a.drillT || 0) - dt;
      if (a.drillT <= 0) { a.drillT = 0.6; g.audio?.sfx('drill', { x: s.x, z: s.z, vol: 0.7 }); }
      // more police the longer it takes
      if (a.t > a.dur * 0.5 && !a.half) { a.half = true; cr.raise('heist', 4); g.ui.subtitle('무전: 은행 강도 진행 중, 전 순찰차 출동!', 2.5); }
    }
    this.bar(d < 10 ? `금고 드릴 ${Math.round(a.t / a.dur * 100)}%` : '은행 앞으로 돌아가세요!', a.t / a.dur);
    if (a.t >= a.dur) {
      const cash = 9000 + Math.round(this.R() * 7000);
      for (let k = 0; k < 4; k++) g.underworld.dropCash(s.x - 1.5 + k, s.face - 1.6, Math.round(cash / 4));
      g.audio?.sfx('cash');
      g.ui.big('금고 열림', `현금 $${cash.toLocaleString()} 을(를) 챙기세요`, 3);
      cr.raise('heist', 4);
      g.progress.addXp?.(100);
      return this.finish(20 * 60);
    }
    if (d > 60 || cr.endKind) { g.ui.toast('은행 털기 실패', 'warn'); return this.finish(10 * 60); }
  }

  reset() {
    if (this.active) { this.active = null; this.elBar.hidden = true; }
    if (this.truck) { this.truck = null; }
    for (const s of this.sites) { s.guards = []; s.doorman = null; }
  }
  finish(cool) {
    const a = this.active;
    this.cool[a.s.id] = this.game.time + cool;
    this.active = null;
    this.elBar.hidden = true;
  }
  bar(txt, k) {
    this.elBar.hidden = false;
    $('heistTxt').textContent = txt;
    $('heistFill').style.width = (clamp(k, 0, 1) * 100).toFixed(1) + '%';
  }

  // ---------------------------------------------------------------- armoured truck
  spawnTruck() {
    const g = this.game;
    const a = g.traffic.trySpawn('armored', 120, 260);
    if (!a) return false;
    this.truck = { v: a.v, stopped: false, open: false, openT: 0, guards: [], t: 0 };
    a.v.armoredRun = true;
    g.ui.toast('현금 수송차가 근처를 지나가요 (지도에 $ 표시)', 'info');
    return true;
  }
  stopTruck(why) {
    const g = this.game, T = this.truck, v = T.v;
    if (T.stopped) return;
    T.stopped = true;
    if (v.kind === 'traffic') g.vehicles.knock(v, g);
    // the crew gets out and fights
    const lx = Math.cos(v.yaw), lz = -Math.sin(v.yaw);
    for (const s of [1, -1]) {
      const x = v.x + lx * s * 2.2, z = v.z + lz * s * 2.2;
      T.guards.push(g.underworld.spawn({ team: 'guard', x, z, yaw: v.yaw, avatar: 'm_police', weapon: s > 0 ? 'smg' : 'pistol', acc: 0.22, loot: 30, alerted: true, group: 'truck', tag: 'guard', leash: 50, keep: 9 }));
    }
    g.ui.subtitle('경비원: 습격이다! 지원 요청!', 2.4);
    g.crime.raise('armored', 2);
  }
  updateTruck(dt) {
    const g = this.game, p = g.player, cr = g.crime;
    if (!this.truck) {
      this.truckT -= dt;
      if (this.truckT <= 0) {
        this.truckT = TRUCK_EVERY[0] + this.R() * (TRUCK_EVERY[1] - TRUCK_EVERY[0]);
        if (!g.missions.cur && !p.aircraft && !this.active) this.spawnTruck();
      }
      return;
    }
    const T = this.truck, v = T.v;
    T.t += dt;
    if (v.removed || (T.open && T.t > 200)) { this.truck = null; return; }
    if (!T.stopped) {
      // shot up, rammed, blocked by the player's gun, or someone got in
      const f = p.vehicle || p;
      const dP = Math.hypot(f.x - v.x, f.z - v.z);
      const aimed = cr.aiming && isGun(cr.weapon) && dP < 20 && g.underworld.aimedAt(v.x, v.y, v.z, 22);
      if (v.kind !== 'traffic' || (v.damage || 0) > 0.2 || (v.hp ?? 1) < 0.85 || aimed) this.stopTruck();
      if (T.t > 240 && dP > 300) { this.truck = null; }
      return;
    }
    if (T.open) return;
    // rear doors
    const fx = Math.sin(v.yaw), fz = Math.cos(v.yaw);
    const rx = v.x - fx * (v.model.L / 2 + 0.8), rz = v.z - fz * (v.model.L / 2 + 0.8);
    const d = Math.hypot(p.x - rx, p.z - rz);
    if (d < 2 && !p.vehicle) {
      if (T.openT > 0) {
        T.openT += dt;
        this.bar('뒷문 여는 중', T.openT / 4);
        if (T.openT >= 4) {
          T.open = true; this.elBar.hidden = true;
          const cash = 2500 + Math.round(this.R() * 2500);
          for (let k = 0; k < 3; k++) g.underworld.dropCash(rx + (k - 1) * 0.7, rz, Math.round(cash / 3));
          g.audio?.sfx('cash');
          g.ui.toast(`현금 가방 $${cash.toLocaleString()}`, 'good');
          cr.raise('armored', 3);
        }
      } else {
        g.ui.prompt('interact', '수송차 뒷문 열기', 3);
        if (g.input.pressed('interact')) { T.openT = 0.01; g.audio?.sfx('drill', { x: rx, z: rz }); }
      }
    } else if (T.openT > 0) { T.openT = 0; this.elBar.hidden = true; }
  }

  // ---------------------------------------------------------------- frame
  update(dt) {
    const g = this.game;
    if (g.titleMode || !dt) return;
    if (this.active) {
      if (this.active.kind === 'jewel') this.updateJewel(dt); else this.updateBank(dt);
      if (this.active) {
        this.alarmT -= dt;
        if (this.alarmT <= 0) { this.alarmT = 0.65; g.audio?.sfx('alarm', { x: this.active.s.x, z: this.active.s.z, vol: 0.7 }); }
      }
    }
    this.updateTruck(dt);
    // remove guards once the player is long gone
    for (const s of this.sites) if (s.guards.length && !this.active && Math.hypot(g.player.x - s.x, g.player.z - s.z) > 200) { for (const f of s.guards) g.underworld.remove(f); s.guards = []; }
    // the den's doorman stands outside while you are around
    for (const s of this.sites) {
      if (!s.bouncer) continue;
      const d = Math.hypot(g.player.x - s.bouncer.x, g.player.z - s.bouncer.z);
      if (!s.doorman && d < 140) s.doorman = g.underworld.spawn({ team: 'vipers', x: s.bouncer.x, z: s.bouncer.z, yaw: Math.PI, avatar: 'm_casual5', weapon: 'bat', hp: 1.6, loot: 120, group: 'den', tag: 'den', leash: 25 });
      else if (s.doorman && (d > 220 || !g.underworld.fighters.includes(s.doorman))) { if (!s.doorman.down) g.underworld.remove(s.doorman); s.doorman = null; }
      if (s.doorman && !s.doorman.down) s.doorman.idle = 'idle';
    }
    // jewellery cases come back after the cooldown
    for (const s of this.sites) if (s.kind === 'jewel' && !(this.active?.s === s) && !(this.cool[s.id] > g.time)) for (const c of s.cases) if (c.smashed) { c.smashed = false; c.lid.visible = true; c.items.visible = true; }
  }

  drawMap(ctx, P, big) {
    const T = this.truck;
    if (!T || T.open) return;
    const [x, y] = P(T.v.x, T.v.z);
    ctx.fillStyle = '#2f9e44'; ctx.strokeStyle = '#fff'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(x, y, big ? 9 : 7, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#fff'; ctx.font = `700 ${big ? 12 : 10}px sans-serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText('$', x, y + 0.5);
  }

  stats() { return { active: this.active?.kind || null, truck: this.truck ? { stopped: this.truck.stopped, open: this.truck.open } : null, cool: { ...this.cool } }; }
}
