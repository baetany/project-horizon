// City map: pre-rendered top-down image of Nova City used by the rotating
// minimap and the full-screen map (pan, zoom, click to set a GPS waypoint).
import { WORLD, coastX, DISTRICTS, districtAt, LANDMARKS } from '../world/layout.js';
import { clamp } from '../utils/math.js';

const MPP = 2; // meters per pixel in the base image
function tintHex(hex, k) {
  const n = parseInt(hex.slice(1), 16), r = n >> 16, g = (n >> 8) & 255, b = n & 255;
  const m = (c) => Math.round(c + (236 - c) * k);
  return `rgb(${m(r)},${m(g)},${m(b)})`;
}
export const POI_ICONS = {
  home: { c: '#ff8a5c', t: 'H' }, garage: { c: '#ff8a5c', t: 'G' }, dealer: { c: '#ffd166', t: '$' }, mod: { c: '#c77dff', t: 'T' },
  cafe: { c: '#c08552', t: 'C' }, tour: { c: '#06d6a0', t: 'i' }, photo: { c: '#4cc9f0', t: 'P' }, race: { c: '#ef476f', t: 'R' },
  clothes: { c: '#f78fb3', t: 'S' }, taxi: { c: '#ffd60a', t: 'T' }, gallery: { c: '#9d8df1', t: 'A' },
  police: { c: '#3d6bff', t: 'P' }, hospital: { c: '#ff4d5e', t: '+' }, gun: { c: '#e8a33a', t: 'W' }, store: { c: '#2fbf71', t: '24' },
  heli: { c: '#7fd1ff', t: 'H' },
  gang_vipers: { c: '#37b24d', t: 'V' }, gang_crowns: { c: '#e03131', t: 'C' }, jewel: { c: '#e6c35c', t: '◆' }, bank: { c: '#2f9e44', t: '$' }, dice: { c: '#9c36b5', t: '⚂' },
};

export class CityMap {
  constructor(game) {
    this.game = game;
    const size = WORLD.size / MPP;
    this.size = size;
    this.canvas = document.createElement('canvas');
    this.canvas.width = this.canvas.height = size;
    this.render();
  }
  toPx(x, z) { return [(x - WORLD.min) / MPP, (z - WORLD.min) / MPP]; }

  render() {
    const g = this.game, ctx = this.canvas.getContext('2d');
    const S = this.size;
    // terrain from the heightmap (coarse, then scaled up smoothly)
    const N = 300, img = ctx.createImageData(N, N), step = WORLD.size / N;
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
      const x = WORLD.min + (i + 0.5) * step, z = WORLD.min + (j + 0.5) * step;
      const h = g.hm.height(x, z);
      let r, gg, b;
      if (x > coastX(z) + 4 || h < WORLD.seaLevel - 0.4) { const d = clamp((x - coastX(z)) / 400, 0, 1); r = 40 - d * 20; gg = 150 - d * 70; b = 190 - d * 40; }
      else if (x > coastX(z) - 45 && x > 900) { r = 236; gg = 222; b = 186; }
      else { const k = clamp(h / 140, 0, 1); r = 150 + k * 30; gg = 180 - k * 40; b = 130 - k * 20; if (h > 90) { r = 170; gg = 160; b = 140; } }
      const o = (j * N + i) * 4; img.data[o] = r; img.data[o + 1] = gg; img.data[o + 2] = b; img.data[o + 3] = 255;
    }
    const tmp = document.createElement('canvas'); tmp.width = tmp.height = N;
    tmp.getContext('2d').putImageData(img, 0, 0);
    ctx.imageSmoothingEnabled = true;
    ctx.drawImage(tmp, 0, 0, S, S);
    // blocks
    for (const b of g.city.blocks) {
      const [x0, z0] = this.toPx(b.ox0, b.oz0), [x1, z1] = this.toPx(b.ox1, b.oz1);
      const d = DISTRICTS[b.district];
      ctx.fillStyle = b.park ? '#8fcf7a' : d ? tintHex(d.color, 0.72) : '#d9d4cb';
      ctx.fillRect(x0, z0, x1 - x0, z1 - z0);
    }
    // roads
    const order = ['street', 'mountain', 'avenue', 'boulevard', 'highway'];
    const color = { street: '#ffffff', avenue: '#fff7e0', boulevard: '#fff1c4', highway: '#ffb547', mountain: '#f4eee2' };
    for (const type of order) {
      ctx.strokeStyle = color[type]; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
      for (const e of g.net.edges) {
        if (e.type !== type) continue;
        ctx.lineWidth = Math.max(2.5, (e.spec.half * 2) / MPP);
        ctx.beginPath();
        e.pts.forEach((p, i) => { const [x, y] = this.toPx(p[0], p[1]); i ? ctx.lineTo(x, y) : ctx.moveTo(x, y); });
        ctx.stroke();
      }
    }
    // buildings footprints (dark-ish) from the collision rects
    ctx.fillStyle = 'rgba(70,80,100,0.35)';
    for (const r of g.col.rects) {
      if (r.kind !== 'building') continue;
      const [x0, z0] = this.toPx(r.x0, r.z0), [x1, z1] = this.toPx(r.x1, r.z1);
      ctx.fillRect(x0, z0, Math.max(1, x1 - x0), Math.max(1, z1 - z0));
    }
  }

  // Draw the map region centered at (cx,cz) into ctx with given scale (px per meter) and rotation.
  drawRegion(ctx, w, h, cx, cz, scale, rot = 0) {
    ctx.save();
    ctx.translate(w / 2, h / 2);
    ctx.rotate(rot);
    const k = scale * MPP;
    const [px, pz] = this.toPx(cx, cz);
    ctx.drawImage(this.canvas, -px * k, -pz * k, this.size * k, this.size * k);
    ctx.restore();
  }
}

// Draw a small round icon with a letter.
export function drawIcon(ctx, x, y, icon, r = 8) {
  ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fillStyle = icon.c; ctx.fill();
  ctx.lineWidth = 2; ctx.strokeStyle = 'rgba(10,20,40,0.85)'; ctx.stroke();
  ctx.fillStyle = '#0b1526'; ctx.font = `800 ${Math.round(r * 1.2)}px Outfit, sans-serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText(icon.t, x, y + 0.5);
}

export function drawArrow(ctx, x, y, ang, color = '#fff', size = 9) {
  ctx.save(); ctx.translate(x, y); ctx.rotate(ang);
  ctx.beginPath(); ctx.moveTo(0, -size); ctx.lineTo(size * 0.72, size * 0.8); ctx.lineTo(0, size * 0.4); ctx.lineTo(-size * 0.72, size * 0.8); ctx.closePath();
  ctx.fillStyle = color; ctx.fill(); ctx.lineWidth = 2; ctx.strokeStyle = 'rgba(10,20,40,0.9)'; ctx.stroke();
  ctx.restore();
}

export { districtAt, LANDMARKS };
