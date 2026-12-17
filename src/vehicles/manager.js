// Owns every vehicle in the world: player driving, entering/exiting,
// car-to-car collisions, parked cars around the player and rendering.
import * as THREE from 'three';
import { Vehicle } from './vehicle.js';
import { CarRenderer, setCarEnvMap } from './renderer.js';
import { MODEL_BY_ID, MODELS } from './models.js';
import { clamp, damp, rng, wrapAngle } from '../utils/math.js';
import { U } from '../core/materials.js';
import { bus, log } from '../core/log.js';

const CELL = 24;

export class VehicleManager {
  constructor(game) {
    this.game = game;
    this.list = [];
    this.renderer = new CarRenderer(game.scene, { orion: 64, pico: 64, atlas: 48, taxi: 40, volt: 40, van: 32, truck: 24, police: 24 }, (game.settings?.quality ?? 1) > 0);
    bus.on('envMap', (t) => setCarEnvMap(t, 0.55));
    this.grid = new Map();
    this.parkedSpots = [];
    this.parkedTimer = 0;
    this.R = rng(9917);
    // Player headlights (single spot light, intensity 0 when off: no shader recompiles)
    this.spot = new THREE.SpotLight(0xfff1d6, 0, 70, 0.55, 0.45, 1.2);
    this.spot.castShadow = false;
    game.scene.add(this.spot); game.scene.add(this.spot.target);
    this.buildParkingSpots();
  }

  spawn(modelId, opts = {}) {
    const m = MODEL_BY_ID[modelId] || MODELS[0];
    const v = new Vehicle(m, opts);
    if (opts.y === undefined) v.y = this.game.ground.at(v.x, v.z, 999);
    if (m.bike && v.kind === 'parked') v.roll = -0.16; // resting on the side stand
    this.list.push(v);
    return v;
  }

  remove(v) {
    const i = this.list.indexOf(v);
    if (i >= 0) this.list.splice(i, 1);
    v.removed = true;
  }

  // ---------------------------------------------------------------- parking
  buildParkingSpots() {
    const city = this.game.city, col = this.game.col;
    const spots = [];
    const FRONT = { N: Math.PI, S: 0, E: Math.PI / 2, W: -Math.PI / 2 };
    for (const h of city.houseSpots || []) {
      const yaw = (FRONT[h.front] ?? 0) + Math.PI / 2;
      spots.push({ x: h.x, z: h.z, yaw, luxury: !!h.luxury });
    }
    for (const p of city.parkingSpots || []) {
      for (let k = -2; k <= 2; k++) spots.push({ x: p.x + k * 3.2, z: p.z + 6, yaw: Math.PI, lot: true });
    }
    // validate against colliders
    for (const s of spots) {
      const r = col.resolveCircle(s.x, s.z, 1.3, this.game.ground.at(s.x, s.z) + 0.3, 1.2, false);
      if (!r.hit) this.parkedSpots.push(s);
    }
    log.info('parking spots', this.parkedSpots.length);
  }

  updateParked(dt) {
    this.parkedTimer -= dt;
    if (this.parkedTimer > 0) return;
    this.parkedTimer = 1.5;
    const p = this.game.player, px = p.x, pz = p.z;
    // despawn far parked cars
    for (const v of this.list.slice()) {
      if (v.kind !== 'parked' || v.owned || v.contract) continue;
      if (Math.hypot(v.x - px, v.z - pz) > 260) { if (v.spot) v.spot.used = null; this.remove(v); }
    }
    let count = this.list.filter((v) => v.kind === 'parked').length;
    const cap = this.game.q.parked ?? 36;
    for (const s of this.parkedSpots) {
      if (count >= cap) break;
      if (s.used) continue;
      const d = Math.hypot(s.x - px, s.z - pz);
      if (d > 230 || d < 60) continue;
      if (((s.x * 7 + s.z * 13) | 0) % 3 === 0) continue; // leave some spots empty
      const R = this.R;
      const pool = s.luxury ? ['regent', 'vanta', 'kestrel', 'atlas', 'volt', 'falcon'] : ['orion', 'pico', 'atlas', 'volt', 'marlin', 'rhino', 'van', 'pico', 'orion', 'falcon'];
      const id = R.pick(pool);
      const m = MODEL_BY_ID[id];
      const v = this.spawn(id, { x: s.x, z: s.z, yaw: s.yaw, kind: 'parked', color: R.pick(m.paints) });
      v.spot = s; s.used = v;
      v.share = true; // Nova Share rental car
      count++;
    }
  }

