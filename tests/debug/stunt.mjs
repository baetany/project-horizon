// Drive at the stunt ramps at full throttle and check the jump is judged; then a handbrake slide for tyre marks.
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
export default async function (page, out, res) {
  await page.click('#titleMenu button[data-act="new"]');
  await wait(2500);
  await page.evaluate(() => { const g = window.__game; g.missions.abort(true); g.story.abort?.(); if (g.story.dialog.open_) g.story.dialog.close(); g.env.setHour(15); g.env.setWeather('clear', true); g.env.autoWeather = false; });
  const runs = JSON.parse(process.env.RUNS || '[["beach_s",972,566,3.14159],["pier",992,760,1.5708]]');
  res.runs = [];
  for (const [id, x, z, yaw] of runs) {
    await page.evaluate(([x, z, yaw]) => {
      const g = window.__game;
      if (g.player.vehicle) { const old = g.player.vehicle; g.vehicles.exit(); g.vehicles.remove(old); }
      const v = g.vehicles.spawn('vanta', { x, z, yaw, kind: 'parked', color: '#b0122a' });
      g.player.place(x + 2, z, yaw); g.vehicles.enter(v); g.camRig.yaw = yaw;
      window.__st = { maxY: -99, jumped: false, money: g.state.money };
    }, [x, z, yaw]);
    await wait(1500);
    await page.evaluate(() => { window.__game.noRender = true; });
    await page.keyboard.down('KeyW');
    let info = null;
    for (let i = 0; i < 300; i++) {
      info = await page.evaluate(() => { const g = window.__game, v = g.player.vehicle; return { j: !!g.stunts.jump, x: v.x, z: v.z, y: v.y, sp: v.speed, ts: g.timeScale }; });
      if (info.j) break;
      await wait(150);
    }
    res.runs.push({ id, takeoff: info });
    if (info.j) {
      await page.evaluate(() => { window.__game.noRender = false; });
      await wait(1200);
      await page.screenshot({ path: `${out}/stunt-${id}-air.png` });
      for (let i = 0; i < 200; i++) {
        const j = await page.evaluate(() => { const g = window.__game, v = g.player.vehicle; window.__st.maxY = Math.max(window.__st.maxY, v.y); return !!g.stunts.jump; });
        if (!j) break;
        await wait(100);
      }
      await wait(400);
      await page.screenshot({ path: `${out}/stunt-${id}-land.png` });
    }
    await page.keyboard.up('KeyW');
    res.runs[res.runs.length - 1].after = await page.evaluate(() => { const g = window.__game, v = g.player.vehicle; return { stunts: [...(g.state.stunts || [])], money: g.state.money - window.__st.money, big: document.getElementById('bigTitle').textContent, sub: document.getElementById('bigSub').textContent, maxY: window.__st.maxY, x: v.x, z: v.z, ts: g.timeScale, cam: !!g.debugCam }; });
    await page.evaluate(() => { window.__game.noRender = false; });
  }
  // tyre marks: accelerate on Ocean Blvd then handbrake turn
  await page.evaluate(() => {
    const g = window.__game;
    if (g.player.vehicle) { const old = g.player.vehicle; g.vehicles.exit(); g.vehicles.remove(old); }
    const v = g.vehicles.spawn('vanta', { x: 937, z: -300, yaw: 0, kind: 'parked', color: '#b0122a' });
    g.player.place(939.5, -300, 0); g.vehicles.enter(v); g.camRig.yaw = 0; window.__mi0 = g.stunts.mi;
  });
  await wait(1000);
  await page.evaluate(() => { window.__game.noRender = true; });
  await page.keyboard.down('KeyW'); await wait(9000);
  await page.keyboard.down('Space'); await page.keyboard.down('KeyA'); await wait(5000);
  await page.keyboard.up('Space'); await page.keyboard.up('KeyA'); await page.keyboard.up('KeyW');
  res.marks = await page.evaluate(() => {
    const g = window.__game, v = g.player.vehicle, S = g.stunts; g.noRender = false;
    // look straight down at the middle of the newest marks
    const i = (S.mi - 20 + 1600) % 1600, P = S.mPos;
    const mx = P[i * 12], my = P[i * 12 + 1], mz = P[i * 12 + 2];
    g.debugCam = { x: mx, y: my + 16, z: mz - 3, yaw: 0, pitch: 1.35 };
    return { quads: S.mi - window.__mi0, sp: v.speed, skid: v.skid, mark: [mx, my, mz], ground: g.ground.at(mx, mz), car: [v.x, v.y, v.z] };
  });
  await wait(2500);
  await page.screenshot({ path: `${out}/stunt-marks.png` });
}
