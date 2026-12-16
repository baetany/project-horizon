// Chapter 3 opening: where the speaker stands, which body it wears, where it faces.
export default async function (page, out, res) {
  await page.click('#titleMenu button[data-act="new"]');
  for (let i = 0; i < 120; i++) { await new Promise((r) => setTimeout(r, 500)); const n = await page.evaluate(() => window.__game.avatars.loaded); if (n >= 30) break; }
  await page.evaluate(() => { const g = window.__game; g.missions.abort(true); g.env.setHour(15); const st = g.story.startOf(2); g.player.place(st.x, st.z + 2, 0); g.missions.start('story', { ch: 2 }); });
  for (let i = 0; i < 60; i++) { await new Promise((r) => setTimeout(r, 500)); if (await page.evaluate(() => window.__game.story.dialog.open_)) break; }
  await new Promise((r) => setTimeout(r, 4000));
  await page.screenshot({ path: `${out}/talk.png` });
  res.actor = await page.evaluate(() => {
    const g = window.__game, a = g.story.actors.get('jet'), P = g.player, h = a.h;
    return { actor: { x: h.x.toFixed(1), z: h.z.toFixed(1), yaw: h.yaw.toFixed(2), avatar: h.avatar, body: h.body?.id || h.av?.id || h.realId || null, keys: Object.keys(h).slice(0, 40) }, player: { x: P.x.toFixed(1), z: P.z.toFixed(1), yaw: P.yaw.toFixed(2), hyaw: P.human.yaw.toFixed(2), av: P.human.avatar }, toPlayer: Math.atan2(P.x - h.x, P.z - h.z).toFixed(2), has: g.avatars.has('m_casual8'), tmpl: g.avatars.templates.has('m_casual8') };
  });
}
