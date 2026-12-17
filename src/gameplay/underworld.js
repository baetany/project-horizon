// Underworld: armed people who are not police (gang crews, security guards,
// contract targets and their bodyguards, soldiers), gang turf and gang wars,
// cash drops, holding people up at gunpoint, breaking into parked cars and
// traffic offences that a patrol car sees.
import * as THREE from 'three';
import { Human, advanceGait } from '../player/human.js';
import { clamp, damp, dampAngle, rng } from '../utils/math.js';
import { isGun, WEAPONS } from './weapons.js';
import { bus } from '../core/log.js';

export const GANGS = {
  vipers: {
    name: '바이퍼스', color: '#37b24d', x: 120, z: 600, r: 150,
    avatars: ['m_sport', 'm_casual2', 'm_casual5', 'm_casual8'],
    warn: ['여긴 바이퍼스 구역이야. 볼일 없으면 꺼져.', '어이, 여기서 뭐 하냐?', '구경났냐? 갈 길 가.'],
    angry: ['바이퍼스 건드리면 어떻게 되는지 보여 주지!', '저놈 잡아!', '감히 우리 구역에서!'],
  },
  crowns: {
    name: '레드 크라운', color: '#e03131', x: 525, z: 250, r: 140,
    avatars: ['m_casual6', 'm_casual7', 'm_casual3', 'm_casual1'],
    warn: ['크라운 구역이다. 조용히 지나가.', '처음 보는 얼굴인데?', '여기 우리 땅이야.'],
    angry: ['크라운한테 덤볐다 이거지!', '쏴! 쏴 버려!', '이 동네에서 살아 나갈 생각 마!'],
  },
};
const TEAM_COLOR = { vipers: '#37b24d', crowns: '#e03131', guard: '#4dabf7', target: '#ffd43b', merc: '#fd7e14', soldier: '#868e96' };
const WAR_MIN = 150, WAR_MAX = 280;

class Fighter {
  constructor(seed, o, game) {
    const av = o.avatar || 'm_casual1';
    this.h = new Human(seed, { avatar: av, sex: av[0], shirt: o.shirt || '#30343a', pants: o.pants || '#22262b', priority: 1 });
    this.h.role = o.team;
    this.wid = o.weapon || 'pistol';
    this.h.weapon = this.wid === 'fist' ? null : this.wid;
    this.team = o.team; this.hp = o.hp ?? 1; this.maxHp = this.hp;
    this.down = false; this.downT = 0;
    this.h.x = o.x; this.h.z = o.z; this.h.y = game.ground.at(o.x, o.z, 999); this.h.yaw = o.yaw ?? Math.random() * 6.28;
    this.home = { x: o.x, z: o.z };
    this.vx = 0; this.vz = 0;
    this.shootT = 0.8 + Math.random() * 1.2; this.strafe = Math.random() < 0.5 ? 1 : -1; this.strafeT = 2;
    this.acc = o.acc ?? 0.22; this.loot = o.loot ?? 30;
    this.alerted = !!o.alerted; this.keep = o.keep ?? 10;
    this.idle = o.idle || (Math.random() < 0.5 ? 'idle' : 'talk');
    this.group = o.group || null; this.tag = o.tag || null; this.label = o.label || null;
    this.leash = o.leash ?? 45;
    this.wanderT = Math.random() * 4;
  }
  get x() { return this.h.x; } get z() { return this.h.z; }
}

