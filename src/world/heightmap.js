// Heightmap: raw terrain + roads stamped flat. Single source of truth for
// ground height (player, cars, NPCs, meshes all sample this).
import { WORLD, rawHeight, PIERS, DECKS, GRID_X, GRID_Z, ROAD_TYPES, STUNTS, rampProfile } from './layout.js';
import { clamp, smoothstep } from '../utils/math.js';

export class HeightMap {
  constructor(res = 4) {
    this.res = res;
    this.n = Math.round(WORLD.size / res) + 1;
    this.min = WORLD.min;
    this.data = new Float32Array(this.n * this.n);
    const n = this.n;
    for (let j = 0; j < n; j++) {
      const z = this.min + j * res;
      for (let i = 0; i < n; i++) this.data[j * n + i] = rawHeight(this.min + i * res, z);
    }
  }

  // Flatten terrain under roads. Node heights are pinned so that all roads
  // meeting at a node agree.
  stampRoads(net) {
    const n = this.n, res = this.res;
    const raw = this.data.slice();
    const nodeH = new Map();
    const smoothRaw = (x, z, r) => {
      let s = 0, c = 0;
      for (let dz = -r; dz <= r; dz += r / 2) for (let dx = -r; dx <= r; dx += r / 2) { s += this.sampleArr(raw, x + dx, z + dz); c++; }
      return s / c;
    };
    for (const node of net.nodes) nodeH.set(node.id, Math.max(smoothRaw(node.x, node.z, 16), node.highwaySide ? 0.2 : -10));
    const weight = new Float32Array(n * n);
    this.rd = new Float32Array(n * n).fill(999);
    const rd = this.rd;
    const target = new Float32Array(n * n);
    for (const e of net.edges) {
      const pts = e.pts, cum = e.cum, L = e.length;
      const ha = nodeH.get(e.a.id), hb = nodeH.get(e.b.id);
      // Profile: raw smoothed along the road, pinned at the ends.
      const prof = pts.map((p, k) => {
        const t = cum[k] / L;
        const lin = ha + (hb - ha) * t;
        const sr = smoothRaw(p[0], p[1], 20);
        const pin = Math.min(1, Math.min(cum[k], L - cum[k]) / 60);
        let h = lin + (sr - lin) * pin;
        if (e.type === 'highway' || e.type === 'boulevard') h = Math.max(h, 0.0);
        return h;
      });
      // extra smoothing pass
      const sm = prof.slice();
      for (let pass = 0; pass < 3; pass++) for (let k = 1; k < sm.length - 1; k++) sm[k] = (sm[k - 1] + sm[k] * 2 + sm[k + 1]) / 4;
      e.profile = sm;
      const core = e.spec.half + Math.max(e.spec.sidewalk, 2) + 1.5;
      const fall = e.type === 'mountain' || e.type === 'highway' ? 22 : 10;
      for (let k = 0; k < pts.length - 1; k++) {
        const ax = pts[k][0], az = pts[k][1], bx = pts[k + 1][0], bz = pts[k + 1][1];
        const minX = Math.min(ax, bx) - core - fall, maxX = Math.max(ax, bx) + core + fall;
        const minZ = Math.min(az, bz) - core - fall, maxZ = Math.max(az, bz) + core + fall;
        const i0 = Math.max(0, Math.floor((minX - this.min) / res)), i1 = Math.min(n - 1, Math.ceil((maxX - this.min) / res));
        const j0 = Math.max(0, Math.floor((minZ - this.min) / res)), j1 = Math.min(n - 1, Math.ceil((maxZ - this.min) / res));
        const dx = bx - ax, dz = bz - az, l2 = dx * dx + dz * dz || 1;
        for (let j = j0; j <= j1; j++) {
          const z = this.min + j * res;
          for (let i = i0; i <= i1; i++) {
            const x = this.min + i * res;
            const t = clamp(((x - ax) * dx + (z - az) * dz) / l2, 0, 1);
            const d = Math.hypot(ax + dx * t - x, az + dz * t - z);
            const idx0 = j * n + i;
            if (d - e.spec.half < rd[idx0]) rd[idx0] = d - e.spec.half;
            if (d > core + fall) continue;
            const w = d <= core ? 1 : smoothstep(core + fall, core, d);
            const idx = j * n + i;
            const h = sm[k] + (sm[k + 1] - sm[k]) * t;
            if (w > weight[idx] || (w === 1 && weight[idx] === 1 && Math.abs(h - raw[idx]) < Math.abs(target[idx] - raw[idx]))) {
              weight[idx] = w; target[idx] = h;
            }
          }
        }
      }
    }
    for (let k = 0; k < n * n; k++) if (weight[k] > 0) this.data[k] = raw[k] + (target[k] - raw[k]) * weight[k];
    // Piers are solid concrete platforms.
    for (const p of PIERS) this.fillRect(p.x0, p.z0, p.x1, p.z1, p.h);
    // Keep the city grid interior flat-ish under blocks (avoid spikes).
    this.nodeH = nodeH;
  }

