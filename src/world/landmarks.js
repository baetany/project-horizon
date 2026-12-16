// Unique places: landmark buildings, parks, estates, beach and harbor.
import * as THREE from 'three';
import { rectPoly, roundRectPoly, ngonPoly, hexToRgb, GeometryBuilder } from '../utils/geom.js';
import { PAL, tower, midrise, house, mansion, warehouse } from './buildings.js';
import { DECKS, PIERS, coastX, OCEAN_BLVD_X, ROAD_TYPES } from './layout.js';
import { facadeMaterial, neonMaterial, propMaterial, U } from '../core/materials.js';

const C3 = (h) => hexToRgb(h);
const W = (type, floorH, spacing, seed) => [type, floorH, spacing, seed];
const GRASS = C3('#5f8f45'), PATH = C3('#cfc6b4'), WATER = C3('#2f9fc0'), HEDGE = C3('#3f6e32');

function lotBase(C, b) { return C.h(b.cx, b.cz) + 0.15; }

// Front door helper: returns the point on the sidewalk in front of a facade.
function doorPoint(x0, z0, x1, z1, front, out = 2.5) {
  const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
  if (front === 'N') return { x: cx, z: z0 - out };
  if (front === 'S') return { x: cx, z: z1 + out };
  if (front === 'W') return { x: x0 - out, z: cz };
  return { x: x1 + out, z: cz };
}

