// Shared materials and procedurally generated textures. Everything is made in
// code (canvas / shaders), so the game ships with zero external image assets.
import * as THREE from 'three';

// Global uniforms shared by custom shaders (updated by the environment).
export const U = {
  uTime: { value: 0 },
  uNight: { value: 0 },     // 0 day .. 1 night (drives window lights / lamps)
  uWet: { value: 0 },       // 0 dry .. 1 soaked (rain)
  uFogColor: { value: new THREE.Color(0xbfd8ff) },
};

export let maxAniso = 4;
export function setMaxAniso(v) { maxAniso = v; }

function canvas(w, h) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  return [c, c.getContext('2d')];
}
function tex(c, { repeat = true, srgb = true, aniso = true } = {}) {
  const t = new THREE.CanvasTexture(c);
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = aniso ? maxAniso : 1;
  t.generateMipmaps = true;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  return t;
}
function noiseFill(ctx, w, h, base, amp, count = 6000, size = 2) {
  ctx.fillStyle = base; ctx.fillRect(0, 0, w, h);
  for (let i = 0; i < count; i++) {
    const v = (Math.random() - 0.5) * amp;
    ctx.fillStyle = v > 0 ? `rgba(255,255,255,${v})` : `rgba(0,0,0,${-v})`;
    ctx.fillRect(Math.random() * w, Math.random() * h, size * Math.random() + 0.5, size * Math.random() + 0.5);
  }
}


// ---------- Photo textures (ambientCG, CC0), streamed from assets/tex ----------
// Materials use them when they arrived before the city meshes were built and
// fall back to the procedural canvases above when they did not.
export const PHOTO = { ready: false, tex: {}, info: null, avg: {} };
export async function loadPhotoTextures(timeoutMs = 12000) {
  try {
    const res = await fetch('assets/tex/textures.json');
    if (!res.ok) throw new Error('textures.json ' + res.status);
    PHOTO.info = await res.json();
    const loader = new THREE.TextureLoader();
    const load = (name, srgb) => new Promise((ok) => {
      loader.load('assets/tex/' + name, (t) => {
        t.wrapS = t.wrapT = THREE.RepeatWrapping;
        t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
        t.anisotropy = maxAniso;
        ok(t);
      }, undefined, () => ok(null));
    });
    const names = { facades: ['facades.webp', true] };
    for (const k of ['asphalt', 'sidewalk', 'plaster', 'grass', 'sand']) { names[k] = [k + '_c.webp', true]; names[k + 'N'] = [k + '_n.webp', false]; }
    const keys = Object.keys(names);
    const all = Promise.all(keys.map((k) => load(...names[k])));
    const list = await Promise.race([all, new Promise((ok) => setTimeout(() => ok(null), timeoutMs))]);
    if (!list) throw new Error('timeout');
    keys.forEach((k, i) => { PHOTO.tex[k] = list[i]; });
    for (const [k, m] of Object.entries(PHOTO.info.mats || {})) PHOTO.avg[k] = new THREE.Color().setRGB(m.avg[0], m.avg[1], m.avg[2], THREE.SRGBColorSpace);
    PHOTO.ready = keys.every((k) => PHOTO.tex[k]);
  } catch (e) {
    PHOTO.ready = false;
    console.warn('[Horizon] photo textures unavailable, using procedural ones', e);
  }
  return PHOTO.ready;
}
const P = (k) => (PHOTO.ready ? PHOTO.tex[k] : null);
const avgVec = (k) => { const c = PHOTO.avg[k] || new THREE.Color(0.5, 0.5, 0.5); return new THREE.Vector3(c.r, c.g, c.b); };

// Normal map helper for flat ground (tangent = +x, bitangent = +z).
const GROUND_NORMAL = `
  vec3 groundNormal(sampler2D nm, vec2 uv, float k, vec3 nView) {
    vec3 t = texture2D(nm, uv).xyz * 2.0 - 1.0;
    vec3 nW = (vec4(nView, 0.0) * viewMatrix).xyz;
    nW = normalize(nW + (vec3(1.0, 0.0, 0.0) * t.x + vec3(0.0, 0.0, 1.0) * t.y) * k * max(nW.y, 0.0));
    return normalize((viewMatrix * vec4(nW, 0.0)).xyz);
  }`;

