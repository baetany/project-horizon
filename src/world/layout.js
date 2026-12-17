// NOVA CITY master plan. Every generator (terrain, roads, buildings, props,
// traffic, missions, minimap) reads from this file, so the whole city stays
// consistent. Units are meters, +X = east, -Z = north, Y = up.
import { smoothstep, fbm, clamp } from '../utils/math.js';

export const WORLD = { min: -1800, max: 1800, size: 3600, seaLevel: -0.6 };

// Road grid center lines. Avenues are wider, streets are narrower.
export const GRID_X = [-1080, -940, -800, -660, -520, -390, -260, -130, 0, 130, 260, 390, 520, 660, 800, 940];
export const GRID_Z = [-1080, -940, -800, -660, -520, -390, -260, -130, 0, 130, 260, 390, 520, 660, 800, 940];
export const GRID_MIN_X = GRID_X[0], GRID_MAX_X = GRID_X[GRID_X.length - 1];
export const GRID_MIN_Z = GRID_Z[0], GRID_MAX_Z = GRID_Z[GRID_Z.length - 1];
export const OCEAN_BLVD_X = 940;

export const ROAD_TYPES = {
  street:   { lanes: 1, laneW: 3.4, median: 0,   shoulder: 1.3, speed: 12, sidewalk: 4.0, name: 'Street' },
  avenue:   { lanes: 2, laneW: 3.4, median: 0.6, shoulder: 0.7, speed: 15, sidewalk: 5.0, name: 'Avenue' },
  boulevard:{ lanes: 2, laneW: 3.5, median: 2.4, shoulder: 0.8, speed: 14, sidewalk: 6.0, name: 'Boulevard' },
  highway:  { lanes: 3, laneW: 3.6, median: 1.2, shoulder: 2.2, speed: 27, sidewalk: 0,   name: 'Highway' },
  mountain: { lanes: 1, laneW: 3.6, median: 0,   shoulder: 0.9, speed: 17, sidewalk: 0,   name: 'Road' },
};
for (const k in ROAD_TYPES) {
  const t = ROAD_TYPES[k];
  t.key = k;
  t.half = t.median / 2 + t.lanes * t.laneW + t.shoulder;
}

const AVENUE_X = new Set([-800, -390, 0, 390, 660]);
const AVENUE_Z = new Set([-800, -390, 0, 390, 800]);
export function gridRoadTypeX(x) { return x === OCEAN_BLVD_X ? 'boulevard' : AVENUE_X.has(x) ? 'avenue' : 'street'; }
export function gridRoadTypeZ(z) { return AVENUE_Z.has(z) ? 'avenue' : 'street'; }

// Street names (original, fictional).
const AVE_NAMES = ['Cypress', 'Juniper', 'Harbor', 'Laurel', 'Mission', 'Grand', 'Union', 'Central', 'Meridian', 'Sterling', 'Bayview', 'Crescent', 'Palm', 'Coral', 'Marina', 'Ocean'];
const ST_NAMES = ['Summit', 'Ridge', 'Vista', 'Canyon', 'Aurora', 'Lincoln', 'Fifth', 'Fourth', 'Main', 'Second', 'Third', 'Willow', 'Pacific', 'Dockside', 'Foundry', 'Pier'];
export function streetNameX(i) { return AVE_NAMES[i] + (GRID_X[i] === OCEAN_BLVD_X ? ' Blvd' : AVENUE_X.has(GRID_X[i]) ? ' Ave' : ' Ave'); }
export function streetNameZ(j) { return ST_NAMES[j] + (AVENUE_Z.has(GRID_Z[j]) ? ' Blvd' : ' St'); }

// Coastline: east side of the city. Port area in the south-east has a quay wall.
export function coastX(z) {
  if (z > 690) return 985 + Math.max(0, (700 - z)) * 0.5;
  return 1045 + 22 * Math.sin(z / 170) + 10 * Math.sin(z / 61 + 1.3);
}

// Harbor piers (solid concrete decks) and the boardwalk pier on the beach.
export const PIERS = [
  { x0: 975, x1: 1190, z0: 725, z1: 770, h: 1.2, kind: 'cargo' },
  { x0: 975, x1: 1160, z0: 845, z1: 890, h: 1.2, kind: 'cargo' },
];
// Wooden pleasure pier with Ferris wheel (deck surface with pillars below).
export const DECKS = [
  { x0: 1000, x1: 1235, z0: -118, z1: -98, h: 2.2, kind: 'boardwalk' },
  { x0: 1150, x1: 1235, z0: -150, z1: -66, h: 2.2, kind: 'boardwalk' },
];

