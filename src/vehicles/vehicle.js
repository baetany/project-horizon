// Vehicle state + arcade-realistic physics (bicycle tire model with slip
// angles, automatic gearbox, handbrake drift, suspension visuals, jumps,
// world collision, breakable props and damage).
import * as THREE from 'three';
import { clamp, lerp, damp, wrapAngle } from '../utils/math.js';
import { WORLD } from '../world/layout.js';
import { bus } from '../core/log.js';

const G = 9.81;
let NEXT_ID = 1;

export class Vehicle {
  constructor(model, opts = {}) {
    this.id = opts.id || 'v' + NEXT_ID++;
    this.model = model;
    this.kind = opts.kind || 'parked'; // player | traffic | parked | remote | crashed
    this.x = opts.x || 0; this.z = opts.z || 0; this.y = opts.y || 0;
    this.yaw = opts.yaw || 0;
    this.vx = 0; this.vz = 0; this.vy = 0; this.wR = 0;
    this.steer = 0; this.spin = 0;
    this.ctrl = { throttle: 0, brake: 0, steer: 0, handbrake: 0 };
    this.paint = new THREE.Color(opts.color || model.paints[0]);
    this.rim = new THREE.Color(opts.rim || '#c8ccd2');
    this.glow = opts.glow ? new THREE.Color(opts.glow) : null;
    this.spoiler = !!opts.spoiler;
    this.tint = opts.tint || 0;
    this.up = Object.assign({ engine: 0, brakes: 0, grip: 0 }, opts.upgrades || {});
    this.lights = false; this.indL = false; this.indR = false; this.hazard = false;
    this.brakeLight = false; this.reversing = false;
    this.damage = 0; this.health = 1;
    this.pitch = 0; this.roll = 0; this.bodyLift = 0;
    this.susp = [0, 0, 0, 0];
    this.grounded = true; this.airTime = 0;
    this.gear = 1; this.rpm = 0.2; this.shiftT = 0;
    this.speed = 0; this.speedSigned = 0; this.latSpeed = 0;
    this.skid = 0; this.surface = 'road';
    this.driver = null; // AI or player reference
    this.ownedSlot = opts.ownedSlot ?? null;
    this.lastHit = 0; this.impact = 0;
    this.accLong = 0; this.accLat = 0;
    this.nitro = 0;
    this.horn = false;
    this.distance = 0;
  }

  get stats() {
    const s = this.model.stats, u = this.up;
    return {
      accel: s.accel * (1 + 0.12 * u.engine), top: s.top * (1 + 0.06 * u.engine),
      brake: s.brake * (1 + 0.15 * u.brakes), grip: s.grip * (1 + 0.07 * u.grip),
      steer: s.steer, mass: s.mass, corner: s.corner, drift: s.drift, offroad: s.offroad,
    };
  }

  setPaint(hex) { this.paint.set(hex); }
  forward() { return [Math.sin(this.yaw), Math.cos(this.yaw)]; }

  // Collision circles along the body: [[localZ, radius], ...]
  get circles() {
    const m = this.model;
    if (!this._circles) {
      const r = m.W / 2;
      const n = Math.max(2, Math.round(m.L / m.W));
      this._circles = [];
      for (let i = 0; i < n; i++) this._circles.push([(-m.L / 2 + r) + (m.L - 2 * r) * (i / (n - 1)), r]);
    }
    return this._circles;
  }

  // Full dynamic simulation step (player car, crashed cars).
  physics(dt, game) {
    const steps = dt > 1 / 90 ? 2 : 1;
    const h = dt / steps;
    for (let i = 0; i < steps; i++) this._step(h, game);
    this._afterPhysics(dt, game);
  }

