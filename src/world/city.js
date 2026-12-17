// City generator: turns the master plan into merged chunk meshes, colliders,
// props and points of interest.
import * as THREE from 'three';
import {
  WORLD, GRID_X, GRID_Z, ROAD_TYPES, gridRoadTypeX, gridRoadTypeZ, districtAt, specialBlock, isParkBlock,
  OCEAN_BLVD_X, coastX, LANDMARKS, stuntLaneAt, helipadAt,
} from './layout.js';
import { GeometryBuilder, rectPoly, hexToRgb } from '../utils/geom.js';
import { rng, smoothstep, clamp, hash2 } from '../utils/math.js';
import { CollisionWorld } from './collision.js';
import * as BLD from './buildings.js';
import * as LM from './landmarks.js';
import {
  facadeMaterial, roadMaterial, pavedMaterial, naturalMaterial, neonMaterial, propMaterial, ROAD_COLUMNS, ROAD_V_METERS, U,
} from '../core/materials.js';
import { log } from '../core/log.js';

const CHUNK = 256;
const C3 = (h) => hexToRgb(h);
const COL = {
  sidewalk: C3('#a5a39d'), sidewalkWarm: C3('#c4b9a5'), curb: C3('#a9a7a1'), curbYellow: C3('#e8c33a'),
  plaza: C3('#b0aa9f'), asphaltLot: C3('#55575b'), grass: C3('#5f8f45'), grassLux: C3('#6aa04a'), grassDry: C3('#8a9a55'),
  sand: C3('#efe0b9'), white: C3('#f5f5f0'), yellow: C3('#efc12e'), dirt: C3('#8a7458'), hedge: C3('#3f6e32'),
  water: C3('#2fa8c8'),
};

export const SIGN_TEXTS = ['MARLOWE', 'CORAL', 'AURORA', 'SEABREEZE', 'PALMERA', 'LUNA', 'BAYSIDE', 'NOVA', 'ESTRELLA', 'TIDES', 'SOLANA', 'HELIOS',
  'SUNRISE COFFEE', 'HORIZON MOTORS', 'NEON GARAGE', 'NOVA CAB', 'GALLERY 9', 'NOVA MALL', 'CITY HALL', 'NOVA ARENA', 'TOURS', 'HOME', 'PHOTO CLUB', 'STREET MEET',
  'NOVA', 'OPEN', 'HOTEL', 'BAR', 'PIZZA', 'SURF'];

export class City {
  constructor(hm, net) {
    this.hm = hm; this.net = net;
    this.chunks = new Map();
    this.col = new CollisionWorld();
    this.props = {}; // type -> array of {x,y,z,rot,s,c}
    this.blocks = [];
    this.pois = {};
    this.dynamic = []; // {object3d, update(dt,t)}
    this.aviation = [];
    this.smoke = [];
    this.buildingCount = 0;
    this.R = rng(1337);
  }

  // ------------------------------------------------------------ chunk builders
  chunkKey(x, z) { return Math.floor((x - WORLD.min) / CHUNK) + ',' + Math.floor((z - WORLD.min) / CHUNK); }
  chunk(x, z) {
    const k = this.chunkKey(x, z);
    let c = this.chunks.get(k);
    if (!c) {
      c = { key: k, bld: new GeometryBuilder(), road: new GeometryBuilder(), mark: new GeometryBuilder(), paved: new GeometryBuilder(), nat: new GeometryBuilder(), neon: new GeometryBuilder(), sign: new GeometryBuilder(), pool: new GeometryBuilder(), prop: new GeometryBuilder() };
      this.chunks.set(k, c);
    }
    return c;
  }

  ctx() {
    const self = this;
    return {
      h: (x, z) => self.hm.height(x, z),
      bld: (x, z) => self.chunk(x, z).bld,
      paved: (x, z) => self.chunk(x, z).paved,
      nat: (x, z) => self.chunk(x, z).nat,
      neon: (x, z) => self.chunk(x, z).neon,
      pool: (x, z) => self.chunk(x, z).pool,
      propB: (x, z) => self.chunk(x, z).prop,
      collideRect: (x0, z0, x1, z1, y0, y1, kind) => { self.col.addRect(x0, z0, x1, z1, y0, y1, kind); },
      collideCircle: (x, z, r, y0, y1, kind, breakable) => self.col.addCircle(x, z, r, y0, y1, kind, breakable),
      prop: (type, x, z, opts = {}) => self.addProp(type, x, z, opts),
      aviationLight: (x, y, z) => self.aviation.push([x, y, z]),
      smokeStack: (x, y, z) => self.smoke.push([x, y, z]),
      sign: (text, front, x0, z0, x1, z1, yLo, yHi, color) => self.addSign(text, front, x0, z0, x1, z1, yLo, yHi, color),
      flatSign: (text, x, y, z, w, h, rotY, color) => self.flatSign(text, x, y, z, w, h, rotY, color),
      poi: (id, data) => { self.pois[id] = data; },
      dynamic: (obj, update) => self.dynamic.push({ obj, update }),
      R: self.R,
      city: self,
    };
  }