// ------------------------------------------------------------------ special blocks
export function specialBlock(C, R, b, city) {
  const { lx0, lz0, lx1, lz1 } = b;
  const y = lotBase(C, b);
  const bl = C.bld(b.cx, b.cz);
  switch (b.special) {
    case 'novaTower': {
      // 340 m signature tower: tapered octagon tiers with glowing crown.
      const cx = b.cx, cz = b.cz;
      const glass = C3('#2d5b86');
      bl.prism(rectPoly(lx0 + 6, lz0 + 6, lx1 - 6, lz1 - 6), y - 1, y + 12, PAL.white, { win: W(4, 6, 5, 1), vBase: y });
      C.collideRect(lx0 + 6, lz0 + 6, lx1 - 6, lz1 - 6, y - 1, y + 12);
      const tiers = [[38, 12, 120], [33, 120, 220], [27, 220, 300], [20, 300, 330]];
      for (const [r, y0, y1] of tiers) {
        bl.prism(ngonPoly(cx, cz, r, 8, Math.PI / 8), y + y0, y + y1, glass, { win: W(2, 4, 2.2, 7), vBase: y, roofColor: PAL.roofGray });
        C.collideRect(cx - r * 0.92, cz - r * 0.92, cx + r * 0.92, cz + r * 0.92, y + y0, y + y1);
      }
      bl.box(cx - 1, y + 330, cz - 1, cx + 1, y + 372, cz + 1, PAL.metal);
      const nb = C.neon(cx, cz);
      nb.prism(ngonPoly(cx, cz, 20.4, 8, Math.PI / 8), y + 326, y + 329, C3('#5fd0ff'), { roof: false });
      nb.prism(ngonPoly(cx, cz, 27.4, 8, Math.PI / 8), y + 296, y + 298, C3('#5fd0ff'), { roof: false });
      nb.prism(ngonPoly(cx, cz, 33.4, 8, Math.PI / 8), y + 216, y + 218, C3('#5fd0ff'), { roof: false });
      C.aviationLight(cx, y + 373, cz);
      C.flatSign('NOVA', cx, y + 13, lz0 + 5.8, 18, 5, Math.PI, [0.6, 0.85, 1]);
      C.poi('novaTower', { x: cx, z: lz0 - 2, label: '노바 타워' });
      plazaFountain(C, R, cx, lz1 - 4, y);
      break;
    }
    case 'cityHall': {
      const cx = b.cx, cz = b.cz;
      const stone = C3('#e6dfcf');
      // wings + central rotunda + dome
      bl.prism(rectPoly(lx0 + 10, cz - 20, lx1 - 10, cz + 20), y - 1, y + 16, stone, { win: W(1, 5.3, 3.2, 3), vBase: y, roofColor: PAL.roofLight });
      C.collideRect(lx0 + 10, cz - 20, lx1 - 10, cz + 20, y - 1, y + 16);
      bl.prism(ngonPoly(cx, cz, 14, 16), y + 16, y + 26, stone, { win: W(1, 5, 2.6, 4), vBase: y + 16 });
      const dome = [];
      for (let k = 0; k < 6; k++) {
        const a0 = (k / 6) * Math.PI / 2, a1 = ((k + 1) / 6) * Math.PI / 2;
        for (let s = 0; s < 16; s++) {
          const t0 = (s / 16) * Math.PI * 2, t1 = ((s + 1) / 16) * Math.PI * 2;
          const p = (a, t) => [cx + Math.cos(t) * Math.cos(a) * 14, y + 26 + Math.sin(a) * 12, cz + Math.sin(t) * Math.cos(a) * 14];
          dome.push([p(a0, t1), p(a0, t0), p(a1, t0), p(a1, t1)]);
        }
      }
      const dc = C3('#7fae9a');
      for (const q of dome) bl.quad(q[0], q[1], q[2], q[3], dc);
      bl.box(cx - 0.5, y + 38, cz - 0.5, cx + 0.5, y + 44, cz + 0.5, C3('#d9b24a'));
      // columns at the front (south)
      for (let k = -5; k <= 5; k++) bl.cylinder(cx + k * 3, cz + 22, 0.7, y, y + 14, 8, stone);
      bl.box(cx - 17, y + 14, cz + 20, cx + 17, y + 16.5, cz + 24, stone);
      C.flatSign('CITY HALL', cx, y + 14.6, cz + 24.05, 16, 1.8, 0, [0.95, 0.85, 0.5]);
      plazaFountain(C, R, cx, lz1 - 10, y);
      plazaTrees(C, R, b);
      C.poi('cityHall', { x: cx, z: lz1 + 2, label: '시청' });
      break;
    }
    case 'taxiDepot': {
      const x0 = lx0 + 4, z0 = lz0 + 4, x1 = lx0 + 50, z1 = lz0 + 40;
      bl.prism(rectPoly(x0, z0, x1, z1), y - 1, y + 9, C3('#f2c230'), { win: W(3, 4.5, 3, 5), vBase: y, roofColor: PAL.roofGray });
      C.collideRect(x0, z0, x1, z1, y - 1, y + 9);
      C.flatSign('NOVA CAB', (x0 + x1) / 2, y + 6, z1 + 0.06, 14, 2.6, 0, [0.15, 0.15, 0.15]);
      midrise(C, R, lx1 - 40, lz0 + 2, lx1 - 2, lz1 - 2, 8, 'office', 'E');
      C.poi('taxi', { x: (x0 + x1) / 2, z: z1 + 6, label: '노바 택시 차고지', icon: 'taxi' });
      break;
    }
    case 'gallery': {
      const x0 = lx0 + 8, z0 = lz0 + 20, x1 = lx1 - 8, z1 = lz1 - 8;
      bl.prism(rectPoly(x0, z0, x1, z1), y - 1, y + 14, PAL.white, { win: W(0, 4, 4, 0), vBase: y, roofColor: PAL.roofLight });
      bl.prism(rectPoly(x0 + 10, z0 - 0.5, x1 - 10, z0 + 3), y, y + 10, C3('#9ab7c7'), { win: W(2, 10, 3, 9), vBase: y });
      C.collideRect(x0, z0, x1, z1, y - 1, y + 14);
      C.flatSign('GALLERY 9', (x0 + x1) / 2, y + 11, z0 - 0.6, 14, 2.4, Math.PI, [0.1, 0.1, 0.1]);
      C.poi('gallery', { x: (x0 + x1) / 2, z: lz0 - 2, label: '갤러리 9', icon: 'gallery' });
      tower(C, R, lx0 + 2, lz0 + 2, lx0 + 30, lz0 + 18, 80, 'cbd');
      break;
    }
    case 'mall': {
      const x0 = lx0 + 3, z0 = lz0 + 3, x1 = lx1 - 3, z1 = lz1 - 3;
      bl.prism(rectPoly(x0, z0, x1, z1), y - 1, y + 5, C3('#d8d2c8'), { win: W(4, 5, 6, 11), vBase: y, roof: false });
      bl.prism(rectPoly(x0, z0, x1, z1), y + 5, y + 18, C3('#c9c3b8'), { win: W(0, 4, 4, 0), vBase: y + 5, roofColor: PAL.roofGray });
      bl.box(x0 + 10, y + 18, z0 + 10, x1 - 10, y + 21, z1 - 10, C3('#86b8d8'));
      C.collideRect(x0, z0, x1, z1, y - 1, y + 21);
      C.flatSign('NOVA MALL', (x0 + x1) / 2, y + 10, z0 - 0.06, 22, 4, Math.PI, [1, 0.5, 0.75]);
      C.poi('clothes', { x: (x0 + x1) / 2, z: lz0 - 2, label: '노바 몰 (옷가게)', icon: 'clothes' });
      break;
    }
    case 'dealership': {
      // Glass showroom with display podiums (cars placed by vehicle system).
      const x0 = lx0 + 6, z0 = lz0 + 10, x1 = lx1 - 6, z1 = lz0 + 50;
      const cx = (x0 + x1) / 2;
      bl.box(x0, y - 1, z0, x1, y + 0.3, z1, C3('#e8e6e0'));
      // thin pillars + roof slab + glass walls (curtain type with white frame)
      for (const px of [x0, x1]) for (const pz of [z0, z1]) bl.box(px - 0.3, y, pz - 0.3, px + 0.3, y + 8, pz + 0.3, PAL.white);
      bl.box(x0 - 1, y + 8, z0 - 1, x1 + 1, y + 9, z1 + 1, PAL.white);
      const gl = C3('#9fc3d6');
      const glassB = C.bld(cx, z0);
      glassB.quad([x0, y + 0.3, z0], [x1, y + 0.3, z0], [x1, y + 8, z0], [x0, y + 8, z0], gl, [[0, 0], [x1 - x0, 0], [x1 - x0, 8], [0, 8]], W(2, 8, 4, 2));
      glassB.quad([x1, y + 0.3, z1], [x0, y + 0.3, z1], [x0, y + 8, z1], [x1, y + 8, z1], gl, [[0, 0], [x1 - x0, 0], [x1 - x0, 8], [0, 8]], W(2, 8, 4, 2));
      glassB.quad([x0, y + 0.3, z1], [x0, y + 0.3, z0], [x0, y + 8, z0], [x0, y + 8, z1], gl, [[0, 0], [z1 - z0, 0], [z1 - z0, 8], [0, 8]], W(2, 8, 4, 2));
      glassB.quad([x1, y + 0.3, z0], [x1, y + 0.3, z1], [x1, y + 8, z1], [x1, y + 8, z0], gl, [[0, 0], [z1 - z0, 0], [z1 - z0, 8], [0, 8]], W(2, 8, 4, 2));
      // walls as colliders with door gap on the north side
      C.collideRect(x0, z0 - 0.3, cx - 4, z0 + 0.3, y, y + 9); C.collideRect(cx + 4, z0 - 0.3, x1, z0 + 0.3, y, y + 9);
      C.collideRect(x0, z1 - 0.3, x1, z1 + 0.3, y, y + 9);
      C.collideRect(x0 - 0.3, z0, x0 + 0.3, z1, y, y + 9); C.collideRect(x1 - 0.3, z0, x1 + 0.3, z1, y, y + 9);
      C.flatSign('HORIZON MOTORS', cx, y + 9.2, z0 - 1.05, 22, 2.4, Math.PI, [1, 0.85, 0.5]);
      for (let k = 0; k < 4; k++) bl.cylinder(x0 + 8 + k * ((x1 - x0 - 16) / 3), (z0 + z1) / 2, 3.2, y + 0.3, y + 0.55, 18, C3('#30343a'));
      C.poi('dealership', { x: cx, z: z0 + 4, label: '호라이즌 모터스', icon: 'dealer', inside: { x0, z0, x1, z1 }, podiums: [0, 1, 2, 3].map((k) => ({ x: x0 + 8 + k * ((x1 - x0 - 16) / 3), z: (z0 + z1) / 2, y: y + 0.55 })) });
      mansion(C, R, lx0 + 10, lz1 - 40, lx1 - 30, lz1 - 10, 'S');
      break;
    }
    case 'modShop': {
      const x0 = lx0 + 4, z0 = lz0 + 4, x1 = lx1 - 4, z1 = lz0 + 44;
      bl.prism(rectPoly(x0, z0, x1, z1), y - 1, y + 9, C3('#3a3f46'), { win: W(6, 9, 6, 3), vBase: y, roof: false });
      bl.gable(x0, z0, x1, z1, y + 9, 1.4, PAL.roofGray);
      // big garage doors (dark) facing north
      for (let k = 0; k < 3; k++) { const dx = x0 + 8 + k * 14; bl.box(dx, y, z0 - 0.15, dx + 9, y + 5.5, z0, C3('#20242a')); }
      C.collideRect(x0, z0, x1, z1, y - 1, y + 10);
      const nb = C.neon(x0, z0);
      nb.box(x0 + 2, y + 6.4, z0 - 0.3, x1 - 2, y + 6.7, z0 - 0.1, C3('#ff3fb0'));
      C.flatSign('NEON GARAGE', (x0 + x1) / 2, y + 7, z0 - 0.35, 18, 2, Math.PI, [1, 0.3, 0.8]);
      C.poi('modShop', { x: (x0 + x1) / 2, z: z0 - 6, label: '네온 개러지 (튜닝, 정비)', icon: 'mod' });
      midrise(C, R, lx0 + 4, lz1 - 30, lx1 - 4, lz1 - 2, 5, 'apartment', 'S');
      break;
    }
    case 'cafe': {
      // Art-deco block with the Sunrise Coffee on the ocean side.
      const x0 = lx1 - 26, z0 = lz0 + 30, x1 = lx1, z1 = lz0 + 58;
      bl.prism(roundRectPoly(x0, z0, x1, z1, 3, 3), y - 1, y + 4.4, PAL.white, { win: W(4, 4.4, 4, 6), vBase: y, roof: false });
      bl.prism(roundRectPoly(x0, z0, x1, z1, 3, 3), y + 4.4, y + 11.2, C3('#ffd0a6'), { win: W(5, 3.4, 2.8, 6), vBase: y + 4.4, roofColor: PAL.roofLight });
      C.collideRect(x0, z0, x1, z1, y - 1, y + 11.2);
      C.flatSign('SUNRISE COFFEE', x1 + 0.1, y + 5, (z0 + z1) / 2, 16, 2.2, Math.PI / 2, [1, 0.55, 0.3]);
      cafeUmbrellas(C, R, x1, z0, z1);
      C.poi('cafe', { x: x1 + 4, z: (z0 + z1) / 2, label: '선라이즈 커피 (배달)', icon: 'cafe' });
      rest(C, R, b, [[lx0, lz0, x0 - 2, lz1], [x0, lz0, lx1, z0 - 2], [x0, z1 + 2, lx1, lz1]]);
      break;
    }
    case 'tourOffice': {
      const x0 = lx1 - 24, z0 = lz0 + 14, x1 = lx1, z1 = lz0 + 38;
      bl.prism(roundRectPoly(x0, z0, x1, z1, 4, 3), y - 1, y + 4.4, PAL.white, { win: W(4, 4.4, 4, 8), vBase: y, roof: false });
      bl.prism(roundRectPoly(x0, z0, x1, z1, 4, 3), y + 4.4, y + 14.6, C3('#9fe3e6'), { win: W(5, 3.4, 2.8, 8), vBase: y + 4.4, roofColor: PAL.roofLight });
      C.collideRect(x0, z0, x1, z1, y - 1, y + 14.6);
      C.flatSign('TOURS', x1 + 0.1, y + 5, (z0 + z1) / 2, 8, 2, Math.PI / 2, [0.3, 0.9, 1]);
      C.flatSign('PHOTO CLUB', x1 + 0.1, y + 8, (z0 + z1) / 2, 10, 1.6, Math.PI / 2, [1, 0.9, 0.4]);
      C.poi('tour', { x: x1 + 4, z: (z0 + z1) / 2 - 4, label: '노바 투어 (관광 가이드)', icon: 'tour' });
      C.poi('photo', { x: x1 + 4, z: (z0 + z1) / 2 + 4, label: '포토 클럽 (사진 미션)', icon: 'photo' });
      rest(C, R, b, [[lx0, lz0, x0 - 2, lz1], [x0, z1 + 2, lx1, lz1]]);
      break;
    }
    case 'home': {
      // Player's apartment building (front door on the north street).
      const x0 = lx0 + 10, z0 = lz0 + 2, x1 = lx0 + 46, z1 = lz0 + 30;
      midrise(C, R, x0, z0, x1, z1, 5, 'apartment', 'N');
      C.flatSign('HOME', (x0 + x1) / 2, y + 3.3, z0 - 0.1, 5, 1.2, Math.PI, [0.6, 1, 0.7]);
      C.poi('home', { x: (x0 + x1) / 2, z: z0 - 2.2, label: '내 아파트 (저장, 잠자기, 차고)', icon: 'home' });
      // garage lot next to it
      C.poi('garage', { x: x1 + 12, z: z0 + 10, label: '내 차고', icon: 'garage' });
      for (let k = 0; k < 4; k++) C.city.chunk(x1, z0).mark.quad([x1 + 4 + k * 4, y + 0.02, z0 + 2], [x1 + 4 + k * 4, y + 0.02, z0 + 14], [x1 + 4.2 + k * 4, y + 0.02, z0 + 14], [x1 + 4.2 + k * 4, y + 0.02, z0 + 2], [0.9, 0.9, 0.9]);
      rest(C, R, b, [[lx0, z1 + 8, lx1, lz1]], 'res');
      break;
    }
    case 'arena': {
      const cx = b.cx, cz = b.cz, rx = (lx1 - lx0) / 2 - 6, rz = (lz1 - lz0) / 2 - 6;
      const n = 28, outer = [], inner = [];
      for (let i = 0; i < n; i++) { const a = (i / n) * Math.PI * 2; outer.push([cx + Math.cos(a) * rx, cz + Math.sin(a) * rz]); inner.push([cx + Math.cos(a) * (rx - 10), cz + Math.sin(a) * (rz - 10)]); }
      bl.prism(outer, y - 1, y + 22, C3('#d9dde2'), { win: W(3, 5.5, 6, 21), vBase: y, roof: false, smooth: true });
      // roof ring
      for (let i = 0; i < n; i++) {
        const a = outer[i], b2 = outer[(i + 1) % n], c = inner[(i + 1) % n], d = inner[i];
        bl.quad([a[0], y + 22, a[1]], [d[0], y + 24, d[1]], [c[0], y + 24, c[1]], [b2[0], y + 22, b2[1]], C3('#eef0f2'));
      }
      const nb = C.neon(cx, cz);
      nb.prism(outer.map((p) => [cx + (p[0] - cx) * 1.003, cz + (p[1] - cz) * 1.003]), y + 18, y + 19, C3('#3fd0ff'), { roof: false, smooth: true });
      C.collideRect(cx - rx * 0.75, cz - rz * 0.75, cx + rx * 0.75, cz + rz * 0.75, y - 1, y + 24);
      C.collideRect(cx - rx * 0.95, cz - rz * 0.5, cx + rx * 0.95, cz + rz * 0.5, y - 1, y + 24);
      C.collideRect(cx - rx * 0.5, cz - rz * 0.95, cx + rx * 0.5, cz + rz * 0.95, y - 1, y + 24);
      C.flatSign('NOVA ARENA', cx, y + 14, cz - rz - 0.5, 20, 3, Math.PI, [0.4, 0.9, 1]);
      break;
    }
    case 'raceMeet': {
      // open asphalt lot with tire stacks and a container garage
      const x0 = lx0 + 4, z0 = lz0 + 4, x1 = lx0 + 30, z1 = lz0 + 22;
      warehouse(C, R, x0, z0, x1, z1);
      C.flatSign('STREET MEET', (x0 + x1) / 2, y + 9, z1 + 0.2, 16, 2.4, 0, [1, 0.3, 0.3]);
      C.poi('race', { x: b.cx + 10, z: b.cz + 10, label: '스트리트 밋 (레이스)', icon: 'race' });
      for (let k = 0; k < 6; k++) C.prop('container', lx1 - 8, lz0 + 10 + k * 6.5, { rot: Math.PI / 2, c: k % 5 });
      break;
    }
    case 'viewpoint': {
      const cx = b.cx, cz = b.cz;
      const P = C.paved(cx, cz);
      P.terrainQuad(cx - 18, cz - 12, cx + 18, cz + 12, (x, z) => C.h(x, z), 0.3, PATH, 6);
      for (let k = -2; k <= 2; k++) C.prop('bench', cx + k * 6, cz - 8, { rot: Math.PI });
      C.prop('telescope', cx - 10, cz - 10, { rot: Math.PI, collide: false });
      C.prop('telescope', cx + 10, cz - 10, { rot: Math.PI, collide: false });
      for (let k = 0; k < 10; k++) C.prop(k % 2 ? 'palm' : 'tree', cx - 30 + k * 6.5, cz + 18 + (k % 3) * 3, { s: R.range(0.9, 1.2), c: k % 3, rot: k });
      break;
    }
    default: break;
  }
}

