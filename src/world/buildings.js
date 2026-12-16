// Building generators. Each writes merged geometry into chunk builders via the
// context object C and registers colliders/props. Styles follow the reference
// photos: LA downtown towers (varied glass + stone), Miami art-deco hotels
// (pastel + eyebrow ledges + awnings), white beach condos, suburban houses.
import { rectPoly, chamferPoly, roundRectPoly, ngonPoly, hexToRgb } from '../utils/geom.js';

const C3 = (hex) => hexToRgb(hex);
export const PAL = {
  towerGlass: ['#2b4c6f', '#2f6b6a', '#5a4a36', '#7f8c99', '#1f2731', '#3d6a52', '#40577a', '#6f7f8f'].map(C3),
  towerStone: ['#cdbfa3', '#e0ddd5', '#8a4a3a', '#b7a78c', '#9aa1a8', '#d9cbb0'].map(C3),
  mid: ['#8b4a3a', '#a0573f', '#c9b89a', '#9a9a98', '#d8cdb4', '#e3e1da', '#b49c7c', '#7c8a96', '#c7c1b5'].map(C3),
  deco: ['#f4b6c6', '#a8e6cf', '#ffd0a6', '#cdb8ea', '#f6e08a', '#9fe3e6', '#f7f4ee', '#ffc1a1'].map(C3),
  decoTrim: ['#36b5b8', '#f7f4ee', '#ef6f9a', '#5aa6e8', '#f2b13b'].map(C3),
  luxury: ['#f4f2ec', '#ebe1cd', '#d6d0c6', '#f0ece4'].map(C3),
  house: ['#d9c7a7', '#b7c9d6', '#e6d3b3', '#a8b89a', '#d4a58a', '#e8e4dc', '#9fb4c7', '#c9b3d6', '#f0dca8'].map(C3),
  roof: ['#6a3a2a', '#4a4a52', '#7a4a32', '#3a4a5a', '#5b5048', '#8a5a3a'].map(C3),
  ind: ['#8a8f94', '#6f7a80', '#a39a8a', '#5a6a72', '#b0a48c', '#7d8c7a', '#99856f'].map(C3),
  awning: ['#2e7fd6', '#e8417a', '#2fb07a', '#f2a93b', '#d8433b', '#36b5b8'].map(C3),
  roofGray: C3('#6d6e70'), roofLight: C3('#a9a8a3'), dark: C3('#2a2c30'), white: C3('#f2f2ee'),
  concrete: C3('#b9b6ae'), metal: C3('#8d9399'), black: C3('#16181b'), glassDark: C3('#1d2a36'),
};

const W = (type, floorH, spacing, seed) => [type, floorH, spacing, seed];

// Footprint base: lowest ground under the rect, so buildings never float.
function baseOf(C, x0, z0, x1, z1) {
  const hs = [C.h(x0, z0), C.h(x1, z0), C.h(x0, z1), C.h(x1, z1), C.h((x0 + x1) / 2, (z0 + z1) / 2)];
  return { lo: Math.min(...hs) - 0.6, hi: Math.max(...hs) + 0.15 };
}

