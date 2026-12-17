// Procedural audio with the Web Audio API: engine, tires, wind, city and
// ocean ambience, rain, footsteps, horns, UI sounds and a small generative
// radio. No sound files are needed. If audio is unavailable or blocked every
// call becomes a no-op, so the game never freezes because of sound.
import { clamp, damp } from '../utils/math.js';
import { coastX } from '../world/layout.js';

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
        case 'swing': this.burst(0.14, 1800, 0.12 * vol, 'bandpass'); break;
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
      const surf = this.game.player.x > coastX(this.game.player.z) - 50 && this.game.player.x > 950 ? 900 : 1800;
      this.burst(0.06, surf + Math.random() * 400, clamp(0.05 + speed * 0.02, 0.05, 0.18), 'bandpass');
    } catch { /* ignore */ }
  }

  cycleRadio() {
    this.station = (this.station + 1) % STATIONS.length;
    this.game.ui?.toast('라디오: ' + STATIONS[this.station].name, 'info');
    this.beat = 0; this.nextBeat = 0;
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
      e.gain.gain.setTargetAtTime(eg, t, 0.08);
      this.tire.g.gain.setTargetAtTime(v && !paused ? (v.skid || 0) * 0.22 : 0, t, 0.05);
      const speed = v ? v.speed || 0 : Math.hypot(g.player.vx, g.player.vz);
      this.wind.g.gain.setTargetAtTime(paused ? 0 : clamp(speed / 60, 0, 1) * 0.25, t, 0.2);
      this.wind.f.frequency.setTargetAtTime(300 + speed * 12, t, 0.2);
      // ambience by location
      const cam = g.camera.position;
      const dCoast = Math.abs(cam.x - coastX(cam.z));
      const inCity = cam.x > -1100 && cam.x < 960 && cam.z > -1100 && cam.z < 960;
      const night = g.env.night;
      this.city.g.gain.setTargetAtTime(paused ? 0 : (inCity ? 0.12 : 0.03) * (1 - night * 0.5), t, 0.5);
      this.waves.g.gain.setTargetAtTime(paused ? 0 : clamp(1 - dCoast / 160, 0, 1) * (0.18 + 0.1 * Math.sin(t * 0.7)), t, 0.3);
      this.rain.g.gain.setTargetAtTime(paused ? 0 : g.env.cur.rain * 0.16, t, 0.5);
      // distant horns in the city
      this.hornT -= dt;
      if (this.hornT <= 0 && inCity && !paused) { this.hornT = 6 + Math.random() * 14; this.sfx('horn', { vol: 0.15 }); }
      // radio
      if (v && this.station > 0 && !paused) this.radio(t);
    } catch { /* ignore */ }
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

  get stationName() { return STATIONS[this.station].name; }
}
void damp;