export class Underworld {
  constructor(game) {
    this.game = game;
    this.R = rng(9091);
    this.fighters = [];
    this.pickups = [];
    this.aggro = { vipers: 0, crowns: 0 };
    this.crews = {};           // gang id -> true while its turf crew is spawned
    this.warT = WAR_MIN;       // next gang war
    this.war = null;
    this.warnT = 0;
    this.offT = 0;
    this.seed = 7000;
    // cash bundle look
    this.cashGeo = new THREE.BoxGeometry(0.34, 0.12, 0.2);
    this.cashMat = new THREE.MeshStandardMaterial({ color: 0x3f9b4b, roughness: 0.6, emissive: 0x1d5f27, emissiveIntensity: 0.6 });
    bus.on('playerFire', (e) => this.onPlayerFire(e));
    bus.on('respawn', () => this.onRespawn());
    for (const [id, gdef] of Object.entries(GANGS)) {
      game.city.pois['turf_' + id] = { x: gdef.x, z: gdef.z, label: gdef.name + ' 구역', icon: 'gang_' + id, text: () => null };
    }
  }

  // ---------------------------------------------------------------- people
  spawn(o) {
    const f = new Fighter(this.seed++, o, this.game);
    this.fighters.push(f);
    return f;
  }
  remove(f) {
    const i = this.fighters.indexOf(f);
    if (i >= 0) this.fighters.splice(i, 1);
  }

  isGang(team) { return team === 'vipers' || team === 'crowns'; }
  // does `a` want to fight `b`?
  enemies(a, b) {
    if (a.team === b.team) return false;
    if (this.isGang(a.team) && this.isGang(b.team)) return true;
    if ((a.team === 'guard' || a.team === 'soldier') && b.team === 'merc') return true;
    if (a.team === 'merc' && (b.team === 'guard' || b.team === 'soldier')) return true;
    return false;
  }
  hostileToPlayer(f) {
    if (this.isGang(f.team)) return this.aggro[f.team] > 0 || f.alerted;
    return f.alerted;
  }

  // shot, punched, blown up or run over
  hit(f, dmg, dirYaw, byPlayer = true) {
    const g = this.game;
    if (f.down) return;
    f.hp -= dmg;
    if (byPlayer) this.provoke(f);
    if (f.hp <= 0) {
      f.down = true; f.downT = 0; f.h.state = 'down'; f.h.stateT = 10; f.h.fallDir = dirYaw; f.h.aim = null;
      if (f.loot > 0) this.dropCash(f.x + Math.sin(dirYaw) * 0.6, f.z + Math.cos(dirYaw) * 0.6, Math.round(f.loot * (0.6 + this.R() * 0.8)));
      bus.emit('fighterDown', { f, byPlayer });
      if (byPlayer && this.war && this.war.home === f.team) this.war.badKills++;
      if (byPlayer && this.war && this.war.rival === f.team) this.war.kills++;
    } else {
      f.stagger = 0.35; f.shootT = Math.max(f.shootT, 0.4);
    }
  }
  provoke(f) {
    const g = this.game;
    if (this.isGang(f.team)) {
      if (!(this.aggro[f.team] > 0)) g.ui.subtitle(f.team === 'vipers' ? '바이퍼스: ' + this.pick(GANGS.vipers.angry) : '레드 크라운: ' + this.pick(GANGS.crowns.angry), 2.2);
      this.aggro[f.team] = 90;
    } else {
      // the whole group joins in
      for (const o of this.fighters) if (o.group && o.group === f.group) o.alerted = true;
      f.alerted = true;
    }
  }
  pick(a) { return a[(this.R() * a.length) | 0]; }

  onPlayerFire({ x, z }) {
    // gunfire on a crew's corner sets them off
    for (const f of this.fighters) {
      if (f.down || f.alerted) continue;
      const d = Math.hypot(f.x - x, f.z - z);
      if (this.isGang(f.team) && d < 25 && !this.aggro[f.team]) { this.provoke(f); }
      else if ((f.team === 'guard' || f.team === 'target' || f.team === 'soldier') && d < 30) this.provoke(f);
    }
  }
  onRespawn() {
    this.aggro.vipers = 0; this.aggro.crowns = 0;
    for (const f of this.fighters) if (f.team !== 'guard' && f.team !== 'soldier') f.alerted = false;
  }