function rooftop(C, R, x0, z0, x1, z1, y, kind = 'office') {
  const b = C.bld((x0 + x1) / 2, (z0 + z1) / 2);
  const w = x1 - x0, d = z1 - z0;
  // parapet
  const t = 0.4, ph = 1.0, pc = PAL.concrete;
  b.box(x0, y, z0, x1, y + ph, z0 + t, pc); b.box(x0, y, z1 - t, x1, y + ph, z1, pc);
  b.box(x0, y, z0 + t, x0 + t, y + ph, z1 - t, pc); b.box(x1 - t, y, z0 + t, x1, y + ph, z1 - t, pc);
  const n = Math.min(6, Math.floor((w * d) / 220) + 1);
  for (let i = 0; i < n; i++) {
    const ux = R.range(x0 + 2, x1 - 5), uz = R.range(z0 + 2, z1 - 5);
    const s = R.range(1.5, 3.5);
    b.box(ux, y, uz, Math.min(x1 - 1, ux + s), y + R.range(1, 2.2), Math.min(z1 - 1, uz + s * R.range(0.6, 1.4)), R.chance(0.5) ? PAL.metal : PAL.roofLight);
  }
  if (kind === 'apartment' && R.chance(0.5) && w > 12) {
    const cx = R.range(x0 + 4, x1 - 4), cz = R.range(z0 + 4, z1 - 4);
    for (const [dx, dz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) b.box(cx + dx * 1.2 - 0.12, y, cz + dz * 1.2 - 0.12, cx + dx * 1.2 + 0.12, y + 3, cz + dz * 1.2 + 0.12, PAL.dark);
    b.cylinder(cx, cz, 1.8, y + 3, y + 6, 10, C3('#7a5a3a'), { roofColor: C3('#5a4030') });
  }
}

// ----------------------------------------------------------------- towers
export function tower(C, R, x0, z0, x1, z1, height, district) {
  const { lo, hi } = baseOf(C, x0, z0, x1, z1);
  const b = C.bld((x0 + x1) / 2, (z0 + z1) / 2);
  const seed = R() * 100;
  const glassy = R.chance(0.7);
  const col = glassy ? R.pick(PAL.towerGlass) : R.pick(PAL.towerStone);
  const style = R.int(0, 4);
  const podiumH = R.range(8, 14);
  const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
  const w = x1 - x0, d = z1 - z0;
  // Podium with shopfronts.
  const pin = 2.5;
  b.prism(rectPoly(x0 + pin, z0 + pin, x1 - pin, z1 - pin), lo, hi + 4.6, R.pick(PAL.towerStone), { win: W(4, 4.6, 4.5, seed), vBase: hi, roof: false });
  b.prism(rectPoly(x0 + pin, z0 + pin, x1 - pin, z1 - pin), hi + 4.6, hi + podiumH, R.pick(PAL.towerStone), { win: W(3, 3.8, 3.0, seed + 1), vBase: hi + 4.6, roofColor: PAL.roofGray });
  C.collideRect(x0 + pin, z0 + pin, x1 - pin, z1 - pin, lo, hi + podiumH);
  // Shaft
  const inset = Math.min(w, d) * R.range(0.12, 0.22);
  let sx0 = x0 + inset, sz0 = z0 + inset, sx1 = x1 - inset, sz1 = z1 - inset;
  // most towers wear a photographed office facade (types 8+, see facadeMaterial)
  const photoIdx = glassy ? R.pick([5, 6, 6, -1]) : R.pick([0, 1, 2, 3, 4, 2, -1]);
  const win = photoIdx >= 0 ? W(8 + photoIdx, 3.6, 3, seed + 2)
    : glassy ? W(2, 3.9, R.range(1.6, 2.6), seed + 2) : W(R.chance(0.5) ? 1 : 3, 3.8, R.range(2.4, 3.4), seed + 2);
  let y = hi + podiumH;
  const top = hi + height;
  if (style === 0) {
    // setback tiers
    const tiers = R.int(2, 3);
    for (let t = 0; t < tiers; t++) {
      const yTop = t === tiers - 1 ? top : y + (top - y) * R.range(0.45, 0.6);
      b.prism(rectPoly(sx0, sz0, sx1, sz1), y, yTop, col, { win, vBase: hi, roofColor: PAL.roofGray });
      C.collideRect(sx0, sz0, sx1, sz1, y, yTop);
      y = yTop;
      const s = Math.min(sx1 - sx0, sz1 - sz0) * 0.12;
      sx0 += s; sz0 += s; sx1 -= s; sz1 -= s;
    }
    rooftop(C, R, sx0 - 2, sz0 - 2, sx1 + 2, sz1 + 2, y);
  } else if (style === 1) {
    // cylinder-ish tower (Miami / LA round tower)
    const r = Math.min(sx1 - sx0, sz1 - sz0) / 2;
    b.prism(ngonPoly(cx, cz, r, 20), y, top, col, { win, vBase: hi, roofColor: PAL.roofGray, smooth: true });
    C.collideCircle(cx, cz, r, y, top);
    b.cylinder(cx, cz, r * 0.75, top, top + 5, 16, PAL.concrete);
    b.cylinder(cx, cz, r * 0.5, top + 5, top + 6.5, 16, PAL.dark);
    y = top + 6.5;
  } else if (style === 2) {
    // chamfered tower with crown
    const c = Math.min(sx1 - sx0, sz1 - sz0) * 0.22;
    b.prism(chamferPoly(sx0, sz0, sx1, sz1, c), y, top, col, { win, vBase: hi, roofColor: PAL.roofGray });
    C.collideRect(sx0 + 1, sz0 + 1, sx1 - 1, sz1 - 1, y, top);
    b.prism(chamferPoly(sx0 + 2, sz0 + 2, sx1 - 2, sz1 - 2, c), top, top + 8, PAL.white, { win: W(2, 8, 1.4, seed), vBase: top });
    y = top + 8;
  } else if (style === 3) {
    // slab tower with fins
    b.prism(rectPoly(sx0, sz0, sx1, sz1), y, top, col, { win, vBase: hi, roofColor: PAL.roofGray });
    C.collideRect(sx0, sz0, sx1, sz1, y, top);
    const fc = glassy ? R.pick(PAL.towerStone) : PAL.white;
    for (let k = 1; k < 4; k++) {
      const fx = sx0 + (sx1 - sx0) * k / 4;
      b.box(fx - 0.4, y, sz0 - 0.8, fx + 0.4, top + 2, sz0, fc);
      b.box(fx - 0.4, y, sz1, fx + 0.4, top + 2, sz1 + 0.8, fc);
    }
    rooftop(C, R, sx0, sz0, sx1, sz1, top);
    y = top;
  } else {
    // twin-step with slanted top
    const midX = (sx0 + sx1) / 2;
    b.prism(rectPoly(sx0, sz0, midX + 1, sz1), y, top, col, { win, vBase: hi, roofColor: PAL.roofGray });
    b.prism(rectPoly(midX - 1, sz0 + 2, sx1, sz1 - 2), y, top - height * 0.18, col, { win, vBase: hi, roofColor: PAL.roofGray });
    C.collideRect(sx0, sz0, sx1, sz1, y, top);
    // slanted crown
    const ct = PAL.white;
    b.quad([sx0, top, sz0], [sx0, top, sz1], [midX + 1, top + 10, sz1], [midX + 1, top + 10, sz0], ct);
    b.quad([midX + 1, top + 10, sz0], [midX + 1, top + 10, sz1], [midX + 1, top, sz1], [midX + 1, top, sz0], ct);
    b.tri([sx0, top, sz0], [midX + 1, top + 10, sz0], [midX + 1, top, sz0], null, ct);
    b.tri([midX + 1, top, sz1], [midX + 1, top + 10, sz1], [sx0, top, sz1], null, ct);
    y = top + 10;
  }
  // Antenna / spire with aviation light.
  if (height > 150 && R.chance(0.5)) {
    b.box(cx - 0.4, y, cz - 0.4, cx + 0.4, y + R.range(15, 35), cz + 0.4, PAL.metal);
  }
  if (height > 90) C.aviationLight(cx, y + 1, cz);
  return y;
}

// ----------------------------------------------------------------- midrise
export function midrise(C, R, x0, z0, x1, z1, floors, kind = 'office', front = null) {
  const { lo, hi } = baseOf(C, x0, z0, x1, z1);
  const b = C.bld((x0 + x1) / 2, (z0 + z1) / 2);
  const seed = R() * 100;
  const col = R.pick(PAL.mid);
  const fh = kind === 'apartment' ? 3.2 : 3.8;
  const top = hi + 4.6 + (floors - 1) * fh;
  const shop = kind !== 'apartment' || R.chance(0.6);
  if (shop) {
    b.prism(rectPoly(x0, z0, x1, z1), lo, hi + 4.6, col, { win: W(4, 4.6, R.range(3.5, 5), seed), vBase: hi, roof: false });
    if (front && R.chance(0.6)) awning(C, R, x0, z0, x1, z1, hi + 3.2, front);
  } else {
    b.prism(rectPoly(x0, z0, x1, z1), lo, hi + 4.6, col, { win: W(7, 4.6, 3.2, seed), vBase: hi, roof: false });
  }
  const winT = kind === 'apartment' ? (R.chance(0.5) ? 1 : 7) : R.chance(0.35) ? 8 + R.pick([1, 3, 4]) : R.pick([1, 1, 3, 2]);
  b.prism(rectPoly(x0, z0, x1, z1), hi + 4.6, top, col, { win: W(winT, fh, R.range(2.6, 3.6), seed + 1), vBase: hi + 4.6, roofColor: PAL.roofGray });
  // cornice
  b.box(x0 - 0.4, top, z0 - 0.4, x1 + 0.4, top + 0.6, z1 + 0.4, PAL.concrete);
  C.collideRect(x0, z0, x1, z1, lo, top + 0.6);
  rooftop(C, R, x0 + 0.5, z0 + 0.5, x1 - 0.5, z1 - 0.5, top + 0.6, kind);
  // Fire escape on some brick buildings
  if (kind === 'apartment' && front && R.chance(0.4)) {
    const fx = (x0 + x1) / 2;
    for (let f = 1; f < floors; f++) {
      const yy = hi + 4.6 + f * fh - 0.2;
      if (front === 'N') b.box(fx - 3, yy, z0 - 1.2, fx + 3, yy + 0.15, z0, PAL.black);
      if (front === 'S') b.box(fx - 3, yy, z1, fx + 3, yy + 0.15, z1 + 1.2, PAL.black);
    }
  }
  return top;
}

function awning(C, R, x0, z0, x1, z1, y, front) {
  const b = C.bld((x0 + x1) / 2, (z0 + z1) / 2);
  const col = R.pick(PAL.awning);
  const dep = 2.2, drop = 0.9;
  const span = (a, c) => [a + 1, c - 1];
  if (front === 'N') { const [a, c] = span(x0, x1); b.quad([a, y, z0], [c, y, z0], [c, y - drop, z0 - dep], [a, y - drop, z0 - dep], col); b.quad([a, y - drop, z0 - dep], [c, y - drop, z0 - dep], [c, y, z0], [a, y, z0], col); }
  if (front === 'S') { const [a, c] = span(x0, x1); b.quad([c, y, z1], [a, y, z1], [a, y - drop, z1 + dep], [c, y - drop, z1 + dep], col); b.quad([c, y - drop, z1 + dep], [a, y - drop, z1 + dep], [a, y, z1], [c, y, z1], col); }
  if (front === 'W') { const [a, c] = span(z0, z1); b.quad([x0, y, c], [x0, y, a], [x0 - dep, y - drop, a], [x0 - dep, y - drop, c], col); b.quad([x0 - dep, y - drop, c], [x0 - dep, y - drop, a], [x0, y, a], [x0, y, c], col); }
  if (front === 'E') { const [a, c] = span(z0, z1); b.quad([x1, y, a], [x1, y, c], [x1 + dep, y - drop, c], [x1 + dep, y - drop, a], col); b.quad([x1 + dep, y - drop, a], [x1 + dep, y - drop, c], [x1, y, c], [x1, y, a], col); }
}

// ----------------------------------------------------------------- art deco hotel
const HOTEL_NAMES = ['MARLOWE', 'CORAL', 'AURORA', 'SEABREEZE', 'PALMERA', 'LUNA', 'BAYSIDE', 'NOVA', 'ESTRELLA', 'TIDES', 'SOLANA', 'HELIOS'];
export function artDeco(C, R, x0, z0, x1, z1, front) {
  const { lo, hi } = baseOf(C, x0, z0, x1, z1);
  const b = C.bld((x0 + x1) / 2, (z0 + z1) / 2);
  const seed = R() * 100;
  const col = R.pick(PAL.deco), trim = R.pick(PAL.decoTrim);
  const floors = R.int(3, 6), fh = 3.4;
  const top = hi + 4.4 + (floors - 1) * fh;
  const r = Math.min(4, (x1 - x0) * 0.15);
  b.prism(roundRectPoly(x0, z0, x1, z1, r, 3), lo, hi + 4.4, PAL.white, { win: W(4, 4.4, 4.2, seed), vBase: hi, roof: false });
  b.prism(roundRectPoly(x0, z0, x1, z1, r, 3), hi + 4.4, top, col, { win: W(5, fh, R.range(2.4, 3.2), seed + 1), vBase: hi + 4.4, roofColor: PAL.roofLight });
  C.collideRect(x0, z0, x1, z1, lo, top);
  // eyebrow ledges (teal/white horizontal bands from the Ocean Drive photo)
  for (let f = 0; f < floors; f++) {
    const yy = hi + 4.4 + f * fh - 0.1;
    if (front === 'E') b.box(x1, yy, z0 + 1, x1 + 0.7, yy + 0.22, z1 - 1, trim);
    if (front === 'W') b.box(x0 - 0.7, yy, z0 + 1, x0, yy + 0.22, z1 - 1, trim);
    if (front === 'N') b.box(x0 + 1, yy, z0 - 0.7, x1 - 1, yy + 0.22, z0, trim);
    if (front === 'S') b.box(x0 + 1, yy, z1, x1 - 1, yy + 0.22, z1 + 0.7, trim);
  }
  // stepped central parapet + vertical fin sign
  const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
  const ns = front === 'N' || front === 'S';
  if (ns) b.box(cx - 4, top, z0 + 1, cx + 4, top + 3, z1 - 1, col); else b.box(x0 + 1, top, cz - 4, x1 - 1, top + 3, cz + 4, col);
  b.box(ns ? cx - 2 : x0 + 2, top + 3, ns ? z0 + 2 : cz - 2, ns ? cx + 2 : x1 - 2, top + 4.5, ns ? z1 - 2 : cz + 2, trim);
  // neon name fin
  const name = R.pick(HOTEL_NAMES);
  C.sign(name, front, x0, z0, x1, z1, hi + 6, top + 2.5, trim);
  awning(C, R, x0, z0, x1, z1, hi + 3.4, front);
  // café umbrellas on the sidewalk in front
  return top;
}

// ----------------------------------------------------------------- beach condo tower
export function condoTower(C, R, x0, z0, x1, z1, height) {
  const { lo, hi } = baseOf(C, x0, z0, x1, z1);
  const b = C.bld((x0 + x1) / 2, (z0 + z1) / 2);
  const seed = R() * 100;
  const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
  const rx = (x1 - x0) / 2 - 3, rz = (z1 - z0) / 2 - 3;
  const n = 18, poly = [];
  for (let i = 0; i < n; i++) { const a = (i / n) * Math.PI * 2; poly.push([cx + Math.cos(a) * rx, cz + Math.sin(a) * rz]); }
  const col = R.chance(0.2) ? C3('#e59a7a') : R.chance(0.5) ? PAL.white : C3('#cfe3ea');
  const top = hi + height;
  b.prism(rectPoly(x0 + 1, z0 + 1, x1 - 1, z1 - 1), lo, hi + 6, PAL.white, { win: W(4, 6, 5, seed), vBase: hi });
  b.prism(poly, hi + 6, top, col, { win: W(3, 3.3, 2.2, seed + 1), vBase: hi, roofColor: PAL.roofLight, smooth: true });
  // balcony slabs every 2 floors
  const sp = [];
  for (let i = 0; i < n; i++) { const a = (i / n) * Math.PI * 2; sp.push([cx + Math.cos(a) * (rx + 1.4), cz + Math.sin(a) * (rz + 1.4)]); }
  for (let y = hi + 9.3; y < top - 2; y += 6.6) b.prism(sp, y, y + 0.25, PAL.white, { bottom: true });
  b.prism(ngonPoly(cx, cz, Math.min(rx, rz) * 0.6, 10), top, top + 6, PAL.white, { win: W(2, 6, 2, seed) , vBase: top});
  C.collideRect(x0 + 1, z0 + 1, x1 - 1, z1 - 1, lo, hi + 6);
  C.collideRect(cx - rx * 0.92, cz - rz * 0.92, cx + rx * 0.92, cz + rz * 0.92, hi + 6, top);
  C.aviationLight(cx, top + 6.5, cz);
  return top;
}

// ----------------------------------------------------------------- suburban house
export function house(C, R, x0, z0, x1, z1, front) {
  const { lo, hi } = baseOf(C, x0, z0, x1, z1);
  const b = C.bld((x0 + x1) / 2, (z0 + z1) / 2);
  const seed = R() * 100;
  const col = R.pick(PAL.house), roof = R.pick(PAL.roof);
  const floors = R.chance(0.6) ? 2 : 1;
  const top = hi + floors * 3.1;
  b.prism(rectPoly(x0, z0, x1, z1), lo, top, col, { win: W(7, 3.1, 3.4, seed), vBase: hi, roof: false });
  b.gable(x0, z0, x1, z1, top, R.range(2.2, 3.4), roof);
  C.collideRect(x0, z0, x1, z1, lo, top + 2);
  // door + porch
  const door = C3('#5a3a28');
  const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
  if (front === 'N') { b.box(cx - 0.6, hi, z0 - 0.08, cx + 0.6, hi + 2.2, z0, door); b.box(cx - 2, hi, z0 - 1.6, cx + 2, hi + 0.25, z0, PAL.concrete); }
  if (front === 'S') { b.box(cx - 0.6, hi, z1, cx + 0.6, hi + 2.2, z1 + 0.08, door); b.box(cx - 2, hi, z1, cx + 2, hi + 0.25, z1 + 1.6, PAL.concrete); }
  if (front === 'W') { b.box(x0 - 0.08, hi, cz - 0.6, x0, hi + 2.2, cz + 0.6, door); b.box(x0 - 1.6, hi, cz - 2, x0, hi + 0.25, cz + 2, PAL.concrete); }
  if (front === 'E') { b.box(x1, hi, cz - 0.6, x1 + 0.08, hi + 2.2, cz + 0.6, door); b.box(x1, hi, cz - 2, x1 + 1.6, hi + 0.25, cz + 2, PAL.concrete); }
  // chimney
  if (R.chance(0.4)) b.box(x0 + 1.5, top, z0 + 1.5, x0 + 2.4, top + 3.2, z0 + 2.4, C3('#8a4a3a'));
  return top;
}

// ----------------------------------------------------------------- mansion (modern villa)
export function mansion(C, R, x0, z0, x1, z1, front) {
  const { lo, hi } = baseOf(C, x0, z0, x1, z1);
  const b = C.bld((x0 + x1) / 2, (z0 + z1) / 2);
  const seed = R() * 100;
  const col = R.pick(PAL.luxury);
  const w = x1 - x0, d = z1 - z0;
  const y1 = hi + 4;
  b.prism(rectPoly(x0, z0, x1, z1), lo, y1, col, { win: W(2, 4, 3, seed), vBase: hi, roofColor: PAL.roofLight });
  // offset upper volume (cantilever)
  const ox = R.range(-0.25, 0.25) * w, oz = R.range(-0.2, 0.2) * d;
  const ux0 = x0 + w * 0.1 + ox, ux1 = x1 - w * 0.25 + ox, uz0 = z0 + d * 0.1 + oz, uz1 = z1 - d * 0.2 + oz;
  b.prism(rectPoly(ux0, uz0, ux1, uz1), y1, y1 + 3.8, PAL.white, { win: W(3, 3.8, 3, seed + 1), vBase: y1, roofColor: PAL.roofLight });
  // wood accent wall
  b.box(x0 - 0.2, hi, z0 + d * 0.3, x0, y1, z0 + d * 0.6, C3('#8a6a4a'));
  b.box(ux0 - 0.3, y1 + 3.8, uz0 - 0.3, ux1 + 0.3, y1 + 4.1, uz1 + 0.3, PAL.white);
  C.collideRect(x0, z0, x1, z1, lo, y1 + 4.1);
  return y1 + 4;
}

// ----------------------------------------------------------------- industrial
export function warehouse(C, R, x0, z0, x1, z1) {
  const { lo, hi } = baseOf(C, x0, z0, x1, z1);
  const b = C.bld((x0 + x1) / 2, (z0 + z1) / 2);
  const seed = R() * 100;
  const col = R.pick(PAL.ind);
  const h = R.range(8, 14);
  b.prism(rectPoly(x0, z0, x1, z1), lo, hi + h, col, { win: W(6, h, 6, seed), vBase: hi, roof: false });
  // shallow pitched roof
  const roofCol = R.chance(0.3) ? C3('#3d7fb0') : PAL.roofGray;
  b.gable(x0, z0, x1, z1, hi + h, R.range(1.2, 2.5), roofCol, 0.3);
  // loading doors
  const dc = C3('#4a5056');
  const n = Math.max(1, Math.floor((x1 - x0) / 12));
  for (let k = 0; k < n; k++) {
    const dx = x0 + (k + 0.5) * (x1 - x0) / n;
    b.box(dx - 2, hi, z1, dx + 2, hi + 4.5, z1 + 0.15, dc);
  }
  C.collideRect(x0, z0, x1, z1, lo, hi + h + 2);
  return hi + h;
}

export function factory(C, R, x0, z0, x1, z1) {
  const top = warehouse(C, R, x0, z0, x1, z1);
  const b = C.bld((x0 + x1) / 2, (z0 + z1) / 2);
  const n = R.int(1, 3);
  for (let i = 0; i < n; i++) {
    const cx = x0 + 4 + i * 5, cz = z0 + 4;
    b.cylinder(cx, cz, 1.3, top - 2, top + R.range(12, 24), 10, C3('#9a6a5a'), { roofColor: PAL.black });
    C.smokeStack(cx, top + 20, cz);
  }
  // silos
  if (x1 - x0 > 30 && R.chance(0.6)) {
    for (let i = 0; i < 3; i++) {
      const sx = x1 + 5, sz = z0 + 6 + i * 8;
      if (sz > z1 - 3) break;
      const g = C.h(sx, sz);
      b.cylinder(sx, sz, 3.2, g - 0.5, g + 16, 14, PAL.white, { roof: false });
      b.spire(sx, sz, g + 16, 3.2, 2.5, 14, PAL.metal);
      C.collideCircle(sx, sz, 3.2, g, g + 18);
    }
  }
}