// ---------- Road atlas: columns per road type, V repeats every 16 m ----------
// Column order must match ROAD_COLUMNS.
export const ROAD_COLUMNS = { street: 0, avenue: 1, boulevard: 2, highway: 3, mountain: 4, plain: 5, lot: 6, dirt: 7 };
export const ROAD_V_METERS = 16;
let roadTex = null;
export function roadTexture(ROAD_TYPES) {
  if (roadTex) return roadTex;
  const COLW = 256, H = 1024, W = COLW * 8;
  const [c, ctx] = canvas(W, H);
  noiseFill(ctx, W, H, '#3b3d41', 0.16, 70000, 2.2);
  // dirt column
  ctx.fillStyle = '#7a6a52'; ctx.fillRect(COLW * 7, 0, COLW, H);
  for (let i = 0; i < 4000; i++) { ctx.fillStyle = `rgba(${60 + Math.random() * 60},${50 + Math.random() * 40},30,0.35)`; ctx.fillRect(COLW * 7 + Math.random() * COLW, Math.random() * H, 3, 3); }
  // lot column (lighter concrete asphalt)
  ctx.fillStyle = 'rgba(120,120,120,0.35)'; ctx.fillRect(COLW * 6, 0, COLW, H);
  const pxPerM = H / ROAD_V_METERS;
  const drawType = (key, col) => {
    const t = ROAD_TYPES[key];
    const x0 = col * COLW, half = t.half, sx = COLW / (half * 2);
    const X = (m) => x0 + (m + half) * sx; // m: lateral offset from center (-half..half)
    // tire wear darker strips
    ctx.fillStyle = 'rgba(20,20,22,0.22)';
    for (let side = -1; side <= 1; side += 2) for (let l = 0; l < t.lanes; l++) {
      const cOff = side * (t.median / 2 + (l + 0.5) * t.laneW);
      for (const w of [-0.9, 0.9]) ctx.fillRect(X(cOff + w) - 0.35 * sx, 0, 0.7 * sx, H);
    }
    const line = (m, w, color, dash) => {
      ctx.fillStyle = color;
      if (!dash) { ctx.fillRect(X(m) - (w * sx) / 2, 0, Math.max(1.5, w * sx), H); return; }
      for (let y = 0; y < H; y += dash[1] * pxPerM) ctx.fillRect(X(m) - (w * sx) / 2, y, Math.max(1.5, w * sx), dash[0] * pxPerM);
    };
    const white = 'rgba(235,235,230,0.92)', yellow = 'rgba(240,190,40,0.95)';
    // edges
    if (key !== 'mountain' && key !== 'street') {
      line(-(half - t.shoulder), 0.15, white); line(half - t.shoulder, 0.15, white);
    }
    if (key === 'mountain') { line(-(half - 0.5), 0.15, white); line(half - 0.5, 0.15, white); }
    // center
    if (t.median > 0) {
      if (key === 'boulevard') {
        ctx.fillStyle = 'rgba(80,90,70,1)';
        ctx.fillRect(X(-t.median / 2), 0, t.median * sx, H); // planted median strip (paint)
        line(-t.median / 2, 0.15, yellow); line(t.median / 2, 0.15, yellow);
      } else { line(-t.median / 2 + 0.1, 0.12, yellow); line(t.median / 2 - 0.1, 0.12, yellow); }
    } else {
      if (key === 'street') line(0, 0.13, yellow, [3, 8]);
      else { line(-0.12, 0.1, yellow); line(0.12, 0.1, yellow); }
    }
    // lane separators
    for (let side = -1; side <= 1; side += 2) for (let l = 1; l < t.lanes; l++) {
      line(side * (t.median / 2 + l * t.laneW), 0.13, white, [3, 9]);
    }
    // parking bay ticks for streets
    if (key === 'street') {
      ctx.fillStyle = 'rgba(235,235,230,0.55)';
      for (let y = 0; y < H; y += 6 * pxPerM) { ctx.fillRect(X(-half + 0.1), y, t.shoulder * sx * 0.9, 2); ctx.fillRect(X(half - t.shoulder), y, t.shoulder * sx * 0.9, 2); }
    }
  };
  drawType('street', 0); drawType('avenue', 1); drawType('boulevard', 2); drawType('highway', 3); drawType('mountain', 4);
  // concrete highway tint
  ctx.fillStyle = 'rgba(150,150,145,0.18)'; ctx.fillRect(COLW * 3, 0, COLW, H);
  roadTex = tex(c);
  roadTex.wrapS = THREE.ClampToEdgeWrapping;
  return roadTex;
}

