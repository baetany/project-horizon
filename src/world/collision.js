// Static collision world: axis-aligned rectangles (buildings) and circles
// (trees, poles) in a 2D spatial hash, each with a vertical extent.
const CELL = 16;

export class CollisionWorld {
  constructor() {
    this.rects = []; // {x0,z0,x1,z1,y0,y1,kind}
    this.circles = []; // {x,z,r,y0,y1,kind,breakable,prop,broken}
    this.grid = new Map();
    this._stamp = 0;
    this._marks = new Uint32Array(0);
  }
  _key(i, j) { return i * 73856093 ^ j * 19349663; }
  _cellAdd(x0, z0, x1, z1, ref) {
    const i0 = Math.floor(x0 / CELL), i1 = Math.floor(x1 / CELL), j0 = Math.floor(z0 / CELL), j1 = Math.floor(z1 / CELL);
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const k = this._key(i, j);
      let a = this.grid.get(k);
      if (!a) { a = []; this.grid.set(k, a); }
      a.push(ref);
    }
  }
  addRect(x0, z0, x1, z1, y0, y1, kind = 'building') {
    if (x1 < x0) [x0, x1] = [x1, x0];
    if (z1 < z0) [z0, z1] = [z1, z0];
    const r = { x0, z0, x1, z1, y0, y1, kind, id: this.rects.length };
    this.rects.push(r);
    this._cellAdd(x0, z0, x1, z1, r.id);
    return r;
  }
  addCircle(x, z, r, y0, y1, kind = 'pole', breakable = false, prop = null) {
    const c = { x, z, r, y0, y1, kind, breakable, prop, broken: false, id: this.circles.length };
    this.circles.push(c);
    this._cellAdd(x - r, z - r, x + r, z + r, -1 - c.id);
    return c;
  }
  // Calls fn(collider, isRect) for colliders overlapping the AABB (deduplicated).
  query(x0, z0, x1, z1, fn) {
    const total = this.rects.length + this.circles.length;
    if (this._marks.length < total) this._marks = new Uint32Array(total + 1024);
    const stamp = ++this._stamp;
    const i0 = Math.floor(x0 / CELL), i1 = Math.floor(x1 / CELL), j0 = Math.floor(z0 / CELL), j1 = Math.floor(z1 / CELL);
    const nr = this.rects.length;
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const a = this.grid.get(this._key(i, j));
      if (!a) continue;
      for (let k = 0; k < a.length; k++) {
        const id = a[k];
        const mi = id >= 0 ? id : nr + (-1 - id);
        if (this._marks[mi] === stamp) continue;
        this._marks[mi] = stamp;
        if (id >= 0) fn(this.rects[id], true); else { const c = this.circles[-1 - id]; if (!c.broken) fn(c, false); }
      }
    }
  }

  // Push a circle (x,z,radius) at height range [y, y+h] out of static geometry.
  // Returns corrected {x,z,hit,nx,nz}.
  resolveCircle(x, z, rad, y, h, ignoreBreakable = false) {
    let hit = false, nx = 0, nz = 0;
    for (let iter = 0; iter < 3; iter++) {
      let moved = false;
      this.query(x - rad, z - rad, x + rad, z + rad, (c, isRect) => {
        if (y + h <= c.y0 + 0.05 || y >= c.y1 - 0.05) return;
        if (isRect) {
          const cx = Math.max(c.x0, Math.min(x, c.x1)), cz = Math.max(c.z0, Math.min(z, c.z1));
          let dx = x - cx, dz = z - cz;
          let d2 = dx * dx + dz * dz;
          if (d2 >= rad * rad) return;
          if (d2 < 1e-8) {
            // center inside: push out along the smallest penetration
            const pl = x - c.x0, pr = c.x1 - x, pt = z - c.z0, pb = c.z1 - z;
            const m = Math.min(pl, pr, pt, pb);
            if (m === pl) { x = c.x0 - rad; dx = -1; dz = 0; } else if (m === pr) { x = c.x1 + rad; dx = 1; dz = 0; } else if (m === pt) { z = c.z0 - rad; dx = 0; dz = -1; } else { z = c.z1 + rad; dx = 0; dz = 1; }
            nx = dx; nz = dz; hit = true; moved = true; return;
          }
          const d = Math.sqrt(d2), pen = rad - d;
          dx /= d; dz /= d;
          x += dx * pen; z += dz * pen; nx = dx; nz = dz; hit = true; moved = true;
        } else {
          if (ignoreBreakable && c.breakable) return;
          let dx = x - c.x, dz = z - c.z;
          const d = Math.hypot(dx, dz), min = rad + c.r;
          if (d >= min) return;
          if (d < 1e-6) { dx = 1; dz = 0; } else { dx /= d; dz /= d; }
          x = c.x + dx * min; z = c.z + dz * min; nx = dx; nz = dz; hit = true; moved = true;
        }
      });
      if (!moved) break;
    }
    return { x, z, hit, nx, nz };
  }

  // Segment raycast (x0,y0,z0)->(x1,y1,z1) against rects (as boxes). Returns t in [0,1].
  raycast(x0, y0, z0, x1, y1, z1, pad = 0) {
    let best = 1;
    const dx = x1 - x0, dy = y1 - y0, dz = z1 - z0;
    this.query(Math.min(x0, x1) - pad, Math.min(z0, z1) - pad, Math.max(x0, x1) + pad, Math.max(z0, z1) + pad, (c, isRect) => {
      if (!isRect) return;
      let tmin = 0, tmax = best;
      const slab = (o, d, lo, hi) => {
        if (Math.abs(d) < 1e-9) return o >= lo && o <= hi;
        let t1 = (lo - o) / d, t2 = (hi - o) / d;
        if (t1 > t2) { const t = t1; t1 = t2; t2 = t; }
        if (t1 > tmin) tmin = t1;
        if (t2 < tmax) tmax = t2;
        return tmin <= tmax;
      };
      if (!slab(x0, dx, c.x0 - pad, c.x1 + pad)) return;
      if (!slab(z0, dz, c.z0 - pad, c.z1 + pad)) return;
      if (!slab(y0, dy, c.y0, c.y1 + pad)) return;
      if (tmin < best) best = Math.max(0, tmin);
    });
    return best;
  }

  // Is point inside any building (for spawn validation)?
  insideBuilding(x, z, margin = 0) {
    let inside = false;
    this.query(x - margin, z - margin, x + margin, z + margin, (c, isRect) => {
      if (inside) return;
      if (isRect) { if (x > c.x0 - margin && x < c.x1 + margin && z > c.z0 - margin && z < c.z1 + margin) inside = true; }
      else if (Math.hypot(x - c.x, z - c.z) < c.r + margin) inside = true;
    });
    return inside;
  }
  // Roof height under a point (for standing on low objects), or -Infinity.
  topAt(x, z, yRef) {
    let top = -Infinity;
    this.query(x, z, x, z, (c, isRect) => {
      if (!isRect) return;
      if (x >= c.x0 && x <= c.x1 && z >= c.z0 && z <= c.z1 && c.y1 <= yRef + 0.6 && c.y1 > top) top = c.y1;
    });
    return top;
  }
}