  _step(dt, game) {
    const S = this.stats, m = this.model;
    const c = this.ctrl;
    const fx = Math.sin(this.yaw), fz = Math.cos(this.yaw);
    const rx = -fz, rz = fx;
    let vF = this.vx * fx + this.vz * fz;
    let vR = this.vx * rx + this.vz * rz;
    const absV = Math.hypot(this.vx, this.vz);
    const wet = game.env ? game.env.cur.wet : 0;
    // Surface
    const rd = game.hm.roadDist(this.x, this.z);
    const offroad = rd > 1.2;
    const sand = offroad && this.x > 990 && game.hm.height(this.x, this.z) < 3.5;
    this.surface = sand ? 'sand' : offroad ? 'dirt' : 'road';
    let gripMul = (1 - wet * 0.18);
    if (offroad) gripMul *= lerp(0.72, 1.0, S.offroad);
    if (sand) gripMul *= lerp(0.8, 1.0, S.offroad);
    const health = this.health;

    // --- Steering (speed sensitive)
    const steerMax = S.steer / (1 + Math.max(0, Math.abs(vF) - 6) / 26);
    const target = clamp(c.steer, -1, 1) * steerMax;
    const rate = 2.6 + (Math.abs(target) < Math.abs(this.steer) ? 2 : 0);
    this.steer += clamp(target - this.steer, -rate * dt, rate * dt);

    // --- Longitudinal
    let thr = clamp(c.throttle, 0, 1), brk = clamp(c.brake, 0, 1);
    let aLong = 0;
    this.reversing = false;
    let braking = false;
    if (this.shiftT > 0) this.shiftT -= dt;
    const shiftCut = this.shiftT > 0 ? 0.35 : 1;
    if (this.grounded) {
      if (thr > 0) {
        if (vF < -0.6) { aLong += S.brake * thr; braking = true; }
        else {
          const r = clamp(vF / S.top, 0, 1.2);
          let a = S.accel * thr * (1 - r * r) * shiftCut * (0.55 + 0.45 * health);
          if (offroad) a *= lerp(0.75, 1, S.offroad);
          if (sand) a *= lerp(0.7, 1, S.offroad);
          aLong += a;
        }
      }
      if (brk > 0) {
        if (vF > 0.6) { aLong -= S.brake * brk; braking = true; }
        else {
          // reverse
          this.reversing = true;
          const rMax = 11;
          const r = clamp(-vF / rMax, 0, 1.2);
          aLong -= S.accel * 0.55 * brk * (1 - r * r);
        }
      }
      if (c.handbrake > 0) { aLong -= Math.sign(vF) * Math.min(Math.abs(vF) / dt, 3.5 * c.handbrake); braking = true; }
      // rolling + aero drag
      const roll = (offroad ? 0.5 : 0.18) + (sand ? 0.9 * (1 - S.offroad) : 0);
      aLong -= Math.sign(vF) * Math.min(Math.abs(vF) / dt, roll + 0.00042 * vF * vF * (offroad ? 1.5 : 1));
      if (thr === 0 && brk === 0) aLong -= Math.sign(vF) * Math.min(Math.abs(vF) / dt, 0.6); // engine braking
      // slope
      const nrm = game.hm.normal(this.x, this.z);
      aLong += (nrm[0] * fx + nrm[2] * fz) * G * 0.8; // downhill pulls forward
    }
    this.brakeLight = braking || (brk > 0 && vF > 0.6);

    // --- Lateral tire forces (only on ground)
    let aLat = 0, alphaTorque = 0;
    const mass = S.mass;
    const a = m.wb * 0.5, b = m.wb * 0.5;
    const I = mass * (m.L * m.L + m.W * m.W) / 12;
    if (this.grounded) {
      const wr = this.wR;
      const vRF = vR + wr * a, vRR = vR - wr * b;
      const sd = Math.sin(this.steer), cd = Math.cos(this.steer);
      // front wheel frame
      const uLon = vF * cd + vRF * sd, uLat = -vF * sd + vRF * cd;
      const den = Math.max(Math.abs(uLon), 1.5);
      const alphaF = Math.atan2(uLat, den);
      const alphaR = Math.atan2(vRR, Math.max(Math.abs(vF), 1.5));
      const N = mass * G * 0.5;
      const muF = S.grip * gripMul;
      let muR = S.grip * gripMul * (c.handbrake > 0 ? S.drift : 1);
      // power oversteer: heavy throttle at low speed reduces rear grip a little
      if (thr > 0.9 && Math.abs(vF) < 25 && Math.abs(c.steer) > 0.5) muR *= 0.88;
      const C = S.corner * N;
      const FlatF = clamp(-C * alphaF, -muF * N, muF * N);
      const FyR = clamp(-C * alphaR, -muR * N, muR * N);
      const FyF = FlatF * cd;
      const FxF = -FlatF * sd;
      aLat = (FyF + FyR) / mass;
      aLong += FxF / mass;
      alphaTorque = (a * FyF - b * FyR) / I;
      this.skid = clamp((Math.abs(alphaR) - 0.1) * 3 + (c.handbrake > 0 && absV > 5 ? 0.6 : 0) + (braking && absV > 12 && brk > 0.9 ? 0.25 : 0), 0, 1);
    } else this.skid = 0;

    // integrate in world space
    this.vx += (fx * aLong + rx * aLat) * dt;
    this.vz += (fz * aLong + rz * aLat) * dt;
    this.wR += alphaTorque * dt;
    // yaw damping + low speed kinematic blend (stable parking maneuvers)
    this.wR *= 1 - Math.min(1, dt * (this.grounded ? 0.8 : 0.3));
    vF = this.vx * fx + this.vz * fz;
    vR = this.vx * rx + this.vz * rz;
    if (this.grounded) {
      const lowK = clamp(1 - Math.abs(vF) / 5, 0, 1);
      if (lowK > 0) {
        const kin = vF * Math.tan(this.steer) / m.wb;
        this.wR = lerp(this.wR, kin, lowK * Math.min(1, dt * 12));
        const nvR = vR * (1 - Math.min(1, lowK * dt * 10));
        this.vx += rx * (nvR - vR); this.vz += rz * (nvR - vR);
      }
      // stop creeping
      if (thr === 0 && brk === 0 && Math.hypot(this.vx, this.vz) < 0.25) { this.vx *= 0.8; this.vz *= 0.8; this.wR *= 0.7; }
    }
    this.yaw = wrapAngle(this.yaw - this.wR * dt);
    this.accLong = aLong; this.accLat = aLat;

    // --- Move + world collision
    let nx = this.x + this.vx * dt, nz = this.z + this.vz * dt;
    nx = clamp(nx, WORLD.min + 10, WORLD.max - 10); nz = clamp(nz, WORLD.min + 10, WORLD.max - 10);
    this.x = nx; this.z = nz;
    this.collideWorld(game, dt);

    // --- Vertical
    const ground = this.sampleGround(game);
    if (this.grounded) {
      const prevY = this.y;
      // leave the ground on crests when the road drops faster than gravity allows
      const predicted = prevY + this.vy * dt - G * dt * dt;
      if (predicted > ground + 0.08 && this.vy > -1 && absV > 14) {
        this.grounded = false; this.airTime = 0;
      } else {
        const ny = ground;
        this.vy = clamp((ny - prevY) / Math.max(dt, 1e-4), -15, 15);
        this.y = ny;
      }
    }
    if (!this.grounded) {
      this.vy -= G * dt;
      this.y += this.vy * dt;
      this.airTime += dt;
      if (this.y <= ground) {
        const impact = -this.vy;
        this.y = ground; this.grounded = true;
        if (impact > 4) { this.bodyLift = -Math.min(0.25, impact * 0.025); game.audio?.sfx('land', { vol: Math.min(1, impact / 12) }); }
        if (impact > 11) this.applyDamage((impact - 11) * 0.03, game);
        this.vy = 0;
      }
    }
    // Water
    if (this.y < WORLD.seaLevel - 0.9 && ground < WORLD.seaLevel - 0.8) {
      this.inWater = true;
      this.vx *= 1 - Math.min(1, dt * 2.5); this.vz *= 1 - Math.min(1, dt * 2.5);
    } else this.inWater = false;
  }

