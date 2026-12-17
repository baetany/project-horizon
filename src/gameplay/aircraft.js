// Flyable helicopter. It waits on the helipad at the port; walk up and press F.
// Arcade flight: W/S fly forward/back (the nose dips), A/D turn, Space climbs,
// Shift descends. Land anywhere flat and press F to get out. Hitting a building
// fast or dropping onto the ground hard wrecks it, and it comes back to the pad.
// Friends see the helicopter (and you in it) through the multiplayer state.
import * as THREE from 'three';
import { HELIPADS, WORLD } from '../world/layout.js';
import { clamp, damp, dampAngle } from '../utils/math.js';
import { bus } from '../core/log.js';
import { startChute } from '../player/chute.js';

const G = 9.81;
const TOP = 58;        // m/s forward (about 210 km/h)
const CLIMB = 9;       // m/s
const BODY_R = 2.6;    // collision radius against buildings

// Civilian helicopter. Origin at the bottom of the skids, nose along +Z.
export function buildHeliMesh(paint = 0xf2f3f5, stripe = 0x1f6fd6) {
  const grp = new THREE.Group();
  const body = new THREE.MeshStandardMaterial({ color: paint, roughness: 0.3, metalness: 0.35 });
  const band = new THREE.MeshStandardMaterial({ color: stripe, roughness: 0.35, metalness: 0.3 });
  const dark = new THREE.MeshStandardMaterial({ color: 0x1b1d21, roughness: 0.6, metalness: 0.4 });
  const glass = new THREE.MeshStandardMaterial({ color: 0x0b1118, roughness: 0.05, metalness: 0.9 });
  const add = (geo, mat, x, y, z, rx = 0, ry = 0, rz = 0) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y + 1.25, z); m.rotation.set(rx, ry, rz); m.castShadow = true; grp.add(m); return m; };
  add(new THREE.SphereGeometry(1, 18, 14), body, 0, 0, 0.3).scale.set(1.15, 1.05, 2.0);
  add(new THREE.SphereGeometry(0.92, 16, 12), glass, 0, 0.2, 1.3).scale.set(1.0, 0.78, 0.92);
  add(new THREE.SphereGeometry(1.01, 18, 6, 0, Math.PI * 2, Math.PI * 0.55, Math.PI * 0.12), band, 0, 0, 0.3).scale.set(1.15, 1.05, 2.0);
  add(new THREE.CylinderGeometry(0.17, 0.32, 5.4, 10), body, 0, 0.25, -3.6, Math.PI / 2);
  add(new THREE.BoxGeometry(0.08, 1.15, 0.75), band, 0, 0.78, -6.1);
  add(new THREE.BoxGeometry(1.3, 0.06, 0.4), band, 0, 0.3, -5.6);
  add(new THREE.CylinderGeometry(0.22, 0.3, 0.5, 10), dark, 0, 1.0, 0.2);
  for (const s of [1, -1]) {
    add(new THREE.CylinderGeometry(0.055, 0.055, 3.0, 8), dark, s * 0.95, -1.2, 0.2, Math.PI / 2);
    add(new THREE.CylinderGeometry(0.04, 0.04, 0.75, 6), dark, s * 0.8, -0.85, 0.9, 0, 0, s * 0.35);
    add(new THREE.CylinderGeometry(0.04, 0.04, 0.75, 6), dark, s * 0.8, -0.85, -0.5, 0, 0, s * 0.35);
  }
  const bladeMat = new THREE.MeshStandardMaterial({ color: 0x222222, roughness: 0.6, transparent: true, opacity: 0.9 });
  const rotor = new THREE.Group(); rotor.position.set(0, 2.45, 0.2); grp.add(rotor);
  for (const a of [0, Math.PI / 2]) { const b = new THREE.Mesh(new THREE.BoxGeometry(10.8, 0.04, 0.3), bladeMat); b.rotation.y = a; b.castShadow = true; rotor.add(b); }
  // motion-blur disc shown when the rotor is at speed
  const disc = new THREE.Mesh(new THREE.CircleGeometry(5.4, 32), new THREE.MeshBasicMaterial({ color: 0x111111, transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide }));
  disc.rotation.x = -Math.PI / 2; rotor.add(disc);
  const tail = new THREE.Mesh(new THREE.BoxGeometry(0.05, 1.7, 0.18), bladeMat); tail.position.set(0.22, 1.65, -6.2); grp.add(tail);
  const beacon = new THREE.Mesh(new THREE.SphereGeometry(0.09, 8, 6), new THREE.MeshBasicMaterial({ color: 0xff2020 })); beacon.position.set(0, 0.2, -1.5); grp.add(beacon);
  grp.userData = { rotor, disc, tail, beacon };
  return grp;
}

