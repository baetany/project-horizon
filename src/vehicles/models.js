// Original vehicle designs for Nova City. Every car is generated from a few
// numbers (side profile, cabin shape, wheels) so there are no external models.
// Units: meters, m/s, m/s². Car faces +Z, its left side is +X.
import * as THREE from 'three';

// Material channels written into the aMat vertex attribute.
export const MAT = { paint: 0, glass: 1, trim: 2, chrome: 3, head: 4, tail: 5, indL: 6, indR: 7, reverse: 8, plate: 9, dark: 10, sign: 11, paint2: 12, barR: 13, barB: 14 };

// stats: accel (m/s² at low speed), top (m/s), grip (lateral mu), brake (m/s²),
// steer (max wheel angle rad), mass (kg), corner (tire stiffness factor), drift (rear grip mult on handbrake),
// offroad (grip kept off-road 0..1)
export const MODELS = [
  {
    id: 'orion', name: 'Orion S', ko: '오리온 S', cls: '세단', price: 18000, seats: 4,
    L: 4.7, W: 1.85, wr: 0.33, ww: 0.23, wb: 2.8, bot: 0.3,
    noseH: 0.78, hoodH: 0.98, deckH: 1.0, tailH: 0.95, beltH: 1.0,
    ws: 0.7, roofF: 0.05, roofR: -1.05, rearBase: -1.6, roofH: 1.46, cabIn: 0.1, roofIn: 0.24,
    stats: { accel: 6.2, top: 52, grip: 1.0, brake: 9.5, steer: 0.6, mass: 1450, corner: 7, drift: 0.55, offroad: 0.55 },
    paints: ['#c9ced6', '#24324a', '#8a1f2b', '#f3f3f0', '#3c3f45'], sound: { base: 32, range: 1.0, gears: 6 },
  },
  {
    id: 'vanta', name: 'Vanta GT', ko: '반타 GT', cls: '스포츠카', price: 52000, seats: 2,
    L: 4.45, W: 1.95, wr: 0.34, ww: 0.27, wb: 2.6, bot: 0.24,
    noseH: 0.62, hoodH: 0.82, deckH: 0.88, tailH: 0.9, beltH: 0.84,
    ws: 0.55, roofF: -0.35, roofR: -1.05, rearBase: -1.85, roofH: 1.26, cabIn: 0.14, roofIn: 0.3,
    stats: { accel: 9.6, top: 72, grip: 1.25, brake: 11.5, steer: 0.56, mass: 1380, corner: 9, drift: 0.42, offroad: 0.4 },
    paints: ['#d6352b', '#1a1c22', '#f2c230', '#2a5bd8', '#f5f5f2'], sound: { base: 38, range: 1.25, gears: 7 },
    spoiler: true,
  },
  {
    id: 'kestrel', name: 'Kestrel R9', ko: '케스트렐 R9', cls: '슈퍼카', price: 145000, seats: 2,
    L: 4.6, W: 2.02, wr: 0.35, ww: 0.3, wb: 2.7, bot: 0.2,
    noseH: 0.5, hoodH: 0.72, deckH: 0.98, tailH: 1.0, beltH: 0.76,
    ws: 0.95, roofF: -0.05, roofR: -0.75, rearBase: -1.95, roofH: 1.14, cabIn: 0.2, roofIn: 0.36,
    stats: { accel: 12.5, top: 88, grip: 1.42, brake: 13, steer: 0.52, mass: 1300, corner: 11, drift: 0.4, offroad: 0.3 },
    paints: ['#2fd06a', '#ff6a13', '#ececec', '#6b2bd8', '#121316'], sound: { base: 46, range: 1.45, gears: 7 },
    spoiler: true, wedge: true,
  },
  {
    id: 'atlas', name: 'Atlas XR', ko: '아틀라스 XR', cls: 'SUV', price: 36000, seats: 5,
    L: 4.85, W: 1.98, wr: 0.39, ww: 0.26, wb: 2.9, bot: 0.42,
    noseH: 1.0, hoodH: 1.2, deckH: 1.25, tailH: 1.22, beltH: 1.24,
    ws: 0.95, roofF: 0.35, roofR: -2.2, rearBase: -2.3, roofH: 1.85, cabIn: 0.08, roofIn: 0.17,
    stats: { accel: 6.8, top: 52, grip: 0.98, brake: 9, steer: 0.6, mass: 2100, corner: 7, drift: 0.6, offroad: 0.85 },
    paints: ['#2c3a2f', '#f0f0ec', '#1b2a44', '#7b7f86', '#8c5a32'], sound: { base: 28, range: 0.95, gears: 8 },
  },
  {
    id: 'volt', name: 'Volt E7', ko: '볼트 E7', cls: '전기차', price: 42000, seats: 4,
    L: 4.6, W: 1.9, wr: 0.34, ww: 0.24, wb: 2.85, bot: 0.3,
    noseH: 0.72, hoodH: 0.9, deckH: 1.02, tailH: 1.02, beltH: 0.95,
    ws: 1.05, roofF: 0.15, roofR: -1.35, rearBase: -2.05, roofH: 1.45, cabIn: 0.12, roofIn: 0.28,
    stats: { accel: 10.5, top: 62, grip: 1.08, brake: 10.5, steer: 0.58, mass: 1850, corner: 8, drift: 0.55, offroad: 0.5 },
    paints: ['#e9eef2', '#2f7dd1', '#1e1f23', '#c43f5a', '#7fd1c7'], sound: { base: 0, range: 1, gears: 1, electric: true },
    lightBar: true,
  },
  {
    id: 'marlin', name: "Marlin '63", ko: '말린 63', cls: '클래식카', price: 31000, seats: 4,
    L: 5.1, W: 1.95, wr: 0.36, ww: 0.24, wb: 2.95, bot: 0.3,
    noseH: 0.82, hoodH: 0.92, deckH: 0.92, tailH: 1.02, beltH: 0.94,
    ws: 0.45, roofF: 0.0, roofR: -0.95, rearBase: -1.45, roofH: 1.4, cabIn: 0.14, roofIn: 0.26,
    stats: { accel: 5.6, top: 48, grip: 0.92, brake: 8, steer: 0.58, mass: 1650, corner: 6, drift: 0.5, offroad: 0.5 },
    paints: ['#7fd6d0', '#f4e3c3', '#d94f6a', '#2b4c8c', '#f5f5ee'], sound: { base: 24, range: 0.85, gears: 4 },
    twoTone: '#f5f2ea', chromeBumpers: true, fins: true,
  },
  {
    id: 'rhino', name: 'Rhino TR', ko: '라이노 TR', cls: '오프로드', price: 39000, seats: 4,
    L: 5.2, W: 2.05, wr: 0.46, ww: 0.33, wb: 3.15, bot: 0.55,
    noseH: 1.2, hoodH: 1.38, deckH: 1.32, tailH: 1.32, beltH: 1.4,
    ws: 0.75, roofF: 0.3, roofR: -0.9, rearBase: -1.0, roofH: 2.02, cabIn: 0.08, roofIn: 0.16,
    stats: { accel: 7.0, top: 46, grip: 0.95, brake: 8.5, steer: 0.62, mass: 2300, corner: 6.5, drift: 0.55, offroad: 1.0 },
    paints: ['#d9862b', '#3d4a35', '#e8e4da', '#1f2328', '#9b2b22'], sound: { base: 22, range: 0.9, gears: 6 },
    bed: true, rack: true,
  },
  {
    id: 'regent', name: 'Regent LX', ko: '리젠트 LX', cls: '럭셔리', price: 88000, seats: 4,
    L: 5.3, W: 1.98, wr: 0.36, ww: 0.25, wb: 3.2, bot: 0.3,
    noseH: 0.86, hoodH: 1.04, deckH: 1.06, tailH: 1.02, beltH: 1.06,
    ws: 0.8, roofF: -0.05, roofR: -1.3, rearBase: -1.85, roofH: 1.52, cabIn: 0.1, roofIn: 0.24,
    stats: { accel: 7.8, top: 70, grip: 1.05, brake: 10, steer: 0.56, mass: 2150, corner: 7.5, drift: 0.6, offroad: 0.5 },
    paints: ['#101216', '#e4e1da', '#40454e', '#3a1e2a', '#1d3346'], sound: { base: 26, range: 1.05, gears: 8 },
    chromeBumpers: true,
  },
  // Traffic / service vehicles (some purchasable)
  {
    id: 'pico', name: 'Pico', ko: '피코', cls: '해치백', price: 12000, seats: 4,
    L: 3.9, W: 1.75, wr: 0.3, ww: 0.2, wb: 2.45, bot: 0.3,
    noseH: 0.78, hoodH: 0.95, deckH: 1.05, tailH: 1.02, beltH: 0.98,
    ws: 0.9, roofF: 0.35, roofR: -1.55, rearBase: -1.85, roofH: 1.52, cabIn: 0.1, roofIn: 0.2,
    stats: { accel: 5.8, top: 45, grip: 0.98, brake: 9, steer: 0.62, mass: 1150, corner: 7, drift: 0.55, offroad: 0.5 },
    paints: ['#f2a93b', '#6ec1e4', '#e85d75', '#f4f4f0', '#58b368'], sound: { base: 36, range: 0.9, gears: 5 },
  },
  {
    id: 'taxi', name: 'Nova Cab', ko: '노바 택시', cls: '택시', price: 22000, seats: 4,
    L: 4.75, W: 1.85, wr: 0.33, ww: 0.23, wb: 2.8, bot: 0.3,
    noseH: 0.8, hoodH: 0.98, deckH: 1.0, tailH: 0.96, beltH: 1.0,
    ws: 0.72, roofF: 0.05, roofR: -1.1, rearBase: -1.65, roofH: 1.48, cabIn: 0.1, roofIn: 0.24,
    stats: { accel: 6.0, top: 50, grip: 1.0, brake: 9.5, steer: 0.6, mass: 1500, corner: 7, drift: 0.55, offroad: 0.55 },
    paints: ['#f6c431'], sound: { base: 30, range: 1.0, gears: 6 }, taxiSign: true, checker: true,
  },
  {
    id: 'van', name: 'Courier', ko: '쿠리어 밴', cls: '밴', price: 26000, seats: 2,
    L: 5.4, W: 2.05, wr: 0.36, ww: 0.24, wb: 3.3, bot: 0.38,
    noseH: 1.05, hoodH: 1.25, deckH: 1.3, tailH: 1.3, beltH: 1.3,
    ws: 1.75, roofF: 1.25, roofR: -2.65, rearBase: -2.7, roofH: 2.45, cabIn: 0.04, roofIn: 0.1,
    stats: { accel: 4.6, top: 40, grip: 0.9, brake: 8, steer: 0.6, mass: 2600, corner: 6, drift: 0.6, offroad: 0.5 },
    paints: ['#f4f4f0', '#2f63a8', '#c9342b'], sound: { base: 24, range: 0.8, gears: 5 }, panelVan: true,
  },
  {
    id: 'truck', name: 'Hauler', ko: '홀러 트럭', cls: '트럭', price: 34000, seats: 2,
    L: 6.8, W: 2.3, wr: 0.45, ww: 0.3, wb: 4.2, bot: 0.5,
    noseH: 1.35, hoodH: 1.45, deckH: 1.5, tailH: 1.5, beltH: 1.5,
    ws: 3.1, roofF: 2.75, roofR: 1.45, rearBase: 1.35, roofH: 2.75, cabIn: 0.06, roofIn: 0.12,
    stats: { accel: 3.6, top: 33, grip: 0.85, brake: 7, steer: 0.55, mass: 6500, corner: 5.5, drift: 0.7, offroad: 0.6 },
    paints: ['#e0e3e6', '#d8452c', '#2d5f9a'], sound: { base: 18, range: 0.7, gears: 6, diesel: true }, box: true,
  },
  {
    // cash-in-transit truck: the box truck body in armour grey, heavy and slow
    id: 'armored', name: 'Stronghold', ko: '현금 수송차', cls: '수송차', price: 0, seats: 2,
    L: 6.1, W: 2.25, wr: 0.44, ww: 0.3, wb: 3.8, bot: 0.5,
    noseH: 1.35, hoodH: 1.45, deckH: 1.5, tailH: 1.5, beltH: 1.5,
    ws: 2.6, roofF: 2.3, roofR: 1.1, rearBase: 0.95, roofH: 2.7, cabIn: 0.06, roofIn: 0.12,
    stats: { accel: 3.4, top: 32, grip: 0.9, brake: 7.5, steer: 0.55, mass: 7800, corner: 5.5, drift: 0.7, offroad: 0.5 },
    paints: ['#5d6672'], twoTone: '#3e454f', sound: { base: 18, range: 0.7, gears: 6, diesel: true }, box: true, armored: true,
  },
  {
    // army transport that comes out at five stars
    id: 'army', name: 'Ranger 6x6', ko: '군용 트럭', cls: '군용', price: 0, seats: 2,
    L: 6.6, W: 2.4, wr: 0.52, ww: 0.36, wb: 4.0, bot: 0.62,
    noseH: 1.45, hoodH: 1.6, deckH: 1.6, tailH: 1.6, beltH: 1.6,
    ws: 2.85, roofF: 2.55, roofR: 1.35, rearBase: 1.2, roofH: 2.8, cabIn: 0.06, roofIn: 0.12,
    stats: { accel: 4.2, top: 36, grip: 1.0, brake: 8, steer: 0.55, mass: 8200, corner: 6, drift: 0.6, offroad: 0.95 },
    paints: ['#4d5a2c'], twoTone: '#5b6435', sound: { base: 17, range: 0.7, gears: 6, diesel: true }, box: true, military: true,
  },
  {
    // sport motorcycle: built by buildBikeGeometry, leans into corners, rider stays visible
    id: 'falcon', name: 'Falcon 900', ko: '팔콘 900', cls: '오토바이', price: 16000, seats: 1, bike: true,
    L: 2.12, W: 0.78, wr: 0.31, ww: 0.17, wb: 1.42, bot: 0.25,
    noseH: 0.8, hoodH: 0.95, deckH: 0.9, tailH: 0.95, beltH: 0.9,
    ws: 0.5, roofF: 0.4, roofR: -0.4, rearBase: -0.6, roofH: 1.12, cabIn: 0, roofIn: 0,
    stats: { accel: 11.5, top: 76, grip: 1.12, brake: 10.5, steer: 0.48, mass: 280, corner: 8.5, drift: 0.62, offroad: 0.45 },
    paints: ['#d6352b', '#1a1c22', '#f2f2ee', '#2a5bd8', '#2fd06a', '#f2c230'], sound: { base: 58, range: 1.7, gears: 6, bike: true },
  },
  {
    id: 'police', name: 'NCPD Interceptor', ko: '노바 경찰 순찰차', cls: '경찰차', price: 0, seats: 4,
    L: 4.95, W: 1.92, wr: 0.34, ww: 0.24, wb: 2.95, bot: 0.3,
    noseH: 0.8, hoodH: 1.0, deckH: 1.02, tailH: 0.98, beltH: 1.02,
    ws: 0.72, roofF: 0.05, roofR: -1.1, rearBase: -1.7, roofH: 1.5, cabIn: 0.1, roofIn: 0.24,
    stats: { accel: 7.4, top: 58, grip: 1.08, brake: 10.5, steer: 0.62, mass: 1750, corner: 7.4, drift: 0.5, offroad: 0.6 },
    paints: ['#f3f4f6'], twoTone: '#16203a', sound: { base: 30, range: 1.05, gears: 6 }, lightBar: true, pushBar: true,
  },
];
export const MODEL_BY_ID = Object.fromEntries(MODELS.map((m) => [m.id, m]));
export const PLAYER_MODELS = ['falcon', 'pico', 'orion', 'marlin', 'atlas', 'rhino', 'volt', 'vanta', 'regent', 'kestrel', 'taxi', 'van', 'truck'];
export const TRAFFIC_MIX = [['orion', 18], ['pico', 16], ['atlas', 12], ['taxi', 9], ['volt', 8], ['van', 7], ['truck', 4], ['regent', 4], ['marlin', 3], ['rhino', 4], ['vanta', 2], ['kestrel', 1], ['police', 3]];
export const PAINT_SWATCHES = ['#f5f5f2', '#c9ced6', '#7b7f86', '#3c3f45', '#121316', '#d6352b', '#8a1f2b', '#ff6a13', '#f2c230', '#2fd06a', '#2c3a2f', '#7fd6d0', '#2f7dd1', '#24324a', '#6b2bd8', '#e85d75', '#8c5a32', '#f4e3c3'];
export const RIM_SWATCHES = ['#c8ccd2', '#26282c', '#d4af37', '#e8e8e8', '#b33a2b', '#2f6fd6'];
export const GLOW_SWATCHES = ['', '#29e3ff', '#ff2bd6', '#7cff4f', '#ffb020', '#ffffff'];

