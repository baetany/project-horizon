// Citizen AI: people walk around block sidewalks, wait for the walk signal
// at crosswalks, avoid each other, jump out of the way of fast cars, relax at
// the beach, chat on their phones and can be talked to (E).
import { Human, advanceGait } from '../player/human.js';
import { GRID_X, GRID_Z, coastX, districtAt, stuntLaneAt, helipadAt } from '../world/layout.js';
import { clamp, rng, damp, dampAngle } from '../utils/math.js';
import { bus } from '../core/log.js';

const NBX = GRID_X.length - 1, NBZ = GRID_Z.length - 1;
const CELL = 8;

const LINES = [
  '오늘 날씨 정말 좋네요!', '해변 쪽 선라이즈 커피 라떼가 맛있어요.', '노바 타워 꼭대기 전망이 끝내준대요.',
  '밤에 오션 드라이브 네온사인 보셨어요?', '북쪽 산길 드라이브 코스 추천해요.', '관람차는 밤에 타야 예뻐요.',
  '요즘 스트리트 밋에서 레이스가 열린대요.', '등대 근처 일몰이 최고예요.', '천천히 다니세요, 여기 학교 앞이에요.',
  '호라이즌 모터스에 신차가 들어왔대요.', '천문대에서 별이 정말 잘 보여요.', '항구에 큰 화물선이 들어왔어요.',
  '메이플 공원 호수 산책 좋아해요.', '택시 일 해보면 도시 길을 금방 외워요.', '안녕하세요! 좋은 하루 보내세요.',
  '숨겨진 노바 스타를 찾아본 적 있어요?', '비 오는 날엔 도로가 미끄러우니 조심해요.', '전망대에서 사진 찍으면 잘 나와요.',
];
const HIT_LINES = ['으악! 조심하세요!', '운전 똑바로 해요!', '깜짝이야!', '여기 인도예요!'];
const DODGE_LINES = ['위험해요!', '어어!', '천천히요!'];
// people who stop to watch a fist fight
const FILM_LINES = ['와 싸움 났다!', '이거 찍어야 돼', '대박, 진짜 싸운다', '누가 좀 말려요!'];
const CALL_LINES = ['여보세요, 경찰이죠? 여기 싸움 났어요!', '경찰 부를 거예요!', '112죠? 사람이 맞고 있어요!'];

class Ped {
  constructor(seed, R) {
    this.h = new Human(seed);
    this.R = R;
    this.mode = 'ring';
    this.speed = R.range(1.15, 1.55);
    this.offset = R.range(-0.8, 0.8);
    this.dir = R.chance(0.5) ? 1 : -1;
    this.b = null; this.corner = 0;
    this.tx = 0; this.tz = 0;
    this.t = 0; this.idleT = R.range(8, 40);
    this.vx = 0; this.vz = 0;
    this.lineT = 0;
  }
  get x() { return this.h.x; } get z() { return this.h.z; }
}

export class PedestrianSystem {
  constructor(game) {
    this.game = game;
    this.peds = [];
    this.R = rng(777);
    this.seed = 1000;
    this.grid = new Map();
    this.spawnT = 0;
    this.nodes = new Map();
    for (const n of game.net.nodes) if (n.grid) this.nodes.set(n.grid.i + ',' + n.grid.j, n);
    this.statics = [];
    this.density = 1;
    this.buildStatics();
  }

  ring(b) {
    if (!b._ring) {
      const x0 = b.ox0 + b.sw.W * 0.55, x1 = b.ox1 - b.sw.E * 0.55;
      const z0 = b.oz0 + b.sw.N * 0.55, z1 = b.oz1 - b.sw.S * 0.55;
      b._ring = [[x0, z0], [x1, z0], [x1, z1], [x0, z1]]; // NW, NE, SE, SW
    }
    return b._ring;
  }

  get target() {
    const g = this.game, h = g.env.hour;
    const tod = h < 5 ? 0.15 : h < 7 ? 0.45 : h < 20 ? 1 : h < 23 ? 0.6 : 0.3;
    const rain = 1 - g.env.cur.rain * 0.55;
    return Math.round(g.q.npc * tod * rain * this.density);
  }