function rest(C, R, b, rects, kind = 'deco') {
  for (const [x0, z0, x1, z1] of rects) {
    if (x1 - x0 < 10 || z1 - z0 < 10) continue;
    if (kind === 'res') { const m = 3; house(C, R, x0 + m, z0 + m, Math.min(x1 - m, x0 + 16), Math.min(z1 - m, z0 + 14), 'S'); continue; }
    midrise(C, R, x0 + 1, z0 + 1, x1 - 1, z1 - 1, R.int(3, 5), 'apartment', null);
  }
}

// ------------------------------------------------------------------ parks & plazas
export function park(C, R, b, city) {
  const { lx0, lz0, lx1, lz1, cx, cz } = b;
  const y = lotBase(C, b);
  const P = C.paved(cx, cz);
  // cross paths + ring
  P.terrainQuad(cx - 2, lz0, cx + 2, lz1, (x, z) => C.h(x, z), 0.17, PATH, 10);
  P.terrainQuad(lx0, cz - 2, lx1, cz + 2, (x, z) => C.h(x, z), 0.17, PATH, 10);
  const isMaple = b.i === 3 || b.i === 4;
  if (isMaple && b.i === 4) {
    // pond
    const pb = C.pool(cx, cz);
    const r = 22, poly = ngonPoly(cx + 14, cz + 16, r, 18);
    pb.cap(poly, y + 0.05, WATER, true);
    C.poi('maplePond', { x: cx + 14, z: cz + 16, label: '메이플 호수' });
  } else plazaFountain(C, R, cx, cz, y);
  for (let k = 0; k < 26; k++) {
    const x = R.range(lx0 + 4, lx1 - 4), z = R.range(lz0 + 4, lz1 - 4);
    if (Math.abs(x - cx) < 5 || Math.abs(z - cz) < 5) continue;
    if (isMaple && b.i === 4 && Math.hypot(x - cx - 14, z - cz - 16) < 26) continue;
    C.prop(R.chance(0.15) ? 'pine' : 'tree', x, z, { s: R.range(0.9, 1.5), rot: R() * 6.28, c: R.int(0, 3) });
  }
  for (let k = -2; k <= 2; k++) {
    if (k === 0) continue;
    C.prop('bench', cx + 4, cz + k * 12, { rot: -Math.PI / 2 });
    C.prop('bench', cx + k * 12, cz - 4, { rot: 0 });
  }
  C.prop('lamp', cx + 3, cz + 3, { rot: 0 }); C.prop('lamp', cx - 3, cz - 3, { rot: Math.PI });
}

