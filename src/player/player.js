// On-foot player controller: camera-relative movement with acceleration,
// sprint stamina, jumping, swimming, collision with buildings/props/cars.
import { Human, advanceGait } from './human.js';
import { clamp, damp, dampAngle, angleDiff } from '../utils/math.js';
import { WORLD } from '../world/layout.js';
import { updateChute } from './chute.js';

export class Player {
  constructor(game) {
    this.game = game;
    this.human = new Human(4242, { skin: '#e0ac87', hair: '#1d1510', shirt: '#2f6fd6', pants: '#2a3a5a', shoes: '#f2f2ee', hairStyle: 'short', longSleeve: false, height: 1.0, build: 1.0, avatar: 'm_casual4', sex: 'm', priority: 3 });
    this.x = 0; this.y = 0; this.z = 0; this.vx = 0; this.vz = 0; this.vy = 0;
    this.yaw = 0; this.grounded = true; this.stamina = 1;
    this.vehicle = null;   // car being driven
    this.passengerOf = null; // remote player's car (multiplayer)
    this.radius = 0.32;
    this.waveT = 0;
    this.inWater = false;
    this.lastSafe = { x: 0, z: 0 };
  }

  place(x, z, yaw = 0) {
    const g = this.game.ground.at(x, z, 999);
    this.x = x; this.z = z; this.y = g; this.yaw = yaw; this.vx = this.vz = this.vy = 0;
    this.human.yaw = yaw;
  }

  get headPos() { return { x: this.x, y: this.y + 1.62, z: this.z }; }

