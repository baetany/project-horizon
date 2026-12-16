// lighting diagnostic: renders the same road view with lighting terms toggled
export default async function (page, out, res) {
  await page.click('#titleMenu button[data-act="new"]');
  await new Promise((r) => setTimeout(r, 1500));
  const variants = JSON.parse(process.env.VARIANTS || '[["default",{}],["noEnv",{"env":0}],["noHemi",{"hemi":0}],["noSun",{"sun":0}]]');
  const view = JSON.parse(process.env.VIEW || '{"x":30,"y":25,"z":120,"yaw":0,"pitch":0.9,"hour":12.5}');
  for (const [name, v] of variants) {
    res[name] = await page.evaluate((v) => {
      const g = window.__game;
      g.env.setHour(v.hour ?? 12.5);
      g.debugCam = { ...v.view };
      g.__lightPatch = v;
      if (!g.__patched) {
        g.__patched = true;
        const orig = g.env.update.bind(g.env);
        g.env.update = (...a) => { orig(...a); const p = g.__lightPatch; if (p.hour !== undefined && false) ; if ('env' in p) g.scene.environmentIntensity = p.env; if ('hemi' in p) g.env.hemi.intensity = p.hemi; if ('sun' in p) g.env.sun.intensity = p.sun; };
      }
      return { envI: g.scene.environmentIntensity, hemi: g.env.hemi.intensity, sun: g.env.sun.intensity };
    }, { ...v, view, hour: v.hour ?? view.hour });
    await new Promise((r) => setTimeout(r, 2500));
    await page.screenshot({ path: `${out}/light-${name}.png` });
  }
}
