// Recorded audio: the manifest loads, effects play from samples, ambience
// loops run, and the car radio streams a station that keeps its own clock.
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
export default async function (page, out, res) {
  const ev = (fn, arg) => page.evaluate(fn, arg);
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e).slice(0, 300)));
  await page.click('#titleMenu button[data-act="new"]');
  await page.keyboard.press('KeyW'); // a key press also unlocks audio
  for (let i = 0; i < 80; i++) { await wait(500); if (await ev(() => !!window.__game.audio.radioReal || (window.__game.audio.bank?.ready && window.__game.audio.ambLoops))) break; }
  res.bank = await ev(() => {
    const a = window.__game.audio, B = a.bank;
    return {
      ok: a.ok, ready: !!B?.ready, ctx: a.ctx?.state,
      sfx: Object.fromEntries(Object.entries(B?.sfx || {}).map(([k, v]) => [k, v.length])),
      decoded: [...(B?.buffers.values() || [])].filter(Boolean).length,
      loops: Object.keys(a.ambLoops || {}),
      stations: (B?.stations || []).map((s) => `${s.name} (${s.tracks.length})`),
    };
  });
  // effects go through the sample player
  res.sfx = await ev(() => {
    const a = window.__game.audio; let n = 0; const orig = a.playBuf.bind(a);
    a.playBuf = (...x) => { n++; return orig(...x); };
    const used = {};
    for (const k of ['gun', 'explosion', 'glass', 'punch', 'crash', 'horn', 'door', 'cash', 'reload']) {
      const before = n; a.lastSfx.clear(); a.sfx(k, k === 'gun' ? { kind: 'rifle' } : {}); used[k] = n > before;
    }
    const before = n; a.footstep(3); used.step = n > before;
    a.playBuf = orig;
    return used;
  });
  // radio: get in a car and check the stream advances
  await ev(() => {
    const g = window.__game; g.missions.abort(true); if (g.story.dialog.open_) g.story.dialog.close();
    const v = g.vehicles.spawn('orion', { x: -126, z: 300, yaw: 0, kind: 'parked' });
    g.player.place(-126, 296, 0); g.vehicles.enter(v);
  });
  await wait(1500);
  if (!(await ev(() => !!window.__game.player.vehicle))) { await page.keyboard.press('KeyF'); await wait(2500); }
  res.inCar = await ev(() => !!window.__game.player.vehicle);
  await wait(3000);
  // recorded engine replaces the oscillators
  res.engine = await ev(() => {
    const a = window.__game.audio, E = a.engLoops;
    return E ? { takes: Object.keys(E).filter((k) => k !== 'f'), car: +E.engine.g.gain.value.toFixed(3), rate: +E.engine.src.playbackRate.value.toFixed(3), synth: +a.eng.gain.gain.value.toFixed(4) } : null;
  });
  // a fire next to the car crackles; heavy rain brings thunder and a lightning flash
  await ev(() => {
    const g = window.__game, c = g.camera.position;
    g.crime.fires.push({ x: c.x + 6, y: 0, z: c.z, t: 0, life: 30 });
    g.env.setWeather('rain'); g.env.cur.rain = 1; g.audio.thunderT = 0;
  });
  await wait(2500);
  res.weather = await ev(() => {
    const g = window.__game, L = g.audio.ambLoops || {};
    return { fire: L.fire ? +L.fire.g.gain.value.toFixed(3) : null, flash: +(g.env.flash || 0).toFixed(3), thunderT: +(g.audio.thunderT || 0).toFixed(1), rain: L.rain ? +L.rain.g.gain.value.toFixed(3) : null };
  });
  res.radioDbg = await ev(() => { const a = window.__game.audio, v = window.__game.player.vehicle; return { lastErr: a.lastErr || null, preset: v?.radioPreset, same: a.radioCar === v, userOff: !!a.userOff, st: a.station }; });
  const r1 = await ev(() => { const a = window.__game.audio, R = a.radioReal; return R ? { on: R.on, st: a.station, track: R.track?.title, t: R.el?.currentTime, paused: R.el?.paused, err: R.el?.error?.code || null, text: document.getElementById('radio').textContent } : null; });
  await wait(4000);
  const r2 = await ev(() => { const R = window.__game.audio.radioReal; return R ? { t: R.el?.currentTime } : null; });
  res.radio = { ...r1, advanced: r1 && r2 ? +(r2.t - r1.t).toFixed(2) : null };
  await page.screenshot({ path: `${out}/radio.png` });
  // next station, then off, then leave the car
  await page.keyboard.press('KeyR'); await wait(1200);
  res.next = await ev(() => { const a = window.__game.audio, S = document.getElementById('radioStrip'); return { st: a.station, name: a.stationName, on: a.radioReal?.on, text: a.radioText, since: Math.round(performance.now() - (a.changedAt || 0)), label: document.getElementById('radio').textContent, strip: S.hidden ? null : [...S.children].map((d) => (d.className === 'on' ? '*' : '') + d.querySelector('b').textContent) }; });
  await page.screenshot({ path: `${out}/strip.png` });
  // flicking through stations fast drops half-loaded songs; that must not count as an error
  for (let i = 0; i < 4; i++) { await page.keyboard.press('KeyR'); await wait(250); }
  await wait(1500);
  res.flick = await ev(() => ({ st: window.__game.audio.station, on: window.__game.audio.radioReal?.on, err: window.__game.audio.radioReal?.el?.error?.code || null }));
  res.errors = errors;
}
