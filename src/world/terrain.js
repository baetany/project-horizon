// Terrain meshes (chunked, two LODs) and the ocean.
import * as THREE from 'three';
import { WORLD, GRID_MIN_X, GRID_MAX_X, GRID_MIN_Z, GRID_MAX_Z, OCEAN_BLVD_X, districtAt, coastX } from './layout.js';
import { naturalMaterial, U } from '../core/materials.js';
import { fbm, smoothstep, clamp, lerp } from '../utils/math.js';

const CH = 240;

function concrete(x, z, n) {
  const n2 = fbm(x / 7, z / 7, 2) * 0.5 + 0.5, stain = smoothstep(0.62, 0.8, fbm(x / 23 + 7, z / 23, 3) * 0.5 + 0.5);
  const v = (0.86 + n * 0.12 + n2 * 0.08) * (1 - stain * 0.18);
  return [0.52 * v, 0.51 * v, 0.49 * v];
}

function colorAt(hm, x, z, h, ny) {
  const sea = WORLD.seaLevel;
  const n = fbm(x / 60, z / 60, 3) * 0.5 + 0.5;
  let r, g, b;
  const beachy = x > OCEAN_BLVD_X + 6 || (x > coastX(z) - 90 && z < 690);
  // the harbour apron and cargo piers are poured concrete, not beach
  const port = x > OCEAN_BLVD_X + 6 && h > sea + 0.25 ? smoothstep(630, 675, z + fbm(x / 40, z / 40, 2) * 14) : 0;
  if (port >= 1) {
    [r, g, b] = concrete(x, z, n);
  } else if (beachy && h < 3) {
    if (h < sea) { const d = clamp((sea - h) / 8, 0, 1); r = lerp(0.55, 0.3, d); g = lerp(0.48, 0.38, d); b = lerp(0.33, 0.3, d); }
    else { r = 0.66; g = 0.56; b = 0.38; }
    r *= 0.95 + n * 0.08; g *= 0.95 + n * 0.08; b *= 0.95 + n * 0.08;
    if (port > 0) { const c = concrete(x, z, n); r = lerp(r, c[0], port); g = lerp(g, c[1], port); b = lerp(b, c[2], port); }
  } else {
    const dry = smoothstep(900, 1400, z) * 0.6 + smoothstep(60, 180, h) * 0.3;
    r = lerp(0.25, 0.45, dry); g = lerp(0.4, 0.43, dry); b = lerp(0.15, 0.22, dry);
    const v = 0.85 + n * 0.3;
    r *= v; g *= v; b *= v;
    // forest floor darker
    if (h > 20) { r *= 0.85; g *= 0.9; b *= 0.85; }
    const rock = smoothstep(0.86, 0.7, ny);
    r = lerp(r, 0.5, rock); g = lerp(g, 0.48, rock); b = lerp(b, 0.44, rock);
    const rd = hm.roadDist(x, z);
    if (rd < 5 && rd > -2 && districtAt(x, z) === 'outskirts') { const k = smoothstep(5, 1, rd) * 0.6; r = lerp(r, 0.55, k); g = lerp(g, 0.47, k); b = lerp(b, 0.36, k); }
    if (h < sea + 0.4) { r *= 0.7; g *= 0.7; b *= 0.65; }
  }
  // Convert sRGB-ish values to linear for vertex colors.
  return [Math.pow(r, 2.2), Math.pow(g, 2.2), Math.pow(b, 2.2)];
}

function buildChunkGeo(hm, x0, z0, size, res) {
  const n = Math.round(size / res);
  const verts = (n + 1) * (n + 1);
  const pos = new Float32Array(verts * 3), nor = new Float32Array(verts * 3), col = new Float32Array(verts * 3);
  let k = 0;
  for (let j = 0; j <= n; j++) for (let i = 0; i <= n; i++) {
    const x = x0 + i * res, z = z0 + j * res;
    let h = hm.height(x, z);
    // skirt edges down a little to hide LOD cracks
    if (i === 0 || j === 0 || i === n || j === n) h -= res > 6 ? 0.6 : 0.15;
    pos[k * 3] = x; pos[k * 3 + 1] = h; pos[k * 3 + 2] = z;
    const nn = hm.normal(x, z);
    nor[k * 3] = nn[0]; nor[k * 3 + 1] = nn[1]; nor[k * 3 + 2] = nn[2];
    const c = colorAt(hm, x, z, h, nn[1]);
    col[k * 3] = c[0]; col[k * 3 + 1] = c[1]; col[k * 3 + 2] = c[2];
    k++;
  }
  const idx = new Uint32Array(n * n * 6);
  let q = 0;
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const a = j * (n + 1) + i, b = a + n + 1, c = b + 1, d = a + 1;
    idx[q++] = a; idx[q++] = b; idx[q++] = c; idx[q++] = a; idx[q++] = c; idx[q++] = d;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  g.setIndex(new THREE.BufferAttribute(idx, 1));
  g.computeBoundingSphere();
  return g;
}