  addProp(type, x, z, { y = null, rot = 0, s = 1, c = 0, collide = true } = {}) {
    if (stuntLaneAt(x, z, 3) || helipadAt(x, z, 4)) return;
    const gy = y ?? this.hm.height(x, z) + (this.onBlock(x, z) ? 0.15 : 0);
    if (!this.props[type]) this.props[type] = [];
    const p = { x, y: gy, z, rot, s, c, type, broken: false };
    this.props[type].push(p);
    if (collide) {
      const spec = PROP_COLLIDE[type];
      if (spec) p.collider = this.col.addCircle(x, z, spec.r * s, gy, gy + spec.h * s, type, spec.breakable, p);
    }
    return p;
  }

  // Vertical neon fin sign on a building front.
  addSign(text, front, x0, z0, x1, z1, yLo, yHi, color) {
    const idx = Math.max(0, SIGN_TEXTS.indexOf(text));
    const b = this.chunk((x0 + x1) / 2, (z0 + z1) / 2).sign;
    const v0 = 1 - (idx + 1) / 32, v1 = 1 - idx / 32;
    const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
    const cl = color || [1, 1, 1];
    // vertical fin perpendicular to facade, text readable from both sides (rotated text)
    const fin = 0.9;
    if (front === 'E' || front === 'W') {
      const x = front === 'E' ? x1 + 0.2 : x0 - 0.2, xo = front === 'E' ? x + fin * 2 : x - fin * 2;
      const zc = cz;
      b.quad([x, yLo, zc], [xo, yLo, zc], [xo, yHi, zc], [x, yHi, zc], cl, [[0, v0], [0, v1], [1, v1], [1, v0]]);
      b.quad([xo, yLo, zc + 0.01], [x, yLo, zc + 0.01], [x, yHi, zc + 0.01], [xo, yHi, zc + 0.01], cl, [[0, v1], [0, v0], [1, v0], [1, v1]]);
      this.chunk(cx, cz).bld.box(Math.min(x, xo), yLo - 0.3, zc - 0.25, Math.max(x, xo), yHi + 0.3, zc - 0.05, color);
    } else {
      const z = front === 'S' ? z1 + 0.2 : z0 - 0.2, zo = front === 'S' ? z + fin * 2 : z - fin * 2;
      const xc = cx;
      b.quad([xc, yLo, z], [xc, yLo, zo], [xc, yHi, zo], [xc, yHi, z], cl, [[0, v0], [0, v1], [1, v1], [1, v0]]);
      b.quad([xc + 0.01, yLo, zo], [xc + 0.01, yLo, z], [xc + 0.01, yHi, z], [xc + 0.01, yHi, zo], cl, [[0, v1], [0, v0], [1, v0], [1, v1]]);
    }
  }
  // Flat horizontal-text sign facing direction rotY (0 = facing +Z).
  flatSign(text, x, y, z, w, h, rotY, color = [1, 1, 1]) {
    const idx = Math.max(0, SIGN_TEXTS.indexOf(text));
    const b = this.chunk(x, z).sign;
    const v0 = 1 - (idx + 1) / 32, v1 = 1 - idx / 32;
    const c = Math.cos(rotY), s = Math.sin(rotY);
    const rx = c * w / 2, rz = -s * w / 2; // right vector for facing (s,c)
    const a = [x - rx, y, z - rz], bb = [x + rx, y, z + rz], cc = [x + rx, y + h, z + rz], d = [x - rx, y + h, z - rz];
    b.quad(a, bb, cc, d, color, [[0, v0], [1, v0], [1, v1], [0, v1]]);
  }

  // ------------------------------------------------------------ blocks
  computeBlocks() {
    for (let j = 0; j < GRID_Z.length - 1; j++) {
      for (let i = 0; i < GRID_X.length - 1; i++) {
        const tW = ROAD_TYPES[gridRoadTypeX(GRID_X[i])], tE = ROAD_TYPES[gridRoadTypeX(GRID_X[i + 1])];
        const tN = ROAD_TYPES[gridRoadTypeZ(GRID_Z[j])], tS = ROAD_TYPES[gridRoadTypeZ(GRID_Z[j + 1])];
        const ox0 = GRID_X[i] + tW.half, ox1 = GRID_X[i + 1] - tE.half;
        const oz0 = GRID_Z[j] + tN.half, oz1 = GRID_Z[j + 1] - tS.half;
        const cx = (ox0 + ox1) / 2, cz = (oz0 + oz1) / 2;
        const district = districtAt(cx, cz);
        const blk = {
          i, j, ox0, ox1, oz0, oz1, district,
          lx0: ox0 + tW.sidewalk, lx1: ox1 - tE.sidewalk, lz0: oz0 + tN.sidewalk, lz1: oz1 - tS.sidewalk,
          sw: { W: tW.sidewalk, E: tE.sidewalk, N: tN.sidewalk, S: tS.sidewalk },
          special: specialBlock(i, j) || (i === 13 && j === 0 ? 'viewpoint' : null),
          park: isParkBlock(i, j), cx, cz,
        };
        this.blocks.push(blk);
      }
    }
    this.blockIndex = (i, j) => this.blocks[j * (GRID_X.length - 1) + i];
  }