  // People who stay in one place: beach-goers, café guests, groups at landmarks.
  buildStatics() {
    const R = rng(31337), city = this.game.city;
    const add = (x, z, state, yaw, extra = {}, role = 'casual') => {
      if (stuntLaneAt(x, z, 3) || helipadAt(x, z, 4)) return;
      const p = new Ped(this.seed++, R);
      p.h.role = role;
      p.mode = 'static'; p.state = state;
      p.h.x = x; p.h.z = z; p.h.y = this.game.ground.at(x, z, 999); p.h.yaw = yaw; p.h.state = state;
      Object.assign(p, extra);
      this.statics.push(p);
    };
    // beach: people sitting near the waterline in the swimming area
    for (let z = -620; z < 560; z += R.range(9, 22)) {
      const cx = coastX(z);
      // sunbathers lie on towels, others stand around, chat or take photos of the sea
      if (R.chance(0.6)) add(cx - R.range(8, 30), z + R.range(-3, 3), 'lie', Math.PI / 2 + R.range(-0.4, 0.4), {}, 'beach');
      if (R.chance(0.25)) add(cx - R.range(2, 6), z, R.pick(['idle', 'idle', 'photo', 'talk']), Math.PI / 2 + R.range(-0.6, 0.6), {}, 'beach');
    }
    const pois = city.pois;
    for (const k of ['cafe', 'tour', 'race', 'clothes', 'dealership', 'cityHall', 'novaTower']) {
      const p = pois[k]; if (!p) continue;
      const n = k === 'race' ? 6 : 3;
      for (let i = 0; i < n; i++) {
        const a = R.range(0, Math.PI * 2), r = R.range(3, 6);
        const st = k === 'cafe' ? R.pick(['drink', 'talk', 'listen', 'phone']) : k === 'race' ? R.pick(['idle', 'talk', 'cheer', 'phone', 'photo']) : R.pick(['idle', 'phone', 'talk', 'wave', 'listen']);
        add(p.x + Math.cos(a) * r, p.z + Math.sin(a) * r, st, Math.atan2(-Math.cos(a), -Math.sin(a)), {}, k === 'cityHall' || k === 'novaTower' ? 'business' : 'casual');
      }
    }
  }

  // ---------------------------------------------------------------- spawn
  spawnOne(px, pz, minD) {
    const R = this.R, city = this.game.city;
    for (let tries = 0; tries < 10; tries++) {
      const bx = px + R.range(-170, 170), bz = pz + R.range(-170, 170);
      const b = city.blockAt(bx, bz);
      if (!b) continue;
      const dist = districtAt(b.cx, b.cz);
      const busy = { cbd: 1, midtown: 1, coastal: 1, luxury: 0.4, residential: 0.65, industrial: 0.3, port: 0.15, outskirts: 0.2 }[dist] ?? 0.5;
      if (!R.chance(busy)) continue;
      const ring = this.ring(b);
      const c = R.int(0, 3), t = R();
      const a = ring[c], bb = ring[(c + 1) % 4];
      const x = a[0] + (bb[0] - a[0]) * t, z = a[1] + (bb[1] - a[1]) * t;
      const d = Math.hypot(x - px, z - pz);
      if (d < minD || d > 175) continue;
      const p = new Ped(this.seed++, R);
      p.b = b; p.dir = 1; p.corner = (c + 1) % 4;
      if (R.chance(0.5)) { p.dir = -1; p.corner = c; }
      p.h.x = x; p.h.z = z; p.h.y = this.game.ground.at(x, z, 999);
      if (R.chance(0.06)) { p.speed = R.range(2.6, 3.2); p.jogger = true; }
      p.h.role = p.jogger ? 'sport'
        : dist === 'cbd' || dist === 'midtown' ? (R.chance(0.45) ? 'business' : 'casual')
          : dist === 'industrial' || dist === 'port' ? (R.chance(0.5) ? 'work' : 'casual')
            : dist === 'residential' || dist === 'outskirts' ? (R.chance(0.35) ? 'family' : 'casual')
              : dist === 'coastal' ? (R.chance(0.3) ? 'beach' : 'casual') : 'casual';
      this.setRingTarget(p);
      this.peds.push(p);
      return p;
    }
    return null;
  }