let roadMat = null;
export function roadMaterial(ROAD_TYPES) {
  if (roadMat) return roadMat;
  roadMat = new THREE.MeshStandardMaterial({
    map: roadTexture(ROAD_TYPES), roughness: 0.92, metalness: 0.0,
    polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
  });
  roadMat.onBeforeCompile = (sh) => {
    sh.uniforms.uWet = U.uWet;
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vWPos;')
      .replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\nvWPos = (modelMatrix * vec4(transformed,1.0)).xyz;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>
      uniform float uWet; varying vec3 vWPos;
      float rh(vec2 p){ return fract(sin(dot(p, vec2(12.9898,78.233)))*43758.5453); }
      float vn(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.0-2.0*f);
        return mix(mix(rh(i),rh(i+vec2(1,0)),f.x), mix(rh(i+vec2(0,1)),rh(i+vec2(1,1)),f.x), f.y); }`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
      float puddle = smoothstep(0.55, 0.75, vn(vWPos.xz*0.12) * 0.7 + vn(vWPos.xz*0.5) * 0.3);
      float wetAmt = uWet * (0.55 + 0.45 * puddle);
      roughnessFactor = mix(roughnessFactor, 0.08, wetAmt);
      diffuseColor.rgb *= mix(1.0, 0.55, wetAmt);`)
      .replace('#include <map_fragment>', `#include <map_fragment>
      #ifdef USE_PHOTO
        // photo asphalt everywhere the atlas shows plain asphalt; painted lines stay
        float aLum = dot(diffuseColor.rgb, vec3(0.299, 0.587, 0.114));
        float aSat = max(diffuseColor.r, max(diffuseColor.g, diffuseColor.b)) - min(diffuseColor.r, min(diffuseColor.g, diffuseColor.b));
        float paint = smoothstep(0.16, 0.3, aLum);
        float plain = (1.0 - paint) * (1.0 - smoothstep(0.03, 0.07, aSat));
        vec3 ph = texture2D(tAsph, vWPos.xz * 0.19).rgb / uAsphAvg;
        float macro = 0.82 + 0.36 * vn(vWPos.xz * 0.045);
        vec3 asph = diffuseColor.rgb * 0.95 * ph * macro;
        diffuseColor.rgb = mix(diffuseColor.rgb, asph, plain);
        diffuseColor.rgb *= mix(1.0, 0.92 + 0.16 * dot(ph, vec3(0.33)), paint);
      #else
        diffuseColor.rgb *= 0.9 + 0.2 * vn(vWPos.xz * 0.05);
      #endif`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
      #ifdef USE_PHOTO
        normal = groundNormal(tAsphN, vWPos.xz * 0.19, 0.9, normal);
      #endif`);
    if (P('asphalt')) {
      sh.defines.USE_PHOTO = 1;
      sh.uniforms.tAsph = { value: P('asphalt') };
      sh.uniforms.tAsphN = { value: P('asphaltN') };
      sh.uniforms.uAsphAvg = { value: avgVec('asphalt') };
      sh.fragmentShader = sh.fragmentShader.replace('uniform float uWet; varying vec3 vWPos;', 'uniform float uWet; varying vec3 vWPos; uniform sampler2D tAsph; uniform sampler2D tAsphN; uniform vec3 uAsphAvg;' + GROUND_NORMAL);
    }
  };
  roadMat.customProgramCacheKey = () => 'road' + (PHOTO.ready ? 1 : 0);
  return roadMat;
}