export function plazaTrees(C, R, b) {
  const { lx0, lz0, lx1, lz1 } = b;
  for (let k = 0; k < 6; k++) {
    const x = lx0 + 3 + R() * (lx1 - lx0 - 6), z = R.chance(0.5) ? lz0 + 2.5 : lz1 - 2.5;
    if (!C.city.col.insideBuilding(x, z, 1.5)) C.prop('tree', x, z, { s: 0.9, rot: R() * 6, c: 1 });
  }
}

function plazaFountain(C, R, x, z, y) {
  const b = C.bld(x, z);
  b.cylinder(x, z, 5, y, y + 0.6, 20, C3('#d6d0c4'));
  C.pool(x, z).cap(ngonPoly(x, z, 4.4, 20), y + 0.62, WATER, true);
  b.cylinder(x, z, 0.6, y + 0.6, y + 2.4, 10, C3('#d6d0c4'));
  b.cylinder(x, z, 1.6, y + 2.4, y + 2.7, 14, C3('#d6d0c4'));
  C.collideCircle(x, z, 5, y, y + 0.7, 'fountain');
}

export function courtyard(C, R, b, depth, palms = false) {
  const { lx0, lz0, lx1, lz1 } = b;
  const x0 = lx0 + depth + 3, x1 = lx1 - depth - 3, z0 = lz0 + depth + 3, z1 = lz1 - depth - 3;
  if (x1 - x0 < 8 || z1 - z0 < 8) return;
  for (let k = 0; k < 5; k++) {
    const x = R.range(x0, x1), z = R.range(z0, z1);
    if (!C.city.col.insideBuilding(x, z, 2)) C.prop(palms ? 'palm' : 'tree', x, z, { s: R.range(0.8, 1.1), rot: R() * 6, c: R.int(0, 3) });
  }
  C.city.parkingSpots = C.city.parkingSpots || [];
  if (!palms) C.city.parkingSpots.push({ x: (x0 + x1) / 2, z: (z0 + z1) / 2 });
}