for (const m of MODELS) {
  m.height = m.roofH + (m.box ? 1.0 : 0);
  m.length = m.L;
  m.track = m.W / 2 - m.ww / 2 - 0.04;
  m.wheelZ = [m.wb / 2 + (m.box ? 1.2 : 0), -m.wb / 2 + (m.box ? 0.3 : 0)];
  if (m.box) m.wheelZ = [m.L / 2 - 1.15, -m.L / 2 + 1.45];
  else m.wheelZ = [m.wb / 2 + (m.L / 2 - m.wb / 2) * 0.05, -m.wb / 2 + (m.L / 2 - m.wb / 2) * 0.05 - 0.05];
  if (m.bike) { m.track = 0; m.wheelZ = [m.wb / 2 + 0.06, -m.wb / 2 + 0.06]; m.seat = [0, 0.84, -0.2]; }
}

// ---------------------------------------------------------------------------
// Geometry generation
class CarBuilder {
  constructor() { this.pos = []; this.nor = []; this.mat = []; }
  tri(a, b, c, mat, want) {
    // a,b,c: [x,y,z]; want: desired outward direction (optional) used to fix winding
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2];
    const vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
    let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    const l = Math.hypot(nx, ny, nz);
    if (l < 1e-9) return;
    nx /= l; ny /= l; nz /= l;
    if (want && nx * want[0] + ny * want[1] + nz * want[2] < 0) { const t = b; b = c; c = t; nx = -nx; ny = -ny; nz = -nz; }
    this.pos.push(...a, ...b, ...c);
    for (let i = 0; i < 3; i++) { this.nor.push(nx, ny, nz); this.mat.push(mat); }
  }
  quad(a, b, c, d, mat, want) { this.tri(a, b, c, mat, want); this.tri(a, c, d, mat, want); }
  box(cx, cy, cz, sx, sy, sz, mat, faces = 63) {
    const x0 = cx - sx / 2, x1 = cx + sx / 2, y0 = cy - sy / 2, y1 = cy + sy / 2, z0 = cz - sz / 2, z1 = cz + sz / 2;
    if (faces & 1) this.quad([x1, y0, z0], [x1, y1, z0], [x1, y1, z1], [x1, y0, z1], mat, [1, 0, 0]);
    if (faces & 2) this.quad([x0, y0, z0], [x0, y1, z0], [x0, y1, z1], [x0, y0, z1], mat, [-1, 0, 0]);
    if (faces & 4) this.quad([x0, y1, z0], [x1, y1, z0], [x1, y1, z1], [x0, y1, z1], mat, [0, 1, 0]);
    if (faces & 8) this.quad([x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1], mat, [0, -1, 0]);
    if (faces & 16) this.quad([x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1], mat, [0, 0, 1]);
    if (faces & 32) this.quad([x0, y0, z0], [x1, y0, z0], [x1, y1, z0], [x0, y1, z0], mat, [0, 0, -1]);
  }
  // Extrude a closed side profile (array of [z,y]) symmetric across x.
  // halfW(y,z) gives the half width at that point. matFn(nx,ny,nz) picks material for strip faces.
  loft(profile, halfW, sideMat, matFn) {
    const n = profile.length;
    let area = 0;
    for (let i = 0; i < n; i++) { const a = profile[i], b = profile[(i + 1) % n]; area += a[0] * b[1] - b[0] * a[1]; }
    const ccw = area > 0;
    const v2 = profile.map((p) => new THREE.Vector2(p[0], p[1]));
    const tris = THREE.ShapeUtils.triangulateShape(v2, []);
    // triangulateShape may reverse v2 in place: index into v2, not profile
    const pts = v2.map((v) => [v.x, v.y]);
    for (const side of [1, -1]) {
      for (const t of tris) {
        const P = t.map((i) => [side * halfW(pts[i][1], pts[i][0]), pts[i][1], pts[i][0]]);
        this.tri(P[0], P[1], P[2], typeof sideMat === 'function' ? sideMat(pts[t[0]], pts[t[1]], pts[t[2]]) : sideMat, [side, 0, 0]);
      }
    }
    for (let i = 0; i < n; i++) {
      const a = profile[i], b = profile[(i + 1) % n];
      const dz = b[0] - a[0], dy = b[1] - a[1];
      // outward normal in (z,y)
      let oz = ccw ? dy : -dy, oy = ccw ? -dz : dz;
      const l = Math.hypot(oz, oy) || 1; oz /= l; oy /= l;
      const A = [halfW(a[1], a[0]), a[1], a[0]], B = [halfW(b[1], b[0]), b[1], b[0]];
      const A2 = [-A[0], A[1], A[2]], B2 = [-B[0], B[1], B[2]];
      const m = matFn(oz, oy, a, b);
      this.quad(A, B, B2, A2, m, [0, oy, oz]);
    }
  }
  build() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3));
    g.setAttribute('aMat', new THREE.Float32BufferAttribute(this.mat, 1));
    g.computeBoundingSphere();
    return g;
  }
}