  // ---------------------------------------------------------------- cash
  dropCash(x, z, amount) {
    if (amount <= 0) return;
    const g = this.game, m = new THREE.Mesh(this.cashGeo, this.cashMat);
    const y = g.ground.at(x, z, 999);
    m.position.set(x, y + 0.35, z); m.castShadow = true;
    g.scene.add(m);
    this.pickups.push({ x, z, y, amount, m, t: 0 });
  }
  updatePickups(dt) {
    const g = this.game, p = g.player, v = p.vehicle;
    for (let i = this.pickups.length - 1; i >= 0; i--) {
      const c = this.pickups[i];
      c.t += dt;
      c.m.rotation.y += dt * 2.4;
      c.m.position.y = c.y + 0.35 + Math.sin(c.t * 3) * 0.06;
      const fx = v ? v.x : p.x, fz = v ? v.z : p.z;
      const near = Math.hypot(fx - c.x, fz - c.z) < (v ? 2.6 : 1.3) && Math.abs((v ? v.y : p.y) - c.y) < 2.5;
      if (near || c.t > 120) {
        if (near) { g.progress.addMoney(c.amount, '현금'); g.audio?.sfx('coin'); }
        g.scene.remove(c.m);
        this.pickups.splice(i, 1);
      }
    }
  }

  // ---------------------------------------------------------------- turf
  spawnCrew(id) {
    const g = this.game, G = GANGS[id], R = this.R;
    const spots = [];
    for (let k = 0; k < 6 && spots.length < 3; k++) {
      const pt = g.missions.roadPointNear(G.x, G.z, 15, G.r * 0.6);
      if (pt && !spots.some((s) => Math.hypot(s.x - pt.x, s.z - pt.z) < 25)) spots.push(pt);
    }
    let n = 0;
    for (const s of spots) {
      const cnt = 2 + (R() < 0.6 ? 1 : 0);
      for (let i = 0; i < cnt; i++) {
        const a = (i / cnt) * Math.PI * 2, x = s.x + Math.cos(a) * 1.3, z = s.z + Math.sin(a) * 1.3;
        if (g.col.insideBuilding(x, z, 0.3)) continue;
        const f = this.spawn({ team: id, x, z, yaw: a + Math.PI, avatar: R.pick(G.avatars), weapon: R() < 0.25 ? 'bat' : R() < 0.75 ? 'pistol' : 'smg', acc: 0.2, loot: 25 + R.int(0, 40), group: 'crew_' + id, tag: 'crew', leash: G.r });
        f.idle = i === 0 ? 'phone' : R() < 0.5 ? 'talk' : 'idle';
        n++;
      }
    }
    this.crews[id] = n > 0;
  }
  despawnCrew(id) {
    for (const f of this.fighters.slice()) if (f.team === id && f.tag === 'crew') this.remove(f);
    this.crews[id] = false;
  }

  startWar(home) {
    const g = this.game, R = this.R, rival = home === 'vipers' ? 'crowns' : 'vipers';
    const G = GANGS[home], RG = GANGS[rival];
    const pt = g.missions.roadPointNear(G.x, G.z, 40, 75);
    if (!pt) return;
    const n = 4 + R.int(0, 2);
    for (let i = 0; i < n; i++) {
      const x = pt.x + (R() - 0.5) * 5, z = pt.z + (R() - 0.5) * 5;
      if (g.col.insideBuilding(x, z, 0.3)) continue;
      this.spawn({ team: rival, x, z, avatar: R.pick(RG.avatars), weapon: R() < 0.5 ? 'smg' : 'pistol', acc: 0.2, loot: 40 + R.int(0, 40), group: 'raid', tag: 'raid', leash: 200 });
    }
    this.war = { home, rival, t: 0, kills: 0, badKills: 0, x: pt.x, z: pt.z };
    g.ui.toast(`${RG.name}가 ${G.name} 구역을 습격했어요! 갱단 패싸움 중`, 'warn');
    g.audio?.sfx('wanted');
  }
  updateWar(dt) {
    const w = this.war, g = this.game;
    if (!w) return;
    w.t += dt;
    const alive = (team, tag) => this.fighters.some((f) => f.team === team && !f.down && (!tag || f.tag === tag));
    const raidersUp = alive(w.rival, 'raid'), homeUp = alive(w.home, 'crew');
    if (!raidersUp || !homeUp || w.t > 150) {
      if (!raidersUp && w.kills >= 2 && w.badKills === 0) {
        g.ui.subtitle(`${GANGS[w.home].name}: 고맙다. 우리 구역 지켜 준 값이야.`, 3);
        g.progress.addMoney(400 + w.kills * 100, '갱단 사례금'); g.progress.addXp?.(40);
      }
      for (const f of this.fighters.slice()) if (f.tag === 'raid' && !f.down) { f.tag = 'leaving'; f.home = { x: f.x + 200, z: f.z }; }
      this.war = null;
    }
  }