// ---------- Paved ground (sidewalks/plazas) ----------
let pavedMat = null;
export function pavedMaterial() {
  if (pavedMat) return pavedMat;
  const [c, ctx] = canvas(256, 256);
  noiseFill(ctx, 256, 256, '#8c8c88', 0.12, 9000, 2);
  ctx.strokeStyle = 'rgba(60,60,60,0.35)'; ctx.lineWidth = 2;
  for (let i = 0; i <= 256; i += 64) { ctx.beginPath(); ctx.moveTo(i, 0); ctx.lineTo(i, 256); ctx.stroke(); ctx.beginPath(); ctx.moveTo(0, i); ctx.lineTo(256, i); ctx.stroke(); }
  const t = tex(c); t.repeat.set(0.5, 0.5);
  pavedMat = new THREE.MeshStandardMaterial({ map: t, vertexColors: true, roughness: 0.9 });
  pavedMat.onBeforeCompile = (sh) => {
    sh.uniforms.uWet = U.uWet;
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute vec2 facadeUv; varying vec2 vFUv;')
      .replace('#include <uv_vertex>', '#include <uv_vertex>\nvFUv = facadeUv;');
    const photo = !!P('sidewalk');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec2 vFUv; uniform float uWet;' + (photo ? 'uniform sampler2D tSide; uniform sampler2D tSideN; uniform vec3 uSideAvg;' + GROUND_NORMAL : ''))
      .replace('#include <map_fragment>', photo
        ? `vec3 sd = texture2D(tSide, vFUv * 0.32).rgb / uSideAvg; diffuseColor.rgb *= sd;`
        : `vec4 texelColor = texture2D(map, vFUv * 0.25); diffuseColor *= texelColor;`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
        roughnessFactor = mix(roughnessFactor, 0.25, uWet*0.7); diffuseColor.rgb *= mix(1.0, 0.7, uWet);`)
      .replace('#include <normal_fragment_maps>', photo ? `#include <normal_fragment_maps>
        normal = groundNormal(tSideN, vFUv * 0.32, 0.8, normal);` : '#include <normal_fragment_maps>');
    if (photo) {
      sh.uniforms.tSide = { value: P('sidewalk') };
      sh.uniforms.tSideN = { value: P('sidewalkN') };
      sh.uniforms.uSideAvg = { value: avgVec('sidewalk') };
    }
  };
  pavedMat.customProgramCacheKey = () => 'paved' + (PHOTO.ready ? 1 : 0);
  return pavedMat;
}

// ---------- Natural ground (grass, sand, dirt) using vertex colors + noise ----------
let natMat = null;
export function naturalMaterial() {
  if (natMat) return natMat;
  const [c, ctx] = canvas(256, 256);
  noiseFill(ctx, 256, 256, '#bdbdbd', 0.35, 26000, 2);
  for (let i = 0; i < 1600; i++) { ctx.fillStyle = `rgba(0,0,0,${Math.random() * 0.15})`; ctx.fillRect(Math.random() * 256, Math.random() * 256, 1, 4); }
  const t = tex(c, { srgb: true });
  natMat = new THREE.MeshStandardMaterial({ map: t, vertexColors: true, roughness: 0.97 });
  natMat.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vWPos2;')
      .replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\nvWPos2 = (modelMatrix * vec4(transformed,1.0)).xyz;');
    const photo = !!P('grass');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vWPos2;' + (photo ? 'uniform sampler2D tGrass; uniform sampler2D tGrassN; uniform sampler2D tSand; uniform sampler2D tSandN; uniform vec3 uGrassAvg; uniform vec3 uSandAvg; float gSandW; float gGrassW; float gNear;' + GROUND_NORMAL : ''))
      .replace('#include <map_fragment>', photo ? `
        vec4 t2 = texture2D(map, vWPos2.xz * 0.021);
        gSandW = smoothstep(0.25, 0.33, vColor.b) * smoothstep(0.1, 0.18, vColor.r - vColor.b);
        gGrassW = 1.0 - smoothstep(0.22, 0.28, vColor.b);
        gNear = 1.0 - smoothstep(60.0, 260.0, length(vWPos2 - cameraPosition));
        vec3 gT = texture2D(tGrass, vWPos2.xz * 0.38).rgb / uGrassAvg;
        vec3 sT = texture2D(tSand, vWPos2.xz * 0.29).rgb / uSandAvg;
        vec3 gT2 = texture2D(tGrass, vWPos2.xz * 0.043).rgb / uGrassAvg;
        vec3 det = mix(vec3(1.0), mix(gT2, gT, gNear), gGrassW);
        det = mix(det, mix(vec3(1.0), sT, 0.35 + 0.65 * gNear), gSandW);
        diffuseColor.rgb *= det * (0.82 + t2.rgb * 0.3);` : `vec4 t1 = texture2D(map, vWPos2.xz * 0.25); vec4 t2 = texture2D(map, vWPos2.xz * 0.021);
        diffuseColor.rgb *= (t1.rgb * 0.55 + t2.rgb * 0.75) * 1.05;`)
      .replace('#include <normal_fragment_maps>', photo ? `#include <normal_fragment_maps>
        if (gNear > 0.01) {
          vec3 nG = groundNormal(tGrassN, vWPos2.xz * 0.38, 0.7 * gNear, normal);
          vec3 nS = groundNormal(tSandN, vWPos2.xz * 0.29, 1.0 * gNear, normal);
          normal = normalize(mix(normal, nG, gGrassW) + (nS - normal) * gSandW);
        }` : '#include <normal_fragment_maps>');
    if (photo) {
      Object.assign(sh.uniforms, {
        tGrass: { value: P('grass') }, tGrassN: { value: P('grassN') }, tSand: { value: P('sand') }, tSandN: { value: P('sandN') },
        uGrassAvg: { value: avgVec('grass') }, uSandAvg: { value: avgVec('sand') },
      });
    }
  };
  natMat.customProgramCacheKey = () => 'nat' + (PHOTO.ready ? 1 : 0);
  return natMat;
}

// ---------- Building facade shader ----------
// aWin = (type, floorH, spacing, seed). Types:
// 0 plain, 1 punched, 2 curtain glass, 3 ribbon, 4 shopfront, 5 art deco, 6 industrial, 7 house,
// 8..15 photographed office facades (slot type-8 of the facade atlas)
// Walls get a stucco/plaster photo detail + normal; windows look into fake
// rooms (interior mapping: a ray is traced into an imaginary box behind the
// glass), so streets read as lived-in buildings instead of painted boxes.
let facadeMat = null;
export const FACADE_PHOTO_FLOORS = [12, 4, 6, 6, 6, 8, 5, 12];
export function facadeMaterial(quality = 1) {
  if (facadeMat) return facadeMat;
  facadeMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.82, metalness: 0.0 });
  const photo = !!P('facades');
  facadeMat.onBeforeCompile = (sh) => {
    sh.uniforms.uNight = U.uNight;
    sh.uniforms.uWet = U.uWet;
    if (photo) {
      sh.defines.USE_PHOTO = 1;
      Object.assign(sh.uniforms, {
        tFac: { value: P('facades') }, tPlas: { value: P('plaster') }, tPlasN: { value: P('plasterN') },
        uPlasAvg: { value: avgVec('plaster') }, uFacFloors: { value: FACADE_PHOTO_FLOORS },
      });
    }
    if (quality > 0) sh.defines.INTERIOR = 1;
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec4 aWin; attribute vec2 facadeUv; varying vec4 vWin; varying vec2 vFUv;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvWin = aWin; vFUv = facadeUv;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>
        uniform float uNight; uniform float uWet; varying vec4 vWin; varying vec2 vFUv;
        #ifdef USE_PHOTO
          uniform sampler2D tFac; uniform sampler2D tPlas; uniform sampler2D tPlasN; uniform vec3 uPlasAvg; uniform float uFacFloors[8];
        #endif
        float fh(vec2 p){ vec3 p3 = fract(vec3(p.xyx) * 0.1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
        float boxMask(vec2 f, vec2 lo, vec2 hi, vec2 aa){
          vec2 a = smoothstep(lo - aa, lo + aa, f) * (1.0 - smoothstep(hi - aa, hi + aa, f));
          return a.x * a.y;
        }
        // tangent frame from screen-space derivatives (walls have no tangents)
        bool wallFrame(vec3 p, vec3 N, vec2 uv, out vec3 T, out vec3 B) {
          vec3 dp1 = dFdx(p), dp2 = dFdy(p); vec2 du1 = dFdx(uv), du2 = dFdy(uv);
          vec3 a = cross(dp2, N), b = cross(N, dp1);
          T = a * du1.x + b * du2.x; B = a * du1.y + b * du2.y;
          float m = max(dot(T, T), dot(B, B));
          if (m < 1e-12) return false;
          T = normalize(T); B = normalize(B);
          return true;
        }
        // fake room behind a window cell. f: 0..1 inside the cell, cellM: cell size in metres,
        // r: view ray in wall space (x along the wall, y up, z out of the wall)
        vec3 room(vec2 f, vec2 cellM, vec3 r, float rnd, out float depthK) {
          float D = 3.2 + rnd * 2.0;
          vec3 p = vec3(f * cellM, 0.0);
          r.z = min(r.z, -0.02);
          vec3 t = vec3(((r.x > 0.0 ? cellM.x : 0.0) - p.x) / (abs(r.x) < 1e-4 ? 1e-4 : r.x),
                        ((r.y > 0.0 ? cellM.y : 0.0) - p.y) / (abs(r.y) < 1e-4 ? 1e-4 : r.y),
                        -D / r.z);
          float tt = min(min(t.x, t.y), t.z);
          vec3 h = p + r * tt;
          depthK = clamp(-h.z / D, 0.0, 1.0);
          vec3 wall = mix(vec3(0.78, 0.74, 0.66), vec3(0.62, 0.7, 0.74), fh(vec2(rnd * 91.0, 3.0)));
          vec3 c;
          if (tt == t.z) {
            c = wall * 0.9;
            // furniture / shelves silhouette on the back wall
            float sx = fract(h.x / cellM.x * 2.0 + rnd);
            c *= 1.0 - 0.45 * step(h.y, 0.9 + 0.5 * step(0.5, sx)) * step(0.15, sx);
            c *= 1.0 - 0.25 * step(abs(h.y - 1.6), 0.35) * step(abs(fract(h.x * 0.7 + rnd) - 0.5), 0.18);
          } else if (tt == t.y) {
            c = r.y > 0.0 ? vec3(0.92, 0.9, 0.86) : mix(vec3(0.36, 0.27, 0.2), vec3(0.42, 0.42, 0.44), step(0.5, rnd));
          } else {
            c = wall * 0.75;
          }
          return c * mix(1.0, 0.45, depthK);
        }`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        float wType = floor(vWin.x + 0.5);
        float glass = 0.0; float lit = 0.0; float frame = 0.0; vec3 litCol = vec3(1.0,0.82,0.55);
        float reflectAmt = 0.0; float wFar = 1.0; float wRnd = 0.0; vec2 wF = vec2(0.5); vec2 wCell = vec2(1.0);
        float blind = 0.0; float photoFac = 0.0; vec3 wInt = vec3(1.0);
        #ifdef USE_PHOTO
        if (wType > 7.5) {
          photoFac = 1.0;
          int fi = int(wType - 8.0 + 0.5);
          float tileM = uFacFloors[fi] * 3.6;
          vec2 tuv = vFUv / tileM;
          vec2 slot = vec2(mod(float(fi), 4.0) * 0.25, 0.5 - floor(float(fi) / 4.0) * 0.5);
          vec2 sc = vec2(0.25, 0.5);
          vec4 fc = textureGrad(tFac, slot + fract(tuv) * sc, dFdx(tuv) * sc, dFdy(tuv) * sc);
          diffuseColor.rgb = mix(fc.rgb, fc.rgb * vColor.rgb / max(dot(vColor.rgb, vec3(0.333)), 0.05) * 0.6, 0.2) * 1.05;
          glass = fc.a; reflectAmt = 0.6;
          // lights go on in runs along a floor (open-plan offices), not in square patches
          vec2 cid = floor(vec2(tuv.x * uFacFloors[fi] * 0.5 + fh(vec2(floor(tuv.y * uFacFloors[fi]), vWin.w)) * 3.0, tuv.y * uFacFloors[fi]));
          float rr = fh(cid + vec2(vWin.w * 3.1, 7.0));
          // fewer, dimmer, varied office lights: a lit grid of identical white cells reads as a QR code
          lit = step(rr, 0.3) * uNight * (0.32 + 0.4 * fh(cid + 17.0)) * (0.55 + 0.6 * dot(fc.rgb, vec3(0.33)));
          if (rr < 0.06) litCol = vec3(0.75, 0.88, 1.0);
          else if (rr > 0.22) litCol = vec3(1.0, 0.74, 0.48);
          wFar = 1.0;
        } else
        #endif
        if (wType > 0.5) {
          float fH = max(vWin.y, 0.5), sp = max(vWin.z, 0.5);
          vec2 cell = vec2(vFUv.x / sp, vFUv.y / fH);
          vec2 id = floor(cell); vec2 f = fract(cell);
          vec2 aa = clamp(fwidth(cell) * 1.2, 0.002, 0.5);
          float far = smoothstep(0.18, 0.45, max(aa.x, aa.y));
          float seedW = floor(vWin.w + 0.5); float rnd = fh(id + vec2(seedW * 7.0, seedW * 3.0));
          float litRatio = 0.5;
          vec2 lo = vec2(0.2, 0.25), hi = vec2(0.8, 0.82);
          if (wType < 1.5) { glass = boxMask(f, lo, hi, aa); frame = boxMask(f, lo - 0.035, hi + 0.035, aa) - glass; litRatio = 0.5; reflectAmt = 0.55; }
          else if (wType < 2.5) { lo = vec2(0.04,0.14); hi = vec2(0.96,0.97); glass = boxMask(f, lo, hi, aa); litRatio = 0.42; reflectAmt = 0.95; }
          else if (wType < 3.5) { lo = vec2(0.0,0.3); hi = vec2(1.0,0.78); glass = boxMask(f, lo, hi, aa) * (1.0 - boxMask(f, vec2(-0.02,0.0), vec2(0.03,1.0), aa)); litRatio = 0.45; reflectAmt = 0.8; }
          else if (wType < 4.5) { lo = vec2(0.05,0.08); hi = vec2(0.95,0.85); glass = (1.0 - step(4.2, vFUv.y)) * boxMask(f, lo, hi, aa); litRatio = 0.92; reflectAmt = 0.7; litCol = vec3(1.0,0.86,0.62); }
          else if (wType < 5.5) { lo = vec2(0.28,0.22); hi = vec2(0.72,0.72); glass = boxMask(f, lo, hi, aa); frame = boxMask(f, vec2(0.24,0.18), vec2(0.76,0.76), aa) - glass; litRatio = 0.55; reflectAmt = 0.5; }
          else if (wType < 6.5) { float rib = 0.5 + 0.5 * sin(vFUv.x * 20.9); diffuseColor.rgb *= 0.86 + 0.14 * mix(rib, 0.5, far);
                                  lo = vec2(0.15,0.72); hi = vec2(0.85,0.9); glass = boxMask(f, lo, hi, aa) * step(0.5, fract(id.x*0.5)); litRatio = 0.2; reflectAmt = 0.4; }
          else { lo = vec2(0.3,0.3); hi = vec2(0.7,0.78); glass = boxMask(f, lo, hi, aa); frame = boxMask(f, vec2(0.26,0.26), vec2(0.74,0.82), aa) - glass; litRatio = 0.6; reflectAmt = 0.4; }
          glass = mix(glass, glass * 0.6 + 0.15, far);
          lit = step(rnd, litRatio) * uNight;
          if (rnd > 0.8) litCol = vec3(0.75, 0.88, 1.0);
          else if (rnd < 0.08) litCol = vec3(1.0, 0.7, 0.45);
          vec3 glassCol = (wType > 1.5 && wType < 2.5) ? diffuseColor.rgb * 0.55 + vec3(0.02,0.03,0.05) : vec3(0.08,0.11,0.15);
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.92), frame * (1.0-far));
          diffuseColor.rgb = mix(diffuseColor.rgb, glassCol, glass);
          // window position inside its glass pane, for the interior pass
          wF = clamp((f - lo) / max(hi - lo, vec2(0.01)), 0.0, 1.0);
          wCell = vec2(sp, fH) * max(hi - lo, vec2(0.05));
          wFar = far; wRnd = rnd;
          blind = step(0.62, fh(id + vec2(5.0, seedW))) * step(1.0 - wF.y, 0.25 + 0.5 * fh(id + 9.0)) * glass;
          // ground darkening (ambient occlusion fake)
          diffuseColor.rgb *= mix(0.75, 1.0, smoothstep(0.0, 2.5, vFUv.y));
        }
        float wetDark = uWet * 0.25;
        diffuseColor.rgb *= 1.0 - wetDark * (1.0 - glass);
        `)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
        roughnessFactor = mix(roughnessFactor, 0.06, glass * reflectAmt);`)
      .replace('#include <metalnessmap_fragment>', `#include <metalnessmap_fragment>
        metalnessFactor = mix(metalnessFactor, 0.85, glass * reflectAmt);`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        {
          vec3 T, B;
          vec3 pv = -vViewPosition;
          bool okF = wallFrame(pv, normal, vFUv, T, B);
          #ifdef USE_PHOTO
          // plaster / stucco detail on the solid parts of the wall
          float wallK = (1.0 - glass) * (1.0 - frame) * (1.0 - photoFac) * (1.0 - wFar * 0.6);
          if (wallK > 0.01) {
            vec2 puv = vFUv * 0.42;
            vec3 pd = texture2D(tPlas, puv).rgb / uPlasAvg;
            diffuseColor.rgb *= mix(vec3(1.0), pd, 0.85 * wallK);
            if (okF) {
              vec3 tn = texture2D(tPlasN, puv).xyz * 2.0 - 1.0;
              normal = normalize(normal + (T * tn.x + B * tn.y) * 0.55 * wallK);
            }
          }
          #endif
          #ifdef INTERIOR
          if (okF && glass > 0.02 && wFar < 0.6 && photoFac < 0.5) {
            vec3 vd = normalize(pv);
            vec3 r = vec3(dot(vd, T), dot(vd, B), dot(vd, normal));
            float dk;
            vec3 ic = room(wF, wCell, r, wRnd, dk);
            // blinds close to the glass
            ic = mix(ic, vec3(0.82, 0.8, 0.74) * (0.85 + 0.15 * step(0.5, fract(vFUv.y * 9.0))), blind);
            wInt = ic;
            float day = 1.0 - uNight;
            vec3 inside = ic * mix(0.05, 0.32, day) * mix(1.0, 0.6, dk);
            float fres = pow(1.0 - abs(r.z), 3.0);
            diffuseColor.rgb = mix(diffuseColor.rgb, inside, glass * (1.0 - wFar) * (1.0 - fres * 0.7));
            reflectAmt *= mix(0.35, 1.0, fres);
            roughnessFactor = mix(roughnessFactor, 0.05, glass);
            metalnessFactor = mix(metalnessFactor, 0.25 + 0.5 * fres, glass * (1.0 - wFar));
          }
          #endif
        }`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        totalEmissiveRadiance += litCol * lit * glass * (0.9 + 0.6 * fh(floor(vec2(vFUv.x / max(vWin.z,0.5), vFUv.y / max(vWin.y,0.5))) + 31.0)) * mix(1.0, dot(wInt, vec3(0.45)) * 1.8, 1.0 - wFar) * mix(0.62, 1.0, photoFac);`);
  };
  facadeMat.customProgramCacheKey = () => 'facade' + (PHOTO.ready ? 1 : 0) + (quality > 0 ? 1 : 0);
  return facadeMat;
}