  // Raised (sidewalk level) surface test.
  onBlock(x, z) {
    if (x < GRID_X[0] || x >= GRID_X[GRID_X.length - 1] || z < GRID_Z[0] || z >= GRID_Z[GRID_Z.length - 1]) return false;
    let lo = 0, hi = GRID_X.length - 1;
    while (hi - lo > 1) { const m = (lo + hi) >> 1; if (GRID_X[m] <= x) lo = m; else hi = m; }
    const i = lo;
    lo = 0; hi = GRID_Z.length - 1;
    while (hi - lo > 1) { const m = (lo + hi) >> 1; if (GRID_Z[m] <= z) lo = m; else hi = m; }
    const b = this.blocks[lo * (GRID_X.length - 1) + i];
    return !!b && x >= b.ox0 && x <= b.ox1 && z >= b.oz0 && z <= b.oz1;
  }
  blockAt(x, z) {
    for (const b of this.blocks) if (x >= b.ox0 && x <= b.ox1 && z >= b.oz0 && z <= b.oz1) return b;
    return null;
  }

  // ------------------------------------------------------------ build all
  build(progress = () => {}) {
    const t0 = performance.now();
    this.computeBlocks();
    progress(0.05, '도로 포장 중');
    this.buildRoads();
    progress(0.2, '인도와 부지 만드는 중');
    const C = this.ctx();
    for (const b of this.blocks) this.buildBlockGround(C, b);
    progress(0.3, '건물 세우는 중');
    let n = 0;
    for (const b of this.blocks) {
      try { this.buildBlock(C, b); } catch (e) { log.error('block build failed', b.i, b.j, e); }
      if (++n % 40 === 0) progress(0.3 + 0.4 * n / this.blocks.length, '건물 세우는 중');
    }
    progress(0.72, '랜드마크와 해변 만드는 중');
    LM.outsideLandmarks(C, this);
    this.placeStreetProps(C);
    this.placeNature(C);
    log.info('City generated', { chunks: this.chunks.size, buildings: this.buildingCount, rects: this.col.rects.length, circles: this.col.circles.length, ms: Math.round(performance.now() - t0) });
  }

  // ------------------------------------------------------------ roads
  buildRoads() {
    const hm = this.hm;
    for (const e of this.net.edges) {
      const sp = e.spec, col = ROAD_COLUMNS[e.type];
      const s0 = e.trimA, s1 = e.length - e.trimB;
      if (s1 - s0 < 0.5) continue;
      const step = e.type === 'mountain' || e.type === 'highway' ? 5 : 8;
      const N = Math.max(1, Math.ceil((s1 - s0) / step));
      let prev = null;
      for (let k = 0; k <= N; k++) {
        const s = s0 + (s1 - s0) * k / N;
        const p = e.sample(s);
        const nx = -p.dz, nz = p.dx; // right normal
        const L = [p.x - nx * sp.half, p.z - nz * sp.half], Rr = [p.x + nx * sp.half, p.z + nz * sp.half];
        const yl = hm.height(L[0], L[1]) + 0.03, yr = hm.height(Rr[0], Rr[1]) + 0.03, yc = hm.height(p.x, p.z) + 0.03;
        const ym = Math.max(yc, (yl + yr) / 2);
        const cur = { L: [L[0], Math.max(yl, ym - 0.3), L[1]], R: [Rr[0], Math.max(yr, ym - 0.3), Rr[1]], v: s / ROAD_V_METERS };
        if (prev) {
          const b = this.chunk(p.x, p.z).road;
          const u0 = (col + 0.02) / 8, u1 = (col + 0.98) / 8;
          // wound so the face points up (was facing down and got back-face culled)
          b.quad(prev.R, cur.R, cur.L, prev.L, [1, 1, 1], [[u1, prev.v], [u1, cur.v], [u0, cur.v], [u0, prev.v]]);
        }
        prev = cur;
      }
      // Highway/mountain guard rails & highway median barrier
      if (e.type === 'highway' || e.type === 'mountain') this.guardRails(e, s0, s1);
    }
    // Intersection patches and markings.
    for (const n of this.net.nodes) {
      if (n.degree < 3 && n.control !== 'signal' && n.control !== 'stop') continue;
      let hx = 0, hz = 0;
      for (const { edge } of n.edges) {
        const a = edge.pts[0], b = edge.pts[edge.pts.length - 1];
        const vertical = Math.abs(b[0] - a[0]) < Math.abs(b[1] - a[1]);
        if (vertical) hx = Math.max(hx, edge.spec.half); else hz = Math.max(hz, edge.spec.half);
      }
      if (!n.grid) { hx = hz = n.size; }
      const b = this.chunk(n.x, n.z).road;
      const startV = b.vertexCount;
      b.terrainQuad(n.x - hx, n.z - hz, n.x + hx, n.z + hz, (x, z) => this.hm.height(x, z), 0.035, [1, 1, 1], 6);
      for (let v = startV; v < b.vertexCount; v++) {
        const x = b.pos[v * 3], z = b.pos[v * 3 + 2];
        b.uv[v * 2] = (ROAD_COLUMNS.plain + 0.05 + 0.9 * ((x - (n.x - hx)) / (2 * hx))) / 8;
        b.uv[v * 2 + 1] = z / ROAD_V_METERS;
      }
      if (n.grid && (n.control === 'signal' || n.control === 'stop')) this.crosswalks(n, hx, hz);
    }
  }

