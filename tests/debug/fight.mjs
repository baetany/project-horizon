// Street fight: punches turn you to the person in front and step you in,
// jab and cross rock them back, the hook puts them down, onlookers film it
// or call the police, and a brave one fights back against your guard.
// Children can't be hurt: punches and shots go past them.
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
export default async function (page, out, res) {
  const ev = (fn, arg) => page.evaluate(fn, arg);
  const until = async (cond, simSecs) => {
    const t0 = await ev(() => window.__game.time);
    for (let i = 0; i < 600; i++) {
      await wait(120);
      const [t, ok] = await ev((c) => [window.__game.time, !!new Function('g', 'return ' + c)(window.__game)], cond);
      if (ok || t - t0 > simSecs) return ok;
    }
    return false;
  };
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e).slice(0, 300)));
  await page.click('#titleMenu button[data-act="new"]');
  for (let i = 0; i < 60; i++) { await wait(500); const n = await ev(() => window.__game.avatars.loaded); if (n >= 6) break; }
  await ev(() => {
    const g = window.__game; g.missions.abort(true); if (g.story.dialog.open_) g.story.dialog.close();
    g.env.setHour(15); g.env.setWeather('clear', true); g.env.autoWeather = false;
    g.story.S.ch = 99;
    g.player.place(-126, 296, 0);
    g.crime.S.cur = 'fist';
    // count what happens
    window.__fight = { kinds: [], npcPunches: 0 };
    const c = g.crime, m = c.melee.bind(c), np = c.npcPunch.bind(c);
    c.melee = (w) => { m(w); window.__fight.kinds.push(c.meleeKind); };
    c.npcPunch = (q, k) => { window.__fight.npcPunches++; return np(q, k); };
  });
  await until('g.npc.peds.length >= 20', 8);
  // fight where people actually are: next to the person with the most others around them
  res.spot = await ev(() => {
    const g = window.__game, ps = g.npc.peds.filter((q) => !q.injured);
    let best = ps[0], bn = -1;
    for (const q of ps) { const n = ps.filter((o) => Math.hypot(o.x - q.x, o.z - q.z) < 20).length; if (n > bn) { bn = n; best = q; } }
    g.player.place(best.x - 2, best.z - 2, 0);
    return { x: Math.round(best.x), z: Math.round(best.z), within20: bn };
  });
  await wait(1500);
  // a target off to the side and a step out of reach
  res.setup = await ev(() => {
    const g = window.__game, p = g.player;
    const list = g.npc.peds.filter((q) => !q.injured).sort((a, b) => Math.hypot(a.x - p.x, a.z - p.z) - Math.hypot(b.x - p.x, b.z - p.z));
    const T = list[0];
    window.__T = T; window.__fightT0 = T; window.__B = list[1];
    T.brave = false; T.mode = 'idle'; T.idleDur = 60; T.t = 0; T.h.state = 'idle'; T.vx = T.vz = 0;
    const a = g.camRig.yaw + 0.8;
    T.h.x = p.x + Math.sin(a) * 2.6; T.h.z = p.z + Math.cos(a) * 2.6; T.h.y = p.y;
    p.yaw = g.camRig.yaw; p.human.yaw = p.yaw; p.vx = p.vz = 0;
    const off = Math.atan2(T.x - p.x, T.z - p.z) - p.yaw;
    return { dist: +Math.hypot(T.x - p.x, T.z - p.z).toFixed(2), offDeg: Math.round(off * 180 / Math.PI) };
  });
  const read = () => ev(() => {
    const g = window.__game, p = g.player, T = window.__T;
    const dir = Math.atan2(T.x - p.x, T.z - p.z);
    let off = (dir - p.yaw) % (Math.PI * 2); if (off > Math.PI) off -= Math.PI * 2; if (off < -Math.PI) off += Math.PI * 2;
    return { state: T.h.state, hp: +(T.hp ?? 1).toFixed(2), dist: +Math.hypot(T.x - p.x, T.z - p.z).toFixed(2), faceOffDeg: Math.round(off * 180 / Math.PI), guard: !!p.human.guard, kind: p.human.punchKind };
  });
  const punch = async () => {
    await until('g.crime.fireT <= 0', 2);
    await page.keyboard.press('KeyX');
    await until('g.crime.meleeHitT <= 0', 1);
  };
  await punch();
  res.jab = await read();
  await punch();
  res.cross = await read();
  await punch();
  res.hook = await read();
  await page.screenshot({ path: `${out}/hook.png` });
  res.kinds = await ev(() => window.__fight.kinds.slice());
  // onlookers
  res.near24 = await ev(() => { const g = window.__game, p = g.player; return g.npc.peds.filter((q) => Math.hypot(q.x - p.x, q.z - p.z) < 24).length; });
  await until('g.npc.peds.some((q) => q.mode === "watch")', 2);
  res.crowd = await ev(() => {
    const ps = window.__game.npc.peds;
    return { filming: ps.filter((q) => q.mode === 'watch' && !q.calling).length, calling: ps.filter((q) => q.mode === 'watch' && q.calling).length, fleeing: ps.filter((q) => q.mode === 'flee').length };
  });
  // look at the crowd from the side
  await ev(() => { const g = window.__game; g.camRig.yaw += 1.6; g.camRig.pitch = 0.18; });
  await wait(2500);
  await page.screenshot({ path: `${out}/crowd.png` });
  res.wanted = await until('g.crime.level >= 1', 8);
  // a brave one punches back, and the player's guard soaks some of it
  res.brave = await ev(() => {
    const g = window.__game, p = g.player, B = window.__B;
    g.crime.clearWanted(true);
    B.brave = true; B.injured = false; B.hp = 1; B.mode = 'idle'; B.idleDur = 60; B.t = 0; B.h.state = 'idle'; B.vx = B.vz = 0;
    B.h.x = p.x + Math.sin(p.yaw) * 1.3; B.h.z = p.z + Math.cos(p.yaw) * 1.3; B.h.y = p.y;
    window.__T = B;
    g.crime.comboT = 0;
    return { hp0: +g.crime.S.health.toFixed(3) };
  });
  await punch();
  await page.screenshot({ path: `${out}/jab.png` });
  res.braveAfter = await ev(() => { const B = window.__B; return { mode: B.mode, state: B.h.state }; });
  await until('window.__fight.npcPunches >= 2', 10);
  res.braveFight = await ev(() => {
    const g = window.__game, B = window.__B;
    return { mode: B.mode, guard: !!B.h.guard, npcPunches: window.__fight.npcPunches, playerGuard: !!g.player.human.guard, hp: +g.crime.S.health.toFixed(3) };
  });
  await ev(() => { const g = window.__game; g.camRig.yaw -= 1.2; g.camRig.pitch = 0.1; });
  await wait(2000);
  await page.screenshot({ path: `${out}/brawl.png` });
  // a child right in front: the punch finds no one and a shot passes by
  res.child = await ev(() => {
    const g = window.__game, p = g.player, B = window.__B, T = window.__T;
    for (const q of [B, window.__fightT0]) if (q) { q.mode = 'ring'; q.h.guard = false; q.h.x += 40; }
    const C = g.npc.peds.find((q) => q !== B && q !== window.__fightT0 && !q.injured && q.h.state !== 'down');
    window.__C = C; C.h._av = 'm_child'; C.mode = 'idle'; C.idleDur = 60; C.t = 0; C.h.state = 'idle'; C.hp = 1; C.vx = C.vz = 0;
    p.yaw = g.camRig.yaw; p.human.yaw = p.yaw; p.vx = p.vz = 0;
    C.h.x = p.x + Math.sin(p.yaw) * 1.3; C.h.z = p.z + Math.cos(p.yaw) * 1.3; C.h.y = p.y;
    g.crime.comboT = 0; g.crime.fightT = 0;
    const shot = g.crime.castShot(p.x, p.y + 1.3, p.z, Math.sin(p.yaw), 0, Math.cos(p.yaw), 0.3, 6);
    return { shotHitsChild: shot.target === C };
  });
  await punch();
  await punch();
  res.childAfter = await ev(() => { const C = window.__C; return { hp: C.hp, state: C.h.state, mode: C.mode }; });
  // a car clipping a child: the child jumps clear and runs, an adult goes down
  res.carHit = await ev(() => {
    const g = window.__game, C = window.__C, V = g.vehicles, push = V.pushCircleOut;
    const A = g.npc.peds.find((q) => q !== C && !q.injured && q.h.state !== 'down' && !/child/.test(q.h._av || ''));
    const car = { speed: 10, vx: 10, vz: 0, x: 0, z: 0, kind: 'npc' };
    V.pushCircleOut = (x, z) => ({ hit: Object.assign(car, { x: x - 1, z }), x, z });
    try { g.npc.carHit(C); g.npc.carHit(A); } finally { V.pushCircleOut = push; }
    return { child: { state: C.h.state, mode: C.mode }, adult: { state: A.h.state } };
  });
  res.audioErr = await ev(() => window.__game.audio.lastErr || null);
  res.pageErrors = errors;
}