  // ---------------------------------------------------------------- per frame
  update(dt) {
    const g = this.game;
    if (g.titleMode || !dt) return;
    const p = g.player, f0 = p.vehicle || p;
    // turf crews come and go with the player
    for (const id of Object.keys(GANGS)) {
      const G = GANGS[id], d = Math.hypot(f0.x - G.x, f0.z - G.z);
      if (!this.crews[id] && d < 320) this.spawnCrew(id);
      else if (this.crews[id] && d > 450 && !(this.war && (this.war.home === id || this.war.rival === id))) this.despawnCrew(id);
      if (this.aggro[id] > 0) this.aggro[id] = Math.max(0, this.aggro[id] - dt);
    }
    // gang war every few minutes while you are around a turf
    this.warT -= dt;
    if (this.warT <= 0 && !this.war) {
      this.warT = WAR_MIN + this.R() * (WAR_MAX - WAR_MIN);
      const home = Object.keys(GANGS).find((id) => this.crews[id] && Math.hypot(f0.x - GANGS[id].x, f0.z - GANGS[id].z) < 260);
      if (home && !g.missions.cur) this.startWar(home);
    }
    this.updateWar(dt);
    // people
    const cam = g.camera.position;
    for (const f of this.fighters.slice()) {
      if (f.down) {
        f.downT += dt; f.h.speed = 0; f.h.aim = null; f.h.state = 'down'; f.h.stateT = 10; advanceGait(f.h, dt);
        if (f.downT > 90 || (f.downT > 20 && Math.hypot(f.x - cam.x, f.z - cam.z) > 120)) this.remove(f);
        continue;
      }
      if (f.tag === 'leaving' && Math.hypot(f.x - f0.x, f.z - f0.z) > 160) { this.remove(f); continue; }
      this.step(f, dt);
    }
    this.updatePickups(dt);
    this.updateHoldUp(dt);
    this.updateBreakIn(dt);
    this.updateTraffic(dt);
  }

