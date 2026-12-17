// Game audio with the Web Audio API. Recorded effects, ambience loops and
// radio stations come from assets/audio (see samples.js and CREDITS.md); the
// procedural sounds below are the fallback whenever a file is missing. If
// audio is unavailable or blocked every call becomes a no-op, so the game
// never freezes because of sound.
import { clamp, damp } from '../utils/math.js';
import { coastX } from '../world/layout.js';
import { SampleBank, Radio } from './samples.js';

const STATIONS = [
  { name: '라디오 끔' },
  { name: 'NOVA FM · 칠 웨이브', bpm: 84, root: 57, prog: [[0, 4, 7, 11], [5, 9, 12, 16], [2, 5, 9, 12], [7, 11, 14, 17]], wave: 'triangle', drums: 0.6 },
  { name: '네온 드라이브 · 신스', bpm: 108, root: 50, prog: [[0, 3, 7, 10], [8, 12, 15, 19], [5, 8, 12, 15], [7, 10, 14, 17]], wave: 'sawtooth', drums: 1 },
  { name: '코스트 로파이', bpm: 72, root: 55, prog: [[0, 4, 7, 9], [-3, 0, 4, 7], [5, 9, 12, 14], [7, 11, 14, 16]], wave: 'sine', drums: 0.45 },
];

export class Audio {
  constructor(game) {
    this.game = game;
    this.ok = false;
    this.vol = game.settings.volume ?? 0.8;
    this.musicVol = game.settings.music ?? 0.5;
    this.station = 0;
    this.lastSfx = new Map();
  }