  sampleGround(game) {
    const m = this.model;
    const fx = Math.sin(this.yaw), fz = Math.cos(this.yaw);
    const rx = -fz, rz = fx;
    const zf = m.wheelZ[0], zr = m.wheelZ[1], t = m.track;
    const yRef = this.y + 0.8;
    const gF = game.ground.at(this.x + fx * zf, this.z + fz * zf, yRef, 0.6);
    const gR = game.ground.at(this.x + fx * zr, this.z + fz * zr, yRef, 0.6);
    const gL = game.ground.at(this.x - rx * t, this.z - rz * t, yRef, 0.6);
    const gRt = game.ground.at(this.x + rx * t, this.z + rz * t, yRef, 0.6);
    this._gp = Math.atan2(gF - gR, zf - zr);
    this._gr = Math.atan2(gL - gRt, 2 * t);
    return (gF + gR + gL + gRt) / 4;
  }

  _afterPhysics(dt, game) {
    const fx = Math.sin(this.yaw), fz = Math.cos(this.yaw);
    this.speedSigned = this.vx * fx + this.vz * fz;
    this.latSpeed = this.vx * -fz + this.vz * fx;
    this.speed = Math.hypot(this.vx, this.vz);
    this.distance += this.speed * dt;
    this.spin += this.speedSigned * dt / this.model.wr * (this.ctrl.handbrake > 0 && this.speed > 2 ? 0 : 1);
    // gearbox
    const S = this.stats, gears = this.model.sound.gears;
    const band = S.top / gears;
    const v = Math.abs(this.speedSigned);
    let g = clamp(Math.floor(v / band * 1.02) + 1, 1, gears);
    if (this.reversing) g = -1;
    if (g !== this.gear && g > 0 && this.gear > 0 && g > this.gear) { this.shiftT = 0.18; game.audio?.sfx('shift'); }
    this.gear = g;
    const inGear = g > 0 ? (v - (g - 1) * band) / band : v / 11;
    const target = clamp(0.22 + inGear * 0.75 + (this.grounded ? 0 : 0.25) + (this.ctrl.throttle > 0 && v < 1 ? 0.25 : 0), 0.18, 1.05);
    this.rpm = damp(this.rpm, target, 8, dt);
    // visual pitch/roll from ground + inertia
    const gp = this.grounded ? (this._gp || 0) : this.pitch;
    const gr = this.grounded ? (this._gr || 0) : this.roll;
    const inertialPitch = clamp(-this.accLong * 0.0075, -0.065, 0.06);
    const inertialRoll = clamp(this.accLat * 0.0095, -0.09, 0.09);
    if (this.grounded) {
      // sprung body: a little overshoot on braking, launches and direction changes
      const sdt = Math.min(dt, 0.033);
      this._pv = ((this._pv || 0) + (gp + inertialPitch - this.pitch) * 110 * sdt) * Math.exp(-sdt * 12);
      this._rv = ((this._rv || 0) + (gr + inertialRoll - this.roll) * 85 * sdt) * Math.exp(-sdt * 10);
      this.pitch += this._pv * sdt; this.roll += this._rv * sdt;
    } else {
      this.pitch = damp(this.pitch, clamp(-this.vy * 0.012, -0.25, 0.2), 1.5, dt);
    }
    this.bodyLift = damp(this.bodyLift, 0, 6, dt);
    if (this.model.bike && this.kind !== 'remote') {
      // motorcycles lean into the turn (balance angle for the cornering force);
      // a riderless bike rests on its side stand, a crashed one lies on its side
      const ridden = !!this.driver || this.kind === 'traffic' || this.kind === 'ai' || this.kind === 'remote';
      this._latF = damp(this._latF || 0, this.accLat || 0, 10, dt);
      const lean = ridden ? clamp(Math.atan2(this._latF, G), -0.85, 0.85) * clamp(this.speed / 4, 0, 1)
        : this.dumped ? -1.32 : -0.16; // +X is the left side: negative roll leans left
      this.roll = damp(this.roll, lean, ridden ? 7 : 3, dt);
      if (this.grounded) this.pitch = damp(this.pitch, (this._gp || 0) + clamp(-this.accLong * 0.004, -0.05, 0.05), 10, dt);
    }
    // suspension offsets per wheel (body pitch/roll moves wheels relative to body)
    const m = this.model;
    for (let k = 0; k < 4; k++) {
      const front = k < 2, side = k % 2 === 0 ? 1 : -1;
      const z = m.wheelZ[front ? 0 : 1];
      const off = (gp - this.pitch) * z * -1 + (gr - this.roll) * side * m.track;
      this.susp[k] = clamp(this.grounded ? off * 0.6 : -0.08, -0.12, 0.12);
    }
    this.impact = Math.max(0, this.impact - dt * 2);
  }

