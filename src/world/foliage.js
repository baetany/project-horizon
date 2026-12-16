// Foliage texture atlas and leaf-card geometry helpers.
//
// The atlas is painted once at start-up on a canvas and uploaded as a
// DataTexture with a hand-built mip chain, so leaves keep their coverage in
// the distance (plain mipmaps fade alpha-tested leaves into nothing).
//   u 0.0000-0.0625  solid white: trunks and other untextured parts (uv 0,0)
//   u 0.0625-0.5625  leaf cluster (round, ragged)
//   u 0.5625-1.0000  palm frond, base at v=0, tip at v=1
// The painted colours are pale and only lightly tinted: hue comes from vertex
// colours, so one atlas serves oaks, pines, bushes, palms and dead fronds.
import * as THREE from 'three';
import { rng } from '../utils/math.js';
import { maxAniso } from '../core/materials.js';

export const ATLAS = { leaf: [0.0625, 0.5625], frond: [0.5625, 1] };

let TEX = null;

function paintLeafCluster(x, ox, oy, w, h) {
  const R = rng(77);
  const cx = ox + w / 2, cy = oy + h / 2, rad = Math.min(w, h) * 0.47;
  // a few sub-clusters give the outline a ragged, natural shape
  const lobes = [];
  for (let i = 0; i < 7; i++) {
    const a = R() * Math.PI * 2, d = rad * (0.25 + R() * 0.38);
    lobes.push([cx + Math.cos(a) * d, cy + Math.sin(a) * d, rad * (0.42 + R() * 0.2)]);
  }
  lobes.push([cx, cy, rad * 0.62]);
  // twigs
  x.lineCap = 'round';
  for (let i = 0; i < 14; i++) {
    const a = R() * Math.PI * 2, l = rad * (0.5 + R() * 0.45);
    x.strokeStyle = `rgba(96,84,70,${0.75})`; x.lineWidth = 2.2 + R() * 2;
    x.beginPath(); x.moveTo(cx, cy);
    x.quadraticCurveTo(cx + Math.cos(a + 0.3) * l * 0.5, cy + Math.sin(a + 0.3) * l * 0.5, cx + Math.cos(a) * l, cy + Math.sin(a) * l);
    x.stroke();
  }
  // leaves, darker in the middle of each lobe and lighter at the rim
  for (let i = 0; i < 2400; i++) {
    const L = lobes[(R() * lobes.length) | 0];
    const a = R() * Math.PI * 2, d = Math.sqrt(R()) * L[2];
    const px = L[0] + Math.cos(a) * d, py = L[1] + Math.sin(a) * d;
    if (Math.hypot(px - cx, py - cy) > rad) continue;
    const rim = d / L[2];
    const len = 9 + R() * 9, wid = len * (0.42 + R() * 0.16);
    const light = 58 + rim * 22 + (R() - 0.5) * 26;
    const hue = 70 + R() * 34, sat = 18 + R() * 22;
    x.save(); x.translate(px, py); x.rotate(R() * Math.PI * 2);
    x.fillStyle = `hsl(${hue},${sat}%,${Math.max(25, Math.min(94, light))}%)`;
    x.beginPath(); x.ellipse(0, 0, len / 2, wid / 2, 0, 0, Math.PI * 2); x.fill();
    if (len > 13) { x.strokeStyle = 'rgba(255,255,230,0.25)'; x.lineWidth = 0.8; x.beginPath(); x.moveTo(-len / 2, 0); x.lineTo(len / 2, 0); x.stroke(); }
    x.restore();
  }
}

// Palm frond: rachis down the middle, leaflets angled towards the tip.
// The strip is ~3x longer in the world than in the atlas, so leaflets are
// drawn flatter here to read at ~35 degrees once stretched.
function paintFrond(x, ox, oy, w, h) {
  const R = rng(91);
  const mx = ox + w / 2;
  x.lineCap = 'round';
  for (let side = -1; side <= 1; side += 2) {
    for (let y = oy + h * 0.05; y < oy + h * 0.985; y += 3.2) {
      const t = (y - oy) / h;
      const prof = Math.pow(Math.sin(Math.PI * Math.min(1, 0.06 + t * 0.98)), 0.75);
      const L = (w * 0.47) * prof * (0.85 + R() * 0.2);
      if (L < 4) continue;
      const ang = (1.02 + (R() - 0.5) * 0.12) ; // from the rib axis, in atlas space
      const ex = mx + side * Math.sin(ang) * L, ey = y + Math.cos(ang) * L * 0.55;
      const light = 60 + R() * 26 - t * 6;
      x.strokeStyle = `hsl(${66 + R() * 26},${22 + R() * 18}%,${light}%)`;
      x.lineWidth = 2.6 + prof * 2.4;
      x.beginPath(); x.moveTo(mx + side * 3, y);
      x.quadraticCurveTo(mx + side * Math.sin(ang) * L * 0.55, y + L * 0.05, ex, ey);
      x.stroke();
    }
  }
  // rachis on top
  for (let y = oy; y < oy + h; y += 2) {
    const t = (y - oy) / h;
    x.fillStyle = `hsl(55,30%,${72 - t * 10}%)`;
    const rw = 6.5 * (1 - t * 0.75);
    x.fillRect(mx - rw / 2, y, rw, 2.2);
  }
}