export function cafeUmbrellas(C, R, x1, z0, z1) {
  for (let z = z0 + 3; z < z1 - 2; z += 4.2) C.prop('cafeUmbrella', x1 + 2.6, z, { c: R.int(0, 3), rot: 0 });
}

export function houseLot(C, R, x0, z0, x1, z1, front) {
  const w = x1 - x0, d = z1 - z0;
  const setF = 6, setS = 2.5;
  let hx0, hz0, hx1, hz1;
  const hw = Math.min(w - setS * 2, R.range(10, 14)), hd = Math.min(d - 10, R.range(9, 12));
  if (front === 'N' || front === 'S') {
    hx0 = x0 + (w - hw) / 2; hx1 = hx0 + hw;
    if (front === 'N') { hz0 = z0 + setF; hz1 = hz0 + hd; } else { hz1 = z1 - setF; hz0 = hz1 - hd; }
  } else {
    hz0 = z0 + (d - hw) / 2; hz1 = hz0 + hw;
    if (front === 'W') { hx0 = x0 + setF; hx1 = hx0 + hd; } else { hx1 = x1 - setF; hx0 = hx1 - hd; }
  }
  house(C, R, hx0, hz0, hx1, hz1, front);
  // driveway
  const P = C.paved((x0 + x1) / 2, (z0 + z1) / 2);
  const dc = C3('#a7a49c');
  if (front === 'N') P.terrainQuad(hx1 + 0.5, z0, Math.min(x1 - 0.5, hx1 + 3.5), hz1, (x, z) => C.h(x, z), 0.18, dc, 8);
  if (front === 'S') P.terrainQuad(hx1 + 0.5, hz0, Math.min(x1 - 0.5, hx1 + 3.5), z1, (x, z) => C.h(x, z), 0.18, dc, 8);
  if (front === 'W') P.terrainQuad(x0, hz1 + 0.5, hx1, Math.min(z1 - 0.5, hz1 + 3.5), (x, z) => C.h(x, z), 0.18, dc, 8);
  if (front === 'E') P.terrainQuad(hx0, hz1 + 0.5, x1, Math.min(z1 - 0.5, hz1 + 3.5), (x, z) => C.h(x, z), 0.18, dc, 8);
  // yard tree, bushes, fence
  if (R.chance(0.7)) {
    const tx = front === 'N' || front === 'S' ? x0 + 2.5 : (x0 + x1) / 2 + R.range(-4, 4);
    const tz = front === 'N' ? z0 + 3 : front === 'S' ? z1 - 3 : z0 + 2.5;
    C.prop('tree', tx, tz, { s: R.range(0.8, 1.2), rot: R() * 6, c: R.int(0, 3) });
  }
  if (R.chance(0.5)) C.prop('bush', (hx0 + hx1) / 2 + R.range(-3, 3), front === 'N' ? hz0 - 1.2 : front === 'S' ? hz1 + 1.2 : (hz0 + hz1) / 2, { s: R.range(0.8, 1.2), collide: false });
  C.city.houseSpots = C.city.houseSpots || [];
  C.city.houseSpots.push({ ...doorPoint(hx0, hz0, hx1, hz1, front, 3.5), front });
}

