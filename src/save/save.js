// Save system: versioned JSON in localStorage with a checksum and a backup
// copy per slot. Corrupted saves fall back to the backup; if storage is not
// available (private mode, blocked) saves are kept in memory for the session.
import { freshState } from '../gameplay/progress.js';
import { SPAWN } from '../world/layout.js';
import { endChute } from '../player/chute.js';
import { MODEL_BY_ID } from '../vehicles/models.js';
import { log, bus } from '../core/log.js';

const PREFIX = 'horizon.save.';
const VERSION = 2;
const SLOTS = [['auto', '자동 저장'], ['1', '슬롯 1'], ['2', '슬롯 2'], ['3', '슬롯 3']];
const mem = new Map();

function store() {
  try { const k = '__h_test'; localStorage.setItem(k, '1'); localStorage.removeItem(k); return localStorage; }
  catch { return { getItem: (k) => (mem.has(k) ? mem.get(k) : null), setItem: (k, v) => mem.set(k, v), removeItem: (k) => mem.delete(k) }; }
}
function checksum(str) {
  let h = 0x811c9dc5;
  for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 0x01000193); }
  return (h >>> 0).toString(16);
}

// Bring older or partial saves up to the current shape.
function migrate(state) {
  const base = freshState();
  const s = Object.assign(base, state || {});
  s.stats = Object.assign(freshState().stats, state?.stats || {});
  s.outfit = Object.assign(freshState().outfit, state?.outfit || {});
  if (!Array.isArray(s.cars) || !s.cars.length) s.cars = freshState().cars;
  s.cars = s.cars.filter((c) => c && MODEL_BY_ID[c.model]).map((c) => Object.assign({ rim: '#c8ccd2', glow: '', spoiler: false, tint: 0, damage: 0 }, c, { upgrades: Object.assign({ engine: 0, brakes: 0, grip: 0 }, c.upgrades || {}) }));
  if (!s.cars.length) s.cars = freshState().cars;
  if (!s.cars.find((c) => c.uid === s.activeCar)) s.activeCar = s.cars[0].uid;
  for (const k of ['discovered', 'stars', 'photos']) if (!Array.isArray(s[k])) s[k] = [];
  if (typeof s.missions !== 'object' || !s.missions) s.missions = {};
  s.money = Number.isFinite(s.money) ? s.money : 2500;
  s.level = Math.max(1, s.level | 0); s.xp = Math.max(0, +s.xp || 0);
  return s;
}

export class SaveSystem {
  constructor(game) {
    this.game = game;
    this.ls = store();
    this.autoT = 300;
  }

  snapshot() {
    const g = this.game, s = g.state;
    const p = g.player, v = p.vehicle;
    g.progress.syncCar(v);
    s.pos = { x: v ? v.x : p.x, z: v ? v.z : p.z, yaw: v ? v.yaw : p.yaw, inCar: v && v.ownedUid ? v.ownedUid : null };
    // saved mid-flight: come back beside the helipad, not under the helicopter (could be inside a building)
    if ((p.aircraft || p.chute) && g.aircraft) { const pad = g.aircraft.pad; s.pos = { x: pad.x, z: pad.z + 12, yaw: Math.PI, inCar: null }; }
    return { v: VERSION, t: Date.now(), state: s, env: { hour: g.env.hour, weather: g.env.weather }, missions: g.missions?.saveData() || null };
  }

  save(slot) {
    try {
      const data = JSON.stringify(this.snapshot());
      const wrapped = JSON.stringify({ sum: checksum(data), data });
      const key = PREFIX + slot;
      const prev = this.ls.getItem(key);
      if (prev) this.ls.setItem(key + '.bak', prev);
      this.ls.setItem(key, wrapped);
      return true;
    } catch (e) { log.warn('save failed', e); return false; }
  }