export function foliageTexture() {
  if (TEX) return TEX;
  const W = 1024, H = 512;
  const c = document.createElement('canvas'); c.width = W; c.height = H;
  const x = c.getContext('2d');
  x.fillStyle = '#ffffff'; x.fillRect(0, 0, 64, H);
  paintLeafCluster(x, 64, 0, 512, 512);
  paintFrond(x, 576, 0, 448, 512);
  const src = x.getImageData(0, 0, W, H).data;
  const d0 = new Uint8Array(src.length);
  d0.set(src);
  // Bleed the average leaf colour into transparent texels so filtering
  // never pulls black fringes into the cut-out edges.
  let sr = 0, sg = 0, sb = 0, n = 0;
  for (let i = 0; i < d0.length; i += 4) if (d0[i + 3] > 200 && (i / 4) % W > 70) { sr += d0[i]; sg += d0[i + 1]; sb += d0[i + 2]; n++; }
  sr = (sr / n) | 0; sg = (sg / n) | 0; sb = (sb / n) | 0;
  for (let i = 0; i < d0.length; i += 4) if (d0[i + 3] < 10) { d0[i] = sr; d0[i + 1] = sg; d0[i + 2] = sb; d0[i + 3] = 0; }
  // Mip chain: box filter, alpha boosted per level to keep coverage.
  const mips = [{ data: d0, width: W, height: H }];
  let pw = W, ph = H, prev = d0, lvl = 0;
  while (pw > 1 || ph > 1) {
    const nw = Math.max(1, pw >> 1), nh = Math.max(1, ph >> 1);
    const out = new Uint8Array(nw * nh * 4);
    lvl++;
    const boost = 1 + lvl * 0.32;
    for (let yy = 0; yy < nh; yy++) for (let xx = 0; xx < nw; xx++) {
      let r = 0, g = 0, b = 0, a = 0, cnt = 0;
      for (let dy = 0; dy < 2; dy++) for (let dx = 0; dx < 2; dx++) {
        const sx = Math.min(pw - 1, xx * 2 + dx), sy = Math.min(ph - 1, yy * 2 + dy);
        const k = (sy * pw + sx) * 4;
        r += prev[k]; g += prev[k + 1]; b += prev[k + 2]; a += prev[k + 3]; cnt++;
      }
      const k = (yy * nw + xx) * 4;
      out[k] = r / cnt; out[k + 1] = g / cnt; out[k + 2] = b / cnt;
      out[k + 3] = Math.min(255, (a / cnt) * boost);
    }
    // the solid column must stay opaque at every level
    const sc = Math.max(1, nw >> 4);
    for (let yy = 0; yy < nh; yy++) for (let xx = 0; xx < sc; xx++) { const k = (yy * nw + xx) * 4; out[k] = out[k + 1] = out[k + 2] = out[k + 3] = 255; }
    mips.push({ data: out, width: nw, height: nh });
    prev = out; pw = nw; ph = nh;
  }
  const t = new THREE.DataTexture(d0, W, H, THREE.RGBAFormat, THREE.UnsignedByteType);
  t.mipmaps = mips;
  t.generateMipmaps = false;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.magFilter = THREE.LinearFilter;
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = Math.min(4, maxAniso);
  t.needsUpdate = true;
  TEX = t;
  return t;
}

// ---- geometry helpers ---------------------------------------------------

const nrm = (v) => { const l = Math.hypot(v[0], v[1], v[2]) || 1; return [v[0] / l, v[1] / l, v[2] / l]; };
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];

function vtx(b, p, n, c, uv, w) {
  b.pos.push(p[0], p[1], p[2]); b.nor.push(n[0], n[1], n[2]);
  b.col.push(c[0], c[1], c[2]); b.uv.push(uv[0], uv[1]); b.win.push(w[0], w[1], w[2], w[3]);
}
// Quad with per-vertex normal, colour, uv and flags (a-b-c-d).
export function quadV(b, P, N, C, UV, Wn) {
  for (const i of [0, 1, 2, 0, 2, 3]) vtx(b, P[i], N[i], C[i], UV[i], Wn[i]);
}