export function estate(C, R, p, b) {
  const [x0, z0, x1, z1] = p;
  const w = x1 - x0, d = z1 - z0;
  const m = Math.min(w, d) * 0.18;
  const hx0 = x0 + m, hz0 = z0 + m, hx1 = x1 - m, hz1 = z0 + m + Math.min(d * 0.5, 26);
  mansion(C, R, hx0, hz0, Math.min(hx1, hx0 + 32), hz1, 'N');
  // pool behind
  const pz0 = hz1 + 3, pz1 = Math.min(z1 - 4, pz0 + 8), px0 = hx0 + 2, px1 = Math.min(hx1, hx0 + 16);
  if (pz1 - pz0 > 4) {
    const gy = Math.max(C.h(px0, pz0), C.h(px1, pz1)) + 0.25;
    C.bld(px0, pz0).box(px0 - 1.2, gy - 1, pz0 - 1.2, px1 + 1.2, gy, pz1 + 1.2, C3('#e9e4da'));
    C.pool(px0, pz0).cap(rectPoly(px0, pz0, px1, pz1), gy + 0.01, WATER, true);
  }
  // hedges along lot edge
  const hb = C.nat(x0, z0);
  for (const [a, c, e, f] of [[x0 + 1, z0 + 0.5, x1 - 1, z0 + 1.5], [x0 + 1, z1 - 1.5, x1 - 1, z1 - 0.5]]) {
    const gy = C.h((a + e) / 2, (c + f) / 2) + 0.15;
    hb.box(a, gy, c, (a + e) / 2 - 3, gy + 1.6, f, HEDGE);
    hb.box((a + e) / 2 + 3, gy, c, e, gy + 1.6, f, HEDGE);
  }
  for (let k = 0; k < 6; k++) C.prop(R.chance(0.6) ? 'palm' : 'tree', R.range(x0 + 3, x1 - 3), R.range(hz1 + 2, z1 - 3), { s: R.range(0.9, 1.3), rot: R() * 6, c: R.int(0, 3) });
  C.city.houseSpots = C.city.houseSpots || [];
  C.city.houseSpots.push({ x: (hx0 + Math.min(hx1, hx0 + 32)) / 2, z: hz0 - 4, front: 'N', luxury: true });
}

export function containerYard(C, R, r) {
  const [x0, z0, x1, z1] = r;
  for (let x = x0 + 2; x < x1 - 7; x += 7) {
    for (let z = z0 + 2; z < z1 - 3; z += 3.2) {
      if (R.chance(0.25)) continue;
      const stack = R.int(1, 3);
      for (let s = 0; s < stack; s++) C.prop('container', x + 3, z + 1.3, { rot: Math.PI / 2, c: R.int(0, 5), y: C.h(x, z) + 0.15 + s * 2.6, collide: s === 0 });
    }
  }
}
export function containerRow(C, R, x0, z0, x1, z1) {
  for (let x = x0 + 4; x < x1 - 4; x += 6.5) if (R.chance(0.7)) C.prop('container', x, (z0 + z1) / 2, { rot: 0, c: R.int(0, 5) });
}

