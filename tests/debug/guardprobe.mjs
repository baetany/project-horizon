// Arm poses: where the hands sit in the fist guard and when aiming a pistol or a rifle.
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
export default async function (page, out, res) {
  const ev = (fn, arg) => page.evaluate(fn, arg);
  await page.click('#titleMenu button[data-act="new"]');
  for (let i = 0; i < 60; i++) { await wait(500); const n = await ev(() => window.__game.avatars.loaded); if (n >= 6) break; }
  await ev(() => { const g = window.__game; g.missions.abort(true); if (g.story.dialog.open_) g.story.dialog.close(); g.story.S.ch = 99; g.player.place(-126, 296, 0); g.crime.S.cur = 'fist'; });
  const probe = () => ev(() => {
    const g = window.__game, h = g.player.human, inst = g.people.inst.get(h);
    if (!inst) return null;
    const b = g.people.bonesOf(inst), V = (o) => { const v = o.getWorldPosition(new (g.camera.position.constructor)()); const dx = v.x - h.x, dz = v.z - h.z; return { up: +(v.y - h.y).toFixed(2), fwd: +(dx * Math.sin(h.yaw) + dz * Math.cos(h.yaw)).toFixed(2), right: +(dx * -Math.cos(h.yaw) + dz * Math.sin(h.yaw)).toFixed(2) }; };
    return { guard: !!h.guard, chest: V(b.chest), neck: b.neck ? V(b.neck) : null, rU: V(b.rU), rF: V(b.rF), rH: V(b.rH), lU: V(b.lU), lF: V(b.lF), lH: V(b.lH) };
  });
  res.idle = await probe();
  await ev(() => { window.__game.crime.fightT = 30; });
  await wait(2500);
  res.guard = await probe();
  await ev(() => { const g = window.__game; g.camRig.yaw = g.player.yaw + Math.PI / 2; g.camRig.pitch = 0.05; });
  await wait(2000);
  await page.screenshot({ path: `${out}/guard.png` });
  // the same IK holds guns: check pistol and rifle aim still look right
  for (const w of ['pistol', 'rifle']) {
    await ev((w) => { const g = window.__game; g.crime.fightT = 0; g.crime.give(w, 60); g.crime.S.cur = w; g.camRig.yaw = g.player.yaw + 0.6; }, w);
    await page.keyboard.down('KeyC'); await wait(2500);
    res[w] = await probe();
    await page.screenshot({ path: `${out}/aim_${w}.png` });
    await page.keyboard.up('KeyC'); await wait(500);
  }
}
