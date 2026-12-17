// Time of day, sun/moon lighting, sky, clouds, fog, rain and the environment
// map used for reflections on glass and car paint.
import * as THREE from 'three';
import { Sky } from 'three/addons/objects/Sky.js';
import { U } from '../core/materials.js';
import { clamp, lerp, smoothstep, rng } from '../utils/math.js';
import { bus } from '../core/log.js';

export const WEATHERS = {
  clear:  { name: '맑음', icon: '☀', cloud: 0.22, density: 0.35, turbidity: 1.7, fog: 0.0002, rain: 0, wet: 0, light: 1.0 },
  cloudy: { name: '흐림', icon: '☁', cloud: 0.72, density: 0.75, turbidity: 6, fog: 0.00045, rain: 0, wet: 0, light: 0.62 },
  rain:   { name: '비', icon: '☂', cloud: 0.95, density: 0.95, turbidity: 10, fog: 0.0011, rain: 1, wet: 1, light: 0.42 },
  fog:    { name: '안개', icon: '≋', cloud: 0.6, density: 0.6, turbidity: 8, fog: 0.0045, rain: 0, wet: 0.25, light: 0.55 },
};

export class Environment {
  constructor(renderer, scene, quality) {
    this.renderer = renderer; this.scene = scene;
    this.hour = 9.5;          // game time (0..24)
    this.day = 1;
    this.timeScale = 60;      // game seconds per real second (1 real min = 1 game hour)
    this.weather = 'clear';
    this.target = { ...WEATHERS.clear };
    this.cur = { ...WEATHERS.clear };
    this.weatherTimer = 60 * 60 * 2; // game seconds until next change
    this.autoWeather = true;
    this.R = rng(Date.now() & 0xffff);
    this.sunDir = new THREE.Vector3(0, 1, 0);
    this.night = 0;

    // Sky
    this.sky = new Sky();
    this.sky.scale.setScalar(9000);
    this.sky.material.depthWrite = false;
    this.sky.renderOrder = -10;
    this.sky.frustumCulled = false;
    scene.add(this.sky);
    const su = this.sky.material.uniforms;
    su.mieCoefficient.value = 0.0028; su.mieDirectionalG.value = 0.82;
    su.cloudScale.value = 0.00022; su.cloudSpeed.value = 0.00003; su.cloudElevation.value = 0.55;
    // The Preetham sky is very bright: after tone mapping a clear noon reads as a white overcast.
    // Pull it down and push saturation so a clear day has a deep blue sky.
    su.uSkyGain = { value: 1 }; su.uSkySat = { value: 1 };
    this.sky.material.fragmentShader = this.sky.material.fragmentShader
      .replace('uniform float cloudScale;', 'uniform float cloudScale;\nuniform float uSkyGain;\nuniform float uSkySat;')
      .replace('gl_FragColor = vec4( texColor, 1.0 );', `float skyL = dot( texColor, vec3( 0.2126, 0.7152, 0.0722 ) );
			texColor = max( mix( vec3( skyL ), texColor, uSkySat ), 0.0 ) * uSkyGain;
			gl_FragColor = vec4( texColor, 1.0 );`);

    // Night dome (deep blue gradient + city glow) blended over the sky.
    this.nightMat = new THREE.ShaderMaterial({
      uniforms: { uNight: U.uNight, uCloud: { value: 0 } },
      transparent: true, depthWrite: false, side: THREE.BackSide,
      vertexShader: 'varying vec3 vD; void main(){ vD = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
      fragmentShader: `uniform float uNight, uCloud; varying vec3 vD;
        void main(){ float h = clamp(vD.y, -0.2, 1.0);
          vec3 top = vec3(0.01, 0.018, 0.045), hor = vec3(0.07, 0.07, 0.11);
          vec3 glow = vec3(0.28, 0.16, 0.08) * (1.0 - smoothstep(0.0, 0.25, h)) * (0.6 + uCloud);
          vec3 c = mix(hor, top, smoothstep(0.0, 0.6, h)) + glow;
          gl_FragColor = vec4(c, uNight * 0.92); }`,
    });
    // (inside the sky box and the camera's far plane on every quality: a bigger dome is cut out
    // in the middle of the view and the black day-sky shows through)
    this.nightDome = new THREE.Mesh(new THREE.SphereGeometry(4000, 32, 20), this.nightMat);
    this.nightDome.renderOrder = -9; this.nightDome.frustumCulled = false;
    scene.add(this.nightDome);

    // Stars
    const sg = new THREE.BufferGeometry();
    const sp = [], R = rng(99);
    for (let i = 0; i < 2200; i++) {
      const u = R(), v = R() * 0.95;
      const th = u * Math.PI * 2, ph = Math.acos(1 - v);
      sp.push(Math.sin(ph) * Math.cos(th) * 7000, Math.cos(ph) * 7000, Math.sin(ph) * Math.sin(th) * 7000);
    }
    sg.setAttribute('position', new THREE.Float32BufferAttribute(sp, 3));
    this.starMat = new THREE.PointsMaterial({ color: 0xffffff, size: 2.2, sizeAttenuation: false, transparent: true, opacity: 0, depthWrite: false, fog: false });
    this.stars = new THREE.Points(sg, this.starMat);
    this.stars.renderOrder = -8; this.stars.frustumCulled = false;
    scene.add(this.stars);
    // Moon
    const mc = document.createElement('canvas'); mc.width = mc.height = 128;
    const mx = mc.getContext('2d');
    const gr = mx.createRadialGradient(64, 64, 0, 64, 64, 64);
    gr.addColorStop(0, 'rgba(255,255,240,1)'); gr.addColorStop(0.42, 'rgba(240,240,225,1)'); gr.addColorStop(0.5, 'rgba(200,210,255,0.25)'); gr.addColorStop(1, 'rgba(0,0,0,0)');
    mx.fillStyle = gr; mx.fillRect(0, 0, 128, 128);
    this.moon = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(mc), transparent: true, depthWrite: false, fog: false }));
    this.moon.scale.setScalar(280);
    this.moon.renderOrder = -7;
    scene.add(this.moon);

    // Lights
    this.hemi = new THREE.HemisphereLight(0xbfd9ff, 0x6b6250, 0.9);
    scene.add(this.hemi);
    this.sun = new THREE.DirectionalLight(0xffffff, 3);
    this.sun.castShadow = true;
    scene.add(this.sun, this.sun.target);
    this.setShadowQuality(quality);

    scene.fog = new THREE.FogExp2(0xbfd8ff, 0.0003);

    // Rain (GPU animated line streaks around the camera)
    this.rain = this.makeRain(quality >= 1 ? 6000 : 2500);
    scene.add(this.rain);

    // Environment map
    this.pmrem = new THREE.PMREMGenerator(renderer);
    this.envScene = new THREE.Scene();
    this.envSky = new Sky();
    this.envSky.scale.setScalar(1000);
    this.envSky.material = this.sky.material;
    this.envScene.add(this.envSky);
    this.envNight = new THREE.Mesh(new THREE.SphereGeometry(900, 16, 10), this.nightMat);
    this.envScene.add(this.envNight);
    this.envRT = null;
    this.envTimer = 0;
    this.lastEnvKey = '';
    this.update(0, new THREE.Vector3());
  }

  setShadowQuality(q) {
    const s = this.sun.shadow;
    const size = q >= 2 ? 2048 : q >= 1 ? 1536 : 1024;
    s.mapSize.set(size, size);
    const ext = q >= 2 ? 95 : 75;
    s.camera.left = -ext; s.camera.right = ext; s.camera.top = ext; s.camera.bottom = -ext;
    s.camera.near = 1; s.camera.far = 900;
    s.bias = -0.0004; s.normalBias = 0.6;
    this.shadowExt = ext;
    if (s.map) { s.map.dispose(); s.map = null; }
    s.camera.updateProjectionMatrix();
  }

  makeRain(count) {
    const geo = new THREE.BufferGeometry();
    const off = new Float32Array(count * 2 * 3), end = new Float32Array(count * 2);
    const R = rng(7);
    for (let i = 0; i < count; i++) {
      const x = R() * 70 - 35, y = R() * 40, z = R() * 70 - 35;
      for (let k = 0; k < 2; k++) { off[(i * 2 + k) * 3] = x; off[(i * 2 + k) * 3 + 1] = y; off[(i * 2 + k) * 3 + 2] = z; end[i * 2 + k] = k; }
    }
    geo.setAttribute('position', new THREE.BufferAttribute(off, 3));
    geo.setAttribute('aEnd', new THREE.BufferAttribute(end, 1));
    this.rainUniforms = { uTime: U.uTime, uCam: { value: new THREE.Vector3() }, uAmt: { value: 0 }, uNight: U.uNight };
    const mat = new THREE.ShaderMaterial({
      uniforms: this.rainUniforms, transparent: true, depthWrite: false,
      vertexShader: `uniform float uTime; uniform vec3 uCam; attribute float aEnd; varying float vA;
        void main(){
          vec3 p = position;
          p.y = mod(p.y - uTime * 22.0, 40.0);
          vec3 base = floor(uCam / 70.0) * 70.0;
          vec3 w = base + p;
          w.x += (w.x - uCam.x > 35.0 ? -70.0 : (w.x - uCam.x < -35.0 ? 70.0 : 0.0));
          w.z += (w.z - uCam.z > 35.0 ? -70.0 : (w.z - uCam.z < -35.0 ? 70.0 : 0.0));
          w.y = uCam.y - 14.0 + p.y + aEnd * 0.9;
          w.x += aEnd * 0.08;
          vA = aEnd;
          gl_Position = projectionMatrix * viewMatrix * vec4(w, 1.0);
        }`,
      fragmentShader: `uniform float uAmt, uNight; varying float vA;
        void main(){ gl_FragColor = vec4(vec3(0.75, 0.8, 0.88) * (1.0 - uNight * 0.6), (0.18 + 0.25 * vA) * uAmt); }`,
    });
    const lines = new THREE.LineSegments(geo, mat);
    lines.frustumCulled = false;
    lines.renderOrder = 5;
    return lines;
  }

  setWeather(name, instant = false) {
    if (!WEATHERS[name]) return;
    this.weather = name;
    this.target = { ...WEATHERS[name] };
    if (instant) this.cur = { ...WEATHERS[name] };
    bus.emit('weather', name);
  }
  setHour(h) { this.hour = ((h % 24) + 24) % 24; this.lastEnvKey = ''; }

  get timeString() {
    const h = Math.floor(this.hour), m = Math.floor((this.hour - h) * 60);
    return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
  }
  get periodName() {
    const h = this.hour;
    if (h >= 5 && h < 11) return '아침';
    if (h >= 11 && h < 17) return '낮';
    if (h >= 17 && h < 20.5) return '저녁';
    return '밤';
  }

  update(dt, camPos, followTarget) {
    // Advance time.
    const gdt = dt * this.timeScale;
    this.hour += gdt / 3600;
    if (this.hour >= 24) { this.hour -= 24; this.day++; bus.emit('newDay', this.day); }
    // Weather changes.
    if (this.autoWeather) {
      this.weatherTimer -= gdt;
      if (this.weatherTimer <= 0) {
        this.weatherTimer = 3600 * (1.5 + this.R() * 3);
        const r = this.R();
        this.setWeather(r < 0.48 ? 'clear' : r < 0.72 ? 'cloudy' : r < 0.88 ? 'rain' : 'fog');
      }
    }
    const k = 1 - Math.exp(-dt * 0.08);
    for (const key of ['cloud', 'density', 'turbidity', 'fog', 'rain', 'wet', 'light']) this.cur[key] = lerp(this.cur[key], this.target[key], k);

    // Sun direction: rises east (+X), sets west (-X), tilted south.
    const th = ((this.hour - 6) / 12) * Math.PI;
    this.sunDir.set(Math.cos(th), Math.sin(th) * 0.92, 0.38).normalize();
    const sunY = this.sunDir.y;
    const night = 1 - smoothstep(-0.14, 0.06, sunY);
    this.night = night;
    U.uNight.value = clamp(night + (1 - this.cur.light) * 0.25 * (1 - night), 0, 1);
    U.uWet.value = this.cur.wet;

    const su = this.sky.material.uniforms;
    su.sunPosition.value.copy(this.sunDir).multiplyScalar(1000);
    su.turbidity.value = this.cur.turbidity;
    su.rayleigh.value = lerp(2.1, 3.2, smoothstep(0.35, 0.0, sunY)) * (1 - this.cur.cloud * 0.35);
    su.cloudCoverage.value = this.cur.cloud;
    { const clear = 1 - smoothstep(0.3, 0.8, this.cur.cloud), noon = smoothstep(0.15, 0.5, sunY);
      su.uSkyGain.value = lerp(1, 0.55, clear * noon); su.uSkySat.value = lerp(1, 1.6, clear * noon); }
    su.cloudDensity.value = this.cur.density;
    su.time.value += dt * 30;
    this.nightMat.uniforms.uCloud.value = this.cur.cloud;

    // Light colors: warm at sunrise/sunset.
    const dusk = smoothstep(0.45, 0.02, sunY) * (1 - night);
    const sunCol = new THREE.Color(1, 0.97, 0.92).lerp(new THREE.Color(1, 0.58, 0.32), dusk);
    const L = this.cur.light;
    const moonUp = night > 0.5;
    const lightDir = moonUp ? this.sunDir.clone().negate().setY(Math.max(0.35, -this.sunDir.y)) .normalize() : this.sunDir;
    this.sun.color.copy(moonUp ? new THREE.Color(0.55, 0.65, 1.0) : sunCol);
    this.sun.intensity = moonUp ? 0.35 * L : lerp(0, 3.3, smoothstep(-0.02, 0.25, sunY)) * L * (this.sunScale ?? 1);
    this.sun.castShadow = this.sun.intensity > 0.25 && this.shadowsEnabled !== false;
    this.hemi.intensity = lerp(0.14, 0.4, 1 - night) * (0.75 + 0.25 * L);
    this.hemi.color.set(night > 0.5 ? 0x34406a : 0xbfd9ff).lerp(new THREE.Color(0xffc8a0), dusk * 0.5);
    this.hemi.groundColor.set(night > 0.5 ? 0x2a2620 : 0x6b6250);
    // lightning: audio.weatherSounds sets flash; it flickers and fades in a moment
    if (this.flash > 0) {
      this.flash = Math.max(0, this.flash - dt * 2.6);
      const fl = this.flash * (0.55 + 0.45 * Math.sin(this.flash * 38));
      this.hemi.intensity += fl * 2.2;
      this.hemi.color.lerp(new THREE.Color(0xdfe8ff), Math.min(1, fl * 1.5));
    }
    this.scene.environmentIntensity = lerp(0.025, 0.075, 1 - night) * (0.6 + 0.4 * L) * (this.envScale ?? 1);

    // Fog color follows horizon.
    const fogDay = new THREE.Color(0xb3cfee).lerp(new THREE.Color(0xa8b0b8), this.cur.cloud * 0.8);
    const fogCol = fogDay.clone().lerp(new THREE.Color(0xf0b090), dusk * 0.55).lerp(new THREE.Color(0x0c1220), night);
    this.scene.fog.color.copy(fogCol);
    // at night distant hills fade into the dark-blue haze instead of standing out as pure black
    this.scene.fog.density = this.cur.fog + night * 0.00022;
    U.uFogColor.value.copy(fogCol);
    this.horizonColor = fogCol;
    this.zenithColor = new THREE.Color(0x3d7ad6).lerp(new THREE.Color(0x8a96a8), this.cur.cloud * 0.7).lerp(new THREE.Color(0x05080f), night);

    // Stars and moon
    this.starMat.opacity = night * (1 - this.cur.cloud * 0.9);
    this.stars.position.copy(camPos);
    this.sky.position.copy(camPos); this.nightDome.position.copy(camPos);
    this.moon.position.copy(camPos).addScaledVector(this.sunDir, -4000);
    this.moon.material.opacity = smoothstep(0.0, -0.1, sunY) * (1 - this.cur.cloud * 0.8);

    // Shadow camera follows the player (texel snapped).
    if (followTarget) {
      const t = followTarget;
      const ext = this.shadowExt, texel = (ext * 2) / this.sun.shadow.mapSize.x;
      const sx = Math.round(t.x / texel) * texel, sz = Math.round(t.z / texel) * texel;
      this.sun.target.position.set(sx, t.y, sz);
      this.sun.position.set(sx, t.y, sz).addScaledVector(lightDir, 400);
      this.sun.target.updateMatrixWorld();
    }

    // Rain
    this.rainUniforms.uCam.value.copy(camPos);
    this.rainUniforms.uAmt.value = this.cur.rain;
    this.rain.visible = this.cur.rain > 0.02;

    // Environment map refresh (throttled).
    this.envTimer -= dt;
    const key = Math.round(this.hour * 4) + '|' + this.weather + '|' + Math.round(this.cur.cloud * 10);
    if ((key !== this.lastEnvKey && this.envTimer <= 0) || !this.envRT) {
      this.envTimer = 2.5;
      this.lastEnvKey = key;
      this.refreshEnv();
    }
  }

  refreshEnv() {
    try {
      this.envSky.position.set(0, 0, 0);
      const rt = this.pmrem.fromScene(this.envScene, 0, 0.1, 2000, { size: 128 });
      if (this.envRT) this.envRT.dispose();
      this.envRT = rt;
      this.scene.environment = rt.texture;
      bus.emit('envMap', rt.texture);
    } catch (e) {
      // Environment maps are an enhancement; keep running without them.
      this.envRT = this.envRT || { dispose() {} };
    }
  }
}