  step(f, dt) {
    const g = this.game, h = f.h, R = this.R, p = g.player, cr = g.crime;
    if (f.stagger > 0) f.stagger -= dt;
    // pick a target: the player if we are after them, else the nearest enemy fighter
    const pf = p.vehicle || p.aircraft || p;
    let tgt = null, td = Infinity, tx = 0, ty = 0, tz = 0;
    if (this.hostileToPlayer(f) && !cr.endKind && !(p.aircraft && !p.aircraft.landed)) {
      const d = Math.hypot(pf.x - f.x, pf.z - f.z);
      if (d < 70) { tgt = 'player'; td = d; tx = pf.x; ty = (pf.y || 0) + 1.1; tz = pf.z; }
    }
    for (const o of this.fighters) {
      if (o === f || o.down || !this.enemies(f, o)) continue;
      const d = Math.hypot(o.x - f.x, o.z - f.z);
      if (d < 60 && d < td) { tgt = o; td = d; tx = o.x; ty = o.h.y + 1.1; tz = o.z; }
    }
    let mx = f.x, mz = f.z, speed = 0;
    h.aim = null;
    if (!tgt) {
      // hang out at home; walk back if we strayed
      const dh = Math.hypot(f.home.x - f.x, f.home.z - f.z);
      if (dh > 3) { mx = f.home.x; mz = f.home.z; speed = dh > 12 ? 3.8 : 1.4; }
      // a word with anyone who walks up
      if (this.isGang(f.team) && !p.vehicle && Math.hypot(p.x - f.x, p.z - f.z) < 7) {
        h.yaw = dampAngle(h.yaw, Math.atan2(p.x - f.x, p.z - f.z), 4, dt);
        this.warnT -= dt;
        if (this.warnT <= 0) { this.warnT = 25; g.ui.subtitle(GANGS[f.team].name + ': ' + this.pick(GANGS[f.team].warn), 2.5); }
        // a gun pointed at the crew starts a fight
        if (cr.aiming && isGun(cr.weapon) && this.aimedAt(f.x, h.y, f.z, 25)) this.provoke(f);
      }
    } else {
      const ux = (tx - f.x) / (td || 1), uz = (tz - f.z) / (td || 1);
      const losOk = td < 15 || this.losTo(f, tx, ty, tz);
      if (f.wid === 'bat' || f.wid === 'fist') {
        // close in and swing
        mx = tx; mz = tz; speed = td > 1.3 ? 4.6 : 0;
        f.shootT -= dt;
        if (td < 1.5 && f.shootT <= 0) {
          f.shootT = 1.0 + R() * 0.5; h.punchT = 0.45;
          if (tgt === 'player') { if (!p.vehicle) { cr.hurtPlayer(f.wid === 'bat' ? 0.12 : 0.07); g.audio?.sfx('punch', { x: f.x, z: f.z }); } }
          else this.hit(tgt, f.wid === 'bat' ? 0.45 : 0.25, Math.atan2(ux, uz), false);
        }
      } else if (!losOk) {
        mx = tx; mz = tz; speed = 4.8;
      } else {
        const keep = f.keep;
        f.strafeT -= dt;
        if (f.strafeT <= 0) { f.strafeT = 1.4 + R() * 2; f.strafe *= -1; }
        if (td > keep + 8) { mx = tx; mz = tz; speed = 4.4; }
        else if (td < keep - 4) { mx = f.x - ux * 5; mz = f.z - uz * 5; speed = 2.4; }
        else { mx = f.x - uz * f.strafe * 4; mz = f.z + ux * f.strafe * 4; speed = 1.5; }
        h.aim = { x: ux, y: (ty - (h.y + 1.45)) / Math.max(td, 1), z: uz };
        f.shootT -= dt;
        if (f.shootT <= 0 && td < 48 && !(f.stagger > 0)) {
          const w = WEAPONS[f.wid] || WEAPONS.pistol;
          f.shootT = f.wid === 'smg' ? 0.16 + (R() < 0.15 ? 1.2 : 0) : f.wid === 'rifle' ? 0.25 + (R() < 0.2 ? 1 : 0) : 0.6 + R() * 0.7;
          const mzp = h.muzzle || { x: f.x + ux * 0.5, y: h.y + 1.4, z: f.z + uz * 0.5 };
          if (tgt === 'player') cr.npcShoot(mzp.x, mzp.y, mzp.z, f.acc, f.wid);
          else this.shootAt(f, tgt, mzp, td, w);
        }
      }
      // never chase too far from where we belong
      if (Math.hypot(mx - f.home.x, mz - f.home.z) > f.leash) { mx = f.home.x; mz = f.home.z; speed = Math.max(speed, 3); }
    }
    if (f.stagger > 0) speed *= 0.2;
    // move
    let dx = mx - f.x, dz = mz - f.z; const dl = Math.hypot(dx, dz);
    let vx = 0, vz = 0;
    if (dl > 0.15 && speed > 0) { vx = dx / dl * speed; vz = dz / dl * speed; }
    for (const o of this.fighters) { if (o === f || o.down) continue; const ox = f.x - o.x, oz = f.z - o.z, od = Math.hypot(ox, oz); if (od < 0.9 && od > 1e-3) { vx += ox / od * 2; vz += oz / od * 2; } }
    f.vx = damp(f.vx, vx, 8, dt); f.vz = damp(f.vz, vz, 8, dt);
    let nx = f.x + f.vx * dt, nz = f.z + f.vz * dt;
    const r = g.col.resolveCircle(nx, nz, 0.3, h.y + 0.3, 1.4, true);
    nx = r.x; nz = r.z;
    const pushed = g.vehicles.pushCircleOut(nx, nz, 0.32, h.y);
    if (pushed.hit && pushed.hit.speed > 5) {
      const byPlayer = pushed.hit === p.vehicle;
      this.hit(f, pushed.hit.speed * 0.09, Math.atan2(pushed.hit.vx, pushed.hit.vz), byPlayer);
      g.audio?.sfx('bump', { x: f.x, z: f.z });
      if (byPlayer) cr.report('hitPed', f.x, f.z);
      if (f.down) return;
    }
    h.x = pushed.x; h.z = pushed.z;
    h.y = damp(h.y, g.ground.at(h.x, h.z, h.y + 0.6, 0.6), 18, dt);
    const sp = Math.hypot(f.vx, f.vz);
    h.speed = sp;
    if (h.aim) h.yaw = dampAngle(h.yaw, Math.atan2(h.aim.x, h.aim.z), 10, dt);
    else if (sp > 0.3) h.yaw = dampAngle(h.yaw, Math.atan2(f.vx, f.vz), 9, dt);
    h.state = sp > 3.2 ? 'run' : sp > 0.2 ? 'walk' : tgt ? 'idle' : f.idle;
    advanceGait(h, dt);
  }

