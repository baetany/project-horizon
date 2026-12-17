// Helicopter: board on the pad, spin up, climb, fly, land, get out,
// land on a roof, and wreck it against a building.
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
export default async function (page, out, res) {
  const ev = (fn, arg) => page.evaluate(fn, arg);
  // run the game (without drawing) until cond() is true or simSecs pass
  const until = async (cond, simSecs) => {
    const t0 = await ev(() => window.__game.time);
    for (let i = 0; i < 400; i++) {
      await wait(150);
      const [t, ok] = await ev((c) => [window.__game.time, !!new Function('g', 'return ' + c)(window.__game)], cond);
      if (ok || t - t0 > simSecs) return ok;
    }
    return false;
  };
  await page.click('#titleMenu button[data-act="new"]');
  for (let i = 0; i < 60; i++) { await wait(500); const n = await ev(() => window.__game.avatars.loaded); if (n >= 6) break; }
  await ev(() => {
    const g = window.__game; g.missions.abort(true); if (g.story.dialog.open_) g.story.dialog.close();
    g.env.setHour(15); g.env.setWeather('clear', true); g.env.autoWeather = false;
    const h = g.aircraft.h; g.player.place(h.x + 1, h.z + 4.2, Math.PI); g.camRig.yaw = Math.PI;
  });
  await wait(2500);
  res.pad = await ev(() => { const h = window.__game.aircraft.h; return { x: h.x, y: h.y, z: h.z, poi: !!window.__game.city.pois.helipad }; });
  await ev(() => { const g = window.__game, h = g.aircraft.h; g.debugCam = { x: h.x - 16, y: h.y + 6, z: h.z + 12, yaw: Math.atan2(16, -12), pitch: 0.2 }; });
  await wait(2500);
  await page.screenshot({ path: `${out}/heli-pad.png` });
  await ev(() => { window.__game.debugCam = null; });
  res.prompt = await ev(() => [...(window.__game.ui.promptReqs?.values() || [])].map((p) => p.text));
  await page.keyboard.press('KeyF'); await wait(800);
  res.boarded = await ev(() => !!window.__game.player.aircraft);
  // spin up and climb
  await ev(() => { window.__game.noRender = true; });
  await page.keyboard.down('Space');
  await ev(() => { const h = window.__game.aircraft.h; h.y0 = h.y; });
  res.climbed = await until('g.aircraft.h.y - g.aircraft.h.y0 > 45', 20);
  await page.keyboard.up('Space');
  res.afterClimb = await ev(() => { const h = window.__game.aircraft.h; return { y: +h.y.toFixed(1), spin: +h.spin.toFixed(2), hud: document.getElementById('airHud').textContent }; });
  // fly forward and turn
  await page.keyboard.down('KeyW');
  await until('false', 6);
  await page.keyboard.down('KeyA');
  await until('false', 2);
  res.flying = await ev(() => { const h = window.__game.aircraft.h; return { x: +h.x.toFixed(0), y: +h.y.toFixed(0), z: +h.z.toFixed(0), kmh: Math.round(h.speed * 3.6), pitch: +h.pitch.toFixed(2), roll: +h.roll.toFixed(2), yaw: +h.yaw.toFixed(2) }; });
  await ev(() => { window.__game.noRender = false; });
  await wait(2500);
  await page.screenshot({ path: `${out}/heli-fly.png` });
  await page.keyboard.up('KeyA'); await page.keyboard.up('KeyW');
  // try to get out hovering low (too high to step out, too low to bail): should refuse
  await ev(() => { const g = window.__game, h = g.aircraft.h; h.y = g.aircraft.groundAt(h.x, h.z, h.y) + 8; h.vy = 0; });
  await page.keyboard.press('KeyF'); await wait(600);
  res.refusedInAir = await ev(() => !!window.__game.player.aircraft);
  // move to open ground and descend
  await ev(() => { const g = window.__game, h = g.aircraft.h; h.x = -590; h.z = 300; h.y = g.aircraft.groundAt(h.x, h.z, 999) + 40; h.vx = h.vz = h.vy = 0; window.__game.noRender = true; });
  await page.keyboard.down('ShiftLeft');
  res.landed = await until('g.aircraft.h.landed', 25);
  await page.keyboard.up('ShiftLeft');
  await ev(() => { window.__game.noRender = false; });
  await wait(1500);
  await page.keyboard.press('KeyF'); await wait(800);
  res.exited = await ev(() => { const g = window.__game, p = g.player; return { out: !p.aircraft, visible: p.human.visible, dy: +(p.y - g.ground.at(p.x, p.z, p.y + 1)).toFixed(2) }; });
  await page.screenshot({ path: `${out}/heli-landed.png` });
  // roof landing: find a flat roof near the downtown core
  const roof = await ev(() => {
    const g = window.__game; let best = null;
    for (const c of g.col.rects) { const w = c.x1 - c.x0, d = c.z1 - c.z0; if (w > 22 && d > 22 && c.y1 > 25 && c.y1 < 80 && Math.hypot(c.x0 + w / 2 + 300, c.z0 + d / 2 - 100) < 700) { best = c; break; } }
    if (!best) return null;
    const h = g.aircraft.h, cx = (best.x0 + best.x1) / 2, cz = (best.z0 + best.z1) / 2;
    g.player.place(h.x + 1, h.z + 3, 0); g.aircraft.board();
    h.x = cx; h.z = cz; h.y = best.y1 + 25; h.vx = h.vz = h.vy = 0; h.spin = 1;
    g.noRender = true;
    return { top: best.y1, cx, cz };
  });
  res.roof = roof;
  if (roof) {
    await page.keyboard.down('ShiftLeft');
    res.roofLanded = await until('g.aircraft.h.landed', 25);
    await page.keyboard.up('ShiftLeft');
    await ev(() => { window.__game.noRender = false; });
    await wait(1200);
    await page.keyboard.press('KeyF'); await wait(800);
    res.roofExit = await ev((top) => { const g = window.__game, p = g.player, h = g.aircraft.h; return { heliY: +h.y.toFixed(1), top, playerY: +p.y.toFixed(1), out: !p.aircraft }; }, roof.top);
    await ev(() => { const g = window.__game, p = g.player; g.debugCam = { x: p.x - 18, y: p.y + 10, z: p.z - 18, yaw: Math.PI / 4, pitch: 0.35 }; });
    await wait(2500);
    await page.screenshot({ path: `${out}/heli-roof.png` });
    await ev(() => { window.__game.debugCam = null; });
  }
  // crash into a building side at speed
  res.crash = await ev(() => {
    const g = window.__game; let best = null;
    for (const c of g.col.rects) if (c.y1 > 30 && c.x1 - c.x0 > 15 && c.z1 - c.z0 > 15 && Math.hypot(c.x0 + 400, c.z0 - 100) < 600) { best = c; break; }
    if (!best) return null;
    const h = g.aircraft.h;
    if (!g.player.aircraft) { g.player.place(h.x + 1, h.z + 3, 0); g.aircraft.board(); }
    h.spin = 1; h.x = best.x0 - 30; h.z = (best.z0 + best.z1) / 2; h.y = best.y0 + 10; h.yaw = Math.PI / 2; h.vx = 50; h.vz = 0; h.vy = 0;
    return { wall: best.x0 };
  });
  await page.keyboard.down('KeyW');
  await until('g.aircraft.h.wreck > 0', 4);
  await page.keyboard.up('KeyW');
  res.afterCrash = await ev(() => { const g = window.__game; return { wreck: g.aircraft.h.wreck > 0, inAir: !!g.player.aircraft, downT: g.player.downT, health: g.crime.S.health }; });
  await ev(() => { window.__game.noRender = false; });
  await wait(2000);
  await page.screenshot({ path: `${out}/heli-crash.png` });
}