export class Terrain {
  constructor(scene, hm) {
    this.hm = hm; this.scene = scene;
    this.mat = naturalMaterial();
    this.chunks = [];
    const group = new THREE.Group(); group.name = 'terrain';
    for (let z0 = WORLD.min; z0 < WORLD.max; z0 += CH) {
      for (let x0 = WORLD.min; x0 < WORLD.max; x0 += CH) {
        // skip chunks fully covered by the city ground or deep ocean
        const inside = x0 >= GRID_MIN_X + 15 && x0 + CH <= GRID_MAX_X - 15 && z0 >= GRID_MIN_Z + 15 && z0 + CH <= GRID_MAX_Z - 15;
        if (inside) continue;
        if (x0 > 1500) continue; // far ocean floor is never visible
        const geo = buildChunkGeo(hm, x0, z0, CH, 12);
        const mesh = new THREE.Mesh(geo, this.mat);
        mesh.receiveShadow = true;
        mesh.matrixAutoUpdate = false;
        group.add(mesh);
        this.chunks.push({ x0, z0, low: mesh, high: null, cx: x0 + CH / 2, cz: z0 + CH / 2 });
      }
    }
    scene.add(group);
    this.group = group;
    this.timer = 0;
  }

  update(dt, px, pz) {
    this.timer -= dt;
    if (this.timer > 0) return;
    this.timer = 0.6;
    let built = 0;
    for (const c of this.chunks) {
      const d = Math.max(Math.abs(px - c.cx), Math.abs(pz - c.cz)) - CH / 2;
      if (d < 260) {
        if (!c.high && built < 2) {
          c.high = new THREE.Mesh(buildChunkGeo(this.hm, c.x0, c.z0, CH, 4), this.mat);
          c.high.receiveShadow = true; c.high.matrixAutoUpdate = false;
          this.group.add(c.high);
          built++;
        }
        if (c.high) { c.high.visible = true; c.low.visible = false; }
      } else if (c.high && d > 420) {
        this.group.remove(c.high); c.high.geometry.dispose(); c.high = null; c.low.visible = true;
      } else if (c.high) { c.high.visible = false; c.low.visible = true; }
    }
  }
}

