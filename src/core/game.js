// Game: owns the renderer, world and every system, and runs the main loop.
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { FXAAPass } from 'three/addons/postprocessing/FXAAPass.js';
import { SMAAPass } from 'three/addons/postprocessing/SMAAPass.js';
import { N8AOPass } from 'n8ao';
import { log, bus } from './log.js';
import { Input } from './input.js';
import { setMaxAniso, loadPhotoTextures } from './materials.js';
import { HeightMap, Ground } from '../world/heightmap.js';
import { RoadNetwork } from '../world/roads.js';
import { City } from '../world/city.js';
import { Terrain, Ocean } from '../world/terrain.js';
import { PropSystem } from '../world/props.js';
import { Environment } from '../env/environment.js';
import { CrowdRenderer } from '../player/human.js';
import { AvatarLibrary, PeopleRenderer } from '../people/avatars.js';
import { Player } from '../player/player.js';
import { CameraRig } from '../camera/camera.js';
import { SPAWN } from '../world/layout.js';
import { U } from './materials.js';

const nextFrame = () => new Promise((r) => requestAnimationFrame(() => setTimeout(r, 0)));

export const QUALITY = [
  { name: '낮음', pixel: 0.75, shadows: false, bloom: false, draw: 1100, npc: 26, traffic: 18, props: 0.35, parked: 16, carDist: 320, people: 10, peopleDist: 40, peopleShadow: 0, ao: 0, grade: false },
  { name: '보통', pixel: 1.0, shadows: true, bloom: false, draw: 1700, npc: 44, traffic: 30, props: 0.7, parked: 28, carDist: 450, people: 24, peopleDist: 65, peopleShadow: 25, ao: 1, grade: true, aa: 'fxaa' },
  { name: '높음', pixel: 1.5, shadows: true, bloom: true, draw: 2600, npc: 70, traffic: 46, props: 1.0, parked: 40, carDist: 600, people: 40, peopleDist: 95, peopleShadow: 45, ao: 2, grade: true, aa: 'smaa' },
];

// Final colour grade (after tone mapping): a touch more saturation and
// contrast, warm highlights, cool shadows and a soft vignette.
// The AO pass passes the scene's alpha through and it can come out as NaN; bloom then turns the whole
// frame black. This pass forces alpha to 1 and drops NaN/Inf/negative colour before bloom.
const SANITIZE = {
  uniforms: { tDiffuse: { value: null } },
  vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
  fragmentShader: `uniform sampler2D tDiffuse; varying vec2 vUv;
    void main(){
      vec3 c = texture2D(tDiffuse, vUv).rgb;
      if (any(isnan(c)) || any(isinf(c))) c = vec3(0.0);
      gl_FragColor = vec4(clamp(c, 0.0, 64.0), 1.0);
    }`,
};

const GRADE = {
  uniforms: { tDiffuse: { value: null }, uSat: { value: 1.12 }, uContrast: { value: 1.06 }, uVig: { value: 0.28 } },
  vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
  fragmentShader: `uniform sampler2D tDiffuse; uniform float uSat, uContrast, uVig; varying vec2 vUv;
    void main(){
      vec3 c = texture2D(tDiffuse, vUv).rgb;
      float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
      c = mix(vec3(l), c, uSat);
      c = (c - 0.5) * uContrast + 0.5;
      c += vec3(0.018, 0.008, -0.012) * smoothstep(0.55, 1.0, l) + vec3(-0.01, 0.0, 0.014) * (1.0 - smoothstep(0.0, 0.35, l));
      vec2 d = vUv - 0.5; c *= 1.0 - uVig * dot(d, d) * 1.5;
      gl_FragColor = vec4(clamp(c, 0.0, 1.0), 1.0);
    }`,
};

export class Game {
  constructor(canvas, settings) {
    this.canvas = canvas;
    this.settings = settings;
    this.state = { money: 2500, xp: 0, level: 1, coffeeBoost: 0 };
    this.time = 0;
    this.paused = true;
    this.started = false;
    this.fps = 60; this._fpsAcc = 0; this._fpsN = 0;
    this.systems = [];
  }

  get q() { return QUALITY[this.settings.quality] || QUALITY[1]; }

