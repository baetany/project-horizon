// Player progression: money, XP/levels, owned cars, discovered places,
// collectibles, outfits and statistics. Everything here is saved.
import { LANDMARKS } from '../world/layout.js';
import { MODEL_BY_ID } from '../vehicles/models.js';
import { bus } from '../core/log.js';

export function xpForLevel(l) { return Math.round(120 * Math.pow(l, 1.45)); }

export function freshState() {
  return {
    money: 2500, xp: 0, level: 1, coffeeBoost: 0,
    cars: [{ uid: 'c1', model: 'orion', color: '#2f6fd6', rim: '#c8ccd2', glow: '', spoiler: false, tint: 0, upgrades: { engine: 0, brakes: 0, grip: 0 }, damage: 0 }],
    activeCar: 'c1',
    discovered: [], stars: [], photos: [], stunts: [],
    missions: {}, // id -> {done: n, best: number}
    outfit: { shirt: '#2f6fd6', pants: '#2a3a5a', hair: '#1d1510', hairStyle: 'short', shoes: '#f2f2ee', avatar: 'm_casual4', owned: ['m_casual4', 'f_casual1', 'm_casual5', 'f_casual3'] },
    stats: { distance: 0, taxi: 0, deliveries: 0, races: 0, photos: 0, playTime: 0, crashes: 0 },
    combat: { health: 1, armor: 0, cur: 'fist', owned: ['fist'], ammo: {}, focus: 1 },
    tutorialDone: false,
    pos: null, // {x,z,yaw,inCar}
    day: 1,
  };
}

export class Progress {
  constructor(game) {
    this.game = game;
    this.stars = []; // filled by Collectibles
    bus.on('carHit', (e) => { if (e.v === game.player.vehicle && e.speed > 8) game.state.stats.crashes++; });
  }
  get s() { return this.game.state; }
  get discovered() { return new Set(this.s.discovered); }

  addMoney(n, why = '') {
    this.s.money = Math.max(0, Math.round(this.s.money + n));
    if (n !== 0) this.game.ui?.toast((n > 0 ? '+' : '') + '$' + Math.abs(Math.round(n)).toLocaleString() + (why ? '  ' + why : ''), n > 0 ? 'money' : 'warn');
    if (n > 0) this.game.audio?.sfx('coin');
  }
  spend(n, why = '') {
    if (this.s.money < n) { this.game.ui?.toast('돈이 부족해요 ($' + n.toLocaleString() + ' 필요)', 'warn'); return false; }
    this.addMoney(-n, why);
    return true;
  }
  addXp(n) {
    const s = this.s;
    s.xp += Math.round(n);
    let up = false;
    while (s.xp >= xpForLevel(s.level)) { s.xp -= xpForLevel(s.level); s.level++; up = true; }
    if (up) {
      this.game.ui?.big('레벨 업!', `레벨 ${s.level} 달성 · 보너스 $${(s.level * 150).toLocaleString()}`, 3.5);
      s.money += s.level * 150;
      this.game.audio?.sfx('levelup');
      bus.emit('levelUp', s.level);
    }
  }
  levelFrac() { return this.s.xp / xpForLevel(this.s.level); }

  // ---------- places
  checkDiscovery(x, z) {
    for (const l of LANDMARKS) {
      if (this.s.discovered.includes(l.id)) continue;
      if (Math.hypot(x - l.x, z - l.z) < (l.r || 55)) {
        this.s.discovered.push(l.id);
        this.game.ui?.big('새로운 장소 발견', l.name + ' · ' + l.desc, 4);
        this.addXp(60); this.addMoney(100, '탐험 보상');
        bus.emit('discovered', l);
      }
    }
  }

  // ---------- collectibles
  checkStars(x, y, z) {
    for (let i = 0; i < this.stars.length; i++) {
      if (this.s.stars.includes(i)) continue;
      const p = this.stars[i];
      if (Math.abs(p.x - x) < 2.4 && Math.abs(p.z - z) < 2.4 && Math.abs(p.y + 1 - y) < 3.5) {
        this.s.stars.push(i);
        const n = this.s.stars.length;
        this.game.ui?.big('노바 스타 ' + n + ' / ' + this.stars.length, n === this.stars.length ? '모든 별을 모았어요! 특별 보상 $25,000' : '숨겨진 별을 찾았어요', 3);
        this.addXp(40); this.addMoney(n === this.stars.length ? 25000 : 250);
        this.game.audio?.sfx('star');
        bus.emit('star', i);
      }
    }
  }

  // ---------- cars
  ownedCar(uid) { return this.s.cars.find((c) => c.uid === uid); }
  addCar(modelId, color) {
    const uid = 'c' + Date.now().toString(36) + Math.floor(Math.random() * 1000);
    const m = MODEL_BY_ID[modelId];
    this.s.cars.push({ uid, model: modelId, color: color || m.paints[0], rim: '#c8ccd2', glow: '', spoiler: false, tint: 0, upgrades: { engine: 0, brakes: 0, grip: 0 }, damage: 0 });
    return uid;
  }
  // write vehicle customization back into the saved car
  syncCar(v) {
    if (!v || !v.ownedUid) return;
    const c = this.ownedCar(v.ownedUid);
    if (!c) return;
    Object.assign(c, v.customization(), { damage: v.damage });
  }

  tick(dt) {
    const s = this.s;
    s.stats.playTime += dt;
    if (s.coffeeBoost > 0) s.coffeeBoost = Math.max(0, s.coffeeBoost - dt);
    const v = this.game.player.vehicle;
    if (v) s.stats.distance += v.speed * dt;
  }
}
