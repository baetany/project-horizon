// GeometryBuilder: accumulates triangles with position/normal/color and two
// custom attributes used by the facade shader, then emits one BufferGeometry.
// Merging many objects into one geometry keeps draw calls low.
import * as THREE from 'three';

export class GeometryBuilder {
  constructor() {
    this.pos = []; this.nor = []; this.col = []; this.uv = []; this.win = [];
  }
  get vertexCount() { return this.pos.length / 3; }

  // Push one triangle with per-vertex data. p: [x,y,z], uv: [u,v]
  tri(a, b, c, n, color, uvA, uvB, uvC, win) {
    this.pos.push(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2]);
    let nx, ny, nz;
    if (n) { nx = n[0]; ny = n[1]; nz = n[2]; } else {
      const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2];
      const vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
      nx = uy * vz - uz * vy; ny = uz * vx - ux * vz; nz = ux * vy - uy * vx;
      const l = Math.hypot(nx, ny, nz) || 1; nx /= l; ny /= l; nz /= l;
    }
    this.nor.push(nx, ny, nz, nx, ny, nz, nx, ny, nz);
    const r = color[0], g = color[1], bl = color[2];
    this.col.push(r, g, bl, r, g, bl, r, g, bl);
    uvA = uvA || ZERO2; uvB = uvB || ZERO2; uvC = uvC || ZERO2;
    this.uv.push(uvA[0], uvA[1], uvB[0], uvB[1], uvC[0], uvC[1]);
    const w = win || ZERO4;
    this.win.push(w[0], w[1], w[2], w[3], w[0], w[1], w[2], w[3], w[0], w[1], w[2], w[3]);
  }

  // Quad a-b-c-d (counter-clockwise seen from the front).
  quad(a, b, c, d, color, uvs, win, n) {
    uvs = uvs || QUAD_UV;
    this.tri(a, b, c, n, color, uvs[0], uvs[1], uvs[2], win);
    this.tri(a, c, d, n, color, uvs[0], uvs[2], uvs[3], win);
  }

  // Axis aligned box. Faces get facade UVs (meters) for window shading.
  box(x0, y0, z0, x1, y1, z1, color, opts = {}) {
    const poly = [[x0, z0], [x0, z1], [x1, z1], [x1, z0]];
    this.prism(poly, y0, y1, color, opts);
  }

  // Vertical prism from a polygon (any orientation), with walls and caps.
  // opts: { win: [type,floorH,spacing,seed], roofColor, bottom: bool, roof: bool, uOffset }
  prism(poly, y0, y1, color, opts = {}) {
    poly = orientPoly(poly);
    const n = poly.length;
    let u = opts.uOffset || 0;
    const win = opts.win || null;
    const vBase = opts.vBase ?? y0;
    const wallColor = color;
    for (let i = 0; i < n; i++) {
      const p = poly[i], q = poly[(i + 1) % n];
      const L = Math.hypot(q[0] - p[0], q[1] - p[1]);
      if (L < 1e-4) continue;
      const nx = -(q[1] - p[1]) / L, nz = (q[0] - p[0]) / L;
      const nrm = opts.smooth ? null : [nx, 0, nz];
      const a = [p[0], y0, p[1]], b = [q[0], y0, q[1]], c = [q[0], y1, q[1]], d = [p[0], y1, p[1]];
      const uvs = [[u, y0 - vBase], [u + L, y0 - vBase], [u + L, y1 - vBase], [u, y1 - vBase]];
      this.quad(a, b, c, d, wallColor, uvs, win, nrm);
      u += L;
    }
    if (opts.roof !== false) this.cap(poly, y1, opts.roofColor || color, true, opts.roofWin);
    if (opts.bottom) this.cap(poly, y0, color, false);
  }

  // Horizontal polygon cap facing up (or down).
  cap(poly, y, color, up = true, win) {
    const contour = poly.map((p) => new THREE.Vector2(p[0], p[1]));
    const tris = THREE.ShapeUtils.triangulateShape(contour, []);
    for (const t of tris) {
      let a = poly[t[0]], b = poly[t[1]], c = poly[t[2]];
      const cross = (b[1] - a[1]) * (c[0] - a[0]) - (b[0] - a[0]) * (c[1] - a[1]);
      if ((cross > 0) !== up) { const tmp = b; b = c; c = tmp; }
      this.tri([a[0], y, a[1]], [b[0], y, b[1]], [c[0], y, c[1]], up ? UP : DOWN, color,
        [a[0], a[1]], [b[0], b[1]], [c[0], c[1]], win);
    }
  }

  // Gable roof over rect (ridge along the longer side).
  gable(x0, z0, x1, z1, y, h, color, overhang = 0.4) {
    x0 -= overhang; z0 -= overhang; x1 += overhang; z1 += overhang;
    const alongX = (x1 - x0) >= (z1 - z0);
    if (alongX) {
      const zm = (z0 + z1) / 2;
      this.quad([x0, y, z0], [x0, y + h, zm], [x1, y + h, zm], [x1, y, z0], color);
      this.quad([x1, y, z1], [x1, y + h, zm], [x0, y + h, zm], [x0, y, z1], color);
      this.tri([x0, y, z1], [x0, y + h, zm], [x0, y, z0], null, color);
      this.tri([x1, y, z0], [x1, y + h, zm], [x1, y, z1], null, color);
    } else {
      const xm = (x0 + x1) / 2;
      this.quad([x0, y, z1], [xm, y + h, z1], [xm, y + h, z0], [x0, y, z0], color);
      this.quad([x1, y, z0], [xm, y + h, z0], [xm, y + h, z1], [x1, y, z1], color);
      this.tri([x0, y, z0], [xm, y + h, z0], [x1, y, z0], null, color);
      this.tri([x1, y, z1], [xm, y + h, z1], [x0, y, z1], null, color);
    }
  }

  // Pyramid / cone-ish spire on a regular polygon.
  spire(cx, cz, y, r, h, sides, color) {
    for (let i = 0; i < sides; i++) {
      const a0 = (i / sides) * Math.PI * 2, a1 = ((i + 1) / sides) * Math.PI * 2;
      this.tri([cx + Math.cos(a1) * r, y, cz + Math.sin(a1) * r], [cx + Math.cos(a0) * r, y, cz + Math.sin(a0) * r], [cx, y + h, cz], null, color);
    }
  }

  // Vertical cylinder (low poly) as prism.
  cylinder(cx, cz, r, y0, y1, sides, color, opts = {}) {
    const poly = [];
    for (let i = 0; i < sides; i++) {
      const a = (i / sides) * Math.PI * 2;
      poly.push([cx + Math.cos(a) * r, cz + Math.sin(a) * r]);
    }
    this.prism(poly, y0, y1, color, opts);
  }

  // Ground-following quad grid (for sidewalks/lots on hills).
  terrainQuad(x0, z0, x1, z1, heightFn, yOff, color, step = 8, win) {
    const nx = Math.max(1, Math.ceil((x1 - x0) / step)), nz = Math.max(1, Math.ceil((z1 - z0) / step));
    const H = [];
    for (let j = 0; j <= nz; j++) {
      const row = [];
      for (let i = 0; i <= nx; i++) {
        const x = x0 + (x1 - x0) * i / nx, z = z0 + (z1 - z0) * j / nz;
        row.push([x, heightFn(x, z) + yOff, z]);
      }
      H.push(row);
    }
    for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
      const a = H[j][i], b = H[j + 1][i], c = H[j + 1][i + 1], d = H[j][i + 1];
      this.quad(a, b, c, d, color, [[a[0], a[2]], [b[0], b[2]], [c[0], c[2]], [d[0], d[2]]], win);
    }
    return H;
  }

  // Append a three.js geometry (transformed by matrix) with a flat color.
  addGeometry(geo, matrix, color, win) {
    const g = geo.index ? geo.toNonIndexed() : geo.clone();
    if (matrix) g.applyMatrix4(matrix);
    g.computeVertexNormals();
    const p = g.attributes.position.array, n = g.attributes.normal.array;
    const w = win || ZERO4;
    for (let i = 0; i < p.length; i += 3) {
      this.pos.push(p[i], p[i + 1], p[i + 2]);
      this.nor.push(n[i], n[i + 1], n[i + 2]);
      this.col.push(color[0], color[1], color[2]);
      this.uv.push(0, 0);
      this.win.push(w[0], w[1], w[2], w[3]);
    }
    g.dispose();
  }

  build() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    const uvAttr = new THREE.Float32BufferAttribute(this.uv, 2);
    g.setAttribute('facadeUv', uvAttr);
    g.setAttribute('uv', uvAttr);
    g.setAttribute('aWin', new THREE.Float32BufferAttribute(this.win, 4));
    g.computeBoundingSphere();
    g.computeBoundingBox();
    return g;
  }
}