// spin the blades and blink the beacon; spin 0..1
export function animateHeli(mesh, spin, dt, t) {
  const u = mesh.userData;
  u.rotor.rotation.y += dt * 40 * spin;
  u.tail.rotation.x += dt * 55 * spin;
  u.disc.material.opacity = clamp((spin - 0.5) * 0.5, 0, 0.18);
  u.rotor.children[0].visible = u.rotor.children[1].visible = spin < 0.92;
  u.beacon.visible = Math.floor(t * 1.6) % 2 === 0;
}

export class AircraftSystem {
  constructor(game) {
    this.game = game;
    this.pad = HELIPADS[0];
    this.mesh = buildHeliMesh();
    game.scene.add(this.mesh);
    this.hud = document.createElement('div');
    this.hud.id = 'airHud'; this.hud.hidden = true;
    document.getElementById('hud')?.appendChild(this.hud);
    this.buildPads();
    this.reset();
    game.city.pois.helipad = { x: this.pad.x, z: this.pad.z, icon: 'heli', label: '노바 에어 헬기장', text: () => null };
  }

  buildPads() {
    const c = document.createElement('canvas'); c.width = c.height = 256;
    const x = c.getContext('2d');
    x.fillStyle = '#4a4f57'; x.beginPath(); x.arc(128, 128, 126, 0, Math.PI * 2); x.fill();
    x.strokeStyle = '#f2c230'; x.lineWidth = 10; x.beginPath(); x.arc(128, 128, 112, 0, Math.PI * 2); x.stroke();
    x.fillStyle = '#f5f5f2'; x.font = '900 150px Outfit, Arial, sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText('H', 128, 136);
    const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4;
    const mat = new THREE.MeshStandardMaterial({ map: tex, transparent: true, roughness: 0.8, polygonOffset: true, polygonOffsetFactor: -2 });
    for (const p of HELIPADS) {
      const m = new THREE.Mesh(new THREE.CircleGeometry(9, 40), mat);
      m.rotation.set(-Math.PI / 2, 0, p.yaw); m.position.set(p.x, this.game.ground.at(p.x, p.z, 999) + 0.03, p.z);
      m.receiveShadow = true; this.game.scene.add(m);
    }
  }

  // park the helicopter on the pad, rotor stopped
  reset() {
    const p = this.pad, g = this.game;
    this.h = { x: p.x, z: p.z, y: g.ground.at(p.x, p.z, 999), vx: 0, vy: 0, vz: 0, yaw: p.yaw, pitch: 0, roll: 0, spin: 0, landed: true, wreck: 0, model: { length: 10, height: 3.4, ko: '헬기' }, speed: 0, speedSigned: 0 };
    this.place();
  }

  place() {
    const h = this.h;
    this.mesh.position.set(h.x, h.y, h.z);
    this.mesh.rotation.set(h.pitch, h.yaw, h.roll, 'YXZ');
  }

  // what the skids would touch below (x, z): terrain, piers, building roofs;
  // over the sea it holds a hover height above the waves
  groundAt(x, z, y) {
    const g = this.game;
    const t = g.ground.at(x, z, y + 1.5, 3);
    this.overWater = t < WORLD.seaLevel;
    let gy = this.overWater ? WORLD.seaLevel + 1.4 : t;
    g.col.query(x - 0.5, z - 0.5, x + 0.5, z + 0.5, (c, isRect) => {
      if (c.y1 > y + 1.5 || c.y1 <= gy || c.breakable) return;
      if (isRect ? x >= c.x0 && x <= c.x1 && z >= c.z0 && z <= c.z1 : Math.hypot(x - c.x, z - c.z) < c.r) gy = c.y1;
    });
    return gy;
  }