  guardRails(e, s0, s1) {
    const sp = e.spec;
    const step = 6, N = Math.max(1, Math.ceil((s1 - s0) / step));
    const rail = C3('#b0b4b8');
    const isHw = e.type === 'highway';
    let prev = null;
    for (let k = 0; k <= N; k++) {
      const s = s0 + (s1 - s0) * k / N, p = e.sample(s), nx = -p.dz, nz = p.dx;
      const offs = isHw ? [-(sp.half - 0.3), sp.half - 0.3, 0] : [-(sp.half - 0.2), sp.half - 0.2];
      const cur = offs.map((o) => { const x = p.x + nx * o, z = p.z + nz * o; return [x, this.hm.height(x, z), z]; });
      if (prev) {
        const b = this.chunk(p.x, p.z).prop;
        for (let q = 0; q < cur.length; q++) {
          const a = prev[q], c = cur[q];
          const hgt = q === 2 ? 0.9 : 0.75, col = q === 2 ? C3('#c8c6c0') : rail;
          b.quad([a[0], a[1] + hgt - 0.35, a[2]], [c[0], c[1] + hgt - 0.35, c[2]], [c[0], c[1] + hgt, c[2]], [a[0], a[1] + hgt, a[2]], col);
          b.quad([c[0], c[1] + hgt - 0.35, c[2]], [a[0], a[1] + hgt - 0.35, a[2]], [a[0], a[1] + hgt, a[2]], [c[0], c[1] + hgt, c[2]], col);
          if (q === 2) b.quad([a[0], a[1], a[2]], [c[0], c[1], c[2]], [c[0], c[1] + hgt - 0.35, c[2]], [a[0], a[1] + hgt - 0.35, a[2]], col);
          if (q === 2) b.quad([c[0], c[1], c[2]], [a[0], a[1], a[2]], [a[0], a[1] + hgt - 0.35, a[2]], [c[0], c[1] + hgt - 0.35, c[2]], col);
        }
        // colliders along the rails (circles every segment)
        if (k % 2 === 0) for (let q = 0; q < cur.length; q++) this.col.addCircle(cur[q][0], cur[q][2], 0.35, cur[q][1] - 1, cur[q][1] + 1, 'rail');
      }
      prev = cur;
    }
  }

  crosswalks(n, hx, hz) {
    const b = this.chunk(n.x, n.z).mark;
    const white = [0.92, 0.92, 0.9];
    for (const { edge, dir } of n.edges) {
      const other = dir === 1 ? edge.pts[1] : edge.pts[edge.pts.length - 2];
      let dx = other[0] - n.x, dz = other[1] - n.z; const l = Math.hypot(dx, dz); dx /= l; dz /= l;
      const vertical = Math.abs(dz) > Math.abs(dx);
      const trim = vertical ? hz : hx;
      const half = edge.spec.half;
      const nx = -dz, nz = dx;
      // zebra stripes from trim+0.6 to trim+3.6
      const d0 = trim + 0.6, d1 = trim + 3.6;
      for (let o = -half + 0.6; o < half - 0.5; o += 1.1) {
        const p = (d, oo) => { const x = n.x + dx * d + nx * oo, z = n.z + dz * d + nz * oo; return [x, this.hm.height(x, z) + 0.06, z]; };
        b.quad(p(d0, o), p(d0, o + 0.55), p(d1, o + 0.55), p(d1, o), white);
      }
      // stop line on the incoming side (right side of the incoming traffic = left of outgoing dir)
      if (n.control === 'signal' || n.control === 'stop') {
        const p = (d, oo) => { const x = n.x + dx * d + nx * oo, z = n.z + dz * d + nz * oo; return [x, this.hm.height(x, z) + 0.06, z]; };
        const ds = trim + 4.0;
        b.quad(p(ds, -half + edge.spec.shoulder), p(ds, -edge.spec.median / 2 - 0.1), p(ds + 0.45, -edge.spec.median / 2 - 0.1), p(ds + 0.45, -half + edge.spec.shoulder), white);
      }
    }
  }