  // Must be called from a user gesture (click / key).
  unlock() {
    if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume().catch(() => {}); return; }
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      const ctx = this.ctx = new AC();
      this.master = ctx.createGain(); this.master.gain.value = this.vol; this.master.connect(ctx.destination);
      this.sfxBus = ctx.createGain(); this.sfxBus.connect(this.master);
      this.ambBus = ctx.createGain(); this.ambBus.gain.value = 0.9; this.ambBus.connect(this.master);
      this.musicBus = ctx.createGain(); this.musicBus.gain.value = this.musicVol * 0.5; this.musicBus.connect(this.master);
      // noise buffer shared by everything
      const n = ctx.sampleRate * 2;
      this.noise = ctx.createBuffer(1, n, ctx.sampleRate);
      const d = this.noise.getChannelData(0);
      let b = 0;
      for (let i = 0; i < n; i++) { const w = Math.random() * 2 - 1; b = 0.97 * b + 0.03 * w; d[i] = w * 0.6 + b * 2.2; }
      this.buildEngine();
      this.buildAmbience();
      this.ok = true;
      this.bank = new SampleBank(this);
      this.bank.load();
    } catch (e) { this.ok = false; }
  }

  setVolumes(v, m) {
    this.vol = v; this.musicVol = m;
    if (!this.ok) return;
    this.master.gain.value = v;
    this.musicBus.gain.value = m * 0.5;
  }

  noiseSrc() { const s = this.ctx.createBufferSource(); s.buffer = this.noise; s.loop = true; s.loopStart = Math.random(); return s; }

  buildEngine() {
    const c = this.ctx;
    this.eng = { gain: c.createGain(), filter: c.createBiquadFilter(), o1: c.createOscillator(), o2: c.createOscillator(), o3: c.createOscillator(), g1: c.createGain(), g2: c.createGain(), g3: c.createGain() };
    const e = this.eng;
    e.o1.type = 'sawtooth'; e.o2.type = 'square'; e.o3.type = 'sine';
    e.g1.gain.value = 0.5; e.g2.gain.value = 0.22; e.g3.gain.value = 0.6;
    e.filter.type = 'lowpass'; e.filter.frequency.value = 900; e.filter.Q.value = 2;
    e.gain.gain.value = 0;
    e.o1.connect(e.g1).connect(e.filter); e.o2.connect(e.g2).connect(e.filter); e.o3.connect(e.g3).connect(e.filter);
    e.filter.connect(e.gain).connect(this.sfxBus);
    e.o1.start(); e.o2.start(); e.o3.start();
    // tires (filtered noise)
    this.tire = { src: this.noiseSrc(), f: c.createBiquadFilter(), g: c.createGain() };
    this.tire.f.type = 'bandpass'; this.tire.f.frequency.value = 1400; this.tire.f.Q.value = 3;
    this.tire.g.gain.value = 0;
    this.tire.src.connect(this.tire.f).connect(this.tire.g).connect(this.sfxBus); this.tire.src.start();
    // road/wind noise
    this.wind = { src: this.noiseSrc(), f: c.createBiquadFilter(), g: c.createGain() };
    this.wind.f.type = 'lowpass'; this.wind.f.frequency.value = 500;
    this.wind.g.gain.value = 0;
    this.wind.src.connect(this.wind.f).connect(this.wind.g).connect(this.sfxBus); this.wind.src.start();
  }

  buildAmbience() {
    const c = this.ctx;
    const mk = (type, freq, q) => { const s = this.noiseSrc(), f = c.createBiquadFilter(), g = c.createGain(); f.type = type; f.frequency.value = freq; f.Q.value = q; g.gain.value = 0; s.connect(f).connect(g).connect(this.ambBus); s.start(); return { s, f, g }; };
    this.city = mk('lowpass', 380, 0.7);
    this.waves = mk('lowpass', 700, 0.5);
    this.rain = mk('highpass', 2500, 0.3);
    this.birds = 0; this.hornT = 4;
  }

  // ------------------------------------------------------------ one-shots
  env(g, t, a, peak, dec) { g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(Math.max(peak, 0.0002), t + a); g.gain.exponentialRampToValueAtTime(0.0001, t + a + dec); }
  tone(freq, dur, type = 'sine', vol = 0.3, when = 0, slide = 0) {
    const c = this.ctx, t = c.currentTime + when;
    const o = c.createOscillator(), g = c.createGain();
    o.type = type; o.frequency.setValueAtTime(freq, t);
    if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(20, freq * slide), t + dur);
    this.env(g, t, 0.01, vol, dur);
    o.connect(g).connect(this.sfxBus); o.start(t); o.stop(t + dur + 0.05);
  }
  // air moving past: band-passed noise sweeping up in pitch
  whoosh(dur, f0, f1, vol) {
    const c = this.ctx, t = c.currentTime;
    const s = this.noiseSrc(), f = c.createBiquadFilter(), g = c.createGain();
    f.type = 'bandpass'; f.Q.value = 1.4;
    f.frequency.setValueAtTime(f0, t); f.frequency.exponentialRampToValueAtTime(f1, t + dur * 0.7);
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + dur * 0.45); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    s.connect(f).connect(g).connect(this.sfxBus); s.start(t, Math.random()); s.stop(t + dur + 0.02);
  }

  burst(dur, freq, vol, type = 'lowpass', when = 0) {
    const c = this.ctx, t = c.currentTime + when;
    const s = this.noiseSrc(), f = c.createBiquadFilter(), g = c.createGain();
    f.type = type; f.frequency.value = freq;
    this.env(g, t, 0.005, vol, dur);
    s.connect(f).connect(g).connect(this.sfxBus); s.start(t, Math.random()); s.stop(t + dur + 0.05);
  }

  sfx(name, o = {}) {
    if (!this.ok) return;
    try {
      const now = this.ctx.currentTime;
      const last = this.lastSfx.get(name) || 0;
      if (now - last < (name === 'crash' ? 0.12 : name === 'gun' ? 0.02 : 0.03)) return;
      this.lastSfx.set(name, now);
      let vol = o.vol ?? 1;
      if (o.x !== undefined) {
        const cam = this.game.camera.position;
        const d = Math.hypot(o.x - cam.x, o.z - cam.z);
        vol *= clamp(1 - d / 120, 0, 1);
        if (vol < 0.02) return;
      }
      if (this.sample(name, o, vol)) return;
      switch (name) {
        case 'click': this.tone(880, 0.05, 'square', 0.08 * vol); break;
        case 'tick': this.tone(1600, 0.03, 'square', 0.05 * vol); break;
        case 'coin': this.tone(988, 0.08, 'square', 0.12 * vol); this.tone(1319, 0.18, 'square', 0.12 * vol, 0.07); break;
        case 'star': [784, 988, 1175, 1568].forEach((f, i) => this.tone(f, 0.2, 'triangle', 0.18 * vol, i * 0.07)); break;
        case 'levelup': [523, 659, 784, 1047, 1319].forEach((f, i) => this.tone(f, 0.25, 'triangle', 0.18 * vol, i * 0.09)); break;
        case 'missionStart': this.tone(440, 0.15, 'triangle', 0.15); this.tone(660, 0.25, 'triangle', 0.15, 0.12); break;
        case 'missionPass': [523, 659, 784, 1047].forEach((f, i) => this.tone(f, 0.35, 'sawtooth', 0.09, i * 0.12)); break;
        case 'missionFail': this.tone(392, 0.3, 'sawtooth', 0.12); this.tone(311, 0.5, 'sawtooth', 0.12, 0.25); break;
        case 'checkpoint': this.tone(1047, 0.12, 'square', 0.1); this.tone(1568, 0.16, 'square', 0.08, 0.08); break;
        case 'count': this.tone(660, 0.25, 'square', 0.14); break;
        case 'go': this.tone(1320, 0.5, 'square', 0.16); break;
        case 'shift': this.burst(0.06, 900, 0.08 * vol); break;
        case 'door': this.burst(0.12, 300, 0.35 * vol); this.tone(90, 0.1, 'sine', 0.3 * vol); break;
        case 'jump': this.burst(0.08, 600, 0.12 * vol); break;
        case 'chute': this.burst(0.25, 1400, 0.45 * vol, 'bandpass'); this.burst(0.7, 260, 0.5 * vol, 'lowpass', 0.08); break;
        case 'land': this.burst(0.15, 200, 0.4 * vol); this.tone(60, 0.2, 'sine', 0.4 * vol); break;
        case 'bump': this.burst(0.12, 400, 0.3 * vol); break;
        case 'glass': this.burst(0.05, 5200, 0.55 * vol, 'highpass'); for (let i = 0; i < 6; i++) this.tone(2400 + Math.random() * 3600, 0.05 + Math.random() * 0.08, 'triangle', 0.05 * vol, 0.02 + i * 0.035); this.burst(0.35, 3800, 0.18 * vol, 'highpass', 0.05); break;
        case 'alarm': this.tone(1100, 0.3, 'square', 0.07 * vol); this.tone(850, 0.3, 'square', 0.07 * vol, 0.3); break;
        case 'drill': for (let i = 0; i < 8; i++) this.burst(0.06, 1400 + (i % 2) * 300, 0.18 * vol, 'bandpass', i * 0.06); break;
        case 'cash': this.burst(0.06, 3200, 0.2 * vol, 'bandpass'); this.burst(0.06, 2800, 0.2 * vol, 'bandpass', 0.07); this.tone(1319, 0.1, 'triangle', 0.08 * vol, 0.12); break;
        case 'crash': this.burst(0.35, 1800, 0.55 * vol, 'lowpass'); this.burst(0.5, 180, 0.7 * vol); this.tone(55, 0.35, 'sine', 0.6 * vol); break;
        case 'horn': { const c = this.ctx, t = c.currentTime; for (const f of [415, 523]) { const osc = c.createOscillator(), g = c.createGain(); osc.type = 'square'; osc.frequency.value = f; g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.06 * vol, t + 0.02); g.gain.setValueAtTime(0.06 * vol, t + 0.35); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.45); osc.connect(g).connect(this.sfxBus); osc.start(t); osc.stop(t + 0.5); } break; }
        case 'shutter': this.burst(0.05, 4000, 0.3, 'highpass'); this.burst(0.08, 2500, 0.2, 'highpass', 0.08); break;
        case 'repair': for (let i = 0; i < 4; i++) this.burst(0.05, 3000, 0.2, 'bandpass', i * 0.12); break;
        case 'wave': this.tone(700, 0.1, 'sine', 0.1); break;
        case 'chat': this.tone(1200, 0.06, 'sine', 0.1); this.tone(1500, 0.08, 'sine', 0.08, 0.06); break;
        case 'gun': {
          // crack + body + tail; heavier weapons get more low end
          const k = o.kind, big = k === 'shotgun' ? 1.5 : k === 'rifle' ? 1.2 : 1;
          this.burst(0.05, 5200, 0.55 * vol, 'highpass');
          this.burst(0.12 * big, 1400, 0.7 * vol * big, 'lowpass');
          this.burst(0.35 * big, 380, 0.45 * vol * big, 'lowpass', 0.02);
          this.tone(85 * (2 - big * 0.5), 0.12, 'sine', 0.5 * vol * big, 0, 0.5);
          break;
        }
        case 'explosion': this.burst(1.6, 260, 1.0 * vol, 'lowpass'); this.burst(0.5, 2200, 0.5 * vol, 'lowpass'); this.tone(48, 1.1, 'sine', 0.9 * vol, 0, 0.5); break;
        case 'swing': this.whoosh(o.heavy ? 0.24 : 0.15, o.heavy ? 380 : 700, o.heavy ? 1700 : 2800, (o.heavy ? 0.2 : 0.13) * vol); break;
        case 'punch': this.burst(0.08, 600, 0.5 * vol); this.tone(110, 0.09, 'sine', 0.4 * vol, 0, 0.6); break;
        case 'reload': this.burst(0.04, 3000, 0.25, 'bandpass'); this.burst(0.05, 2200, 0.3, 'bandpass', 0.5); this.burst(0.05, 2600, 0.3, 'bandpass', 1.1); break;
        case 'dry': this.burst(0.03, 3500, 0.2, 'highpass'); break;
        case 'hurt': this.burst(0.1, 300, 0.35); this.tone(160, 0.12, 'sine', 0.2, 0, 0.6); break;
        case 'wanted': this.tone(740, 0.12, 'square', 0.08); this.tone(988, 0.16, 'square', 0.08, 0.12); break;
        case 'busted': case 'wasted': this.tone(196, 1.6, 'sawtooth', 0.12, 0, 0.5); this.tone(147, 1.8, 'sawtooth', 0.1, 0.1, 0.5); this.burst(1.2, 200, 0.4, 'lowpass'); break;
        case 'focusIn': this.tone(300, 0.5, 'sine', 0.25, 0, 0.4); this.burst(0.4, 500, 0.25, 'lowpass'); break;
        case 'focusOut': this.tone(120, 0.4, 'sine', 0.25, 0, 2.5); break;
      }
    } catch { /* never let audio break the game */ }
  }

  footstep(speed) {
    if (!this.ok) return;
    try {
      const sand = this.game.player.x > coastX(this.game.player.z) - 50 && this.game.player.x > 950;
      const buf = this.bank?.ready && this.bank.pick(sand ? 'step_sand' : 'step');
      if (buf) { this.playBuf(buf, clamp(0.25 + speed * 0.05, 0.25, 0.7) * (this.bank.gain?.step ?? 1), { jitter: 0.12 }); return; }
      const surf = sand ? 900 : 1800;
      this.burst(0.06, surf + Math.random() * 400, clamp(0.05 + speed * 0.02, 0.05, 0.18), 'bandpass');
    } catch { /* ignore */ }
  }

  // recorded stations when the files loaded, the generative ones otherwise
  get stations() { return this.radioReal ? [STATIONS[0], ...this.radioReal.stations] : STATIONS; }

  cycleRadio() {
    this.station = (this.station + 1) % this.stations.length;
    this.userOff = this.station === 0;
    this.beat = 0; this.nextBeat = 0;
    this.tuneNow();
  }

  tuneNow() {
    const R = this.radioReal;
    this.changedAt = performance.now();
    if (!R) { if (this.station > 0) this.staticBurst(); return; }
    if (this.station > 0) R.tune(this.station - 1); else R.off();
  }

  // a short burst of tuning hiss between stations
  staticBurst() {
    if (!this.ok) return;
    const c = this.ctx, t = c.currentTime;
    const s = this.noiseSrc(), f = c.createBiquadFilter(), g = c.createGain();
    f.type = 'bandpass'; f.frequency.value = 2200; f.Q.value = 0.7;
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.16, t + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.35);
    s.connect(f).connect(g).connect(this.musicBus); s.start(t, Math.random()); s.stop(t + 0.4);
  }

  // called by the sample bank once the manifest and effects are decoded
  onSamplesReady() {
    const B = this.bank;
    if (B.stations.length) {
      this.radioReal = new Radio(this, B.stations);
      if (this.station >= this.stations.length) this.station = 0;
    }
    // recorded ambience replaces the filtered-noise beds
    const c = this.ctx;
    this.ambLoops = {};
    for (const k of ['city', 'waves', 'rain', 'birds', 'night', 'heli', 'wind', 'fire']) {
      const info = B.loop(k);
      if (!info) continue;
      const g = c.createGain(); g.gain.value = 0;
      // burning cars are heard from where they are
      const pan = k === 'fire' && c.createStereoPanner ? c.createStereoPanner() : null;
      const out = k === 'heli' || k === 'fire' ? this.sfxBus : this.ambBus;
      if (pan) g.connect(pan).connect(out); else g.connect(out);
      this.ambLoops[k] = { src: this.startLoop(info, g), g, pan };
    }
    // recorded engines: one steady take per engine type, pitched by rpm
    // (a low and a high take crossfade for cars, like most racing games)
    const ef = c.createBiquadFilter(); ef.type = 'lowpass'; ef.frequency.value = 6000; ef.connect(this.sfxBus);
    this.engLoops = { f: ef };
    for (const k of ['engine', 'engine_hi', 'engine_bike', 'engine_diesel']) {
      const info = B.loop(k);
      if (!info) continue;
      const g = c.createGain(); g.gain.value = 0; g.connect(ef);
      this.engLoops[k] = { src: this.startLoop(info, g), g };
    }
    if (!this.engLoops.engine) this.engLoops = null;
  }

  // thunder in heavy rain (with a lightning flash first; sound travels slower
  // than light) and dogs barking somewhere in the neighbourhood
  weatherSounds(dt, rainLvl, inCity, night, cam) {
    const B = this.bank, g = this.game;
    this.thunderT = (this.thunderT ?? 8) - dt;
    if (this.thunderT <= 0) {
      this.thunderT = 16 + Math.random() * 34;
      const buf = rainLvl > 0.6 && B.pick('thunder');
      if (buf) {
        const dist = 0.3 + Math.random() * 2.7;         // km
        if (g.env) g.env.flash = clamp(1.2 - dist * 0.3, 0.35, 1);
        this.playBuf(buf, clamp(1.1 - dist * 0.25, 0.35, 1) * rainLvl * (B.gain?.thunder ?? 1),
          { when: dist * 2.9, pan: (Math.random() - 0.5) * 1.2, far: clamp(dist / 3, 0, 0.8), jitter: 0.15, bus: this.ambBus });
      }
    }
    this.dogT = (this.dogT ?? 20) - dt;
    if (this.dogT <= 0) {
      this.dogT = 25 + Math.random() * 50;
      const buf = rainLvl < 0.5 && B.pick('dog');
      if (buf) {
        const a = Math.random() * Math.PI * 2, r = 50 + Math.random() * 90;
        const x = cam.x + Math.sin(a) * r, z = cam.z + Math.cos(a) * r;
        this.playBuf(buf, (inCity ? 0.22 : 0.35) * (night > 0.5 ? 1.2 : 1) * (B.gain?.dog ?? 1),
          { pan: this.panOf(x, z), far: clamp(r / 160, 0.3, 0.9), jitter: 0.1, bus: this.ambBus });
      }
    }
  }

  // drive the recorded engine loops; returns false when there are none
  engineLoops(v, rpm, throttle, t) {
    const E = this.engLoops, G = this.bank?.gain || {};
    if (!E) return false;
    const off = (k) => E[k]?.g.gain.setTargetAtTime(0, t, 0.12);
    const m = v?.model.sound;
    if (!v || m.electric) { for (const k of ['engine', 'engine_hi', 'engine_bike', 'engine_diesel']) off(k); return !!v && !m.electric; }
    const type = m.bike && E.engine_bike ? 'bike' : m.diesel && E.engine_diesel ? 'diesel' : 'car';
    // pitch follows the same curve as the synth engine, relative to the
    // rpm each take was recorded at (REF), with heavier engines lower
    const curve = (r) => 0.85 + r * 2.6 * m.range;
    const size = Math.sqrt(m.base / ({ bike: 58, diesel: 18, car: 32 })[type]);
    const rate = (ref) => clamp(curve(rpm) / curve(ref) * size, 0.45, 2.6);
    const lvl = (0.5 + rpm * 0.35 + throttle * 0.35);
    if (type === 'car') {
      const x = E.engine_hi ? clamp((rpm - 0.45) / 0.4, 0, 1) : 0;
      E.engine.g.gain.setTargetAtTime(lvl * Math.cos(x * Math.PI / 2) * (G.engine ?? 1), t, 0.08);
      E.engine.src.playbackRate.setTargetAtTime(rate(G.engine_ref ?? 0.3), t, 0.05);
      if (E.engine_hi) {
        E.engine_hi.g.gain.setTargetAtTime(lvl * Math.sin(x * Math.PI / 2) * (G.engine_hi ?? 1), t, 0.08);
        E.engine_hi.src.playbackRate.setTargetAtTime(rate(G.engine_hi_ref ?? 0.75), t, 0.05);
      }
      off('engine_bike'); off('engine_diesel');
    } else {
      const k = 'engine_' + type;
      E[k].g.gain.setTargetAtTime(lvl * (G[k] ?? 1), t, 0.08);
      E[k].src.playbackRate.setTargetAtTime(rate(G[k + '_ref'] ?? 0.3), t, 0.05);
      off('engine'); off('engine_hi'); off(type === 'bike' ? 'engine_diesel' : 'engine_bike');
    }
    // lifting off the throttle sounds duller, like the exhaust going quiet
    E.f.frequency.setTargetAtTime(1800 + throttle * 5000 + rpm * 2500, t, 0.1);
    return true;
  }

  // start a seamless loop from a sample-bank entry, at a random point
  startLoop(info, dest) {
    const src = this.ctx.createBufferSource();
    src.buffer = info.buffer; src.loop = true;
    src.loopStart = info.loopStart; src.loopEnd = info.loopEnd;
    src.connect(dest);
    src.start(0, info.loopStart + Math.random() * (info.loopEnd - info.loopStart));
    return src;
  }

  // play a decoded effect: random small pitch change, stereo position
  playBuf(buf, vol, o = {}) {
    const c = this.ctx, t = c.currentTime + (o.when || 0);
    const src = c.createBufferSource(), g = c.createGain();
    src.buffer = buf;
    src.playbackRate.value = (o.rate || 1) * (1 + (Math.random() - 0.5) * (o.jitter ?? 0.08));
    g.gain.value = vol;
    let node = src.connect(g);
    if (o.pan && c.createStereoPanner) { const p = c.createStereoPanner(); p.pan.value = clamp(o.pan, -1, 1); node = node.connect(p); }
    // far sounds lose their top end
    if (o.far > 0.05) { const f = c.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 16000 - o.far * 13000; node = node.connect(f); }
    node.connect(o.bus || this.sfxBus);
    src.start(t);
    return src;
  }

  // left/right position of a world point as heard from the camera
  panOf(x, z) {
    const cam = this.game.camera, dx = x - cam.position.x, dz = z - cam.position.z;
    const d = Math.hypot(dx, dz);
    if (d < 1) return 0;
    const yaw = this.game.camRig?.yaw ?? 0;
    // camera looks along (sin yaw, cos yaw); right is (-cos yaw, sin yaw)
    const right = (dx * -Math.cos(yaw) + dz * Math.sin(yaw)) / d;
    return right * clamp(d / 12, 0, 1) * 0.85;
  }

  // the recorded version of an effect, if there is one
  sample(name, o, vol) {
    const B = this.bank;
    if (!B?.ready) return false;
    // reload: magazine out, magazine in, slide, from real metal clicks
    if (name === 'reload' && B.pick('reload_click')) {
      const v0 = vol * (B.gain?.reload ?? 1);
      this.playBuf(B.pick('reload_click'), v0, { jitter: 0.05 });
      this.playBuf(B.pick('reload_latch') || B.pick('reload_click'), v0, { when: 0.48, jitter: 0.05 });
      this.playBuf(B.pick('reload_click'), v0 * 1.1, { when: 1.0, rate: 0.85, jitter: 0.05 });
      return true;
    }
    const kind = o.kind || 'pistol';
    const key = name === 'gun' ? 'gun_' + kind : name;
    let buf = name === 'punch' ? B.pickMatch('punch', o.heavy ? /punch_h/ : /punch_m/) : B.pick(key), rate = 1;
    // a weapon without its own recording borrows another one, retuned
    if (!buf && name === 'gun') { buf = B.pick('gun_pistol'); rate = { smg: 1.12, rifle: 0.9, shotgun: 0.78 }[kind] || 1; }
    if (!buf) return false;
    const gain = (B.gain?.[key] ?? 1);
    let pan = 0, far = 0;
    if (o.x !== undefined) {
      pan = this.panOf(o.x, o.z);
      const cam = this.game.camera.position;
      far = clamp(Math.hypot(o.x - cam.x, o.z - cam.z) / 160, 0, 1);
    }
    this.playBuf(buf, vol * gain, { pan, far, rate, jitter: name === 'gun' || name === 'explosion' ? 0.1 : 0.06 });
    // a hook or a bat lands with weight: a short low thump under the slap
    if (name === 'punch' && o.heavy && far < 0.5) this.tone(70, 0.12, 'sine', 0.55 * vol * (1 - far), 0, 0.5);
    // a car crash needs more body than a metal plate: a low thump under it
    if (name === 'crash' && far < 0.5) {
      this.tone(52, 0.3, 'sine', 0.5 * vol * (1 - far), 0, 0.6);
      this.burst(0.35, 220, 0.45 * vol * (1 - far), 'lowpass', 0.005);
    }
    // heavier guns get extra low-end weight under the recording, close by
    if (name === 'gun' && (kind === 'shotgun' || kind === 'rifle') && far < 0.4) {
      const k = (kind === 'shotgun' ? 1 : 0.6) * vol * (1 - far);
      this.tone(62, 0.22, 'sine', 0.45 * k, 0, 0.5);
      this.burst(0.45, 300, 0.32 * k, 'lowpass', 0.012);
    }
    return true;
  }

  // ------------------------------------------------------------ per frame
  update(dt) {
    const g = this.game;
    if (!this.ok || !this.ctx) return;
    try {
      const c = this.ctx, t = c.currentTime;
      const paused = g.paused || g.titleMode;
      const v = g.player.vehicle || g.player.passengerOf;
      const e = this.eng;
      // engine
      let eg = 0;
      if (v && !paused) {
        const m = v.model.sound;
        const rpm = clamp(v.rpm || 0.2, 0.15, 1.1);
        if (m.electric) {
          const f = 180 + (v.speed || 0) * 22;
          e.o1.frequency.setTargetAtTime(f * 0.5, t, 0.05); e.o2.frequency.setTargetAtTime(f, t, 0.05); e.o3.frequency.setTargetAtTime(f * 2, t, 0.05);
          e.filter.frequency.setTargetAtTime(1800, t, 0.1);
          eg = 0.035 + (v.ctrl?.throttle || 0) * 0.04;
        } else {
          const base = m.base * (0.85 + rpm * 2.6 * m.range);
          e.o1.frequency.setTargetAtTime(base, t, 0.04); e.o2.frequency.setTargetAtTime(base * 0.5, t, 0.04); e.o3.frequency.setTargetAtTime(base * 0.25, t, 0.04);
          e.filter.frequency.setTargetAtTime(400 + rpm * 1800 + (v.ctrl?.throttle || 0) * 900, t, 0.05);
          eg = 0.07 + rpm * 0.06 + (v.ctrl?.throttle || 0) * 0.05;
        }
      }
      // recorded takes replace the oscillators when they loaded
      if (this.engineLoops(v && !paused ? v : null, clamp(v?.rpm || 0.2, 0.15, 1.1), Math.abs(v?.ctrl?.throttle || 0), t) && !(v?.model.sound.electric)) eg = 0;
      e.gain.gain.setTargetAtTime(eg, t, 0.08);
      this.tire.g.gain.setTargetAtTime(v && !paused ? (v.skid || 0) * 0.22 : 0, t, 0.05);
      const speed = v ? v.speed || 0 : Math.hypot(g.player.vx, g.player.vz);
      const windLvl = paused ? 0 : clamp(speed / 60, 0, 1);
      const LW = this.ambLoops?.wind;
      if (LW) {
        // recorded wind rushes louder and brighter with speed
        LW.g.gain.setTargetAtTime(windLvl * 0.9 * (this.bank.gain?.wind ?? 1), t, 0.2);
        LW.src.playbackRate.setTargetAtTime(0.9 + windLvl * 0.35, t, 0.3);
        this.wind.g.gain.setTargetAtTime(0, t, 0.2);
      } else {
        this.wind.g.gain.setTargetAtTime(windLvl * 0.25, t, 0.2);
        this.wind.f.frequency.setTargetAtTime(300 + speed * 12, t, 0.2);
      }
      // ambience by location
      const cam = g.camera.position;
      const dCoast = Math.abs(cam.x - coastX(cam.z));
      const inCity = cam.x > -1100 && cam.x < 960 && cam.z > -1100 && cam.z < 960;
      const night = g.env.night;
      const L = this.ambLoops || {}, G = this.bank?.gain || {};
      const cityLvl = paused ? 0 : (inCity ? 1 : 0.25) * (1 - night * 0.5);
      const waveLvl = paused ? 0 : clamp(1 - dCoast / 160, 0, 1);
      const rainLvl = paused ? 0 : g.env.cur.rain;
      const lv = (k, x) => L[k].g.gain.setTargetAtTime(x * (G[k] ?? 1), t, 0.6);
      if (L.city) { lv('city', cityLvl * 0.5); this.city.g.gain.setTargetAtTime(0, t, 0.3); } else this.city.g.gain.setTargetAtTime(cityLvl * 0.12, t, 0.5);
      if (L.waves) { lv('waves', waveLvl * 0.7); this.waves.g.gain.setTargetAtTime(0, t, 0.3); } else this.waves.g.gain.setTargetAtTime(waveLvl * (0.18 + 0.1 * Math.sin(t * 0.7)), t, 0.3);
      if (L.rain) { lv('rain', rainLvl * 0.6); this.rain.g.gain.setTargetAtTime(0, t, 0.3); } else this.rain.g.gain.setTargetAtTime(rainLvl * 0.16, t, 0.5);
      // birds by day away from downtown traffic, insects at night
      const green = paused ? 0 : (inCity ? 0.35 : 1) * (1 - rainLvl);
      if (L.birds) lv('birds', green * (1 - night) * 0.35);
      if (L.night) lv('night', green * night * 0.3);
      // the nearest fire (burning cars, explosions) crackles from its side
      if (L.fire) {
        let fd = 1e9, fx = 0, fz = 0;
        for (const f of g.crime?.fires || []) {
          if (f.t >= f.life) continue;
          const d = Math.hypot(f.x - cam.x, f.z - cam.z);
          if (d < fd) { fd = d; fx = f.x; fz = f.z; }
        }
        for (const v of g.vehicles.list) {
          if (!v.burning) continue;
          const d = Math.hypot(v.x - cam.x, v.z - cam.z);
          if (d < fd) { fd = d; fx = v.x; fz = v.z; }
        }
        L.fire.g.gain.setTargetAtTime(paused ? 0 : clamp(1 - fd / 70, 0, 1) ** 2 * 1.4 * (G.fire ?? 1), t, 0.3);
        if (L.fire.pan && fd < 1e8) L.fire.pan.pan.setTargetAtTime(this.panOf(fx, fz), t, 0.2);
      }
      if (!paused && this.bank?.ready) this.weatherSounds(dt, rainLvl, inCity, night, cam);
      // helicopters report in during the frame (see heli()); loudest one wins
      if (L.heli) {
        const h = this.heliNow || { lvl: 0, pan: 0, spin: 0 };
        L.heli.g.gain.setTargetAtTime(paused ? 0 : h.lvl * (G.heli ?? 1), t, 0.15);
        L.heli.src.playbackRate.setTargetAtTime(0.85 + (h.spin || 0) * 0.2, t, 0.3);
        this.heliNow = null;
      }
      // distant horns in the city
      this.hornT -= dt;
      if (this.hornT <= 0 && inCity && !paused) {
        this.hornT = 6 + Math.random() * 14;
        // somewhere down the block, not in your ear
        const a = Math.random() * Math.PI * 2, r = 30 + Math.random() * 60;
        this.sfx('horn', { vol: 0.5, x: cam.x + Math.sin(a) * r, z: cam.z + Math.cos(a) * r });
      }
      if (paused && this.sirenL) { this.sirenL.w.g.gain.setTargetAtTime(0, t, 0.1); this.sirenL.y.g.gain.setTargetAtTime(0, t, 0.1); }
    } catch (err) { if (!this.lastErr) { this.lastErr = String(err?.stack || err).slice(0, 400); console.warn('audio update', err); } }
    // the radio runs on its own, so a fault in another sound never silences it
    try { this.radioTick(g.player.vehicle || g.player.passengerOf, g.paused || g.titleMode, this.ctx.currentTime); } catch (err) { if (!this.lastErr) this.lastErr = String(err?.stack || err).slice(0, 400); }
  }

  // radio: each car keeps its own station, like a preset
  radioTick(v, paused, t) {
    const R = this.radioReal;
    if (R) {
      if (v !== this.radioCar) {
        this.radioCar = v;
        if (v) {
          if (v.radioPreset === undefined) v.radioPreset = this.userOff ? 0 : 1 + Math.floor(Math.random() * R.stations.length);
          this.station = v.radioPreset;
          this.changedAt = performance.now();
          if (this.station > 0) R.tune(this.station - 1, true); else R.off();
        } else R.off();
      }
      if (v) v.radioPreset = this.station;
      const want = v && this.station > 0 && !paused;
      if (want && !R.on) R.tune(this.station - 1, true);
      else if (!want && R.on) R.off();
    } else if (v && this.station > 0 && !paused) this.radio(t);
  }

  radio(t) {
    const S = STATIONS[this.station];
    const spb = 60 / S.bpm;
    if (!this.nextBeat || this.nextBeat < t) this.nextBeat = t + 0.05;
    while (this.nextBeat < t + 0.2) {
      const b = this.beat++;
      const when = this.nextBeat;
      const bar = Math.floor(b / 4) % S.prog.length;
      const chord = S.prog[bar];
      const c = this.ctx;
      const note = (midi, dur, type, vol) => {
        const o = c.createOscillator(), gg = c.createGain(), f = c.createBiquadFilter();
        o.type = type; o.frequency.value = 440 * Math.pow(2, (midi - 69) / 12);
        f.type = 'lowpass'; f.frequency.value = 1400;
        gg.gain.setValueAtTime(0.0001, when); gg.gain.exponentialRampToValueAtTime(vol, when + 0.02); gg.gain.exponentialRampToValueAtTime(0.0001, when + dur);
        o.connect(f).connect(gg).connect(this.musicBus); o.start(when); o.stop(when + dur + 0.05);
      };
      if (b % 4 === 0) for (const n of chord) note(S.root + n, spb * 3.8, S.wave, 0.05);
      note(S.root - 12 + chord[0] + (b % 4 === 2 ? 7 : 0), spb * 0.9, 'triangle', 0.12);
      if ((b * 7) % 5 < 2) note(S.root + 12 + chord[(b * 3) % 4], spb * 0.45, 'square', 0.025);
      // drums
      const kick = (b % 4 === 0 || b % 4 === 2);
      if (kick) { const o = c.createOscillator(), gg = c.createGain(); o.frequency.setValueAtTime(120, when); o.frequency.exponentialRampToValueAtTime(40, when + 0.15); gg.gain.setValueAtTime(0.35 * S.drums, when); gg.gain.exponentialRampToValueAtTime(0.0001, when + 0.2); o.connect(gg).connect(this.musicBus); o.start(when); o.stop(when + 0.25); }
      if (b % 4 === 1 || b % 4 === 3) { const s = this.noiseSrc(), f = c.createBiquadFilter(), gg = c.createGain(); f.type = 'highpass'; f.frequency.value = 1500; gg.gain.setValueAtTime(0.12 * S.drums, when); gg.gain.exponentialRampToValueAtTime(0.0001, when + 0.12); s.connect(f).connect(gg).connect(this.musicBus); s.start(when, Math.random()); s.stop(when + 0.15); }
      this.nextBeat += spb;
    }
  }

  // a helicopter at (x, z), dist metres away, rotor speed 0..1. Returns false
  // when there is no recorded rotor loop, so the caller makes its own thuds.
  heli(x, z, dist, spin) {
    if (!this.ambLoops?.heli) return false;
    const lvl = clamp(1 - dist / 320, 0, 1) ** 1.5 * spin;
    if (!this.heliNow || lvl > this.heliNow.lvl) this.heliNow = { lvl, spin, pan: this.panOf(x, z) };
    return true;
  }

  // police siren from the nearest unit; recorded wail/yelp loops when present
  siren(vol, yelp, x, z) {
    const B = this.bank;
    let wail = B?.loop('siren_wail'), yb = B?.loop('siren_yelp');
    if (!wail && !yb) return false;
    // with only one recording, both modes use it
    wail = wail || yb; const both = wail !== yb && !!yb;
    const c = this.ctx, t = c.currentTime;
    if (!this.sirenL) {
      const mk = (info) => { const g = c.createGain(); g.gain.value = 0; return { src: this.startLoop(info, g), g }; };
      const pan = c.createStereoPanner ? c.createStereoPanner() : null;
      const f = c.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 12000;
      const w = mk(wail), y = both ? mk(yb) : w;
      w.g.connect(f); if (y !== w) y.g.connect(f);
      if (pan) f.connect(pan).connect(this.sfxBus); else f.connect(this.sfxBus);
      this.sirenL = { w, y, pan, f };
    }
    const S = this.sirenL, k = (B.gain?.siren ?? 1) * vol * 7;
    if (S.y === S.w) S.w.g.gain.setTargetAtTime(k, t, 0.25);
    else {
      S.w.g.gain.setTargetAtTime(yelp ? 0 : k, t, 0.25);
      S.y.g.gain.setTargetAtTime(yelp ? k : 0, t, 0.25);
    }
    if (S.pan && x !== undefined) S.pan.pan.setTargetAtTime(this.panOf(x, z), t, 0.1);
    // distance dulls the top end
    S.f.frequency.setTargetAtTime(12000 - clamp(1 - vol / 0.11, 0, 1) * 9000, t, 0.3);
    return true;
  }

  get stationName() { return this.stations[this.station]?.name || ''; }
  // "station · artist - title" for a few seconds after a change, like a car stereo display
  get radioText() {
    const R = this.radioReal, st = this.stations[this.station];
    if (!st) return '';
    if (R && this.station > 0 && R.track) {
      if (R.trackChanged) { R.trackChanged = false; this.changedAt = performance.now(); }
      if (performance.now() - (this.changedAt || 0) < 7000) return `${st.name} · ${R.track.artist} - ${R.track.title}`;
    }
    return st.name;
  }
}
void damp;
