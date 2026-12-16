// Count downward-facing triangles in ground-type city meshes (should be ~0).
export default async function (page, out, res) {
  res.down = await page.evaluate(() => {
    const g = window.__game, out = {};
    for (const m of g.city.meshes) {
      const k = m.userData.kind; const p = m.geometry.attributes.position.array;
      out[k] = out[k] || [0, 0];
      for (let i = 0; i < p.length; i += 9) {
        const ux = p[i + 3] - p[i], uy = p[i + 4] - p[i + 1], uz = p[i + 5] - p[i + 2];
        const vx = p[i + 6] - p[i], vy = p[i + 7] - p[i + 1], vz = p[i + 8] - p[i + 2];
        const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
        const l = Math.hypot(nx, ny, nz) || 1;
        out[k][1]++;
        if (ny / l < -0.5) out[k][0]++;
      }
    }
    return out;
  });
}
