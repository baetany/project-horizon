// Beach view at high quality with and without bloom / AO, to find a black-frame source.
export default async function (page, out, res) {
  await page.click('#titleMenu button[data-act="new"]');
  await new Promise((r) => setTimeout(r, 2500));
  const cam = { x: 985, y: 3, z: -170, yaw: Math.PI / 2, pitch: 0.18 };
  const avg = async (name) => { await new Promise((r) => setTimeout(r, 2500)); const b = await page.screenshot({ path: `${out}/${name}.png` }); return b.length; };
  await page.evaluate((c) => { const g = window.__game; g.missions.abort(true); if (g.story.dialog.open_) g.story.dialog.close(); g.env.setHour(15); g.env.setWeather('clear', true); g.env.autoWeather = false; g.debugCam = c; document.getElementById('hud').style.display = 'none'; }, cam);
  res.all = await avg('all');
  await page.evaluate(() => { window.__game.bloom.enabled = false; });
  res.noBloom = await avg('nobloom');
  await page.evaluate(() => { const g = window.__game; g.bloom.enabled = true; g.env.sky.visible = false; });
  res.noSky = await avg('nosky');
  await page.evaluate(() => { const g = window.__game; g.env.sky.visible = true; });
  await page.evaluate(() => { const g = window.__game; g.bloom.enabled = true; if (g.ao) g.ao.enabled = false; });
  res.noAO = await avg('noao');
  await page.evaluate(() => { const g = window.__game; if (g.ao) g.ao.enabled = true; g.env.ocean && (g.env.ocean.visible = false); const w = g.scene.getObjectByName('ocean') || g.scene.children.find((o) => o.userData?.kind === 'ocean'); if (w) w.visible = false; });
  res.noOcean = await avg('noocean');
}
