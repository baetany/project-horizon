// Traffic AI: cars follow lanes of the road graph, keep a safe gap (IDM),
// obey traffic lights / stop signs / yield, take turns through intersection
// connectors, react to the player and pedestrians, and spawn in a ring around
// the player so the city always feels busy without simulating every car.
import { MODEL_BY_ID, TRAFFIC_MIX } from '../vehicles/models.js';
import { RoadNetwork } from '../world/roads.js';
import { clamp, rng, damp } from '../utils/math.js';
import { U } from '../core/materials.js';
import { bus, log } from '../core/log.js';

const SPAWN_MIN = 140, SPAWN_MAX = 360, DESPAWN = 430;

function pickWeighted(R, list) {
  let t = 0; for (const [, w] of list) t += w;
  let r = R() * t;
  for (const [id, w] of list) { r -= w; if (r <= 0) return id; }
  return list[0][0];
}

class Agent {
  constructor(v, lane, s, R) {
    this.v = v; this.lane = lane; this.s = s;
    this.speed = 0; this.next = null; // {lane, turn, conn}
    this.factor = R.range(0.85, 1.08);
    this.gapT = R.range(1.1, 1.6);
    this.wait = 0; this.stopped = 0; this.stuck = 0; this.honkT = 0;
    this.obst = 999; this.probeT = R() * 0.3;
    this.stopDone = false;
    this.id = v.id;
  }
}

export class TrafficSystem {
  constructor(game) {
    this.game = game;
    this.net = game.net;
    this.agents = [];
    this.R = rng(4242);
    this.spawnT = 0;
    this.enabled = true;
    this.density = 1;
    this.mainLanes = this.net.lanes.filter((l) => l.length > 25);
    bus.on('trafficKnocked', (v) => this.release(v));
  }

  get target() {
    const q = this.game.q.traffic;
    const h = this.game.env.hour;
    // time of day: fewer cars late night, rush hours busier
    const tod = h < 5 ? 0.35 : h < 7 ? 0.6 : h < 9.5 ? 1.15 : h < 16 ? 0.9 : h < 19 ? 1.15 : h < 22 ? 0.8 : 0.5;
    return Math.round(q * tod * this.density);
  }

  release(v) {
    const i = this.agents.findIndex((a) => a.v === v);
    if (i < 0) return;
    const a = this.agents[i];
    this.leaveLane(a);
    this.agents.splice(i, 1);
    v.driver = null;
  }

  leaveLane(a) {
    const arr = a.lane.cars, k = arr.indexOf(a);
    if (k >= 0) arr.splice(k, 1);
  }
  enterLane(a, lane, s) {
    this.leaveLane(a);
    a.lane = lane; a.s = s;
    lane.cars.push(a);
  }

  // ---------------------------------------------------------------- spawning
  trySpawn(forceId = null, minD = SPAWN_MIN, maxD = SPAWN_MAX) {
    const g = this.game, p = g.player;
    const px = p.vehicle ? p.vehicle.x : p.x, pz = p.vehicle ? p.vehicle.z : p.z;
    const R = this.R;
    for (let tries = 0; tries < 12; tries++) {
      const lane = R.pick(this.mainLanes);
      const s = R.range(5, lane.length - 8);
      const pt = lane.sample(s);
      const d = Math.hypot(pt.x - px, pt.z - pz);
      if (d < minD || d > maxD) continue;
      // keep spacing in that lane
      if (lane.cars.some((o) => Math.abs(o.s - s) < 18)) continue;
      if (g.vehicles.pointBlocked(pt.x, pt.z, 3)) continue;
      const id = forceId || pickWeighted(R, TRAFFIC_MIX);
      const m = MODEL_BY_ID[id];
      if ((lane.edge.type === 'mountain') && (id === 'truck' || id === 'armored')) continue;
      const v = g.vehicles.spawn(id, { x: pt.x, z: pt.z, yaw: Math.atan2(pt.dx, pt.dz), kind: 'traffic', color: R.pick(m.paints) });
      if (id === 'police') { v.police = false; v.signOn = false; v.patrol = true; }
      const a = new Agent(v, lane, s, R);
      a.speed = lane.speed * 0.7 * a.factor;
      v.driver = a;
      lane.cars.push(a);
      this.agents.push(a);
      return a;
    }
    return null;
  }