// ------------------------------------------------------------------ Ocean
export class Ocean {
  constructor(scene, hm) {
    // Depth texture for shallow-water color and shoreline foam.
    const x0 = 700, z0 = -1800, w = 1400, d = 3600, res = 4;
    const nx = w / res, nz = d / res;
    const data = new Uint8Array(nx * nz);
    for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
      const h = hm.height(x0 + i * res, z0 + j * res);
      data[j * nx + i] = clamp(Math.round(((WORLD.seaLevel - h) / 14) * 255 + 20), 0, 255);
    }
    const depthTex = new THREE.DataTexture(data, nx, nz, THREE.RedFormat, THREE.UnsignedByteType);
    depthTex.magFilter = THREE.LinearFilter; depthTex.minFilter = THREE.LinearFilter;
    depthTex.unpackAlignment = 1;
    depthTex.needsUpdate = true;
    this.uniforms = THREE.UniformsUtils.merge([THREE.UniformsLib.fog, {
      uTime: U.uTime, uNight: U.uNight, uWet: U.uWet,
      uDepth: { value: depthTex }, uDepthRect: { value: new THREE.Vector4(x0, z0, w, d) },
      uSunDir: { value: new THREE.Vector3(0, 1, 0) }, uSunColor: { value: new THREE.Color(1, 1, 1) },
      uSkyTop: { value: new THREE.Color(0x3a7bd5) }, uSkyHor: { value: new THREE.Color(0xbfe3ff) },
      uSea: { value: WORLD.seaLevel },
    }]);
    this.uniforms.uDepth.value = depthTex;
    const mat = new THREE.ShaderMaterial({
      uniforms: this.uniforms, fog: true, transparent: true, depthWrite: false,
      vertexShader: `
        varying vec3 vW;
        #include <fog_pars_vertex>
        void main(){
          vec4 wp = modelMatrix * vec4(position,1.0);
          vW = wp.xyz;
          vec4 mvPosition = viewMatrix * wp;
          gl_Position = projectionMatrix * mvPosition;
          #include <fog_vertex>
        }`,
      fragmentShader: `
        uniform float uTime, uNight, uWet, uSea; uniform sampler2D uDepth; uniform vec4 uDepthRect;
        uniform vec3 uSunDir, uSunColor, uSkyTop, uSkyHor;
        varying vec3 vW;
        #include <fog_pars_fragment>
        float h21(vec2 p){ return fract(sin(dot(p, vec2(41.3, 289.1))) * 43758.5453); }
        float vn(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.0-2.0*f);
          return mix(mix(h21(i),h21(i+vec2(1,0)),f.x), mix(h21(i+vec2(0,1)),h21(i+vec2(1,1)),f.x), f.y); }
        vec2 grad(vec2 p, float t){
          float e = 0.08;
          float a = vn(p + vec2(t*0.6, t*0.3)) + 0.5*vn(p*2.3 - vec2(t*0.9, -t*0.4)) + 0.25*vn(p*5.1 + vec2(-t, t*1.3));
          float bx = vn(p + vec2(e,0) + vec2(t*0.6, t*0.3)) + 0.5*vn((p+vec2(e,0))*2.3 - vec2(t*0.9, -t*0.4)) + 0.25*vn((p+vec2(e,0))*5.1 + vec2(-t, t*1.3));
          float bz = vn(p + vec2(0,e) + vec2(t*0.6, t*0.3)) + 0.5*vn((p+vec2(0,e))*2.3 - vec2(t*0.9, -t*0.4)) + 0.25*vn((p+vec2(0,e))*5.1 + vec2(-t, t*1.3));
          return vec2(bx - a, bz - a) / e;
        }
        void main(){
          vec2 duv = (vW.xz - uDepthRect.xy) / uDepthRect.zw;
          float depth = 1.0;
          if (duv.x > 0.0 && duv.x < 1.0 && duv.y > 0.0 && duv.y < 1.0) depth = clamp((texture2D(uDepth, duv).r * 255.0 - 20.0) / 235.0, 0.0, 1.0);
          float t = uTime;
          vec2 g = grad(vW.xz * 0.08, t * 0.35) * 0.35 + grad(vW.xz * 0.5, t * 0.8) * 0.06;
          vec3 N = normalize(vec3(-g.x, 1.0, -g.y));
          vec3 V = normalize(cameraPosition - vW);
          float fres = 0.02 + 0.98 * pow(1.0 - max(dot(N, V), 0.0), 5.0);
          vec3 R = reflect(-V, N);
          vec3 sky = mix(uSkyHor, uSkyTop, clamp(R.y * 1.5, 0.0, 1.0));
          vec3 deep = vec3(0.01, 0.13, 0.22);
          vec3 shallow = vec3(0.08, 0.62, 0.62);
          float sh = smoothstep(0.35, 0.0, depth);
          vec3 water = mix(deep, shallow, sh);
          float dayL = clamp(uSunDir.y * 2.0 + 0.15, 0.04, 1.0);
          water *= dayL;
          vec3 col = mix(water, sky, fres * 0.85);
          float spec = pow(max(dot(R, normalize(uSunDir)), 0.0), 220.0) * 6.0;
          col += uSunColor * spec * (1.0 - uNight * 0.7);
          // shoreline foam bands
          float shore = smoothstep(0.06, 0.0, depth);
          float wave = sin(depth * 120.0 - t * 1.6 + vn(vW.xz * 0.05) * 6.0) * 0.5 + 0.5;
          float foam = shore * smoothstep(0.55, 0.95, wave + vn(vW.xz * 0.6 + t * 0.2) * 0.4);
          foam += smoothstep(0.012, 0.0, depth) * 0.6;
          col = mix(col, vec3(0.95) * dayL + 0.03, clamp(foam, 0.0, 1.0));
          float alpha = mix(0.55, 0.96, smoothstep(0.0, 0.25, depth));
          alpha = max(alpha, foam);
          gl_FragColor = vec4(col, alpha);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
          #include <fog_fragment>
        }`,
    });
    const geo = new THREE.PlaneGeometry(9000, 9000, 1, 1);
    geo.rotateX(-Math.PI / 2);
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(900 + 4500 - 160, WORLD.seaLevel, 0);
    mesh.renderOrder = 1;
    mesh.frustumCulled = false;
    scene.add(mesh);
    this.mesh = mesh; this.mat = mat;
  }
  setSky(sunDir, sunColor, top, hor) {
    this.uniforms.uSunDir.value.copy(sunDir);
    this.uniforms.uSunColor.value.copy(sunColor);
    this.uniforms.uSkyTop.value.copy(top);
    this.uniforms.uSkyHor.value.copy(hor);
  }
}
