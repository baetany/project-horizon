// Hide each top-level scene object in turn and read back one pixel.
export default async function (page, out, res) {
  await page.click('#titleMenu button[data-act="new"]');
  await new Promise((r) => setTimeout(r, 1500));
  const view = JSON.parse(process.env.VIEW);
  const [px, py] = JSON.parse(process.env.PX);
  res.children = await page.evaluate(({ v, px, py }) => {
    const g = window.__game; g.env.setHour(v.hour); g.debugCam = { ...v };
    g.__px = null;
    g.systems.push({ afterRender() { const gl = g.renderer.getContext(); const b = new Uint8Array(4); const h = gl.drawingBufferHeight, w = gl.drawingBufferWidth; gl.readPixels(Math.round(px * w), Math.round(h - py * h), 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, b); g.__px = [...b]; } });
    return g.scene.children.map((c, i) => i + ':' + (c.name || c.type) + ':' + (c.material?.type || '') + ':' + c.children.length);
  }, { v: view, px, py });
  await new Promise((r) => setTimeout(r, 2000));
  res.base = await page.evaluate(() => window.__game.__px);
  const n = res.children.length;
  res.hide = [];
  for (let i = 0; i < n; i++) {
    const vis = await page.evaluate((i) => { const c = window.__game.scene.children[i]; const was = c.visible; c.visible = false; return was; }, i);
    if (!vis) continue;
    await new Promise((r) => setTimeout(r, 900));
    const p = await page.evaluate((i) => { const g = window.__game; const r = g.__px; g.scene.children[i].visible = true; return r; }, i);
    res.hide.push(res.children[i] + ' => ' + p.join(','));
    await new Promise((r) => setTimeout(r, 600));
  }
}