// ------------------------------------------------------------------ outside the grid
export function outsideLandmarks(C, city) {
  const R = C.R;
  // Boardwalk pier with Ferris wheel.
  const deckMat = C3('#8a6a4c');
  for (const d of DECKS) {
    const b = C.bld((d.x0 + d.x1) / 2, (d.z0 + d.z1) / 2);
    b.box(d.x0, d.h - 0.4, d.z0, d.x1, d.h, d.z1, deckMat, { bottom: true });
    for (let x = d.x0 + 2; x < d.x1; x += 8) for (const z of [d.z0 + 1, d.z1 - 1]) {
      const g = C.h(x, z);
      b.box(x - 0.3, Math.min(g, -6), z - 0.3, x + 0.3, d.h - 0.4, z + 0.3, C3('#6a5240'));
    }
    // railings
    b.box(d.x0, d.h, d.z0, d.x1, d.h + 1, d.z0 + 0.12, PAL.white);
    b.box(d.x0, d.h, d.z1 - 0.12, d.x1, d.h + 1, d.z1, PAL.white);
  }
  const fw = ferrisWheel(1195, -108, DECKS[0].h);
  C.dynamic(fw.obj, fw.update);
  C.collideRect(1188, -112, 1202, -104, DECKS[0].h, DECKS[0].h + 40, 'wheel');
  C.flatSign('NOVA', 1192, DECKS[0].h + 3, -151.5, 10, 2.6, Math.PI, [1, 0.4, 0.7]);

  // Lifeguard towers on the beach (pastel, Miami photo).
  const lg = [C3('#ff8fb0'), C3('#7fe0d8'), C3('#ffd36b'), C3('#b6a0ff')];
  for (let z = -950, k = 0; z < 620; z += 190, k++) {
    if (Math.abs(z + 108) < 40) continue;
    const x = coastX(z) - 26, g = C.h(x, z);
    const b = C.bld(x, z);
    for (const [dx, dz] of [[-1.2, -1.2], [1.2, -1.2], [-1.2, 1.2], [1.2, 1.2]]) b.box(x + dx - 0.12, g - 0.3, z + dz - 0.12, x + dx + 0.12, g + 2.4, z + dz + 0.12, PAL.white);
    b.box(x - 1.8, g + 2.4, z - 1.8, x + 1.8, g + 4.6, z + 1.8, lg[k % 4], { win: W(7, 2.2, 2.4, k) });
    b.gable(x - 1.8, z - 1.8, x + 1.8, z + 1.8, g + 4.6, 0.8, PAL.white, 0.3);
    b.quad([x - 1, g + 2.4, z - 5], [x + 1, g + 2.4, z - 5], [x + 1, g + 0, z - 8], [x - 1, g + 0, z - 8], PAL.white);
    C.collideRect(x - 1.8, z - 1.8, x + 1.8, z + 1.8, g + 2.3, g + 5.4, 'tower');
  }

  // Lighthouse at the north point.
  {
    const x = 1010, z = -1215, g = Math.max(C.h(x, z), 0.3);
    const b = C.bld(x, z);
    b.cylinder(x, z, 9, g - 6, g + 1.5, 18, C3('#8a8478'));
    for (let k = 0; k < 6; k++) b.cylinder(x, z, 3.6 - k * 0.2, g + 1.5 + k * 4, g + 1.5 + (k + 1) * 4, 16, k % 2 ? C3('#d8403a') : PAL.white, { roof: false });
    b.cylinder(x, z, 2.6, g + 25.5, g + 28.5, 12, C3('#c8e8f0'), { win: W(2, 3, 1.5, 1) });
    b.spire(x, z, g + 28.5, 3, 2.5, 12, C3('#d8403a'));
    C.collideCircle(x, z, 3.8, g - 1, g + 30, 'lighthouse');
    const beam = lighthouseBeam(x, g + 27, z);
    C.dynamic(beam.obj, beam.update);
    // rocky base / jetty
    for (let k = 0; k < 40; k++) {
      const a = (k / 40) * Math.PI * 2, r = 10 + R() * 4;
      C.prop('rock', x + Math.cos(a) * r, z + Math.sin(a) * r, { s: R.range(1, 2.2), rot: R() * 6, y: C.h(x + Math.cos(a) * r, z + Math.sin(a) * r) - 0.4, collide: false });
    }
  }

  // Observatory on the mountain (end of Skyline Drive).
  {
    const x = -330, z = -1700, g = C.h(x, -1675);
    const b = C.bld(x, z);
    b.box(x - 30, g - 4, z - 12, x + 30, g + 0.2, z + 12, C3('#cfc8ba'));
    b.prism(rectPoly(x - 26, z - 8, x + 26, z + 8), g, g + 9, C3('#efe9dc'), { win: W(1, 4.5, 3.5, 4), vBase: g });
    C.collideRect(x - 26, z - 8, x + 26, z + 8, g - 4, g + 9);
    const domeC = C3('#3a3d42');
    for (const [dx, r] of [[0, 9], [-20, 5], [20, 5]]) {
      const cx = x + dx;
      b.cylinder(cx, z, r, g + 9, g + 11, 18, C3('#efe9dc'));
      for (let k = 0; k < 6; k++) {
        const a0 = (k / 6) * Math.PI / 2, a1 = ((k + 1) / 6) * Math.PI / 2;
        for (let s = 0; s < 18; s++) {
          const t0 = (s / 18) * Math.PI * 2, t1 = ((s + 1) / 18) * Math.PI * 2;
          const p = (a, t) => [cx + Math.cos(t) * Math.cos(a) * r, g + 11 + Math.sin(a) * r, z + Math.sin(t) * Math.cos(a) * r];
          b.quad(p(a0, t1), p(a0, t0), p(a1, t0), p(a1, t1), domeC);
        }
      }
    }
    C.prop('telescope', x - 10, z + 16, { rot: 0, collide: false, y: g + 0.2 });
    C.prop('telescope', x + 10, z + 16, { rot: 0, collide: false, y: g + 0.2 });
  }

  // NOVA hillside sign.
  {
    const x0 = -1585, z = -655;
    const letters = { N: [[0, 0, 1, 8], [4, 0, 5, 8], [1, 5, 2, 7], [2, 3, 3, 5], [3, 1, 4, 3]], O: [[0, 0, 1, 8], [4, 0, 5, 8], [1, 0, 4, 1], [1, 7, 4, 8]], V: [[0, 3, 1, 8], [4, 3, 5, 8], [1, 1, 2, 4], [3, 1, 4, 4], [2, 0, 3, 2]], A: [[0, 0, 1, 7], [4, 0, 5, 7], [1, 7, 4, 8], [1, 3, 4, 4]] };
    let ox = 0;
    for (const ch of 'NOVA') {
      for (const [a, b0, c, d] of letters[ch]) {
        const S = 2.2;
        const x = x0 + (ox + a) * S, w = (c - a) * S;
        const g = C.h(x + w / 2, z);
        C.bld(x, z).box(x, g + b0 * S - 1, z, x + w, g + d * S, z + 0.6, PAL.white);
        for (let k = 0; k < 2; k++) C.bld(x, z).box(x + w / 2 - 0.15, g - 2, z + 0.6, x + w / 2 + 0.15, g + 2, z + 1.4, C3('#777'));
      }
      ox += 7;
    }
    C.collideRect(x0, z, x0 + 30 * 2.2, z + 1.5, C.h(x0, z) - 2, C.h(x0, z) + 20, 'sign');
  }

  // Harbor: piers, cranes, cargo ship.
  for (const p of PIERS) {
    const b = C.bld(p.x0, p.z0);
    b.box(p.x0, p.h - 0.3, p.z0 - 0.3, p.x1, p.h + 0.05, p.z0, C3('#d9c13a'));
    b.box(p.x0, p.h - 0.3, p.z1, p.x1, p.h + 0.05, p.z1 + 0.3, C3('#d9c13a'));
    for (let x = p.x0 + 20; x < p.x1 - 30; x += 9) C.prop('container', x, p.z0 + 10, { rot: 0, c: Math.floor(x) % 5, y: p.h });
  }
  for (const [x, z] of [[1080, 795], [1130, 795], [1050, 915]]) crane(C, x, z, 1.2);
  ship(C, 1110, 820);
  ship(C, 1100, 940);
}

function crane(C, x, z, g) {
  const b = C.bld(x, z);
  const red = C3('#c8452f'), wht = PAL.white;
  for (const [dx, dz] of [[-6, -8], [6, -8], [-6, 8], [6, 8]]) {
    b.box(x + dx - 0.6, g, z + dz - 0.6, x + dx + 0.6, g + 38, z + dz + 0.6, red);
    C.collideCircle(x + dx, z + dz, 0.9, g, g + 38, 'crane');
  }
  b.box(x - 6.6, g + 36, z - 8.6, x + 6.6, g + 39, z + 8.6, red);
  b.box(x - 30, g + 40, z - 1.5, x + 55, g + 42.5, z + 1.5, red);
  b.box(x - 4, g + 39, z - 3, x + 4, g + 46, z + 3, wht, { win: W(1, 3.5, 2, 3) });
  b.box(x - 0.5, g + 42.5, z - 0.5, x + 0.5, g + 58, z + 0.5, red);
  for (let k = 0; k < 2; k++) b.box(x + 30 - k * 60, g + 42.5, z - 0.1, x + 31 - k * 60, g + 44, z + 0.1, wht);
  C.aviationLight(x, g + 58.5, z);
}