  // ------------------------------------------------------------ block ground
  buildBlockGround(C, b) {
    const hfn = (x, z) => this.hm.height(x, z);
    const d = b.district;
    const swCol = d === 'coastal' || d === 'luxury' ? COL.sidewalkWarm : COL.sidewalk;
    const P = this.chunk(b.cx, b.cz).paved;
    const y = 0.15;
    // sidewalk ring
    P.terrainQuad(b.ox0, b.oz0, b.ox1, b.lz0, hfn, y, swCol, 10);
    P.terrainQuad(b.ox0, b.lz1, b.ox1, b.oz1, hfn, y, swCol, 10);
    P.terrainQuad(b.ox0, b.lz0, b.lx0, b.lz1, hfn, y, swCol, 10);
    P.terrainQuad(b.lx1, b.lz0, b.ox1, b.lz1, hfn, y, swCol, 10);
    // curbs
    const curbCol = d === 'coastal' ? COL.curbYellow : COL.curb;
    const curb = (ax, az, bx, bz) => {
      const L = Math.hypot(bx - ax, bz - az), n = Math.max(1, Math.ceil(L / 10));
      for (let k = 0; k < n; k++) {
        const x0 = ax + (bx - ax) * k / n, z0 = az + (bz - az) * k / n, x1 = ax + (bx - ax) * (k + 1) / n, z1 = az + (bz - az) * (k + 1) / n;
        const h0 = hfn(x0, z0), h1 = hfn(x1, z1);
        P.quad([x0, h0, z0], [x1, h1, z1], [x1, h1 + y, z1], [x0, h0 + y, z0], curbCol);
      }
    };
    curb(b.ox0, b.oz0, b.ox0, b.oz1); curb(b.ox0, b.oz1, b.ox1, b.oz1); curb(b.ox1, b.oz1, b.ox1, b.oz0); curb(b.ox1, b.oz0, b.ox0, b.oz0);
    // lot
    const grassy = b.park || d === 'residential' || d === 'luxury' || b.special === 'viewpoint';
    if (grassy) {
      const g = d === 'luxury' ? COL.grassLux : COL.grass;
      this.chunk(b.cx, b.cz).nat.terrainQuad(b.lx0, b.lz0, b.lx1, b.lz1, hfn, y, g, 10);
    } else {
      const c = d === 'industrial' || d === 'port' ? COL.asphaltLot : d === 'cbd' ? COL.plaza : d === 'coastal' ? COL.sidewalkWarm : COL.sidewalk;
      P.terrainQuad(b.lx0, b.lz0, b.lx1, b.lz1, hfn, y - 0.005, c, 12);
    }
  }

  // ------------------------------------------------------------ block contents
  buildBlock(C, b) {
    const R = rng(1000 + b.i * 97 + b.j * 31);
    C.R = R;
    if (b.special) { LM.specialBlock(C, R, b, this); this.buildingCount++; return; }
    if (b.park) { LM.park(C, R, b, this); return; }
    const { lx0, lz0, lx1, lz1 } = b;
    const W = lx1 - lx0, D = lz1 - lz0;
    switch (b.district) {
      case 'cbd': {
        const dist = Math.hypot(b.cx, b.cz);
        const hmax = 70 + 230 * smoothstep(480, 40, dist);
        if (R.chance(0.12)) { this.perimeter(C, R, b, [22, 30], [24, 40], (x0, z0, x1, z1, f) => BLD.midrise(C, R, x0, z0, x1, z1, R.int(6, 14), 'office', f)); LM.plazaTrees(C, R, b); break; }
        const split = R.pick([1, 2, 2, 4, 4]);
        const parts = splitRect(lx0, lz0, lx1, lz1, split, R);
        for (const p of parts) {
          const m = R.range(2, 5);
          const h = clamp(hmax * R.range(0.45, 1.05), 45, 300);
          BLD.tower(C, R, p[0] + m, p[1] + m, p[2] - m, p[3] - m, h, 'cbd');
          this.buildingCount++;
        }
        break;
      }
      case 'midtown': {
        this.perimeter(C, R, b, [20, 32], [18, 34], (x0, z0, x1, z1, f) => {
          const apt = R.chance(0.55);
          BLD.midrise(C, R, x0, z0, x1, z1, apt ? R.int(4, 9) : R.int(5, 13), apt ? 'apartment' : 'office', f);
        });
        LM.courtyard(C, R, b, 32);
        break;
      }
      case 'coastal': {
        const oceanFront = b.i === 14;
        if (!oceanFront && R.chance(0.5)) {
          // Miami-style white condo towers
          const parts = splitRect(lx0, lz0, lx1, lz1, 2, R);
          for (const p of parts) { BLD.condoTower(C, R, p[0] + 4, p[1] + 4, p[2] - 4, p[3] - 4, R.range(60, 150)); this.buildingCount++; }
          break;
        }
        this.perimeter(C, R, b, [24, 30], [22, 34], (x0, z0, x1, z1, f) => {
          if (f === 'E' || (oceanFront && R.chance(0.5)) || R.chance(0.35)) BLD.artDeco(C, R, x0, z0, x1, z1, f);
          else BLD.midrise(C, R, x0, z0, x1, z1, R.int(3, 7), 'apartment', f);
          if (f === 'E' && oceanFront) LM.cafeUmbrellas(C, R, x1, z0, z1);
        });
        LM.courtyard(C, R, b, 26, true);
        break;
      }
      case 'luxury': {
        const parts = splitRect(lx0, lz0, lx1, lz1, R.chance(0.5) ? 4 : 2, R);
        for (const p of parts) LM.estate(C, R, p, b);
        break;
      }
      case 'residential': {
        if (R.chance(0.28)) {
          this.perimeter(C, R, b, [18, 24], [22, 34], (x0, z0, x1, z1, f) => BLD.midrise(C, R, x0, z0, x1, z1, R.int(3, 7), 'apartment', f));
          LM.courtyard(C, R, b, 22);
        } else {
          this.perimeter(C, R, b, [28, 34], [17, 23], (x0, z0, x1, z1, f) => LM.houseLot(C, R, x0, z0, x1, z1, f));
        }
        break;
      }
      case 'industrial':
      case 'port': {
        const parts = splitRect(lx0, lz0, lx1, lz1, R.pick([2, 4]), R);
        for (const p of parts) {
          const m = 6;
          const r = [p[0] + m, p[1] + m, p[2] - m, p[3] - m];
          if (b.district === 'port' && R.chance(0.5)) { LM.containerYard(C, R, r); continue; }
          if (R.chance(0.35)) BLD.factory(C, R, r[0], r[1], r[2] - 10, r[3]);
          else BLD.warehouse(C, R, r[0], r[1], r[2], r[3]);
          this.buildingCount++;
          if (R.chance(0.6)) LM.containerRow(C, R, r[0], r[3] + 1, r[2], r[3] + 4);
        }
        break;
      }
      default: break;
    }
    void W; void D;
  }