  losTo(f, x, y, z) { return this.game.col.raycast(f.x, f.h.y + 1.5, f.z, x, y, z, 0.05) >= 0.98; }

  // fighter shoots another fighter
  shootAt(f, o, m, d, w) {
    const g = this.game, cr = g.crime, R = this.R;
    const hit = R() < clamp(f.acc * 1.4 * (1.3 - d / 55), 0.05, 0.7);
    const ox = hit ? 0 : (R() - 0.5) * 2.5, oy = hit ? 0 : (R() - 0.3) * 1.2, oz = hit ? 0 : (R() - 0.5) * 2.5;
    cr.tracer(m.x, m.y, m.z, o.x + ox, o.h.y + 1.2 + oy, o.z + oz, 0xffe2b0);
    cr.spark(m.x, m.y, m.z, 0xffc060, 0.6, 0.05);
    g.audio?.sfx('gun', { x: m.x, z: m.z, vol: 0.8, kind: f.wid });
    if (hit) { cr.spark(o.x, o.h.y + 1.2, o.z, 0x7a0a0a, 0.35, 0.25, 0, false); this.hit(o, (w.dmg || 0.3) * 0.9, Math.atan2(o.x - f.x, o.z - f.z), false); }
    // stray rounds scare people
    if (R() < 0.1) cr.panic(m.x, m.z, 40);
  }

  // is the player's crosshair on a point (within a radius)?
  aimedAt(x, y, z, range) {
    const g = this.game, cam = g.camera, d = cam.getWorldDirection(_v);
    const o = cam.position;
    const px = x - o.x, py = y + 1.1 - o.y, pz = z - o.z;
    const t = px * d.x + py * d.y + pz * d.z;
    if (t < 0 || t > range + 8) return false;
    const cx = px - d.x * t, cy = py - d.y * t, cz = pz - d.z * t;
    return cx * cx + cy * cy + cz * cz < 0.8 * 0.8;
  }