  despawn(a) {
    this.leaveLane(a);
    this.game.vehicles.remove(a.v);
    const i = this.agents.indexOf(a);
    if (i >= 0) this.agents.splice(i, 1);
  }

  // ---------------------------------------------------------------- routing
  chooseNext(a) {
    const opts = this.net.options(a.lane);
    if (!opts.length) return null;
    // prefer straight a bit, avoid u-turns unless dead end
    const weights = opts.map((o) => (o.turn === 'straight' ? 2.2 : o.turn === 'uturn' ? (opts.length === 1 ? 1 : 0.02) : 1));
    let t = weights.reduce((x, y) => x + y, 0), r = this.R() * t;
    for (let i = 0; i < opts.length; i++) { r -= weights[i]; if (r <= 0) return { ...opts[i], conn: this.net.connector(a.lane, opts[i].lane) }; }
    return { ...opts[0], conn: this.net.connector(a.lane, opts[0].lane) };
  }

  // Leader in the same lane (+ continuation). Returns gap (m) and leader speed.
  leader(a) {
    let best = 9999, sp = 0;
    const L = a.v.model.L;
    for (const o of a.lane.cars) {
      if (o === a || o.s <= a.s) continue;
      const gap = o.s - a.s - (L + o.v.model.L) / 2;
      if (gap < best) { best = gap; sp = o.speed; }
    }
    if (best > 60 && !a.lane.isConnector && a.next) {
      // look into the connector and the next lane
      const rem = a.lane.length - a.s;
      for (const o of a.next.conn.cars) {
        const gap = rem + o.s - (L + o.v.model.L) / 2;
        if (gap < best) { best = gap; sp = o.speed; }
      }
      for (const o of a.next.lane.cars) {
        const gap = rem + a.next.conn.length + o.s - (L + o.v.model.L) / 2;
        if (gap < best) { best = gap; sp = o.speed; }
      }
    } else if (a.lane.isConnector) {
      const rem = a.lane.length - a.s;
      for (const o of a.lane.toLane.cars) {
        const gap = rem + o.s - (L + o.v.model.L) / 2;
        if (gap < best) { best = gap; sp = o.speed; }
      }
    }
    return [best, sp];
  }

  // Probe the path ahead for non-traffic obstacles (player, crashed cars, people).
  probe(a) {
    const g = this.game, v = a.v;
    const look = clamp(8 + a.speed * 2.2, 10, 48);
    let lane = a.lane, s = a.s + v.model.L / 2 + 1;
    let dist = 0;
    const step = 3;
    while (dist < look) {
      if (s > lane.length) {
        if (!lane.isConnector && a.next) { s -= lane.length; lane = a.next.conn; }
        else if (lane.isConnector) { s -= lane.length; lane = lane.toLane; }
        else break;
      }
      const p = lane.sample(s);
      let hit = false;
      g.vehicles.near(p.x, p.z, 4, (o) => {
        if (hit || o === v || o.kind === 'traffic' || o.kind === 'parked' && !o.inLane) return;
        const fx = Math.sin(o.yaw), fz = Math.cos(o.yaw);
        const dx = p.x - o.x, dz = p.z - o.z;
        const lz = dx * fx + dz * fz, lx = dx * -fz + dz * fx;
        if (Math.abs(lz) < o.model.L / 2 + 0.8 && Math.abs(lx) < o.model.W / 2 + 0.9) hit = true;
      });
      if (!hit) {
        const pl = g.player;
        if (!pl.vehicle && !pl.aircraft && Math.abs(pl.x - p.x) < 1.6 && Math.abs(pl.z - p.z) < 1.6) hit = true;
      }
      if (!hit && g.npc && g.npc.blocked(p.x, p.z, 1.7)) hit = true;
      if (!hit && g.remotes && g.remotes.blocked(p.x, p.z, 1.8)) hit = true;
      if (hit) return dist;
      s += step; dist += step;
    }
    return 999;
  }