  async init(progress) {
    const s = this.settings;
    let renderer;
    try {
      renderer = new THREE.WebGLRenderer({ canvas: this.canvas, antialias: true, powerPreference: 'high-performance', stencil: false });
    } catch (e) {
      throw new Error('WebGL을 시작할 수 없습니다. 브라우저의 하드웨어 가속을 켜 주세요. (' + e.message + ')');
    }
    this.renderer = renderer;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 0.85;
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFShadowMap;
    setMaxAniso(Math.min(8, renderer.capabilities.getMaxAnisotropy()));
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(70, innerWidth / innerHeight, 0.3, Math.max(8000, this.q.draw + 4000)); // the sky box corners sit at 7.8 km
    this.resize();
    addEventListener('resize', () => this.resize());
    this.input = new Input(this.canvas);
    this.input.sensitivity = s.sensitivity ?? 1;
    this.input.invertY = !!s.invertY;

    progress(0.02, '지형 생성 중');
    await nextFrame();
    this.hm = new HeightMap(4);
    progress(0.08, '도로망 설계 중');
    await nextFrame();
    this.net = new RoadNetwork();
    this.hm.stampRoads(this.net);
    progress(0.14, '도시 계획 중');
    await nextFrame();
    this.city = new City(this.hm, this.net);
    this.ground = new Ground(this.hm, this.city);
    this.city.build((p, msg) => progress(0.14 + p * 0.6, msg));
    this.col = this.city.col;
    await nextFrame();
    progress(0.75, '사진 텍스처 불러오는 중');
    await loadPhotoTextures();
    progress(0.77, '메시 업로드 중');
    this.city.finalize(this.scene, s.quality);
    this.terrain = new Terrain(this.scene, this.hm);
    this.ocean = new Ocean(this.scene, this.hm);
    this.props = new PropSystem(this.scene, this.city.props, this.q.props);
    await nextFrame();
    progress(0.82, '하늘과 조명 준비 중');
    this.env = new Environment(renderer, this.scene, s.quality);
    this.env.shadowsEnabled = this.q.shadows;
    this.crowd = new CrowdRenderer(this.scene, 180);
    this.avatars = new AvatarLibrary();
    this.people = new PeopleRenderer(this, this.crowd, this.avatars);
    this.people.setQuality(this.q);
    // stream realistic people in the background while the rest loads
    this.avatars.start(['m_casual4', 'f_casual6', 'm_elder', 'f_casual1', 'f_casual3', 'm_casual5', 'f_casual2', 'm_casual1', 'f_casual4', 'm_casual3']);
    this.player = new Player(this);
    this.player.place(SPAWN.x, SPAWN.z, SPAWN.yaw);
    this.camRig = new CameraRig(this.camera, this);
    this.camRig.yaw = SPAWN.yaw;
    await nextFrame();
    progress(0.86, '시스템 시작 중');
    if (this.onInitSystems) await this.onInitSystems(progress);
    this.setupPost();
    progress(0.97, '셰이더 컴파일 중');
    await nextFrame();
    try { renderer.compile(this.scene, this.camera); } catch (e) { log.warn('precompile failed', e); }
    this.applyQuality();
    progress(1, '완료');
    log.info('Game initialised', { drawCalls: renderer.info.render.calls });
  }

