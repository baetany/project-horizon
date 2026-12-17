// Scripted test scenarios used by smoke.mjs. Each returns after taking screenshots.
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const key = async (page, code, ms = 400) => { await page.keyboard.down(code); await wait(ms); await page.keyboard.up(code); };
// Wait until the game's simulated clock advanced by `s` seconds (robust to slow software rendering).
const waitSim = async (page, s) => {
  const t0 = await page.evaluate(() => window.__game.time);
  for (let i = 0; i < 2000; i++) { await wait(50); const t = await page.evaluate(() => window.__game.time); if (t - t0 >= s) return; }
};
const holdSim = async (page, codes, s) => { codes = [].concat(codes); for (const c of codes) await page.keyboard.down(c); await waitSim(page, s); for (const c of codes) await page.keyboard.up(c); };

export default {

  async traffic(page, out, res) {
    await page.click('#titleMenu button[data-act="new"]');
    await page.evaluate(() => { const g = window.__game; g.player.place(-130, 258, Math.PI / 2); g.env.setHour(12); });
    await waitSim(page, 25);
    res.t1 = await page.evaluate(() => ({ traffic: window.__game.traffic.stats(), npc: window.__game.npc.stats(), cars: window.__game.vehicles.list.length }));
    await page.evaluate(() => { const g = window.__game; g.debugCam = { x: -150, y: 14, z: 240, yaw: 0.9, pitch: 0.35 }; });
    await waitSim(page, 1);
    await page.screenshot({ path: `${out}/traffic1.png` });
    await page.evaluate(() => { const g = window.__game; g.debugCam = { x: -118, y: 2.2, z: 248, yaw: -0.4, pitch: 0.02 }; });
    await waitSim(page, 1);
    await page.screenshot({ path: `${out}/traffic2.png` });
    // movement check: do cars actually move?
    const before = await page.evaluate(() => window.__game.traffic.agents.map((a) => [a.v.id, a.v.x, a.v.z]));
    await waitSim(page, 10);
    res.moved = await page.evaluate((before) => {
      const m = new Map(before.map(([id, x, z]) => [id, [x, z]]));
      let moved = 0, total = 0;
      for (const a of window.__game.traffic.agents) { const b = m.get(a.v.id); if (!b) continue; total++; if (Math.hypot(a.v.x - b[0], a.v.z - b[1]) > 5) moved++; }
      return { moved, total, stats: window.__game.traffic.stats(), crashed: window.__game.vehicles.list.filter((v) => v.kind === 'crashed').length };
    }, before);
    res.peds = await page.evaluate(() => window.__game.npc.peds.slice(0, 8).map((p) => [p.mode, p.h.state, Math.round(p.x), Math.round(p.z)]));
  },

  // Run arbitrary JS (from the EVAL env var) inside the page after starting a new game.
  async eval(page, out, res) {
    await page.click('#titleMenu button[data-act="new"]');
    await wait(1000);
    res.eval = await page.evaluate(process.env.EVAL || '1');
    if (process.env.SHOT) { await wait(+process.env.SHOT); await page.screenshot({ path: `${out}/eval.png` }); }
  },

  async cars(page, out, res) {
    await page.click('#titleMenu button[data-act="new"]');
    await wait(1200);
    res.models = await page.evaluate(() => {
      const g = window.__game;
      const ids = ['pico', 'orion', 'marlin', 'atlas', 'rhino', 'volt', 'vanta', 'regent', 'kestrel', 'taxi', 'van', 'truck'];
      ids.forEach((id, i) => { const v = g.vehicles.spawn(id, { x: -680 + i * 9, z: 257, yaw: Math.PI / 2, kind: 'parked' }); v.lights = true; if (i % 3 === 0) v.spoiler = true; });
      g.debugCam = { x: -650, y: 3.2, z: 244, yaw: 0.35, pitch: 0.12 };
      g.env.setHour(15);
      return [...g.vehicles.renderer.meshes.values()].map((m) => m.userData.model.id + ':' + m.userData.tris);
    });
    await wait(2000);
    await page.screenshot({ path: `${out}/cars-day.png` });
    await page.evaluate(() => { const g = window.__game; g.debugCam = { x: -598, y: 2.4, z: 248, yaw: -0.5, pitch: 0.08 }; });
    await wait(1200);
    await page.screenshot({ path: `${out}/cars-day2.png` });
    await page.evaluate(() => { const g = window.__game; g.env.setHour(21.5); g.debugCam = { x: -640, y: 2.4, z: 246, yaw: 0.6, pitch: 0.05 }; });
    await wait(2000);
    await page.screenshot({ path: `${out}/cars-night.png` });
    // drive test
    await page.evaluate(() => { const g = window.__game; g.debugCam = null; g.env.setHour(10); const v = g.vehicles.list[0]; g.player.place(v.x + 2.5, v.z, 0); });
    await wait(300);
    await key(page, 'KeyF', 100);
    await wait(300);
    res.inCar = await page.evaluate(() => !!window.__game.player.vehicle);
    const t0 = await page.evaluate(() => { const v = window.__game.player.vehicle; return v ? [v.x, v.z, v.yaw] : null; });
    await holdSim(page, 'KeyW', 3);
    res.afterW = await page.evaluate(() => { const v = window.__game.player.vehicle; return v ? { x: v.x, z: v.z, speed: v.speed, gear: v.gear, rpm: v.rpm, dmg: v.damage } : null; });
    await page.screenshot({ path: `${out}/drive1.png` });
    await holdSim(page, ['KeyW', 'KeyD'], 1.5);
    res.afterTurn = await page.evaluate(() => { const v = window.__game.player.vehicle; return v ? { x: v.x, z: v.z, yaw: v.yaw, speed: v.speed } : null; });
    await holdSim(page, 'KeyS', 2.5);
    res.afterBrake = await page.evaluate(() => { const v = window.__game.player.vehicle; return v ? { speed: v.speed, signed: v.speedSigned, rev: v.reversing } : null; });
    await page.screenshot({ path: `${out}/drive2.png` });
    res.t0 = t0;
    await key(page, 'KeyF', 100);
    await wait(300);
    res.exited = await page.evaluate(() => !window.__game.player.vehicle);
  },
  async basic(page, out, res) {
    await page.click('#titleMenu button[data-act="new"]');
    await wait(2500);
    await page.screenshot({ path: `${out}/02-start.png` });
    res.player0 = await page.evaluate(() => { const p = window.__game.player; return [p.x, p.y, p.z]; });
    await holdSim(page, 'KeyW', 2);
    res.player1 = await page.evaluate(() => { const p = window.__game.player; return [p.x, p.y, p.z, p.human.state]; });
    await page.screenshot({ path: `${out}/03-walk.png` });
  },
  // Full gameplay flow: tutorial, car, map, pause/save/load, dealership, mod
  // shop, photo mode, missions, phone, multiplayer panel, corrupted save.
  async game(page, out, res) {
    const ev = (fn, arg) => page.evaluate(fn, arg);
    const shot = (n) => page.screenshot({ path: `${out}/${n}.png` });
    const step = async (name, fn) => { try { res[name] = await fn(); } catch (e) { res[name] = 'EXC ' + e.message; } };
    await page.click('#titleMenu button[data-act="new"]');
    await waitSim(page, 3.5);
    // a new game opens with story chapter 1; the tutorial stays available from the phone
    await step('storyAutoStart', () => ev(() => { const m = window.__game.missions.cur; return m && m.kind + ' | ' + m.title; }));
    await ev(() => { const g = window.__game; g.missions.abort(true); g.story.dialog.close(); g.missions.start('tutorial'); });
    await waitSim(page, 0.5);
    await step('tutorialStart', () => ev(() => { const m = window.__game.missions.cur; return m && m.kind + ' | ' + m.obj; }));
    // step 1: walk to garage (teleport)
    await ev(() => { const g = window.__game, gp = g.city.pois.garage; g.player.place(gp.x + 5, gp.z - 4, 0); });
    await waitSim(page, 0.6);
    await step('tutorialStep2', () => ev(() => window.__game.missions.cur?.obj));
    // step 2: enter own car
    await ev(() => { const g = window.__game, v = g.places.activeVehicle(); g.player.place(v.x + 2.6, v.z, 0); });
    await waitSim(page, 0.3);
    await step('enterPrompt', () => ev(() => document.getElementById('promptText').textContent));
    await key(page, 'KeyF', 150);
    await waitSim(page, 1.2);
    await step('inCar', () => ev(() => !!window.__game.player.vehicle));
    await holdSim(page, 'KeyW', 2.5);
    await step('speedKmh', () => ev(() => Math.round((window.__game.player.vehicle?.speed || 0) * 3.6)));
    await shot('g01-driving');
    // step 3: arrive at café
    const money0 = await ev(() => window.__game.state.money);
    await ev(() => { const g = window.__game, c = g.city.pois.cafe, v = g.player.vehicle; const e = g.net.nearestEdge(c.x, c.z, 80); v.setKinematic(e.x, e.z, Math.atan2(e.dx, e.dz), 0, 0.016, g); v.vx = 0; v.vz = 0; });
    await waitSim(page, 1.0);
    await step('tutorialDone', () => ev(() => ({ done: window.__game.state.tutorialDone, cur: window.__game.missions.cur?.kind || null, money: window.__game.state.money })));
    res.tutorialMoney = (res.tutorialDone?.money || 0) - money0;
    await shot('g02-tutorial-done');
    // map
    await key(page, 'KeyM', 120); await wait(1500);
    await step('mapOpen', () => ev(() => window.__game.ui.mapOpen));
    await shot('g03-map');
    await key(page, 'Escape', 120); await wait(500);
    await step('mapClosed', () => ev(() => !window.__game.ui.mapOpen && !window.__game.paused));
    // pause + save to slot 1
    await key(page, 'Escape', 120); await wait(700);
    await step('paused', () => ev(() => window.__game.paused && window.__game.ui.panelOpen));
    await shot('g04-pause');
    await page.click('#panelBody button[data-a="save"]'); await wait(500);
    await shot('g05-saveslots');
    await page.click('#panelBody [data-slot="1"]'); await wait(500);
    await step('slots', () => ev(() => window.__game.saves.listSlots().map((s) => s.id + ':' + (s.info ? 'ok' : '-'))));
    // close panels and resume
    await ev(() => { const u = window.__game.ui; u.panelOnClose = null; u.closePanel(); window.__game.paused = false; });
    await waitSim(page, 0.3);
    // modify and load back
    await ev(() => { window.__game.state.money = 1; });
    await step('loadOk', () => ev(() => window.__game.saves.load('1')));
    await waitSim(page, 0.5);
    await step('moneyAfterLoad', () => ev(() => window.__game.state.money));
    await step('inCarAfterLoad', () => ev(() => !!window.__game.player.vehicle));
    // mod shop (needs to be in car)
    await ev(() => { const g = window.__game; if (!g.player.vehicle) { const v = g.places.activeVehicle(); g.player.place(v.x + 2.5, v.z, 0); g.vehicles.enter(v); } g.state.money = 200000; g.places.openModShop(); });
    await wait(600);
    await shot('g06-modshop');
    await page.click('#panelBody [data-paint]:nth-child(3)'); await wait(300);
    await page.click('#panelBody [data-a="spoiler"]'); await wait(300);
    await page.click('#panelBody [data-up="engine"]'); await wait(300);
    await step('modResult', () => ev(() => { const g = window.__game, c = g.progress.ownedCar(g.state.activeCar); return { color: c.color, spoiler: c.spoiler, engine: c.upgrades.engine, money: g.state.money }; }));
    await ev(() => window.__game.ui.closePanel());
    // dealership on foot
    await ev(() => { const g = window.__game; g.vehicles.exit(); const d = g.city.pois.dealership; g.player.place(d.x, d.z, 0); g.state.level = 9; });
    await waitSim(page, 0.4);
    await step('dealerPrompt', () => ev(() => document.getElementById('promptText').textContent));
    await key(page, 'KeyE', 120); await wait(800);
    await step('dealerOpen', () => ev(() => document.getElementById('panelTitle').textContent));
    await shot('g07-dealer');
    await page.click('#panelBody [data-buy="kestrel"]'); await wait(800);
    await step('bought', () => ev(() => { const g = window.__game; return { cars: g.state.cars.map((c) => c.model), active: g.progress.ownedCar(g.state.activeCar)?.model, spawned: !!g.places.activeVehicle() }; }));
    await ev(() => { const u = window.__game.ui; u.panelOnClose = null; u.closePanel(); });
    // garage panel
    await ev(() => window.__game.places.openGarage()); await wait(500);
    await shot('g08-garage');
    await ev(() => window.__game.ui.closePanel());
    // photo mode
    await ev(() => { const g = window.__game, l = g.city.pois.cafe; g.player.place(l.x - 30, l.z, Math.PI / 2); });
    await waitSim(page, 0.3);
    await key(page, 'KeyP', 120); await waitSim(page, 0.4);
    await step('photoOn', () => ev(() => window.__game.photo.on));
    await key(page, 'KeyK', 120); await waitSim(page, 0.5);
    await shot('g09-photo');
    await step('photos', () => ev(() => window.__game.state.stats.photos + ' thumbs:' + window.__game.state.photos.length));
    await key(page, 'Escape', 120); await waitSim(page, 0.4);
    await step('photoOffNotPaused', () => ev(() => !window.__game.photo.on && !window.__game.paused));
    // phone
    await key(page, 'KeyG', 120); await wait(600);
    await shot('g10-phone');
    await step('phoneOpen', () => ev(() => window.__game.ui.panelOpen));
    await ev(() => window.__game.ui.closePanel());
    // taxi mission
    await step('taxi', async () => { await ev(() => window.__game.missions.start('taxi')); await waitSim(page, 1.5); return ev(() => { const m = window.__game.missions.cur; return m && m.kind + ' | ' + m.obj + ' | inCar ' + !!window.__game.player.vehicle; }); });
    await shot('g11-taxi');
    await ev(() => window.__game.missions.abort());
    // delivery
    await step('delivery', async () => { await ev(() => window.__game.missions.start('delivery')); await waitSim(page, 1); return ev(() => { const m = window.__game.missions.cur; return m && m.kind + ' | ' + m.obj; }); });
    await ev(() => window.__game.missions.abort());
    // race vs AI
    await step('race', async () => {
      await ev(() => { const g = window.__game; if (!g.player.vehicle) { const v = g.places.activeVehicle(); g.player.place(v.x + 2.5, v.z, 0); g.vehicles.enter(v); } g.missions.offer('race'); });
      await wait(600);
      await shot('g12-raceoffer');
      await page.click('#panelBody [data-race="0"]');
      await waitSim(page, 6);
      return ev(() => { const g = window.__game, m = g.missions.cur; return m && m.kind + ' | ' + m.obj + ' | racers ' + g.vehicles.list.filter((v) => v.kind === 'ai').length; });
    });
    await holdSim(page, 'KeyW', 3);
    await shot('g13-race');
    await step('raceAiMoving', () => ev(() => window.__game.vehicles.list.filter((v) => v.kind === 'ai').map((v) => Math.round(v.speed * 3.6))));
    await ev(() => window.__game.missions.abort());
    // tour / safe / photo missions start
    for (const k of ['tour', 'safe', 'photo']) {
      await step('m_' + k, async () => { await ev((k) => { window.__game.state.level = 9; window.__game.missions.start(k); }, k); await waitSim(page, 0.6); return ev(() => { const m = window.__game.missions.cur; return m ? m.kind + ' | ' + m.obj : null; }); });
      await ev(() => window.__game.missions.abort());
    }
    // multiplayer panel
    await ev(() => window.__game.ui.openMultiplayer(false)); await wait(600);
    await shot('g14-multi');
    await step('multiPanel', () => ev(() => document.getElementById('panelBody').textContent.slice(0, 160)));
    await ev(() => window.__game.ui.closePanel());
    // night + rain HUD
    await ev(() => { const g = window.__game; g.env.setHour(21.5); g.env.setWeather('rain', true); });
    await waitSim(page, 1);
    await shot('g15-night-rain');
    // corrupted save handling
    await step('corrupt', () => ev(() => {
      const g = window.__game;
      g.saves.save('2');
      localStorage.setItem('horizon.save.2', '{"sum":1,"data":{broken');
      const r = g.saves.read('2');
      localStorage.setItem('horizon.save.3', 'garbage');
      localStorage.removeItem('horizon.save.3.bak');
      const r3 = g.saves.read('3');
      return { slot2Recovered: !!r, slot3: r3 === null ? 'null' : typeof r3 };
    }));
    await step('audioState', () => ev(() => { const a = window.__game.audio; return { ctx: a.ctx ? a.ctx.state : 'none', ok: !a.failed }; }));
    // ground surfaces must face up (a flipped road was invisible from above)
    await step('downFacing', async () => { const r = {}; await (await import('./debug/probe5.mjs')).default(page, out, r); return { road: r.down.road[0], nat: r.down.nat[0], mark: r.down.mark[0] }; });
  },
  async lightdiag(page, out, res) { await (await import('./debug/light-diag.mjs')).default(page, out, res); },
  async probe(page, out, res) { await (await import('./debug/probe.mjs')).default(page, out, res); },
  async probe2(page, out, res) { await (await import('./debug/probe2.mjs')).default(page, out, res); },
  async probe3(page, out, res) { await (await import('./debug/probe3.mjs')).default(page, out, res); },
  async probe4(page, out, res) { await (await import('./debug/probe4.mjs')).default(page, out, res); },
  async probe5(page, out, res) { await (await import('./debug/probe5.mjs')).default(page, out, res); },
  async storypoints(page, out, res) { await (await import('./debug/storypoints.mjs')).default(page, out, res); },
  async portspots(page, out, res) { await (await import('./debug/portspots.mjs')).default(page, out, res); },
  async groundline(page, out, res) { await (await import('./debug/groundline.mjs')).default(page, out, res); },
  async spots(page, out, res) { await (await import('./debug/spots.mjs')).default(page, out, res); },
  async actorprobe(page, out, res) { await (await import('./debug/actorprobe.mjs')).default(page, out, res); },
  async nantest(page, out, res) { await (await import('./debug/nantest.mjs')).default(page, out, res); },
  async nanfind(page, out, res) { await (await import('./debug/nanfind.mjs')).default(page, out, res); },
  async stunt(page, out, res) { await (await import('./debug/stunt.mjs')).default(page, out, res); },
  async bike(page, out, res) { await (await import('./debug/bike.mjs')).default(page, out, res); },
  async chute(page, out, res) { await (await import('./debug/chute.mjs')).default(page, out, res); },
  async extras(page, out, res) { await (await import('./debug/extras.mjs')).default(page, out, res); },
  async heists(page, out, res) { await (await import('./debug/heists.mjs')).default(page, out, res); },
  async gangs(page, out, res) { await (await import('./debug/gangs.mjs')).default(page, out, res); },
  async audio(page, out, res) { await (await import('./debug/audio.mjs')).default(page, out, res); },
  async credits(page, out, res) { await (await import('./debug/credits.mjs')).default(page, out, res); },
  async fight(page, out, res) { await (await import('./debug/fight.mjs')).default(page, out, res); },
  async guardprobe(page, out, res) { await (await import('./debug/guardprobe.mjs')).default(page, out, res); },
  async heli(page, out, res) { await (await import('./debug/heli.mjs')).default(page, out, res); },
  async race(page, out, res) { await (await import('./debug/race.mjs')).default(page, out, res); },
  // Realistic people: wait for the skinned bodies, then photograph a busy sidewalk and the beach.
  async people(page, out, res) {
    await page.click('#titleMenu button[data-act="new"]');
    await page.evaluate(() => { const g = window.__game; g.missions?.cancel?.(); g.player.place(905, -150, Math.PI); g.env.setHour(15); g.env.setWeather('clear', true); g.env.autoWeather = false; });
    for (let i = 0; i < 120; i++) { await wait(500); const n = await page.evaluate(() => window.__game.avatars.loaded); if (n >= 14) break; }
    await waitSim(page, 6);
    await page.evaluate(() => { const g = window.__game; g.missions.abort(true); if (g.story.dialog.open_) g.story.dialog.close(); });
    // frame the pedestrian closest to the player from 5 m away at eye height
    const near = await page.evaluate(() => {
      const g = window.__game, P = g.player; let best = null, bd = 1e9;
      for (const p of g.npc.peds) { const h = p.h || p; const d = Math.hypot(h.x - P.x, h.z - P.z); if (d < bd && d > 3) { bd = d; best = h; } }
      if (!best) return null;
      const yaw = best.yaw + Math.PI; // stand in front of them, looking back at them
      return [best.x - Math.sin(yaw) * 5, (best.y || 0) + 1.6, best.z - Math.cos(yaw) * 5, yaw, 0.05];
    });
    const shots = process.env.SHOTS ? JSON.parse(process.env.SHOTS) : [
      ['player', null],
      ...(near ? [['ped', near]] : []),
      ['street', [904, 1.7, -140, Math.PI, 0.06]],
      ['beach', [985, 3.0, -170, Math.PI * 0.5, 0.18]],
    ];
    for (const [name, cam] of shots) {
      await page.evaluate((cam) => {
        const g = window.__game;
        g.debugCam = cam ? { x: cam[0], y: cam[1], z: cam[2], yaw: cam[3], pitch: cam[4] } : null;
        document.getElementById('hud').style.display = 'none';
        g.ui.subtitle(''); document.getElementById('subtitle').hidden = true;
      }, cam);
      await waitSim(page, 1.5);
      await page.screenshot({ path: `${out}/people-${name}.png` });
    }
    res.people = await page.evaluate(() => { const g = window.__game; return { loaded: g.avatars.loaded, failed: g.avatars.failed, active: g.people.active, bodies: g.people.count, peds: g.npc.stats(), fps: Math.round(g.fps), calls: g.renderer.info.render.calls }; });
  },

  // Street action: weapons, aiming, shooting, wanted level, police, carjacking, busted.
  async crime(page, out, res) {
    await page.click('#titleMenu button[data-act="new"]');
    await page.evaluate(() => { const g = window.__game; g.missions?.cancel?.(); g.player.place(-195, -135, 0); g.env.setHour(14); g.env.setWeather('clear', true); g.env.autoWeather = false; });
    for (let i = 0; i < 120; i++) { await wait(500); const n = await page.evaluate(() => window.__game.avatars.loaded); if (n >= 10) break; }
    const r = {};
    // weapons and aiming
    r.give = await page.evaluate(() => { const c = window.__game.crime; c.give('pistol', 60); c.give('rifle', 90); c.selectWeapon('pistol'); return { w: c.weapon, mag: c.mag.pistol, ammo: c.S.ammo.pistol }; });
    await page.keyboard.down('KeyC');
    await waitSim(page, 1.2);
    await page.screenshot({ path: `${out}/crime-aim.png` });
    for (let i = 0; i < 4; i++) { await key(page, 'KeyX', 120); await waitSim(page, 0.35); }
    await page.keyboard.up('KeyC');
    r.afterShots = await page.evaluate(() => { const c = window.__game.crime; return { mag: c.mag.pistol, level: c.level, reports: c.reportQ.length, tracers: c.tr.length, aim: !!window.__game.player.human.aim }; });
    // rifle look
    await page.keyboard.press('Digit6');
    await page.keyboard.down('KeyC'); await waitSim(page, 0.8);
    await page.screenshot({ path: `${out}/crime-rifle.png` });
    await page.keyboard.up('KeyC');
    // wanted: force 2 stars and let police arrive
    await page.evaluate(() => { const c = window.__game.crime; c.raise('shootPed', 2); });
    await waitSim(page, 10);
    r.wanted = await page.evaluate(() => window.__game.crime.stats());
    await page.screenshot({ path: `${out}/crime-wanted.png` });
    await waitSim(page, 12);
    r.wanted2 = await page.evaluate(() => { const c = window.__game.crime; return { ...c.stats(), seen: c.seen, units: c.units.map((u) => ({ mode: u.mode, d: Math.round(Math.hypot(u.v.x - window.__game.player.x, u.v.z - window.__game.player.z)), sp: Math.round(u.v.speed) })) }; });
    await page.screenshot({ path: `${out}/crime-police.png` });
    // carjack: put a traffic car next to the player
    r.jack = await page.evaluate(() => {
      const g = window.__game, c = g.crime; c.clearWanted(true);
      for (const u of c.units.slice()) c.despawnUnit(u); c.cops.length = 0;
      const a = g.traffic.agents.find((q) => q.v.model.id !== 'police');
      if (!a) return { err: 'no traffic' };
      const v = a.v; a.speed = 0;
      g.player.place(v.x + Math.cos(v.yaw) * 2.2, v.z - Math.sin(v.yaw) * 2.2, 0);
      return { car: v.model.id, kind: v.kind };
    });
    await key(page, 'KeyF', 150);
    await waitSim(page, 1.5);
    r.jack2 = await page.evaluate(() => { const g = window.__game; return { inCar: !!g.player.vehicle, kind: g.player.vehicle?.kind, peds: g.npc.peds.length }; });
    await page.screenshot({ path: `${out}/crime-jack.png` });
    // busted: one star, stop, a cop walks up
    r.bust = await page.evaluate(() => {
      const g = window.__game, c = g.crime;
      if (g.player.vehicle) g.vehicles.exit();
      c.raise('assault', 1);
      return c.level;
    });
    await waitSim(page, 25);
    r.bust2 = await page.evaluate(() => { const c = window.__game.crime; return { level: c.level, end: c.endKind, cops: c.cops.length, units: c.units.map((u) => u.mode) }; });
    await page.screenshot({ path: `${out}/crime-bust.png` });
    // explosion
    r.boom = await page.evaluate(() => { const g = window.__game, c = g.crime; const v = g.vehicles.list.find((q) => q.kind === 'parked' || q.kind === 'traffic'); if (!v) return 'none'; c.damageCar(v, 2); return v.model.id; });
    await waitSim(page, 7);
    r.boom2 = await page.evaluate(() => { const g = window.__game; return { burnt: g.vehicles.list.filter((v) => v.burnt).length, fires: g.crime.fires.length, health: g.crime.S.health }; });
    res.crime = r;
  },

  // Story chapter 1 end to end (teleporting between objectives).
  async story(page, out, res) {
    await page.click('#titleMenu button[data-act="new"]');
    await page.evaluate(() => { const g = window.__game; g.env.setHour(16); g.env.setWeather('clear', true); g.env.autoWeather = false; });
    for (let i = 0; i < 120; i++) { await wait(500); const n = await page.evaluate(() => window.__game.avatars.loaded); if (n >= 20) break; }
    const r = {};
    const obj = () => page.evaluate(() => { const m = window.__game.missions.cur; return m ? { kind: m.kind, title: m.title, obj: m.obj } : null; });
    const space = async (n) => { for (let i = 0; i < n; i++) { await page.keyboard.press('Space'); await wait(250); await page.keyboard.press('Space'); await wait(250); } };
    // a new game opens straight into chapter 1
    for (let i = 0; i < 30; i++) { await wait(500); if (await page.evaluate(() => window.__game.missions.cur?.kind)) break; }
    await waitSim(page, 1.5);
    r.start = await obj();
    await page.screenshot({ path: `${out}/story-1-phone.png` });
    await space(4);
    r.afterCall = await obj();
    await page.evaluate(() => { const g = window.__game, q = g.city.pois.modShop; g.player.place(q.x, q.z - 1, 0); });
    await waitSim(page, 2.5);
    await page.screenshot({ path: `${out}/story-2-garage.png` });
    r.garage = await obj();
    await space(9);
    await waitSim(page, 1);
    r.car = await obj();
    r.enter = await page.evaluate(() => { const g = window.__game, v = g.story.ctx?.cars?.cust; if (!v) return 'no car'; g.vehicles.enter(v); return v.model.id; });
    await waitSim(page, 1);
    r.deliver = await obj();
    await page.evaluate(() => { const g = window.__game, v = g.player.vehicle, p = g.story.where({ road: [925, -110] }); v.x = p.x; v.z = p.z + 3; v.y = g.ground.at(v.x, v.z, 999); v.vx = v.vz = 0; });
    await waitSim(page, 2);
    r.arrived = await obj();
    await key(page, 'KeyF', 150);
    await waitSim(page, 2.5);
    await page.screenshot({ path: `${out}/story-3-lena.png` });
    r.lena = await obj();
    await space(4);
    await waitSim(page, 2);
    r.done = await page.evaluate(() => ({ story: window.__game.state.story, cur: !!window.__game.missions.cur, money: window.__game.state.money }));
    await page.screenshot({ path: `${out}/story-4-done.png` });
    // the police chase test, on foot in the street
    await page.evaluate(() => { const g = window.__game; g.crime.raise('shootPed', 2); });
    await waitSim(page, 14);
    r.chase = await page.evaluate(() => { const g = window.__game, c = g.crime; return { ...c.stats(), seen: c.seen, heat: Math.round(c.heat), units: c.units.map((u) => ({ mode: u.mode, d: Math.round(Math.hypot(u.v.x - g.player.x, u.v.z - g.player.z)), sp: Math.round(u.v.speed) })) }; });
    await page.screenshot({ path: `${out}/story-5-chase.png` });
    await waitSim(page, 10);
    r.chase2 = await page.evaluate(() => { const g = window.__game, c = g.crime; return { level: c.level, end: c.endKind, cops: c.cops.length, hp: c.S.health, units: c.units.map((u) => ({ mode: u.mode, d: Math.round(Math.hypot(u.v.x - g.player.x, u.v.z - g.player.z)) })) }; });
    await page.screenshot({ path: `${out}/story-6-cops.png` });
    res.story = r;
  },


  // Plays chapters 2-7 with a bot: it advances dialogue, teleports to goals,
  // holds E, trails the cars it must follow and clears the wanted level.
  async storyall(page, out, res) {
    await page.click('#titleMenu button[data-act="new"]');
    await page.evaluate(() => { const g = window.__game; g.env.setHour(15); g.env.setWeather('clear', true); g.env.autoWeather = false; });
    for (let i = 0; i < 60; i++) { await wait(500); if (await page.evaluate(() => window.__game.missions.cur?.kind)) break; }
    await page.evaluate(() => {
      const g = window.__game; g.missions.abort(true);
      window.__fails = [];
      const f = g.missions.fail.bind(g.missions);
      g.missions.fail = (r) => { window.__fails.push({ r, ch: g.story.ctx?.ch, i: g.story.ctx?.i, type: g.story.ctx?.type }); f(r); };
      g.crime.S.health = 1;
    });
    const only = process.env.CH ? process.env.CH.split(',').map(Number) : [1, 2, 3, 4, 5, 6];
    const report = [];
    for (const ch of only) {
      const t0 = Date.now();
      await page.evaluate((ch) => {
        const g = window.__game, S = g.story, st = S.startOf(ch);
        if (g.player.vehicle) g.vehicles.exit();
        g.crime.clearWanted(true); g.crime.S.health = 1;
        g.player.place(st.x, st.z + 2, 0);
        window.__fails.length = 0;
        g.missions.start('story', { ch });
      }, ch);
      const seen = new Set(), trace = [];
      let holding = false, last = '', r = null;
      while (Date.now() - t0 < +(process.env.CHT || 420000)) {
        await wait(300);
        r = await page.evaluate(() => {
          const g = window.__game, S = g.story, ctx = S.ctx, m = g.missions.cur, P = g.player;
          if (!m || m.kind !== 'story' || !ctx) g.noRender = false;
          if (!m || m.kind !== 'story' || !ctx) return { over: true, fails: window.__fails.slice(), done: g.state.story.done.slice(), money: g.state.money };
          const t = ctx.type, def = ctx.C.steps[ctx.i] || [];
          const tp = (x, z, yaw = 0) => { const v = P.vehicle; if (v) { v.x = x; v.z = z; v.y = g.ground.at(x, z, 999); v.vx = v.vz = 0; v.speed = 0; v.yaw = yaw; if (v.body) { v.body.vx = 0; } } else P.place(x, z, yaw); };
          const getIn = (v) => { if (!v) return; if (P.vehicle === v) return; if (P.vehicle) { g.vehicles.exit(); return; } P.place(v.x + 2.6, v.z, 0); g.vehicles.enter(v); };
          let act = '', info = '';
          g.noRender = t === 'follow';
          switch (t) {
            case 'say': if (S.dialog.open_) S.dialog.advance(); break;
            case 'goto': { const p = S.where(def[1]); if (def[4]?.foot && P.vehicle) g.vehicles.exit(); tp(p.x + 1.5, p.z + 1.5); break; }
            case 'enter': getIn(ctx.cars[def[1]]); break;
            case 'enterAny': getIn(ctx.cars.ride || Object.entries(ctx.cars).find(([k]) => k !== 'jetcar' && k !== 'limo')?.[1]); break;
            case 'exit': if (P.vehicle) g.vehicles.exit(); break;
            case 'deliver': { const v = ctx.cars[def[1]]; if (P.vehicle !== v) getIn(v); else { const p = S.where(def[2]); tp(p.x + 1, p.z + 1); } info = 'dmg ' + (v ? v.damage.toFixed(2) : '-'); break; }
            case 'lose': g.crime.clearWanted(true); break;
            case 'hold': { const p = S.where(def[1]); if (P.vehicle) g.vehicles.exit(); else if (Math.hypot(P.x - p.x, P.z - p.z) > 2) P.place(p.x + 1, p.z + 1, 0); act = 'holdE'; info = 'prog ' + (m.progress || 0).toFixed(2); break; }
            case 'follow': {
              const v = ctx.cars[def[1]], o = def[3], dest = S.where(def[2]);
              if (v) {
                const back = o.tail ? 40 : 28, fx = Math.sin(v.yaw), fz = Math.cos(v.yaw);
                if (!P.vehicle) getIn(ctx.cars.ride);
                else tp(v.x - fx * back, v.z - fz * back, v.yaw);
                const f = P.vehicle || P; info = `sp ${v.speed.toFixed(1)} left ${Math.round(Math.hypot(v.x - dest.x, v.z - dest.z))} d ${Math.round(Math.hypot(v.x - f.x, v.z - f.z))} at ${Math.round(v.x)},${Math.round(v.z)} st ${v.ctrl.steer.toFixed(2)} th ${v.ctrl.throttle.toFixed(2)} br ${v.ctrl.brake.toFixed(2)}`;
              }
              break;
            }
          }
          return { ch: ctx.ch, i: ctx.i, type: t, obj: m.obj, act, info, wanted: g.crime.level, hp: Math.round(g.crime.S.health), t: Math.round(g.time) };
        });
        if (r.over) break;
        if ((r.act === 'holdE') !== holding) { holding = !holding; if (holding) await page.keyboard.down('KeyE'); else await page.keyboard.up('KeyE'); }
        const k = r.i + ':' + r.type;
        if (k !== last) { trace.push(`${r.i} ${r.type} | ${r.obj} | w${r.wanted} hp${r.hp} t${r.t}`); last = k; }
        else if (r.type === 'follow' && trace.length && !trace[trace.length - 1].includes(r.info) && Math.random() < 0.15) trace.push('   ' + r.info);
        if (!seen.has(r.type) && (r.type === 'say' || r.type === 'follow' || r.type === 'hold')) { seen.add(r.type); await wait(r.type === 'say' ? 900 : 0); await page.screenshot({ path: `${out}/ch${ch + 1}-${r.type}.png` }); }
      }
      if (holding) await page.keyboard.up('KeyE');
      report.push({ ch: ch + 1, secs: Math.round((Date.now() - t0) / 1000), result: r?.over ? r : { timeout: true, at: r }, trace });
      console.log(JSON.stringify(report[report.length - 1]));
      await page.evaluate(() => window.__game.missions.abort(true));
    }
    res.storyall = report;
  },


  // Busted and wasted: end screens, respawn at a station or hospital, costs.
  async endstates(page, out, res) {
    await page.click('#titleMenu button[data-act="new"]');
    for (let i = 0; i < 60; i++) { await wait(500); if (await page.evaluate(() => window.__game.missions.cur?.kind)) break; }
    const r = {};
    r.before = await page.evaluate(() => { const g = window.__game; g.state.money = 10000; g.crime.give('pistol', 60); g.crime.raise('shootPed', 3); return { money: g.state.money, level: g.crime.level, mission: g.missions.cur?.kind, x: Math.round(g.player.x), z: Math.round(g.player.z) }; });
    await page.evaluate(() => window.__game.crime.end('busted'));
    await wait(1500);
    await page.screenshot({ path: `${out}/busted.png` });
    r.bustedScreen = await page.evaluate(() => ({ kind: window.__game.crime.endKind, title: document.getElementById('endTitle').textContent, mission: window.__game.missions.cur?.kind || null }));
    for (let i = 0; i < 160; i++) { await wait(500); if (!(await page.evaluate(() => window.__game.crime.endKind))) break; }
    await wait(800);
    await page.screenshot({ path: `${out}/released.png` });
    r.afterBusted = await page.evaluate(() => { const g = window.__game; return { money: g.state.money, level: g.crime.level, ammo: g.crime.S.ammo.pistol, hp: g.crime.S.health, ts: g.timeScale, x: Math.round(g.player.x), z: Math.round(g.player.z), input: g.input.enabled }; });
    await page.evaluate(() => { const g = window.__game; g.crime.S.health = 0.05; g.crime.end('wasted'); });
    await wait(1500);
    await page.screenshot({ path: `${out}/wasted.png` });
    for (let i = 0; i < 160; i++) { await wait(500); if (!(await page.evaluate(() => window.__game.crime.endKind))) break; }
    await wait(800);
    r.afterWasted = await page.evaluate(() => { const g = window.__game; return { money: g.state.money, hp: g.crime.S.health, armor: g.crime.S.armor, ts: g.timeScale, x: Math.round(g.player.x), z: Math.round(g.player.z) }; });
    // controls still work after respawn
    const p0 = await page.evaluate(() => [window.__game.player.x, window.__game.player.z]);
    await page.keyboard.down('KeyW'); await waitSim(page, 1.2); await page.keyboard.up('KeyW');
    r.walk = await page.evaluate((p0) => Math.round(Math.hypot(window.__game.player.x - p0[0], window.__game.player.z - p0[1]) * 10) / 10, p0);
    res.endstates = r;
  },


  // Third-person gameplay shots: on foot in a busy street, driving the coast, driving at night.
  async gameplay(page, out, res) {
    await page.click('#titleMenu button[data-act="new"]');
    for (let i = 0; i < 120; i++) { await wait(500); const n = await page.evaluate(() => window.__game.avatars.loaded); if (n >= 24) break; }
    await page.evaluate(() => { const g = window.__game; g.missions.abort(true); if (g.story.dialog.open_) g.story.dialog.close(); g.env.setWeather('clear', true); g.env.autoWeather = false; });
    const shot = async (name, setup, sim = 3) => {
      await page.evaluate(setup);
      await waitSim(page, sim);
      await page.screenshot({ path: `${out}/gp-${name}.png` });
    };
    await shot('foot', () => { const g = window.__game; g.env.setHour(10.5); g.player.place(905, 40, Math.PI); g.camRig.yaw = Math.PI; });
    await page.keyboard.down('KeyW'); await waitSim(page, 1.5); await page.screenshot({ path: `${out}/gp-walk.png` }); await page.keyboard.up('KeyW');
    await shot('drive', () => {
      const g = window.__game; g.env.setHour(16.5);
      const v = g.vehicles.spawn('vanta', { x: 937, z: -300, yaw: 0, kind: 'parked', color: '#b0122a' });
      g.player.place(939.5, -300, 0); g.vehicles.enter(v);
    }, 2);
    await page.keyboard.down('KeyW'); await waitSim(page, 4); await page.screenshot({ path: `${out}/gp-drive.png` }); await page.keyboard.up('KeyW');
    await shot('night', () => { const g = window.__game; g.env.setHour(21.5); }, 2);
    await page.keyboard.down('KeyW'); await waitSim(page, 3); await page.screenshot({ path: `${out}/gp-nightdrive.png` }); await page.keyboard.up('KeyW');
    res.gameplay = await page.evaluate(() => ({ fps: window.__game.fps, v: window.__game.player.vehicle?.speed }));
  },

  // A/B the post-processing passes on one view (debugging washed-out images).
  async postab(page, out, res) {
    await page.click('#titleMenu button[data-act="new"]');
    await wait(1500);
    const cams = JSON.parse(process.env.CAMS || '[[905, 1.8, -150, 3.14159, 0.03, 15]]');
    for (const [ci, cam] of cams.entries()) {
    const variants = JSON.parse(process.env.VARIANTS || '{"none":{"ao":0,"bloom":false,"grade":false},"ao":{"ao":2,"bloom":false,"grade":false},"bloom":{"ao":0,"bloom":true,"grade":false},"grade":{"ao":0,"bloom":false,"grade":true}}');
    for (const [k, v] of Object.entries(variants)) {
      await page.evaluate(([cam, v]) => {
        const g = window.__game;
        g.debugCam = { x: cam[0], y: cam[1], z: cam[2], yaw: cam[3], pitch: cam[4] };
        g.env.setHour(cam[5]); g.env.setWeather('clear', true); g.env.autoWeather = false;
        document.getElementById('hud').style.display = 'none';
        if (v.exposure) g.renderer.toneMappingExposure = v.exposure;
        if (v.sun) g.env.sunScale = v.sun;
        if (v.env) g.env.envScale = v.env;
        if (v.hemi) g.env.hemi.visible = v.hemi > 0;
        Object.assign(g.q, v); g.setupPost();
      }, [cam, v]);
      await wait(2500);
      await page.screenshot({ path: `${out}/post-${ci}-${k}.png` });
    }
    }
  },

  async foliage(page, out, res) {
    await page.click('#titleMenu button[data-act="new"]');
    await wait(4000);
    await page.evaluate(() => { const g = window.__game; g.missions.abort(true); g.story.dialog.close(); g.ui.closePanel(); g.paused = false; });
    const near = (type, x, z) => page.evaluate(([type, x, z]) => {
      const L = window.__game.props.types[type]?.list || [];
      let best = null, bd = 1e18;
      for (const p of L) { const d = (p.x - x) ** 2 + (p.z - z) ** 2; if (d < bd) { bd = d; best = p; } }
      return best && { x: best.x, y: best.y, z: best.z, s: best.s };
    }, [type, x, z]);
    const home = await page.evaluate(() => { const p = window.__game.city.pois.home; return { x: p.x, z: p.z }; });
    const shots = [];
    for (const [type, x, z, dist, h, hour] of [['tree', home.x, home.z, 13, 3, 11], ['palm', 905, 80, 16, 3, 15], ['pine', -900, 900, 16, 4, 12], ['bush', home.x, home.z, 6, 1.6, 12], ['tree', home.x + 60, home.z, 35, 8, 17]]) {
      const p = await near(type, x, z);
      if (!p) continue;
      shots.push([type + '-' + shots.length, p.x - dist * 0.7, p.y + h, p.z - dist * 0.7, Math.PI / 4, 0.02, hour]);
    }
    for (const [name, x, y, z, yaw, pitch, hour] of shots) {
      await page.evaluate(([x, y, z, yaw, pitch, hour]) => {
        const g = window.__game;
        g.debugCam = { x, y, z, yaw, pitch };
        g.env.setHour(hour); g.env.setWeather('clear', true); g.env.autoWeather = false;
        document.getElementById('hud').style.display = 'none';
      }, [x, y, z, yaw, pitch, hour]);
      await wait(3500);
      await page.screenshot({ path: `${out}/fol-${name}.png` });
    }
    res.shots = shots;
  },
  async chase(page, out, res) {
    await page.click('#titleMenu button[data-act="new"]');
    await waitSim(page, 3.5);
    await page.evaluate(() => { const g = window.__game; g.missions.abort(true); g.story.dialog.close(); g.env.setHour(15); g.env.setWeather('clear', true); g.env.autoWeather = false; });
    const r = {};
    const units = () => page.evaluate(() => { const g = window.__game, c = g.crime; return { level: c.level, end: c.endKind, cops: c.cops.length, hp: Math.round(c.S.health * 100), units: c.units.map((u) => ({ mode: u.mode, d: Math.round(Math.hypot(u.v.x - g.player.x, u.v.z - g.player.z)) })) }; });
    // drive-by: in the player's car with a pistol, hold right then left mouse
    r.driveBy = await page.evaluate(() => { const g = window.__game, v = g.places.activeVehicle(); g.vehicles.enter(v); g.crime.give('pistol', 60); g.crime.S.cur = 'pistol'; g.crime.autoReload('pistol'); return { inCar: !!g.player.vehicle, mag: g.crime.mag.pistol }; });
    await waitSim(page, 1);
    const box = await page.evaluate(() => { const r = document.querySelector('canvas').getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; });
    await page.mouse.move(box.x, box.y);
    await page.mouse.down({ button: 'right' });
    await waitSim(page, 0.6);
    for (let i = 0; i < 3; i++) { await page.mouse.down({ button: 'left' }); await waitSim(page, 0.3); await page.mouse.up({ button: 'left' }); await waitSim(page, 0.3); }
    await page.screenshot({ path: `${out}/chase-1-driveby.png` });
    r.driveBy2 = await page.evaluate(() => { const g = window.__game; return { aim: g.crime.driveBy, mag: g.crime.mag.pistol, cross: !document.getElementById('crosshair').hidden }; });
    await page.mouse.up({ button: 'right' });
    await page.evaluate(() => { const g = window.__game; g.vehicles.exit?.(); g.crime.clearWanted(true); });
    await waitSim(page, 1.5);
    // wanted level 2 on foot: police should arrive quickly
    await page.evaluate(() => { const g = window.__game; g.crime.raise('shootPed', 2); });
    await waitSim(page, 6);
    r.t6 = await units();
    await waitSim(page, 8);
    r.t14 = await units();
    await page.screenshot({ path: `${out}/chase-2-units.png` });
    await waitSim(page, 12);
    r.t26 = await units();
    await page.screenshot({ path: `${out}/chase-3-cops.png` });
    res.chase = r;
  },
  async chasedbg(page, out, res) {
    await page.click('#titleMenu button[data-act="new"]');
    await waitSim(page, 3.5);
    await page.evaluate(() => { const g = window.__game; g.missions.abort(true); g.story.dialog.close(); g.crime.raise('shootPed', 2); });
    const log = [];
    for (let i = 0; i < 12; i++) {
      await waitSim(page, 1);
      log.push(await page.evaluate(() => { const g = window.__game, c = g.crime; return c.units.map((u) => { const v = u.v; let near = 0; g.vehicles.near(v.x, v.z, 15, (o) => { if (o !== v) near++; }); return [Math.round(Math.hypot(v.x - g.player.x, v.z - g.player.z)), Math.round(v.speed), u.mode, (u.route || []).length, u.ri, +(u.passT || 0).toFixed(1), +(u.revT || 0).toFixed(1), +v.ctrl.throttle.toFixed(2), +v.ctrl.brake.toFixed(2), +v.ctrl.steer.toFixed(2), near, Math.round(v.x), Math.round(v.z), u.dbg, (u.route || []).map((q) => q.map(Math.round).join(':')).join(' ')]; }); }));
    }
    res.log = log;
    await page.screenshot({ path: `${out}/dbg.png` });
  },
  async carshow(page, out, res) {
    await page.click('#titleMenu button[data-act="new"]');
    await wait(4000);
    await page.evaluate(() => { const g = window.__game; g.missions.abort(true); g.story.dialog.close(); g.ui.closePanel(); document.getElementById('hud').style.display = 'none'; });
    const ids = (process.env.CARS || 'vanta,orion,police,regent').split(',');
    res.tris = await page.evaluate((ids) => {
      const g = window.__game;
      ids.forEach((id, i) => { g.vehicles.spawn(id, { x: -680 + i * 12, z: 257, yaw: Math.PI / 2 + 0.6, kind: 'parked', color: ['#8a1f2b', '#2f7dd1', '#f3f4f6', '#121316', '#f2c230'][i % 5] }); });
      g.env.setHour(16); g.env.setWeather('clear', true); g.env.autoWeather = false;
      return [...g.vehicles.renderer.meshes.values()].map((m) => m.userData.model.id + ':' + m.userData.tris);
    }, ids);
    for (let i = 0; i < ids.length; i++) {
      await page.evaluate((i) => { const g = window.__game; g.debugCam = { x: -680 + i * 12 - 2.9, y: 1.35, z: 257 - 3.6, yaw: 0.68, pitch: 0.08 }; }, i);
      await wait(2500);
      await page.screenshot({ path: `${out}/car-${ids[i]}.png` });
    }
  },
  async views(page, out, res) {
    await page.click('#titleMenu button[data-act="new"]');
    await wait(1500);
    const shots = process.env.SHOTS ? JSON.parse(process.env.SHOTS) : [
      ['cbd', 120, 30, 260, 0.0, 0.25, 12],
      ['beach', 1010, 4, 200, Math.PI, 0.15, 12],
      ['oceandrive', 905, 2, 80, Math.PI, 0.05, 15],
      ['skyline', -500, 80, 600, Math.PI * 0.85, -0.05, 12],
      ['night', 300, 40, 300, Math.PI * 0.8, 0.1, 22],
      ['residential', -700, 3, 330, Math.PI * 0.5, 0.1, 13],
    ];
    for (const [name, x, y, z, yaw, pitch, hour] of shots) {
      await page.evaluate(([x, y, z, yaw, pitch, hour]) => {
        const g = window.__game;
        g.debugCam = { x, y, z, yaw, pitch };
        g.env.setHour(hour); g.env.setWeather('clear', true); g.env.autoWeather = false;
        document.getElementById('hud').style.display = 'none';
        g.ui.subtitle(''); document.getElementById('subtitle').hidden = true;
      }, [x, y, z, yaw, pitch, hour]);
      await wait(2500);
      await page.screenshot({ path: `${out}/view-${name}.png` });
    }
    res.views = shots.length;
  },
};