  fillRect(x0, z0, x1, z1, h) {
    const n = this.n, res = this.res;
    const i0 = Math.max(0, Math.ceil((x0 - this.min) / res)), i1 = Math.min(n - 1, Math.floor((x1 - this.min) / res));
    const j0 = Math.max(0, Math.ceil((z0 - this.min) / res)), j1 = Math.min(n - 1, Math.floor((z1 - this.min) / res));
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) this.data[j * n + i] = h;
  }

  sampleArr(arr, x, z) {
    const n = this.n;
    const fx = clamp((x - this.min) / this.res, 0, n - 1.001), fz = clamp((z - this.min) / this.res, 0, n - 1.001);
    const i = Math.floor(fx), j = Math.floor(fz), tx = fx - i, tz = fz - j;
    const a = arr[j * n + i], b = arr[j * n + i + 1], c = arr[(j + 1) * n + i], d = arr[(j + 1) * n + i + 1];
    return (a + (b - a) * tx) * (1 - tz) + (c + (d - c) * tx) * tz;
  }
  // Terrain height (bilinear).
  height(x, z) { return this.sampleArr(this.data, x, z); }
  // Distance to the nearest road edge (negative = on the road surface). 999 if far.
  roadDist(x, z) {
    if (!this.rd) return 999;
    const i = Math.round((x - this.min) / this.res), j = Math.round((z - this.min) / this.res);
    if (i < 0 || j < 0 || i >= this.n || j >= this.n) return 999;
    return this.rd[j * this.n + i];
  }
  // Approximate normal.
  normal(x, z) {
    const e = 2;
    const hx = this.height(x + e, z) - this.height(x - e, z);
    const hz = this.height(x, z + e) - this.height(x, z - e);
    const l = Math.hypot(hx, 2 * e, hz);
    return [-hx / l, (2 * e) / l, -hz / l];
  }
}

// Ground query that also knows about raised blocks (sidewalk level) and decks.
export class Ground {
  constructor(hm, city) {
    this.hm = hm; this.city = city;
    this.ramps = [];
    // stunt ramps sit on whatever is under their lip (sand, pier deck)
    const ramps = STUNTS.map((s) => ({ ...s, base: Math.max(this.at(s.x, s.z), this.at(s.x + s.fx * s.L, s.z + s.fz * s.L)) }));
    this.ramps = ramps;
  }
  rampAt(x, z) {
    for (const r of this.ramps) {
      const dx = x - r.x, dz = z - r.z;
      const lz = dx * r.fx + dz * r.fz;
      if (lz < 0 || lz > r.L) continue;
      if (Math.abs(-dx * r.fz + dz * r.fx) > r.W / 2) continue;
      return { r, h: r.base + r.H * rampProfile(lz / r.L), t: lz / r.L };
    }
    return null;
  }
  // Highest walkable surface at (x,z) that is at most `step` above yRef.
  at(x, z, yRef = 1e9, step = 1.2) {
    let h = this.hm.height(x, z);
    if (this.city && this.city.onBlock(x, z)) h += 0.15;
    for (const d of DECKS) {
      if (x >= d.x0 && x <= d.x1 && z >= d.z0 && z <= d.z1 && d.h <= yRef + step && d.h > h) h = d.h;
    }
    if (this.ramps.length) { const r = this.rampAt(x, z); if (r && r.h <= yRef + step && r.h > h) h = r.h; }
    return h;
  }
}

export { GRID_X, GRID_Z, ROAD_TYPES };