  // Split block lot into perimeter parcels; calls gen(x0,z0,x1,z1,front).
  perimeter(C, R, b, depthR, frontR, gen) {
    const { lx0, lz0, lx1, lz1 } = b;
    const W = lx1 - lx0, D = lz1 - lz0;
    let d = R.range(depthR[0], depthR[1]);
    const sides = [];
    if (D < 2 * d + 6) d = D / 2 - 1;
    sides.push(['N', lx0, lz0, lx1, lz0 + d, true]);
    sides.push(['S', lx0, lz1 - d, lx1, lz1, true]);
    if (D - 2 * d > 16 && W > 2 * d + 10) {
      sides.push(['W', lx0, lz0 + d + 1, lx0 + d, lz1 - d - 1, false]);
      sides.push(['E', lx1 - d, lz0 + d + 1, lx1, lz1 - d - 1, false]);
    }
    for (const [f, x0, z0, x1, z1, alongX] of sides) {
      const len = alongX ? x1 - x0 : z1 - z0;
      let pos = 0;
      while (pos < len - 8) {
        let w = R.range(frontR[0], frontR[1]);
        if (len - pos - w < frontR[0] * 0.7) w = len - pos;
        const gap = R.range(0, 1.5);
        const a = pos + gap * 0.5, c = Math.min(len, pos + w) - gap * 0.5;
        if (c - a > 6) {
          try {
            if (alongX) gen(x0 + a, z0, x0 + c, z1, f); else gen(x0, z0 + a, x1, z0 + c, f);
            this.buildingCount++;
          } catch (e) { log.warn('parcel failed', e); }
        }
        pos += w;
      }
    }
  }