function ship(C, x, z) {
  const b = C.bld(x, z);
  const y = -0.6;
  const hull = [];
  for (let k = 0; k <= 10; k++) { const t = k / 10; hull.push([x - 70 + t * 140, z + 11 * Math.min(1, (1 - Math.abs(t - 0.5) * 2) * 4)]); }
  for (let k = 10; k >= 0; k--) { const t = k / 10; hull.push([x - 70 + t * 140, z - 11 * Math.min(1, (1 - Math.abs(t - 0.5) * 2) * 4)]); }
  const poly = hull.filter((p, i, a) => i === 0 || Math.hypot(p[0] - a[i - 1][0], p[1] - a[i - 1][1]) > 0.5);
  b.prism(poly, y - 8, y + 6, C3('#1f3a5a'), { roofColor: C3('#8a3a2a') });
  b.prism(poly.map(([px, pz]) => [x + (px - x) * 1.002, z + (pz - z) * 1.002]), y - 8, y, C3('#8a2a22'), { roof: false });
  b.prism(rectPoly(x + 40, z - 8, x + 55, z + 8), y + 6, y + 24, PAL.white, { win: W(1, 3, 2.5, 5) });
  C.collideRect(x - 66, z - 10.5, x + 66, z + 10.5, y - 8, y + 24, 'ship');
  const R = C.R;
  for (let cx = x - 55; cx < x + 35; cx += 6.4) for (let cz = z - 8; cz < z + 8; cz += 2.7) {
    const st = R.int(1, 3);
    for (let s = 0; s < st; s++) C.prop('container', cx, cz + 1.2, { rot: 0, c: R.int(0, 5), y: y + 6 + s * 2.6, collide: false });
  }
}

// Animated Ferris wheel (own mesh, rotates).
function ferrisWheel(x, z, deckY) {
  const g = new GeometryBuilder();
  const R = 17, cy = deckY + 20, n = 24;
  const white = PAL.white;
  for (let k = 0; k < n; k++) {
    const a0 = (k / n) * Math.PI * 2, a1 = ((k + 1) / n) * Math.PI * 2;
    for (const zz of [-1.4, 1.4]) {
      const p = (a, r) => [Math.cos(a) * r, Math.sin(a) * r];
      const [ax, ay] = p(a0, R), [bx, by] = p(a1, R), [cx, cyy] = p(a1, R - 0.6), [dx, dy] = p(a0, R - 0.6);
      g.quad([ax, ay, zz], [bx, by, zz], [cx, cyy, zz], [dx, dy, zz], white);
      g.quad([bx, by, zz], [ax, ay, zz], [dx, dy, zz], [cx, cyy, zz], white);
      // spokes
      g.quad([0, 0, zz], [ax * 0.98 + 0.15, ay * 0.98, zz], [ax * 0.98 - 0.15, ay * 0.98, zz], [0, 0.0, zz], white);
    }
  }
  const geo = g.build();
  const wheel = new THREE.Mesh(geo, propMaterial({ double: true, roughness: 0.5 }));
  // gondolas
  const gond = new THREE.InstancedMesh(new THREE.BoxGeometry(2.2, 2.2, 2.2), new THREE.MeshStandardMaterial({ color: 0xff5f8f, roughness: 0.5 }), n);
  const lights = new GeometryBuilder();
  for (let k = 0; k < n * 2; k++) {
    const a = (k / (n * 2)) * Math.PI * 2;
    const px = Math.cos(a) * (R + 0.2), py = Math.sin(a) * (R + 0.2);
    lights.box(px - 0.25, py - 0.25, -1.7, px + 0.25, py + 0.25, 1.7, k % 2 ? [1, 0.4, 0.8] : [0.4, 0.9, 1]);
  }
  const lightMesh = new THREE.Mesh(lights.build(), neonMaterial());
  const rot = new THREE.Group();
  rot.add(wheel, lightMesh);
  const root = new THREE.Group();
  root.position.set(x, cy, z);
  root.rotation.y = Math.PI / 2;
  root.add(rot);
  // support legs (static)
  const legs = new GeometryBuilder();
  for (const zz of [-4, 4]) {
    legs.quad([-9, -20, zz], [-8, -20, zz], [0.5, 0, zz * 0.4], [-0.5, 0, zz * 0.4], PAL.metal);
    legs.quad([8, -20, zz], [9, -20, zz], [0.5, 0, zz * 0.4], [-0.5, 0, zz * 0.4], PAL.metal);
  }
  root.add(new THREE.Mesh(legs.build(), propMaterial({ double: true, roughness: 0.5, metalness: 0.4 })));
  root.add(gond);
  const m = new THREE.Matrix4();
  const update = (dt, t) => {
    const a = t * 0.05;
    rot.rotation.z = a;
    for (let k = 0; k < n; k++) {
      const ang = a + (k / n) * Math.PI * 2;
      m.makeTranslation(Math.cos(ang) * R, Math.sin(ang) * R - 1.6, 0);
      gond.setMatrixAt(k, m);
    }
    gond.instanceMatrix.needsUpdate = true;
  };
  update(0, 0);
  wheel.castShadow = true;
  return { obj: root, update };
}

function lighthouseBeam(x, y, z) {
  const geo = new THREE.ConeGeometry(14, 160, 20, 1, true);
  geo.translate(0, -80, 0);
  geo.rotateZ(Math.PI / 2);
  const mat = new THREE.MeshBasicMaterial({ color: 0xfff2c0, transparent: true, opacity: 0.12, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide });
  const g = new THREE.Group();
  const beam = new THREE.Mesh(geo, mat);
  const beam2 = beam.clone(); beam2.rotation.y = Math.PI;
  g.add(beam, beam2);
  g.position.set(x, y, z);
  const update = (dt, t) => {
    g.rotation.y = t * 0.8;
    const n = U.uNight.value;
    g.visible = n > 0.25;
    mat.opacity = 0.14 * n;
  };
  return { obj: g, update };
}

export { doorPoint };
void facadeMaterial; void OCEAN_BLVD_X; void ROAD_TYPES; void roundRectPoly;
