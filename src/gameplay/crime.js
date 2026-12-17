// Street action: health and body armour, weapons (aim, fire, melee),
// carjacking, the wanted level with police that drive the road graph and
// chase on foot, a police helicopter, busted / knocked-out respawns, store
// hold-ups, the gun shop, the hospital, explosions and NPC panic.
import * as THREE from 'three';
import { Human, advanceGait } from '../player/human.js';
import { clamp, damp, dampAngle, rng, wrapAngle } from '../utils/math.js';
import { bus } from '../core/log.js';
import { glowTexture, U } from '../core/materials.js';
import { WEAPONS, WEAPON_ORDER, isGun } from './weapons.js';
import { GRID_X, GRID_Z } from '../world/layout.js';
import { endChute } from '../player/chute.js';

const $ = (id) => document.getElementById(id);
const STAR_PTS = [0, 1, 4, 9, 16, 26];
const CRIME_PTS = { shots: 1, assault: 1, carjack: 1, hitPed: 1, shootPed: 3, pedDown: 4, copAssault: 3, copDown: 6, robbery: 5, stealCop: 4, explode: 2, copShot: 3, threat: 1, theft: 1, speeding: 1, reckless: 1, heist: 9, armored: 6, guardDown: 3, copHeli: 8, contract: 4, smuggle: 4 };
const CRIME_TXT = { shots: '총격 신고', assault: '폭행 신고', carjack: '차량 탈취 신고', hitPed: '뺑소니 신고', shootPed: '총격 사건', pedDown: '총격 사건', copAssault: '경찰관 폭행', copDown: '경찰관 공격', robbery: '강도 사건', stealCop: '경찰차 탈취', explode: '폭발 사고', copShot: '경찰 향해 발포', threat: '무장 강도 신고', theft: '차량 털이 신고', speeding: '과속', reckless: '난폭 운전', heist: '무장 강도 사건', armored: '현금 수송차 습격', guardDown: '경비원 공격', copHeli: '경찰 헬기 공격', contract: '살인 사건', smuggle: '밀수 제보' };
const COP_LINES = ['경찰이다! 멈춰!', '손 들어!', '거기 서!', '무기 내려놔!', '지원 요청한다!', '용의자 발견!'];
const PED_FIGHT = ['한번 해보자는 거야?', '너 지금 뭐 하는 거야!', '덤벼!', '참는 것도 한계가 있지!'];
const PED_SCREAM = ['꺄악!', '도망쳐!', '총이야!', '살려줘요!', '경찰 불러요!'];
const PED_OUCH = ['악!', '왜 때려요!', '아파!', '미쳤어요?', '경찰 불러요!'];
const PED_PLEAD = ['그만해요!', '때리지 마세요!', '잘못했어요!', '아악, 그만!'];
const isChild = (q) => /child/.test(q.h?.avatar || q.h?._av || ''); // body id from the avatar pool
// bare-knuckle moves: jab and cross rock people back, the hook and the bat put them down
const MELEE = {
  jab:   { dur: 0.3,  hit: 0.1,  rate: 0.26, reach: 1.6,  mul: 0.6, heavy: false },
  cross: { dur: 0.34, hit: 0.12, rate: 0.3,  reach: 1.7,  mul: 0.8, heavy: false },
  hook:  { dur: 0.48, hit: 0.2,  rate: 0.55, reach: 1.75, mul: 1.5, heavy: true },
  bat:   { dur: 0.55, hit: 0.2,  rate: 0.72, reach: 2.2,  mul: 1,   heavy: true },
};
const JACK_LINES = ['내 차야!', '뭐 하는 거예요!', '도둑이야!', '경찰 부를 거예요!'];

// Places that the crime system adds to the city: [kind, block i, block j, label].
const SITES = [
  ['police', 9, 6, 'NCPD 중앙 경찰서'], ['police', 12, 11, 'NCPD 동부 지구대'],
  ['hospital', 5, 7, '노바 종합병원'], ['hospital', 11, 4, '베이뷰 메디컬 센터'],
  ['gun', 6, 12, '노바 아머리 (총포상)'], ['gun', 10, 5, '시티 레인지 (총포상)'],
  ['store', 2, 8, '24/7 퀵스톱'], ['store', 10, 10, '24/7 퀵스톱'], ['store', 13, 9, '24/7 퀵스톱'], ['store', 4, 11, '24/7 퀵스톱'], ['store', 12, 5, '24/7 퀵스톱'],
];

const _v = new THREE.Vector3(), _d = new THREE.Vector3(), _o = new THREE.Vector3(), _d2 = new THREE.Vector3(), _m = new THREE.Vector3();

export function signTexture(text, sub, bg, fg) {
  const c = document.createElement('canvas'); c.width = 512; c.height = 128;
  const x = c.getContext('2d');
  x.fillStyle = bg; x.fillRect(0, 0, 512, 128);
  x.fillStyle = 'rgba(255,255,255,0.08)'; x.fillRect(0, 0, 512, 6);
  x.fillStyle = fg; x.textAlign = 'center'; x.textBaseline = 'middle';
  x.font = '800 54px "Outfit", "Noto Sans KR", sans-serif';
  x.fillText(text, 256, sub ? 52 : 66);
  if (sub) { x.font = '600 24px "Noto Sans KR", sans-serif'; x.globalAlpha = 0.85; x.fillText(sub, 256, 100); }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  return t;
}

class Cop {
  constructor(seed, unit, x, z, game) {
    this.h = new Human(seed, { avatar: 'm_police', sex: 'm', shirt: '#1d2a44', pants: '#1a1f2b' });
    this.h.role = 'police';
    this.h.weapon = 'pistol';
    this.unit = unit; this.hp = 1; this.down = false; this.downT = 0;
    this.h.x = x; this.h.z = z; this.h.y = game.ground.at(x, z, 999);
    this.vx = 0; this.vz = 0; this.shootT = 1 + Math.random(); this.lineT = Math.random() * 3;
    this.strafe = Math.random() < 0.5 ? 1 : -1; this.strafeT = 2;
  }
  get x() { return this.h.x; } get z() { return this.h.z; }
}

export class CrimeSystem {
  constructor(game) {
    this.game = game;
    this.R = rng(5150);
    this.level = 0; this.points = 0; this.heat = 0; this.seen = false; this.searchT = 0;
    this.lastKnown = { x: 0, z: 0 };
    this.units = []; this.cops = []; this.heli = null;
    this.reportQ = [];
    this.fireT = 0; this.mag = {}; this.reloadT = 0; this.recoil = 0;
    this.aiming = false; this.hurtT = 0; this.regenT = 0;
    this.endT = 0; this.endKind = null;
    this.wheel = { open: false, x: 0, y: 0, pick: null };
    this.focusOn = false;
    this.cower = [];
    this.fires = [];
    this.robbery = null;
    this.storeCool = {};
    this.bustT = 0;
    this.sirenNode = null;
    this.buildFx();
    this.buildHud();
    this.buildSites();
    bus.on('carHit', (e) => this.onCarHit(e));
    bus.on('pedHit', (e) => this.onPedHit(e));
  }

  // ------------------------------------------------------------------ state
  get S() {
    const s = this.game.state;
    if (!s.combat) s.combat = { health: 1, armor: 0, cur: 'fist', owned: ['fist'], ammo: {}, focus: 1 };
    const c = s.combat;
    c.owned = c.owned || ['fist']; c.ammo = c.ammo || {};
    if (!(c.health > 0)) c.health = c.health === 0 ? 0 : 1;
    return c;
  }
  get weapon() { const c = this.S; return c.owned.includes(c.cur) ? c.cur : 'fist'; }

  give(id, ammo = 0) {
    const c = this.S;
    if (!c.owned.includes(id)) c.owned.push(id);
    if (ammo) { c.ammo[id] = (c.ammo[id] || 0) + ammo; }
    if (isGun(id) && this.mag[id] === undefined) this.mag[id] = 0;
    this.autoReload(id);
  }
  autoReload(id) {
    const w = WEAPONS[id]; if (!w || !w.mag) return;
    const c = this.S;
    const need = w.mag - (this.mag[id] || 0);
    const take = Math.min(need, c.ammo[id] || 0);
    this.mag[id] = (this.mag[id] || 0) + take; c.ammo[id] = (c.ammo[id] || 0) - take;
  }
  totalAmmo(id) { return (this.mag[id] || 0) + (this.S.ammo[id] || 0); }

