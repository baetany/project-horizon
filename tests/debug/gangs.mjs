// Underworld: a gang crew on its corner, provoking it, a kill with a cash
// drop, a gang war, holding up a pedestrian and breaking into a parked car.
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
    g.story.S.ch = 99; // keep story prompts away
    g.player.place(140, 470, 0);
    g.crime.give('pistol', 120); g.crime.S.cur = 'pistol';
  });
  res.crew = await until('g.underworld.fighters.filter((f) => f.team === "vipers").length >= 3', 4);
  res.crewInfo = await ev(() => window.__game.underworld.fighters.map((f) => [f.team, f.wid, Math.round(f.x), Math.round(f.z)]));
  // look at them
  await ev(() => {
    const g = window.__game, f = g.underworld.fighters.find((o) => o.team === 'vipers');
    g.player.place(f.x - 6, f.z - 6, Math.atan2(6, 6));
    g.debugCam = { x: f.x - 7, y: f.h.y + 2.6, z: f.z - 8, yaw: Math.atan2(7, 8), pitch: 0.12 };
  });
  await wait(4000);
  await page.screenshot({ path: `${out}/gang-crew.png` });
  res.notHostile = await ev(() => window.__game.underworld.fighters.filter((f) => window.__game.underworld.hostileToPlayer(f)).length);
  // provoke: shoot one
  res.provoke = await ev(() => {
    const g = window.__game, u = g.underworld, f = u.fighters.find((o) => o.team === 'vipers');
    g.crime.applyHit({ kind: 'fighter', target: f, x: f.x, y: f.h.y + 1, z: f.z }, 0.3, { x: 0, y: 0, z: 1 });
    return { aggro: u.aggro.vipers, hp: +f.hp.toFixed(2) };
  });
  const hp0 = await ev(() => window.__game.crime.S.health);
  await ev(() => { window.__game.debugCam = null; });
  await until('g.crime.S.health < ' + (hp0 - 0.1), 12);
  res.shotAt = await ev((h0) => ({ before: h0, after: +window.__game.crime.S.health.toFixed(2), hostile: window.__game.underworld.fighters.filter((f) => window.__game.underworld.hostileToPlayer(f) && !f.down).length }), hp0);
  await page.screenshot({ path: `${out}/gang-fight.png` });
  // drop one: cash falls, walk over it
  res.kill = await ev(() => {
    const g = window.__game, u = g.underworld, f = u.fighters.find((o) => o.team === 'vipers' && !o.down);
    g.crime.S.health = 1; g.godMode = true;
    g.crime.applyHit({ kind: 'fighter', target: f, x: f.x, y: f.h.y + 1, z: f.z }, 3, { x: 0, y: 0, z: 1 });
    const c = u.pickups[u.pickups.length - 1];
    const m0 = g.state.money;
    if (c) g.player.place(c.x, c.z, 0);
    return { down: f.down, pickup: !!c, amount: c?.amount, m0 };
  });
  await until('g.underworld.pickups.length === 0', 3);
  res.picked = await ev((m0) => ({ money: window.__game.state.money - m0, left: window.__game.underworld.pickups.length }), res.kill.m0);
  // calm down and start a gang war
  res.war = await ev(() => {
    const g = window.__game, u = g.underworld;
    u.onRespawn(); g.crime.level = 0; g.crime.points = 0;
    for (const f of u.fighters.slice()) if (f.down) u.remove(f);
    const h = u.fighters.find((o) => o.team === 'vipers');
    g.player.place(h.home.x - 30, h.home.z - 30, 0);
    u.startWar('vipers');
    return { war: !!u.war, raiders: u.fighters.filter((f) => f.tag === 'raid').length, x: Math.round(u.war?.x), z: Math.round(u.war?.z) };
  });
  await ev(() => { const g = window.__game, w = g.underworld.war; if (w) g.debugCam = { x: w.x - 25, y: 14, z: w.z - 25, yaw: Math.atan2(25, 25), pitch: 0.4 }; });
  await wait(3000);
  await page.screenshot({ path: `${out}/gang-war.png` });
  await ev(() => { window.__game.noRender = true; });
  await until('!g.underworld.war || g.underworld.fighters.filter((f) => f.down).length >= 3', 40);
  await ev(() => { window.__game.noRender = false; });
  res.warAfter = await ev(() => { const u = window.__game.underworld; return { war: !!u.war, down: u.fighters.filter((f) => f.down).length, alive: u.fighters.filter((f) => !f.down).length, aggro: u.aggro.vipers }; });
  await wait(1500);
  await page.screenshot({ path: `${out}/gang-war2.png` });
  // hold-up: aim at a pedestrian downtown
  res.hold = await ev(() => {
    const g = window.__game; g.debugCam = null;
    g.player.place(-130, 258, Math.PI / 2);
    g.underworld.warT = 9999;
    return true;
  });
  await until('g.npc.peds.some((q) => Math.hypot(q.x - g.player.x, q.z - g.player.z) < 14 && Math.hypot(q.x - g.player.x, q.z - g.player.z) > 3 && q.mode !== "gone")', 15);
  res.holdTarget = await ev(() => {
    const g = window.__game, p = g.player;
    const q = g.npc.peds.filter((o) => o.mode !== 'gone' && !o.injured).map((o) => [o, Math.hypot(o.x - p.x, o.z - p.z)]).filter(([, d]) => d > 3 && d < 14).sort((a, b) => a[1] - b[1])[0]?.[0];
    if (!q) return null;
    window.__q = q;
    q.mode = 'wait'; q.vx = q.vz = 0; q.t = -30;
    const yaw = Math.atan2(q.x - p.x, q.z - p.z);
    p.yaw = yaw; g.camRig.yaw = yaw + Math.PI; g.camRig.pitch = 0.05;
    return { d: +Math.hypot(q.x - p.x, q.z - p.z).toFixed(1), mode: q.mode };
  });
  // aim with C while pointing the debug camera from the player at the ped
  await ev(() => {
    const g = window.__game, p = g.player, q = window.__q; if (!q) return;
    const dx = q.x - p.x, dz = q.z - p.z, d = Math.hypot(dx, dz), cy = p.y + 1.7, ty = q.h.y + 1.1;
    g.debugCam = { x: p.x - dx / d * 1.5, y: cy, z: p.z - dz / d * 1.5, yaw: Math.atan2(dx, dz), pitch: Math.atan2(cy - ty, d + 1.5) };
  });
  await page.keyboard.down('KeyC');
  await until('window.__q && window.__q.robbed', 6);
  res.held = await ev(() => { const q = window.__q; return q ? { mode: q.mode, state: q.h.state, robbed: !!q.robbed, pickups: window.__game.underworld.pickups.length, wanted: window.__game.crime.level, aiming: window.__game.crime.aiming } : null; });
  await page.screenshot({ path: `${out}/holdup.png` });
  await page.keyboard.up('KeyC');
  await ev(() => { window.__game.debugCam = null; });
  // car break-in
  res.breakIn = await ev(() => {
    const g = window.__game, p = g.player;
    g.crime.level = 0; g.crime.points = 0;
    const v = g.vehicles.list.filter((o) => o.kind === 'parked' && !o.owned && !o.model.bike && !o.share).map((o) => [o, Math.hypot(o.x - p.x, o.z - p.z)]).sort((a, b) => a[1] - b[1])[0]?.[0];
    if (!v) return null;
    window.__v = v;
    const lx = Math.cos(v.yaw), lz = -Math.sin(v.yaw);
    p.place(v.x + lx * 1.9, v.z + lz * 1.9, Math.atan2(-lx, -lz));
    return { model: v.model.id };
  });
  await wait(1200);
  await page.keyboard.press('KeyE'); await wait(800);
  res.broken = await ev(() => { const v = window.__v; return v ? { brokenIn: !!v.brokenIn, alarm: v.alarmT > 0, hazard: v.hazard } : null; });
  res.errors = errors;
}