const ZERO2 = [0, 0], ZERO4 = [0, 0, 0, 0], UP = [0, 1, 0], DOWN = [0, -1, 0];
const QUAD_UV = [[0, 0], [1, 0], [1, 1], [0, 1]];

// Make walls face outward (signed area must be negative in our convention).
export function orientPoly(poly) {
  let a = 0;
  for (let i = 0; i < poly.length; i++) {
    const p = poly[i], q = poly[(i + 1) % poly.length];
    a += p[0] * q[1] - q[0] * p[1];
  }
  return a > 0 ? poly.slice().reverse() : poly;
}

export function rectPoly(x0, z0, x1, z1) { return [[x0, z0], [x0, z1], [x1, z1], [x1, z0]]; }
export function chamferPoly(x0, z0, x1, z1, c) {
  return [[x0 + c, z0], [x0, z0 + c], [x0, z1 - c], [x0 + c, z1], [x1 - c, z1], [x1, z1 - c], [x1, z0 + c], [x1 - c, z0]];
}
export function roundRectPoly(x0, z0, x1, z1, r, seg = 4) {
  const pts = [];
  const corners = [[x1 - r, z1 - r, 0], [x0 + r, z1 - r, Math.PI / 2], [x0 + r, z0 + r, Math.PI], [x1 - r, z0 + r, Math.PI * 1.5]];
  for (const [cx, cz, a0] of corners) {
    for (let k = 0; k <= seg; k++) {
      const a = a0 + (k / seg) * Math.PI / 2;
      pts.push([cx + Math.cos(a) * r, cz + Math.sin(a) * r]);
    }
  }
  return pts;
}
export function ngonPoly(cx, cz, r, n, rot = 0) {
  const pts = [];
  for (let i = 0; i < n; i++) { const a = rot + (i / n) * Math.PI * 2; pts.push([cx + Math.cos(a) * r, cz + Math.sin(a) * r]); }
  return pts;
}
export function hexToRgb(hex) {
  const c = new THREE.Color(hex);
  return [c.r, c.g, c.b];
}