// Stunt jumps: a kicker ramp whose low end sits at (x, z) facing yaw, and a
// clear lane behind it where props and beach-goers are kept out.
export const STUNTS = [
  { id: 'beach_s', name: '선셋 비치 남쪽 점프', x: 972, z: 474, yaw: Math.PI, L: 10, W: 6, H: 2.3, need: 30, lane: 130 },
  { id: 'beach_n', name: '선셋 비치 북쪽 점프', x: 972, z: -714, yaw: 0, L: 10, W: 6, H: 2.3, need: 30, lane: 130 },
  { id: 'pier', name: '항구 부두 점프', x: 1086, z: 760, yaw: Math.PI / 2, L: 10, W: 6, H: 2.0, need: 28, lane: 94 },
];
for (const s of STUNTS) { s.fx = Math.sin(s.yaw); s.fz = Math.cos(s.yaw); }
// ramp shape: a kicker that gets steeper towards the lip
export const rampProfile = (t) => 0.55 * t + 0.45 * t * t;
export function stuntLaneAt(x, z, pad = 2) {
  for (const s of STUNTS) {
    const dx = x - s.x, dz = z - s.z;
    const lz = dx * s.fx + dz * s.fz, lx = -dx * s.fz + dz * s.fx;
    if (lz > -30 && lz < s.L + s.lane && Math.abs(lx) < s.W / 2 + pad) return s;
  }
  return null;
}

// Helipad on the second cargo pier: the flyable helicopter parks here (nose to land).
export const HELIPADS = [{ id: 'port', x: 1128, z: 870, yaw: -Math.PI / 2, r: 9 }];
export function helipadAt(x, z, pad = 0) {
  for (const h of HELIPADS) if (Math.hypot(x - h.x, z - h.z) < h.r + pad) return h;
  return null;
}

// District classification for a point.
export const DISTRICTS = {
  cbd:         { name: '센트럴 비즈니스 지구', en: 'Downtown', color: '#7fb4ff' },
  midtown:     { name: '미드타운', en: 'Midtown', color: '#b3a1ff' },
  coastal:     { name: '코스탈 디스트릭트', en: 'Coastal', color: '#4fe0d0' },
  beach:       { name: '선셋 비치', en: 'Sunset Beach', color: '#ffe08a' },
  luxury:      { name: '럭셔리 힐스', en: 'Luxury Hills', color: '#ffc46b' },
  residential: { name: '메이플 주택가', en: 'Residential', color: '#8fe08a' },
  industrial:  { name: '인더스트리얼 지구', en: 'Industrial', color: '#ff9a6b' },
  port:        { name: '노바 항구', en: 'Port Nova', color: '#ff7a6b' },
  outskirts:   { name: '외곽 산악지대', en: 'Outskirts', color: '#a8c58a' },
  ocean:       { name: '태평양', en: 'Ocean', color: '#2aa7d8' },
};

export function districtAt(x, z) {
  const cx = coastX(z);
  if (x > cx) return 'ocean';
  const inGrid = x >= GRID_MIN_X - 10 && x <= GRID_MAX_X + 12 && z >= GRID_MIN_Z - 10 && z <= GRID_MAX_Z + 10;
  if (x > OCEAN_BLVD_X + 8) return z > 680 ? 'port' : 'beach';
  if (!inGrid) return 'outskirts';
  if (z >= 660 && x >= 390) return 'port';
  if (z >= 520) return 'industrial';
  if (x >= 660) return z <= -660 ? 'luxury' : 'coastal';
  if (Math.abs(x) <= 390 && Math.abs(z) <= 390) return 'cbd';
  if (z <= -520 && x >= 130) return 'luxury';
  if (x <= -520 || (z >= 130 && x <= -260)) return 'residential';
  return 'midtown';
}

// Special blocks: parks and landmark sites (block indices i = x index, j = z index).
export function blockIndexOf(x, z) {
  let i = -1, j = -1;
  for (let k = 0; k < GRID_X.length - 1; k++) if (x >= GRID_X[k] && x < GRID_X[k + 1]) i = k;
  for (let k = 0; k < GRID_Z.length - 1; k++) if (z >= GRID_Z[k] && z < GRID_Z[k + 1]) j = k;
  return { i, j };
}
const key = (i, j) => i + ',' + j;
export const PARK_BLOCKS = new Set([
  key(3, 9), key(4, 9), // Maple Park (residential)
  key(6, 11),           // Horizon Square park (midtown)
  key(13, 4),           // Bayview gardens (coastal)
  key(2, 3),            // Ridge park
  key(9, 2),            // Luxury hills reserve
]);
// Landmark/POI blocks, used by the city generator to build something unique.
export const SPECIAL_BLOCKS = {
  [key(8, 7)]: 'novaTower',
  [key(7, 8)]: 'cityHall',
  [key(6, 6)]: 'taxiDepot',
  [key(9, 8)]: 'gallery',
  [key(8, 9)]: 'mall',
  [key(11, 3)]: 'dealership',
  [key(4, 6)]: 'modShop',
  [key(14, 7)]: 'cafe',
  [key(14, 8)]: 'tourOffice',
  [key(3, 10)]: 'home',
  [key(5, 13)]: 'arena',
  [key(13, 12)]: 'raceMeet',
};
export function specialBlock(i, j) { return SPECIAL_BLOCKS[key(i, j)] || null; }
export function isParkBlock(i, j) { return PARK_BLOCKS.has(key(i, j)); }