// A cloud of crossed leaf cards around an ellipsoid. Normals point away from
// the canopy centre, so the crown shades like one soft volume while the
// texture supplies leaf detail and a ragged silhouette.
export function canopy(b, o) {
  const R = rng(o.seed || 1);
  const [u0, u1] = ATLAS.leaf;
  const base = o.color;
  const sway = o.sway ?? 1;
  const cards = o.cards;
  for (let i = 0; i < cards; i++) {
    const t = (i + 0.5) / cards;
    const yy = 1 - 2 * t * (o.span ?? 0.9);
    const rr = Math.sqrt(Math.max(0, 1 - yy * yy)), phi = i * 2.39996 + R() * 0.7;
    const k = (o.inner ?? 0.58) + R() * (1 - (o.inner ?? 0.58));
    const dir = [rr * Math.cos(phi), yy, rr * Math.sin(phi)];
    const p = [o.cx + dir[0] * o.rx * k, o.cy + dir[1] * o.ry * k, o.cz + dir[2] * o.rz * k];
    const n = nrm([dir[0] + (R() - 0.5) * 1.3, dir[1] + (R() - 0.5) * 1.3 + 0.35, dir[2] + (R() - 0.5) * 1.3]);
    let a = cross(n, [0, 1, 0]); if (Math.hypot(a[0], a[1], a[2]) < 0.15) a = cross(n, [1, 0, 0]);
    a = nrm(a); const bb = nrm(cross(n, a));
    const rot = R() * Math.PI * 2, cr = Math.cos(rot), sr = Math.sin(rot);
    const ax = [a[0] * cr + bb[0] * sr, a[1] * cr + bb[1] * sr, a[2] * cr + bb[2] * sr];
    const bx = [bb[0] * cr - a[0] * sr, bb[1] * cr - a[1] * sr, bb[2] * cr - a[2] * sr];
    const s = (o.size[0] + R() * (o.size[1] - o.size[0])) / 2;
    const P = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([i1, j1]) => [p[0] + ax[0] * s * i1 + bx[0] * s * j1, p[1] + ax[1] * s * i1 + bx[1] * s * j1, p[2] + ax[2] * s * i1 + bx[2] * s * j1]);
    const N = P.map((q) => nrm([(q[0] - o.cx) / (o.rx * o.rx), (q[1] - o.cy) / (o.ry * o.ry) + 0.12, (q[2] - o.cz) / (o.rz * o.rz)]));
    // fake occlusion: inner and lower cards darker
    const C = P.map((q) => {
      const h = Math.max(0, Math.min(1, (q[1] - (o.cy - o.ry)) / (2 * o.ry)));
      const ao = (0.62 + 0.38 * k) * (0.72 + 0.28 * h) * (0.92 + R() * 0.16);
      return [base[0] * ao, base[1] * ao, base[2] * ao];
    });
    const UV = [[u0, 0], [u1, 0], [u1, 1], [u0, 1]];
    const Wn = P.map((q) => [1, 0, sway * Math.max(0.2, (q[1] - o.cy + o.ry) / (2 * o.ry)), 0]);
    quadV(b, P, N, C, UV, Wn);
  }
}

// One palm frond: a folded strip that rises and droops, textured with the
// frond region of the atlas.
export function frond(b, top, ang, o) {
  const dx = Math.cos(ang), dz = Math.sin(ang), ox = -dz, oz = dx;
  const [u0, u1] = ATLAS.frond, um = (u0 + u1) / 2;
  const steps = 8, len = o.len;
  const pts = [];
  for (let s = 0; s <= steps; s++) {
    const t = s / steps;
    const hx = len * t * (1 - 0.12 * t);
    const hy = (o.lift * t - o.droop * t * t) * len;
    const w = o.width * (Math.pow(Math.sin(Math.PI * Math.min(1, 0.07 + t * 0.95)), 0.8) * 0.92 + 0.06);
    const P = [top[0] + dx * hx, top[1] + hy, top[2] + dz * hx];
    pts.push({ t, P, w });
  }
  for (let s = 0; s < steps; s++) {
    const A = pts[s], B = pts[s + 1];
    const tg = nrm([B.P[0] - A.P[0], B.P[1] - A.P[1], B.P[2] - A.P[2]]);
    let up = cross([ox, 0, oz], tg); if (up[1] < 0) up = [-up[0], -up[1], -up[2]];
    up = nrm([up[0], up[1] + 0.35, up[2]]);
    const side = (S, sg) => { const f = S.w * o.fold; return [S.P[0] + ox * S.w * sg, S.P[1] - f, S.P[2] + oz * S.w * sg]; };
    const nL = nrm([up[0] + ox * 0.35, up[1], up[2] + oz * 0.35]), nR = nrm([up[0] - ox * 0.35, up[1], up[2] - oz * 0.35]);
    const col = (S) => { const k = 0.8 + 0.2 * S.t; return [o.color[0] * k, o.color[1] * k, o.color[2] * k]; };
    const fw = (S) => [o.tint ? 1 : 0, 0, (o.sway ?? 1.4) * (0.25 + S.t), 0];
    // left half (u0..um) and right half (um..u1)
    quadV(b, [side(A, 1), side(B, 1), B.P, A.P], [nL, nL, up, up], [col(A), col(B), col(B), col(A)], [[u0, A.t], [u0, B.t], [um, B.t], [um, A.t]], [fw(A), fw(B), fw(B), fw(A)]);
    quadV(b, [A.P, B.P, side(B, -1), side(A, -1)], [up, up, nR, nR], [col(A), col(B), col(B), col(A)], [[um, A.t], [um, B.t], [u1, B.t], [u1, A.t]], [fw(A), fw(B), fw(B), fw(A)]);
  }
}