  // Push the car's circles out of static colliders; breakable props get knocked over.
  collideWorld(game, dt) {
    const col = game.col;
    const fx = Math.sin(this.yaw), fz = Math.cos(this.yaw);
    const yb = this.y + 0.25, h = this.model.height - 0.3;
    let pushX = 0, pushZ = 0, nX = 0, nZ = 0, hit = false, hitLocalZ = 0;
    for (const [lz, r] of this.circles) {
      const cx = this.x + fx * lz, cz = this.z + fz * lz;
      let px = cx, pz = cz;
      col.query(px - r, pz - r, px + r, pz + r, (c, isRect) => {
        if (yb + h <= c.y0 + 0.05 || yb >= c.y1 - 0.05) return;
        if (isRect) {
          const qx = Math.max(c.x0, Math.min(px, c.x1)), qz = Math.max(c.z0, Math.min(pz, c.z1));
          let dx = px - qx, dz = pz - qz;
          const d2 = dx * dx + dz * dz;
          if (d2 >= r * r) return;
          if (d2 < 1e-8) {
            const pl = px - c.x0, pr = c.x1 - px, pt = pz - c.z0, pb = c.z1 - pz;
            const mn = Math.min(pl, pr, pt, pb);
            if (mn === pl) { dx = -1; dz = 0; px = c.x0 - r; } else if (mn === pr) { dx = 1; dz = 0; px = c.x1 + r; } else if (mn === pt) { dx = 0; dz = -1; pz = c.z0 - r; } else { dx = 0; dz = 1; pz = c.z1 + r; }
          } else {
            const d = Math.sqrt(d2); dx /= d; dz /= d;
            px += dx * (r - d); pz += dz * (r - d);
          }
          nX += dx; nZ += dz; hit = true; hitLocalZ = lz;
        } else {
          let dx = px - c.x, dz = pz - c.z;
          const d = Math.hypot(dx, dz), min = r + c.r;
          if (d >= min) return;
          if (c.breakable && this.speed > 4.5 && c.prop) {
            game.props?.breakProp(c.prop, this.vx, this.vz);
            game.audio?.sfx('crash', { vol: 0.5, x: c.x, z: c.z });
            this.vx *= 0.82; this.vz *= 0.82;
            this.applyDamage(0.01, game);
            game.bus?.emit('propBroken', { prop: c.prop, by: this });
            return;
          }
          if (d < 1e-6) { dx = 1; dz = 0; } else { dx /= d; dz /= d; }
          px = c.x + dx * min; pz = c.z + dz * min;
          nX += dx; nZ += dz; hit = true; hitLocalZ = lz;
        }
      });
      pushX += px - cx; pushZ += pz - cz;
    }
    if (!hit) return;
    // apply positional correction (average of the largest pushes)
    this.x += pushX; this.z += pushZ;
    const nl = Math.hypot(nX, nZ) || 1; nX /= nl; nZ /= nl;
    const vn = this.vx * nX + this.vz * nZ;
    if (vn < 0) {
      const e = 0.25;
      this.vx -= (1 + e) * vn * nX; this.vz -= (1 + e) * vn * nZ;
      // friction along the wall
      this.vx *= 0.97; this.vz *= 0.97;
      // spin from off-center impacts
      const cross = (fx * nZ - fz * nX);
      this.wR += clamp(-cross * vn * hitLocalZ * 0.06, -2, 2);
      const sp = -vn;
      if (sp > 3) {
        this.impact = Math.min(1, sp / 25);
        game.audio?.sfx('crash', { vol: Math.min(1, sp / 20), x: this.x, z: this.z });
        if (sp > 6) this.applyDamage((sp - 6) * 0.012, game);
        bus.emit('carHit', { v: this, speed: sp, kind: 'world', nx: nX, nz: nZ });
      }
    }
  }

