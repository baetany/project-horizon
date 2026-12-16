// Ground height along a line (env LINE=x0,z0,x1,z1) plus a top-down shot.
export default async function (page, out, res) {
  await page.click('#titleMenu button[data-act="new"]');
  await new Promise((r) => setTimeout(r, 2000));
  const [x0, z0, x1, z1] = process.env.LINE.split(',').map(Number);
  res.line = await page.evaluate(([x0, z0, x1, z1]) => {
    const g = window.__game, out = [];
    for (let i = 0; i <= 20; i++) { const x = x0 + (x1 - x0) * i / 20, z = z0 + (z1 - z0) * i / 20; out.push([Math.round(x), Math.round(z), +g.ground.at(x, z, 999).toFixed(1), g.col.insideBuilding(x, z, 0) ? 'B' : '']); }
    g.missions.abort(true);
    g.env.setHour(13);
    g.debugCam = { x: (x0 + x1) / 2 - 60, y: 120, z: (z0 + z1) / 2 - 60, yaw: Math.PI / 4, pitch: 0.95 };
    return out;
  }, [x0, z0, x1, z1]);
  await new Promise((r) => setTimeout(r, 3000));
  await page.screenshot({ path: `${out}/line.png` });
}
