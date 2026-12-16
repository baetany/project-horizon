// Instanced rendering for all vehicles: one InstancedMesh per car model plus
// shared meshes for wheels, spoilers, underglow and headlight pools on the road.
import * as THREE from 'three';
import { MODELS, buildCarGeometry, buildBikeGeometry, buildWheelGeometry, buildSpoilerGeometry } from './models.js';
import { U, glowTexture } from '../core/materials.js';

const _m = new THREE.Matrix4(), _w = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(0, 0, 0, 'YXZ');
const _p = new THREE.Vector3(), _s = new THREE.Vector3(), _c = new THREE.Color();
const _sphere = new THREE.Sphere(), _frustum = new THREE.Frustum(), _pm = new THREE.Matrix4();

const CAR_MATS = [];
function carMaterial(model, coat = true) {
  const mat = coat
    ? new THREE.MeshPhysicalMaterial({ color: 0xffffff, roughness: 0.5, metalness: 0.2, clearcoat: 1, clearcoatRoughness: 0.05, envMapIntensity: 1 })
    : new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.5, metalness: 0.2, envMapIntensity: 1 });
  CAR_MATS.push(mat);
  const paint2 = new THREE.Color(model.twoTone || (model.box ? '#eceef0' : model.paints[0]));
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.uPaint2 = { value: paint2 };
    sh.uniforms.uNight = U.uNight;
    sh.uniforms.uWet = U.uWet;
    sh.uniforms.uTime = U.uTime;
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', `#include <common>
        attribute float aMat; attribute vec3 iPaint; attribute vec4 iState; attribute vec4 iExtra;
        varying float vMat; varying vec3 vPaint; varying vec4 vState; varying vec4 vExtra; varying vec3 vLocal;`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        vMat = aMat; vPaint = iPaint; vState = iState; vExtra = iExtra; vLocal = position;`);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>
        uniform vec3 uPaint2; uniform float uNight; uniform float uWet; uniform float uTime;
        varying float vMat; varying vec3 vPaint; varying vec4 vState; varying vec4 vExtra; varying vec3 vLocal;
        float cCoat = 0.0;
        float chash(vec3 p){ p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        int cm = int(vMat + 0.5);
        float cRough = 0.32, cMetal = 0.3; vec3 cEmis = vec3(0.0);
        vec3 amber = vec3(1.0, 0.55, 0.05);
        if (cm == 0 || cm == 12) {
          vec3 pc = cm == 0 ? vPaint : uPaint2;
          float dmg = vExtra.y * smoothstep(0.35, 0.9, chash(floor(vLocal * 6.0)));
          pc = mix(pc, pc * 0.35 + vec3(0.05), dmg * 0.8);
          diffuseColor.rgb = pc; cRough = mix(0.3, 0.85, dmg) - uWet * 0.1; cMetal = 0.25; cCoat = 1.0 - dmg;
        } else if (cm == 1) { diffuseColor.rgb = mix(vec3(0.05,0.07,0.09), vec3(0.01,0.012,0.016), vExtra.z); cRough = 0.04; cMetal = 0.85; }
        else if (cm == 2) { diffuseColor.rgb = vec3(0.025); cRough = 0.65; cMetal = 0.0; }
        else if (cm == 3) { diffuseColor.rgb = vec3(0.85); cRough = 0.12; cMetal = 1.0; }
        else if (cm == 4) { diffuseColor.rgb = vec3(0.85); cRough = 0.1; cMetal = 0.3; cEmis = vec3(1.0, 0.94, 0.82) * (0.15 + vState.x * (0.6 + uNight * 2.6)); }
        else if (cm == 5) { diffuseColor.rgb = vec3(0.3, 0.01, 0.01); cRough = 0.2; cEmis = vec3(1.0, 0.04, 0.03) * (0.05 + vState.x * 0.7 + vState.y * 2.6); }
        else if (cm == 6) { diffuseColor.rgb = amber * 0.4; cRough = 0.2; cEmis = amber * vState.z * 3.0; }
        else if (cm == 7) { diffuseColor.rgb = amber * 0.4; cRough = 0.2; cEmis = amber * vState.w * 3.0; }
        else if (cm == 8) { diffuseColor.rgb = vec3(0.6); cRough = 0.2; cEmis = vec3(1.0) * vExtra.x * 2.0; }
        else if (cm == 9) { diffuseColor.rgb = vec3(0.9, 0.9, 0.86); cRough = 0.6; cMetal = 0.0; }
        else if (cm == 10) { diffuseColor.rgb = vec3(0.04); cRough = 0.8; cMetal = 0.0; }
        else if (cm == 13 || cm == 14) {
          float ph = fract(uTime * 1.6 + vExtra.y * 0.0);
          float on = cm == 13 ? step(ph, 0.5) * step(0.5, fract(uTime * 9.0)) : step(0.5, ph) * step(0.5, fract(uTime * 9.0 + 0.5));
          vec3 lc = cm == 13 ? vec3(1.0, 0.06, 0.05) : vec3(0.08, 0.25, 1.0);
          diffuseColor.rgb = lc * 0.35; cRough = 0.15;
          cEmis = lc * on * vExtra.w * (3.0 + uNight * 5.0);
        }
        else if (cm == 11) { diffuseColor.rgb = vec3(0.95, 0.75, 0.1); cRough = 0.4; cEmis = vec3(1.0, 0.8, 0.2) * (0.2 + uNight * 1.6) * vExtra.w; }
        `)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n roughnessFactor = clamp(cRough, 0.03, 1.0);')
      .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\n metalnessFactor = cMetal;')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n totalEmissiveRadiance += cEmis;')
      .replace('#include <lights_physical_fragment>', '#include <lights_physical_fragment>\n #ifdef USE_CLEARCOAT\n material.clearcoat *= cCoat;\n #endif');
  };
  return mat;
}

// Cars get the sky reflection at full strength (scene.environmentIntensity is
// kept low for diffuse ambient so buildings don't wash out).
export function setCarEnvMap(tex, intensity = 1) {
  for (const m of CAR_MATS) {
    const had = !!m.envMap;
    m.envMap = tex; m.envMapIntensity = intensity;
    if (!had) m.needsUpdate = true;
  }
}

export class CarRenderer {
  constructor(scene, caps = {}, coat = true) {
    this.scene = scene;
    this.meshes = new Map();
    this.models = MODELS;
    for (const m of MODELS) {
      const cap = caps[m.id] || 48;
      const geo = m.bike ? buildBikeGeometry(m) : buildCarGeometry(m);
      geo.setAttribute('iPaint', new THREE.InstancedBufferAttribute(new Float32Array(cap * 3), 3));
      geo.setAttribute('iState', new THREE.InstancedBufferAttribute(new Float32Array(cap * 4), 4));
      geo.setAttribute('iExtra', new THREE.InstancedBufferAttribute(new Float32Array(cap * 4), 4));
      const mesh = new THREE.InstancedMesh(geo, carMaterial(m, coat), cap);
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      mesh.count = 0; mesh.frustumCulled = false; mesh.castShadow = true; mesh.receiveShadow = true;
      mesh.userData = { cap, n: 0, model: m, tris: geo.attributes.position.count / 3 };
      scene.add(mesh);
      this.meshes.set(m.id, mesh);
    }
    const wcap = 1100;
    this.wheels = new THREE.InstancedMesh(buildWheelGeometry(), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.55, metalness: 0.4 }), wcap);
    this.wheels.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.wheels.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(wcap * 3), 3);
    this.wheels.frustumCulled = false; this.wheels.castShadow = true; this.wheels.count = 0;
    scene.add(this.wheels);
    // spoilers
    const sgeo = buildSpoilerGeometry();
    sgeo.setAttribute('iPaint', new THREE.InstancedBufferAttribute(new Float32Array(64 * 3), 3));
    sgeo.setAttribute('iState', new THREE.InstancedBufferAttribute(new Float32Array(64 * 4), 4));
    sgeo.setAttribute('iExtra', new THREE.InstancedBufferAttribute(new Float32Array(64 * 4), 4));
    this.spoilers = new THREE.InstancedMesh(sgeo, carMaterial(MODELS[0], coat), 64);
    this.spoilers.frustumCulled = false; this.spoilers.castShadow = true; this.spoilers.count = 0;
    scene.add(this.spoilers);
    // ground glows: underglow + headlight pools
    const quad = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
    const gmat = new THREE.MeshBasicMaterial({ map: glowTexture(), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false, polygonOffset: true, polygonOffsetFactor: -4 });
    this.glows = new THREE.InstancedMesh(quad, gmat, 256);
    this.glows.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(256 * 3), 3);
    this.glows.frustumCulled = false; this.glows.count = 0; this.glows.renderOrder = 2;
    scene.add(this.glows);
    this.drawn = 0;
  }

  begin(camera, maxDist = 480) {
    for (const mesh of this.meshes.values()) mesh.userData.n = 0;
    this.nw = 0; this.ns = 0; this.ng = 0; this.drawn = 0;
    this.cam = camera.position; this.maxD2 = maxDist * maxDist;
    camera.updateMatrixWorld(); // the camera may have just cut (stunt or dialogue shot): cull against this frame's view
    _pm.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    _frustum.setFromProjectionMatrix(_pm);
    this.night = U.uNight.value;
  }

  // v: vehicle-like object with x,y,z,yaw,pitch,roll,model,paint(Color),rim(Color),state...
  put(v, t) {
    const m = v.model;
    const dx = v.x - this.cam.x, dz = v.z - this.cam.z;
    if (dx * dx + dz * dz > this.maxD2) return false;
    _sphere.center.set(v.x, v.y + 1, v.z); _sphere.radius = m.L * 0.6 + 4;
    if (!_frustum.intersectsSphere(_sphere)) return false;
    const mesh = this.meshes.get(m.id);
    const ud = mesh.userData;
    if (ud.n >= ud.cap) return false;
    const i = ud.n++;
    _e.set(-(v.pitch || 0), v.yaw, v.roll || 0, 'YXZ');
    _q.setFromEuler(_e);
    _p.set(v.x, v.y + (v.bodyLift || 0), v.z);
    _m.compose(_p, _q, _s.set(1, 1, 1));
    mesh.setMatrixAt(i, _m);
    const g = mesh.geometry.attributes;
    const pc = v.paint;
    g.iPaint.array[i * 3] = pc.r; g.iPaint.array[i * 3 + 1] = pc.g; g.iPaint.array[i * 3 + 2] = pc.b;
    const blink = (t * 2.6) % 1 < 0.55 ? 1 : 0;
    const L = v.lights ? 1 : 0;
    g.iState.array[i * 4] = L;
    g.iState.array[i * 4 + 1] = v.brakeLight ? 1 : 0;
    g.iState.array[i * 4 + 2] = (v.indL || v.hazard) ? blink : 0;
    g.iState.array[i * 4 + 3] = (v.indR || v.hazard) ? blink : 0;
    g.iExtra.array[i * 4] = v.reversing ? 1 : 0;
    g.iExtra.array[i * 4 + 1] = v.damage || 0;
    g.iExtra.array[i * 4 + 2] = v.tint || 0;
    g.iExtra.array[i * 4 + 3] = v.signOn === false ? 0 : 1;
    this.drawn++;
    // wheels
    if (this.nw + 4 <= 1100) {
      const rim = v.rim || _c.set(0xc8ccd2);
      for (let k = 0; k < 4; k++) {
        if (this.nw >= 1100) break;
        if (m.bike && k % 2) continue; // two wheels on the centre line
        const front = k < 2, side = k % 2 === 0 ? 1 : -1;
        const sus = v.susp ? v.susp[k] : 0;
        _p.set(side * m.track, m.wr + sus, m.wheelZ[front ? 0 : 1]);
        _e.set(v.spin || 0, front ? -(v.steer || 0) : 0, 0, 'YXZ');
        _q.setFromEuler(_e);
        _w.compose(_p, _q, _s.set(m.ww, m.wr, m.wr));
        _w.premultiply(_m);
        this.wheels.setMatrixAt(this.nw, _w);
        this.wheels.instanceColor.setXYZ(this.nw, rim.r, rim.g, rim.b);
        this.nw++;
      }
    }
    if (v.spoiler && this.ns < 64) {
      _p.set(0, Math.max(m.deckH, m.tailH) - 0.02, -m.L / 2 + 0.32);
      _w.compose(_p, _q.identity(), _s.set(m.W / 1.7, 1, 1));
      _w.premultiply(_m);
      this.spoilers.setMatrixAt(this.ns, _w);
      const a = this.spoilers.geometry.attributes.iPaint.array;
      a[this.ns * 3] = pc.r; a[this.ns * 3 + 1] = pc.g; a[this.ns * 3 + 2] = pc.b;
      this.ns++;
    }
    // ground glows
    if (v.glow && this.ng < 256) {
      _q.setFromAxisAngle(_p.set(0, 1, 0), v.yaw);
      _w.compose(_p.set(v.x, v.y + 0.06, v.z), _q, _s.set(m.W * 2.2, 1, m.L * 1.5));
      this.glows.setMatrixAt(this.ng, _w);
      this.glows.instanceColor.setXYZ(this.ng, v.glow.r * 1.4, v.glow.g * 1.4, v.glow.b * 1.4);
      this.ng++;
    }
    if (L && this.night > 0.3 && this.ng < 256) {
      const fx = Math.sin(v.yaw), fz = Math.cos(v.yaw);
      const d = m.L / 2 + 6;
      _q.setFromAxisAngle(_p.set(0, 1, 0), v.yaw);
      _w.compose(_p.set(v.x + fx * d, v.y + 0.07, v.z + fz * d), _q, _s.set(5.5, 1, 11));
      this.glows.setMatrixAt(this.ng, _w);
      const k = 0.32 * this.night;
      this.glows.instanceColor.setXYZ(this.ng, k, k * 0.92, k * 0.75);
      this.ng++;
    }
    return true;
  }

  end() {
    for (const mesh of this.meshes.values()) {
      const n = mesh.userData.n;
      mesh.count = n;
      if (n > 0) {
        mesh.instanceMatrix.needsUpdate = true;
        const g = mesh.geometry.attributes;
        g.iPaint.needsUpdate = true; g.iState.needsUpdate = true; g.iExtra.needsUpdate = true;
      }
    }
    this.wheels.count = this.nw; this.wheels.instanceMatrix.needsUpdate = true; this.wheels.instanceColor.needsUpdate = true;
    this.spoilers.count = this.ns; this.spoilers.instanceMatrix.needsUpdate = true; this.spoilers.geometry.attributes.iPaint.needsUpdate = true;
    this.glows.count = this.ng; this.glows.instanceMatrix.needsUpdate = true; this.glows.instanceColor.needsUpdate = true;
  }
}
