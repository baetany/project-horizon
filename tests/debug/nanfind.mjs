// Render the beach view into a half-float target and look for NaN/Inf pixels; then find which object makes them.
export default async function (page, out, res) {
  await page.click('#titleMenu button[data-act="new"]');
  await new Promise((r) => setTimeout(r, 2500));
  const cam = { x: 985, y: 3, z: -170, yaw: Math.PI / 2, pitch: 0.18 };
  await page.evaluate((c) => { const g = window.__game; g.missions.abort(true); if (g.story.dialog.open_) g.story.dialog.close(); g.env.setHour(15); g.env.setWeather('clear', true); g.env.autoWeather = false; g.debugCam = c; }, cam);
  await new Promise((r) => setTimeout(r, 4000));
  Object.assign(res, await page.evaluate(() => {
    const g = window.__game, THREE = g.THREE || window.THREE;
    const r = g.renderer, w = 320, h = 180;
    const rt = new g.composer.renderTarget1.constructor(w, h, { type: 1016 /* HalfFloatType */ });
    const scan = () => {
      r.setRenderTarget(rt); r.render(g.scene, g.camera); r.setRenderTarget(null);
      const buf = new Uint16Array(w * h * 4); r.readRenderTargetPixels(rt, 0, 0, w, h, buf);
      let bad = 0, first = null;
      for (let i = 0; i < buf.length; i++) if ((buf[i] & 0x7c00) === 0x7c00) { bad++; if (!first) first = [(i >> 2) % w, Math.floor((i >> 2) / w), i & 3, buf[i].toString(16)]; }
      return { bad, first };
    };
    const scanRT = (t) => { const W = t.width, H = t.height; const buf = new Uint16Array(W * H * 4); r.readRenderTargetPixels(t, 0, 0, W, H, buf); let bad = 0, first = null; for (let i = 0; i < buf.length; i++) if ((buf[i] & 0x7c00) === 0x7c00) { bad++; if (!first) first = [(i >> 2) % W, Math.floor((i >> 2) / W), i & 3, buf[i].toString(16)]; } return { W, H, bad, first }; };
    const P = g.composer.passes, en = P.map((p) => p.enabled);
    P.forEach((p, i) => { p.enabled = i === 0; });
    const rts = P[0].renderToScreen; P[0].renderToScreen = false;
    const aoRuns = [];
    for (let k = 0; k < 4; k++) { g.composer.render(0.016); aoRuns.push([scanRT(g.composer.readBuffer), scanRT(g.composer.writeBuffer)]); }
    P[0].renderToScreen = rts; P.forEach((p, i) => { p.enabled = en[i]; });
    const base = scan(); base.ao = aoRuns; base.passes = P.map((p) => p.constructor.name + ':' + p.enabled);
    const found = [];
    if (base.bad) {
      // hide top-level children one by one
      for (const o of g.scene.children) {
        if (!o.visible) continue;
        o.visible = false; const s = scan(); o.visible = true;
        if (s.bad < base.bad) found.push({ name: o.name, type: o.type, n: o.children.length, mat: o.material?.type || o.material?.name, bad: s.bad });
      }
    }
    return { base, found };
  }));
}
