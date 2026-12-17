// Street crime and heists: hold-up, car break-in, the jewellery store, the
// bank vault and the armoured cash truck.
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
    g.crime.give('pistol', 120); g.crime.S.cur = 'pistol';
    g.underworld.warT = 1e9; g.heists.truckT = 1e9;
  });
  const calm = () => ev(() => { const g = window.__game; g.crime.clearWanted(true); for (const c of g.crime.cops) c.returning = true; });

  // ---- hold-up
  res.holdTarget = await ev(() => {
    const g = window.__game, p = g.player;
    p.place(-130, 258, 0);
    const q = g.npc.spawnAt(-130, 266, 'casual');
    q.mode = 'idle'; q.t = 0; q.idleDur = 60; q.vx = q.vz = 0;
    window.__q = q;
    const cy = p.y + 1.7, ty = q.h.y + 1.1, d = 8;
    g.debugCam = { x: p.x, y: cy, z: p.z - 1.5, yaw: 0, pitch: Math.atan2(cy - ty, d + 1.5) };
    return { d };
  });
  await wait(1500);
  await page.keyboard.down('KeyC');
  await until('window.__q && window.__q.robbed', 8);
  res.held = await ev(() => { const q = window.__q; return { mode: q.mode, state: q.h.state, robbed: !!q.robbed, pickups: window.__game.underworld.pickups.length, aiming: window.__game.crime.aiming }; });
  await ev(() => { const g = window.__game, q = window.__q; g.debugCam = { x: q.x + 2.5, y: q.h.y + 1.8, z: q.z + 3, yaw: Math.atan2(-2.5, -3), pitch: 0.12 }; });
  await wait(2500);
  await page.screenshot({ path: `${out}/holdup.png` });
  await page.keyboard.up('KeyC');
  await until('window.__q.mode === "flee"', 4);
  res.fled = await ev(() => window.__q.mode);
  await calm();

  // ---- car break-in
  res.breakIn = await ev(() => {
    const g = window.__game, p = g.player;
    g.debugCam = null;
    const v = g.vehicles.spawn('orion', { x: -126, z: 300, yaw: 0, kind: 'parked', color: '#2f7dd1' });
    window.__v = v;
    p.place(-126 + 1.9, 300, -Math.PI / 2);
    return { model: v.model.id };
  });
  await wait(1500);
  res.prompt = await ev(() => [...(window.__game.ui.promptReqs?.values() || [])].map((r) => r.text));
  await page.keyboard.press('KeyE'); await wait(1000);
  res.broken = await ev(() => { const v = window.__v; return { brokenIn: !!v.brokenIn, alarm: v.alarmT > 0, hazard: v.hazard }; });
  await calm();

  // ---- jewellery store
  res.jewelSite = await ev(() => {
    const g = window.__game, s = g.heists.sites.find((o) => o.kind === 'jewel');
    g.player.place(s.x, s.face - 3, Math.PI);
    g.debugCam = { x: s.x + 6, y: s.y + 2.4, z: s.face - 9, yaw: Math.atan2(-6, 9), pitch: 0.1 };
    return { x: Math.round(s.x), z: Math.round(s.z), cases: s.cases.length };
  });
  await wait(3500);
  await page.screenshot({ path: `${out}/jewel-front.png` });
  await ev(() => { window.__game.debugCam = null; });
  await wait(800);
  res.jewelPrompt = await ev(() => [...(window.__game.ui.promptReqs?.values() || [])].map((r) => r.text));
  await page.keyboard.press('KeyE'); await wait(800);
  res.jewelStart = await ev(() => ({ active: window.__game.heists.active?.kind, guards: window.__game.heists.sites.find((o) => o.kind === 'jewel').guards.length }));
  const m0 = await ev(() => window.__game.state.money);
  for (let k = 0; k < 4; k++) {
    await ev((k) => { const g = window.__game, s = g.heists.sites.find((o) => o.kind === 'jewel'), c = s.cases[k]; g.player.place(c.x, c.z - 0.4, Math.PI); }, k);
    await wait(700);
    await page.keyboard.press('KeyE'); await wait(600);
  }
  res.jewelDone = await ev((m0) => { const g = window.__game, s = g.heists.sites.find((o) => o.kind === 'jewel'); return { smashed: s.cases.filter((c) => c.smashed).length, active: g.heists.active?.kind || null, money: g.state.money - m0, wanted: g.crime.level }; }, m0);
  await ev(() => { const g = window.__game, s = g.heists.sites.find((o) => o.kind === 'jewel'); g.debugCam = { x: s.x + 5, y: s.y + 2.2, z: s.face - 7, yaw: Math.atan2(-5, 7), pitch: 0.12 }; });
  await wait(2500);
  await page.screenshot({ path: `${out}/jewel-after.png` });
  await calm();

  // ---- bank
  res.bankSite = await ev(() => {
    const g = window.__game, s = g.heists.sites.find((o) => o.kind === 'bank');
    for (const f of g.underworld.fighters.slice()) g.underworld.remove(f);
    g.player.place(s.x, s.face - 3, Math.PI);
    g.debugCam = { x: s.x - 7, y: s.y + 3, z: s.face - 12, yaw: Math.atan2(7, 12), pitch: 0.1 };
    return { x: Math.round(s.x), z: Math.round(s.z) };
  });
  await wait(3500);
  await page.screenshot({ path: `${out}/bank-front.png` });
  await ev(() => { window.__game.debugCam = null; });
  await wait(800);
  await page.keyboard.press('KeyE'); await wait(800);
  res.bankStart = await ev(() => ({ active: window.__game.heists.active?.kind, wanted: window.__game.crime.level, guards: window.__game.heists.sites.find((o) => o.kind === 'bank').guards.length }));
  await wait(2000);
  await page.screenshot({ path: `${out}/bank-drill.png` });
  await ev(() => { window.__game.noRender = true; window.__game.heists.active && (window.__game.heists.active.t = window.__game.heists.active.dur - 2); });
  await until('!g.heists.active', 6);
  await ev(() => { window.__game.noRender = false; });
  res.bankDone = await ev(() => ({ active: window.__game.heists.active?.kind || null, pickups: window.__game.underworld.pickups.length, wanted: window.__game.crime.level, cool: Object.keys(window.__game.heists.cool) }));
  await calm();

  // ---- armoured truck
  res.truck = await ev(() => {
    const g = window.__game;
    for (const f of g.underworld.fighters.slice()) g.underworld.remove(f);
    g.player.place(-130, 258, 0);
    let ok = false; for (let i = 0; i < 20 && !ok; i++) ok = g.heists.spawnTruck();
    const v = g.heists.truck?.v;
    return { ok, model: v?.model.id, kind: v?.kind };
  });
  await ev(() => { const g = window.__game, v = g.heists.truck.v; g.player.place(v.x + Math.cos(v.yaw) * 4, v.z - Math.sin(v.yaw) * 4, 0); g.debugCam = { x: v.x + 7, y: v.y + 3, z: v.z + 7, yaw: Math.atan2(-7, -7), pitch: 0.15 }; });
  await wait(2500);
  await page.screenshot({ path: `${out}/truck.png` });
  await ev(() => { const g = window.__game, v = g.heists.truck.v; g.crime.applyHit({ kind: 'car', target: v, x: v.x, y: v.y + 1, z: v.z }, 0.4, { x: 0, y: 0, z: 1 }); g.crime.applyHit({ kind: 'car', target: v, x: v.x, y: v.y + 1, z: v.z }, 0.4, { x: 0, y: 0, z: 1 }); });
  await until('g.heists.truck && g.heists.truck.stopped', 3);
  res.truckStop = await ev(() => { const g = window.__game, T = g.heists.truck; return { stopped: T?.stopped, guards: T?.guards.length, wanted: g.crime.level }; });
  await ev(() => { const g = window.__game, T = g.heists.truck, v = T.v; for (const f of T.guards) g.crime.applyHit({ kind: 'fighter', target: f, x: f.x, y: f.h.y + 1, z: f.z }, 3, { x: 0, y: 0, z: 1 }); const fx = Math.sin(v.yaw), fz = Math.cos(v.yaw); g.player.place(v.x - fx * (v.model.L / 2 + 1.2), v.z - fz * (v.model.L / 2 + 1.2), v.yaw); g.debugCam = null; });
  await wait(1200);
  res.truckPrompt = await ev(() => [...(window.__game.ui.promptReqs?.values() || [])].map((r) => r.text));
  await page.keyboard.press('KeyE');
  await ev(() => { window.__game.noRender = true; });
  await until('g.heists.truck && g.heists.truck.open', 8);
  await ev(() => { window.__game.noRender = false; });
  res.truckOpen = await ev(() => { const g = window.__game, T = g.heists.truck; return { open: T?.open, pickups: g.underworld.pickups.length }; });
  await wait(1500);
  await page.screenshot({ path: `${out}/truck-open.png` });
  res.errors = errors;
}