  // Distance to where the car must stop for the intersection (or 999).
  controlStop(a, t, dt) {
    const lane = a.lane;
    if (lane.isConnector) return 999;
    const rem = lane.length - a.s - a.v.model.L / 2;
    if (rem > 70) return 999;
    const node = lane.to;
    const ctl = node.control;
    if (!a.next) a.next = this.chooseNext(a);
    if (!a.next) return rem; // dead end without options
    // indicators
    a.v.indL = a.next.turn === 'left' || a.next.turn === 'uturn';
    a.v.indR = a.next.turn === 'right';
    if (ctl === 'signal') {
      const end = lane.sample(lane.length);
      const axis = RoadNetwork.axisOf(end.dx, end.dz);
      const sig = this.net.signal(node, axis, t);
      if (sig.s === 2) return rem;
      if (sig.s === 1) {
        // stop if we can do it comfortably
        const need = (a.speed * a.speed) / (2 * 4.5);
        if (need < rem - 1) return rem;
      }
      // green: left turners yield to oncoming traffic inside the junction
      if (a.next.turn === 'left' && rem < 6 && this.junctionBusy(node, a, 'opposing')) return rem;
    } else if (ctl === 'stop') {
      if (!a.stopDone) {
        if (rem < 1.2 && a.speed < 0.3) { a.wait += dt; if (a.wait > 1.0 && !this.junctionBusy(node, a)) a.stopDone = true; }
        if (!a.stopDone) return rem;
      }
    } else if (ctl === 'yield') {
      if (rem < 10 && this.junctionBusy(node, a)) return rem;
    }
    // don't enter the junction if the exit lane is full
    const exitL = a.next.lane;
    const tail = exitL.cars.reduce((m, o) => Math.min(m, o.s - o.v.model.L / 2), 999);
    if (tail < a.v.model.L + 2 && rem < 8) return rem;
    return 999;
  }

  junctionBusy(node, a, mode) {
    // any other car currently on a connector of this node
    const r = node.size + 6;
    for (const o of this.agents) {
      if (o === a) continue;
      if (Math.abs(o.v.x - node.x) > r || Math.abs(o.v.z - node.z) > r) continue;
      if (!o.lane.isConnector || o.lane.node !== node) continue;
      if (mode === 'opposing') {
        // only cars coming from the opposite direction going straight block a left turn
        const d1 = a.lane.sample(a.lane.length), d2 = o.lane.fromLane.sample(o.lane.fromLane.length);
        if (d1.dx * d2.dx + d1.dz * d2.dz > -0.7) continue;
      }
      return true;
    }
    // the player driving through the junction
    const pv = this.game.player.vehicle;
    if (pv && Math.abs(pv.x - node.x) < r && Math.abs(pv.z - node.z) < r && pv.speed > 1) return true;
    return false;
  }

  // ---------------------------------------------------------------- frame
  update(dt) {
    if (!this.enabled) return;
    const g = this.game, t = g.time;
    const p = g.player;
    const px = p.vehicle ? p.vehicle.x : p.x, pz = p.vehicle ? p.vehicle.z : p.z;
    // spawning / despawning
    this.spawnT -= dt;
    if (this.spawnT <= 0) {
      this.spawnT = 0.25;
      const target = this.target;
      if (this.agents.length < target) this.trySpawn();
      for (const a of this.agents.slice()) {
        const d = Math.hypot(a.v.x - px, a.v.z - pz);
        if (d > DESPAWN || (a.stuck > 40 && d > 80)) this.despawn(a);
      }
      if (this.agents.length > target + 4) {
        // remove the farthest
        let far = null, fd = 0;
        for (const a of this.agents) { const d = Math.hypot(a.v.x - px, a.v.z - pz); if (d > fd && d > SPAWN_MIN) { fd = d; far = a; } }
        if (far) this.despawn(far);
      }
    }
    const night = U.uNight.value > 0.3 || g.env.cur.fog > 0.002 || g.env.cur.rain > 0.3;
    const wet = g.env.cur.wet;
    for (const a of this.agents) this.step(a, dt, t, night, wet, px, pz);
  }