  update(dt) {
    const g = this.game, p = g.player, h = this.h;
    if (g.titleMode || !dt) return;
    const flying = p.aircraft === h;
    if (h.wreck > 0) {
      h.wreck -= dt;
      if (h.wreck <= 0) { this.reset(); this.mesh.visible = true; }
      this.hud.hidden = true; this.nearBoard = false;
      return;
    }
    if (!flying) {
      h.spin = damp(h.spin, 0, 0.6, dt);
      this.settle(dt);
      // board: on foot, close to the helicopter
      this.nearBoard = false;
      if (!p.vehicle && !p.passengerOf && !p.chute && !h.pilotless && !g.ui.panelOpen && !g.ui.mapOpen && !(p.downT > 0) && !g.crime?.endKind) {
        const d = Math.hypot(p.x - h.x, p.z - h.z);
        if (d < 5.5 && Math.abs(p.y - h.y) < 2.5) {
          this.nearBoard = true;
          g.ui.prompt('enter', '헬기 타기', 2);
          if (g.input.pressed('enter')) this.board();
        }
      }
      // left far away: fly it back to the pad
      this.idleT = (this.idleT || 0) + dt;
      if (this.idleT > 5) {
        this.idleT = 0;
        const far = Math.hypot(p.x - h.x, p.z - h.z) > 400 && Math.hypot(h.x - this.pad.x, h.z - this.pad.z) > 30;
        if (far) this.reset();
      }
    } else this.fly(dt);
    animateHeli(this.mesh, h.spin, g.realDt || dt, g.time);
    this.place();
    this.sound(dt);
    this.hudUpdate(flying);
  }

  settle(dt) {
    const g = this.game, h = this.h;
    const gy = this.groundAt(h.x, h.z, h.y);
    if (h.pilotless && h.y > gy + 0.3) {
      // nobody at the controls: it keeps drifting, spins out and drops
      h.vy -= G * 0.7 * dt;
      h.vx = damp(h.vx, 0, 0.25, dt); h.vz = damp(h.vz, 0, 0.25, dt);
      h.yaw += dt * (0.4 + h.spin * 1.4); h.roll = damp(h.roll, 0.6, 0.4, dt); h.pitch = damp(h.pitch, 0.35, 0.5, dt);
      const nx = h.x + h.vx * dt, nz = h.z + h.vz * dt, ny = h.y + h.vy * dt;
      if (g.col.resolveCircle(nx, nz, BODY_R, ny + 0.3, 2.8, true).hit) { h.x = nx; h.z = nz; return this.crash(); }
      h.x = nx; h.z = nz;
      const gy2 = this.groundAt(nx, nz, ny);
      if (ny <= gy2) { h.y = gy2; return this.crash(); }
      h.y = ny; h.landed = false;
      return;
    }
    if (h.y > gy + 0.05) { h.vy -= G * dt; h.y = Math.max(gy, h.y + h.vy * dt); } else { h.y = gy; h.vy = 0; }
    h.landed = h.y - gy < 0.3;
    h.vx = damp(h.vx, 0, 2, dt); h.vz = damp(h.vz, 0, 2, dt);
    h.x += h.vx * dt; h.z += h.vz * dt;
    h.pitch = damp(h.pitch, 0, 3, dt); h.roll = damp(h.roll, 0, 3, dt);
  }

  board() {
    const g = this.game, p = g.player, h = this.h;
    if (p.vehicle || p.passengerOf || h.wreck > 0) return false;
    p.aircraft = h;
    g.camRig.setMode?.('car');
    g.audio?.sfx('door');
    if (!g.state.heliTip) {
      g.state.heliTip = true;
      g.ui.subtitle('W, S 앞뒤로  ·  A, D 방향 돌리기  ·  Space 올라가기  ·  Shift 내려가기  ·  땅에 내려앉은 뒤 F로 내리기', 7);
    }
    bus.emit('enterAircraft', h);
  }

