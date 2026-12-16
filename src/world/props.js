// Street furniture and vegetation, rendered with instancing. Only props near
// the camera are uploaded to the GPU (refreshed a few times per second), so
// the city can hold tens of thousands of trees and lamps cheaply.
import * as THREE from 'three';
import { GeometryBuilder, hexToRgb } from '../utils/geom.js';
import { U, glowTexture } from '../core/materials.js';
import { rng } from '../utils/math.js';
import { foliageTexture, canopy, frond, quadV } from './foliage.js';

const C3 = (h) => hexToRgb(h);
const T = [1, 0, 0, 0];      // tintable by instance color
const E = [0, 1, 0, 0];      // emissive lamp part (night)
const TE = [1, 1, 0, 0];
const M = new THREE.Matrix4();
const mk = (x, y, z, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1) => {
  const m = new THREE.Matrix4();
  m.compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)), new THREE.Vector3(sx, sy, sz));
  return m;
};

function blob(b, x, y, z, r, color, win, seed = 1, sc = null) {
  const geo = new THREE.IcosahedronGeometry(r, 1);
  const p = geo.attributes.position;
  const R = rng(seed);
  const [sx, sy, sz] = sc || [1, 0.85, 1];
  for (let i = 0; i < p.count; i++) {
    const k = 0.82 + R() * 0.3;
    p.setXYZ(i, p.getX(i) * k * sx, p.getY(i) * k * sy, p.getZ(i) * k * sz);
  }
  b.addGeometry(geo, mk(x, y, z), color, win);
  geo.dispose();
}
function cyl(b, x, y, z, r0, r1, h, seg, color, win, rx = 0, rz = 0) {
  const geo = new THREE.CylinderGeometry(r1, r0, h, seg, 1);
  geo.translate(0, h / 2, 0);
  b.addGeometry(geo, mk(x, y, z, rx, 0, rz), color, win);
  geo.dispose();
}
function branch(b, a, c, r0, r1, color) {
  const d = new THREE.Vector3(c[0] - a[0], c[1] - a[1], c[2] - a[2]);
  const len = d.length();
  const geo = new THREE.CylinderGeometry(r1, r0, len, 5, 1);
  geo.translate(0, len / 2, 0);
  const m = new THREE.Matrix4().compose(new THREE.Vector3(a[0], a[1], a[2]), new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize()), new THREE.Vector3(1, 1, 1));
  b.addGeometry(geo, m, color);
  geo.dispose();
}
function cone(b, x, y, z, r, h, seg, color, win) {
  const geo = new THREE.ConeGeometry(r, h, seg, 1);
  geo.translate(0, h / 2, 0);
  b.addGeometry(geo, mk(x, y, z), color, win);
  geo.dispose();
}
function box(b, x0, y0, z0, x1, y1, z1, color, win) {
  const geo = new THREE.BoxGeometry(x1 - x0, y1 - y0, z1 - z0);
  b.addGeometry(geo, mk((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2), color, win);
  geo.dispose();
}

// Prop geometry definitions (local origin at ground, front = +Z).
const DEFS = {
  tree: { radius: 520, double: true, leaf: true, build(b) {
    const bark = C3('#6a5444');
    cyl(b, 0, 0, 0, 0.32, 0.2, 3.1, 7, bark);
    branch(b, [0, 2.4, 0], [1.4, 4.4, 0.5], 0.14, 0.06, bark);
    branch(b, [0, 2.7, 0], [-1.3, 4.6, -0.6], 0.13, 0.05, bark);
    branch(b, [0, 2.9, 0], [0.3, 5.2, -1.1], 0.12, 0.05, bark);
    branch(b, [0, 2.2, 0], [-0.6, 3.6, 1.3], 0.1, 0.04, bark);
    blob(b, 0.1, 4.95, 0, 1.75, C3('#36602a'), T, 1, [1.2, 0.9, 1.15]);
    canopy(b, { cx: 0.1, cy: 5.0, cz: 0, rx: 2.9, ry: 2.25, rz: 2.75, cards: 62, size: [1.5, 2.2], seed: 3, inner: 0.7, color: [0.5, 0.78, 0.34] });
    canopy(b, { cx: 1.3, cy: 4.1, cz: 0.7, rx: 1.5, ry: 1.2, rz: 1.4, cards: 12, size: [1.3, 1.8], seed: 8, inner: 0.7, color: [0.47, 0.75, 0.33] });
  } },
  pine: { radius: 650, double: true, leaf: true, build(b) {
    cyl(b, 0, 0, 0, 0.3, 0.07, 8.4, 6, C3('#5a4636'));
    cone(b, 0, 1.3, 0, 1.35, 6.9, 7, C3('#2b4a31'), T);
    const R = rng(21), col = [0.27, 0.47, 0.31], tiers = 12;
    for (let k = 0; k < tiers; k++) {
      const y = 1.25 + k * 0.58, rad = 2.65 * (1 - k / (tiers + 0.8)) + 0.3, n = 11 - (k >> 1);
      for (let i = 0; i < n; i++) {
        const a = (i / n) * Math.PI * 2 + k * 0.7 + R() * 0.35, dx = Math.cos(a), dz = Math.sin(a);
        const w = 0.5 + rad * 0.34, ox = -dz * w, oz = dx * w;
        const P0 = [dx * 0.12, y + 0.3, dz * 0.12], P1 = [dx * rad, y - 0.3 - rad * 0.14, dz * rad];
        const P = [[P0[0] + ox * 0.45, P0[1], P0[2] + oz * 0.45], [P1[0] + ox, P1[1], P1[2] + oz], [P1[0] - ox, P1[1], P1[2] - oz], [P0[0] - ox * 0.45, P0[1], P0[2] - oz * 0.45]];
        const nUp = [dx * 0.6, 0.8, dz * 0.6];
        const sh = (0.72 + 0.28 * (k / tiers)) * (0.9 + R() * 0.2);
        const C = [0, 1, 2, 3].map((j) => { const f = sh * (j === 1 || j === 2 ? 1.12 : 0.78); return [col[0] * f, col[1] * f, col[2] * f]; });
        quadV(b, P, [nUp, nUp, nUp, nUp], C, [[0.0625, 0.5], [0.12, 1], [0.505, 1], [0.5625, 0.5]], [[1, 0, 0.1, 0], [1, 0, 0.6, 0], [1, 0, 0.6, 0], [1, 0, 0.1, 0]]);
      }
    }
    cone(b, 0, 7.6, 0, 0.32, 1.3, 6, C3('#2f5235'), T);
  } },
  palm: { radius: 560, double: true, leaf: true, build(b) {
    // ringed, gently curving trunk with a flared base
    const segs = 12; let x = 0, y = 0;
    for (let i = 0; i < segs; i++) {
      const lean = 0.035 + i * 0.016, h = 0.84;
      const r0 = i === 0 ? 0.36 : 0.255 - i * 0.008, r1 = 0.25 - (i + 1) * 0.008;
      cyl(b, x, y, 0, r0, r1, h, 9, C3(i % 2 ? '#8d7a60' : '#a08a6a'), null, 0, -lean);
      cyl(b, x + Math.sin(lean) * h * 0.92, y + Math.cos(lean) * h * 0.92, 0, r1 + 0.03, r1 + 0.012, 0.1, 9, C3('#6e5f4a'), null, 0, -lean);
      x += Math.sin(lean) * h; y += Math.cos(lean) * h * 0.995;
    }
    const top = [x, y + 0.15, 0];
    cyl(b, x, y - 0.55, 0, 0.27, 0.22, 0.75, 9, C3('#6f7442'), null, 0, -0.2);
    blob(b, x, y + 0.1, 0, 0.42, C3('#5b5a32'), T, 9);
    for (let i = 0; i < 5; i++) { const a = i * 1.3; blob(b, x + Math.cos(a) * 0.32, y - 0.15 - (i % 2) * 0.12, Math.sin(a) * 0.32, 0.15, C3('#6a4a22'), null, 20 + i); }
    const R = rng(13), nF = 13;
    for (let f = 0; f < nF; f++) {
      const a = (f / nF) * Math.PI * 2 + R() * 0.3, up = f % 3 === 0;
      frond(b, top, a, { len: 3.9 + R() * 0.9, width: 0.62 + R() * 0.12, lift: up ? 0.75 : 0.42, droop: up ? 1.15 : 1.05 + R() * 0.25, fold: 0.42, color: [0.44 + R() * 0.06, 0.7, 0.3], tint: true });
    }
    for (let f = 0; f < 4; f++) {
      const a = f * 1.7 + 0.4;
      frond(b, [top[0], top[1] - 0.35, 0], a, { len: 3.0, width: 0.5, lift: -0.25, droop: 0.85, fold: 0.5, color: [0.95, 0.72, 0.42], tint: false, sway: 0.5 });
    }
  } },
  bush: { radius: 220, double: true, leaf: true, build(b) {
    blob(b, 0, 0.55, 0, 0.72, C3('#33592a'), T, 5, [1.3, 0.85, 1.25]);
    canopy(b, { cx: 0, cy: 0.62, cz: 0, rx: 1.15, ry: 0.72, rz: 1.1, cards: 20, size: [0.8, 1.2], seed: 6, span: 0.78, inner: 0.7, color: [0.48, 0.74, 0.34] });
  } },
  lamp: { radius: 340, build(b) {
    const c = C3('#3a3f45');
    cyl(b, 0, 0, 0, 0.13, 0.09, 7.2, 8, c);
    box(b, -0.06, 7.0, 0, 0.06, 7.12, 2.2, c);
    box(b, -0.25, 6.85, 1.8, 0.25, 7.05, 2.6, c);
    box(b, -0.2, 6.8, 1.85, 0.2, 6.86, 2.55, C3('#fff3d0'), E);
  } },
  lampDouble: { radius: 420, build(b) {
    const c = C3('#7c8288');
    cyl(b, 0, 0, 0, 0.2, 0.14, 10.5, 8, c);
    for (const s of [-1, 1]) {
      box(b, s > 0 ? 0 : -3, 10.3, -0.06, s > 0 ? 3 : 0, 10.42, 0.06, c);
      box(b, s * 2.6 - 0.45, 10.1, -0.22, s * 2.6 + 0.45, 10.32, 0.22, c);
      box(b, s * 2.6 - 0.4, 10.05, -0.18, s * 2.6 + 0.4, 10.1, 0.18, C3('#fff3d0'), E);
    }
    box(b, -0.4, 0, -0.4, 0.4, 0.8, 0.4, C3('#c8c6c0'));
  } },
  signal: { radius: 280, build(b) {
    const c = C3('#2b2f33');
    cyl(b, 0, 0, 0, 0.16, 0.12, 6.0, 8, c);
    box(b, -7.5, 5.7, -0.08, 0, 5.86, 0.08, c); // arm along -X (scaled by reach)
    box(b, -5.6, 4.4, -0.25, -5.0, 5.7, 0.25, C3('#1a1c1f'));
    box(b, -0.25, 2.6, 0.12, 0.25, 3.9, 0.6, C3('#1a1c1f'));
    // street name plate
    box(b, -3.4, 5.9, -0.03, -1.4, 6.3, 0.03, C3('#2f7a46'));
  } },
  stopSign: { radius: 160, build(b) {
    cyl(b, 0, 0, 0, 0.05, 0.05, 2.4, 6, C3('#9a9a9a'));
    const geo = new THREE.CylinderGeometry(0.42, 0.42, 0.04, 8); geo.rotateX(Math.PI / 2); geo.rotateZ(Math.PI / 8);
    b.addGeometry(geo, mk(0, 2.35, 0.06), C3('#c8202a')); geo.dispose();
  } },
  bench: { radius: 140, build(b) {
    const w = C3('#8a5a3a'), m = C3('#2b2f33');
    box(b, -0.9, 0.42, -0.22, 0.9, 0.48, 0.22, w); box(b, -0.9, 0.5, -0.3, 0.9, 0.9, -0.24, w);
    box(b, -0.8, 0, -0.2, -0.72, 0.42, 0.2, m); box(b, 0.72, 0, -0.2, 0.8, 0.42, 0.2, m);
  } },
  umbrella: { radius: 260, double: true, build(b) {
    cyl(b, 0, 0, 0, 0.04, 0.04, 2.4, 5, C3('#f2f2ee'));
    const geo = new THREE.ConeGeometry(1.5, 0.6, 10, 1, true); geo.translate(0, 2.3, 0);
    b.addGeometry(geo, null, [1, 1, 1], T); geo.dispose();
    box(b, -0.35, 0, 0.6, 0.35, 0.12, 2.4, [1, 1, 1], T); // towel
    box(b, 0.55, 0.0, -1.0, 1.15, 0.35, 0.9, C3('#f2f2ee')); // lounge chair
  } },
  cafeUmbrella: { radius: 180, double: true, build(b) {
    cyl(b, 0, 0, 0, 0.04, 0.04, 2.5, 5, C3('#e8e8e2'));
    const geo = new THREE.ConeGeometry(1.7, 0.5, 4, 1, true); geo.rotateY(Math.PI / 4); geo.translate(0, 2.45, 0);
    b.addGeometry(geo, null, [1, 1, 1], T); geo.dispose();
    cyl(b, 0, 0, 0, 0.45, 0.45, 0.75, 10, C3('#2b2f33'));
    for (const [dx, dz] of [[0.9, 0], [-0.9, 0]]) box(b, dx - 0.22, 0, dz - 0.22, dx + 0.22, 0.48, dz + 0.22, C3('#3a3f45'));
  } },
  container: { radius: 460, build(b) {
    box(b, -3.0, 0, -1.2, 3.0, 2.55, 1.2, [1, 1, 1], T);
    for (let x = -2.7; x <= 2.7; x += 0.45) box(b, x - 0.05, 0.05, -1.25, x + 0.05, 2.5, 1.25, [0.85, 0.85, 0.85], T);
  } },
  telescope: { radius: 120, build(b) {
    cyl(b, 0, 0, 0, 0.08, 0.08, 1.1, 6, C3('#555'));
    const geo = new THREE.CylinderGeometry(0.12, 0.16, 0.8, 8); geo.rotateX(1.2);
    b.addGeometry(geo, mk(0, 1.25, 0.1), C3('#3a6ab0')); geo.dispose();
  } },
  rock: { radius: 320, build(b) { blob(b, 0, 0.3, 0, 1.1, C3('#8a857c'), T, 11); } },
  hydrant: { radius: 100, build(b) { cyl(b, 0, 0, 0, 0.16, 0.14, 0.75, 8, C3('#d23a2a')); cyl(b, 0, 0.75, 0, 0.12, 0.05, 0.15, 8, C3('#d23a2a')); } },
};

// Per-type instance tint palettes (instance color).
const TINTS = {
  tree: ['#ffffff', '#c9e0a0', '#a8c890', '#e0e8a0'], pine: ['#ffffff', '#c0d8b0', '#a0c0a0', '#d0e0c0'],
  palm: ['#ffffff', '#e0f0c0', '#c8e0a8', '#f0f0d0'], bush: ['#ffffff', '#c8e0a0', '#a8c890', '#d8e8b0'],
  umbrella: ['#2f6fd6', '#f5f5f0'], cafeUmbrella: ['#2fb07a', '#e8417a', '#f2c230', '#2e7fd6'],
  container: ['#c8452f', '#2e6fb0', '#e8a23a', '#3a8a5a', '#8a8a92', '#b04a8a'], rock: ['#ffffff', '#d8d0c0', '#b8b0a8', '#f0e8e0'],
};

function propMat(double, leaf) {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: leaf ? 0.9 : 0.82, side: double ? THREE.DoubleSide : THREE.FrontSide });
  if (leaf) { m.map = foliageTexture(); m.alphaTest = 0.42; }
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uNight = U.uNight;
    sh.uniforms.uTime = U.uTime;
    sh.uniforms.uWet = U.uWet;
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec4 aWin; varying float vEmis; varying float vFol; uniform float uTime; uniform float uWet;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        vFol = step(0.001, aWin.z);
        if (aWin.z > 0.0) {
          vec2 ip = vec2(0.0);
          #ifdef USE_INSTANCING
            ip = vec2(instanceMatrix[3].x, instanceMatrix[3].z);
          #endif
          float ph = dot(ip, vec2(0.131, 0.173));
          float amp = aWin.z * (0.035 + uWet * 0.06) * (0.4 + position.y * 0.12);
          transformed.x += (sin(uTime * 1.7 + ph + position.z * 0.5) + 0.5 * sin(uTime * 3.9 + ph * 2.0)) * amp;
          transformed.z += cos(uTime * 1.3 + ph * 1.3 + position.x * 0.5) * amp * 0.8;
          transformed.y += sin(uTime * 2.3 + ph + position.x) * amp * 0.3;
        }`)
      .replace('#include <color_vertex>', `
        vColor = vec4(1.0);
        #ifdef USE_COLOR
          vColor.rgb = color.rgb;
        #endif
        #ifdef USE_INSTANCING_COLOR
          vColor.rgb *= mix(vec3(1.0), instanceColor.rgb, aWin.x);
        #endif
        vEmis = aWin.y;`);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform float uNight; varying float vEmis; varying float vFol;')
      .replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\n if (vFol > 0.5) normal = normalize(vNormal);')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n totalEmissiveRadiance += vec3(1.0, 0.82, 0.55) * vEmis * (0.15 + uNight * 5.0);\n totalEmissiveRadiance += diffuseColor.rgb * vFol * 0.05 * (1.0 - uNight * 0.8);');
  };
  return m;
}

export class PropSystem {
  constructor(scene, props, quality = 1) {
    this.scene = scene;
    this.types = {};
    this.quality = quality;
    this.cell = 64;
    this.lastX = 1e9; this.lastZ = 1e9; this.timer = 0;
    this.falling = [];
    const R = rng(5);
    for (const type of Object.keys(props)) {
      const def = DEFS[type];
      if (!def) continue;
      const b = new GeometryBuilder();
      def.build(b);
      const geo = b.build();
      const list = props[type];
      const cap = Math.min(list.length, type === 'pine' || type === 'tree' ? 6000 : 3000);
      const mat = propMat(def.double, def.leaf);
      const mesh = new THREE.InstancedMesh(geo, mat, Math.max(1, cap));
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      mesh.count = 0;
      mesh.castShadow = type !== 'umbrella' && type !== 'rock';
      mesh.receiveShadow = true;
      mesh.frustumCulled = false;
      const tints = (TINTS[type] || ['#ffffff']).map((h) => new THREE.Color(h));
      mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(cap * 3).fill(1), 3);
      scene.add(mesh);
      // spatial buckets
      const buckets = new Map();
      for (const p of list) {
        const k = Math.floor(p.x / this.cell) + ',' + Math.floor(p.z / this.cell);
        if (!buckets.has(k)) buckets.set(k, []);
        buckets.get(k).push(p);
        p.tint = tints[(p.c ?? 0) % tints.length];
        if (type === 'tree' || type === 'pine' || type === 'palm') p.s *= 0.95 + R() * 0.1;
      }
      this.types[type] = { mesh, list, buckets, cap, radius: def.radius, geo, mat, visible: [] };
    }
    // Night light pools under lamps.
    const poolGeo = new THREE.PlaneGeometry(1, 1); poolGeo.rotateX(-Math.PI / 2);
    this.poolMat = new THREE.MeshBasicMaterial({ map: glowTexture(), color: 0xffc98a, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, polygonOffset: true, polygonOffsetFactor: -6 });
    this.pools = new THREE.InstancedMesh(poolGeo, this.poolMat, 1500);
    this.pools.count = 0; this.pools.frustumCulled = false; this.pools.renderOrder = 2;
    scene.add(this.pools);
    // Signal lamps (one bright lamp per signal head).
    const lampGeo = new THREE.SphereGeometry(0.2, 8, 6);
    this.sigLamps = new THREE.InstancedMesh(lampGeo, new THREE.MeshBasicMaterial({ toneMapped: false }), 1200);
    this.sigLamps.count = 0; this.sigLamps.frustumCulled = false;
    this.sigLamps.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(1200 * 3), 3);
    scene.add(this.sigLamps);
  }

  setQuality(q) { this.quality = q; this.lastX = 1e9; }

  update(dt, camX, camZ, net, time) {
    this.timer -= dt;
    const moved = Math.hypot(camX - this.lastX, camZ - this.lastZ);
    if (this.timer <= 0 || moved > 25) {
      this.timer = 0.5;
      this.lastX = camX; this.lastZ = camZ;
      this.refresh(camX, camZ);
    }
    this.updateSignals(net, time);
    const night = U.uNight.value;
    this.poolMat.opacity = night * 0.55;
    this.pools.visible = night > 0.05;
    // falling props
    for (let i = this.falling.length - 1; i >= 0; i--) {
      const f = this.falling[i];
      f.t += dt;
      const k = Math.min(1, f.t / 0.9);
      f.mesh.rotation.set(0, 0, 0);
      f.mesh.rotateOnWorldAxis(f.axis, k * k * Math.PI / 2);
      f.mesh.position.set(f.p.x + f.dx * k * 0.8, f.p.y, f.p.z + f.dz * k * 0.8);
      f.mesh.rotateY(f.p.rot);
      if (f.t > 6) { this.scene.remove(f.mesh); this.falling.splice(i, 1); }
    }
  }

  refresh(cx, cz) {
    const q = this.quality;
    const mtx = new THREE.Matrix4(), pos = new THREE.Vector3(), quat = new THREE.Quaternion(), scl = new THREE.Vector3(), eul = new THREE.Euler();
    let poolN = 0;
    for (const [type, T] of Object.entries(this.types)) {
      const R = T.radius * (0.55 + 0.45 * q);
      const R2 = R * R;
      const c0 = Math.floor((cx - R) / this.cell), c1 = Math.floor((cx + R) / this.cell);
      const r0 = Math.floor((cz - R) / this.cell), r1 = Math.floor((cz + R) / this.cell);
      let n = 0;
      T.visible.length = 0;
      for (let j = r0; j <= r1 && n < T.cap; j++) for (let i = c0; i <= c1 && n < T.cap; i++) {
        const bk = T.buckets.get(i + ',' + j);
        if (!bk) continue;
        for (const p of bk) {
          if (p.broken) continue;
          const dx = p.x - cx, dz = p.z - cz;
          if (dx * dx + dz * dz > R2) continue;
          eul.set(0, p.rot, 0); quat.setFromEuler(eul);
          pos.set(p.x, p.y, p.z);
          if (type === 'signal') scl.set(p.s, 1, 1); else scl.set(p.s, p.s, p.s);
          mtx.compose(pos, quat, scl);
          T.mesh.setMatrixAt(n, mtx);
          T.mesh.instanceColor.setXYZ(n, p.tint.r, p.tint.g, p.tint.b);
          T.visible.push(p);
          n++;
          if (n >= T.cap) break;
          if ((type === 'lamp' || type === 'lampDouble') && poolN < 1500 && dx * dx + dz * dz < 360 * 360) {
            const fx = Math.sin(p.rot), fz = Math.cos(p.rot);
            const s = type === 'lampDouble' ? 16 : 13;
            if (type === 'lampDouble') {
              const rx = Math.cos(p.rot), rz = -Math.sin(p.rot);
              for (const sd of [-1, 1]) { if (poolN >= 1500) break; mtx.compose(pos.set(p.x + rx * 2.6 * sd, p.y + 0.12, p.z + rz * 2.6 * sd), quat.identity(), scl.set(s, 1, s)); this.pools.setMatrixAt(poolN++, mtx); }
            } else {
              mtx.compose(pos.set(p.x + fx * 2.2, p.y + 0.1, p.z + fz * 2.2), quat.identity(), scl.set(s, 1, s));
              this.pools.setMatrixAt(poolN++, mtx);
            }
          }
        }
      }
      T.mesh.count = n;
      T.mesh.instanceMatrix.needsUpdate = true;
      T.mesh.instanceColor.needsUpdate = true;
    }
    this.pools.count = poolN;
    this.pools.instanceMatrix.needsUpdate = true;
  }

  updateSignals(net, time) {
    const T = this.types.signal;
    if (!T || !net) return;
    const m = new THREE.Matrix4();
    let n = 0;
    const cols = [[0.1, 1.0, 0.35], [1.0, 0.75, 0.05], [1.0, 0.12, 0.08]];
    for (const p of T.visible) {
      if (n >= 1199) break;
      const st = net.signal(p.node, p.axis, time).s;
      // head on the arm at local x = -5.3*s, rows y: red 5.45, yellow 5.05, green 4.65
      const lx = -5.3 * p.s, ly = st === 2 ? 5.45 : st === 1 ? 5.05 : 4.65;
      const c = Math.cos(p.rot), s = Math.sin(p.rot);
      const wx = p.x + c * lx + s * 0.28, wz = p.z - s * lx + c * 0.28;
      m.makeTranslation(wx, p.y + ly, wz);
      this.sigLamps.setMatrixAt(n, m);
      this.sigLamps.instanceColor.setXYZ(n, cols[st][0] * 3, cols[st][1] * 3, cols[st][2] * 3);
      n++;
      // pole head
      const lx2 = 0, ly2 = st === 2 ? 3.6 : st === 1 ? 3.25 : 2.9;
      m.makeTranslation(p.x + c * lx2 + s * 0.62, p.y + ly2, p.z - s * lx2 + c * 0.62);
      this.sigLamps.setMatrixAt(n, m);
      this.sigLamps.instanceColor.setXYZ(n, cols[st][0] * 3, cols[st][1] * 3, cols[st][2] * 3);
      n++;
    }
    this.sigLamps.count = n;
    this.sigLamps.instanceMatrix.needsUpdate = true;
    this.sigLamps.instanceColor.needsUpdate = true;
  }

  // Knock over a breakable prop (hit by a car).
  breakProp(p, dirX, dirZ) {
    if (p.broken) return;
    p.broken = true;
    if (p.collider) p.collider.broken = true;
    p.brokenAt = performance.now();
    const T = this.types[p.type];
    if (T) {
      const mesh = new THREE.Mesh(T.geo, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8 }));
      mesh.position.set(p.x, p.y, p.z);
      mesh.castShadow = true;
      this.scene.add(mesh);
      const l = Math.hypot(dirX, dirZ) || 1;
      const axis = new THREE.Vector3(dirZ / l, 0, -dirX / l);
      this.falling.push({ mesh, t: 0, p, axis, dx: dirX / l, dz: dirZ / l });
    }
    this.lastX = 1e9;
  }
  // Restore far-away broken props.
  restoreFar(cx, cz) {
    for (const T of Object.values(this.types)) for (const p of T.list) {
      if (p.broken && Math.hypot(p.x - cx, p.z - cz) > 250) { p.broken = false; if (p.collider) p.collider.broken = false; }
    }
  }
}
void M; void TE;