  // A citizen placed at a given spot (e.g. a driver pulled out of a car).
  spawnAt(x, z, role = 'casual') {
    const city = this.game.city;
    let b = city.blockAt(x, z);
    if (!b) {
      let bd = Infinity;
      for (const c of city.blocks) { const d = Math.hypot(c.cx - x, c.cz - z); if (d < bd) { bd = d; b = c; } }
    }
    const p = new Ped(this.seed++, this.R);
    p.b = b; p.dir = 1; p.corner = 0;
    p.h.x = x; p.h.z = z; p.h.y = this.game.ground.at(x, z, 999);
    p.h.role = role;
    this.setRingTarget(p);
    this.peds.push(p);
    return p;
  }

  setRingTarget(p) {
    const ring = this.ring(p.b);
    const c = ring[p.corner];
    // lateral offset toward the inside/outside of the ring
    const cx = p.b.cx, cz = p.b.cz;
    const dx = cx - c[0], dz = cz - c[1], l = Math.hypot(dx, dz) || 1;
    p.tx = c[0] + dx / l * p.offset * 0.7; p.tz = c[1] + dz / l * p.offset * 0.7;
    p.mode = 'ring';
  }

  // At a corner: keep walking around the block or cross the street.
  atCorner(p) {
    const R = this.R;
    const { i, j } = p.b;
    const c = p.corner; // 0 NW,1 NE,2 SE,3 SW
    const opts = [];
    // horizontal crossing (walk along X)
    const hx = c === 1 || c === 2 ? 1 : -1;
    const hz = c === 2 || c === 3 ? 1 : -1;
    const nb1 = this.game.city.blockIndex(i + hx, j);
    if (i + hx >= 0 && i + hx < NBX && nb1) opts.push({ b: nb1, corner: hx > 0 ? (c === 1 ? 0 : 3) : (c === 0 ? 1 : 2), node: this.nodes.get((i + (hx > 0 ? 1 : 0)) + ',' + (j + (hz > 0 ? 1 : 0))), walkAxis: 'B' });
    const nb2 = this.game.city.blockIndex(i, j + hz);
    if (j + hz >= 0 && j + hz < NBZ && nb2) opts.push({ b: nb2, corner: hz > 0 ? (c === 3 ? 0 : 1) : (c === 0 ? 3 : 2), node: this.nodes.get((i + (hx > 0 ? 1 : 0)) + ',' + (j + (hz > 0 ? 1 : 0))), walkAxis: 'A' });
    if (opts.length && R.chance(0.4)) {
      const o = R.pick(opts);
      const ring = this.ring(o.b);
      const dest = ring[o.corner];
      p.mode = 'wait';
      p.cross = { b: o.b, corner: o.corner, node: o.node, axis: o.walkAxis, x: dest[0], z: dest[1] };
      p.t = 0;
      return;
    }
    p.corner = (p.corner + (p.dir > 0 ? 1 : 3)) % 4;
    this.setRingTarget(p);
  }

  canCross(p, t) {
    const cr = p.cross, node = cr.node;
    if (node && node.control === 'signal') {
      const sig = this.game.net.signal(node, cr.axis, t);
      return sig.s === 0 && sig.left > 6;
    }
    // unsignalled: look for approaching cars
    let ok = true;
    const mx = (p.x + cr.x) / 2, mz = (p.z + cr.z) / 2;
    this.game.vehicles.near(mx, mz, 22, (v) => { if (ok && v.speed > 1.5 && Math.hypot(v.x - mx, v.z - mz) < 22) ok = false; });
    return ok;
  }

