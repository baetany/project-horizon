// Where every story location resolves: ground height, water, inside a building.
export default async function (page, out, res) {
  await page.click('#titleMenu button[data-act="new"]');
  await new Promise((r) => setTimeout(r, 2500));
  res.points = await page.evaluate(async () => {
    const g = window.__game, S = g.story, chs = S.chapters;
    const out = [];
    for (const [ci, C] of (chs || []).entries()) {
      for (const [si, st] of C.steps.entries()) {
        const [type, ...a] = st;
        let spec = null, off = [0, 0];
        if (type === 'goto') spec = a[0]; else if (type === 'deliver') spec = a[1]; else if (type === 'hold') spec = a[0];
        else if (type === 'follow') spec = a[1]; else if (type === 'actor') { spec = a[1]; off = a[2] || off; } else if (type === 'car') { spec = a[2]; off = a[3] || off; }
        if (!spec) continue;
        const p = S.where(spec, off), y = g.ground.at(p.x, p.z, 999);
        const req = spec.road || (Array.isArray(spec) ? spec : null);
        out.push({ ch: ci + 1, si, type, x: Math.round(p.x), z: Math.round(p.z), y: +y.toFixed(1), water: y < -0.5, inside: g.col.insideBuilding(p.x, p.z, 0.3), road: !!p.road, snap: req ? Math.round(Math.hypot(req[0] - p.x, req[1] - p.z)) : null });
      }
    }
    return out;
  });
}
