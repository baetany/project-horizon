// Race AI check: start Ocean Sprint, let AIs run 25 sim-seconds, sample progress.
export default async function (page, out, res) {
  await page.click('#titleMenu button[data-act="new"]');
  await new Promise((r) => setTimeout(r, 3500));
  await page.evaluate(() => window.__game.missions.abort(true));
  const track = +(process.env.TRACK || 0);
  await page.evaluate((track) => { const g = window.__game; const v = g.places.activeVehicle(); g.player.place(v.x + 2.5, v.z, 0); g.vehicles.enter(v); g.missions.start('race', { track }); }, track);
  res.samples = [];
  for (let i = 0; i < 6; i++) {
    const t0 = await page.evaluate(() => window.__game.time);
    await page.waitForFunction((t0) => window.__game.time > t0 + 5, t0, { timeout: 300000 });
    res.samples.push(await page.evaluate(() => { const g = window.__game; return g.vehicles.list.filter((v) => v.kind === 'ai').map((v) => `${Math.round(v.x)},${Math.round(v.z)} ${Math.round(v.speed * 3.6)}kmh`).join(' | ') + ' || ' + g.missions.cur?.obj; }));
  }
  await page.screenshot({ path: `${out}/race.png` });
}