  applyDamage(amount, game) {
    if (amount <= 0) return;
    this.damage = clamp(this.damage + amount, 0, 1);
    this.health = clamp(1 - this.damage * 0.6, 0.35, 1);
    this.lastHit = game?.time || 0;
  }

  repair() { this.damage = 0; this.health = 1; }

  // Kinematic placement used by traffic AI (no forces): set pose and velocity.
  setKinematic(x, z, yaw, speed, dt, game) {
    const ox = this.x, oz = this.z;
    this.x = x; this.z = z;
    const dy = wrapAngle(yaw - this.yaw);
    this.yaw = yaw;
    this.vx = dt > 0 ? (x - ox) / dt : 0; this.vz = dt > 0 ? (z - oz) / dt : 0;
    this.speed = speed; this.speedSigned = speed;
    this.wR = dt > 0 ? -dy / dt : 0;
    this.spin += speed * dt / this.model.wr;
    this.steer = damp(this.steer, clamp(-dy / Math.max(dt, 1e-3) * this.model.wb / Math.max(speed, 1), -0.6, 0.6), 6, dt);
  }

  // Vehicle snapshot for saving / networking
  customization() {
    return { color: '#' + this.paint.getHexString(), rim: '#' + this.rim.getHexString(), glow: this.glow ? '#' + this.glow.getHexString() : '', spoiler: this.spoiler, tint: this.tint, upgrades: { ...this.up } };
  }
}