  // ---------------------------------------------------------------- grid
  rebuildGrid() {
    this.grid.clear();
    for (const p of this.peds) {
      const k = Math.floor(p.x / CELL) * 7919 + Math.floor(p.z / CELL);
      let a = this.grid.get(k); if (!a) this.grid.set(k, (a = [])); a.push(p);
    }
  }
  near(x, z, r, fn) {
    const i0 = Math.floor((x - r) / CELL), i1 = Math.floor((x + r) / CELL), j0 = Math.floor((z - r) / CELL), j1 = Math.floor((z + r) / CELL);
    for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) { const a = this.grid.get(i * 7919 + j); if (a) for (const p of a) fn(p); }
  }
  // Used by traffic: is someone standing at (x,z)?
  blocked(x, z, r) {
    let b = false;
    this.near(x, z, r, (p) => { if (!b && p.mode !== 'gone' && Math.abs(p.x - x) < r && Math.abs(p.z - z) < r) b = true; });
    return b;
  }
  nearestTalkable(x, z, r = 2.4) {
    let best = null, bd = r;
    const test = (p) => { const d = Math.hypot(p.x - x, p.z - z); if (d < bd && p.h.state !== 'down') { bd = d; best = p; } };
    this.near(x, z, r, test);
    for (const p of this.statics) if (Math.abs(p.x - x) < r && Math.abs(p.z - z) < r) test(p);
    return best;
  }
  talk(p) {
    const g = this.game;
    p.mode === 'static' ? null : (p.mode = 'talk');
    p.t = 0;
    p.h.yaw = Math.atan2(g.player.x - p.x, g.player.z - p.z);
    p.h.state = 'wave'; p.h.stateT = 0;
    const line = p.line || (p.line = LINES[(this.R() * LINES.length) | 0]);
    g.ui?.subtitle(line, 3.5);
    bus.emit('talked', p);
  }

  // ---------------------------------------------------------------- update
  update(dt) {
    const g = this.game, t = g.time;
    const pl = g.player;
    const px = pl.vehicle ? pl.vehicle.x : pl.x, pz = pl.vehicle ? pl.vehicle.z : pl.z;
    this.spawnT -= dt;
    if (this.spawnT <= 0) {
      this.spawnT = 0.2;
      const target = this.target;
      if (this.peds.length < target) this.spawnOne(px, pz, this.peds.length < target * 0.5 && t < 3 ? 12 : 55);
      for (let k = this.peds.length - 1; k >= 0; k--) {
        const p = this.peds[k];
        if (Math.hypot(p.x - px, p.z - pz) > 200 || p.mode === 'gone') this.peds.splice(k, 1);
      }
      while (this.peds.length > target + 6) {
        let far = -1, fd = 90;
        this.peds.forEach((p, k) => { const d = Math.hypot(p.x - px, p.z - pz); if (d > fd) { fd = d; far = k; } });
        if (far < 0) break;
        this.peds.splice(far, 1);
      }
    }
    this.rebuildGrid();
    for (const p of this.peds) this.step(p, dt, t, px, pz);
    for (const p of this.statics) {
      if (Math.abs(p.x - px) > 160 || Math.abs(p.z - pz) > 160) continue;
      this.reactStatic(p, dt);
      advanceGait(p.h, dt);
    }
  }

  reactStatic(p, dt) {
    const h = p.h;
    if (h.state === 'down') {
      h.stateT += dt;
      if (h.stateT > 4) { h.state = 'getup'; h.stateT = 0; }
      return;
    }
    if (h.state === 'getup') { h.stateT += dt; if (h.stateT > 1.2) { h.state = p.state; h.stateT = 0; } return; }
    this.carHit(p);
    if (h.state === 'wave' && p.state !== 'wave') { h.stateT += dt; if (h.stateT > 2.5) h.state = p.state; }
    h.speed = 0;
  }

  carHit(p) {
    const g = this.game, h = p.h;
    const pushed = g.vehicles.pushCircleOut(h.x, h.z, 0.32, h.y);
    if (pushed.hit) {
      const v = pushed.hit;
      if (v.speed > 4 && h.state !== 'down' && /child/.test(h.avatar || h._av || '')) {
        // children jump clear instead of being knocked down, then run off
        if (p.mode !== 'flee' && p.mode !== 'static') { p.prevMode = 'ring'; p.mode = 'flee'; p.t = -3; const ax = h.x - v.x, az = h.z - v.z, ad = Math.hypot(ax, az) || 1; p.tx = h.x + ax / ad * 8; p.tz = h.z + az / ad * 8; }
      } else if (v.speed > 4 && h.state !== 'down') {
        h.state = 'down'; h.stateT = 0; h.fallDir = Math.atan2(v.vx, v.vz);
        if (v.kind === 'player' && v.driver === g.player) {
          g.ui?.subtitle(HIT_LINES[(this.R() * HIT_LINES.length) | 0], 2.5);
          bus.emit('pedHit', { p, v });
        }
        g.audio?.sfx('bump', { x: h.x, z: h.z });
      }
      h.x = pushed.x; h.z = pushed.z;
      return true;
    }
    return false;
  }

  // A fist fight draws a crowd: people close by back off, some stop to film it
  // on their phones, a few call the police. Gunfire still sends everyone running.
  watchFight(x, z) {
    const R = this.R, g = this.game;
    let film = 0, call = 0;
    this.near(x, z, 40, (q) => {
      if (q.mode === 'static' || q.mode === 'fight' || q.mode === 'watch' || q.mode === 'held' || q.injured) return;
      if (q.h.state === 'down' || q.h.state === 'getup' || q.h.state === 'stagger') return;
      const dx = q.x - x, dz = q.z - z, d = Math.hypot(dx, dz) || 1;
      // children never stand around filming; they just run off
      if (d < 4.5 || (q.mode === 'flee' && q.t < 0) || /child/.test(q.h.avatar || q.h._av || '')) {
        if (q.mode !== 'flee' && d < 25) { q.prevMode = 'ring'; q.mode = 'flee'; q.t = -2 - R() * 2; q.tx = q.x + dx / d * 10; q.tz = q.z + dz / d * 10; }
        return;
      }
      const roll = R();
      if (roll < 0.5 && film < 5) {
        // stop and hold the phone up; from further off, walk over to about 8 m first
        q.mode = 'watch'; q.t = 0; q.watchDur = 8 + R() * 7; q.wx = x; q.wz = z; q.calling = false; film++;
        const rr = 7 + R() * 2.5;
        q.approach = d > rr + 1; q.ax = x + dx / d * rr; q.az = z + dz / d * rr;
        if (film === 1 && R() < 0.6) g.ui?.subtitle(FILM_LINES[(R() * FILM_LINES.length) | 0], 1.8);
      } else if (roll < 0.68 && call < 2) {
        q.mode = 'watch'; q.t = 0; q.watchDur = 7 + R() * 4; q.wx = x; q.wz = z; q.calling = true; q.called = false; q.approach = false; call++;
        if (call === 1 && R() < 0.7) g.ui?.subtitle(CALL_LINES[(R() * CALL_LINES.length) | 0], 2.2);
      } else if (d < 12) {
        q.prevMode = 'ring'; q.mode = 'flee'; q.t = -3 - R() * 3; q.tx = q.x + dx / d * 20; q.tz = q.z + dz / d * 20;
      }
    });
    return { film, call };
  }

  step(p, dt, t, px, pz) {
    const g = this.game, h = p.h, R = this.R;
    const far = Math.hypot(p.x - px, p.z - pz) > 90;
    // states that override walking
    if (h.state === 'down') {
      h.stateT += dt; h.speed = 0;
      if (h.stateT > 4) { h.state = 'getup'; h.stateT = 0; }
      advanceGait(h, dt); return;
    }
    if (h.state === 'getup') { h.stateT += dt; if (h.stateT > 1.2) { h.state = 'walk'; h.stateT = 0; } advanceGait(h, dt); return; }
    if (h.state === 'stagger') {
      h.stateT += dt; h.speed = 0;
      const k = Math.max(0, 1 - h.stateT / 0.3);
      if (k > 0 && p.kb) {
        const r = g.col.resolveCircle(p.x + p.kb.x * k * dt, p.z + p.kb.z * k * dt, 0.3, h.y + 0.3, 1.4, true);
        h.x = r.x; h.z = r.z;
      }
      if (h.stateT > 0.42) { h.state = 'idle'; h.stateT = 0; p.kb = null; }
      advanceGait(h, dt); return;
    }
    let tx = p.tx, tz = p.tz, speed = p.speed;
    if (p.mode === 'wait') {
      // move to the curb and wait for the signal
      p.t += dt;
      if (this.canCross(p, t) || p.t > 45) {
        p.mode = 'cross';
        p.tx = p.cross.x; p.tz = p.cross.z;
      } else { tx = p.x; tz = p.z; speed = 0; }
    }
    if (p.mode === 'idle' || p.mode === 'talk') {
      p.t += dt; speed = 0; tx = p.x; tz = p.z;
      if (p.t > (p.mode === 'talk' ? 4 : p.idleDur)) { p.mode = 'ring'; p.t = 0; h.state = 'walk'; }
    }
    if (p.mode === 'fight') {
      // fist fight with the player; gives up when a gun comes out or it drags on
      const pl = g.player, cr = g.crime;
      p.t += dt;
      if (h.punchT > 0) h.punchT = Math.max(0, h.punchT - dt);
      const fx = pl.x - p.x, fz = pl.z - p.z, fd = Math.hypot(fx, fz);
      if (pl.vehicle || p.t > 25 || fd > 30 || cr?.endKind || (cr?.aiming && cr.weapon !== 'fist' && cr.weapon !== 'bat')) {
        p.mode = 'flee'; p.prevMode = 'ring'; p.t = -5; h.guard = false;
        p.tx = p.x - fx / (fd || 1) * 25; p.tz = p.z - fz / (fd || 1) * 25;
      } else {
        tx = pl.x; tz = pl.z; speed = fd > 1.25 ? 3.4 : 0;
        h.guard = fd < 4;
        p.fightCd = (p.fightCd || 0) - dt;
        if (fd < 1.45) {
          h.yaw = dampAngle(h.yaw, Math.atan2(fx, fz), 10, dt);
          if (p.fightCd <= 0) {
            // a jab or two, now and then a wild hook
            const kind = R() < 0.2 ? 'hook' : R() < 0.5 ? 'jab' : 'cross';
            p.fightCd = 1.0 + R() * 0.7; h.punchKind = kind; h.punchT = h.punchDur = kind === 'hook' ? 0.5 : 0.36;
            setTimeout(() => cr?.npcPunch(p, kind), kind === 'hook' ? 230 : 150);
          }
        }
      }
    }
    if (p.mode === 'watch') {
      p.t += dt;
      if (p.approach && Math.hypot(p.ax - p.x, p.az - p.z) > 0.6 && p.t < 15) {
        // walking over for a better look
        tx = p.ax; tz = p.az; speed = 1.7;
      } else {
        if (p.approach) { p.approach = false; p.t = 0; }
        speed = 0; tx = p.x; tz = p.z;
        h.yaw = dampAngle(h.yaw, Math.atan2(p.wx - p.x, p.wz - p.z), 6, dt);
        h.state = p.calling ? 'call' : 'photo';
        if (p.calling && !p.called && p.t > 3.5) { p.called = true; g.crime?.report('assault', p.wx, p.wz, 0.5); }
        if (p.t > p.watchDur) { p.mode = 'ring'; p.calling = false; h.state = 'walk'; this.setRingTarget(p); }
      }
    }
    if (p.mode === 'held') {
      // held up at gunpoint: hands up, frozen, then runs once the gun is lowered
      p.t += dt; speed = 0; tx = p.x; tz = p.z;
      h.state = 'surrender';
      if (p.t > 0) {
        p.mode = 'flee'; p.prevMode = 'ring'; p.t = -6; h.state = 'run';
        const a = p.fleeFrom ? Math.atan2(p.x - p.fleeFrom.x, p.z - p.fleeFrom.z) : Math.random() * Math.PI * 2;
        p.tx = p.x + Math.sin(a) * 30; p.tz = p.z + Math.cos(a) * 30; p.fleeFrom = null;
      }
    }
    if (p.mode !== 'fight' && h.guard) h.guard = false;
    if (p.mode === 'flee') {
      p.t += dt; speed = 4.2;
      if (p.t > 1.4) { p.mode = p.prevMode || 'ring'; if (p.mode === 'ring') this.setRingTarget(p); }
    }
    // random idle stops
    if (p.mode === 'ring') {
      p.idleT -= dt;
      if (p.idleT <= 0 && !p.jogger) {
        p.idleT = R.range(15, 50);
        p.mode = 'idle'; p.t = 0; p.idleDur = R.range(2, 7);
        h.state = R.chance(0.5) ? 'phone' : 'idle'; h.stateT = 0;
      }
    }
    // react to fast cars nearby
    if (!far && p.mode !== 'flee') {
      const pv = g.player.vehicle;
      if (pv && pv.speed > 9) {
        const dx = p.x - pv.x, dz = p.z - pv.z, d = Math.hypot(dx, dz);
        const fx = pv.vx / pv.speed, fz = pv.vz / pv.speed;
        const ahead = dx * fx + dz * fz, lat = Math.abs(dx * -fz + dz * fx);
        if (d < 14 && ahead > 0 && lat < 3.2) {
          p.prevMode = p.mode === 'wait' ? 'wait' : p.mode === 'cross' ? 'cross' : 'ring';
          p.mode = 'flee'; p.t = 0;
          const side = (dx * -fz + dz * fx) >= 0 ? 1 : -1;
          p.tx = p.x + -fz * side * 6; p.tz = p.z + fx * side * 6;
          if (R.chance(0.3)) g.ui?.subtitle(DODGE_LINES[(R() * DODGE_LINES.length) | 0], 1.5);
          tx = p.tx; tz = p.tz; speed = 4.2;
        }
      }
    }
    // steering toward target
    let dx = tx - p.x, dz = tz - p.z;
    const d = Math.hypot(dx, dz);
    let vx = 0, vz = 0;
    if (d > 0.05 && speed > 0) { vx = dx / d * speed; vz = dz / d * speed; }
    // separation from other people and the player
    if (!far) {
      let sx = 0, sz = 0;
      this.near(p.x, p.z, 1.2, (o) => {
        if (o === p) return;
        const ox = p.x - o.x, oz = p.z - o.z, od = Math.hypot(ox, oz);
        if (od < 0.9 && od > 1e-3) { sx += ox / od * (0.9 - od) * 3; sz += oz / od * (0.9 - od) * 3; }
      });
      if (!g.player.vehicle && !g.player.aircraft) {
        const ox = p.x - g.player.x, oz = p.z - g.player.z, od = Math.hypot(ox, oz);
        if (od < 1.0 && od > 1e-3) { sx += ox / od * (1.0 - od) * 4; sz += oz / od * (1.0 - od) * 4; }
      }
      vx += sx; vz += sz;
    }
    p.vx = damp(p.vx, vx, 6, dt); p.vz = damp(p.vz, vz, 6, dt);
    let nx = p.x + p.vx * dt, nz = p.z + p.vz * dt;
    if (!far) {
      const r = g.col.resolveCircle(nx, nz, 0.3, h.y + 0.3, 1.4, true);
      nx = r.x; nz = r.z;
    }
    h.x = nx; h.z = nz;
    if (!far) this.carHit(p);
    h.y = far ? h.y : damp(h.y, g.ground.at(h.x, h.z, h.y + 0.6, 0.6), 18, dt);
    const sp = Math.hypot(p.vx, p.vz);
    h.speed = sp;
    if (sp > 0.25) h.yaw = dampAngle(h.yaw, Math.atan2(p.vx, p.vz), 8, dt);
    else if (p.mode === 'wait' && p.cross) h.yaw = dampAngle(h.yaw, Math.atan2(p.cross.x - p.x, p.cross.z - p.z), 4, dt);
    if (p.mode !== 'idle' && p.mode !== 'talk' && p.mode !== 'held' && !(p.mode === 'watch' && !p.approach)) h.state = sp > 3.2 ? 'run' : sp > 0.2 ? 'walk' : (p.mode === 'wait' ? (h.state === 'phone' ? 'phone' : 'idle') : h.state);
    advanceGait(h, dt);
    // arrival
    if (d < 0.6) {
      if (p.mode === 'ring') this.atCorner(p);
      else if (p.mode === 'cross') { p.b = p.cross.b; p.corner = p.cross.corner; p.cross = null; p.corner = (p.corner + (p.dir > 0 ? 1 : 3)) % 4; this.setRingTarget(p); }
    }
  }

  drawPeople(crowd, t) {
    const g = this.game, cam = g.camera.position;
    const maxD = 140;
    for (const p of this.peds) {
      const dx = p.x - cam.x, dz = p.z - cam.z;
      if (dx * dx + dz * dz > maxD * maxD) continue;
      crowd.draw(p.h, t, dx * dx + dz * dz < 40 * 40 ? 1 : 0);
    }
    for (const p of this.statics) {
      const dx = p.x - cam.x, dz = p.z - cam.z;
      if (dx * dx + dz * dz > maxD * maxD) continue;
      crowd.draw(p.h, t, 1);
    }
  }

  stats() { return { peds: this.peds.length, statics: this.statics.length, target: this.target }; }
}
void clamp;
