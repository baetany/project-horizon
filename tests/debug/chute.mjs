// Parachute: bail out of the helicopter high up, free fall, open, steer, land.
// The empty helicopter should go down and wreck.
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
export default async function (page, out, res) {
  const ev = (fn, arg) => page.evaluate(fn, arg);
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
  res.start = await ev(() => {
    const g = window.__game; g.missions.abort(true); if (g.story.dialog.open_) g.story.dialog.close();
    g.env.setHour(16); g.env.setWeather('clear', true); g.env.autoWeather = false;
    const A = g.aircraft, h = A.h;
    g.player.place(h.x + 1, h.z + 3, 0); A.board();
    h.x = -560; h.z = 330; h.y = A.groundAt(h.x, h.z, 999) + 160; h.spin = 1; h.yaw = 0; h.vx = 0; h.vz = 20; h.vy = 0;
    g.camRig.yaw = 0;
    return { y: Math.round(h.y) };
  });
  await wait(1500);
  await page.keyboard.press('KeyF'); await wait(400);
  res.bailed = await ev(() => { const p = window.__game.player; return { chute: !!p.chute, air: !!p.aircraft, state: p.human.state, pilotless: !!window.__game.aircraft.h.pilotless }; });
  // a moment of free fall, drawn
  await wait(2500);
  res.fall = await ev(() => { const p = window.__game.player; return { vy: +p.vy.toFixed(1), open: p.chute?.open, state: p.human.state }; });
  await page.screenshot({ path: `${out}/chute-fall.png` });
  // open it by hand
  await page.keyboard.press('Space');
  await ev(() => { window.__game.noRender = true; });
  res.opened = await until('g.player.chute && g.player.chute.open && g.player.chute.openT > 1.5', 6);
  await ev(() => { window.__game.noRender = false; });
  await wait(2500);
  res.canopy = await ev(() => { const p = window.__game.player; return { vy: +p.vy.toFixed(1), kmh: Math.round(Math.hypot(p.vx, p.vz) * 3.6), state: p.human.state, visible: p.canopy?.visible }; });
  await page.screenshot({ path: `${out}/chute-open.png` });
  // turn left a while, then land
  await page.keyboard.down('KeyA');
  await ev(() => { window.__game.noRender = true; });
  await until('false', 3);
  await page.keyboard.up('KeyA');
  res.turned = await ev(() => +window.__game.player.yaw.toFixed(2));
  res.landed = await until('!g.player.chute', 60);
  await ev(() => { window.__game.noRender = false; });
  await wait(1500);
  res.after = await ev(() => { const g = window.__game, p = g.player; return { y: +p.y.toFixed(2), floor: +Math.max(g.ground.at(p.x, p.z, p.y + 0.5), g.col.topAt(p.x, p.z, p.y)).toFixed(2), downT: p.downT || 0, health: +g.crime.S.health.toFixed(2), state: p.human.state, canopy: p.canopy?.visible }; });
  await page.screenshot({ path: `${out}/chute-landed.png` });
  res.heli = await ev(() => { const A = window.__game.aircraft, h = A.h; return { crashes: A.crashes || 0, backOnPad: Math.hypot(h.x - A.pad.x, h.z - A.pad.z) < 1 || h.wreck > 0 }; });
}