  exit(force = false) {
    const g = this.game, p = g.player, h = this.h;
    const gy = this.groundAt(h.x, h.z, h.y);
    if (!force && h.y - gy > 14 && h.spin > 0.85) return this.bail();
    if (!force && this.overWater) { g.ui.toast('물 위에서는 내릴 수 없어요. 땅이나 옥상에 내려앉아 주세요', 'warn'); return false; }
    if (!force && (h.y - gy > 0.6 || Math.hypot(h.vx, h.vz) > 4)) { g.ui.toast('땅에 내려앉거나, 14m보다 높이 올라가서 낙하산으로 뛰어내리세요', 'warn'); return false; }
    p.aircraft = null;
    // step out on the left side, onto whatever the helicopter stands on (a roof too)
    const lx = Math.cos(h.yaw), lz = -Math.sin(h.yaw);
    const ex = h.x + lx * 2.6, ez = h.z + lz * 2.6;
    p.place(ex, ez, h.yaw + Math.PI / 2);
    const floor = this.groundAt(ex, ez, h.y + 0.5);
    if (!force && Math.abs(floor - h.y) < 1.2) p.y = floor;
    else if (!force) { p.x = h.x; p.z = h.z; p.y = h.y; }
    g.camRig.setMode?.('foot');
    g.audio?.sfx('door');
    return true;
  }

  fly(dt) {
    const g = this.game, p = g.player, h = this.h, inp = g.input;
    this.nearBoard = false;
    const typing = g.ui.panelOpen || g.ui.chatOpen || g.ui.mapOpen;
    const fwd = typing ? 0 : inp.moveY, turn = typing ? 0 : inp.moveX;
    const up = !typing && inp.isDown('jump') ? 1 : 0, down = !typing && inp.isDown('sprint') ? 1 : 0;
    h.spin = Math.min(1, h.spin + dt * 0.4);
    const lift = h.spin > 0.85;
    const gy = this.groundAt(h.x, h.z, h.y);
    const onGround = h.y - gy < 0.15;
    const fx = Math.sin(h.yaw), fz = Math.cos(h.yaw);
    let vF = h.vx * fx + h.vz * fz, vR = h.vx * -fz + h.vz * fx;
    if (lift && !(onGround && up === 0)) {
      vF = damp(vF, fwd * (fwd > 0 ? TOP : TOP * 0.35), 0.7, dt);
      vR = damp(vR, 0, 1.4, dt);
      h.yaw -= turn * (1.25 - Math.min(0.5, Math.abs(vF) / TOP * 0.5)) * dt;
      h.vy = damp(h.vy, (up - down) * CLIMB, 2.4, dt);
    } else {
      vF = damp(vF, 0, onGround ? 4 : 0.2, dt); vR = damp(vR, 0, onGround ? 4 : 0.2, dt);
      h.vy = onGround ? Math.max(0, h.vy) : h.vy - G * dt;
    }
    h.vx = fx * vF - fz * vR; h.vz = fz * vF + fx * vR;
    // attitude: nose dips with forward speed, banks into turns
    h.pitch = damp(h.pitch, clamp(vF / TOP * 0.32 + fwd * 0.06, -0.2, 0.38), 3, dt);
    h.roll = damp(h.roll, onGround ? 0 : -turn * clamp(Math.abs(vF) / 20, 0.15, 1) * 0.32, 3, dt);
    // move and collide
    let nx = h.x + h.vx * dt, nz = h.z + h.vz * dt, ny = h.y + h.vy * dt;
    nx = clamp(nx, WORLD.min + 20, WORLD.max - 20); nz = clamp(nz, WORLD.min + 20, WORLD.max - 20); ny = Math.min(ny, 650);
    const r = g.col.resolveCircle(nx, nz, BODY_R, ny + 0.3, 2.8, true);
    if (r.hit) {
      const sp = Math.hypot(h.vx, h.vz);
      if (sp > 17) return this.crash();
      const vn = h.vx * r.nx + h.vz * r.nz;
      if (vn < 0) { h.vx -= vn * r.nx * 1.4; h.vz -= vn * r.nz * 1.4; }
      if (sp > 5) { g.audio?.sfx('crash', { vol: 0.5, x: nx, z: nz }); g.camRig.shake = Math.max(g.camRig.shake || 0, 0.15); }
      nx = r.x; nz = r.z;
    }
    const gy2 = this.groundAt(nx, nz, ny);
    if (ny <= gy2) {
      if (h.vy < -10) { h.x = nx; h.z = nz; h.y = gy2; return this.crash(); }
      if (h.vy < -4) g.audio?.sfx('land', { vol: 0.6 });
      ny = gy2; h.vy = Math.max(0, h.vy);
    }
    h.x = nx; h.y = ny; h.z = nz;
    h.speed = Math.hypot(h.vx, h.vz); h.speedSigned = vF;
    h.landed = ny - gy2 < 0.3 && h.speed < 3;
    if (h.landed && h.speed < 3 && !typing) g.ui.prompt('enter', '헬기에서 내리기', 1);
    // the player rides along (hidden); keeps minimap, wanted level and friends in step
    p.x = h.x; p.y = h.y; p.z = h.z; p.yaw = h.yaw; p.vx = h.vx; p.vz = h.vz;
    if (inp.pressed('enter')) this.exit();
  }