  // ------------------------------------------------------------ street props
  placeStreetProps(C) {
    const R = rng(77);
    for (const e of this.net.edges) {
      const sp = e.spec;
      if (e.type === 'mountain') continue;
      const spacing = e.type === 'highway' ? 46 : e.type === 'boulevard' ? 24 : 32;
      const s0 = e.trimA + 10, s1 = e.length - e.trimB - 10;
      for (let s = s0, k = 0; s < s1; s += spacing, k++) {
        const p = e.sample(s);
        const nx = -p.dz, nz = p.dx;
        if (e.type === 'highway') {
          const x = p.x, z = p.z;
          this.addProp('lampDouble', x, z, { rot: Math.atan2(p.dx, p.dz) });
          continue;
        }
        for (const side of [-1, 1]) {
          if ((k + (side > 0 ? 1 : 0)) % 2 && e.type === 'street') continue;
          const off = sp.half + 0.7;
          const x = p.x + nx * off * side, z = p.z + nz * off * side;
          if (x > OCEAN_BLVD_X + 3 && e.type !== 'boulevard') continue;
          // lamp faces the road
          this.addProp('lamp', x, z, { rot: Math.atan2(-nx * side, -nz * side) });
        }
        // boulevard median palms
        if (e.type === 'boulevard') this.addProp('palm', p.x, p.z, { s: R.range(0.9, 1.2), rot: R() * 6.28, y: this.hm.height(p.x, p.z) + 0.1 });
      }
      // street trees on sidewalks
      if (e.type === 'street' || e.type === 'avenue' || e.type === 'boulevard') {
        for (let s = s0 + 8; s < s1; s += R.range(14, 22)) {
          const p = e.sample(s); const nx = -p.dz, nz = p.dx;
          for (const side of [-1, 1]) {
            const off = sp.half + Math.min(sp.sidewalk - 1.2, 2.6);
            const x = p.x + nx * off * side, z = p.z + nz * off * side;
            const d = districtAt(x, z);
            if (d === 'industrial' || d === 'port' || d === 'outskirts' || d === 'beach' || d === 'ocean') continue;
            if (this.col.insideBuilding(x, z, 1.5)) continue;
            if (d === 'cbd' && R.chance(0.5)) continue;
            const palm = d === 'coastal' || d === 'luxury' || (d === 'midtown' && R.chance(0.3));
            this.addProp(palm ? 'palm' : 'tree', x, z, { s: R.range(0.85, 1.2), rot: R() * 6.28, c: R.int(0, 3) });
          }
        }
      }
    }
    // Traffic signals / stop signs at nodes.
    for (const n of this.net.nodes) {
      if (!n.grid || (n.control !== 'signal' && n.control !== 'stop')) continue;
      for (const { edge, dir } of n.edges) {
        const other = dir === 1 ? edge.pts[1] : edge.pts[edge.pts.length - 2];
        let dx = other[0] - n.x, dz = other[1] - n.z; const l = Math.hypot(dx, dz); dx /= l; dz /= l;
        // incoming traffic travels -d; its right side is ( dz, -dx )*... pole on the right of incoming traffic
        const trim = this.net.stopOffset(edge, n);
        const rx = dz, rz = -dx; // right of incoming direction (-dx,-dz)
        const px = n.x + dx * (trim - 3.2) + rx * (edge.spec.half + 1.0);
        const pz = n.z + dz * (trim - 3.2) + rz * (edge.spec.half + 1.0);
        const rot = Math.atan2(dx, dz); // faces the incoming traffic
        if (n.control === 'signal') {
          const p = this.addProp('signal', px, pz, { rot, s: edge.spec.half / 7.5 });
          p.node = n; p.axis = Math.abs(dz) >= Math.abs(dx) ? 'A' : 'B'; p.reach = edge.spec.half;
        } else this.addProp('stopSign', px, pz, { rot });
      }
    }
  }

  // ------------------------------------------------------------ nature (outskirts, beach)
  placeNature(C) {
    const R = rng(4242);
    const hm = this.hm;
    for (let z = WORLD.min + 20; z < WORLD.max - 20; z += 17) {
      for (let x = WORLD.min + 20; x < WORLD.max - 20; x += 17) {
        const jx = x + (hash2(x, z) - 0.5) * 14, jz = z + (hash2(z, x) - 0.5) * 14;
        const d = districtAt(jx, jz);
        if (d !== 'outskirts') continue;
        if (hm.roadDist(jx, jz) < 6) continue;
        const h = hm.height(jx, jz);
        if (h < 0.5) continue;
        const nrm = hm.normal(jx, jz);
        if (nrm[1] < 0.72) continue;
        const dens = 0.35 + 0.45 * smoothstep(5, 60, h);
        if (hash2(jx * 3, jz * 7) > dens) continue;
        const pine = h > 45 || hash2(jx, jz * 3) < 0.35;
        this.addProp(pine ? 'pine' : 'tree', jx, jz, { s: R.range(0.8, 1.4), rot: R() * 6.28, c: R.int(0, 3), y: h });
        if (hash2(jx * 5, jz) < 0.15) this.addProp('bush', jx + 3, jz + 2, { s: R.range(0.7, 1.3), y: hm.height(jx + 3, jz + 2), collide: false });
      }
    }
    // Beach: palms near the promenade, umbrellas in rows (Miami photo), lifeguard towers.
    for (let z = -1060; z < 680; z += 9) {
      const xs = OCEAN_BLVD_X + 13 + (hash2(z, 3) - 0.5) * 3;
      if (hash2(z, 9) < 0.65 && Math.abs(z + 108) > 14) this.addProp('palm', xs, z, { s: R.range(0.9, 1.3), rot: R() * 6.28, y: hm.height(xs, z) });
    }
    for (let z = -1000; z < 640; z += 7) {
      if (Math.abs(z + 108) < 30 || (z > 300 && z < 360)) continue;
      const cx = coastX(z);
      for (const off of [-38, -30]) {
        const x = cx + off;
        if (x < OCEAN_BLVD_X + 24) continue;
        if (hash2(z * 3, off) < 0.8) this.addProp('umbrella', x, z, { c: (Math.floor(z / 80) % 2 + 2) % 2 === 0 ? 0 : 1, y: hm.height(x, z), rot: 0 });
      }
    }
    // Promenade path along beach (paved strip).
    for (let z = GRID_Z[0]; z < 690; z += 20) {
      const x0 = OCEAN_BLVD_X + ROAD_TYPES.boulevard.half, x1 = x0 + 6;
      this.chunk(x0, z).paved.terrainQuad(x0, z, x1, Math.min(z + 20, 690), (x, zz) => hm.height(x, zz), 0.06, COL.sidewalkWarm, 10);
    }
  }

