// Parachute: bail out of the helicopter high up, free fall, open the canopy
// (Space, or on its own when low), steer it down and land on the ground or a roof.
import * as THREE from 'three';
import { clamp, damp, dampAngle } from '../utils/math.js';
import { WORLD } from '../world/layout.js';

const G = 9.81;
const AUTO_OPEN = 45; // m above the floor

// Ram-air canopy above a jumper, lines down to the shoulders. Origin at the feet.
export function buildCanopy(color = '#e8452c') {
  const grp = new THREE.Group();
  const c = document.createElement('canvas'); c.width = 256; c.height = 32;
  const x = c.getContext('2d');
  const base = new THREE.Color(color), light = base.clone().lerp(new THREE.Color('#ffffff'), 0.75);
  for (let i = 0; i < 8; i++) {
    x.fillStyle = '#' + (i % 2 ? light : base).getHexString(); x.fillRect(i * 32, 0, 32, 32);
    x.fillStyle = 'rgba(0,0,0,0.25)'; x.fillRect(i * 32, 0, 2, 32);
  }
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
  const mat = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.75, side: THREE.DoubleSide });
  // a shallow arc spanning left to right, 2.8 m deep front to back
  const geo = new THREE.CylinderGeometry(5.2, 5.2, 2.8, 24, 1, true, -0.8, 1.6);
  const canopy = new THREE.Mesh(geo, mat);
  canopy.rotation.x = -Math.PI / 2; canopy.position.y = 2.2; canopy.castShadow = true;
  // close the leading and trailing edges a little so it reads as a wing
  const lines = [];
  for (let i = 0; i <= 6; i++) {
    const a = -0.8 + 1.6 * i / 6, px = Math.sin(a) * 5.2, py = 2.2 + Math.cos(a) * 5.2;
    for (const pz of [1.3, -1.3]) lines.push(px, py, pz, Math.sign(px) * 0.22, 1.95, 0);
  }
  const lg = new THREE.BufferGeometry(); lg.setAttribute('position', new THREE.Float32BufferAttribute(lines, 3));
  const rig = new THREE.LineSegments(lg, new THREE.LineBasicMaterial({ color: 0x2a2a2a, transparent: true, opacity: 0.55 }));
  const wing = new THREE.Group(); wing.add(canopy, rig);
  grp.add(wing);
  grp.userData.wing = wing;
  grp.visible = false;
  return grp;
}

// place the canopy over a jumper; k 0..1 is how far it has opened
export function poseCanopy(m, x, y, z, yaw, roll, k) {
  m.visible = k > 0.02;
  m.position.set(x, y, z);
  m.rotation.set(0, yaw, roll, 'YXZ');
  const w = m.userData.wing, s = 0.25 + 0.75 * k;
  w.scale.set(s, 0.4 + 0.6 * k, s);
}

function floorAt(g, x, z, y) {
  return Math.max(g.ground.at(x, z, y + 0.5, 0.6), g.col.topAt(x, z, y));
}

export function startChute(p, vx, vy, vz) {
  p.chute = { open: false, t: 0, openT: 0 };
  p.vx = vx; p.vy = vy; p.vz = vz; p.grounded = false;
  p.human.state = 'skydive'; p.human.stateT = 0;
}

export function updateChute(p, dt, input, camYaw) {
  const g = p.game, c = p.chute, h = p.human;
  c.t += dt;
  const floor0 = floorAt(g, p.x, p.z, p.y);
  const alt = p.y - floor0;
  const typing = g.ui.panelOpen || g.ui.chatOpen || g.ui.mapOpen;
  if (!c.open && c.t > 0.5 && ((!typing && input.pressed('jump')) || alt < AUTO_OPEN)) {
    c.open = true; c.openT = 0;
    g.audio?.sfx('chute');
  }
  const ix = typing ? 0 : input.moveX, iy = typing ? 0 : input.moveY;
  if (!c.open) {
    // free fall: lean the way you want to drift (camera-relative), W dives
    const fx = Math.sin(camYaw), fz = Math.cos(camYaw), rx = -fz, rz = fx;
    const tx = (fx * iy + rx * ix) * 16, tz = (fz * iy + rz * ix) * 16;
    p.vx = damp(p.vx, tx, 0.7, dt); p.vz = damp(p.vz, tz, 0.7, dt);
    p.vy = Math.max(p.vy - G * dt, iy > 0 ? -60 : -50);
    if (Math.hypot(tx, tz) > 1) p.yaw = dampAngle(p.yaw, Math.atan2(tx, tz), 2.5, dt);
    h.roll = 0;
  } else {
    // canopy glides along its heading: A/D turn, W speeds up and sinks faster, S flares
    c.openT += dt;
    p.yaw -= ix * 1.05 * dt;
    const fwd = 9 + iy * 4, sink = iy > 0 ? -7.5 : iy < 0 ? -3 : -4.6;
    const k = c.openT < 1 ? 1.6 : 2.4;
    p.vx = damp(p.vx, Math.sin(p.yaw) * fwd, k, dt); p.vz = damp(p.vz, Math.cos(p.yaw) * fwd, k, dt);
    p.vy = damp(p.vy, sink, c.openT < 1 ? 2.2 : 3, dt);
    h.roll = damp(h.roll || 0, -ix * 0.28, 3, dt);
  }
  let nx = clamp(p.x + p.vx * dt, WORLD.min + 5, WORLD.max - 5), nz = clamp(p.z + p.vz * dt, WORLD.min + 5, WORLD.max - 5), ny = p.y + p.vy * dt;
  const r = g.col.resolveCircle(nx, nz, 0.45, ny + 0.2, 1.6);
  if (r.hit) {
    const vn = p.vx * r.nx + p.vz * r.nz;
    if (vn < 0) { p.vx -= vn * r.nx; p.vz -= vn * r.nz; }
    nx = r.x; nz = r.z;
  }
  p.x = nx; p.z = nz;
  const floor = floorAt(g, nx, nz, p.y);
  const sea = WORLD.seaLevel;
  const water = floor < sea - 1.1;
  if (water && ny <= sea - 0.9) {
    // splash down: the normal swim code takes over
    p.y = sea - 0.9; p.vy = 0; endChute(p);
    g.audio?.sfx('land', { vol: 0.5 });
  } else if (!water && ny <= floor) {
    p.y = floor;
    const hard = p.vy < -16;
    endChute(p);
    if (hard) {
      // never opened (or opened far too late): a bad landing
      g.audio?.sfx('crash', { vol: 0.6 });
      g.crime?.hurtPlayer(p.vy < -30 ? 1.2 : 0.45);
      p.downT = 2.4;
    } else g.audio?.sfx('land', { vol: 0.5 });
    p.vy = 0; p.vx *= 0.3; p.vz *= 0.3;
  } else p.y = ny;
  h.x = p.x; h.y = p.y; h.z = p.z; h.yaw = p.yaw; h.speed = 0; h.visible = true;
  const st = !p.chute ? h.state : c.open ? 'chute' : 'skydive';
  if (h.state !== st) { h.state = st; h.stateT = 0; } else h.stateT += dt;
  // canopy mesh
  if (!p.canopy) { p.canopy = buildCanopy(g.mp?.myColor || '#e8452c'); g.scene.add(p.canopy); }
  if (p.chute) poseCanopy(p.canopy, p.x, p.y, p.z, p.yaw, (h.roll || 0) * 0.8, c.open ? Math.min(1, c.openT / 0.8) : 0);
  else p.canopy.visible = false;
}

export function endChute(p) {
  p.chute = null; p.grounded = true;
  p.human.roll = 0;
  if (p.canopy) p.canopy.visible = false;
}