  // jump out with a parachute; the empty helicopter goes down on its own
  bail() {
    const g = this.game, p = g.player, h = this.h;
    p.aircraft = null;
    const lx = Math.cos(h.yaw), lz = -Math.sin(h.yaw);
    p.x = h.x + lx * 2.4; p.z = h.z + lz * 2.4; p.y = h.y + 0.2; p.yaw = h.yaw;
    startChute(p, h.vx * 0.8 + lx * 2, Math.min(0, h.vy), h.vz * 0.8 + lz * 2);
    h.pilotless = true; h.landed = false;
    g.camRig.setMode?.('foot');
    g.audio?.sfx('door');
    if (!g.state.chuteTip) {
      g.state.chuteTip = true;
      g.ui.subtitle('Space로 낙하산 펴기 (낮아지면 저절로 펴져요)  ·  펴진 뒤 A D 방향, W 빠르게, S 천천히', 7);
    }
    return true;
  }

  crash() {
    const g = this.game, p = g.player, h = this.h;
    const wasIn = p.aircraft === h;
    this.crashes = (this.crashes || 0) + 1;
    if (wasIn) {
      // thrown clear back along the way we came (away from the wall)
      const sp = Math.hypot(h.vx, h.vz);
      const bx = sp > 1 ? -h.vx / sp : Math.cos(h.yaw), bz = sp > 1 ? -h.vz / sp : -Math.sin(h.yaw);
      this.exit(true);
      const r = g.col.resolveCircle(h.x + bx * 7, h.z + bz * 7, 0.5, g.ground.at(h.x, h.z, 999) + 0.3, 1.6);
      p.place(r.x, r.z, Math.atan2(-bx, -bz));
      p.downT = 2.4;
    }
    g.crime?.explode(h.x, h.y + 1, h.z);
    if (wasIn) g.crime?.hurtPlayer(0.3);
    this.mesh.visible = false;
    this.hud.hidden = true;
    h.wreck = 12; h.spin = 0; h.vx = h.vz = h.vy = 0;
  }

  sound(dt) {
    const g = this.game, h = this.h;
    if (!g.audio?.ok || h.spin < 0.05) return;
    const cp = g.camera.position, d = Math.hypot(h.x - cp.x, h.y - cp.y, h.z - cp.z);
    this.thudT = (this.thudT || 0) - dt;
    if (g.audio.heli(h.x, h.z, d, h.spin)) return;
    if (this.thudT <= 0 && d < 300) { this.thudT = 0.16 - h.spin * 0.08; g.audio.burst(0.06, 170, 0.3 * h.spin * clamp(1 - d / 300, 0, 1)); }
  }

  hudUpdate(flying) {
    const el = this.hud;
    el.hidden = !flying;
    if (!flying) return;
    const h = this.h, alt = Math.max(0, h.y - this.groundAt(h.x, h.z, h.y));
    const txt = h.spin < 0.85 ? `로터 회전 중 ${Math.round(h.spin / 0.85 * 100)}%` : `고도 ${Math.round(alt)}m  ·  ${Math.round(h.speed * 3.6)} km/h`;
    if (el.textContent !== txt) el.textContent = txt;
  }

  // state for friends
  netState() {
    const h = this.h;
    const r = (v) => Math.round(v * 100) / 100;
    return { x: r(h.x), y: r(h.y), z: r(h.z), yaw: r(h.yaw), pi: r(h.pitch), ro: r(h.roll), sp: r(h.spin) };
  }
}