// Raw (unstamped) terrain height. Roads flatten it later in terrain.js.
export function rawHeight(x, z) {
  const cx = coastX(z);
  let h = 0;
  // Beach and sea floor.
  if (z <= 690) {
    const beachStart = cx - 70;
    if (x > beachStart) {
      const t = (x - beachStart) / 70;
      h = x < cx ? 0.35 - 1.0 * t : WORLD.seaLevel - 0.35 - (x - cx) * 0.07;
    }
  } else if (x > cx) {
    h = -9; // quay wall in port
  }
  // Luxury hills inside the grid (north-east).
  const hill = smoothstep(-540, -1120, z) * smoothstep(150, 560, x) * smoothstep(cx - 40, cx - 220, x);
  h += hill * (26 + 6 * fbm(x / 160, z / 160, 2));
  // Outskirts mountains (north and west), soft hills south.
  const dn = -1110 - z, dw = -1110 - x, ds = z - 990;
  const o = Math.max(dn, dw);
  if (o > 60) {
    const m = smoothstep(120, 700, o);
    const ridged = 1 - Math.abs(fbm(x / 520, z / 520, 3));
    h += m * (70 + 150 * ridged) + smoothstep(60, 320, o) * fbm(x / 110, z / 110, 3) * 10;
  }
  if (ds > 60 && x < cx - 100) {
    h += smoothstep(140, 700, ds) * (30 + 35 * fbm(x / 300, z / 300, 3));
  }
  // Fade mountains towards the ocean on the east.
  if (x > cx - 30 && h > 0 && z <= 690) h = Math.min(h, 0.35);
  return clamp(h, -16, 400);
}

// Points of interest: missions, shops, discoveries. Positions are filled in
// by the city generator (block centers) or are absolute here.
export const LANDMARKS = [
  { id: 'novaTower', name: '노바 타워', desc: '도시에서 가장 높은 340m 초고층 빌딩', x: 65, z: -65, photo: true },
  { id: 'cityHall', name: '시청 광장', desc: '돔 지붕이 있는 시청과 분수 광장', x: -65, z: 65, photo: true },
  { id: 'pier', name: '선셋 피어', desc: '대관람차가 있는 해변 부두', x: 1150, z: -108, photo: true },
  { id: 'pastelRow', name: '파스텔 로우', desc: '아르데코 호텔이 늘어선 해안 거리', x: 870, z: 150, photo: true },
  { id: 'lighthouse', name: '노스포인트 등대', desc: '도시 북쪽 끝의 하얀 등대', x: 1010, z: -1215, photo: true },
  { id: 'observatory', name: '그리핀 천문대', desc: '도시 전체가 내려다보이는 산 정상 천문대', x: -330, z: -1690, photo: true },
  { id: 'novaSign', name: 'NOVA 언덕 사인', desc: '서쪽 언덕 위 거대한 NOVA 글자', x: -1540, z: -640, photo: true },
  { id: 'port', name: '노바 항구 크레인', desc: '거대한 컨테이너 크레인이 있는 항구', x: 1080, z: 810, photo: true },
  { id: 'arena', name: '노바 아레나', desc: '남쪽의 대형 경기장', x: -325, z: 590, photo: true },
  { id: 'maplePark', name: '메이플 공원', desc: '호수와 산책로가 있는 공원', x: -520, z: 195, photo: false },
  { id: 'dealership', name: '호라이즌 모터스', desc: '고급 자동차 전시장', x: 455, z: -590, photo: false },
  { id: 'hillsViewpoint', name: '힐스 전망대', desc: '럭셔리 힐스 정상 전망 데크', x: 780, z: -1020, photo: true },
];

// Collectible "Nova Stars": scattered in reachable places.
export function collectiblePositions() {
  return [
    [-1000, -1000], [-870, -735], [-600, 870], [-455, 455], [-200, -960], [60, 470], [205, -205],
    [330, 330], [600, -330], [720, 600], [1000, 300], [1020, -600], [1100, 820], [1230, -150],
    [-1200, -300], [-1300, 600], [-700, -1300], [200, -1300], [-600, 1150], [400, 1150],
    [-420, -1540], [-1480, -520], [850, -950], [-330, 200], [470, 200], [-860, 140],
    [130, 860], [-130, -650], [700, -800], [990, 0],
  ];
}

export const SPAWN = { x: -590, z: 270, yaw: Math.PI }; // in front of the player's home