  // ------------------------------------------------------------------ fx
  buildFx() {
    const g = this.game;
    const N = 96;
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(N * 6), 3));
    geo.setAttribute('color', new THREE.BufferAttribute(new Float32Array(N * 6), 3));
    this.tracers = new THREE.LineSegments(geo, new THREE.LineBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }));
    this.tracers.frustumCulled = false;
    g.scene.add(this.tracers);
    this.tr = []; this.trN = N;
    // sprites: muzzle flashes, impacts, fire and smoke
    const tex = glowTexture();
    this.spritePool = [];
    this.sprites = [];
    this.spriteMat = (color, add = true) => new THREE.SpriteMaterial({ map: tex, color, transparent: true, depthWrite: false, blending: add ? THREE.AdditiveBlending : THREE.NormalBlending, toneMapped: false });
    // one flashing light shared by gunfire and police lights
    this.light = new THREE.PointLight(0xffc070, 0, 14, 2);
    g.scene.add(this.light);
    this.copLight = new THREE.PointLight(0xff2020, 0, 28, 2);
    g.scene.add(this.copLight);
  }

  spark(x, y, z, color, size, life, vy = 0, add = true) {
    let s = this.spritePool.pop();
    if (!s) { s = new THREE.Sprite(this.spriteMat(0xffffff, add)); this.game.scene.add(s); }
    s.material.color.set(color);
    s.material.blending = add ? THREE.AdditiveBlending : THREE.NormalBlending;
    s.visible = true; s.position.set(x, y, z); s.scale.setScalar(size);
    s.userData = { life, t: 0, size, vy, add };
    this.sprites.push(s);
    return s;
  }

  tracer(ax, ay, az, bx, by, bz, color = 0xffd9a0) {
    this.tr.push({ a: [ax, ay, az], b: [bx, by, bz], c: new THREE.Color(color), t: 0 });
    if (this.tr.length > this.trN) this.tr.shift();
  }

  updateFx(dt) {
    // tracers fade quickly
    const pos = this.tracers.geometry.attributes.position, col = this.tracers.geometry.attributes.color;
    let n = 0;
    for (let i = this.tr.length - 1; i >= 0; i--) {
      const t = this.tr[i]; t.t += dt;
      if (t.t > 0.07) { this.tr.splice(i, 1); continue; }
    }
    for (const t of this.tr) {
      const k = 1 - t.t / 0.07;
      // short bright streak travelling along the shot
      const f0 = Math.min(1, t.t / 0.07 * 1.4), f1 = Math.min(1, f0 + 0.35);
      for (let j = 0; j < 3; j++) {
        pos.array[n * 6 + j] = t.a[j] + (t.b[j] - t.a[j]) * f0 * 0.9;
        pos.array[n * 6 + 3 + j] = t.a[j] + (t.b[j] - t.a[j]) * f1;
      }
      col.array[n * 6] = t.c.r * k * 2; col.array[n * 6 + 1] = t.c.g * k * 2; col.array[n * 6 + 2] = t.c.b * k * 2;
      col.array[n * 6 + 3] = t.c.r * k * 2; col.array[n * 6 + 4] = t.c.g * k * 2; col.array[n * 6 + 5] = t.c.b * k * 2;
      n++;
    }
    this.tracers.geometry.setDrawRange(0, n * 2);
    pos.needsUpdate = true; col.needsUpdate = true;
    for (let i = this.sprites.length - 1; i >= 0; i--) {
      const s = this.sprites[i], u = s.userData;
      u.t += dt;
      if (u.t >= u.life) { s.visible = false; this.sprites.splice(i, 1); this.spritePool.push(s); continue; }
      const k = u.t / u.life;
      s.position.y += u.vy * dt;
      s.scale.setScalar(u.size * (u.add ? (1 - k * 0.5) : (0.6 + k * 1.6)));
      s.material.opacity = u.add ? 1 - k : (1 - k) * 0.55;
    }
    this.light.intensity = damp(this.light.intensity, 0, 30, dt);
    // burning wrecks
    for (let i = this.fires.length - 1; i >= 0; i--) {
      const f = this.fires[i]; f.t += dt;
      if (f.v && !f.v.removed) { f.x = f.v.x; f.z = f.v.z; f.y = f.v.y + 0.9; }
      if (f.t > f.life || (f.v && f.v.removed)) { this.fires.splice(i, 1); continue; }
      f.acc = (f.acc || 0) + dt;
      while (f.acc > 0.06) {
        f.acc -= 0.06;
        const fade = 1 - f.t / f.life;
        if (this.R() < 0.7 * fade + 0.1) this.spark(f.x + (this.R() - 0.5) * 1.6, f.y + this.R() * 0.6, f.z + (this.R() - 0.5) * 1.6, this.R() < 0.5 ? 0xff7a1a : 0xffb040, 1.0 + this.R() * 1.2 * fade, 0.45, 1.6);
        if (this.R() < 0.5) this.spark(f.x + (this.R() - 0.5), f.y + 1.2, f.z + (this.R() - 0.5), 0x2a2a2a, 1.6 + this.R(), 2.2, 2.2, false);
      }
    }
  }

  // ------------------------------------------------------------------ HUD
  buildHud() {
    const hud = $('hud');
    const mk = (html) => { const d = document.createElement('div'); d.innerHTML = html.trim(); const el = d.firstChild; hud.appendChild(el); return el; };
    const star = '<svg viewBox="0 0 24 24"><path d="M12 2.6l2.9 6.1 6.6.8-4.9 4.6 1.3 6.6L12 17.4l-5.9 3.3 1.3-6.6L2.5 9.5l6.6-.8z"/></svg>';
    this.elWanted = mk(`<div id="wanted">${star.repeat(5)}</div>`);
    $('topRight')?.appendChild(this.elWanted);
    this.elVitals = mk('<div id="vitals"><div class="vb hp"><i id="vHp"></i></div><div class="vb ar"><i id="vAr"></i></div><div class="vb fo"><i id="vFo"></i></div></div>');
    $('radar')?.appendChild(this.elVitals);
    this.elWeapon = mk('<div id="weaponHud" hidden><div class="wn" id="wName"></div><div class="wa" id="wAmmo"></div></div>');
    this.elCross = mk('<div id="crosshair" hidden><i></i><b id="hitMark"></b></div>');
    this.elWheel = mk(`<div id="wheel" hidden><div class="wc" id="wheelCenter"></div>${WEAPON_ORDER.map((id, i) => `<div class="ws" data-w="${id}" style="--a:${i * 60 - 90}deg"><span>${WEAPONS[id].short}</span><small></small></div>`).join('')}</div>`);
    this.elEnd = mk('<div id="endScreen" hidden><div class="et" id="endTitle"></div><div class="es" id="endSub"></div></div>');
    this.elRob = mk('<div id="robBar" hidden><span>금고 터는 중</span><div><i id="robFill"></i></div></div>');
    this.elDamage = mk('<div id="dmgVignette"></div>');
  }

  updateHud(dt) {
    const c = this.S, g = this.game;
    // stars
    const stars = this.elWanted.children;
    const flash = this.level > 0 && !this.seen && Math.floor(g.time * 2.5) % 2 === 0;
    for (let i = 0; i < 5; i++) {
      const on = i < this.level;
      stars[i].setAttribute('class', on ? (flash ? 'on dim' : 'on') : '');
    }
    this.elWanted.classList.toggle('active', this.level > 0);
    $('vHp').style.width = (c.health * 100).toFixed(1) + '%';
    $('vAr').style.width = (c.armor * 100).toFixed(1) + '%';
    $('vFo').style.width = ((c.focus ?? 1) * 100).toFixed(1) + '%';
    this.elVitals.classList.toggle('low', c.health < 0.3);
    const w = this.weapon, wd = WEAPONS[w];
    const showW = w !== 'fist' || this.aiming || c.bombs > 0;
    this.elWeapon.hidden = !showW || !!g.player.vehicle;
    if (!this.elWeapon.hidden) {
      $('wName').textContent = wd.ko;
      $('wAmmo').textContent = (wd.mag ? `${this.mag[w] || 0} / ${c.ammo[w] || 0}` + (this.reloadT > 0 ? '  재장전' : '') : '') + (c.bombs ? `  ·  폭탄 ${c.bombs}` : '');
    }
    this.elCross.hidden = !(this.aiming || this.driveBy);
    this.hurtT = Math.max(0, this.hurtT - dt);
    this.elDamage.style.opacity = String(Math.min(0.85, this.hurtT * 1.6 + (c.health < 0.25 ? 0.25 + Math.sin(g.time * 6) * 0.1 : 0)));
  }

  // ------------------------------------------------------------------ sites
  buildSites() {
    const g = this.game, city = g.city;
    this.sites = [];
    const nx = GRID_X.length - 1;
    const colors = { police: ['#14223f', '#e8eefc', 'POLICE', 'NCPD'], hospital: ['#f4f5f7', '#d0202a', 'HOSPITAL', '응급실'], gun: ['#16181b', '#f2b134', 'AMMO', '총포상'], store: ['#0f7a4a', '#ffffff', '24/7', '퀵스톱'] };
    const icon = { police: 'police', hospital: 'hospital', gun: 'gun', store: 'store' };
    let n = 0;
    for (const [kind, i, j, label] of SITES) {
      const b = city.blocks[j * nx + i];
      if (!b) continue;
      const x = b.cx + (kind === 'store' ? 18 : 0), z = b.oz0 + b.sw.N * 0.5;
      const y = g.ground.at(x, z, 999);
      const id = kind + (n++);
      const site = { id, kind, x, z, y, label, b, doorZ: b.lz0 };
      this.sites.push(site);
      const poi = { x, z, label, icon: icon[kind], crime: kind };
      poi.text = (inCar) => (inCar ? null : this.siteText(site));
      poi.onInteract = () => this.siteInteract(site);
      city.pois[id] = poi;
      // sign on the facade
      const [bg, fg, txt, sub] = colors[kind];
      const mat = new THREE.MeshStandardMaterial({ map: signTexture(txt, sub, bg, fg), roughness: 0.5, emissive: 0xffffff, emissiveMap: null, emissiveIntensity: 0 });
      mat.onBeforeCompile = (sh) => {
        sh.uniforms.uNight = U.uNight;
        sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform float uNight;')
          .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n totalEmissiveRadiance += diffuseColor.rgb * (0.15 + uNight * 1.4);');
      };
      const sign = new THREE.Mesh(new THREE.PlaneGeometry(6.4, 1.6), mat);
      sign.position.set(b.cx + (kind === 'store' ? 18 : 0), y + 4.2, b.lz0 - 0.25);
      sign.rotation.y = Math.PI;
      g.scene.add(sign);
      // awning + entrance light strip
      const aw = new THREE.Mesh(new THREE.BoxGeometry(7.5, 0.2, 2.2), new THREE.MeshStandardMaterial({ color: bg, roughness: 0.6 }));
      aw.position.set(sign.position.x, y + 3.25, b.lz0 - 1.1);
      aw.castShadow = true;
      g.scene.add(aw);
    }
  }

  nearestSite(kind, x, z) {
    let best = null, bd = Infinity;
    for (const s of this.sites) if (s.kind === kind) { const d = Math.hypot(s.x - x, s.z - z); if (d < bd) { bd = d; best = s; } }
    return best;
  }

  siteText(s) {
    const armed = isGun(this.weapon);
    if (s.kind === 'store') {
      if (armed && !(this.storeCool[s.id] > this.game.time)) return `${s.label} 털기 (금고)`;
      return `${s.label} 들어가기 (간식, 회복)`;
    }
    if (s.kind === 'gun') return `${s.label} 들어가기`;
    if (s.kind === 'hospital') return `${s.label} 치료 받기`;
    if (s.kind === 'police') return this.level > 0 ? null : `${s.label} 민원실`;
    return s.label;
  }

  siteInteract(s) {
    const g = this.game;
    if (s.kind === 'store') {
      if (isGun(this.weapon) && !(this.storeCool[s.id] > g.time)) return this.startRobbery(s);
      return this.openStore(s);
    }
    if (s.kind === 'gun') return this.openGunShop(s);
    if (s.kind === 'hospital') {
      const c = this.S;
      if (c.health >= 0.99) { g.ui.toast('다친 곳이 없어요', 'info'); return; }
      const cost = Math.round((1 - c.health) * 300);
      if (!g.progress.spend(cost, '치료비')) return;
      c.health = 1; g.ui.toast(`치료 완료 -$${cost}`, 'good');
      return;
    }
    if (s.kind === 'police') { g.ui.subtitle('민원실 직원: 요즘 도시에 차량 절도가 많아요. 문단속 잘 하세요.', 4); }
  }

  openStore(s) {
    const g = this.game;
    const items = [['water', '생수', 3, 0.12], ['soda', '에너지 음료', 6, 0.22], ['sandwich', '샌드위치', 12, 0.4], ['meal', '도시락', 20, 0.65], ['kit', '구급 상자', 60, 1]];
    g.ui.openPanel(s.label, `<p class="lead">체력: ${Math.round(this.S.health * 100)}%</p><div class="list">${items.map(([id, n, p, h]) => `<div class="mrow"><div><b>${n}</b><div class="meta">체력 +${Math.round(h * 100)}%</div></div><div class="row"><button class="btn" data-buy="${id}">$${p}</button><button class="btn alt" data-steal="${id}">몰래 챙기기</button></div></div>`).join('')}</div><p class="meta">몰래 챙기다 점원에게 걸리면 신고당해요.</p>`);
    $('panelBody').onclick = (e) => {
      const t = e.target.closest('button'); if (!t) return;
      if (t.dataset.steal) {
        const it = items.find((x) => x[0] === t.dataset.steal);
        if (this.R() < 0.62) { this.S.health = Math.min(1, this.S.health + it[3]); g.ui.toast(`${it[1]}을(를) 몰래 챙겼어요`, 'good'); this.openStore(s); }
        else { g.ui.closePanel(); g.ui.subtitle('점원: 거기 서! 계산 안 했잖아! 경찰 부를 거야!', 2.5); this.report('theft', s.x, s.z, 3); }
        return;
      }
      if (!t.dataset.buy) return;
      const it = items.find((x) => x[0] === t.dataset.buy);
      if (!g.progress.spend(it[2], it[1])) return;
      this.S.health = Math.min(1, this.S.health + it[3]);
      g.audio?.sfx('coin');
      this.openStore(s);
    };
  }

  openGunShop(s) {
    const g = this.game, c = this.S;
    const rows = WEAPON_ORDER.filter((id) => id !== 'fist').map((id) => {
      const w = WEAPONS[id], own = c.owned.includes(id);
      const buy = own ? '' : `<button class="btn" data-w="${id}">$${w.price.toLocaleString()}</button>`;
      const ammo = own && w.mag ? `<button class="btn alt" data-a="${id}">탄약 ${w.ammoPack}발 $${w.ammoPrice}</button>` : '';
      return `<div class="mrow"><div><b>${w.ko}</b><div class="meta">${own ? (w.mag ? `보유 · 탄약 ${this.totalAmmo(id)}` : '보유') : w.melee ? '근접 무기' : `탄창 ${w.mag}발`}</div></div><div class="row">${buy}${ammo}</div></div>`;
    }).join('');
    const armor = `<div class="mrow"><div><b>방탄복</b><div class="meta">현재 ${Math.round(c.armor * 100)}%</div></div><button class="btn" data-armor="1">$500</button></div>`
      + `<div class="mrow"><div><b>점착 폭탄</b><div class="meta">보유 ${c.bombs || 0} / 10 · N 던지기, N 한 번 더 터뜨리기</div></div><button class="btn" data-bomb="1">$250</button></div>`;
    g.ui.openPanel(s.label, `<p class="lead">신분증 확인 완료. 사격장 이용은 무료예요. 1~6 숫자키, Tab 무기 선택, 우클릭 또는 C 조준, 좌클릭 또는 X 발사, R 재장전.</p><div class="list">${rows}${armor}</div>`);
    $('panelBody').onclick = (e) => {
      const t = e.target.closest('button'); if (!t) return;
      const d = t.dataset;
      if (d.w) { const w = WEAPONS[d.w]; if (!g.progress.spend(w.price, w.ko)) return; this.give(d.w, w.mag ? w.mag * 2 : 0); c.cur = d.w; g.audio?.sfx('coin'); }
      if (d.a) { const w = WEAPONS[d.a]; if (!g.progress.spend(w.ammoPrice, '탄약')) return; c.ammo[d.a] = (c.ammo[d.a] || 0) + w.ammoPack; this.autoReload(d.a); }
      if (d.bomb) { if ((c.bombs || 0) >= 10) { g.ui.toast('더 들 수 없어요', 'info'); return; } if (!g.progress.spend(250, '점착 폭탄')) return; g.explosives?.give(1); }
      if (d.armor) { if (c.armor >= 0.99) { g.ui.toast('방탄복이 이미 새것이에요', 'info'); return; } if (!g.progress.spend(500, '방탄복')) return; c.armor = 1; }
      this.openGunShop(s);
    };
  }

  // ------------------------------------------------------------------ robbery
  startRobbery(s) {
    const g = this.game;
    this.robbery = { s, t: 0, dur: 9, cash: 280 + Math.round(this.R() * 620) };
    g.ui.subtitle('점원: 아, 알았어요! 쏘지 마세요! 금고 열게요...', 3);
    this.report('robbery', s.x, s.z, 4.5);
    this.panic(s.x, s.z, 30);
  }
  updateRobbery(dt) {
    const r = this.robbery, g = this.game, p = g.player;
    this.elRob.hidden = !r;
    if (!r) return;
    const d = Math.hypot(p.x - r.s.x, p.z - r.s.z);
    if (d > 9 || p.vehicle || this.endKind) {
      const part = Math.round(r.cash * clamp(r.t / r.dur, 0, 1) * 0.5);
      if (part > 0) g.progress.addMoney(part, '금고 일부');
      else g.ui.toast('강도 실패', 'warn');
      this.storeCool[r.s.id] = g.time + 240;
      this.robbery = null; return;
    }
    r.t += dt;
    $('robFill').style.width = (clamp(r.t / r.dur, 0, 1) * 100).toFixed(1) + '%';
    if (r.t >= r.dur) {
      g.progress.addMoney(r.cash, '금고');
      g.progress.addXp?.(25);
      g.ui.subtitle('점원: 다 가져가요... 제발 나가 주세요.', 3);
      this.storeCool[r.s.id] = g.time + 300;
      this.raise('robbery', 2);
      this.robbery = null;
    }
  }

  // ------------------------------------------------------------------ wanted
  levelFor(pts) { let l = 0; for (let i = 0; i < STAR_PTS.length; i++) if (pts >= STAR_PTS[i]) l = i; return l; }

  // A witness reports a crime after a short delay (immediately if police are near).
  report(kind, x, z, delay = null) {
    const g = this.game;
    const copNear = this.copsNear(x, z, 70);
    if (delay === null) {
      if (copNear) delay = 0;
      else {
        let witnesses = 0;
        g.npc.near(x, z, 35, () => witnesses++);
        const pChance = { shots: 0.85, assault: 0.4, carjack: 0.45, hitPed: 0.55, shootPed: 1, pedDown: 1, explode: 0.9, threat: 0.6, theft: 0.5 }[kind] ?? 1;
        if (!witnesses && kind !== 'shootPed' && kind !== 'pedDown' && kind !== 'explode') return;
        if (this.R() > pChance) return;
        delay = 3 + this.R() * 5;
      }
    }
    this.reportQ.push({ kind, x, z, t: delay });
  }
  raise(kind, minLevel = 0) {
    const g = this.game;
    const before = this.level;
    this.points += CRIME_PTS[kind] || 1;
    this.level = clamp(Math.max(this.level, this.levelFor(this.points), minLevel), 0, 5);
    if (this.level > 0 && this.points < STAR_PTS[this.level]) this.points = STAR_PTS[this.level];
    const p = this.focus();
    this.lastKnown = { x: p.x, z: p.z };
    this.seen = true; this.heat = 0;
    if (this.level > before) {
      g.audio?.sfx('wanted');
      if (before === 0) g.ui.toast(`${CRIME_TXT[kind] || '신고'}: 경찰이 출동했어요`, 'warn');
      if (before === 0) this.recruitPatrols();
    }
  }
  clearWanted(silent = false) {
    if (this.level > 0 && !silent) { this.game.ui.toast('경찰을 따돌렸어요', 'good'); this.game.progress.addXp?.(10 * this.level); }
    this.level = 0; this.points = 0; this.reportQ.length = 0;
    for (const u of this.units) u.leave = true;
    if (this.heli) this.heli.leave = true;
    if (this.game.underworld) for (const f of this.game.underworld.fighters) if (f.team === 'soldier') { f.alerted = false; f.tag = 'leaving'; }
  }
  focus() { const p = this.game.player; return p.vehicle || p; }

  copsNear(x, z, r) {
    for (const u of this.units) if (Math.hypot(u.v.x - x, u.v.z - z) < r && !u.leave) return true;
    for (const c of this.cops) if (!c.down && Math.hypot(c.x - x, c.z - z) < r) return true;
    for (const a of this.game.traffic.agents) if (a.v.model.id === 'police' && Math.hypot(a.v.x - x, a.v.z - z) < r) return true;
    return false;
  }

  // Patrol cars already driving nearby join the chase.
  recruitPatrols() {
    const g = this.game, f = this.focus();
    for (const a of g.traffic.agents.slice()) {
      if (a.v.model.id !== 'police') continue;
      if (Math.hypot(a.v.x - f.x, a.v.z - f.z) > 260) continue;
      const v = a.v;
      g.traffic.release(v);
      this.makeUnit(v);
    }
  }

  makeUnit(v) {
    v.kind = 'ai'; v.police = true; v.signOn = true; v.lights = U.uNight.value > 0.3;
    v.ctrl.handbrake = 0;
    const u = { v, mode: 'chase', route: null, ri: 0, routeT: 0, stuckT: 0, revT: 0, shootT: 2 + this.R() * 2, cops: [], leave: false, lostT: 0, seed: (this.R() * 1e6) | 0 };
    this.units.push(u);
    return u;
  }

  spawnUnit(army = false) {
    const g = this.game, f = this.focus(), R = this.R;
    // only lanes that pass through the spawn ring around the player
    const first = !this.units.some((q) => !q.leave);
    const lo = first ? 70 : 110, hi = first ? 170 : 250;
    const near = [];
    for (const ln of g.traffic.mainLanes) {
      const P = ln.pts;
      for (let i = 0; i < P.length; i += 4) {
        const d = Math.hypot(P[i][0] - f.x, P[i][1] - f.z);
        if (d > lo - 20 && d < hi + 20) { near.push(ln); break; }
      }
    }
    const lanes = near.length ? near : g.traffic.mainLanes;
    for (let k = 0; k < 40; k++) {
      const lane = R.pick(lanes);
      const s = R.range(5, Math.max(6, lane.length - 6));
      const pt = lane.sample(s);
      const d = Math.hypot(pt.x - f.x, pt.z - f.z);
      if (d < lo || d > hi) continue;
      if (g.vehicles.pointBlocked(pt.x, pt.z, 3)) continue;
      // prefer spots behind the camera so cars don't pop in on screen
      const cam = g.camera.position;
      const fx = Math.sin(g.camRig.yaw), fz = Math.cos(g.camRig.yaw);
      if (k < 25 && (pt.x - cam.x) * fx + (pt.z - cam.z) * fz > 0 && d < 200) continue;
      // lanes that already head towards the player save a U-turn
      if (k < 32 && (f.x - pt.x) * pt.dx + (f.z - pt.z) * pt.dz < 0) continue;
      const v = g.vehicles.spawn(army ? 'army' : 'police', { x: pt.x, z: pt.z, yaw: Math.atan2(pt.dx, pt.dz), kind: 'ai', color: army ? '#4d5a2c' : '#f3f4f6' });
      v.vx = pt.dx * 12; v.vz = pt.dz * 12;
      const u = this.makeUnit(v);
      if (army) { u.army = true; v.military = true; g.ui.toast('군대가 출동했어요!', 'warn'); }
      return u;
    }
    return null;
  }

  despawnUnit(u) {
    const g = this.game;
    for (const c of u.cops) { const i = this.cops.indexOf(c); if (i >= 0) this.cops.splice(i, 1); }
    u.cops.length = 0;
    g.vehicles.remove(u.v);
    const i = this.units.indexOf(u); if (i >= 0) this.units.splice(i, 1);
  }

  // Line of sight from (x,y,z) to the player.
  los(x, y, z) {
    const f = this.focus(), g = this.game;
    const ty = (f.y || 0) + 1.2;
    return g.col.raycast(x, y, z, f.x, ty, f.z, 0.05) >= 0.98;
  }

  updateWanted(dt) {
    const g = this.game, f = this.focus(), R = this.R;
    // pending reports
    for (let i = this.reportQ.length - 1; i >= 0; i--) {
      const r = this.reportQ[i]; r.t -= dt;
      if (r.t <= 0) { this.reportQ.splice(i, 1); this.raise(r.kind); }
    }
    if (this.level === 0) {
      for (const u of this.units.slice()) if (Math.hypot(u.v.x - f.x, u.v.z - f.z) > 180 || u.lostT > 25) this.despawnUnit(u);
      for (const c of this.cops.slice()) if (!c.unit && Math.hypot(c.x - f.x, c.z - f.z) > 120) this.cops.splice(this.cops.indexOf(c), 1);
      return;
    }
    // seen?
    let seen = false;
    for (const u of this.units) {
      const d = Math.hypot(u.v.x - f.x, u.v.z - f.z);
      if (d < 22 || (d < 75 && this.los(u.v.x, u.v.y + 1.3, u.v.z))) { seen = true; break; }
    }
    if (!seen) for (const c of this.cops) {
      if (c.down) continue;
      const d = Math.hypot(c.x - f.x, c.z - f.z);
      if (d < 12 || (d < 55 && this.los(c.x, c.h.y + 1.6, c.z))) { seen = true; break; }
    }
    if (!seen && this.heli && !this.heli.leave && !this.heli.down) {
      const d = Math.hypot(this.heli.x - f.x, this.heli.z - f.z);
      if (d < 70 && (this.heli.light > 0.5 || U.uNight.value < 0.5)) seen = true;
    }
    this.seen = seen;
    if (seen) { this.heat = 0; this.lastKnown = { x: f.x, z: f.z }; this.everSeen = true; }
    else {
      // the search clock only runs fully once police are combing the area
      const lk = this.lastKnown;
      let searching = false;
      for (const u of this.units) if (!u.leave && Math.hypot(u.v.x - lk.x, u.v.z - lk.z) < 110) { searching = true; break; }
      if (!searching) for (const c of this.cops) if (!c.down && Math.hypot(c.x - lk.x, c.z - lk.z) < 80) { searching = true; break; }
      if (this.heli && !this.heli.leave && !this.heli.down) searching = true;
      this.heat += dt * (searching ? 1 : 0.2);
      const need = 10 + this.level * 5;
      if (this.heat > need) { this.clearWanted(); return; }
    }
    // keep enough units
    const want = Math.min([0, 1, 2, 3, 4, 5][this.level], g.q.npc > 30 ? 5 : 3);
    const active = this.units.filter((u) => !u.leave).length;
    this.spawnT = (this.spawnT || 0) - dt;
    if (active < want && this.spawnT <= 0) { this.spawnT = 2.5; this.spawnUnit(); }
    // army trucks at five stars
    this.armyT = (this.armyT || 0) - dt;
    if (this.level >= 5 && this.armyT <= 0 && this.units.filter((u) => u.army && !u.leave).length < 2) { this.armyT = 25; this.spawnUnit(true); }
    // helicopter from 3 stars (another one comes a while after one is shot down)
    if (this.level >= 3 && !this.heli && !(this.heliCool > g.time)) this.spawnHeli();
  }

  // ------------------------------------------------------------------ police driving
  driveUnit(u, dt) {
    const g = this.game, v = u.v, f = this.focus(), R = this.R;
    const c = v.ctrl;
    if (v.removed) { this.units.splice(this.units.indexOf(u), 1); return; }
    v.signOn = !u.leave && !u.army; v.lights = U.uNight.value > 0.3;
    // siren on, foot deploy, leave
    let tx = this.seen ? f.x : this.lastKnown.x, tz = this.seen ? f.z : this.lastKnown.z;
    if (u.leave) {
      u.lostT += dt;
      // drive away along the road (pick a far point once)
      if (!u.away) u.away = { x: v.x + Math.sin(v.yaw) * 400, z: v.z + Math.cos(v.yaw) * 400 };
      tx = u.away.x; tz = u.away.z;
      if (u.cops.length) this.recallCops(u, true);
    }
    const pv = g.player.vehicle;
    const d = Math.hypot(tx - v.x, tz - v.z);
    // on-foot player close by: stop and get out
    if (!u.leave && !pv && this.seen && d < 24 && u.mode === 'chase') {
      u.mode = 'stop';
    }
    if (u.mode === 'stop' || u.mode === 'parked') {
      c.throttle = 0; c.brake = 1; c.steer = 0; c.handbrake = v.speed < 1 ? 1 : 0;
      if (u.mode === 'stop' && v.speed < 1.2) { u.mode = 'parked'; this.deployCops(u); }
      // player drove off: officers go back and the car chases again
      if (u.mode === 'parked' && (pv ? Math.hypot(pv.x - v.x, pv.z - v.z) > 30 : d > 70)) this.recallCops(u);
      if (u.mode === 'parked' && !u.cops.length) u.mode = 'chase';
      return;
    }
    // path: road route when far, direct pursuit when close
    let px = tx, pz = tz;
    const direct = d < 45 && this.los(v.x, v.y + 1, v.z) && !u.leave;
    if (!direct) {
      u.routeT -= dt;
      if (!u.route || u.routeT <= 0) {
        u.routeT = 1.6 + R() * 0.6;
        u.route = g.net.route(v.x, v.z, tx, tz); u.ri = 0;
      }
      const P = u.route;
      if (P && P.length > 1) {
        // skip the short hop from the car onto the road centre line
        if (u.ri === 0 && P.length > 2 && Math.hypot(P[1][0] - v.x, P[1][1] - v.z) < 9) u.ri = 1;
        while (u.ri < P.length - 2) {
          const a = P[u.ri], b = P[u.ri + 1], dx = b[0] - a[0], dz = b[1] - a[1];
          if ((v.x - a[0]) * dx + (v.z - a[1]) * dz > dx * dx + dz * dz) u.ri++; else break;
        }
        // distances below are measured from the car's spot on the current segment
        const a0 = P[u.ri], b0 = P[u.ri + 1], sx = b0[0] - a0[0], sz = b0[1] - a0[1], sl = Math.hypot(sx, sz) || 1;
        const along = clamp(((v.x - a0[0]) * sx + (v.z - a0[1]) * sz) / sl, 0, sl);
        // how sharp is the road ahead? sample a far point for the speed choice
        let acc2 = -along; u.farX = P[P.length - 1][0]; u.farZ = P[P.length - 1][1];
        const far = 22 + v.speed * 1.1;
        for (let i = u.ri; i < P.length - 1; i++) {
          const seg = Math.hypot(P[i + 1][0] - P[i][0], P[i + 1][1] - P[i][1]);
          if (acc2 + seg > far) { const t = (far - acc2) / Math.max(seg, 0.01); u.farX = P[i][0] + (P[i + 1][0] - P[i][0]) * t; u.farZ = P[i][1] + (P[i + 1][1] - P[i][1]) * t; break; }
          acc2 += seg;
        }
        const look = 11 + v.speed * 0.7;
        let acc = -along; px = P[P.length - 1][0]; pz = P[P.length - 1][1];
        for (let i = u.ri; i < P.length - 1; i++) {
          const seg = Math.hypot(P[i + 1][0] - P[i][0], P[i + 1][1] - P[i][1]);
          if (acc + seg > look) { const t = (look - acc) / Math.max(seg, 0.01); px = P[i][0] + (P[i + 1][0] - P[i][0]) * t; pz = P[i][1] + (P[i + 1][1] - P[i][1]) * t; break; }
          acc += seg;
        }
        // keep to the right a little on the road
        const hx = px - v.x, hz = pz - v.z, hl = Math.hypot(hx, hz) || 1;
        px += (-hz / hl) * 1.3; pz += (hx / hl) * 1.3;
      }
    } else if (pv) {
      // lead the target
      px = f.x + (pv.vx || 0) * 0.5; pz = f.z + (pv.vz || 0) * 0.5;
    }
    const want = Math.atan2(px - v.x, pz - v.z);
    const err = wrapAngle(want - v.yaw);
    // stuck recovery: reverse with opposite lock
    if (u.revT > 0) {
      u.revT -= dt;
      c.throttle = 0; c.brake = 1; c.steer = clamp(err * 2, -1, 1); c.handbrake = 0;
      if (v.speedSigned > 0.5 && u.revT > 0.3) { c.brake = 1; }
      return;
    }
    // pure pursuit: wheel angle that arcs the car onto the look-ahead point
    const ms = v.model.stats, wb = v.model.wb || 2.7;
    const ld = Math.max(6, Math.hypot(px - v.x, pz - v.z));
    const smax = ms.steer / (1 + Math.max(0, Math.abs(v.speed) - 6) / 26);
    const sTarget = clamp(-Math.atan2(2 * wb * Math.sin(err), ld) / smax, -1, 1);
    c.steer = Math.abs(err) > 1.4 ? Math.sign(-err) : damp(c.steer, sTarget, 10, dt);
    let target = u.leave ? 16 : direct ? clamp(d * 0.9 + (pv ? pv.speed : 0), 8, 50) : 40;
    if (!direct && u.farX !== undefined) {
      // slow down for the bend ahead, not for small steering corrections
      const turn = Math.abs(wrapAngle(Math.atan2(u.farX - v.x, u.farZ - v.z) - v.yaw));
      target = Math.min(target, turn < 0.25 ? 40 : turn < 0.6 ? 24 : turn < 1.1 ? 15 : 10);
    }
    if (Math.abs(err) > 0.8) target = Math.min(target, 12);
    if (Math.abs(err) > 1.4) target = Math.min(target, 6);
    // brake for traffic ahead (not the player)
    let block = Infinity;
    const fx = Math.sin(v.yaw), fz = Math.cos(v.yaw);
    g.vehicles.near(v.x, v.z, 30, (o) => {
      if (o === v || o === pv || o.removed) return;
      const ax = o.x - v.x, az = o.z - v.z, ah = ax * fx + az * fz, lat = Math.abs(ax * fz - az * fx);
      if (ah > 2 && ah < 8 + v.speed * 0.8 && lat < 2.4) block = Math.min(block, ah);
    });
    if (block < Infinity) {
      // swing out into the other lane to pass
      u.passT = 1.2;
      if (block < 7) target = Math.min(target, Math.max(3, block * 0.8));
    }
    if (u.passT > 0) {
      u.passT -= dt;
      const want2 = Math.atan2(px - v.x + fz * 3.4, pz - v.z - fx * 3.4), e2 = wrapAngle(want2 - v.yaw);
      c.steer = damp(c.steer, clamp(-Math.atan2(2 * wb * Math.sin(e2), ld) / smax, -1, 1), 10, dt);
    }
    const sp = v.speedSigned;
    c.throttle = sp < target ? clamp((target - sp) * 0.25 + 0.3, 0, 1) : 0;
    c.brake = sp > target + 3 ? clamp((sp - target) * 0.12, 0, 1) : 0;
    c.handbrake = 0;
    if (c.throttle > 0.3 && Math.abs(sp) < 0.8) u.stuckT += dt; else u.stuckT = Math.max(0, u.stuckT - dt * 2);
    if (u.stuckT > 1.4) { u.stuckT = 0; u.revT = 1.3; }
    // shoot from the car at 3+ stars
    if (!u.leave && this.level >= 3 && d < 38 && direct) {
      u.shootT -= dt;
      if (u.shootT <= 0) { u.shootT = 0.5 + R() * 0.6; this.npcShoot(v.x + fx * 0.5, v.y + 1.4, v.z + fz * 0.5, 0.18, 'pistol'); }
    }
  }

  deployCops(u) {
    const g = this.game, v = u.v;
    const n = this.level >= 2 ? 2 : 1;
    const fx = Math.sin(v.yaw), fz = Math.cos(v.yaw);
    if (u.army) {
      if (u.deployed) return;
      u.deployed = true;
      for (let i = 0; i < 4; i++) {
        const side = i % 2 ? 1 : -1, back = -2 - (i >> 1) * 1.4;
        const x = v.x + fz * side * 1.7 + fx * back, z = v.z - fx * side * 1.7 + fz * back;
        g.underworld?.spawn({ team: 'soldier', x, z, yaw: v.yaw, avatar: 'm_police', shirt: '#4d5a2c', weapon: 'rifle', acc: 0.3, hp: 1.6, loot: 50, alerted: true, group: 'army', tag: 'army', leash: 120, keep: 14 });
      }
      g.ui.subtitle('군인: 목표 확인, 사격 개시!', 2);
      g.audio?.sfx('door', { x: v.x, z: v.z });
      return;
    }
    for (let i = 0; i < n; i++) {
      const side = i === 0 ? 1 : -1;
      const x = v.x + fz * side * 1.4 + fx * 0.3, z = v.z - fx * side * 1.4 + fz * 0.3;
      const c = new Cop(u.seed + i * 17, u, x, z, g);
      c.h.yaw = v.yaw;
      u.cops.push(c); this.cops.push(c);
      if (i === 0 && this.R() < 0.7) g.ui.subtitle('경찰: ' + COP_LINES[(this.R() * COP_LINES.length) | 0], 2);
    }
    g.audio?.sfx('door', { x: v.x, z: v.z });
  }
  recallCops(u, instant = false) {
    for (const c of u.cops.slice()) {
      if (c.down) { c.unit = null; continue; }
      if (instant || Math.hypot(c.x - u.v.x, c.z - u.v.z) < 3.2) { const i = this.cops.indexOf(c); if (i >= 0) this.cops.splice(i, 1); }
      else { c.returning = true; continue; }
    }
    u.cops = u.cops.filter((c) => this.cops.includes(c) && !c.down);
    if (!u.cops.length) u.mode = 'chase';
  }

  // ------------------------------------------------------------------ officers on foot
  stepCop(c, dt) {
    const g = this.game, h = c.h, f = this.focus(), R = this.R, p = g.player;
    if (c.down) {
      c.downT += dt; h.speed = 0; h.aim = null;
      h.state = 'down'; h.stateT = 10;
      advanceGait(h, dt);
      return;
    }
    let tx = f.x, tz = f.z, speed = 0;
    const d = Math.hypot(f.x - c.x, f.z - c.z);
    const losOk = d < 60 && this.los(c.x, h.y + 1.6, c.z);
    h.aim = null;
    if (c.returning && c.unit) {
      tx = c.unit.v.x; tz = c.unit.v.z; speed = 5.2;
      if (Math.hypot(tx - c.x, tz - c.z) < 2.5) { this.cops.splice(this.cops.indexOf(c), 1); c.unit.cops.splice(c.unit.cops.indexOf(c), 1); if (!c.unit.cops.length) c.unit.mode = 'chase'; return; }
    } else if (this.level <= 1 || !losOk) {
      // try to arrest: run to the player
      speed = d > 3 ? 5.4 : d > 1.3 ? 2 : 0;
      if (!losOk) speed = 5.4;
      if (this.level <= 1 && d < 9 && isGun(this.weapon) && this.aiming) this.raise('copAssault', 2);
    } else {
      // armed suspect: keep some distance, strafe and shoot
      const keep = 9;
      c.strafeT -= dt;
      if (c.strafeT <= 0) { c.strafeT = 1.5 + R() * 2; c.strafe *= -1; }
      const ux = (f.x - c.x) / (d || 1), uz = (f.z - c.z) / (d || 1);
      if (d > keep + 6) { speed = 5; }
      else if (d < keep - 3) { tx = c.x - ux * 5; tz = c.z - uz * 5; speed = 2.4; }
      else { tx = c.x + -uz * c.strafe * 4; tz = c.z + ux * c.strafe * 4; speed = 1.6; }
      h.aim = { x: ux, y: ((f.y || 0) + 1.1 - (h.y + 1.45)) / Math.max(d, 1), z: uz };
      c.shootT -= dt;
      if (c.shootT <= 0 && d < 45) {
        c.shootT = 0.55 + R() * 0.7;
        const mz = h.muzzle || { x: c.x + ux * 0.5, y: h.y + 1.4, z: c.z + uz * 0.5 };
        this.npcShoot(mz.x, mz.y, mz.z, 0.28, 'pistol');
      }
    }
    c.lineT -= dt;
    if (c.lineT <= 0 && d < 25) { c.lineT = 5 + R() * 6; if (R() < 0.5) g.ui.subtitle('경찰: ' + COP_LINES[(R() * COP_LINES.length) | 0], 1.8); }
    // move
    let dx = tx - c.x, dz = tz - c.z; const dl = Math.hypot(dx, dz);
    let vx = 0, vz = 0;
    if (dl > 0.1 && speed > 0) { vx = dx / dl * speed; vz = dz / dl * speed; }
    // separation from other cops
    for (const o of this.cops) { if (o === c) continue; const ox = c.x - o.x, oz = c.z - o.z, od = Math.hypot(ox, oz); if (od < 1 && od > 1e-3) { vx += ox / od * 2; vz += oz / od * 2; } }
    c.vx = damp(c.vx, vx, 8, dt); c.vz = damp(c.vz, vz, 8, dt);
    let nx = c.x + c.vx * dt, nz = c.z + c.vz * dt;
    const r = g.col.resolveCircle(nx, nz, 0.3, h.y + 0.3, 1.4, true);
    nx = r.x; nz = r.z;
    const pushed = g.vehicles.pushCircleOut(nx, nz, 0.32, h.y);
    if (pushed.hit && pushed.hit.speed > 5) {
      if (pushed.hit === p.vehicle) this.raise('copDown', 3);
      this.knockDown(c, Math.atan2(pushed.hit.vx, pushed.hit.vz), true);
      return;
    }
    h.x = pushed.x; h.z = pushed.z;
    h.y = damp(h.y, g.ground.at(h.x, h.z, h.y + 0.6, 0.6), 18, dt);
    const sp = Math.hypot(c.vx, c.vz);
    h.speed = sp;
    if (h.aim) h.yaw = dampAngle(h.yaw, Math.atan2(h.aim.x, h.aim.z), 10, dt);
    else if (sp > 0.3) h.yaw = dampAngle(h.yaw, Math.atan2(c.vx, c.vz), 9, dt);
    h.state = sp > 3.4 ? 'run' : sp > 0.2 ? 'walk' : 'idle';
    advanceGait(h, dt);
  }

  // ------------------------------------------------------------------ helicopter
  buildHeli() {
    const g = this.game;
    const grp = new THREE.Group();
    const body = new THREE.MeshStandardMaterial({ color: 0x15213a, roughness: 0.35, metalness: 0.5 });
    const white = new THREE.MeshStandardMaterial({ color: 0xf2f3f5, roughness: 0.4, metalness: 0.3 });
    const glass = new THREE.MeshStandardMaterial({ color: 0x0b1118, roughness: 0.05, metalness: 0.9 });
    const add = (geo, mat, x, y, z, rx = 0, ry = 0, rz = 0) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.rotation.set(rx, ry, rz); m.castShadow = true; grp.add(m); return m; };
    const cab = add(new THREE.SphereGeometry(1, 16, 12), body, 0, 0, 0.3); cab.scale.set(1.15, 1.05, 2.0);
    add(new THREE.SphereGeometry(0.9, 14, 10), glass, 0, 0.18, 1.35).scale.set(1.0, 0.8, 0.9);
    add(new THREE.BoxGeometry(2.0, 0.25, 1.8), white, 0, -0.55, 0.2);
    add(new THREE.CylinderGeometry(0.18, 0.32, 5.4, 8), body, 0, 0.25, -3.6, Math.PI / 2);
    add(new THREE.BoxGeometry(0.08, 1.1, 0.7), white, 0, 0.75, -6.1);
    for (const s of [1, -1]) add(new THREE.CylinderGeometry(0.05, 0.05, 2.8, 6), white, s * 0.9, -1.15, 0.2, Math.PI / 2);
    this.rotor = add(new THREE.BoxGeometry(10.5, 0.04, 0.32), new THREE.MeshStandardMaterial({ color: 0x222222, roughness: 0.6, transparent: true, opacity: 0.85 }), 0, 1.15, 0.2);
    this.rotor2 = add(new THREE.BoxGeometry(0.32, 0.04, 10.5), this.rotor.material, 0, 1.15, 0.2);
    this.tail = add(new THREE.BoxGeometry(0.05, 1.6, 0.18), this.rotor.material, 0.22, 0.4, -6.2);
    const beacon = new THREE.Sprite(this.spriteMat(0xff2020)); beacon.scale.setScalar(0.8); beacon.position.set(0, -0.75, -1); grp.add(beacon);
    this.heliBeacon = beacon;
    // searchlight
    const spot = new THREE.SpotLight(0xf4f8ff, 0, 140, 0.22, 0.5, 1.4);
    spot.position.set(0, -0.8, 1.2);
    grp.add(spot); grp.add(spot.target);
    this.heliSpot = spot;
    grp.visible = false;
    g.scene.add(grp);
    this.heliMesh = grp;
  }
  spawnHeli() {
    if (!this.heliMesh) this.buildHeli();
    const f = this.focus();
    const a = this.R() * Math.PI * 2;
    this.heli = { x: f.x + Math.cos(a) * 350, z: f.z + Math.sin(a) * 350, y: 90, vx: 0, vy: 0, vz: 0, yaw: 0, light: 0, shootT: 3, leave: false, orbit: a, hp: 2.6, down: false };
    this.heliMesh.rotation.set(0, 0, 0);
    this.heliMesh.visible = true;
    this.game.ui.toast('경찰 헬기가 접근하고 있어요', 'warn');
  }
  updateHeli(dt) {
    const H = this.heli; if (!H) return;
    const g = this.game, f = this.focus();
    if (H.down) {
      // shot down: spins, trails smoke and falls
      const m = this.heliMesh, ground = g.ground.at(H.x, H.z, 999);
      H.vy -= 9.8 * dt; H.y += H.vy * dt; H.x += H.vx * dt; H.z += H.vz * dt;
      H.yaw += dt * 4.5;
      m.position.set(H.x, H.y, H.z); m.rotation.set(0.35, H.yaw, Math.sin(g.time * 3) * 0.3, 'YXZ');
      this.rotor.rotation.y += dt * 14; this.rotor2.rotation.y = this.rotor.rotation.y;
      this.heliSpot.intensity = 0;
      H.smokeT = (H.smokeT || 0) - dt;
      if (H.smokeT <= 0) { H.smokeT = 0.06; this.spark(H.x, H.y + 0.5, H.z, 0x262626, 2.2, 2.5, 3, false); this.spark(H.x, H.y, H.z, 0xff7a20, 0.9, 0.25, 0); }
      if (H.y < ground + 1.2) {
        this.explode(H.x, ground, H.z);
        this.heli = null; m.visible = false;
      }
      return;
    }
    if (H.hp < 1.2) { H.smokeT = (H.smokeT || 0) - dt; if (H.smokeT <= 0) { H.smokeT = 0.12; this.spark(H.x, H.y + 0.6, H.z - 0.5, 0x333333, 1.6, 1.8, 3, false); } }
    const night = U.uNight.value;
    let tx, tz;
    if (H.leave) { tx = H.x + Math.cos(H.orbit) * 500; tz = H.z + Math.sin(H.orbit) * 500; }
    else {
      H.orbit += dt * 0.12;
      const base = this.seen ? f : this.lastKnown;
      tx = base.x + Math.cos(H.orbit) * 38; tz = base.z + Math.sin(H.orbit) * 38;
    }
    const dx = tx - H.x, dz = tz - H.z, dl = Math.hypot(dx, dz);
    const spd = Math.min(45, dl * 0.8);
    H.vx = damp(H.vx, dl > 0.1 ? dx / dl * spd : 0, 1.2, dt);
    H.vz = damp(H.vz, dl > 0.1 ? dz / dl * spd : 0, 1.2, dt);
    H.x += H.vx * dt; H.z += H.vz * dt;
    const ground = g.ground.at(H.x, H.z, 999);
    H.y = damp(H.y, Math.max(ground + 48, 62), 0.6, dt);
    const lookYaw = Math.atan2(f.x - H.x, f.z - H.z);
    H.yaw = dampAngle(H.yaw, H.leave ? Math.atan2(H.vx, H.vz) : lookYaw, 1.2, dt);
    const m = this.heliMesh;
    m.position.set(H.x, H.y, H.z);
    m.rotation.set(clamp(Math.hypot(H.vx, H.vz) * 0.006, 0, 0.25), H.yaw, 0, 'YXZ');
    this.rotor.rotation.y += dt * 38; this.rotor2.rotation.y = this.rotor.rotation.y;
    this.tail.rotation.x += dt * 50;
    this.heliBeacon.material.opacity = Math.floor(g.time * 2) % 2 ? 1 : 0.1;
    H.light = damp(H.light, H.leave ? 0 : night, 2, dt);
    this.heliSpot.intensity = H.light * 900;
    this.heliSpot.target.position.copy(m.worldToLocal(_v.set(f.x, (f.y || 0), f.z)));
    // rotor sound
    if (g.audio?.ok) {
      const d = Math.hypot(H.x - g.camera.position.x, H.z - g.camera.position.z, H.y - g.camera.position.y);
      H.thudT = (H.thudT || 0) - dt;
      if (!g.audio.heli(H.x, H.z, d, 1) && H.thudT <= 0 && d < 260) { H.thudT = 0.09; g.audio.burst(0.06, 180, 0.22 * clamp(1 - d / 260, 0, 1)); }
    }
    if (!H.leave && this.level >= 4 && this.seen) {
      H.shootT -= dt;
      if (H.shootT <= 0) { H.shootT = 0.18 + (Math.floor(g.time) % 3 === 0 ? 1.4 : 0); this.npcShoot(H.x, H.y - 1, H.z, 0.1, 'rifle'); }
    }
    if (H.leave && Math.hypot(H.x - f.x, H.z - f.z) > 420) { this.heli = null; m.visible = false; this.heliSpot.intensity = 0; }
  }

  // ------------------------------------------------------------------ shooting
  // Enemy fire at the player: hit chance falls with distance and speed.
  npcShoot(x, y, z, acc, wid) {
    const g = this.game, f = this.focus(), R = this.R, p = g.player;
    const ty = (f.y || 0) + (p.vehicle ? 1.0 : 1.2);
    const d = Math.hypot(f.x - x, ty - y, f.z - z);
    const mv = p.vehicle ? p.vehicle.speed : Math.hypot(p.vx, p.vz);
    const chance = clamp(acc * (1.3 - d / 60) * (1 - clamp(mv / 30, 0, 0.6)) * (this.focusOn ? 0.5 : 1), 0.02, 0.6);
    const hit = R() < chance;
    const ox = hit ? 0 : (R() - 0.5) * 3, oy = hit ? 0 : (R() - 0.3) * 1.5, oz = hit ? 0 : (R() - 0.5) * 3;
    const hx = f.x + ox, hy = ty + oy, hz = f.z + oz;
    this.tracer(x, y, z, hx, hy, hz, 0xffe2b0);
    this.spark(x, y, z, 0xffc060, 0.7, 0.05);
    g.audio?.sfx('gun', { x, z, vol: wid === 'rifle' ? 1.1 : 0.85, kind: wid });
    if (hit) {
      if (p.vehicle) { p.vehicle.applyDamage(0.012, g); if (R() < 0.45) this.hurtPlayer(0.05); }
      else this.hurtPlayer(wid === 'rifle' ? 0.08 : 0.065);
    } else this.spark(hx, hy, hz, 0xffd9a0, 0.35, 0.08);
  }

  hurtPlayer(dmg) {
    const c = this.S, g = this.game;
    if (this.endKind || g.godMode) return;
    let left = dmg;
    if (c.armor > 0) { const a = Math.min(c.armor, left * 0.8); c.armor -= a; left -= a; }
    c.health = Math.max(0, c.health - left);
    this.hurtT = Math.min(1, this.hurtT + dmg * 4);
    this.regenT = 0;
    g.audio?.sfx('hurt');
    if (c.health <= 0) this.end('wasted');
  }

  // Direction from the player's chest to whatever is under the crosshair.
  aimDir() {
    const g = this.game, p = g.player, cam = g.camera;
    cam.getWorldDirection(_d);
    const o = cam.position;
    const skip = Math.max(0, (p.x - o.x) * _d.x + (p.y + 1.4 - o.y) * _d.y + (p.z - o.z) * _d.z) + 0.4;
    const hit = this.castShot(o.x, o.y, o.z, _d.x, _d.y, _d.z, skip, 60);
    const t = Math.max(hit.t, skip + 4);
    const tx = o.x + _d.x * t - p.x, ty = o.y + _d.y * t - (p.y + 1.42), tz = o.z + _d.z * t - p.z;
    const l = Math.hypot(tx, ty, tz) || 1;
    this.aimPoint = hit;
    return { x: tx / l, y: ty / l, z: tz / l };
  }

  // Player fire: ray from the camera through the crosshair.
  // Small arms that can be fired from a car window, best first.
  driveByWeapon() {
    const c = this.S, ok = (id) => c.owned.includes(id) && ((this.mag[id] || 0) + (c.ammo[id] || 0)) > 0;
    if ((c.cur === 'smg' || c.cur === 'pistol') && ok(c.cur)) return c.cur;
    return ['smg', 'pistol'].find(ok) || null;
  }

  playerFire(wid, muzzleAt = null, spreadMul = 1) {
    const g = this.game, w = WEAPONS[wid], R = this.R, p = g.player, h = p.human;
    const cam = g.camera;
    cam.getWorldDirection(_d);
    const pellets = w.pellets || 1;
    const muzzle = muzzleAt ? _o.copy(muzzleAt) : h.muzzle ? _o.copy(h.muzzle) : _o.set(p.x + Math.sin(p.yaw) * 0.5, p.y + 1.4, p.z + Math.cos(p.yaw) * 0.5);
    const spread = w.spread * spreadMul * (this.aiming || muzzleAt ? 1 : 2.2) * (!muzzleAt && Math.hypot(p.vx, p.vz) > 2 ? 1.6 : 1) + this.recoil;
    let anyHit = false;
    for (let k = 0; k < pellets; k++) {
      const dir = _v.copy(_d);
      dir.x += (R() - 0.5) * spread * 2; dir.y += (R() - 0.5) * spread * 2; dir.z += (R() - 0.5) * spread * 2;
      dir.normalize();
      const o = cam.position;
      // skip the part of the ray between the camera and the player
      const skip = Math.max(0, (p.x - o.x) * dir.x + (p.y + 1.4 - o.y) * dir.y + (p.z - o.z) * dir.z) + 0.4;
      const hit = this.castShot(o.x, o.y, o.z, dir.x, dir.y, dir.z, skip, w.range);
      this.tracer(muzzle.x, muzzle.y, muzzle.z, hit.x, hit.y, hit.z);
      if (hit.target) { this.applyHit(hit, w.dmg, dir); anyHit = true; }
      else if (hit.t < w.range) this.spark(hit.x, hit.y, hit.z, 0xffe0b0, 0.3, 0.1);
      if (g.mp?.connected && k === 0) g.mp.event('fire', [r2(muzzle.x), r2(muzzle.y), r2(muzzle.z), r2(hit.x), r2(hit.y), r2(hit.z), wid, hit.remoteId || null, hit.remoteId ? w.dmg * pellets : 0]);
    }
    this.spark(muzzle.x, muzzle.y, muzzle.z, 0xffb050, pellets > 1 ? 1.1 : 0.7, 0.05);
    this.light.position.copy(muzzle); this.light.intensity = 25;
    g.audio?.sfx('gun', { vol: w.loud, kind: wid });
    this.recoil = Math.min(0.06, this.recoil + w.recoil);
    g.camRig.pitch = clamp(g.camRig.pitch + w.recoil * 0.35, -0.55, 1.25);
    g.camRig.yaw += (R() - 0.5) * w.recoil * 0.3;
    if (anyHit) { const m = $('hitMark'); m.classList.remove('on'); void m.offsetWidth; m.classList.add('on'); }
    // gunshots are loud: people panic and someone calls it in
    bus.emit('playerFire', { x: p.x, z: p.z, wid });
    this.panic(p.x, p.z, 55);
    this.report('shots', p.x, p.z);
  }

  // Returns the nearest thing a ray hits: {t, x,y,z, target?, kind}
  castShot(ox, oy, oz, dx, dy, dz, t0, range) {
    const g = this.game;
    let best = { t: range, kind: null, target: null };
    // world geometry
    const tw = g.col.raycast(ox + dx * t0, oy + dy * t0, oz + dz * t0, ox + dx * range, oy + dy * range, oz + dz * range, 0.02);
    if (tw < 1) best.t = t0 + (range - t0) * tw;
    // ground (march)
    for (let t = t0; t < best.t; t += 1.5) {
      const x = ox + dx * t, y = oy + dy * t, z = oz + dz * t;
      if (y < g.ground.at(x, z, y + 2, 0.6)) { best.t = Math.max(t0, t - 0.75); break; }
    }
    const L2 = dx * dx + dz * dz;
    const humanTest = (hx, hy, hz, down, target, kind, extra) => {
      if (L2 < 1e-6) return;
      const t = ((hx - ox) * dx + (hz - oz) * dz) / L2;
      if (t < t0 || t > best.t) return;
      const cx = ox + dx * t - hx, cz = oz + dz * t - hz;
      const r = down ? 0.55 : 0.38;
      if (cx * cx + cz * cz > r * r) return;
      const y = oy + dy * t;
      if (y < hy - 0.05 || y > hy + (down ? 0.45 : 1.85)) return;
      best = { t, kind, target, head: y > hy + 1.5, ...extra };
    };
    // children can't be hurt: shots pass them by
    for (const p of g.npc.peds) if (Math.abs(p.x - ox) < range && Math.abs(p.z - oz) < range && !isChild(p)) humanTest(p.x, p.h.y, p.z, p.h.state === 'down', p, 'ped');
    for (const p of g.npc.statics) if (Math.abs(p.x - ox) < range && Math.abs(p.z - oz) < range && !isChild(p)) humanTest(p.x, p.h.y, p.z, p.h.state === 'down' || p.h.state === 'lie', p, 'static');
    for (const c of this.cops) humanTest(c.x, c.h.y, c.z, c.down, c, 'cop');
    if (g.underworld) for (const f of g.underworld.fighters) if (Math.abs(f.x - ox) < range && Math.abs(f.z - oz) < range) humanTest(f.x, f.h.y, f.z, f.down, f, 'fighter');
    g.mp?.remotes?.forEach((r) => { if (!r.inCar && r.human) humanTest(r.human.x, r.human.y, r.human.z, false, r, 'remote', { remoteId: r.id }); });
    const H = this.heli;
    if (H && !H.down) {
      const t = (H.x - ox) * dx + (H.y - oy) * dy + (H.z - oz) * dz;
      if (t > t0 && t < best.t) { const px = ox + dx * t - H.x, py = oy + dy * t - H.y, pz = oz + dz * t - H.z; if (px * px + py * py + pz * pz < 2.6 * 2.6) best = { t, kind: 'heli', target: H }; }
    }
    for (const v of g.vehicles.list) {
      if (v === g.player.vehicle || v.removed) continue;
      if (Math.abs(v.x - ox) > range || Math.abs(v.z - oz) > range) continue;
      const fx = Math.sin(v.yaw), fz = Math.cos(v.yaw);
      for (const [zo, r] of v.circles) {
        const cx = v.x + fx * zo, cz = v.z + fz * zo, cy = v.y + (v.model.roofH || 1.4) * 0.5;
        const t = ((cx - ox) * dx + (cy - oy) * dy + (cz - oz) * dz);
        if (t < t0 || t > best.t) continue;
        const px = ox + dx * t - cx, py = oy + dy * t - cy, pz = oz + dz * t - cz;
        if (px * px + pz * pz < r * r && Math.abs(py) < (v.model.roofH || 1.4) * 0.55) best = { t, kind: 'car', target: v };
      }
    }
    best.x = ox + dx * best.t; best.y = oy + dy * best.t; best.z = oz + dz * best.t;
    return best;
  }

  applyHit(hit, dmg, dir) {
    const g = this.game, k = hit.kind, tg = hit.target;
    const dm = dmg * (hit.head ? 2.5 : 1);
    if (k === 'ped' || k === 'static') {
      this.spark(hit.x, hit.y, hit.z, 0x7a0a0a, 0.35, 0.25, 0, false);
      this.hurtPed(tg, dm, Math.atan2(dir.x, dir.z), k === 'static');
      this.report(tg.hp <= 0 ? 'pedDown' : 'shootPed', tg.x, tg.z, 2 + this.R() * 3);
    } else if (k === 'cop') {
      this.spark(hit.x, hit.y, hit.z, 0x7a0a0a, 0.35, 0.25, 0, false);
      tg.hp -= dm;
      if (tg.hp <= 0) { this.knockDown(tg, Math.atan2(dir.x, dir.z), true); this.raise('copDown', 3); }
      else this.raise('copShot', 2);
    } else if (k === 'car') {
      this.spark(hit.x, hit.y, hit.z, 0xfff0c0, 0.4, 0.08);
      this.damageCar(tg, dm * 0.22);
      if (tg.police) this.raise('copShot', 2);
      if (tg.kind === 'traffic' && this.R() < 0.4) { g.vehicles.knock(tg, g); }
    } else if (k === 'heli') {
      this.spark(hit.x, hit.y, hit.z, 0xfff0c0, 0.5, 0.08);
      if (!tg.hitOnce) { tg.hitOnce = true; this.raise('copHeli', 4); }
      tg.hp -= dm;
      if (tg.hp <= 0 && !tg.down) {
        tg.down = true; tg.vy = 2;
        this.heliCool = g.time + 50;
        g.ui.toast('경찰 헬기를 격추했어요!', 'warn');
        g.progress.addXp?.(40);
        g.audio?.sfx('crash', { x: tg.x, z: tg.z });
      }
    } else if (k === 'fighter') {
      this.spark(hit.x, hit.y, hit.z, 0x7a0a0a, 0.35, 0.25, 0, false);
      if (!tg.down) { g.underworld.hit(tg, dm, Math.atan2(dir.x, dir.z), true); this.report(tg.down ? 'pedDown' : 'shootPed', tg.x, tg.z, 2 + this.R() * 3); }
    } else if (k === 'remote') {
      this.spark(hit.x, hit.y, hit.z, 0x7a0a0a, 0.35, 0.25, 0, false);
    }
  }

  hurtPed(p, dmg, dirYaw, isStatic = false, melee = false, heavy = true) {
    const h = p.h, R = this.R;
    p.hp = (p.hp ?? 1) - dmg;
    h.fallDir = dirYaw;
    if (p.hp <= 0) {
      // out of the fight: stays down for a long while, then is picked up
      h.state = 'down'; h.stateT = -90; p.injured = true; h.guard = false;
      if (!isStatic) { p.mode = 'ring'; p.vx = p.vz = 0; }
    } else {
      // some people punch back; who does is settled the first time they are hit
      if (p.brave === undefined) p.brave = !/child|elder/.test(h.avatar || h._av || '') && R() < 0.35;
      const fights = !isStatic && melee && (p.mode === 'fight' || p.brave);
      if (!isStatic && melee && !heavy) {
        // a jab or a cross rocks them back a step instead of knocking them over
        h.state = 'stagger'; h.stateT = 0; h.staggerSide = R() < 0.5 ? -1 : 1;
        h.staggerDir = Math.cos(h.yaw - dirYaw) < 0 ? 1 : -1; // facing the punch: lean back, hit from behind: lurch forward
        p.kb = { x: Math.sin(dirYaw) * 2.2, z: Math.cos(dirYaw) * 2.2 };
        p.vx = p.vz = 0;
      } else {
        h.state = 'down'; h.stateT = fights ? 2.6 : 1.5;
      }
      if (fights) {
        if (p.mode !== 'fight') this.game.ui.subtitle(PED_FIGHT[(R() * PED_FIGHT.length) | 0], 1.8);
        p.mode = 'fight'; p.t = 0; p.fightCd = heavy ? 0.6 : 0.45 + R() * 0.35;
        return;
      }
      if (!isStatic && melee && !heavy) {
        // not a fighter: hands up to shield the face for a moment, then runs from you
        p.mode = 'held'; p.t = -1.3; p.fleeFrom = { x: p.x - Math.sin(dirYaw) * 3, z: p.z - Math.cos(dirYaw) * 3 };
        if (R() < 0.6) this.game.ui.subtitle(PED_PLEAD[(R() * PED_PLEAD.length) | 0], 1.4);
        return;
      }
      if (!isStatic) {
        p.prevMode = 'ring'; p.mode = 'flee'; p.t = -6;
        p.tx = p.x + Math.sin(dirYaw) * 25; p.tz = p.z + Math.cos(dirYaw) * 25;
      }
    }
    if (R() < 0.5) this.game.ui.subtitle(melee ? PED_OUCH[(R() * PED_OUCH.length) | 0] : PED_SCREAM[(R() * PED_SCREAM.length) | 0], 1.4);
  }

  // A pedestrian in a fist fight lands a punch.
  npcPunch(q, kind = 'cross') {
    const g = this.game, p = g.player;
    if (p.vehicle || this.endKind || q.h.state === 'stagger' || q.h.state === 'down') return;
    const dx = p.x - q.x, dz = p.z - q.z;
    if (Math.hypot(dx, dz) > (kind === 'hook' ? 1.7 : 1.6)) return;
    const heavy = kind === 'hook';
    // fists up and not swinging: the punch lands on the forearms
    const blocked = p.human.guard && !(p.human.punchT > 0) && Math.cos(p.yaw - Math.atan2(-dx, -dz)) > 0.3;
    this.hurtPlayer((0.06 + this.R() * 0.04) * (heavy ? 1.6 : kind === 'jab' ? 0.7 : 1) * (blocked ? 0.35 : 1));
    this.fightT = 5;
    g.audio?.sfx('punch', { x: q.x, z: q.z, heavy: heavy && !blocked, vol: blocked ? 0.6 : 1 });
    g.camRig.shake = Math.max(g.camRig.shake || 0, blocked ? 0.1 : heavy ? 0.4 : 0.25);
    if (blocked && this.R() < 0.4) g.ui.toast('막았다!', 'info');
  }

  knockDown(c, dirYaw, cop = false) {
    c.down = true; c.downT = 0; c.h.fallDir = dirYaw; c.h.state = 'down'; c.h.aim = null;
    if (cop) this.game.audio?.sfx('bump', { x: c.x, z: c.z });
  }

  damageCar(v, amt) {
    const g = this.game;
    v.hp = (v.hp ?? 1) - amt;
    v.applyDamage(amt * 0.6, g);
    if (v.hp <= 0.25 && !v.burning && !v.burnt && !v.owned) { v.burning = true; v.burnT = 4 + this.R() * 2; this.fires.push({ v, x: v.x, y: v.y + 0.9, z: v.z, t: 0, life: 7 }); }
  }

  explode(x, y, z, srcVehicle = null) {
    const g = this.game, R = this.R, p = g.player;
    for (let i = 0; i < 14; i++) this.spark(x + (R() - 0.5) * 3, y + R() * 2, z + (R() - 0.5) * 3, R() < 0.5 ? 0xffa030 : 0xff5a10, 3 + R() * 3, 0.6 + R() * 0.4, 2);
    for (let i = 0; i < 8; i++) this.spark(x + (R() - 0.5) * 3, y + 1 + R() * 2, z + (R() - 0.5) * 3, 0x222222, 4 + R() * 3, 3 + R() * 2, 3, false);
    this.light.position.set(x, y + 2, z); this.light.intensity = 400;
    this.fires.push({ v: srcVehicle, x, y: y + 0.9, z, t: 0, life: 14 });
    g.audio?.sfx('explosion', { x, z });
    g.camRig.shake = Math.max(g.camRig.shake || 0, 0.5);
    this.panic(x, z, 70);
    const f = this.focus();
    const dp = Math.hypot(f.x - x, f.z - z);
    if (dp < 9) {
      if (p.vehicle) { p.vehicle.applyDamage(0.4 * (1 - dp / 9), g); this.hurtPlayer(0.35 * (1 - dp / 9)); }
      else { this.hurtPlayer(0.85 * (1 - dp / 9)); p.vy = 6; p.vx += (p.x - x) / (dp || 1) * 6; p.vz += (p.z - z) / (dp || 1) * 6; }
    }
    g.npc.near(x, z, 9, (q) => !isChild(q) && this.hurtPed(q, 1.2 * (1 - Math.hypot(q.x - x, q.z - z) / 10), Math.atan2(q.x - x, q.z - z)));
    for (const c of this.cops) if (!c.down && Math.hypot(c.x - x, c.z - z) < 8) this.knockDown(c, Math.atan2(c.x - x, c.z - z), true);
    if (g.underworld) for (const f of g.underworld.fighters.slice()) { const d = Math.hypot(f.x - x, f.z - z); if (!f.down && d < 9) g.underworld.hit(f, 1.6 * (1 - d / 10), Math.atan2(f.x - x, f.z - z), !srcVehicle || srcVehicle === p.vehicle || srcVehicle.kind === 'player'); }
    for (const v of g.vehicles.list) {
      if (v === srcVehicle || v.removed) continue;
      const d = Math.hypot(v.x - x, v.z - z);
      if (d < 8) { if (v.kind === 'traffic' || v.kind === 'parked') g.vehicles.knock(v, g); v.vx += (v.x - x) / (d || 1) * (8 - d); v.vz += (v.z - z) / (d || 1) * (8 - d); this.damageCar(v, 0.5 * (1 - d / 8)); }
    }
  }

  updateCars(dt) {
    const g = this.game;
    for (const v of g.vehicles.list) {
      if (!v.burning || v.burnt) continue;
      v.burnT -= dt;
      if (v.burnT <= 0) {
        v.burning = false; v.burnt = true;
        if (v.kind === 'traffic') g.vehicles.knock(v, g);
        if (v.kind !== 'player') v.kind = 'crashed';
        v.paint.set('#1b1a19'); v.damage = 1; v.health = 0.35; v.signOn = false;
        v.vy = 5; v.y += 0.3;
        this.explode(v.x, v.y, v.z, v);
        if (v.police) this.raise('copDown', 3);
        else this.report('explode', v.x, v.z, 2);
        if (g.player.vehicle === v) { this.S.health = 0; this.end('wasted'); }
        const u = this.units.find((x) => x.v === v);
        if (u) { for (const c of u.cops) this.knockDown(c, 0, true); this.units.splice(this.units.indexOf(u), 1); }
      }
    }
  }

  // ------------------------------------------------------------------ panic
  panic(x, z, r) {
    const g = this.game, R = this.R;
    g.npc.near(x, z, r, (q) => {
      if (q.mode === 'static') {
        if (q.h.state === 'down' || q.h.state === 'lie' || q.injured) return;
        q.h.state = 'crouch'; q.coverT = 6 + R() * 6;
        if (!this.cower.includes(q)) this.cower.push(q);
        return;
      }
      if (q.h.state === 'down' || q.injured) return;
      if (q.mode === 'fight' && r < 25) return;   // a fist fight nearby doesn't scare a brawler
      const dx = q.x - x, dz = q.z - z, d = Math.hypot(dx, dz) || 1;
      q.prevMode = q.mode === 'flee' ? q.prevMode || 'ring' : (q.mode === 'wait' || q.mode === 'cross' ? q.mode : 'ring');
      q.mode = 'flee'; q.t = -5 - R() * 4;
      q.tx = q.x + dx / d * 30; q.tz = q.z + dz / d * 30;
    });
    // statics are not in the grid: check directly
    for (const q of g.npc.statics) {
      if (Math.abs(q.x - x) > r || Math.abs(q.z - z) > r) continue;
      if (q.h.state === 'down' || q.injured) continue;
      if (q.h.state === 'lie') { q.h.state = 'crouch'; }
      q.h.state = 'crouch'; q.coverT = 6 + R() * 6;
      if (!this.cower.includes(q)) this.cower.push(q);
    }
  }
  updateCower(dt) {
    for (let i = this.cower.length - 1; i >= 0; i--) {
      const q = this.cower[i];
      if (q.injured || q.h.state === 'down') { this.cower.splice(i, 1); continue; }
      q.coverT -= dt;
      if (q.coverT <= 0) { q.h.state = q.state; this.cower.splice(i, 1); }
    }
  }

  // ------------------------------------------------------------------ events
  onCarHit(e) {
    const g = this.game, pv = g.player.vehicle;
    if (e.v === pv && e.other) {
      if (e.other.police && e.speed > 4) this.raise('copAssault', Math.max(1, this.level));
      if (e.speed > 9) this.damageCar(e.other, (e.speed - 9) * 0.02);
    }
    if (e.v && e.speed > 14 && !e.v.owned) this.damageCar(e.v, (e.speed - 14) * 0.025);
    if (e.v === pv && e.speed > 16) this.hurtPlayer((e.speed - 16) * 0.012);
  }
  onPedHit({ p }) {
    p.hp = (p.hp ?? 1) - 0.45;
    if (p.hp <= 0) { p.injured = true; p.h.stateT = -60; }
    this.report('hitPed', p.x, p.z);
    this.panic(p.x, p.z, 20);
  }

  // ------------------------------------------------------------------ carjack
  // Called by the vehicle manager when the player opens an occupied car.
  carjack(v) {
    const g = this.game, p = g.player;
    const fx = Math.sin(v.yaw), fz = Math.cos(v.yaw);
    const lx = fz, lz = -fx;
    const off = v.model.W / 2 + 0.7;
    const x = v.x + lx * off, z = v.z + lz * off;
    if (v.kind === 'traffic') g.traffic.release(v);
    const isCop = !!v.police;
    // the driver is thrown out on the street
    const ped = g.npc.spawnAt ? g.npc.spawnAt(x + fx * 0.4, z + fz * 0.4, 'casual') : null;
    if (ped) {
      ped.h.state = 'down'; ped.h.stateT = 1.8; ped.h.fallDir = Math.atan2(lx, lz);
      ped.prevMode = 'ring'; ped.mode = 'flee'; ped.t = -7;
      ped.tx = x + lx * 25; ped.tz = z + lz * 25;
      g.ui.subtitle(JACK_LINES[(this.R() * JACK_LINES.length) | 0], 2);
    }
    v.kind = 'parked';
    v.vx = v.vz = 0; v.speed = 0;
    p.place(x, z, Math.atan2(-lx, -lz));
    g.audio?.sfx('door');
    if (isCop) { const u = this.units.find((q) => q.v === v); if (u) this.units.splice(this.units.indexOf(u), 1); v.police = false; v.signOn = false; this.raise('stealCop', 2); if (v.military) g.ui.toast('군용 트럭을 탈취했어요', 'warn'); }
    else this.report('carjack', v.x, v.z);
    return true;
  }

  // ------------------------------------------------------------------ melee
  melee(wid) {
    const g = this.game, p = g.player, h = p.human;
    // punches thrown in quick succession go jab, cross, hook
    if (wid === 'fist') { this.combo = this.comboT > 0 ? ((this.combo || 0) + 1) % 3 : 0; this.comboT = 1.0; }
    const kind = wid === 'bat' ? 'bat' : ['jab', 'cross', 'hook'][this.combo || 0];
    const M = MELEE[kind];
    h.punchKind = kind; h.punchT = h.punchDur = M.dur;
    this.meleeHitT = M.hit; this.meleeKind = kind; this.meleeW = wid;
    this.fireT = M.rate; this.fightT = 5;
    // soft lock: turn to the nearest person in front and step in if they are just out of reach
    const tgt = this.meleeTarget = this.pickMeleeTarget(3.4);
    if (tgt) {
      const dx = tgt.x - p.x, dz = tgt.z - p.z, d = Math.hypot(dx, dz) || 1;
      p.faceYaw = Math.atan2(dx, dz); p.faceT = M.dur; p.yaw = p.faceYaw; h.yaw = p.yaw;
      const gap = d - (M.reach - 0.45);
      if (gap > 0.05) { p.lungeLeft = gap; p.lungeDx = dx / d; p.lungeDz = dz / d; }
    }
    g.audio?.sfx('swing', { heavy: M.heavy });
  }
  // who a punch thrown now would go to: close, and in the direction you are moving or looking
  pickMeleeTarget(r) {
    const g = this.game, p = g.player;
    const yaw = Math.hypot(p.vx, p.vz) > 1 ? p.yaw : g.camRig.yaw;
    const fx = Math.sin(yaw), fz = Math.cos(yaw);
    let best = null, bestS = Infinity;
    const consider = (x, z, o, bias = 0) => {
      const dx = x - p.x, dz = z - p.z, d = Math.hypot(dx, dz);
      if (d > r || d < 0.05) return;
      const cos = (dx * fx + dz * fz) / d;
      if (cos < 0.3) return;
      const sc = d + (1 - cos) * 2.2 - bias;
      if (sc < bestS) { bestS = sc; best = { x, z, o }; }
    };
    // children are never a target
    const ok = (q) => !q.injured && !isChild(q) && q.h.state !== 'down' && q.h.state !== 'fall' && q.h.state !== 'lie';
    g.npc.near(p.x, p.z, r, (q) => { if (ok(q)) consider(q.x, q.z, q, q.mode === 'fight' ? 0.6 : 0); });
    for (const q of g.npc.statics) if (ok(q) && Math.abs(q.x - p.x) < r && Math.abs(q.z - p.z) < r) consider(q.x, q.z, q);
    if (g.underworld) for (const f of g.underworld.fighters) if (!f.down) consider(f.x, f.z, f, 0.3);
    for (const c of this.cops) if (!c.down) consider(c.x, c.z, c);
    return best;
  }
  meleeResolve() {
    const g = this.game, p = g.player, w = WEAPONS[this.meleeW], M = MELEE[this.meleeKind] || MELEE.cross;
    const fx = Math.sin(p.yaw), fz = Math.cos(p.yaw);
    const reach = this.meleeW === 'bat' ? w.range : M.reach;
    const test = (x, z) => { const dx = x - p.x, dz = z - p.z, ah = dx * fx + dz * fz, lat = Math.abs(dx * fz - dz * fx); return ah > -0.2 && ah < reach && lat < 0.95; };
    const dmg = w.dmg * M.mul, heavy = M.heavy;
    bus.emit('playerMelee', { test });
    const hitPed = (q) => { this.hurtPed(q, dmg, p.yaw, q.mode === 'static', true, heavy); this.report('assault', q.x, q.z); return q; };
    const hitFighter = (f) => { g.underworld.hit(f, dmg, p.yaw, true); this.report('assault', f.x, f.z); return f; };
    const hitCop = (c) => { c.hp -= dmg; if (c.hp <= 0) this.knockDown(c, p.yaw, true); this.raise('copAssault', 2); return c; };
    let hit = null;
    // the person the punch was aimed at first, then anyone else in reach
    const T = this.meleeTarget?.o;
    if (T && test(T.x, T.z)) {
      if (this.cops.includes(T)) { if (!T.down) hit = hitCop(T); }
      else if (g.underworld?.fighters.includes(T)) { if (!T.down) hit = hitFighter(T); }
      else if (!T.injured && !isChild(T) && T.h.state !== 'down') hit = hitPed(T);
    }
    if (!hit) for (const q of [...g.npc.peds, ...g.npc.statics]) {
      if (!test(q.x, q.z) || q.injured || isChild(q)) continue;
      hit = hitPed(q); break;
    }
    if (!hit && g.underworld) for (const f of g.underworld.fighters) {
      if (f.down || !test(f.x, f.z)) continue;
      hit = hitFighter(f); break;
    }
    if (!hit) for (const c of this.cops) {
      if (c.down || !test(c.x, c.z)) continue;
      hit = hitCop(c); break;
    }
    this.meleeTarget = null;
    if (!hit) return;
    g.audio?.sfx('punch', { heavy, x: hit.x, z: hit.z });
    g.camRig.shake = Math.max(g.camRig.shake || 0, heavy ? 0.32 : 0.14);
    // a split-second freeze sells the impact
    this.hitStopUntil = performance.now() + (heavy ? 85 : 40);
    if (this.meleeW === 'fist') {
      // a fist fight draws a crowd: some film it, some call the police
      if (!(this.crowdT > 0)) { g.npc.watchFight?.(p.x, p.z); this.crowdT = 8; }
    } else this.panic(p.x, p.z, 18);
  }

  // ------------------------------------------------------------------ end states
  end(kind) {
    const g = this.game;
    if (this.endKind) return;
    this.endKind = kind; this.endT = 0;
    this.robbery = null;
    g.timeScale = 0.3;
    document.body.classList.add('end-' + kind);
    $('endTitle').textContent = kind === 'busted' ? '체포됨' : '의식 잃음';
    $('endSub').textContent = kind === 'busted' ? 'NCPD에 연행되었습니다' : '응급차가 오고 있습니다';
    this.elEnd.hidden = false;
    this.elEnd.className = kind;
    g.audio?.sfx(kind === 'busted' ? 'busted' : 'wasted');
    if (g.missions?.cur) g.missions.fail(kind === 'busted' ? '경찰에 체포됐어요' : '쓰러졌어요');
  }
  updateEnd(dt) {
    const g = this.game;
    this.endT += dt;
    if (this.endT > 4.2) {
      const kind = this.endKind;
      this.endKind = null; g.timeScale = 1;
      document.body.classList.remove('end-busted', 'end-wasted');
      this.elEnd.hidden = true;
      const p = g.player, c = this.S;
      if (p.aircraft) g.aircraft.exit(true);
      if (p.chute) endChute(p);
      if (p.vehicle) { const v = p.vehicle; g.vehicles.exit(); if (p.vehicle) { p.vehicle = null; v.driver = null; v.kind = 'crashed'; } g.camRig.setMode('foot'); }
      const f = this.focus();
      const site = this.nearestSite(kind === 'busted' ? 'police' : 'hospital', f.x, f.z);
      if (site) p.place(site.x, site.z + 2, Math.PI);
      for (const u of this.units.slice()) this.despawnUnit(u);
      this.cops.length = 0;
      if (this.heli) { this.heli = null; this.heliMesh.visible = false; this.heliSpot.intensity = 0; }
      this.clearWanted(true);
      const money = g.state.money;
      if (kind === 'busted') {
        const fine = Math.min(money, Math.max(100, Math.round(money * 0.08)));
        g.state.money -= fine;
        for (const id of Object.keys(c.ammo)) c.ammo[id] = Math.floor(c.ammo[id] * 0.6);
        g.ui.big('석방', `벌금 $${fine.toLocaleString()} · 탄약 일부 압수`, 3.5);
        c.health = Math.max(c.health, 0.5);
      } else {
        const bill = Math.min(money, 500);
        g.state.money -= bill;
        c.health = 1; c.armor = 0;
        g.ui.big('퇴원', `병원비 $${bill.toLocaleString()}`, 3.5);
      }
      g.env.setHour?.((g.env.hour + (kind === 'busted' ? 6 : 8)) % 24);
      g.ui.flash();
      bus.emit('respawn', kind);
    }
  }

  // ------------------------------------------------------------------ input & frame
  selectWeapon(id) {
    const c = this.S;
    if (!c.owned.includes(id)) { this.game.ui.toast(`${WEAPONS[id].ko}이(가) 없어요. 총포상에서 살 수 있어요`, 'info'); return; }
    if (c.cur !== id) { c.cur = id; this.game.audio?.sfx('click'); this.autoReload(id); }
  }

  updateWheel(dt) {
    const g = this.game, input = g.input, W = this.wheel;
    const holding = input.isDown('weapon') && !g.player.vehicle && !g.ui.panelOpen;
    if (holding && !W.open) { W.open = true; W.x = 0; W.y = 0; this.elWheel.hidden = false; g.timeScale = this.endKind ? g.timeScale : 0.25; }
    if (W.open) {
      const [dx, dy] = input.consumeLook();
      W.x = clamp(W.x + dx * 260, -120, 120); W.y = clamp(W.y + dy * 260, -120, 120);
      const c = this.S;
      let pick = null;
      if (Math.hypot(W.x, W.y) > 30) {
        const a = Math.atan2(W.y, W.x) * 180 / Math.PI + 90;
        const idx = ((Math.round(a / 60) % 6) + 6) % 6;
        pick = WEAPON_ORDER[idx];
      }
      W.pick = pick;
      for (const el of this.elWheel.querySelectorAll('.ws')) {
        const id = el.dataset.w, own = c.owned.includes(id);
        el.classList.toggle('own', own); el.classList.toggle('sel', id === (pick || c.cur));
        el.querySelector('small').textContent = own && WEAPONS[id].mag ? String(this.totalAmmo(id)) : own ? '' : '없음';
      }
      $('wheelCenter').textContent = WEAPONS[pick || c.cur].ko;
      if (!holding) {
        W.open = false; this.elWheel.hidden = true;
        if (!this.endKind) g.timeScale = this.focusOn ? 0.45 : 1;
        if (pick && c.owned.includes(pick)) this.selectWeapon(pick);
      }
    }
  }

  update(dt) {
    const g = this.game;
    if (g.titleMode) { this.elVitals.style.display = 'none'; return; }
    this.elVitals.style.display = '';
    const p = g.player, input = g.input, c = this.S, h = p.human;
    const rdt = g.realDt || dt;
    this.updateFx(dt);
    this.updateCower(dt);
    this.updateCars(dt);
    if (this.endKind) { this.updateEnd(rdt); this.updateHud(dt); h.aim = null; this.aiming = false; g.camRig.aiming = false; return; }
    const ui = g.ui, busy = ui.panelOpen || ui.mapOpen || ui.chatOpen;
    // weapon selection
    if (!busy) {
      for (let i = 0; i < 6; i++) if (input.pressed('w' + (i + 1))) this.selectWeapon(WEAPON_ORDER[i]);
      this.updateWheel(rdt);
    }
    const wid = this.weapon, w = WEAPONS[wid];
    h.weapon = p.vehicle ? null : (wid === 'fist' ? null : wid);
    // focus (slow motion)
    if (!busy && input.pressed('focus')) {
      if (!this.focusOn && (c.focus ?? 1) > 0.15) { this.focusOn = true; g.audio?.sfx('focusIn'); }
      else if (this.focusOn) { this.focusOn = false; g.audio?.sfx('focusOut'); }
    }
    if (this.focusOn) { c.focus = Math.max(0, (c.focus ?? 1) - rdt * 0.1); if (c.focus <= 0) { this.focusOn = false; g.audio?.sfx('focusOut'); } }
    else c.focus = Math.min(1, (c.focus ?? 1) + rdt * 0.012);
    if (!this.wheel.open) g.timeScale = this.focusOn ? 0.45 : performance.now() < (this.hitStopUntil || 0) ? 0.08 : 1;
    document.body.classList.toggle('focus-on', this.focusOn);
    // aim / fire on foot
    const onFoot = !p.vehicle && !p.passengerOf && !p.aircraft && !p.chute && !p.inWater;
    this.aiming = onFoot && !busy && !this.wheel.open && input.isDown('aim') && (isGun(wid) || wid === 'fist' || wid === 'bat');
    g.camRig.aiming = this.aiming && isGun(wid);
    p.lockYaw = this.aiming ? g.camRig.yaw : null;
    p.speedMul = this.aiming ? 0.55 : 1;
    if (this.aiming && !this._wasAiming && g.camRig.pitch > 0.14) this._pitchEase = true;
    if (!this.aiming) this._pitchEase = false;
    if (this._pitchEase) { g.camRig.pitch = damp(g.camRig.pitch, 0.05, 7, rdt); if (g.camRig.pitch < 0.08) this._pitchEase = false; }
    this._wasAiming = this.aiming;
    h.aim = this.aiming && isGun(wid) ? this.aimDir() : null;
    this.fireT -= dt; this.recoil = damp(this.recoil, 0, 6, dt);
    this.comboT = Math.max(0, (this.comboT || 0) - dt);
    this.fightT = Math.max(0, (this.fightT || 0) - rdt);
    this.crowdT = Math.max(0, (this.crowdT || 0) - rdt);
    // fists up while a fight is on, or while holding aim with bare hands
    h.guard = onFoot && wid === 'fist' && !busy && (this.fightT > 0 || this.aiming) && Math.hypot(p.vx, p.vz) < 5;
    if (h.punchT > 0) h.punchT = Math.max(0, h.punchT - dt);
    if (this.meleeHitT > 0) { this.meleeHitT -= dt; if (this.meleeHitT <= 0) { if (p.lungeLeft > 0) this.meleeHitT = 1e-3; else this.meleeResolve(); } }
    if (this.reloadT > 0) { this.reloadT -= dt; if (this.reloadT <= 0) { this.autoReload(wid); } }
    if (onFoot && !busy && !this.wheel.open) {
      if (input.pressed('reload') && w.mag && (this.mag[wid] || 0) < w.mag && (c.ammo[wid] || 0) > 0 && this.reloadT <= 0) { this.reloadT = 1.4; g.audio?.sfx('reload'); }
      const trig = w.auto ? input.isDown('attack') : input.pressed('attack');
      if (trig && this.fireT <= 0 && this.reloadT <= 0) {
        if (w.melee) { this.fireT = w.rate; this.melee(wid); }
        else if ((this.mag[wid] || 0) > 0) {
          this.fireT = w.rate; this.mag[wid]--;
          // hip fire faces the camera direction
          if (!this.aiming) { p.yaw = g.camRig.yaw; h.yaw = p.yaw; h.aim = this.aimDir(); this.hipT = 0.6; }
          this.playerFire(wid);
          if (this.mag[wid] <= 0 && (c.ammo[wid] || 0) > 0) { this.reloadT = 1.4; g.audio?.sfx('reload'); }
        } else if (input.pressed('attack')) { g.audio?.sfx('dry'); if ((c.ammo[wid] || 0) > 0) { this.reloadT = 1.4; g.audio?.sfx('reload'); } else g.ui.toast('탄약이 없어요', 'warn'); }
      }
      if (this.hipT > 0) { this.hipT -= dt; if (!this.aiming && isGun(wid)) { h.aim = this.aimDir(); p.lockYaw = g.camRig.yaw; } }
    }
    // drive-by: in a car, hold the right mouse button with a pistol or SMG
    // (keys stay free for indicators and the radio while driving)
    const dbw = p.vehicle && !busy && !this.wheel.open && input.enabled ? this.driveByWeapon() : null;
    this.driveBy = !!(dbw && input.down.has('Mouse2'));
    if (this.driveBy) {
      g.camRig.aiming = true;
      const m0 = input.down.has('Mouse0'), edge = m0 && !this._m0;
      const dw = WEAPONS[dbw];
      if ((dw.auto ? m0 : edge) && this.fireT <= 0 && this.reloadT <= 0) {
        if ((this.mag[dbw] || 0) > 0) {
          this.fireT = dw.rate * 1.15; this.mag[dbw]--;
          const v = p.vehicle, cd = g.camera.getWorldDirection(_d2);
          const rx = -Math.cos(v.yaw), rz = Math.sin(v.yaw), side = cd.x * rx + cd.z * rz > 0 ? 1 : -1;
          const half = (v.model?.width || 1.9) * 0.5 + 0.15;
          _m.set(v.x + rx * half * side + Math.sin(v.yaw) * 0.3, v.y + (v.model?.height || 1.4) * 0.78, v.z + rz * half * side + Math.cos(v.yaw) * 0.3);
          this.playerFire(dbw, _m, 1.6);
          if (this.mag[dbw] <= 0 && (c.ammo[dbw] || 0) > 0) { this.reloadT = 1.8; g.audio?.sfx('reload'); }
        } else if (edge) { g.audio?.sfx('dry'); if ((c.ammo[dbw] || 0) > 0) { this.reloadT = 1.8; g.audio?.sfx('reload'); } }
      }
      this._m0 = m0;
    } else this._m0 = false;
    // health regen up to half
    this.regenT += dt;
    if (this.regenT > 7 && c.health < 0.5) c.health = Math.min(0.5, c.health + dt * 0.02);
    // falling damage
    if (onFoot && p.vy < -15) this._fallV = p.vy;
    if (this._fallV && p.grounded) { this.hurtPlayer(clamp((-this._fallV - 15) * 0.07, 0, 1)); this._fallV = 0; }
    // wanted, police, helicopter
    this.updateWanted(dt);
    for (const u of this.units.slice()) this.driveUnit(u, dt);
    for (const cp of this.cops.slice()) this.stepCop(cp, dt);
    this.updateHeli(dt);
    this.updateBusted(dt);
    this.updateRobbery(dt);
    this.updateSiren(dt);
    this.updateHud(dt);
  }

  updateBusted(dt) {
    const g = this.game, p = g.player, f = this.focus();
    if (this.level === 0 || (p.aircraft && !p.aircraft.landed) || p.chute) { this.bustT = 0; return; }
    let close = false;
    const mv = p.vehicle ? p.vehicle.speed : Math.hypot(p.vx, p.vz);
    for (const c of this.cops) {
      if (c.down) continue;
      const d = Math.hypot(c.x - f.x, c.z - f.z);
      if (d < (p.vehicle ? 3.2 : 1.6) && mv < (p.vehicle ? 1.5 : 2.2) && (this.level <= 2 || !isGun(this.weapon) || !this.aiming)) close = true;
    }
    if (p.vehicle && mv < 1) for (const u of this.units) if (!u.leave && Math.hypot(u.v.x - f.x, u.v.z - f.z) < 7 && this.level <= 2) close = true;
    this.bustT = close ? this.bustT + dt : Math.max(0, this.bustT - dt * 2);
    if (this.bustT > (p.vehicle ? 3 : 1.4)) this.end('busted');
  }

  updateSiren(dt) {
    const g = this.game, a = g.audio;
    if (!a?.ok) return;
    let best = Infinity, bv = null;
    const cam = g.camera.position;
    for (const u of this.units) { if (u.leave) continue; const d = Math.hypot(u.v.x - cam.x, u.v.z - cam.z); if (d < best) { best = d; bv = u.v; } }
    const vol = bv ? clamp(1 - best / 220, 0, 1) * 0.11 : 0;
    // recorded siren loops when the audio files are there
    if (a.siren(vol, best < 60, bv?.x, bv?.z)) { if (this.siren) { this.siren.o.stop(); this.siren.o2.stop(); this.siren = null; } }
    else if (!this.siren && vol > 0) {
      const ctx = a.ctx;
      const o = ctx.createOscillator(), o2 = ctx.createOscillator(), gn = ctx.createGain(), f = ctx.createBiquadFilter();
      o.type = 'sawtooth'; o2.type = 'square'; f.type = 'lowpass'; f.frequency.value = 2400;
      gn.gain.value = 0;
      o.connect(f); o2.connect(f); f.connect(gn).connect(a.sfxBus);
      o.start(); o2.start();
      this.siren = { o, o2, gn, ph: 0 };
    }
    if (this.siren) {
      const s = this.siren, t = a.ctx.currentTime;
      s.ph += dt;
      // wail, switching to yelp when close
      const yelp = best < 60;
      const k = yelp ? 0.5 + 0.5 * Math.sin(s.ph * Math.PI * 2 * 3.2) : 0.5 + 0.5 * Math.sin(s.ph * Math.PI * 2 * 0.32);
      const fr = 620 + k * 760;
      s.o.frequency.setTargetAtTime(fr, t, 0.02); s.o2.frequency.setTargetAtTime(fr * 0.5, t, 0.02);
      s.gn.gain.setTargetAtTime(vol, t, 0.15);
      if (vol <= 0.0005 && !bv) { s.o.stop(t + 0.3); s.o2.stop(t + 0.3); this.siren = null; }
    }
    // red/blue light wash at night from the nearest unit
    if (bv && best < 60 && U.uNight.value > 0.2) {
      const red = Math.floor(g.time * 3.2) % 2 === 0;
      this.copLight.color.set(red ? 0xff2020 : 0x2050ff);
      this.copLight.position.set(bv.x, bv.y + 2.2, bv.z);
      this.copLight.intensity = 40 * U.uNight.value;
    } else this.copLight.intensity = 0;
  }

  // People drawn by the crime system: officers.
  drawPeople(people, t) {
    const cam = this.game.camera.position;
    for (const c of this.cops) {
      const dx = c.x - cam.x, dz = c.z - cam.z;
      if (dx * dx + dz * dz > 160 * 160) continue;
      c.h.priority = 1;
      people.draw(c.h, t, 1);
    }
  }

  // Minimap / big map overlay.
  drawMap(ctx, P, big) {
    const g = this.game, t = g.time;
    const blink = Math.floor(t * 4) % 2 === 0;
    for (const u of this.units) {
      if (u.leave) continue;
      const [x, y] = P(u.v.x, u.v.z);
      ctx.fillStyle = blink ? '#ff3344' : '#3d6bff';
      ctx.beginPath(); ctx.arc(x, y, big ? 6 : 5, 0, Math.PI * 2); ctx.fill();
      ctx.lineWidth = 1.5; ctx.strokeStyle = '#fff'; ctx.stroke();
    }
    for (const c of this.cops) {
      if (c.down) continue;
      const [x, y] = P(c.x, c.z);
      ctx.fillStyle = blink ? '#3d6bff' : '#ff3344';
      ctx.beginPath(); ctx.arc(x, y, 3, 0, Math.PI * 2); ctx.fill();
    }
    if (this.heli) {
      const [x, y] = P(this.heli.x, this.heli.z);
      ctx.strokeStyle = blink ? '#ff3344' : '#3d6bff'; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.moveTo(x - 7, y); ctx.lineTo(x + 7, y); ctx.moveTo(x, y - 7); ctx.lineTo(x, y + 7); ctx.stroke();
    }
    if (this.level > 0 && !this.seen) {
      const [x, y] = P(this.lastKnown.x, this.lastKnown.z);
      const [x2] = P(this.lastKnown.x + 60, this.lastKnown.z);
      ctx.fillStyle = 'rgba(255,60,80,0.12)'; ctx.strokeStyle = 'rgba(255,60,80,0.5)'; ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.arc(x, y, Math.abs(x2 - x), 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    }
  }

  // Multiplayer: a friend fired; draw it and take damage if we were the target.
  remoteFire(remote, d) {
    if (!Array.isArray(d) || d.length < 7 || !d.slice(0, 6).every(Number.isFinite)) return;
    const g = this.game;
    this.tracer(d[0], d[1], d[2], d[3], d[4], d[5]);
    this.spark(d[0], d[1], d[2], 0xffb050, 0.7, 0.05);
    g.audio?.sfx('gun', { x: d[0], z: d[2], kind: d[6] });
    if (d[7] && d[7] === g.mp.myId() && Number.isFinite(d[8])) {
      if (g.settings.friendlyFire === false) return;
      this.hurtPlayer(clamp(d[8], 0, 0.8) * 0.5);
      g.ui.toast(`${remote.name}에게 맞았어요`, 'warn');
    }
  }

  stats() { return { level: this.level, units: this.units.length, cops: this.cops.length, heli: !!this.heli, health: this.S.health, weapon: this.weapon }; }
}

function r2(n) { return Math.round(n * 100) / 100; }