  // ---------------------------------------------------------------- spatial
  rebuildGrid() {
    this.grid.clear();
    for (const v of this.list) {
      const k = Math.floor(v.x / CELL) * 7919 + Math.floor(v.z / CELL);
      let a = this.grid.get(k);
      if (!a) this.grid.set(k, (a = []));
      a.push(v);
    }
  }

  near(x, z, r, fn) {
    const i0 = Math.floor((x - r) / CELL), i1 = Math.floor((x + r) / CELL), j0 = Math.floor((z - r) / CELL), j1 = Math.floor((z + r) / CELL);
    for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) {
      const a = this.grid.get(i * 7919 + j);
      if (a) for (const v of a) fn(v);
    }
  }

  nearest(x, z, maxD, filter) {
    let best = null, bd = maxD;
    this.near(x, z, maxD, (v) => {
      if (filter && !filter(v)) return;
      const d = Math.hypot(v.x - x, v.z - z) - v.model.L * 0.3;
      if (d < bd) { bd = d; best = v; }
    });
    return best;
  }

  // Push a person-sized circle out of every car (oriented boxes).
  pushCircleOut(x, z, r, y) {
    let hit = null;
    this.near(x, z, 8, (v) => {
      if (v.removed) return;
      if (y > v.y + v.model.height || y + 1.7 < v.y) return;
      const m = v.model;
      const fx = Math.sin(v.yaw), fz = Math.cos(v.yaw);
      const dx = x - v.x, dz = z - v.z;
      let lz = dx * fx + dz * fz, lx = dx * -fz + dz * fx; // lx: right
      const hl = m.L / 2 + r, hw = m.W / 2 + r;
      if (Math.abs(lz) >= hl || Math.abs(lx) >= hw) return;
      const pz = hl - Math.abs(lz), px = hw - Math.abs(lx);
      if (px < pz) lx = Math.sign(lx || 1) * hw; else lz = Math.sign(lz || 1) * hl;
      x = v.x + fx * lz + -fz * lx; z = v.z + fz * lz + fx * lx;
      hit = v;
    });
    return { x, z, hit };
  }

  // Is a point inside any car (used for exit placement / pedestrians)
  pointBlocked(x, z, r = 0.4, ignore = null) {
    let b = false;
    this.near(x, z, 8, (v) => {
      if (b || v === ignore) return;
      const fx = Math.sin(v.yaw), fz = Math.cos(v.yaw);
      const dx = x - v.x, dz = z - v.z;
      const lz = dx * fx + dz * fz, lx = dx * -fz + dz * fx;
      if (Math.abs(lz) < v.model.L / 2 + r && Math.abs(lx) < v.model.W / 2 + r) b = true;
    });
    return b;
  }

  // ---------------------------------------------------------------- car vs car
  collideCars(dt) {
    const game = this.game;
    const checked = new Set();
    for (const a of this.list) {
      if (a.kind !== 'player' && a.kind !== 'crashed' && a.kind !== 'remote' && a.kind !== 'ai') continue;
      this.near(a.x, a.z, 12, (b) => {
        if (b === a || b.removed) return;
        const key = a.id < b.id ? a.id + '|' + b.id : b.id + '|' + a.id;
        if (checked.has(key)) return;
        checked.add(key);
        if (Math.abs(a.y - b.y) > 2.5) return;
        const R = (a.model.L + b.model.L) / 2;
        if (Math.hypot(a.x - b.x, a.z - b.z) > R + 0.5) return;
        this.resolvePair(a, b, game);
      });
    }
  }

  resolvePair(a, b, game) {
    const fa = [Math.sin(a.yaw), Math.cos(a.yaw)], fb = [Math.sin(b.yaw), Math.cos(b.yaw)];
    let nx = 0, nz = 0, pen = 0, cnt = 0, hz = 0;
    for (const [za, ra] of a.circles) {
      const ax = a.x + fa[0] * za, az = a.z + fa[1] * za;
      for (const [zb, rb] of b.circles) {
        const bx = b.x + fb[0] * zb, bz = b.z + fb[1] * zb;
        const dx = ax - bx, dz = az - bz, d = Math.hypot(dx, dz), min = ra + rb;
        if (d < min) {
          const p = min - d;
          nx += (d > 1e-4 ? dx / d : 1) * p; nz += (d > 1e-4 ? dz / d : 0) * p; pen = Math.max(pen, p); cnt++; hz = za;
        }
      }
    }
    if (!cnt) return;
    const nl = Math.hypot(nx, nz) || 1; nx /= nl; nz /= nl;
    const kinematicB = b.kind === 'traffic' || b.kind === 'parked';
    const ma = a.stats.mass, mb = b.stats.mass * (kinematicB ? 1.4 : 1);
    const ia = a.kind === 'remote' ? 0 : 1 / ma, ib = (b.kind === 'remote') ? 0 : 1 / mb;
    if (ia === 0 && ib === 0) return;
    const tot = ia + ib || 1;
    a.x += nx * pen * (ia / tot); a.z += nz * pen * (ia / tot);
    b.x -= nx * pen * (ib / tot); b.z -= nz * pen * (ib / tot);
    const rvx = a.vx - b.vx, rvz = a.vz - b.vz;
    const vn = rvx * nx + rvz * nz;
    if (vn >= 0) return;
    const e = 0.3;
    const j = -(1 + e) * vn / tot;
    a.vx += nx * j * ia; a.vz += nz * j * ia;
    a.wR += clamp(-(fa[0] * nz - fa[1] * nx) * -vn * hz * 0.05, -1.5, 1.5);
    const sp = -vn;
    if (ib > 0) {
      if (kinematicB && sp > 2.5) this.knock(b, game);
      b.vx -= nx * j * ib; b.vz -= nz * j * ib;
    }
    if (sp > 2) {
      game.audio?.sfx('crash', { vol: Math.min(1, sp / 18), x: (a.x + b.x) / 2, z: (a.z + b.z) / 2 });
      a.impact = Math.min(1, sp / 25);
      if (sp > 5) { a.applyDamage((sp - 5) * 0.01, game); b.applyDamage((sp - 5) * 0.01, game); }
      bus.emit('carHit', { v: a, other: b, speed: sp, kind: 'car', nx, nz });
    }
  }

  // Turn a kinematic (traffic/parked) car into a sliding physics body.
  knock(v, game) {
    if (v.kind === 'traffic') bus.emit('trafficKnocked', v);
    if (v.spot) { v.spot.used = null; v.spot = null; }
    v.kind = 'crashed';
    v.crashT = 0;
    v.ctrl.throttle = 0; v.ctrl.brake = 0; v.ctrl.steer = 0; v.ctrl.handbrake = 1;
    v.hazard = true;
  }

  // ---------------------------------------------------------------- player
  tryEnterExit() {
    const g = this.game, p = g.player;
    if (p.vehicle) return this.exit();
    const v = this.enterCandidate();
    if (!v) return false;
    return this.enter(v);
  }

  enterCandidate() {
    const p = this.game.player;
    return this.nearest(p.x, p.z, 3.4, (v) => (v.kind === 'parked' || v.kind === 'crashed' || (v.kind === 'player' && !v.driver)
      || (v.kind === 'traffic' && v.speed < 4.5) || (v.kind === 'ai' && v.police && v.speed < 3)) && !v.removed && !v.burning && Math.abs(v.y - p.y) < 2);
  }

  enter(v) {
    const g = this.game, p = g.player;
    if ((v.kind === 'traffic' || (v.kind === 'ai' && v.police)) && g.crime) g.crime.carjack(v);
    if (v.share && !v.owned && !v.shareTaken) {
      if ((g.state.money || 0) < 20) { g.ui?.toast('노바 셰어 이용 요금 $20이 부족해요', 'warn'); return false; }
      g.state.money -= 20; v.shareTaken = true;
      g.ui?.toast('노바 셰어 차량 대여: -$20', 'money');
    }
    if (v.spot) { v.spot.used = null; v.spot = null; }
    v.kind = 'player'; v.driver = p; v.hazard = false; v.dumped = false;
    v.ctrl.handbrake = 0;
    p.vehicle = v;
    v.lights = U.uNight.value > 0.35 || v.lights;
    g.camRig.setMode('car');
    g.camRig.yaw = v.yaw;
    g.audio?.sfx('door');
    bus.emit('enterVehicle', v);
    return true;
  }

  exit() {
    const g = this.game, p = g.player, v = p.vehicle;
    if (!v) return false;
    if (v.speed > 6) { g.ui?.toast('속도를 줄이고 내리세요', 'warn'); return false; }
    const fx = Math.sin(v.yaw), fz = Math.cos(v.yaw);
    const lx = fz, lz = -fx; // left of the car
    const off = v.model.W / 2 + 0.6;
    const tries = [[lx * off, lz * off], [-lx * off, -lz * off], [-fx * (v.model.L / 2 + 0.8), -fz * (v.model.L / 2 + 0.8)], [fx * (v.model.L / 2 + 0.8), fz * (v.model.L / 2 + 0.8)]];
    let pos = null;
    for (const [ox, oz] of tries) {
      const x = v.x + ox, z = v.z + oz;
      const y = g.ground.at(x, z, v.y + 1);
      const r = g.col.resolveCircle(x, z, 0.35, y + 0.35, 1.4);
      if (!r.hit && !this.pointBlocked(x, z, 0.3, v)) { pos = [x, z]; break; }
    }
    if (!pos) pos = [v.x + lx * off, v.z + lz * off];
    v.driver = null;
    v.kind = 'crashed'; // coasts to a stop with the handbrake
    v.ctrl.throttle = 0; v.ctrl.brake = 0; v.ctrl.steer = 0; v.ctrl.handbrake = 1;
    v.brakeLight = false; v.indL = v.indR = false;
    v.parkedByPlayer = true;
    p.vehicle = null;
    p.place(pos[0], pos[1], Math.atan2(pos[0] - v.x, pos[1] - v.z));
    g.camRig.setMode('foot');
    g.audio?.sfx('door');
    bus.emit('exitVehicle', v);
    return true;
  }

  drivePlayer(dt) {
    const g = this.game, input = g.input, v = g.player.vehicle;
    if (!v) return;
    const c = v.ctrl;
    const my = input.moveY, mx = input.moveX;
    c.throttle = Math.max(0, my);
    c.brake = Math.max(0, -my);
    c.steer = clamp(mx, -1, 1);
    c.handbrake = input.isDown('jump') ? 1 : 0;
    if (g.ui?.blockDriving) { c.throttle = 0; c.brake = 0.5; }
    if (input.pressed('lights')) { v.lights = !v.lights; v.lightsManual = true; g.audio?.sfx('click'); }
    // headlights follow dusk and dawn until the driver switches them by hand
    else if (!v.lightsManual) { const n = U.uNight.value; if (n > 0.4) v.lights = true; else if (n < 0.25) v.lights = false; }
    if (input.pressed('indL')) { v.indL = !v.indL; v.indR = false; g.audio?.sfx('tick'); }
    if (input.pressed('indR')) { v.indR = !v.indR; v.indL = false; g.audio?.sfx('tick'); }
    // indicators auto-cancel after a completed turn
    if ((v.indL || v.indR) && Math.abs(v.steer) > 0.25) v._indTurn = true;
    if (v._indTurn && Math.abs(v.steer) < 0.05) { v.indL = v.indR = false; v._indTurn = false; }
    const horn = input.isDown('horn');
    if (horn && !v.horn) g.mp?.event('horn');
    v.horn = horn;
    if (input.pressed('reset')) this.resetPlayerCar();
  }

  resetPlayerCar() {
    const g = this.game, v = g.player.vehicle;
    if (!v) return;
    const e = g.net.nearestEdge(v.x, v.z, 400);
    if (!e) return;
    // drive on the right: offset to the right lane of the direction we were heading
    const dirSign = Math.sign(e.dx * Math.sin(v.yaw) + e.dz * Math.cos(v.yaw)) || 1;
    const dx = e.dx * dirSign, dz = e.dz * dirSign;
    const off = e.edge.spec.median / 2 + e.edge.spec.laneW * 0.5;
    v.x = e.x + -dz * off; v.z = e.z + dx * off;
    v.yaw = Math.atan2(dx, dz);
    v.vx = v.vz = v.vy = 0; v.wR = 0;
    v.y = g.ground.at(v.x, v.z, 999);
    v.grounded = true;
    g.ui?.toast('차량을 도로 위로 옮겼어요', 'info');
  }

  // ---------------------------------------------------------------- frame
  update(dt) {
    const g = this.game;
    this.updateParked(dt);
    this.rebuildGrid();
    if (g.player.vehicle) this.drivePlayer(dt);
    for (const v of this.list) {
      if (v.kind === 'player' || v.kind === 'crashed' || v.kind === 'ai') {
        v.physics(dt, g);
        if (v.kind === 'crashed') {
          v.crashT = (v.crashT || 0) + dt;
          if (v.speed < 0.3 && v.crashT > 2) v.ctrl.handbrake = 1;
        }
      }
    }
    this.collideCars(dt);
    // sinking cars: respawn player at shore
    const pv = g.player.vehicle;
    if (pv && pv.inWater) {
      pv._waterT = (pv._waterT || 0) + dt;
      if (pv._waterT > 2.5) {
        g.ui?.toast('차가 물에 빠졌어요. 가까운 도로로 이동합니다', 'warn');
        pv._waterT = 0;
        this.resetPlayerCar();
        pv.applyDamage(0.3, g);
      }
    }
    // cleanup crashed non-player cars that are far away
    for (const v of this.list.slice()) {
      if (v.kind === 'crashed' && !v.owned && !v.parkedByPlayer && Math.hypot(v.x - g.player.x, v.z - g.player.z) > 300) this.remove(v);
      if (v.kind === 'crashed' && v.parkedByPlayer && !v.owned && Math.hypot(v.x - g.player.x, v.z - g.player.z) > 600) this.remove(v);
    }
  }

  lateUpdate(dt) {
    const g = this.game;
    const R = this.renderer;
    R.begin(g.camera, g.q.carDist || 480);
    for (const v of this.list) R.put(v, g.time);
    for (const s of g.systems) s.drawCars?.(R, g.time);
    R.end();
    // headlight spot for the player car
    const v = g.player.vehicle;
    const night = U.uNight.value;
    if (v && v.lights && night > 0.15) {
      const fx = Math.sin(v.yaw), fz = Math.cos(v.yaw);
      this.spot.position.set(v.x + fx * (v.model.L / 2), v.y + v.model.noseH, v.z + fz * (v.model.L / 2));
      this.spot.target.position.set(v.x + fx * 25, v.y - 1.5, v.z + fz * 25);
      this.spot.target.updateMatrixWorld();
      this.spot.intensity = damp(this.spot.intensity, 60 * night, 8, dt);
    } else this.spot.intensity = damp(this.spot.intensity, 0, 8, dt);
  }
}
void wrapAngle;