  update(dt, input, camYaw) {
    const h = this.human;
    if (this.vehicle?.model.bike) { seatOnBike(h, this.vehicle); return; }
    if (this.vehicle || this.passengerOf || this.aircraft) { h.visible = false; return; }
    if (this.chute) { updateChute(this, dt, input, camYaw); return; }
    h.visible = true; h.roll = 0;
    if (this.downT > 0) {
      // thrown off a motorcycle: fall, lie for a moment, get up
      this.downT -= dt;
      const el = 2.4 - this.downT;
      const st = el < 0.45 ? 'fall' : this.downT > 0.8 ? 'down' : 'getup';
      if (h.state !== st) { h.state = st; h.stateT = 0; } else h.stateT += dt;
      this.y = this.game.ground.at(this.x, this.z, this.y + 1);
      h.x = this.x; h.y = this.y; h.z = this.z; h.yaw = this.yaw; h.speed = 0;
      this.vx = this.vz = 0;
      return;
    }
    const g = this.game;
    // Desired movement relative to camera.
    let ix = input.moveX, iy = input.moveY;
    const il = Math.hypot(ix, iy);
    if (il > 1) { ix /= il; iy /= il; }
    const fx = Math.sin(camYaw), fz = Math.cos(camYaw);
    // camera looks along (fx,fz); right vector:
    const rx = -fz, rz = fx;
    const mx = fx * iy + rx * ix, mz = fz * iy + rz * ix;
    const moving = il > 0.1;
    const sprinting = moving && input.isDown('sprint') && this.stamina > 0.05;
    const walking = input.isDown('walk');
    let maxSpeed = (walking ? 1.6 : sprinting ? 7.2 : 4.2) * (this.speedMul ?? 1);
    if (this.inWater) maxSpeed = sprinting ? 2.6 : 1.7;
    if (sprinting) this.stamina = Math.max(0, this.stamina - dt * 0.12 / (g.state?.coffeeBoost > 0 ? 2.5 : 1));
    else this.stamina = Math.min(1, this.stamina + dt * 0.18);
    const tvx = moving ? mx / Math.max(1e-6, Math.hypot(mx, mz)) * maxSpeed * Math.min(1, il) : 0;
    const tvz = moving ? mz / Math.max(1e-6, Math.hypot(mx, mz)) * maxSpeed * Math.min(1, il) : 0;
    const accel = this.grounded ? (moving ? 9 : 12) : 2.5;
    this.vx = damp(this.vx, tvx, accel, dt);
    this.vz = damp(this.vz, tvz, accel, dt);
    const sp = Math.hypot(this.vx, this.vz);
    if (sp > 0.3) {
      const targetYaw = Math.atan2(this.vx, this.vz);
      const turnRate = this.grounded ? 12 : 4;
      const before = this.yaw;
      this.yaw = dampAngle(this.yaw, targetYaw, turnRate, dt);
      h.lean = clamp(angleDiff(before, this.yaw) * 0.0, -0.2, 0.2);
    }
    if (this.lockYaw != null) this.yaw = dampAngle(this.yaw, this.lockYaw, 18, dt);
    // a punch turns you to face the person it is aimed at, and steps you in if they are just out of reach
    if (this.faceT > 0) { this.faceT -= dt; this.yaw = this.faceYaw; }
    if (this.lungeLeft > 0 && dt > 0) {
      // a set distance at a quick pace, whatever the frame rate
      const step = Math.min(this.lungeLeft, 9 * dt);
      this.lungeLeft -= step;
      this.vx = this.lungeDx * step / dt; this.vz = this.lungeDz * step / dt;
      if (this.lungeLeft <= 1e-3) this.lungeLeft = 0, this.lungeStop = true;
    } else if (this.lungeStop) { this.lungeStop = false; this.vx = this.vz = 0; }
    // Jump
    if (input.pressed('jump') && this.grounded && !this.inWater) {
      this.vy = 5.6; this.grounded = false; g.audio?.sfx('jump');
    }
    // Integrate
    let nx = this.x + this.vx * dt, nz = this.z + this.vz * dt;
    // World bounds
    nx = clamp(nx, WORLD.min + 5, WORLD.max - 5); nz = clamp(nz, WORLD.min + 5, WORLD.max - 5);
    // Collide with static world (feet-to-head range)
    const r = g.col.resolveCircle(nx, nz, this.radius, this.y + 0.35, 1.4);
    nx = r.x; nz = r.z;
    // Collide with cars (OBB push)
    if (g.vehicles) {
      const pushed = g.vehicles.pushCircleOut(nx, nz, this.radius, this.y);
      nx = pushed.x; nz = pushed.z;
    }
    this.x = nx; this.z = nz;
    // Vertical
    const ground = g.ground.at(this.x, this.z, this.y + 0.5, 0.6);
    const roof = g.col.topAt(this.x, this.z, this.y);
    const floor = Math.max(ground, roof);
    this.vy -= 18 * dt;
    this.y += this.vy * dt;
    const sea = WORLD.seaLevel;
    this.inWater = floor < sea - 1.1 && this.y < sea - 0.9;
    if (this.inWater) {
      this.y = Math.max(this.y, sea - 1.35); this.vy = Math.max(this.vy, 0) * 0.5; this.grounded = true;
      if (this.y < sea - 1.2) this.y = damp(this.y, sea - 1.3, 4, dt);
    } else if (this.y <= floor) {
      if (!this.grounded && this.vy < -9) g.audio?.sfx('land');
      this.y = floor; this.vy = 0; this.grounded = true;
    } else if (this.y > floor + 0.25) {
      this.grounded = false;
    } else if (this.vy <= 0) {
      // stick to small steps (curbs, stairs)
      this.y = damp(this.y, floor, 25, dt); this.vy = 0; this.grounded = true;
    }
    if (this.grounded && !this.inWater) { this.lastSafe.x = this.x; this.lastSafe.z = this.z; }
    // Animation state
    h.x = this.x; h.y = this.y; h.z = this.z; h.yaw = this.yaw;
    h.speed = sp;
    const prev = h.state;
    if (this.inWater) h.state = 'swim';
    else if (!this.grounded) h.state = 'jump';
    else if (this.waveT > 0) { h.state = 'wave'; this.waveT -= dt; }
    else if (h.state === 'dance' && sp < 0.3) h.state = 'dance';
    else h.state = sp > 3.6 ? 'run' : sp > 0.15 ? 'walk' : 'idle';
    if (prev !== h.state) h.stateT = 0;
    advanceGait(h, dt);
    // Footsteps
    if (this.grounded && sp > 0.8 && !this.inWater) {
      const step = Math.floor(h.phase / Math.PI);
      if (step !== this._lastStep) { this._lastStep = step; g.audio?.footstep(sp); }
    }
    if (input.pressed('wave')) { this.waveT = 2.2; g.mp?.event('wave'); }
  }
}

// Put a rider on a motorcycle's saddle, leaning with it (used for the player and friends).
export function seatOnBike(h, v) {
  const s = v.model.seat, r = v.roll || 0;
  const fx = Math.sin(v.yaw), fz = Math.cos(v.yaw);
  const lx = -Math.sin(r) * s[1], ly = Math.cos(r) * s[1];
  h.x = v.x + fz * lx + fx * s[2]; h.y = v.y + (v.bodyLift || 0) + ly; h.z = v.z - fx * lx + fz * s[2];
  h.yaw = v.yaw; h.roll = r; h.ridePitch = 0.3 + clampLean(v.accLong);
  h.state = 'ride'; h.speed = 0; h.visible = true;
}
function clampLean(a) { return Math.max(-0.08, Math.min(0.12, (a || 0) * 0.012)); }
