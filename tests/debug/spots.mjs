// Screenshots of story spots from a low camera (env SPOTS=[[label,x,z,yaw],...]).
export default async function (page, out, res) {
  await page.click('#titleMenu button[data-act="new"]');
  await new Promise((r) => setTimeout(r, 2500));
  await page.evaluate(() => { const g = window.__game; g.missions.abort(true); g.env.setHour(13); g.env.setWeather('clear', true); g.env.autoWeather = false; });
  res.spots = [];
  for (const [label, x, z, yaw] of JSON.parse(process.env.SPOTS)) {
    const info = await page.evaluate(([x, z, yaw]) => {
      const g = window.__game, y = g.ground.at(x, z, 999);
      g.player.place(x + 30, z + 30, 0);
      g.vehicles.spawn('vanta', { x, z, yaw: 0, kind: 'parked', color: '#ff2a6d' });
      g.debugCam = { x: x - Math.sin(yaw) * 22, y: y + 30, z: z - Math.cos(yaw) * 22, yaw, pitch: 0.92 };
      return { y, inside: g.col.insideBuilding(x, z, 0.3) };
    }, [x, z, yaw]);
    await new Promise((r) => setTimeout(r, 2500));
    await page.screenshot({ path: `${out}/${label}.png` });
    res.spots.push({ label, ...info });
  }
}
