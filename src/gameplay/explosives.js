// Sticky bombs: N throws one (it sticks to the ground, a wall or a car),
// N again while one is out sets them all off. Bought at the gun shops.
import * as THREE from 'three';
import { bus } from '../core/log.js';

const MAX = 10, GRAV = 16;

export class Explosives {
  constructor(game) {
    this.game = game;
    this.live = [];
    this.geo = new THREE.BoxGeometry(0.22, 0.1, 0.16);
    this.mat = new THREE.MeshStandardMaterial({ color: 0x2f3a2a, roughness: 0.6 });
    this.ledMat = new THREE.MeshBasicMaterial({ color: 0xff2020 });
    this.ledGeo = new THREE.SphereGeometry(0.035, 6, 4);
    bus.on('respawn', () => this.clear());
  }
  get count() { const c = this.game.crime.S; return c.bombs || 0; }
  give(n) { const c = this.game.crime.S; c.bombs = Math.min(MAX, (c.bombs || 0) + n); }

  update(dt) {
    const g = this.game, p = g.player, cr = g.crime;
    if (g.titleMode || !dt) return;
    const onFoot = !p.vehicle && !p.passengerOf && !p.aircraft && !p.chute && !p.inWater;
    if (g.input.pressed('bomb') && !g.ui.panelOpen && !cr.endKind) {
      if (this.live.some((b) => b.stuck || b.t > 0.4)) this.detonate();
      else if (onFoot && this.count > 0) this.throwOne();
      else if (onFoot) g.ui.toast('점착 폭탄이 없어요 (총포상에서 구입)', 'info');
    }
    for (const b of this.live) this.step(b, dt);
  }

  throwOne() {
    const g = this.game, p = g.player, cam = g.camera;
    const d = cam.getWorldDirection(new THREE.Vector3());
    const m = new THREE.Mesh(this.geo, this.mat);
    const led = new THREE.Mesh(this.ledGeo, this.ledMat); led.position.y = 0.07; m.add(led);
    m.castShadow = true;
    const x = p.x + Math.sin(p.yaw) * 0.5, z = p.z + Math.cos(p.yaw) * 0.5, y = p.y + 1.5;
    m.position.set(x, y, z);
    g.scene.add(m);
    const sp = 15;
    this.live.push({ m, led, x, y, z, vx: d.x * sp + p.vx * 0.5, vy: Math.max(d.y, -0.2) * sp + 4.5, vz: d.z * sp + p.vz * 0.5, t: 0, stuck: false, car: null });
    g.crime.S.bombs = this.count - 1;
    p.human.punchT = 0.45;
    g.audio?.sfx('swing');
  }

  step(b, dt) {
    const g = this.game;
    b.t += dt;
    b.led.visible = Math.floor(b.t * 4) % 2 === 0;
    if (b.car) {
      // ride along with the car it is stuck to
      const v = b.car, fx = Math.sin(v.yaw), fz = Math.cos(v.yaw);
      b.x = v.x + fz * b.lx + fx * b.lz; b.z = v.z - fx * b.lx + fz * b.lz; b.y = v.y + b.ly;
      if (v.removed) { b.car = null; b.stuck = true; }
    } else if (!b.stuck) {
      const nx = b.x + b.vx * dt, ny = b.y + b.vy * dt, nz = b.z + b.vz * dt;
      b.vy -= GRAV * dt;
      // cars
      let hitCar = null;
      // test a few points along this frame's flight so a fast throw can't skip over a car
      g.vehicles.near(nx, nz, 6, (v) => {
        if (hitCar || v.removed || v === g.player.vehicle) return;
        const fx = Math.sin(v.yaw), fz = Math.cos(v.yaw);
        for (let k = 1; k <= 3 && !hitCar; k++) {
          const s = k / 3, px = b.x + (nx - b.x) * s, py = b.y + (ny - b.y) * s, pz = b.z + (nz - b.z) * s;
          const dx = px - v.x, dz = pz - v.z;
          const lz = dx * fx + dz * fz, lx = dx * fz - dz * fx;
          if (Math.abs(lz) < v.model.L / 2 + 0.3 && Math.abs(lx) < v.model.W / 2 + 0.3 && py > v.y - 0.2 && py < v.y + v.model.height + 0.3) {
            hitCar = v; b.lx = lx; b.lz = lz; b.ly = Math.max(0.3, Math.min(py - v.y, v.model.height));
          }
        }
      });
      if (hitCar) { b.car = hitCar; b.stuck = true; g.audio?.sfx('bump', { x: nx, z: nz, vol: 0.4 }); }
      else {
        // walls
        const tw = g.col.raycast(b.x, b.y, b.z, nx, ny, nz, 0.05);
        if (tw < 1) { b.x += (nx - b.x) * tw * 0.95; b.y += (ny - b.y) * tw * 0.95; b.z += (nz - b.z) * tw * 0.95; b.stuck = true; }
        else {
          b.x = nx; b.y = ny; b.z = nz;
          const gy = g.ground.at(b.x, b.z, b.y + 1, 0.6);
          if (b.y < gy + 0.05) { b.y = gy + 0.05; b.stuck = true; }
        }
        if (b.stuck) g.audio?.sfx('bump', { x: b.x, z: b.z, vol: 0.3 });
      }
    }
    b.m.position.set(b.x, b.y, b.z);
    if (!b.stuck) b.m.rotation.x += dt * 8;
  }

  detonate() {
    const g = this.game, cr = g.crime;
    for (const b of this.live) {
      g.scene.remove(b.m);
      cr.explode(b.x, b.y, b.z, null);
      if (b.car && !b.car.removed) cr.damageCar(b.car, 2);
      cr.report('explode', b.x, b.z, 0.5);
    }
    this.live.length = 0;
  }

  clear() { for (const b of this.live) this.game.scene.remove(b.m); this.live.length = 0; }
}