  step(a, dt, t, night, wet, px, pz) {
    const v = a.v, g = this.game;
    const far = Math.hypot(v.x - px, v.z - pz) > 220;
    // desired speed
    let v0 = a.lane.speed * a.factor * (1 - wet * 0.12);
    if (a.lane.isConnector) v0 = Math.min(v0, a.lane.speed);
    // curvature slow-down ahead on long lanes
    if (!a.lane.isConnector && a.next && a.next.turn !== 'straight') {
      const rem = a.lane.length - a.s;
      if (rem < 35) v0 = Math.min(v0, 6 + rem * 0.3);
    }
    // gaps
    let [gap, lsp] = this.leader(a);
    a.probeT -= dt;
    if (a.probeT <= 0) { a.probeT = far ? 0.6 : 0.2; a.obst = this.probe(a); }
    else a.obst = Math.max(0, a.obst - a.speed * dt);
    if (a.obst < gap) { gap = a.obst; lsp = 0; }
    const stopAt = this.controlStop(a, t, dt);
    if (stopAt < gap) { gap = Math.max(0.1, stopAt - 0.6); lsp = 0; }
    // pull over for police with sirens close behind
    if (!far && g.crime?.units.length) {
      for (const u of g.crime.units) {
        if (u.leave) continue;
        const dx = u.v.x - v.x, dz = u.v.z - v.z;
        if (dx * dx + dz * dz < 900 && dx * Math.sin(v.yaw) + dz * Math.cos(v.yaw) < 0) { v0 = Math.min(v0, 3); break; }
      }
    }
    // IDM
    const aMax = 2.2, b = 3.2, s0 = 2.2;
    const sStar = s0 + a.speed * a.gapT + (a.speed * (a.speed - lsp)) / (2 * Math.sqrt(aMax * b));
    let acc = aMax * (1 - Math.pow(a.speed / Math.max(v0, 0.1), 4) - Math.pow(Math.max(0, sStar) / Math.max(gap, 0.1), 2));
    acc = clamp(acc, -9, aMax);
    a.speed = Math.max(0, a.speed + acc * dt);
    if (gap < 0.3) a.speed = Math.min(a.speed, 0.5);
    v.brakeLight = acc < -0.8 || a.speed < 0.3;
    if (a.speed < 0.2) { a.stopped += dt; a.stuck += dt; } else { a.stopped = 0; a.stuck = Math.max(0, a.stuck - dt * 2); }
    // honk if stuck behind the player for a while
    if (a.obst < 12 && a.speed < 0.3 && a.stopped > 4) {
      a.honkT -= dt;
      if (a.honkT <= 0 && Math.hypot(v.x - px, v.z - pz) < 60) { a.honkT = 6 + this.R() * 4; g.audio?.sfx('horn', { x: v.x, z: v.z, vol: 0.6 }); }
    }
    // advance along lane
    a.s += a.speed * dt;
    let guard = 0;
    while (a.s > a.lane.length && guard++ < 4) {
      const over = a.s - a.lane.length;
      if (!a.lane.isConnector) {
        if (!a.next) a.next = this.chooseNext(a);
        if (!a.next) { a.s = a.lane.length; a.speed = 0; break; }
        this.enterLane(a, a.next.conn, over);
      } else {
        const to = a.lane.toLane;
        this.enterLane(a, to, over);
        a.next = null; a.stopDone = false; a.wait = 0;
        v.indL = v.indR = false;
      }
    }
    // pose: center between front and rear axle samples for smooth yaw
    const L2 = v.model.wb / 2;
    const pf = a.lane.sample(a.s + L2), pr = a.lane.sample(a.s - L2);
    const x = (pf.x + pr.x) / 2, z = (pf.z + pr.z) / 2;
    const yaw = Math.atan2(pf.x - pr.x, pf.z - pr.z);
    v.setKinematic(x, z, yaw, a.speed, dt, g);
    const gy = g.ground.at(x, z, v.y + 1.5, 0.6);
    v.y = far ? gy : damp(v.y, gy, 20, dt);
    if (!far) {
      const gyF = g.ground.at(pf.x, pf.z, v.y + 1.5, 0.6), gyR = g.ground.at(pr.x, pr.z, v.y + 1.5, 0.6);
      v.pitch = damp(v.pitch, Math.atan2(gyF - gyR, 2 * L2) - clamp(acc * 0.006, -0.03, 0.03), 8, dt);
    }
    v.lights = night;
    v.reversing = false;
  }

  // Info for debugging / tests
  stats() {
    let stopped = 0; for (const a of this.agents) if (a.speed < 0.2) stopped++;
    return { cars: this.agents.length, stopped, target: this.target };
  }
}
void log;