  // ---------------------------------------------------------------- hold-ups
  updateHoldUp(dt) {
    const g = this.game, cr = g.crime, p = g.player;
    if (!cr.aiming || !isGun(cr.weapon) || p.vehicle) return;
    let best = null, bd = 18;
    g.npc.near(p.x, p.z, 18, (q) => {
      if (q.injured || q.h.state === 'down' || q.mode === 'fight') return;
      const d = Math.hypot(q.x - p.x, q.z - p.z);
      if (d < bd && this.aimedAt(q.x, q.h.y, q.z, 18)) { best = q; bd = d; }
    });
    if (!best) return;
    const q = best;
    if (q.mode !== 'held') {
      q.mode = 'held'; q.heldT = 0; q.h.stateT = 0;
      if (this.R() < 0.6) g.ui.subtitle(this.pick(['행인: 쏘, 쏘지 마세요!', '행인: 제발요, 가진 거 다 드릴게요!', '행인: 으악! 알았어요, 알았어요!']), 1.8);
      cr.report('threat', q.x, q.z);
    }
    q.t = -1.2; // stays held while the gun is on them
    q.heldT = (q.heldT || 0) + dt;
    q.h.yaw = dampAngle(q.h.yaw, Math.atan2(p.x - q.x, p.z - q.z), 6, dt);
    if (q.heldT > 1.3 && !q.robbed) {
      q.robbed = true;
      this.dropCash(q.x + Math.sin(q.h.yaw) * 0.7, q.z + Math.cos(q.h.yaw) * 0.7, 15 + ((this.R() * 140) | 0));
      g.ui.subtitle('행인: 여, 여기 지갑이요...', 1.6);
    }
  }

  // ---------------------------------------------------------------- car break-ins
  breakInCandidate() {
    const g = this.game, p = g.player;
    if (p.vehicle || p.aircraft || p.chute || p.passengerOf) return null;
    return g.vehicles.nearest(p.x, p.z, 2.8, (v) => v.kind === 'parked' && !v.owned && !v.share && !v.brokenIn && !v.police && !v.model.bike && !v.removed && !v.burning);
  }
  updateBreakIn(dt) {
    const g = this.game, R = this.R, cr = g.crime;
    // alarms already going
    for (const v of g.vehicles.list) {
      if (!(v.alarmT > 0)) continue;
      v.alarmT -= dt; v.hazard = v.alarmT > 0;
      v.alarmBeep = (v.alarmBeep || 0) - dt;
      if (v.alarmBeep <= 0 && v.alarmT > 0) { v.alarmBeep = 0.6; g.audio?.sfx('alarm', { x: v.x, z: v.z, vol: 0.8 }); }
    }
    if (g.ui.panelOpen || cr.endKind) return;
    const v = this.breakInCandidate();
    if (!v) return;
    const other = g.ui.promptReqs?.get('interact');
    if (other) return; // a shop, a story marker or a chat is using E here
    g.ui.prompt('interact', '창문 깨고 차 안 뒤지기', 1);
    if (!g.input.pressed('interact')) return;
    v.brokenIn = true;
    g.audio?.sfx('glass', { x: v.x, z: v.z });
    cr.spark(v.x, v.y + 1.1, v.z, 0xd8f0ff, 0.3, 0.3, 1);
    if (R() < 0.7) { v.alarmT = 14; }
    const roll = R();
    if (roll < 0.55) { const n = 15 + ((R() * 170) | 0); this.dropCash(v.x + Math.cos(v.yaw) * 1.6, v.z - Math.sin(v.yaw) * 1.6, n); g.ui.toast('차 안에서 현금을 찾았어요', 'good'); }
    else if (roll < 0.75) {
      const guns = ['pistol', 'smg', 'shotgun', 'rifle'].filter((w) => cr.S.owned.includes(w));
      if (guns.length) { const w = R.pick(guns); cr.S.ammo[w] = (cr.S.ammo[w] || 0) + WEAPONS[w].mag; g.ui.toast(`${WEAPONS[w].ko} 탄약을 찾았어요`, 'good'); }
      else { g.progress.addMoney(40, '차 안 동전'); }
    } else if (roll < 0.82 && !cr.S.owned.includes('pistol')) { cr.give('pistol', 24); g.ui.toast('글러브 박스에서 권총을 찾았어요', 'good'); }
    else g.ui.toast('쓸 만한 게 없네요', 'info');
    cr.report('theft', v.x, v.z);
    cr.panic(v.x, v.z, 12);
  }

