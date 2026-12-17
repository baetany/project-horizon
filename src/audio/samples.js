// Recorded sound effects and radio music, read from assets/audio/manifest.json.
// Every file is optional: when the manifest or a file is missing the game
// falls back to the procedural sounds in audio.js, so nothing ever breaks.
// Sources and licences of the files are listed in CREDITS.md.
//
// Radio stations run on their own clock like real broadcasts: leave a station
// and come back two minutes later and the song has moved on by two minutes.

const BASE = 'assets/audio/';

export class SampleBank {
  constructor(audio) {
    this.audio = audio;
    this.buffers = new Map();   // file -> AudioBuffer
    this.sfx = {};              // name -> [file, ...]
    this.loops = {};            // name -> { file, loopStart, loopEnd }
    this.stations = [];
    this.ready = false;
  }

  async load() {
    try {
      const r = await fetch(BASE + 'manifest.json', { cache: 'no-cache' });
      if (!r.ok) return;
      const m = await r.json();
      this.sfx = m.sfx || {};
      // a loop is { file, loopStart, loopEnd } or just a file name
      for (const [k, v] of Object.entries(m.loops || {})) this.loops[k] = typeof v === 'string' ? { file: v } : v;
      this.gain = m.gain || {};
      this.stations = (m.stations || []).filter((s) => s.tracks?.length);
      this.ready = true;
      // decode the short effects up front (a few MB); loops right after
      const files = [...new Set([...Object.values(this.sfx).flat(), ...Object.values(this.loops).map((l) => l.file)])];
      await Promise.all(files.map((f) => this.decode(f)));
      this.audio.onSamplesReady?.();
    } catch { /* stay procedural */ }
  }

  async decode(file) {
    if (this.buffers.has(file)) return this.buffers.get(file);
    this.buffers.set(file, null);
    try {
      const r = await fetch(BASE + file);
      if (!r.ok) return null;
      const buf = await this.audio.ctx.decodeAudioData(await r.arrayBuffer());
      this.buffers.set(file, buf);
      return buf;
    } catch { return null; }
  }

  // a decoded variant of an effect, picked at random, or null
  pick(name) {
    const list = this.sfx[name];
    if (!list?.length) return null;
    const ok = list.map((f) => this.buffers.get(f)).filter(Boolean);
    return ok.length ? ok[Math.floor(Math.random() * ok.length)] : null;
  }
  // like pick, but only among the files whose name matches (heavy or light takes)
  pickMatch(name, re) {
    const list = (this.sfx[name] || []).filter((f) => re.test(f));
    const ok = list.map((f) => this.buffers.get(f)).filter(Boolean);
    return ok.length ? ok[Math.floor(Math.random() * ok.length)] : this.pick(name);
  }
  // a decoded loop as { buffer, loopStart, loopEnd }, or null
  loop(name) {
    const l = this.loops[name], buffer = l && this.buffers.get(l.file);
    return buffer ? { buffer, loopStart: l.loopStart || 0, loopEnd: l.loopEnd || buffer.duration } : null;
  }
}

// One radio for the player's car. A single <audio> element is streamed
// through Web Audio so it can be filtered like small car speakers.
export class Radio {
  constructor(audio, stations) {
    this.audio = audio;
    this.stations = stations;
    this.epoch = Date.now() / 1000 - Math.random() * 3600;
    // each station starts somewhere different in its playlist
    for (const s of stations) {
      s.total = s.tracks.reduce((a, t) => a + t.dur + 1.5, 0);
      s.offset = Math.random() * s.total;
    }
    this.el = null;
    this.cur = -1;       // index into stations, -1 = off
    this.track = null;
    this.on = false;
  }

  build() {
    const a = this.audio, c = a.ctx;
    const el = this.el = new Audio();
    el.crossOrigin = 'anonymous';
    el.preload = 'auto';
    this.src = c.createMediaElementSource(el);
    // car speakers: less deep bass, a little boxy mid, soft top
    this.low = c.createBiquadFilter(); this.low.type = 'lowshelf'; this.low.frequency.value = 120; this.low.gain.value = -4;
    this.mid = c.createBiquadFilter(); this.mid.type = 'peaking'; this.mid.frequency.value = 1500; this.mid.Q.value = 0.8; this.mid.gain.value = 2;
    this.top = c.createBiquadFilter(); this.top.type = 'lowpass'; this.top.frequency.value = 9000;
    this.gain = c.createGain(); this.gain.gain.value = 0;
    this.src.connect(this.low).connect(this.mid).connect(this.top).connect(this.gain).connect(a.musicBus);
    el.addEventListener('ended', () => { if (this.on) this.tune(this.cur, true); });
  }

  // where station i is right now: which track and how far into it
  position(i) {
    const s = this.stations[i];
    let t = ((Date.now() / 1000 - this.epoch + s.offset) % s.total + s.total) % s.total;
    for (let k = 0; k < s.tracks.length; k++) {
      const len = s.tracks[k].dur + 1.5;
      if (t < len) return { k, at: Math.min(t, s.tracks[k].dur - 0.5) };
      t -= len;
    }
    return { k: 0, at: 0 };
  }

  tune(i, quiet = false) {
    if (!this.el) this.build();
    const c = this.audio.ctx, now = c.currentTime;
    this.cur = i; this.on = true;
    const { k, at } = this.position(i);
    const tr = this.track = this.stations[i].tracks[k];
    this.trackChanged = true;
    const el = this.el;
    if (!el.src.endsWith(tr.file)) el.src = BASE + tr.file;
    const seek = () => { try { el.currentTime = Math.max(0, at); } catch { /* not seekable yet */ } };
    if (el.readyState >= 1) seek(); else el.addEventListener('loadedmetadata', seek, { once: true });
    el.play().catch(() => {});
    this.gain.gain.cancelScheduledValues(now);
    this.gain.gain.setValueAtTime(quiet ? this.gain.gain.value : 0.0001, now);
    this.gain.gain.linearRampToValueAtTime(1, now + (quiet ? 0.3 : 0.9));
    if (!quiet) this.audio.staticBurst();
  }

  off() {
    if (!this.on || !this.el) return;
    this.on = false;
    const c = this.audio.ctx, now = c.currentTime;
    this.gain.gain.cancelScheduledValues(now);
    this.gain.gain.setValueAtTime(this.gain.gain.value, now);
    this.gain.gain.linearRampToValueAtTime(0, now + 0.25);
    clearTimeout(this.pauseT);
    this.pauseT = setTimeout(() => { if (!this.on) this.el.pause(); }, 320);
  }

  // muffled when the camera is outside the car (doors open, cinematic)
  setMuffled(k) { if (this.top) this.top.frequency.setTargetAtTime(9000 - k * 8000, this.audio.ctx.currentTime, 0.2); }
}