  // ------------------------------------------------------------ meshes
  finalize(scene, quality) {
    const mats = {
      bld: facadeMaterial(quality), road: roadMaterial(ROAD_TYPES), paved: pavedMaterial(), nat: naturalMaterial(), neon: neonMaterial(),
      mark: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 }),
      pool: new THREE.MeshStandardMaterial({ color: 0x3fc6e0, roughness: 0.05, metalness: 0.1, emissive: 0x0a3a48 }),
      prop: propMaterial({ roughness: 0.7 }),
      sign: signMaterial(),
    };
    mats.mark.onBeforeCompile = (sh) => {
      sh.uniforms.uWet = U.uWet;
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform float uWet;')
        .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix(roughnessFactor, 0.15, uWet);');
    };
    this.materials = mats;
    const group = new THREE.Group();
    group.name = 'city';
    this.meshes = [];
    for (const c of this.chunks.values()) {
      for (const k of Object.keys(mats)) {
        const b = c[k];
        if (!b || b.vertexCount === 0) continue;
        const g = b.build();
        const m = new THREE.Mesh(g, mats[k]);
        m.matrixAutoUpdate = false;
        m.castShadow = k === 'bld' || k === 'prop';
        m.receiveShadow = k !== 'neon' && k !== 'sign';
        m.userData.kind = k;
        group.add(m);
        this.meshes.push(m);
        c[k] = null; // free builder memory
      }
    }
    scene.add(group);
    this.group = group;
    for (const d of this.dynamic) scene.add(d.obj);
    void quality;
  }

  update(dt, t) {
    for (const d of this.dynamic) d.update?.(dt, t);
  }
}

// Split rect into n (1,2,4) parts.
function splitRect(x0, z0, x1, z1, n, R) {
  if (n === 1) return [[x0, z0, x1, z1]];
  const W = x1 - x0, D = z1 - z0;
  if (n === 2) {
    if (W >= D) { const m = x0 + W * R.range(0.42, 0.58); return [[x0, z0, m, z1], [m, z0, x1, z1]]; }
    const m = z0 + D * R.range(0.42, 0.58); return [[x0, z0, x1, m], [x0, m, x1, z1]];
  }
  const mx = x0 + W * R.range(0.42, 0.58), mz = z0 + D * R.range(0.42, 0.58);
  return [[x0, z0, mx, mz], [mx, z0, x1, mz], [x0, mz, mx, z1], [mx, mz, x1, z1]];
}
export { splitRect };

// Collider sizes for props (radius, height, breakable by cars).
export const PROP_COLLIDE = {
  tree: { r: 0.45, h: 6, breakable: false }, palm: { r: 0.4, h: 9, breakable: false }, pine: { r: 0.5, h: 8, breakable: false },
  lamp: { r: 0.18, h: 7, breakable: true }, lampDouble: { r: 0.25, h: 10, breakable: false }, signal: { r: 0.22, h: 6, breakable: true },
  stopSign: { r: 0.1, h: 2.4, breakable: true }, bench: { r: 0.6, h: 0.9, breakable: true }, hydrant: { r: 0.2, h: 0.8, breakable: true },
  umbrella: { r: 0.15, h: 2.4, breakable: true }, container: { r: 1.3, h: 2.6, breakable: false },
  trash: { r: 0.3, h: 1, breakable: true },
};

let _signMat = null;
function signMaterial() {
  if (_signMat) return _signMat;
  const c = document.createElement('canvas'); c.width = 1024; c.height = 2048;
  const ctx = c.getContext('2d');
  ctx.clearRect(0, 0, 1024, 2048);
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  SIGN_TEXTS.forEach((t, i) => {
    const y = i * 64 + 32;
    ctx.font = `bold ${t.length > 10 ? 44 : 54}px "Arial Black", Arial, sans-serif`;
    ctx.shadowColor = 'rgba(255,255,255,0.9)'; ctx.shadowBlur = 10;
    ctx.fillStyle = '#ffffff';
    ctx.fillText(t, 512, y);
  });
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  _signMat = new THREE.MeshBasicMaterial({ map: tex, vertexColors: true, transparent: true, alphaTest: 0.15, side: THREE.DoubleSide, toneMapped: false, depthWrite: false });
  _signMat.onBeforeCompile = (sh) => {
    sh.uniforms.uNight = U.uNight;
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform float uNight;')
      .replace('#include <color_fragment>', '#include <color_fragment>\n diffuseColor.rgb *= 0.7 + uNight * 1.6;');
  };
  return _signMat;
}
