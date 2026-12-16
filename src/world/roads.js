// Road network: a graph of nodes (intersections/junctions) and edges (road
// segments with lanes). Used by rendering, traffic AI, GPS routing and the
// minimap. Pure data, no three.js here.
import {
  GRID_X, GRID_Z, ROAD_TYPES, gridRoadTypeX, gridRoadTypeZ, OCEAN_BLVD_X, streetNameX, streetNameZ,
} from './layout.js';
import { hash2, clamp } from '../utils/math.js';

export class RoadNode {
  constructor(id, x, z) {
    this.id = id; this.x = x; this.z = z;
    this.edges = []; // {edge, dir: +1 if edge starts here (a), -1 if ends here (b)}
    this.control = 'none'; // 'signal' | 'stop' | 'yield' | 'none'
    this.phaseOffset = 0;
    this.greenA = 14; this.greenB = 14;
    this.grid = null; // {i,j} if a grid node
    this.size = 0; // half size of intersection patch
  }
  get degree() { return this.edges.length; }
}

export class RoadEdge {
  constructor(id, a, b, type, pts, name) {
    this.id = id; this.a = a; this.b = b; this.type = type; this.spec = ROAD_TYPES[type];
    this.pts = pts; // [[x,z],...] from a to b (centerline, untrimmed)
    this.name = name || this.spec.name;
    this.cum = [0];
    for (let i = 1; i < pts.length; i++) {
      this.cum.push(this.cum[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
    }
    this.length = this.cum[this.cum.length - 1];
    this.trimA = 0; this.trimB = 0; // geometric trim (intersection patch)
    this.lanes = { 1: [], [-1]: [] };
  }
  // Sample centerline at distance s: returns {x,z,dx,dz}
  sample(s) { return samplePolyline(this.pts, this.cum, s); }
}

export function samplePolyline(pts, cum, s) {
  const n = pts.length;
  if (s <= 0) {
    const dx = pts[1][0] - pts[0][0], dz = pts[1][1] - pts[0][1], l = Math.hypot(dx, dz) || 1;
    return { x: pts[0][0] + dx / l * s, z: pts[0][1] + dz / l * s, dx: dx / l, dz: dz / l };
  }
  const L = cum[n - 1];
  if (s >= L) {
    const dx = pts[n - 1][0] - pts[n - 2][0], dz = pts[n - 1][1] - pts[n - 2][1], l = Math.hypot(dx, dz) || 1;
    return { x: pts[n - 1][0] + dx / l * (s - L), z: pts[n - 1][1] + dz / l * (s - L), dx: dx / l, dz: dz / l };
  }
  // binary search
  let lo = 0, hi = n - 1;
  while (hi - lo > 1) { const m = (lo + hi) >> 1; if (cum[m] <= s) lo = m; else hi = m; }
  const seg = cum[hi] - cum[lo] || 1e-6;
  const t = (s - cum[lo]) / seg;
  const dx = pts[hi][0] - pts[lo][0], dz = pts[hi][1] - pts[lo][1], l = Math.hypot(dx, dz) || 1;
  return { x: pts[lo][0] + dx * t, z: pts[lo][1] + dz * t, dx: dx / l, dz: dz / l };
}

// A lane is a directed polyline the traffic follows.
export class Lane {
  constructor(id, edge, dir, index, pts) {
    this.id = id; this.edge = edge; this.dir = dir; this.index = index;
    this.pts = pts;
    this.cum = [0];
    for (let i = 1; i < pts.length; i++) this.cum.push(this.cum[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
    this.length = this.cum[this.cum.length - 1];
    this.from = dir === 1 ? edge.a : edge.b;
    this.to = dir === 1 ? edge.b : edge.a;
    this.cars = []; // occupancy, maintained by traffic system
    this.speed = edge.spec.speed;
    this.isConnector = false;
  }
  sample(s) { return samplePolyline(this.pts, this.cum, s); }
}

// Smooth polyline through control points (Catmull-Rom), sampled every `step` m.
export function catmull(points, step = 6) {
  const out = [];
  const P = [points[0], ...points, points[points.length - 1]];
  for (let i = 1; i < P.length - 2; i++) {
    const p0 = P[i - 1], p1 = P[i], p2 = P[i + 1], p3 = P[i + 2];
    const segLen = Math.hypot(p2[0] - p1[0], p2[1] - p1[1]);
    const n = Math.max(2, Math.ceil(segLen / step));
    for (let k = 0; k < n; k++) {
      const t = k / n, t2 = t * t, t3 = t2 * t;
      const f = (a, b, c, d) => 0.5 * ((2 * b) + (-a + c) * t + (2 * a - 5 * b + 4 * c - d) * t2 + (-a + 3 * b - 3 * c + d) * t3);
      out.push([f(p0[0], p1[0], p2[0], p3[0]), f(p0[1], p1[1], p2[1], p3[1])]);
    }
  }
  out.push(points[points.length - 1].slice());
  return out;
}

// Polyline with rounded corners (fillets) of radius r.
export function filletPolyline(points, r, step = 8) {
  const out = [points[0].slice()];
  for (let i = 1; i < points.length - 1; i++) {
    const p = points[i], a = points[i - 1], b = points[i + 1];
    const d1x = p[0] - a[0], d1z = p[1] - a[1], l1 = Math.hypot(d1x, d1z);
    const d2x = b[0] - p[0], d2z = b[1] - p[1], l2 = Math.hypot(d2x, d2z);
    const u1 = [d1x / l1, d1z / l1], u2 = [d2x / l2, d2z / l2];
    const rr = Math.min(r, l1 * 0.45, l2 * 0.45);
    const s = [p[0] - u1[0] * rr, p[1] - u1[1] * rr];
    const e = [p[0] + u2[0] * rr, p[1] + u2[1] * rr];
    out.push(s);
    const n = Math.max(3, Math.ceil((rr * 1.6) / step));
    for (let k = 1; k < n; k++) {
      const t = k / n;
      // quadratic bezier s -> p -> e
      const x = (1 - t) * (1 - t) * s[0] + 2 * (1 - t) * t * p[0] + t * t * e[0];
      const z = (1 - t) * (1 - t) * s[1] + 2 * (1 - t) * t * p[1] + t * t * e[1];
      out.push([x, z]);
    }
    out.push(e);
  }
  out.push(points[points.length - 1].slice());
  // densify long straight segments so terrain following works
  const dense = [out[0]];
  for (let i = 1; i < out.length; i++) {
    const a = out[i - 1], b = out[i];
    const L = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const n = Math.max(1, Math.ceil(L / 40));
    for (let k = 1; k <= n; k++) dense.push([a[0] + (b[0] - a[0]) * k / n, a[1] + (b[1] - a[1]) * k / n]);
  }
  return dense;
}

export class RoadNetwork {
  constructor() {
    this.nodes = []; this.edges = []; this.lanes = [];
    this.gridNodes = new Map(); // "i,j" -> node
    this.connectorCache = new Map();
    this.build();
  }

  addNode(x, z) { const n = new RoadNode(this.nodes.length, x, z); this.nodes.push(n); return n; }
  addEdge(a, b, type, pts, name) {
    if (!pts) pts = [[a.x, a.z], [b.x, b.z]];
    pts[0] = [a.x, a.z]; pts[pts.length - 1] = [b.x, b.z];
    const e = new RoadEdge(this.edges.length, a, b, type, pts, name);
    this.edges.push(e);
    a.edges.push({ edge: e, dir: 1 });
    b.edges.push({ edge: e, dir: -1 });
    return e;
  }
  nodeNear(x, z, tol = 2) { return this.nodes.find((n) => Math.abs(n.x - x) < tol && Math.abs(n.z - z) < tol); }

  build() {
    // 1. City grid.
    for (let j = 0; j < GRID_Z.length; j++) {
      for (let i = 0; i < GRID_X.length; i++) {
        const n = this.addNode(GRID_X[i], GRID_Z[j]);
        n.grid = { i, j };
        this.gridNodes.set(i + ',' + j, n);
      }
    }
    for (let j = 0; j < GRID_Z.length; j++) {
      for (let i = 0; i < GRID_X.length - 1; i++) {
        const a = this.gridNodes.get(i + ',' + j), b = this.gridNodes.get(i + 1 + ',' + j);
        this.addEdge(a, b, gridRoadTypeZ(GRID_Z[j]), null, streetNameZ(j));
      }
    }
    for (let i = 0; i < GRID_X.length; i++) {
      for (let j = 0; j < GRID_Z.length - 1; j++) {
        const a = this.gridNodes.get(i + ',' + j), b = this.gridNodes.get(i + ',' + (j + 1));
        this.addEdge(a, b, gridRoadTypeX(GRID_X[i]), null, streetNameX(i));
      }
    }

    // 2. Highway "Horizon Loop" (U shape around the city, both ends on Ocean Blvd).
    const HN = -1260, HW = -1260, HS = 1120;
    const corners = [[OCEAN_BLVD_X, GRID_Z[0]], [OCEAN_BLVD_X, HN], [HW, HN], [HW, HS], [OCEAN_BLVD_X, HS], [OCEAN_BLVD_X, GRID_Z[GRID_Z.length - 1]]];
    const hwPts = filletPolyline(corners, 170, 8);
    const junctions = [];
    const north = [390, 0, -390, -800], west = [-800, -390, 0, 390, 800], south = [-800, -390, 0, 390];
    for (const x of north) junctions.push([x, HN, 'N']);
    for (const z of west) junctions.push([HW, z, 'W']);
    for (const x of south) junctions.push([x, HS, 'S']);
    // insert junction points into the polyline
    const startNode = this.gridNodes.get('15,0');
    const endNode = this.gridNodes.get('15,' + (GRID_Z.length - 1));
    const marks = [];
    for (const [jx, jz, side] of junctions) {
      let best = -1, bd = 1e9;
      for (let k = 0; k < hwPts.length - 1; k++) {
        const a = hwPts[k], b = hwPts[k + 1];
        const dx = b[0] - a[0], dz = b[1] - a[1], l2 = dx * dx + dz * dz;
        const t = clamp(((jx - a[0]) * dx + (jz - a[1]) * dz) / l2, 0, 1);
        const d = Math.hypot(a[0] + dx * t - jx, a[1] + dz * t - jz);
        if (d < bd) { bd = d; best = k; }
      }
      marks.push({ k: best, x: jx, z: jz, side });
    }
    marks.sort((m1, m2) => m1.k - m2.k || 0);
    // split polyline into edges
    let prevNode = startNode, cur = [hwPts[0]], k = 1, mi = 0;
    const hwNodes = [];
    for (; k < hwPts.length; k++) {
      while (mi < marks.length && marks[mi].k === k - 1) {
        const m = marks[mi++];
        cur.push([m.x, m.z]);
        const n = this.addNode(m.x, m.z);
        n.highwaySide = m.side;
        hwNodes.push(n);
        this.addEdge(prevNode, n, 'highway', cur, 'Horizon Loop');
        prevNode = n; cur = [[m.x, m.z]];
      }
      cur.push(hwPts[k]);
    }
    this.addEdge(prevNode, endNode, 'highway', cur, 'Horizon Loop');
    // Avenue extensions to the highway.
    for (const n of hwNodes) {
      let g;
      if (n.highwaySide === 'N') g = this.gridNodes.get(GRID_X.indexOf(n.x) + ',0');
      else if (n.highwaySide === 'S') g = this.gridNodes.get(GRID_X.indexOf(n.x) + ',' + (GRID_Z.length - 1));
      else g = this.gridNodes.get('0,' + GRID_Z.indexOf(n.z));
      if (g) this.addEdge(g, n, 'avenue', null, 'Connector');
    }

    // 3. Mountain roads.
    const findHw = (x, z) => this.nodes.find((n) => n.highwaySide && Math.abs(n.x - x) < 1 && Math.abs(n.z - z) < 1);
    const sky = catmull([[-390, HN], [-390, -1320], [-270, -1390], [-250, -1450], [-430, -1480], [-440, -1540], [-250, -1570], [-230, -1630], [-330, -1675]], 7);
    const obs = this.addNode(-330, -1675); obs.deadEnd = true;
    this.addEdge(findHw(-390, HN), obs, 'mountain', sky, 'Skyline Drive');
    const canyon = catmull([[HW, -390], [-1330, -410], [-1430, -380], [-1520, -450], [-1560, -560], [-1520, -680], [-1420, -760], [-1330, -800], [HW, -800]], 7);
    this.addEdge(findHw(HW, -390), findHw(HW, -800), 'mountain', canyon, 'Canyon Loop');
    const southHills = catmull([[-800, HS], [-810, 1200], [-700, 1290], [-520, 1330], [-390, 1290], [-220, 1360], [-60, 1300], [0, 1200], [0, HS]], 7);
    this.addEdge(findHw(-800, HS), findHw(0, HS), 'mountain', southHills, 'Ridge Road');

    this.setupControls();
    this.computeTrims();
    this.buildLanes();
  }

  setupControls() {
    for (const n of this.nodes) {
      const deg = n.degree;
      n.size = 0;
      for (const { edge } of n.edges) n.size = Math.max(n.size, edge.spec.half);
      if (deg <= 1) { n.control = 'deadend'; continue; }
      if (deg === 2) {
        // Pass-through unless the two roads meet at a sharp angle.
        n.control = 'none';
        continue;
      }
      if (n.highwaySide) { n.control = 'yield'; continue; }
      if (n.grid) {
        const types = n.edges.map((e) => e.edge.type);
        const allStreets = types.every((t) => t === 'street');
        const { i, j } = n.grid;
        const residential = GRID_X[i] < -390 || GRID_Z[j] > 520 || GRID_Z[j] < -520;
        const boundary = i === 0 || j === 0 || j === GRID_Z.length - 1;
        if (allStreets && (residential || boundary) && hash2(i, j) < 0.7) n.control = 'stop';
        else n.control = 'signal';
        n.phaseOffset = hash2(i * 7, j * 13) * 40;
        const nsAvenue = types.some((t, k) => (t === 'avenue' || t === 'boulevard') && Math.abs(n.edges[k].edge.pts[1][0] - n.edges[k].edge.pts[0][0]) < 1);
        const ewAvenue = types.some((t, k) => (t === 'avenue' || t === 'boulevard') && Math.abs(n.edges[k].edge.pts[1][1] - n.edges[k].edge.pts[0][1]) < 1);
        n.greenA = nsAvenue && !ewAvenue ? 18 : 13; // A = north/south movement
        n.greenB = ewAvenue && !nsAvenue ? 18 : 13;
      } else n.control = 'yield';
    }
  }

  // Signal state for traffic moving along `axis` ('A' = north/south, 'B' = east/west).
  // Returns 0 green, 1 yellow, 2 red, plus time left in phase.
  signal(node, axis, t) {
    if (node.control !== 'signal') return { s: 0, left: 99 };
    const Y = 3, R = 1.5;
    const cycle = node.greenA + Y + R + node.greenB + Y + R;
    let p = (t + node.phaseOffset) % cycle;
    if (axis === 'A') {
      if (p < node.greenA) return { s: 0, left: node.greenA - p };
      if (p < node.greenA + Y) return { s: 1, left: node.greenA + Y - p };
      return { s: 2, left: cycle - p };
    }
    p -= node.greenA + Y + R;
    if (p < 0) return { s: 2, left: -p };
    if (p < node.greenB) return { s: 0, left: node.greenB - p };
    if (p < node.greenB + Y) return { s: 1, left: node.greenB + Y - p };
    return { s: 2, left: cycle - (p + node.greenA + Y + R) };
  }
  // Axis of a direction vector.
  static axisOf(dx, dz) { return Math.abs(dz) >= Math.abs(dx) ? 'A' : 'B'; }

  computeTrims() {
    for (const e of this.edges) {
      for (const [node, isA] of [[e.a, true], [e.b, false]]) {
        let trim = 0;
        if (node.degree >= 3 || node.control === 'signal' || node.control === 'stop') {
          for (const { edge } of node.edges) if (edge !== e) trim = Math.max(trim, edge.spec.half);
        }
        if (isA) e.trimA = trim; else e.trimB = trim;
      }
    }
  }

  // Stop line distance from node center for an approach on edge e.
  stopOffset(e, node) {
    const base = node === e.a ? e.trimA : e.trimB;
    if (base === 0) return 0;
    return base + (node.grid ? 4.2 : 1.5);
  }

  buildLanes() {
    let id = 0;
    for (const e of this.edges) {
      const sp = e.spec;
      for (const dir of [1, -1]) {
        const startNode = dir === 1 ? e.a : e.b, endNode = dir === 1 ? e.b : e.a;
        const s0 = this.stopOffset(e, startNode) * 0.6; // lane begins after the intersection
        const s1 = e.length - this.stopOffset(e, endNode);
        // centerline points from s0 to s1 in travel direction
        const center = [];
        const N = Math.max(2, Math.ceil((s1 - s0) / 6));
        for (let k = 0; k <= N; k++) {
          const s = s0 + (s1 - s0) * (k / N);
          const sDir = dir === 1 ? s : e.length - s;
          const p = e.sample(sDir);
          center.push([p.x, p.z, dir === 1 ? p.dx : -p.dx, dir === 1 ? p.dz : -p.dz]);
        }
        for (let li = 0; li < sp.lanes; li++) {
          const off = sp.median / 2 + (li + 0.5) * sp.laneW;
          const pts = center.map(([x, z, dx, dz]) => [x - dz * off, z + dx * off]);
          const lane = new Lane(id++, e, dir, li, pts);
          e.lanes[dir].push(lane);
          this.lanes.push(lane);
        }
      }
    }
    this.laneCount = id;
  }

  // Outgoing lanes from a node that a car on `lane` may take, with turn type.
  options(lane) {
    const node = lane.to;
    const inDir = lane.sample(lane.length);
    const res = [];
    const nIn = lane.edge.spec.lanes;
    for (const { edge, dir } of node.edges) {
      const isUturn = edge === lane.edge;
      if (isUturn && node.degree > 1) continue;
      const outLanes = edge.lanes[dir];
      if (!outLanes.length) continue;
      const first = outLanes[0].sample(0);
      const cross = inDir.dx * first.dz - inDir.dz * first.dx;
      const dot = inDir.dx * first.dx + inDir.dz * first.dz;
      let turn = 'straight';
      if (isUturn) turn = 'uturn';
      else if (cross > 0.45) turn = 'right';
      else if (cross < -0.45) turn = 'left';
      else if (dot < 0) continue;
      const nOut = outLanes.length;
      let target;
      if (turn === 'right') { if (lane.index !== nIn - 1 && nIn > 1) continue; target = outLanes[nOut - 1]; }
      else if (turn === 'left' || turn === 'uturn') { if (lane.index !== 0 && nIn > 1) continue; target = outLanes[0]; }
      else target = outLanes[Math.min(nOut - 1, Math.round(lane.index * (nOut - 1) / Math.max(1, nIn - 1)))];
      res.push({ lane: target, turn });
    }
    return res;
  }

  // Bezier connector lane through an intersection (cached).
  connector(from, to) {
    const k = from.id * 100000 + to.id;
    let c = this.connectorCache.get(k);
    if (c) return c;
    const a = from.sample(from.length), b = to.sample(0);
    const d = Math.hypot(b.x - a.x, b.z - a.z);
    const uturn = from.edge === to.edge;
    const kk = uturn ? 9 : d * 0.42;
    const p0 = [a.x, a.z], p1 = [a.x + a.dx * kk, a.z + a.dz * kk], p2 = [b.x - b.dx * kk, b.z - b.dz * kk], p3 = [b.x, b.z];
    const n = Math.max(3, Math.ceil((d + (uturn ? 20 : 0)) / 3));
    const pts = [];
    for (let i = 0; i <= n; i++) {
      const t = i / n, u = 1 - t;
      pts.push([
        u * u * u * p0[0] + 3 * u * u * t * p1[0] + 3 * u * t * t * p2[0] + t * t * t * p3[0],
        u * u * u * p0[1] + 3 * u * u * t * p1[1] + 3 * u * t * t * p2[1] + t * t * t * p3[1],
      ]);
    }
    c = new Lane(-1, from.edge, from.dir, from.index, pts);
    c.isConnector = true; c.fromLane = from; c.toLane = to; c.node = from.to;
    c.speed = Math.min(from.speed, to.speed, uturn ? 4 : 9);
    c.from = from.to; c.to = from.to;
    this.connectorCache.set(k, c);
    return c;
  }

  // Nearest point on any road centerline (for GPS/minimap and respawn).
  nearestEdge(x, z, maxD = 1e9) {
    let best = null, bd = maxD;
    for (const e of this.edges) {
      const p = e.pts;
      // quick bbox reject
      for (let i = 0; i < p.length - 1; i++) {
        const ax = p[i][0], az = p[i][1], bx = p[i + 1][0], bz = p[i + 1][1];
        const dx = bx - ax, dz = bz - az, l2 = dx * dx + dz * dz || 1;
        const t = clamp(((x - ax) * dx + (z - az) * dz) / l2, 0, 1);
        const d = Math.hypot(ax + dx * t - x, az + dz * t - z);
        if (d < bd) { bd = d; best = { edge: e, d, s: e.cum[i] + Math.sqrt(l2) * t, x: ax + dx * t, z: az + dz * t, dx: dx / Math.sqrt(l2), dz: dz / Math.sqrt(l2) }; }
      }
    }
    return best;
  }

  // A* over nodes; returns list of points (polyline) from (x0,z0) to (x1,z1).
  route(x0, z0, x1, z1) {
    const s = this.nearestEdge(x0, z0), g = this.nearestEdge(x1, z1);
    if (!s || !g) return null;
    if (s.edge === g.edge) return [[x0, z0], [s.x, s.z], [g.x, g.z], [x1, z1]];
    const starts = [s.edge.a, s.edge.b], goals = new Set([g.edge.a.id, g.edge.b.id]);
    const open = new Map(), came = new Map(), gs = new Map();
    const h = (n) => Math.hypot(n.x - g.x, n.z - g.z);
    for (const n of starts) {
      const c = Math.hypot(n.x - s.x, n.z - s.z);
      gs.set(n.id, c); open.set(n.id, c + h(n)); came.set(n.id, null);
    }
    let found = null, guard = 0;
    while (open.size && guard++ < 5000) {
      let cur = -1, cf = Infinity;
      for (const [id, f] of open) if (f < cf) { cf = f; cur = id; }
      open.delete(cur);
      const node = this.nodes[cur];
      if (goals.has(cur)) { found = node; break; }
      for (const { edge } of node.edges) {
        const other = edge.a === node ? edge.b : edge.a;
        const cost = gs.get(cur) + edge.length / (edge.spec.speed / 12);
        if (!gs.has(other.id) || cost < gs.get(other.id)) {
          gs.set(other.id, cost); came.set(other.id, { node, edge }); open.set(other.id, cost + h(other));
        }
      }
    }
    if (!found) return null;
    const chain = [];
    let n = found;
    while (n) { chain.push(n); const c = came.get(n.id); n = c ? c.node : null; }
    chain.reverse();
    const out = [[x0, z0], [s.x, s.z]];
    for (let i = 0; i < chain.length; i++) {
      const node = chain[i];
      if (i > 0) {
        const c = came.get(node.id);
        const pts = c.edge.a === node ? c.edge.pts.slice().reverse() : c.edge.pts;
        for (let k = 1; k < pts.length - 1; k++) out.push(pts[k]);
      }
      out.push([node.x, node.z]);
    }
    out.push([g.x, g.z], [x1, z1]);
    return out;
  }
}
