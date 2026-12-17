// Police helicopter shoot-down, army at five stars, sticky bombs, the dice
// den, shoplifting and every phone contract starting cleanly.
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
export default async function (page, out, res) {
  const ev = (fn, arg) => page.evaluate(fn, arg);
  const until = async (cond, simSecs) => {
    const t0 = await ev(() => window.__game.time);
    for (let i = 0; i < 600; i++) {
      await wait(150);
      const [t, ok] = await ev((c) => [window.__game.time, !!new Function('g', 'return ' + c)(window.__game)], cond);
      if (ok || t - t0 > simSecs) return ok;
    }
    return false;
  };
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e).slice(0, 300)));
  await page.click('#titleMenu button[data-act="new"]');
  for (let i = 0; i < 60; i++) { await wait(500); const n = await ev(() => window.__game.avatars.loaded); if (n >= 6) break; }
  await ev(() => {
    const g = window.__game; g.missions.abort(true); if (g.story.dialog.open_) g.story.dialog.close();
    g.env.setHour(15); g.env.setWeather('clear', true); g.env.autoWeather = false;
    g.story.S.ch = 99; g.godMode = true;
    g.crime.give('rifle', 300); g.crime.S.cur = 'rifle';
    g.underworld.warT = 1e9; g.heists.truckT = 1e9;
    g.player.place(-130, 258, 0);
  });

  // ---- police helicopter: shoot it down
  res.heli = await ev(() => { const g = window.__game, cr = g.crime; cr.raise('copShot', 3); cr.spawnHeli(); const H = cr.heli; const f = cr.focus(); H.x = f.x + 30; H.z = f.z + 20; H.y = 62; return { hp: H.hp }; });
  await wait(1500);
  res.heliHit = await ev(() => {
    const g = window.__game, cr = g.crime, H = cr.heli;
    for (let i = 0; i < 12 && !H.down; i++) cr.applyHit({ kind: 'heli', target: H, x: H.x, y: H.y, z: H.z }, 0.3, { x: 0, y: 1, z: 0 });
    return { down: H.down, level: cr.level };
  });
  await ev(() => { const g = window.__game, H = g.crime.heli; if (H) g.debugCam = { x: H.x - 30, y: H.y - 10, z: H.z - 30, yaw: Math.atan2(30, 30), pitch: -0.15 }; });
  await wait(1500);
  await page.screenshot({ path: `${out}/heli-down.png` });
  await until('!g.crime.heli', 15);
  res.heliGone = await ev(() => ({ heli: !!window.__game.crime.heli, cool: window.__game.crime.heliCool > window.__game.time }));
  await ev(() => { window.__game.debugCam = null; });

  // ---- five stars: army trucks and soldiers
  res.army = await ev(() => { const g = window.__game, cr = g.crime; cr.raise('copDown', 5); cr.armyT = 0; return cr.level; });
  await ev(() => { window.__game.noRender = true; });
  await until('g.crime.units.some((u) => u.army)', 20);
  res.armyUnit = await ev(() => { const g = window.__game, u = g.crime.units.find((q) => q.army); return u ? { model: u.v.model.id, d: Math.round(Math.hypot(u.v.x - g.player.x, u.v.z - g.player.z)) } : null; });
  await until('g.underworld.fighters.some((f) => f.team === "soldier")', 60);
  await ev(() => { window.__game.noRender = false; });
  res.soldiers = await ev(() => window.__game.underworld.fighters.filter((f) => f.team === 'soldier').length);
  await ev(() => { const g = window.__game, s = g.underworld.fighters.find((f) => f.team === 'soldier') || g.crime.units.find((u) => u.army)?.v; if (s) g.debugCam = { x: s.x + 8, y: (s.h ? s.h.y : s.y) + 3, z: s.z + 8, yaw: Math.atan2(-8, -8), pitch: 0.15 }; });
  await wait(2500);
  await page.screenshot({ path: `${out}/army.png` });
  await ev(() => { const g = window.__game; g.debugCam = null; g.crime.clearWanted(true); });
  await until('!g.underworld.fighters.some((f) => f.team === "soldier" && f.alerted)', 2);
  res.soldiersCalm = await ev(() => window.__game.underworld.fighters.filter((f) => f.team === 'soldier' && f.alerted).length);

  // ---- sticky bomb on a car
  res.bomb = await ev(() => {
    const g = window.__game, p = g.player;
    for (const u of g.crime.units) g.vehicles.remove(u.v);
    g.crime.units.length = 0;
    p.place(-126, 290, 0);
    const v = g.vehicles.spawn('orion', { x: -126, z: 300, yaw: Math.PI / 2, kind: 'parked' }); v.contract = true;
    window.__bv = v;
    g.explosives.give(3);
    return { bombs: g.explosives.count };
  });
  await wait(1000);
  // camera yaw 0 looks toward +z, where the car is parked
  await ev(() => { const r = window.__game.camRig; r.yaw = 0; r.pitch = 0.1; });
  await wait(300);
  res.bombAim = await ev(() => { const d = window.__game.camera.getWorldDirection(new (window.__game.camera.position.constructor)()); return [+d.x.toFixed(2), +d.y.toFixed(2), +d.z.toFixed(2)]; });
  await page.keyboard.press('KeyN');
  await until('g.explosives.live.length && g.explosives.live[0].stuck', 5);
  res.stuck = await ev(() => { const b = window.__game.explosives.live[0]; return b ? { stuck: b.stuck, onCar: !!b.car, x: Math.round(b.x), z: Math.round(b.z), left: window.__game.explosives.count } : null; });
  await ev(() => { window.__game.player.place(-126, 280, 0); });
  await wait(600);
  await page.keyboard.press('KeyN');
  await wait(1500);
  res.boom = await ev(() => { const v = window.__bv; return { live: window.__game.explosives.live.length, burning: !!v.burning, hp: +(v.hp ?? 1).toFixed(2), level: window.__game.crime.level }; });
  await page.screenshot({ path: `${out}/bomb.png` });
  await ev(() => window.__game.crime.clearWanted(true));

  // ---- dice den
  res.dice = await ev(() => {
    const g = window.__game, s = g.heists.sites.find((o) => o.kind === 'dice');
    g.player.place(s.x, s.face - 2.5, 0);
    g.debugCam = { x: s.x - 5, y: s.y + 2.4, z: s.face - 9, yaw: Math.atan2(5, 9), pitch: 0.1 };
    return { x: Math.round(s.x), z: Math.round(s.z) };
  });
  await wait(3000);
  await page.screenshot({ path: `${out}/dice-front.png` });
  await ev(() => { window.__game.debugCam = null; });
  await wait(800);
  res.dicePrompt = await ev(() => [...(window.__game.ui.promptReqs?.values() || [])].map((r) => r.text));
  await page.keyboard.press('KeyE'); await wait(800);
  const m0 = await ev(() => window.__game.state.money);
  for (let i = 0; i < 4; i++) { await page.click('[data-roll="odd"]', { timeout: 3000 }).catch(() => {}); await wait(300); }
  res.diceRolls = await ev((m0) => ({ open: window.__game.ui.panelOpen, delta: window.__game.state.money - m0, n: window.__game.state.stats.gamble || 0 }), m0);
  await page.screenshot({ path: `${out}/dice-panel.png` });
  await ev(() => window.__game.ui.closePanel());

  // ---- shoplifting
  res.shop = await ev(() => {
    const g = window.__game, cr = g.crime, s = cr.sites.find((o) => o.kind === 'store');
    cr.S.health = 0.4; cr.openStore(s);
    return !!document.querySelector('[data-steal]');
  });
  for (let i = 0; i < 4; i++) { await page.click('[data-steal="water"]', { timeout: 3000 }).catch(() => {}); await wait(250); }
  res.shopAfter = await ev(() => ({ health: +window.__game.crime.S.health.toFixed(2), open: window.__game.ui.panelOpen, reports: window.__game.crime.reportQ.length }));
  await ev(() => { window.__game.ui.closePanel(); window.__game.crime.clearWanted(true); });

  // ---- each contract starts and runs a few seconds
  res.contracts = {};
  for (const id of ['c_hit', 'c_raid', 'c_smuggle', 'c_arms', 'c_extort', 'c_launder', 'c_hack']) {
    await ev((id) => { const g = window.__game; g.player.place(-130, 258, 0); g.state.level = 5; g.missions.start(id); }, id);
    await wait(2500);
    res.contracts[id] = await ev(() => { const m = window.__game.missions.cur; return m ? { title: m.title, obj: m.obj, targets: m.targets.length, timer: m.timer && Math.round(m.timer) } : 'none'; });
    if (id === 'c_hit') await page.screenshot({ path: `${out}/contract-hit.png` });
    await ev(() => window.__game.missions.abort(true));
  }
  // phone tab renders
  await ev(() => window.__game.places.openPhone('crime'));
  await wait(800);
  res.phoneRows = await ev(() => document.querySelectorAll('[data-contract]').length);
  await page.screenshot({ path: `${out}/phone-contracts.png` });
  await ev(() => window.__game.ui.closePanel());
  // hacking minigame: walk the stages by reading the code off the screen
  await ev(() => { const g = window.__game; g.crime.clearWanted(true); g.missions.start('c_hack'); const t = g.city.pois.novaTower; g.player.place(t.x, t.z - 12, 0); });
  await wait(1500);
  await page.keyboard.press('KeyE'); await wait(600);
  res.hackOpen = await ev(() => !!document.getElementById('hackScr'));
  await page.screenshot({ path: `${out}/hack.png` });
  for (let round = 0; round < 3; round++) {
    const code = await ev(() => window.__game.missions.cur?.hackCode || '');
    await wait(200);
    // click the real keypad buttons in the page; Playwright's own click waits for
    // the panel animation to settle, which takes too long at 1 fps
    for (const ch of code) { await ev((c) => document.querySelector(`[data-k="${c}"]`)?.click(), ch); await wait(60); }
    await wait(800);
  }
  res.hackDone = await ev(() => ({ cur: window.__game.missions.cur?.kind || null, done: window.__game.missions.rec('c_hack').done }));
  res.errors = errors;
}
