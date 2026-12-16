export default async function (page, out, res) {
  await page.click('#titleMenu button[data-act="new"]');
  await new Promise((r) => setTimeout(r, 1500));
  const view = JSON.parse(process.env.VIEW);
  res.lights = await page.evaluate((v) => {
    const g = window.__game; g.env.setHour(v.hour); g.debugCam = { ...v };
    const L = []; g.scene.traverse((o) => { if (o.isLight) L.push([o.type, +o.intensity.toFixed(2), o.visible]); });
    const m = g.city.meshes.find((x) => x.userData.kind === 'paved').material;
    return { L, envI: g.scene.environmentIntensity, paved: { emissive: m.emissive.getHexString(), envMap: !!m.envMap, rough: m.roughness, metal: m.metalness }, exposure: g.renderer.toneMappingExposure, composer: !!g.composer };
  }, view);
  const modes = JSON.parse(process.env.MODES || '["all","none","sunOnly","ambOnly"]');
  for (const mode of modes) {
    await page.evaluate((mode) => {
      const g = window.__game;
      if (!g.__p2) { g.__p2 = true; const orig = g.env.update.bind(g.env); g.env.update = (...a) => { orig(...a); const md = g.__mode; g.scene.traverse((o) => { if (!o.isLight) return; if (md === 'none') o.intensity = 0; if (md === 'sunOnly' && o !== g.env.sun) o.intensity = 0; if (md === 'ambOnly' && o === g.env.sun) o.intensity = 0; }); if (md !== 'all') g.scene.environmentIntensity = md === 'ambOnly' ? g.scene.environmentIntensity : 0; }; }
      g.__mode = mode; if (mode.endsWith('NoCull')) { g.city.meshes.forEach((m) => { m.frustumCulled = false; }); g.terrain.group.traverse((m) => { m.frustumCulled = false; }); g.__mode = mode.replace('NoCull', ''); }
    }, mode);
    await new Promise((r) => setTimeout(r, 2500));
    await page.screenshot({ path: `${out}/p2-${mode}.png` });
  }
}