  setupPost() {
    const r = this.renderer, q = this.q;
    if (this.composer) { this.composer.dispose?.(); this.composer = null; }
    this.bloom = null; this.ao = null;
    if (!q.bloom && !q.ao && !q.grade) return;
    try {
      const w = innerWidth, h = innerHeight;
      const rt = new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType, samples: q.ao ? 0 : 4 });
      this.composer = new EffectComposer(r, rt);
      if (q.ao) {
        // screen-space ambient occlusion: contact shadows under cars, in corners and between buildings
        const ao = new N8AOPass(this.scene, this.camera, w, h);
        ao.configuration.aoRadius = 2.6;
        ao.configuration.distanceFalloff = 1.4;
        ao.configuration.intensity = 2.4;
        ao.configuration.halfRes = q.ao < 2; // full-res AO on high: no blocky halos along edges
        ao.configuration.gammaCorrection = false;
        ao.setQualityMode(q.ao > 1 ? 'Medium' : 'Performance');
        this.composer.addPass(ao);
        this.ao = ao;
        if (q.bloom) this.composer.addPass(new ShaderPass(SANITIZE));
      } else this.composer.addPass(new RenderPass(this.scene, this.camera));
      if (q.bloom) {
        this.bloom = new UnrealBloomPass(new THREE.Vector2(w / 2, h / 2), 0.2, 0.4, 1.6);
        this.composer.addPass(this.bloom);
      }
      this.composer.addPass(new OutputPass());
      if (q.grade) this.composer.addPass(new ShaderPass(GRADE));
      // the AO path renders without MSAA, so smooth jagged edges and leaf cards at the end
      if (q.aa === 'smaa') this.composer.addPass(new SMAAPass());
      else if (q.aa === 'fxaa') this.composer.addPass(new FXAAPass());
      this.composer.setPixelRatio(r.getPixelRatio());
      this.composer.setSize(w, h);
    } catch (e) { log.warn('post-processing unavailable', e); this.composer = null; }
  }

  applyQuality() {
    const q = this.q;
    this.renderScale = this.renderScale || 1;
    this.renderer.setPixelRatio(Math.min(devicePixelRatio || 1, q.pixel) * this.renderScale);
    this.renderer.shadowMap.enabled = q.shadows;
    this.env.shadowsEnabled = q.shadows;
    this.env.setShadowQuality(this.settings.quality);
    this.camera.far = Math.max(8000, q.draw + 4000);
    this.camera.updateProjectionMatrix();
    this.props.setQuality(q.props);
    this.people?.setQuality(q);
    this.city.meshes.forEach((m) => { m.castShadow = q.shadows && (m.userData.kind === 'bld' || m.userData.kind === 'prop'); });
    this.setupPost();
    this.resize();
    // Materials need recompiling when shadows toggle.
    this.scene.traverse((o) => { if (o.material) (Array.isArray(o.material) ? o.material : [o.material]).forEach((m) => { m.needsUpdate = true; }); });
  }

  resize() {
    const w = innerWidth, h = innerHeight;
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h, false);
    this.composer?.setPixelRatio(this.renderer.getPixelRatio());
    this.composer?.setSize(w, h);
  }

  start() {
    if (this._running) return;
    this._running = true;
    this.started = true;
    this.last = performance.now();
    const loop = (now) => {
      if (!this._running) return;
      requestAnimationFrame(loop);
      let dt = (now - this.last) / 1000;
      this.last = now;
      if (!(dt > 0)) dt = 1 / 60;
      dt = Math.min(dt, 0.05);
      try { this.frame(dt); } catch (e) {
        log.error('frame error', e);
        if (!this._errShown) { this._errShown = true; bus.emit('fatal', e); }
      }
    };
    requestAnimationFrame(loop);
  }

  frame(dt) {
    // FPS + adaptive resolution
    const nowMs = performance.now();
    if (!this._fpsT0) this._fpsT0 = nowMs;
    this._fpsN++;
    this._fpsAcc = (nowMs - this._fpsT0) / 1000;
    if (this._fpsAcc > 1) {
      this.fps = this._fpsN / this._fpsAcc; this._fpsT0 = nowMs; this._fpsN = 0;
      if (this.settings.adaptive !== false && this.started && !this.paused) {
        const old = this.renderScale;
        if (this.fps < 28 && this.renderScale > 0.65) this.renderScale -= 0.1;
        else if (this.fps > 55 && this.renderScale < 1) this.renderScale += 0.05;
        if (old !== this.renderScale) { this.renderer.setPixelRatio(Math.min(devicePixelRatio || 1, this.q.pixel) * this.renderScale); this.composer?.setPixelRatio(this.renderer.getPixelRatio()); }
      }
    }
    const input = this.input;
    this.realDt = dt;
    const simDt = this.paused ? 0 : dt * (this.timeScale || 1);
    this.time += simDt;
    U.uTime.value = this.time;
    if (!this.paused) {
      this.player.update(simDt, input, this.camRig.yaw);
      for (const s of this.systems) s.update?.(simDt, this);
    } else {
      for (const s of this.systems) s.pausedUpdate?.(dt, this);
    }
    this.camRig.update(dt, input, this);
    if (this.debugCam) {
      const d = this.debugCam;
      if (d.orbit) {
        d.yaw += dt * 0.04;
        if (d.cx !== undefined) { d.x = d.cx - Math.sin(d.yaw) * d.r; d.z = d.cz - Math.cos(d.yaw) * d.r; }
      }
      this.camera.position.set(d.x, d.y, d.z);
      this.camera.lookAt(d.x + Math.sin(d.yaw) * Math.cos(d.pitch), d.y - Math.sin(d.pitch), d.z + Math.cos(d.yaw) * Math.cos(d.pitch));
    }
    const cp = this.camera.position;
    const p = this.player;
    const focus = p.vehicle || p.passengerOf || p.aircraft || p;
    this.env.update(simDt, cp, { x: focus.x, y: focus.y, z: focus.z });
    this.ocean.setSky(this.env.sunDir, this.env.sun.color, this.env.zenithColor, this.env.horizonColor);
    this.terrain.update(dt, cp.x, cp.z);
    this.props.update(simDt, cp.x, cp.z, this.net, this.time);
    this.city.update(simDt, this.time);
    // People
    this.people.begin();
    this.people.draw(p.human, this.time);
    for (const s of this.systems) s.drawPeople?.(this.people, this.time);
    this.people.end();
    for (const s of this.systems) s.lateUpdate?.(dt, this);
    // Render (tests can skip drawing to run the simulation faster)
    if (this.noRender) { /* headless test fast-forward */ } else if (this.composer) {
      // daytime sky is HDR and would bloom into a white haze: keep bloom for night lights
      if (this.bloom) {
        this.bloom.strength = 0.03 + U.uNight.value * 0.3;
        this.bloom.threshold = 1.6 - U.uNight.value * 0.62;
      }
      this.composer.render(dt);
    } else this.renderer.render(this.scene, this.camera);
    for (const s of this.systems) s.afterRender?.(this);
    input.endFrame();
  }
}