  // ---------------------------------------------------------------- traffic offences
  updateTraffic(dt) {
    const g = this.game, cr = g.crime, v = g.player.vehicle;
    this.offT -= dt;
    if (!v || cr.level > 0 || this.offT > 0 || v.police) return;
    this.offT = 0.3;
    const sp = v.speed * 3.6;
    let cop = null;
    for (const a of g.traffic.agents) if (a.v.model.id === 'police' && Math.hypot(a.v.x - v.x, a.v.z - v.z) < 45) { cop = a.v; break; }
    if (!cop) return;
    const seeT = (this._seenFast = sp > 105 ? (this._seenFast || 0) + 0.3 : 0);
    if (seeT >= 0.9) { cr.raise('speeding', 1); g.ui.toast(`과속 단속 ${Math.round(sp)}km/h: 경찰이 따라와요`, 'warn'); this._seenFast = 0; return; }
    if ((!v.grounded && v.airTime > 0.8) || (v.skid > 0.85 && v.speed > 12)) { cr.raise('reckless', 1); g.ui.toast('난폭 운전: 경찰이 따라와요', 'warn'); }
  }

  // ---------------------------------------------------------------- drawing
  drawPeople(people, t) {
    const cam = this.game.camera.position;
    for (const f of this.fighters) {
      const dx = f.x - cam.x, dz = f.z - cam.z;
      if (dx * dx + dz * dz > 170 * 170) continue;
      people.draw(f.h, t, 1);
    }
  }
  drawMap(ctx, P, big) {
    const g = this.game;
    if (big) {
      for (const [id, G] of Object.entries(GANGS)) {
        const [x, y] = P(G.x, G.z), [x2] = P(G.x + G.r, G.z);
        ctx.fillStyle = G.color + '22'; ctx.strokeStyle = G.color + '99'; ctx.lineWidth = 2;
        ctx.beginPath(); ctx.arc(x, y, Math.abs(x2 - x), 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      }
    }
    for (const f of this.fighters) {
      if (f.down) continue;
      const [x, y] = P(f.x, f.z);
      const hostile = this.hostileToPlayer(f);
      ctx.fillStyle = hostile ? '#ff2b3a' : TEAM_COLOR[f.team] || '#fff';
      ctx.beginPath(); ctx.arc(x, y, hostile ? 3.6 : 2.6, 0, Math.PI * 2); ctx.fill();
      if (f.label) { ctx.strokeStyle = '#ffd43b'; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(x, y, 6.5, 0, Math.PI * 2); ctx.stroke(); }
    }
    if (this.war) {
      const [x, y] = P(this.war.x, this.war.z);
      ctx.strokeStyle = Math.floor(g.time * 3) % 2 ? '#ff2b3a' : '#ffd43b'; ctx.lineWidth = 2.5;
      ctx.beginPath(); ctx.arc(x, y, big ? 14 : 10, 0, Math.PI * 2); ctx.stroke();
    }
  }

  stats() { return { fighters: this.fighters.length, alive: this.fighters.filter((f) => !f.down).length, war: !!this.war, aggro: { ...this.aggro }, pickups: this.pickups.length }; }
}
const _v = new THREE.Vector3();
