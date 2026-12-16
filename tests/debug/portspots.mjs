// Candidate spots near the port: dry land, outside buildings, next to a wall.
export default async function (page, out, res) {
  await page.click('#titleMenu button[data-act="new"]');
  await new Promise((r) => setTimeout(r, 2500));
  res.spots = await page.evaluate(() => {
    const g = window.__game, P = g.city.pois;
    const info = (x, z) => ({ y: +g.ground.at(x, z, 999).toFixed(1), inside: g.col.insideBuilding(x, z, 0.5) });
    const pois = Object.fromEntries(Object.entries(P).map(([k, v]) => [k, [Math.round(v.x), Math.round(v.z)]]));
    const c = P.port || { x: 990, z: 790 }, out = [];
    for (let x = c.x - 160; x <= c.x + 160; x += 8) for (let z = c.z - 160; z <= c.z + 160; z += 8) {
      const a = info(x, z);
      if (a.inside || a.y < 0) continue;
      let wall = 99;
      for (const [dx, dz] of [[4, 0], [-4, 0], [0, 4], [0, -4], [7, 0], [-7, 0], [0, 7], [0, -7]]) if (g.col.insideBuilding(x + dx, z + dz, 0)) wall = Math.min(wall, Math.hypot(dx, dz));
      if (wall < 99) out.push([x, z, wall]);
    }
    return { pois, n: out.length, sample: out.filter((_, i) => i % 3 === 0).slice(0, 80) };
  });
}
