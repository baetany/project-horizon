// Motorcycle: rider pose, lean in a turn, parked side stand, dealership card.
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
export default async function (page, out, res) {
  await page.click('#titleMenu button[data-act="new"]');
  for (let i = 0; i < 60; i++) { await wait(500); const n = await page.evaluate(() => window.__game.avatars.loaded); if (n >= 6) break; }
  await page.evaluate(() => {
    const g = window.__game; g.missions.abort(true); if (g.story.dialog.open_) g.story.dialog.close();
    g.env.setHour(14); g.env.setWeather('clear', true); g.env.autoWeather = false;
    const parked = g.vehicles.spawn('falcon', { x: 934, z: -280, yaw: 0, kind: 'parked', color: '#2a5bd8' });
    const v = g.vehicles.spawn('falcon', { x: 937, z: -300, yaw: 0, kind: 'parked', color: '#d6352b' });
    g.player.place(938, -300, 0); g.vehicles.enter(v); g.camRig.yaw = 0;
    window.__parked = parked;
  });
  await wait(2500);
  // side view of the rider standing still
  await page.evaluate(() => { const g = window.__game, v = g.player.vehicle; g.debugCam = { x: v.x + 3.2, y: v.y + 1.1, z: v.z + 0.3, yaw: -Math.PI / 2, pitch: 0.05 }; });
  await wait(2500);
  await page.screenshot({ path: `${out}/bike-side.png` });
  // parked bike on its side stand
  await page.evaluate(() => { const g = window.__game, p = window.__parked; g.debugCam = { x: p.x, y: p.y + 1.0, z: p.z + 3.5, yaw: Math.PI, pitch: 0.08 }; });
  await wait(2000);
  await page.screenshot({ path: `${out}/bike-parked.png` });
  res.parkedRoll = await page.evaluate(() => window.__parked.roll);
  await page.evaluate(() => { window.__game.debugCam = null; });
  // ride and turn left
  await page.keyboard.down('KeyW'); await wait(5000);
  await page.keyboard.down('KeyA'); await wait(2500);
  res.turn = await page.evaluate(() => { const v = window.__game.player.vehicle; return { roll: v.roll, speed: v.speed, accLat: v.accLat, yaw: v.yaw }; });
  await page.screenshot({ path: `${out}/bike-turn.png` });
  await page.keyboard.up('KeyA'); await page.keyboard.up('KeyW');
  res.rider = await page.evaluate(() => { const h = window.__game.player.human; return { vis: h.visible, st: h.state, roll: h.roll }; });
  // dealership card
  await page.evaluate(() => { const g = window.__game; g.places.openDealer(); });
  await wait(800);
  await page.screenshot({ path: `${out}/bike-dealer.png` });
}