  read(slot) {
    const tryKey = (key) => {
      const raw = this.ls.getItem(key);
      if (!raw) return null;
      try {
        const w = JSON.parse(raw);
        if (checksum(w.data) !== w.sum) throw new Error('checksum mismatch');
        const d = JSON.parse(w.data);
        if (!d || typeof d !== 'object' || !d.state) throw new Error('bad shape');
        return d;
      } catch (e) { log.warn('corrupt save', key, e.message); return 'corrupt'; }
    };
    const a = tryKey(PREFIX + slot);
    if (a && a !== 'corrupt') return a;
    const b = tryKey(PREFIX + slot + '.bak');
    if (b && b !== 'corrupt') { if (a === 'corrupt') this.game.ui?.toast('저장 파일이 손상되어 백업에서 복구했어요', 'warn'); return b; }
    if (a === 'corrupt') this.game.ui?.toast('저장 파일이 손상되어 불러올 수 없어요', 'warn');
    return null;
  }

  hasSave() { return SLOTS.some(([id]) => { try { return !!this.ls.getItem(PREFIX + id); } catch { return false; } }); }

  listSlots() {
    return SLOTS.map(([id, label]) => {
      const d = this.read(id);
      let info = null;
      if (d) {
        const dt = new Date(d.t);
        info = `Lv ${d.state.level} · $${Math.round(d.state.money).toLocaleString()} · 차량 ${d.state.cars?.length || 1}대 · ${dt.toLocaleDateString('ko-KR')} ${dt.toLocaleTimeString('ko-KR', { hour: '2-digit', minute: '2-digit' })}`;
      }
      return { id, label, info };
    });
  }

  loadLatest() {
    let best = null, bt = -1;
    for (const [id] of SLOTS) { const d = this.read(id); if (d && d.t > bt) { bt = d.t; best = id; } }
    return best ? this.load(best) : false;
  }

  load(slot) {
    const d = this.read(slot);
    if (!d) { this.game.ui?.toast('불러올 저장이 없어요', 'warn'); return false; }
    try { this.apply(d); return true; } catch (e) { log.error('apply save failed', e); this.game.ui?.toast('저장을 적용하지 못했어요: ' + e.message, 'warn'); return false; }
  }

  newGame() {
    this.apply({ state: freshState(), env: { hour: 9.5, weather: 'clear' } }, true);
  }

  apply(d, fresh = false) {
    const g = this.game;
    const s = migrate(d.state);
    g.state = s;
    if (d.env && !g.mp?.isGuest) { g.env.setHour(d.env.hour ?? 9.5); g.env.setWeather(d.env.weather || 'clear', true); }
    g.missions?.abort(true);
    g.missions?.loadData(d.missions);
    // remove previously spawned owned cars
    for (const v of g.vehicles.list.slice()) if (v.ownedUid) g.vehicles.remove(v);
    if (g.player.vehicle) { g.player.vehicle = null; g.camRig.setMode('foot'); }
    if (g.player.aircraft) { g.player.aircraft = null; g.camRig.setMode('foot'); }
    if (g.player.chute) endChute(g.player);
    if (g.aircraft && !g.aircraft.h.wreck) g.aircraft.reset();
    g.heists?.reset();
    g.explosives?.clear();
    if (g.underworld) { for (const f of g.underworld.fighters.slice()) if (f.tag !== 'crew') g.underworld.remove(f); g.underworld.onRespawn(); g.underworld.war = null; }
    g.places?.applyOutfit();
    const pos = s.pos;
    const garage = g.city.pois.garage;
    // spawn the active car at the garage (or where the player left it)
    const car = s.cars.find((c) => c.uid === s.activeCar) || s.cars[0];
    let v = null;
    if (car) {
      if (pos && pos.inCar === car.uid) v = g.places.spawnOwned(car, pos.x, pos.z, pos.yaw);
      else if (garage) v = g.places.spawnOwned(car, garage.x, garage.z, Math.PI);
    }
    if (pos && !fresh) {
      if (v && pos.inCar === car.uid) { g.player.place(pos.x + 3, pos.z, pos.yaw); g.vehicles.enter(v); }
      else g.player.place(pos.x, pos.z, pos.yaw);
    } else g.player.place(SPAWN.x, SPAWN.z, SPAWN.yaw);
    g.camRig.yaw = g.player.yaw;
    bus.emit('loaded', fresh);
  }

  autosave(reason) {
    if (this.game.titleMode) return;
    if (this.save('auto')) log.info('autosaved', reason);
  }

  update(dt) {
    if (this.game.titleMode) return;
    this.autoT -= dt;
    if (this.autoT <= 0) { this.autoT = 300; this.autosave('timer'); this.game.ui?.toast('자동 저장했어요', 'info'); }
  }
}
