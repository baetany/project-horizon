// Third-person camera: orbit with mouse, smooth follow, collision with
// buildings and terrain, chase mode for vehicles with speed-based FOV.
import * as THREE from 'three';
import { clamp, damp, dampAngle, lerp } from '../utils/math.js';

export class CameraRig {
  constructor(camera, game) {
    this.cam = camera; this.game = game;
    this.yaw = Math.PI; this.pitch = 0.18;
    this.dist = 4.6; this.curDist = 4.6;
    this.carDist = 7.5;
    this.mode = 'foot';
    this.pos = new THREE.Vector3(0, 10, 0);
    this.look = new THREE.Vector3();
    this.fov = 70; this.baseFov = 70;
    this.autoTimer = 0;
    this.view = 0; // 0 normal, 1 far, 2 hood/first person
    this.shake = 0;
    this.photoFov = 50;
  }

  setMode(m) {
    if (m === this.mode) return;
    this.mode = m;
    if (m === 'car') this.autoTimer = 0;
  }

  update(dt, input, game) {
    const [dx, dy] = input.consumeLook();
    const wheel = input.consumeWheel();
    const p = game.player;
    const veh = p.vehicle || p.passengerOf || p.aircraft;
    const looked = Math.abs(dx) + Math.abs(dy) > 0.0001;
    if (input.pressed('view')) this.view = (this.view + 1) % 3;

    if (this.mode === 'photo') {
      this.yaw -= dx; this.pitch = clamp(this.pitch - dy, -1.2, 1.3);
      this.photoFov = clamp(this.photoFov + wheel * 4, 15, 85);
      const hp = p.headPos;
      this.pos.set(hp.x, hp.y + 0.05, hp.z);
      const fx = Math.sin(this.yaw) * Math.cos(this.pitch), fy = Math.sin(this.pitch), fz = Math.cos(this.yaw) * Math.cos(this.pitch);
      this.cam.position.copy(this.pos);
      this.cam.lookAt(this.pos.x + fx, this.pos.y + fy, this.pos.z + fz);
      this.fov = damp(this.fov, this.photoFov, 10, dt);
      this.applyFov();
      return;
    }

    this.yaw -= dx;
    this.pitch = clamp(this.pitch + dy, -0.55, 1.25);
    let target, dist, minPitch = -0.35;
    if (veh) {
      const v = veh;
      if (looked) this.autoTimer = 1.4;
      if (this.aiming) this.autoTimer = Math.max(this.autoTimer, 0.8);
      this.autoTimer -= dt;
      const speed = Math.abs(v.speed || 0);
      // auto-align behind the car while driving
      if (this.autoTimer <= 0 && speed > 2) {
        const behind = v.yaw + (v.speedSigned < -1 ? Math.PI : 0);
        this.yaw = dampAngle(this.yaw, behind, 2.5, dt);
        this.pitch = damp(this.pitch, p.aircraft ? 0.3 : 0.16, 1.5, dt);
      }
      const lookBack = input.isDown('lookBack');
      this.carDist = clamp(this.carDist + wheel * 0.8, 4.5, 16);
      const size = v.model?.length || 4.5;
      dist = this.view === 1 ? this.carDist * 1.6 : this.carDist * (size / 4.6);
      dist *= 1 - clamp((speed - 12) / 40, 0, 1) * 0.18; // stay close at speed: the wider FOV already sells it
      target = new THREE.Vector3(v.x, v.y + 1.2 + size * 0.08, v.z);
      this.baseFov = 68 + clamp(speed * 0.35, 0, 18);
      // drive-by aim: pull in a little and narrow the view
      this.aimCarK = damp(this.aimCarK || 0, this.aiming ? 1 : 0, 8, dt);
      this.baseFov -= this.aimCarK * 12; dist *= 1 - this.aimCarK * 0.22;
      if (this.view === 2) {
        // hood / first person
        const f = new THREE.Vector3(Math.sin(v.yaw), 0, Math.cos(v.yaw));
        const eye = new THREE.Vector3(v.x, v.y + (v.model?.height || 1.4) * 0.8, v.z).addScaledVector(f, -0.2 + size * 0.05);
        const yaw = lookBack ? v.yaw + Math.PI : v.yaw + (this.autoTimer > 0 ? this.yaw - v.yaw : 0) * 0;
        this.pos.copy(eye);
        this.cam.position.copy(eye);
        this.cam.lookAt(eye.x + Math.sin(yaw) * 10, eye.y - 0.3 + v.pitch * -10, eye.z + Math.cos(yaw) * 10);
        this.fov = damp(this.fov, this.baseFov, 4, dt);
        this.applyFov();
        return;
      }
      if (lookBack) { this.yaw = v.yaw + Math.PI; }
      this.shake = Math.min(1, speed / 60) * 0.04;
    } else {
      this.dist = clamp(this.dist + wheel * 0.5, 1.6, 10);
      dist = this.view === 1 ? this.dist * 1.7 : this.dist;
      target = new THREE.Vector3(p.x, p.y + 1.55, p.z);
      // shoulder offset (to the right of view)
      const rx = -Math.cos(this.yaw), rz = Math.sin(this.yaw);
      this.aimK = damp(this.aimK || 0, this.aiming ? 1 : 0, 10, dt);
      const sh = 0.35 + this.aimK * 0.32;
      target.x += rx * sh; target.z += rz * sh;
      target.y += this.aimK * 0.05;
      this.baseFov = 70 + (p.human.speed > 6 ? 5 : 0) - this.aimK * 20;
      this.shake = Math.max(0, (this.shake || 0) - dt * 1.5);
      if (this.view === 2) dist = 1.2;
      dist = dist + (1.45 - dist) * this.aimK;
      if (p.chute) {
        // skydiving / under canopy: pull back and settle in behind the jumper
        dist = p.chute.open ? 9 : 7; target.y += p.chute.open ? 2.4 : 0.2;
        if (looked) this.autoTimer = 1.4;
        this.autoTimer -= dt;
        if (this.autoTimer <= 0) { this.yaw = dampAngle(this.yaw, p.yaw, p.chute.open ? 2 : 1, dt); this.pitch = damp(this.pitch, p.chute.open ? 0.1 : 0.5, 1.5, dt); }
        this.baseFov = 72;
      }
    }
    this.curDist = damp(this.curDist, dist, 6, dt);
    // Desired position
    const cp = Math.cos(this.pitch), sp = Math.sin(this.pitch);
    const dirX = -Math.sin(this.yaw) * cp, dirY = sp, dirZ = -Math.cos(this.yaw) * cp;
    let d = this.curDist;
    // Collision: shorten if blocked by buildings.
    const t = game.col.raycast(target.x, target.y, target.z, target.x + dirX * d, target.y + dirY * d, target.z + dirZ * d, 0.3);
    d = Math.max(0.6, d * t - (t < 1 ? 0.25 : 0));
    let cx = target.x + dirX * d, cy = target.y + dirY * d, cz = target.z + dirZ * d;
    const gy = game.ground.at(cx, cz, cy + 1) + 0.35;
    if (cy < gy) cy = gy;
    // Smooth
    const k = veh ? 18 : 22;
    this.pos.x = damp(this.pos.x, cx, k, dt); this.pos.y = damp(this.pos.y, cy, k, dt); this.pos.z = damp(this.pos.z, cz, k, dt);
    if (Math.hypot(this.pos.x - cx, this.pos.z - cz) > 30) this.pos.set(cx, cy, cz);
    this.look.copy(target);
    this.cam.position.copy(this.pos);
    if (this.shake > 0) {
      const tt = performance.now() * 0.03;
      this.cam.position.x += Math.sin(tt * 1.3) * this.shake; this.cam.position.y += Math.sin(tt * 1.7) * this.shake;
    }
    this.cam.lookAt(this.look);
    this.fov = damp(this.fov, this.baseFov, 3, dt);
    this.applyFov();
  }
  applyFov() {
    if (Math.abs(this.cam.fov - this.fov) > 0.05) { this.cam.fov = this.fov; this.cam.updateProjectionMatrix(); }
  }
  get forwardYaw() { return this.yaw; }
}
void lerp;