// Bottom edge of the body with arches over the wheels (from rear to front).
function bottomWithArches(m) {
  const pts = [];
  const r = m.wr + 0.07;
  const [zf, zr] = m.wheelZ;
  const bot = m.bot;
  const cy = m.wr; // wheel center height
  pts.push([-m.L / 2 + 0.12, bot]);
  for (const zc of [zr, zf]) {
    const segs = 7;
    // arch from rear side to front side of the wheel
    const ang0 = Math.PI - Math.asin(Math.min(1, Math.max(-1, (bot - cy) / r)));
    const ang1 = Math.asin(Math.min(1, Math.max(-1, (bot - cy) / r)));
    for (let s = 0; s <= segs; s++) {
      const a = ang0 + (ang1 - ang0) * (s / segs);
      pts.push([zc + Math.cos(a) * r, Math.max(bot, cy + Math.sin(a) * r)]);
    }
  }
  pts.push([m.L / 2 - 0.12, bot]);
  return pts;
}

// Lower body as a skin of rounded cross-sections (stations along the car),
// with smooth vertex normals so paint and clear coat catch soft highlights
// instead of showing flat facets. `prof` is the closed side profile: the
// bottom chain (with wheel arches) comes first, then the upper chain.
function smoothBody(B, m, prof, bodyHW, shoulder) {
  const L2 = m.L / 2;
  const nb = bottomWithArches(m).length;
  const bottom = [[-L2, m.bot + 0.12], ...prof.slice(0, nb), [L2, m.bot + 0.12]].sort((a, b) => a[0] - b[0]);
  let upper = prof.slice(nb).filter((p) => p[1] > m.bot + 0.13);
  upper = upper.sort((a, b) => a[0] - b[0]);
  // merge points sharing a z (vertical faces): keep the highest for the top line
  const up2 = [];
  for (const p of upper) { const q = up2[up2.length - 1]; if (q && Math.abs(q[0] - p[0]) < 1e-3) q[1] = Math.max(q[1], p[1]); else up2.push([p[0], p[1]]); }
  if (up2[0][0] > -L2 + 1e-3) up2.unshift([-L2, up2[0][1]]);
  if (up2[up2.length - 1][0] < L2 - 1e-3) up2.push([L2, up2[up2.length - 1][1]]);
  const lerpChain = (ch, z) => {
    if (z <= ch[0][0]) return ch[0][1];
    for (let i = 0; i < ch.length - 1; i++) if (z <= ch[i + 1][0]) { const t = (z - ch[i][0]) / Math.max(1e-6, ch[i + 1][0] - ch[i][0]); return ch[i][1] + (ch[i + 1][1] - ch[i][1]) * t; }
    return ch[ch.length - 1][1];
  };
  // stations: even spacing plus every profile break
  let zs = [];
  for (let z = -L2; z <= L2 + 1e-6; z += 0.14) zs.push(Math.min(L2, z));
  for (const p of bottom) zs.push(p[0]);
  for (const p of up2) zs.push(p[0]);
  zs = zs.filter((z) => z >= -L2 - 1e-6 && z <= L2 + 1e-6).sort((a, b) => a - b);
  const Z = [];
  for (const z of zs) if (!Z.length || z - Z[Z.length - 1] > 0.025) Z.push(z);
  if (Z[Z.length - 1] < L2 - 1e-4) Z.push(L2);
  const width = (y, z) => {
    const e = Math.max(0, Math.abs(z) - (L2 - 0.32)) / 0.32;
    return bodyHW(y, z) - 0.12 * e * e;
  };
  const rTop = m.box ? 0.07 : 0.15;
  const section = (z) => {
    const yb = lerpChain(bottom, z);
    const yt = Math.max(yb + 0.06, lerpChain(up2, z));
    const h = yt - yb, r = Math.min(rTop, h * 0.4), rb = Math.min(0.05, h * 0.2);
    const crown = m.box ? 0.01 : 0.03;
    const pts = [];
    pts.push([width(yb, z) - rb, yb]);
    pts.push([width(yb + rb * 0.4, z) - rb * 0.25, yb + rb * 0.4]);
    pts.push([width(yb + rb, z), yb + rb]);
    const ys = Math.min(Math.max(shoulder, yb + rb + 0.01), yt - r - 0.01);
    pts.push([width(ys, z), ys]);
    const yr = yt - r, cx = width(yr, z) - r;
    for (let k = 0; k <= 4; k++) { const a = (k / 4) * Math.PI / 2; pts.push([cx + r * Math.cos(a), yr + r * Math.sin(a)]); }
    pts.push([cx * 0.5, yt + crown * 0.75], [0, yt + crown]);
    // full ring: right side bottom->top centre, then left side back down
    const ring = pts.map(([x, y]) => [x, y, z]);
    for (let i = pts.length - 2; i >= 0; i--) ring.push([-pts[i][0], pts[i][1], z]);
    return ring;
  };
  const rings = Z.map(section);
  const nR = rings[0].length;
  const pos = [], idx = [];
  for (const r of rings) for (const p of r) pos.push(p[0], p[1], p[2]);
  for (let i = 0; i < rings.length - 1; i++) for (let j = 0; j < nR - 1; j++) {
    const a = i * nR + j, b = i * nR + j + 1, c = (i + 1) * nR + j + 1, d = (i + 1) * nR + j;
    idx.push(a, d, c, a, c, b);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  // make sure the skin faces outward (top centre normal must point up)
  const nrm = g.attributes.normal;
  const topI = Math.floor(rings.length / 2) * nR + (nR - 1) / 2;
  const flip = nrm.getY(topI) < 0 ? -1 : 1;
  const P = g.attributes.position;
  for (let t = 0; t < idx.length; t += 3) {
    const ii = flip > 0 ? [idx[t], idx[t + 1], idx[t + 2]] : [idx[t], idx[t + 2], idx[t + 1]];
    let ym = 0;
    for (const k of ii) ym += P.getY(k) / 3;
    const mat = ym < m.bot + 0.03 ? MAT.trim : m.twoTone && ym < (m.bot + m.hoodH) / 2 ? MAT.paint2 : MAT.paint;
    for (const k of ii) {
      B.pos.push(P.getX(k), P.getY(k), P.getZ(k));
      B.nor.push(nrm.getX(k) * flip, nrm.getY(k) * flip, nrm.getZ(k) * flip);
      B.mat.push(mat);
    }
  }
  g.dispose();
  // end caps (nose and tail)
  for (const [ring, dir] of [[rings[rings.length - 1], 1], [rings[0], -1]]) {
    const v2 = ring.map((p) => new THREE.Vector2(p[0], p[1]));
    const tris = THREE.ShapeUtils.triangulateShape(v2, []);
    const pts = v2.map((v) => [v.x, v.y, ring[0][2]]);
    for (const t of tris) {
      const ym = (pts[t[0]][1] + pts[t[1]][1] + pts[t[2]][1]) / 3;
      B.tri(pts[t[0]], pts[t[1]], pts[t[2]], m.twoTone && ym < (m.bot + m.hoodH) / 2 ? MAT.paint2 : MAT.paint, [0, 0, dir]);
    }
  }
}

export function buildCarGeometry(m) {
  const B = new CarBuilder();
  const L2 = m.L / 2, W2 = m.W / 2;
  // ---- lower body side profile (closed, starts rear-bottom, goes forward along bottom)
  const prof = bottomWithArches(m);
  const zWs = m.ws; // windshield base z
  if (m.wedge) {
    prof.push([L2, m.bot + 0.1], [L2 - 0.05, m.noseH], [zWs, m.hoodH]);
    prof.push([m.rearBase + 0.5, m.deckH], [-L2 + 0.25, m.tailH], [-L2, m.tailH - 0.05], [-L2, m.bot + 0.12]);
  } else {
    prof.push([L2, m.bot + 0.12], [L2, m.noseH - 0.08], [L2 - 0.12, m.noseH], [zWs, m.hoodH]);
    if (m.box) {
      prof.push([m.rearBase, m.beltH], [-L2, m.beltH - 0.2], [-L2, m.bot + 0.1]);
    } else {
      prof.push([m.rearBase, m.deckH]);
      if (m.fins) prof.push([-L2 + 0.5, m.tailH - 0.06], [-L2 + 0.08, m.tailH]);
      else if (m.rearBase > -L2 + 0.25) prof.push([-L2 + 0.12, m.tailH]);
      prof.push([-L2, m.tailH - 0.1], [-L2, m.bot + 0.12]);
    }
  }
  // half width: slight tumblehome above the shoulder and rounded corners in plan
  const shoulder = (m.hoodH + m.bot) / 2 + 0.12;
  const bodyHW = (y, z) => {
    let w = W2 - Math.max(0, y - shoulder) * 0.22;
    const t = Math.abs(z) / L2;
    w *= 1 - 0.1 * Math.pow(t, 6);
    if (y < m.bot + 0.06) w -= 0.03;
    return w;
  };
  smoothBody(B, m, prof, bodyHW, shoulder);

  // ---- cabin / greenhouse
  if (m.box) {
    // cab (on top of the low front body)
    const cab = [[m.rearBase, m.beltH], [zWs, m.beltH], [m.roofF, m.roofH], [m.rearBase, m.roofH]];
    B.loft(cab, (y) => W2 - m.cabIn - (y - m.beltH) * 0.05, MAT.paint, (oz, oy) => (oy > 0.6 ? MAT.paint : oz > 0.3 ? MAT.glass : MAT.paint));
    // side windows on the cab
    B.box(0, (m.beltH + m.roofH) / 2 + 0.15, (m.rearBase + zWs) / 2 + 0.2, (W2 - m.cabIn) * 2 + 0.02, (m.roofH - m.beltH) * 0.45, (zWs - m.rearBase) * 0.55, MAT.glass, 3);
    // cargo box
    const bz0 = -L2 + 0.05, bz1 = m.rearBase - 0.15;
    B.box(0, (m.bot + 0.15 + m.roofH + 1.0) / 2, (bz0 + bz1) / 2, m.W + 0.04, m.roofH + 1.0 - m.bot - 0.15, bz1 - bz0, MAT.paint2);
    B.box(0, m.bot + 0.1, (bz0 + bz1) / 2, m.W - 0.2, 0.2, bz1 - bz0, MAT.trim);
    if (m.armored) {
      // steel band, gun ports and a roof hatch on the money box
      for (const s of [1, -1]) {
        B.box(s * (W2 + 0.04), m.bot + 1.25, (bz0 + bz1) / 2, 0.03, 0.22, bz1 - bz0 - 0.2, MAT.chrome);
        for (const zz of [bz0 + 0.9, (bz0 + bz1) / 2, bz1 - 0.9]) B.box(s * (W2 + 0.045), m.roofH + 0.2, zz, 0.03, 0.12, 0.32, MAT.dark);
      }
      B.box(0, m.roofH + 1.03, (bz0 + bz1) / 2 - 0.4, 0.9, 0.08, 0.9, MAT.trim);
    }
  } else {
    const ci = m.cabIn, ri = m.roofIn;
    const base = Math.max(m.beltH, m.hoodH);
    const cab = [];
    cab.push([m.rearBase, base], [zWs, base]);
    // windshield then roof with a slight curve
    const nRoof = 4;
    for (let i = 0; i <= nRoof; i++) {
      const t = i / nRoof;
      const z = m.roofF + (m.roofR - m.roofF) * t;
      const y = m.roofH - Math.pow(2 * t - 1, 2) * 0.035;
      cab.push([z, y]);
    }
    const cabHW = (y) => {
      const t = (y - base) / Math.max(0.1, m.roofH - base);
      return W2 - ci - (ri - ci) * t;
    };
    B.loft(cab, cabHW, MAT.glass, (oz, oy, a, b) => (a[1] > m.roofH - 0.06 && b[1] > m.roofH - 0.06 ? MAT.paint : oy < -0.5 ? MAT.trim : MAT.glass));
    // pillars: thin painted strips at the windshield edges (A) and mid (B)
    const pillar = (z0, y0, z1, y1, w) => {
      for (const s of [1, -1]) {
        const x0 = s * (cabHW(y0) + 0.012), x1 = s * (cabHW(y1) + 0.012);
        B.quad([x0, y0, z0 - w], [x0, y0, z0 + w], [x1, y1, z1 + w], [x1, y1, z1 - w], MAT.paint, [s, 0, 0]);
      }
    };
    pillar(zWs - 0.04, base, m.roofF + 0.02, m.roofH - 0.02, 0.05);
    if (!m.panelVan) pillar((zWs + m.rearBase) / 2 - 0.1, base, (m.roofF + m.roofR) / 2, m.roofH - 0.03, 0.06);
    pillar(m.rearBase + 0.06, base, m.roofR - 0.03, m.roofH - 0.03, 0.08);
    if (m.panelVan) {
      // rear cargo side panels (painted, not glass)
      for (const s of [1, -1]) {
        const zA = m.rearBase + 0.1, zB = (zWs + m.rearBase) / 2 + 0.2;
        const yA = base + 0.02, yB = m.roofH - 0.04;
        const xa = s * (cabHW(yA) + 0.015), xb = s * (cabHW(yB) + 0.015);
        B.quad([xa, yA, zA], [xa, yA, zB], [xb, yB, zB], [xb, yB, zA], MAT.paint, [s, 0, 0]);
      }
    }
  }

  // ---- details
  const lightY = m.noseH - 0.14;
  const fz = L2 + 0.005;
  // headlights
  for (const s of [1, -1]) {
    const hx = s * (W2 - 0.34);
    if (m.wedge) B.box(hx, m.noseH - 0.06, L2 - 0.12, 0.42, 0.06, 0.2, MAT.head);
    else B.box(hx, lightY, fz - 0.02, 0.38, m.box ? 0.22 : 0.13, 0.06, MAT.head);
    // front indicators (outer corners)
    B.box(s * (W2 - 0.14), lightY - (m.wedge ? 0 : 0.0), fz - 0.07, 0.1, 0.08, 0.06, s > 0 ? MAT.indL : MAT.indR);
  }
  if (m.lightBar) B.box(0, m.noseH - 0.05, L2 - 0.04, m.W - 0.5, 0.035, 0.05, MAT.head);
  // grille
  if (!m.lightBar && !m.wedge) B.box(0, lightY - 0.03, fz - 0.03, m.W * 0.36, m.box ? 0.4 : 0.16, 0.05, m.chromeBumpers ? MAT.chrome : MAT.trim);
  // taillights
  const tz = -L2 - 0.005;
  const tailY = (m.box ? m.bot + 0.5 : m.tailH - 0.16);
  if (m.lightBar || m.wedge) B.box(0, tailY, tz + 0.02, m.W - 0.25, 0.07, 0.05, MAT.tail);
  else for (const s of [1, -1]) B.box(s * (W2 - 0.33), tailY, tz + 0.02, 0.36, m.fins ? 0.2 : 0.12, 0.05, MAT.tail);
  for (const s of [1, -1]) {
    B.box(s * (W2 - 0.14), tailY, tz + 0.03, 0.1, 0.08, 0.05, s > 0 ? MAT.indL : MAT.indR);
    B.box(s * 0.35, tailY - 0.1, tz + 0.02, 0.14, 0.05, 0.04, MAT.reverse);
  }
  // bumpers
  const bumpMat = m.chromeBumpers ? MAT.chrome : MAT.trim;
  B.box(0, m.bot + 0.12, L2 - 0.02, m.W - 0.32, 0.18, 0.12, bumpMat, 63 - 32);
  B.box(0, m.bot + 0.12, -L2 + 0.02, m.W - 0.32, 0.18, 0.12, bumpMat, 63 - 16);
  // plate
  B.box(0, m.bot + 0.32, -L2 - 0.03, 0.5, 0.12, 0.02, MAT.plate, 32);
  // mirrors
  if (!m.box) for (const s of [1, -1]) B.box(s * (W2 + 0.06), Math.max(m.beltH, m.hoodH) + 0.1, zWs - 0.1, 0.16, 0.09, 0.14, MAT.trim);
  else for (const s of [1, -1]) B.box(s * (W2 + 0.12), m.beltH + 0.4, zWs - 0.25, 0.06, 0.3, 0.12, MAT.trim);
  // side skirts
  for (const s of [1, -1]) B.box(s * (bodyHW(m.bot + 0.05, 0) - 0.01), m.bot + 0.05, (m.wheelZ[0] + m.wheelZ[1]) / 2, 0.04, 0.1, m.wheelZ[0] - m.wheelZ[1] - m.wr * 2.2, MAT.trim, 3);
  // model specific
  if (m.taxiSign) {
    B.box(0, m.roofH + 0.12, (m.roofF + m.roofR) / 2, 0.62, 0.2, 0.26, MAT.sign);
  }
  if (m.lightBar) {
    const zc = (m.roofF + m.roofR) / 2;
    B.box(0, m.roofH + 0.04, zc, 1.3, 0.06, 0.32, MAT.trim);
    B.box(-0.34, m.roofH + 0.13, zc, 0.6, 0.12, 0.28, MAT.barR);
    B.box(0.34, m.roofH + 0.13, zc, 0.6, 0.12, 0.28, MAT.barB);
  }
  if (m.pushBar) {
    B.box(0, m.noseH - 0.25, L2 + 0.1, m.W - 0.55, 0.32, 0.07, MAT.trim);
    for (const s of [1, -1]) B.box(s * 0.32, m.noseH - 0.2, L2 + 0.04, 0.06, 0.42, 0.12, MAT.trim);
  }
  if (m.checker) {
    for (const s of [1, -1]) for (let i = 0; i < 10; i++) {
      B.box(s * (bodyHW(m.hoodH - 0.1, 0) + 0.004), m.hoodH - 0.12 + (i % 2) * 0.06, -0.9 + i * 0.12, 0.01, 0.06, 0.12, i % 2 ? MAT.trim : MAT.plate, s > 0 ? 1 : 2);
    }
  }
  if (m.bed) {
    const z0 = -L2 + 0.1, z1 = m.rearBase - 0.05;
    B.box(0, m.deckH - 0.12, (z0 + z1) / 2, m.W - 0.32, 0.03, z1 - z0, MAT.trim, 4);
    B.box(0, m.deckH + 0.05, z0 + 0.1, m.W - 0.2, 0.12, 0.06, MAT.paint);
  }
  if (m.rack) {
    B.box(0, m.roofH + 0.06, (m.roofF + m.roofR) / 2, m.W - 0.5, 0.05, 1.1, MAT.trim);
    B.box(0, m.roofH + 0.12, m.roofF - 0.05, m.W - 0.5, 0.06, 0.06, MAT.head);
    // bull bar
    B.box(0, m.noseH - 0.2, L2 + 0.12, m.W - 0.4, 0.35, 0.06, MAT.trim);
  }
  if (m.fins) for (const s of [1, -1]) B.box(s * (W2 - 0.18), m.tailH - 0.02, -L2 + 0.45, 0.04, 0.12, 0.9, MAT.chrome);
  if (m.box) {
    // rear doors outline + lights
    B.box(0, (m.bot + m.roofH + 1.2) / 2, -L2 + 0.03, 0.03, m.roofH + 0.9 - m.bot, 0.02, MAT.trim, 32);
    if (m.armored) B.box(0, (m.bot + m.roofH + 1.0) / 2 + 0.1, -L2 + 0.02, m.W - 0.3, m.roofH + 0.7 - m.bot, 0.02, MAT.dark);
  }
  return B.build();
}

// Motorcycle body (wheels are instanced like car wheels). +Z forward, +X left.
export function buildBikeGeometry(m) {
  const B = new CarBuilder();
  // square prism between two points
  const beam = (a, b, r, mat) => {
    const d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
    const l = Math.hypot(...d) || 1;
    const up = Math.abs(d[1] / l) > 0.9 ? [1, 0, 0] : [0, 1, 0];
    let u = [d[1] * up[2] - d[2] * up[1], d[2] * up[0] - d[0] * up[2], d[0] * up[1] - d[1] * up[0]];
    const ul = Math.hypot(...u); u = u.map((x) => x / ul * r);
    let w = [d[1] * u[2] - d[2] * u[1], d[2] * u[0] - d[0] * u[2], d[0] * u[1] - d[1] * u[0]];
    const wl = Math.hypot(...w); w = w.map((x) => x / wl * r);
    const P = (p, su, sw) => [p[0] + u[0] * su + w[0] * sw, p[1] + u[1] * su + w[1] * sw, p[2] + u[2] * su + w[2] * sw];
    const cs = [[1, 1], [-1, 1], [-1, -1], [1, -1]];
    for (let i = 0; i < 4; i++) {
      const [s0, t0] = cs[i], [s1, t1] = cs[(i + 1) % 4];
      const nx = (u[0] * (s0 + s1) + w[0] * (t0 + t1)), ny = (u[1] * (s0 + s1) + w[1] * (t0 + t1)), nz = (u[2] * (s0 + s1) + w[2] * (t0 + t1));
      B.quad(P(a, s0, t0), P(b, s0, t0), P(b, s1, t1), P(a, s1, t1), mat, [nx, ny, nz]);
    }
  };
  const zf = m.wheelZ[0], zr = m.wheelZ[1], wr = m.wr;
  // fuel tank and fairing: lofted side profiles (z, y) with a rounded half width
  B.loft([[-0.12, 0.74], [0.42, 0.82], [0.5, 0.9], [0.3, 1.0], [-0.05, 0.97], [-0.16, 0.86]], (y, z) => 0.16 - Math.max(0, y - 0.9) * 0.9 - Math.max(0, -z - 0.05) * 0.5, MAT.paint, () => MAT.paint);
  B.loft([[0.42, 0.5], [0.86, 0.6], [0.98, 0.78], [0.9, 0.98], [0.62, 1.08], [0.5, 0.92]], (y, z) => 0.2 - Math.max(0, z - 0.7) * 0.42 - Math.max(0, y - 0.95) * 0.5, MAT.paint, (oz, oy) => (oy > 0.6 && oz < 0.2 ? MAT.paint2 : MAT.paint));
  // windscreen
  B.quad([0.13, 1.02, 0.66], [-0.13, 1.02, 0.66], [-0.1, 1.17, 0.5], [0.1, 1.17, 0.5], MAT.glass, [0, 0.6, 0.8]);
  // headlights and front indicators
  B.box(0.07, 0.8, 0.965, 0.09, 0.07, 0.04, MAT.head); B.box(-0.07, 0.8, 0.965, 0.09, 0.07, 0.04, MAT.head);
  B.box(0.19, 0.84, 0.82, 0.05, 0.03, 0.06, MAT.indL); B.box(-0.19, 0.84, 0.82, 0.05, 0.03, 0.06, MAT.indR);
  // seat and tail unit
  B.loft([[-0.7, 0.82], [-0.12, 0.84], [-0.1, 0.9], [-0.55, 0.9], [-0.92, 0.98], [-0.98, 0.92]], (y, z) => 0.13 - Math.max(0, -z - 0.6) * 0.2, MAT.dark, (oz, oy, a) => (a[0] < -0.62 ? MAT.paint : MAT.dark));
  B.box(0, 0.93, -0.985, 0.16, 0.05, 0.03, MAT.tail);
  B.box(0.1, 0.86, -0.93, 0.05, 0.03, 0.06, MAT.indL); B.box(-0.1, 0.86, -0.93, 0.05, 0.03, 0.06, MAT.indR);
  B.box(0, 0.68, -0.98, 0.18, 0.11, 0.01, MAT.plate, 32);
  beam([0, 0.82, -0.9], [0, 0.66, -0.98], 0.02, MAT.dark);
  // engine and frame
  B.box(0, 0.45, 0.08, 0.34, 0.34, 0.5, MAT.trim);
  B.box(0, 0.62, 0.18, 0.28, 0.14, 0.3, MAT.chrome);
  for (const s of [1, -1]) {
    beam([s * 0.12, 0.92, 0.48], [s * 0.12, 0.62, -0.22], 0.035, MAT.chrome);   // twin spar frame
    beam([s * 0.09, 0.44, -0.2], [s * 0.09, wr, zr], 0.03, MAT.dark);           // swingarm
    beam([s * 0.07, 1.0, 0.56], [s * 0.07, wr + 0.02, zf], 0.025, MAT.chrome);  // front fork
  }
  beam([0.0, 0.48, -0.1], [0.0, 0.84, -0.52], 0.03, MAT.dark);                // rear shock
  // handlebars and mirrors
  beam([0.32, 0.99, 0.5], [-0.32, 0.99, 0.5], 0.016, MAT.dark);
  for (const s of [1, -1]) { beam([s * 0.24, 1.0, 0.55], [s * 0.28, 1.14, 0.58], 0.01, MAT.dark); B.box(s * 0.3, 1.15, 0.58, 0.09, 0.05, 0.02, MAT.chrome); }
  // exhaust on the right
  beam([-0.06, 0.32, 0.25], [-0.17, 0.4, -0.3], 0.035, MAT.chrome);
  beam([-0.17, 0.4, -0.3], [-0.2, 0.55, -0.72], 0.055, MAT.chrome);
  // fenders
  B.box(0, wr * 2 + 0.06, zf - 0.02, 0.15, 0.03, 0.5, MAT.paint);
  B.box(0, wr * 2 + 0.08, zr - 0.15, 0.13, 0.03, 0.3, MAT.dark);
  // footpegs
  B.box(0, 0.38, -0.32, 0.5, 0.025, 0.04, MAT.dark);
  return B.build();
}

function drawBikeIcon(ctx, m, x, y, w, h, color) {
  const scale = Math.min(w / (m.L + 0.4), h / (m.height + 0.3));
  const ox = x + w / 2, oy = y + h - 4;
  const P = (z, yy) => [ox + z * scale, oy - yy * scale];
  const paint = color || m.paints[0];
  ctx.save(); ctx.lineJoin = 'round'; ctx.lineCap = 'round';
  for (const zc of m.wheelZ) {
    const c = P(zc, m.wr);
    ctx.beginPath(); ctx.arc(c[0], c[1], m.wr * scale, 0, Math.PI * 2); ctx.fillStyle = '#16181c'; ctx.fill();
    ctx.beginPath(); ctx.arc(c[0], c[1], m.wr * scale * 0.62, 0, Math.PI * 2); ctx.fillStyle = '#c8ccd2'; ctx.fill();
  }
  const line = (pts, col, wd) => { ctx.beginPath(); pts.forEach((p, i) => { const q = P(p[0], p[1]); i ? ctx.lineTo(q[0], q[1]) : ctx.moveTo(q[0], q[1]); }); ctx.strokeStyle = col; ctx.lineWidth = wd * scale; ctx.stroke(); };
  line([[m.wheelZ[0], m.wr], [0.56, 1.0]], '#b8bcc4', 0.05);
  line([[m.wheelZ[1], m.wr], [-0.2, 0.44]], '#2a2c30', 0.06);
  const poly = (pts, col) => { ctx.beginPath(); pts.forEach((p, i) => { const q = P(p[0], p[1]); i ? ctx.lineTo(q[0], q[1]) : ctx.moveTo(q[0], q[1]); }); ctx.closePath(); ctx.fillStyle = col; ctx.fill(); };
  poly([[-0.1, 0.28], [0.34, 0.28], [0.34, 0.64], [-0.1, 0.64]], '#3a3d42');
  poly([[0.42, 0.5], [0.86, 0.6], [0.98, 0.78], [0.9, 0.98], [0.62, 1.08], [0.5, 0.92]], paint);
  poly([[-0.12, 0.74], [0.42, 0.82], [0.5, 0.9], [0.3, 1.0], [-0.05, 0.97], [-0.16, 0.86]], paint);
  poly([[-0.7, 0.82], [-0.12, 0.84], [-0.1, 0.9], [-0.55, 0.9], [-0.92, 0.98], [-0.98, 0.92]], '#1d1f23');
  poly([[-0.62, 0.86], [-0.92, 0.98], [-0.98, 0.92], [-0.66, 0.82]], paint);
  line([[-0.17, 0.4], [-0.2, 0.55], [-0.72, 0.6]], '#c8ccd2', 0.07);
  const hl = P(0.95, 0.8); ctx.fillStyle = '#fff6cf'; ctx.fillRect(hl[0] - 3, hl[1] - 2, 4, 4);
  const tl = P(-0.98, 0.93); ctx.fillStyle = '#ff3030'; ctx.fillRect(tl[0] - 1, tl[1] - 2, 4, 3);
  ctx.restore();
}

// Spoiler, placed per car when customized (instanced separately).
export function buildSpoilerGeometry() {
  const B = new CarBuilder();
  B.box(0, 0.16, 0, 1.5, 0.04, 0.32, MAT.paint);
  for (const s of [1, -1]) B.box(s * 0.55, 0.07, 0.02, 0.05, 0.16, 0.12, MAT.trim);
  return B.build();
}

// Tire + rim, unit radius 1, unit width 1, axis along X.
export function buildWheelGeometry() {
  const pos = [], nor = [], col = [];
  const seg = 14;
  const tire = [0.08, 0.08, 0.09], rim = [1, 1, 1];
  const push = (p, n, c) => { pos.push(...p); nor.push(...n); col.push(...c); };
  for (let i = 0; i < seg; i++) {
    const a0 = (i / seg) * Math.PI * 2, a1 = ((i + 1) / seg) * Math.PI * 2;
    const c0 = Math.cos(a0), s0 = Math.sin(a0), c1 = Math.cos(a1), s1 = Math.sin(a1);
    // tread
    const n0 = [0, c0, s0], n1 = [0, c1, s1];
    push([-0.5, c0, s0], n0, tire); push([0.5, c0, s0], n0, tire); push([0.5, c1, s1], n1, tire);
    push([-0.5, c0, s0], n0, tire); push([0.5, c1, s1], n1, tire); push([-0.5, c1, s1], n1, tire);
    for (const sx of [1, -1]) {
      const x = sx * 0.5;
      const n = [sx, 0, 0];
      // sidewall ring (tire) and rim disc
      const rr = 0.68;
      const tri = (a, b, c, cc) => { if (sx > 0) { push(a, n, cc); push(b, n, cc); push(c, n, cc); } else { push(a, n, cc); push(c, n, cc); push(b, n, cc); } };
      tri([x, c0 * rr, s0 * rr], [x, c1, s1], [x, c0, s0], tire);
      tri([x, c0 * rr, s0 * rr], [x, c1 * rr, s1 * rr], [x, c1, s1], tire);
      // rim with spokes pattern (alternate shades)
      const shade = i % 2 ? rim : [0.55, 0.55, 0.58];
      const xi = x * 0.92;
      tri([xi, 0, 0], [xi, c1 * rr, s1 * rr], [xi, c0 * rr, s0 * rr], shade);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.computeBoundingSphere();
  return g;
}

// 2D side-view icon for menus (dealership, garage).
export function drawCarIcon(ctx, m, x, y, w, h, color = null) {
  if (m.bike) return drawBikeIcon(ctx, m, x, y, w, h, color);
  const scale = Math.min(w / (m.L + 0.4), h / (m.height + 0.3));
  const ox = x + w / 2, oy = y + h - 4;
  const P = (z, yy) => [ox + z * scale, oy - yy * scale];
  const prof = bottomWithArches(m);
  const L2 = m.L / 2;
  if (m.box) prof.push([L2, m.bot + 0.12], [L2, m.noseH], [m.ws, m.hoodH], [m.rearBase, m.beltH], [-L2, m.beltH - 0.2], [-L2, m.bot + 0.1]);
  else prof.push([L2, m.bot + 0.12], [L2, m.noseH - 0.08], [L2 - 0.12, m.noseH], [m.ws, m.hoodH], [m.rearBase, m.deckH], [-L2 + 0.12, m.tailH], [-L2, m.tailH - 0.1], [-L2, m.bot + 0.12]);
  const paint = color || m.paints[0];
  ctx.save();
  ctx.lineJoin = 'round';
  // cabin
  ctx.beginPath();
  const base = Math.max(m.beltH, m.hoodH);
  const cab = m.box ? [[m.rearBase, m.beltH], [m.ws, m.beltH], [m.roofF, m.roofH], [m.rearBase, m.roofH]] : [[m.rearBase, base], [m.ws, base], [m.roofF, m.roofH], [m.roofR, m.roofH]];
  cab.forEach((p, i) => { const q = P(p[0], p[1]); i ? ctx.lineTo(q[0], q[1]) : ctx.moveTo(q[0], q[1]); });
  ctx.closePath(); ctx.fillStyle = '#26364a'; ctx.fill();
  ctx.strokeStyle = paint; ctx.lineWidth = Math.max(2, scale * 0.08); ctx.stroke();
  if (m.box) {
    const a = P(-L2 + 0.05, m.roofH + 1.0), b = P(m.rearBase - 0.15, m.bot + 0.15);
    ctx.fillStyle = '#e9ecef'; ctx.fillRect(a[0], a[1], b[0] - a[0], b[1] - a[1]);
  }
  // body
  ctx.beginPath();
  prof.forEach((p, i) => { const q = P(p[0], p[1]); i ? ctx.lineTo(q[0], q[1]) : ctx.moveTo(q[0], q[1]); });
  ctx.closePath(); ctx.fillStyle = paint; ctx.fill();
  ctx.strokeStyle = 'rgba(0,0,0,0.35)'; ctx.lineWidth = 1; ctx.stroke();
  // wheels
  for (const zc of m.wheelZ) {
    const c = P(zc, m.wr);
    ctx.beginPath(); ctx.arc(c[0], c[1], m.wr * scale, 0, Math.PI * 2); ctx.fillStyle = '#16181c'; ctx.fill();
    ctx.beginPath(); ctx.arc(c[0], c[1], m.wr * scale * 0.6, 0, Math.PI * 2); ctx.fillStyle = '#c8ccd2'; ctx.fill();
  }
  // lights
  const hl = P(L2 - 0.05, m.noseH - 0.14); ctx.fillStyle = '#fff6cf'; ctx.fillRect(hl[0] - 4, hl[1] - 2, 5, 4);
  const tl = P(-L2, m.box ? m.bot + 0.5 : m.tailH - 0.16); ctx.fillStyle = '#ff3030'; ctx.fillRect(tl[0], tl[1] - 2, 4, 4);
  ctx.restore();
}