// Emissive neon/sign material (bright at night, visible at day).
let neonMat = null;
export function neonMaterial() {
  if (neonMat) return neonMat;
  neonMat = new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false });
  neonMat.onBeforeCompile = (sh) => {
    sh.uniforms.uNight = U.uNight;
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform float uNight;')
      .replace('#include <color_fragment>', '#include <color_fragment>\n diffuseColor.rgb *= 0.55 + uNight * 1.9;');
  };
  return neonMat;
}

// Simple vertex color material for props.
const _propMats = new Map();
export function propMaterial(opts = {}) {
  const k = JSON.stringify(opts);
  if (_propMats.has(k)) return _propMats.get(k);
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: opts.roughness ?? 0.8, metalness: opts.metalness ?? 0.0, side: opts.double ? THREE.DoubleSide : THREE.FrontSide });
  _propMats.set(k, m);
  return m;
}

// Radial glow texture for light pools / sprites.
let glowTex = null;
export function glowTexture() {
  if (glowTex) return glowTex;
  const [c, ctx] = canvas(128, 128);
  const g = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
  g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.25, 'rgba(255,255,255,0.55)'); g.addColorStop(0.6, 'rgba(255,255,255,0.12)'); g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g; ctx.fillRect(0, 0, 128, 128);
  glowTex = tex(c, { repeat: false, srgb: false, aniso: false });
  return glowTex;
}

// Palm frond / leaf alpha texture.
let leafTex = null;
export function leafTexture() {
  if (leafTex) return leafTex;
  const [c, ctx] = canvas(128, 256);
  ctx.clearRect(0, 0, 128, 256);
  ctx.strokeStyle = '#2f5a1f'; ctx.lineWidth = 5;
  ctx.beginPath(); ctx.moveTo(64, 256); ctx.lineTo(64, 0); ctx.stroke();
  for (let y = 8; y < 250; y += 7) {
    const w = 60 * Math.sin((y / 256) * Math.PI) + 6;
    ctx.strokeStyle = `rgb(${50 + Math.random() * 30},${100 + Math.random() * 40},${35 + Math.random() * 20})`;
    ctx.lineWidth = 4;
    ctx.beginPath(); ctx.moveTo(64, y); ctx.lineTo(64 - w, y + 14); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(64, y); ctx.lineTo(64 + w, y + 14); ctx.stroke();
  }
  leafTex = tex(c, { repeat: false });
  return leafTex;
}

// Text/sign texture helper (for billboards and neon signs).
export function textTexture(text, { w = 512, h = 128, bg = 'rgba(0,0,0,0)', color = '#fff', font = 'bold 72px Arial', glow = null } = {}) {
  const [c, ctx] = canvas(w, h);
  ctx.fillStyle = bg; ctx.fillRect(0, 0, w, h);
  ctx.font = font; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  if (glow) { ctx.shadowColor = glow; ctx.shadowBlur = 18; }
  ctx.fillStyle = color; ctx.fillText(text, w / 2, h / 2 + 4);
  return tex(c, { repeat: false });
}
