// Multiplayer test: two headless pages play together.
//  MODE=room  -> mock of the Claude room capability over BroadcastChannel
//  MODE=peer  -> real PeerJS (needs 0.peerjs.com reachable)
// Usage: MODE=room node tests/mp.mjs tests/out/mp
import { createRequire } from 'node:module';
import { spawn } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
const require = createRequire(import.meta.url);
let chromium;
try { ({ chromium } = require('playwright')); } catch { ({ chromium } = require('/opt/node-tools/node_modules/playwright')); }

const out = process.argv[2] || 'tests/out/mp';
const MODE = process.env.MODE || 'room';
mkdirSync(out, { recursive: true });
const port = 8000 + Math.floor(Math.random() * 900);
const server = spawn('node', ['tools/serve.mjs', String(port)], { stdio: 'ignore' });
await new Promise((r) => setTimeout(r, 600));
const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const ctx = await browser.newContext({ viewport: { width: 480, height: 270 } });
await ctx.addInitScript(() => { try { localStorage.setItem('horizon.settings.v1', JSON.stringify({ quality: 0, adaptive: false })); } catch { /* ignore */ } });
if (MODE === 'room') {
  await ctx.addInitScript(() => {
    function makeRoom(name) {
      const bc = new BroadcastChannel('mockroom-' + name);
      const me = 'p' + Math.random().toString(36).slice(2, 8);
      const peers = new Map();
      let mine = {};
      const pub = () => bc.postMessage({ type: 'presence', id: me, presence: mine });
      bc.onmessage = (e) => { const d = e.data; if (d.type === 'presence') peers.set(d.id, { presence: d.presence, updatedAt: Date.now() }); if (d.type === 'leave') peers.delete(d.id); };
      setInterval(pub, 400);
      window.__mockRoomMax = 0;
      return {
        presence: async (patch) => {
          const next = { ...mine, ...patch };
          for (const k in patch) if (patch[k] === null) delete next[k];
          const size = new TextEncoder().encode(JSON.stringify(next)).length;
          window.__mockRoomMax = Math.max(window.__mockRoomMax, size);
          if (size > 4096) { const e = new Error('too large'); e.code = 'presence_too_large'; throw e; }
          mine = next; pub();
        },
        peers: () => [{ peer: me, isMe: true, sameTab: true, presence: mine, updatedAt: Date.now() }, ...[...peers].map(([id, p]) => ({ peer: id, by: 'user-' + id, isMe: false, sameTab: false, kind: 'user', presence: p.presence, updatedAt: p.updatedAt }))],
        onPeers: () => () => {},
        connected: () => true,
        join: async (n) => makeRoom(n),
        leave: () => { bc.postMessage({ type: 'leave', id: me }); bc.close(); },
      };
    }
    window.claude = { use: async (n) => (n === 'room' ? makeRoom('lobby') : null) };
  });
}
const errors = [];
const pages = [];
for (let i = 0; i < 2; i++) {
  const p = await ctx.newPage();
  p.on('console', (m) => { if (m.type() === 'error') errors.push(`[${i}] ` + m.text()); });
  p.on('pageerror', (e) => errors.push(`[${i}] PAGEERROR ` + e.message));
  await p.goto(process.env.BASE_URL || `http://localhost:${port}/index.html`);
  pages.push(p);
}
for (const p of pages) await p.waitForFunction(() => document.getElementById('boot').classList.contains('hidden'), null, { timeout: 300000 });
const [A, B] = pages;
const res = { mode: MODE };
const ev = (p, fn, arg) => p.evaluate(fn, arg);
const simWait = async (p, s) => { const t0 = await ev(p, () => window.__game.time); await p.waitForFunction((t) => window.__game.time > t, t0 + s, { timeout: 300000 }); };
for (const [i, p] of pages.entries()) {
  await ev(p, (n) => { window.__game.settings.playerName = n; }, i ? '민준' : '하늘');
  await p.click('#titleMenu button[data-act="new"]');
}
await new Promise((r) => setTimeout(r, 3000));
if (MODE === 'peer') {
  const code = String(Math.floor(100000 + Math.random() * 900000));
  res.host = await ev(A, (c) => window.__game.mp.peerHost(c), code);
  res.join = await ev(B, (c) => window.__game.mp.peerJoin(c), code);
}
// put B next to A so they can see each other
await ev(B, () => { const g = window.__game; g.missions.abort(true); g.player.place(g.player.x + 6, g.player.z + 2, 0); });
await ev(A, () => window.__game.missions.abort(true));
await simWait(A, 3); await simWait(B, 1);
res.aSees = await ev(A, () => { const g = window.__game; const r = [...g.mp.remotes.values()][0]; return { n: g.mp.remotes.size, name: r?.name, dist: r ? Math.round(Math.hypot(r.x - g.player.x, r.z - g.player.z)) : null, connected: g.mp.connected, isGuest: g.mp.isGuest }; });
res.bSees = await ev(B, () => { const g = window.__game; const r = [...g.mp.remotes.values()][0]; return { n: g.mp.remotes.size, name: r?.name, connected: g.mp.connected, isGuest: g.mp.isGuest }; });
// chat + wave from A
await ev(A, () => { const g = window.__game; g.mp.chat('안녕! 같이 드라이브 가자'); g.mp.event('wave'); });
await simWait(B, 2);
res.bChat = await ev(B, () => document.getElementById('chatLog').textContent);
// A drives its car; B should see a remote car moving
await ev(A, (bike) => { const g = window.__game; let v = g.places.activeVehicle(); if (bike) v = g.vehicles.spawn('falcon', { x: g.player.x + 3, z: g.player.z, yaw: 0, kind: 'parked', color: '#d6352b' }); g.player.place(v.x + 2.5, v.z, 0); g.vehicles.enter(v); }, !!process.env.BIKE);
await A.keyboard.down('KeyW'); await simWait(A, 3); await A.keyboard.up('KeyW');
await simWait(B, 1.5);
res.bSeesCar = await ev(B, () => { const g = window.__game; const r = [...g.mp.remotes.values()][0]; return r && r.car ? { model: r.car.model.id, speedKmh: Math.round(r.car.speed * 3.6), inList: g.vehicles.list.includes(r.car), rider: r.human.visible ? r.human.state : 'hidden' } : null; });
// helicopter: A gets out, boards the helicopter (moved next to A) and climbs; B should see it in the air
if (process.env.AIR) {
  await ev(A, () => { const g = window.__game; const v = g.player.vehicle; if (v) { v.vx = v.vz = 0; v.speed = 0; g.vehicles.exit(); } const h = g.aircraft.h; h.x = g.player.x + 8; h.z = g.player.z; h.y = g.aircraft.groundAt(h.x, h.z, 999); g.player.place(h.x, h.z + 3, 0); g.aircraft.board(); h.spin = 1; });
  await A.keyboard.down('Space'); await simWait(A, 3); await A.keyboard.up('Space');
  await A.keyboard.down('KeyW'); await simWait(A, 2); await A.keyboard.up('KeyW');
  await simWait(B, 1.5);
  res.bSeesHeli = await ev(B, () => { const g = window.__game; const r = [...g.mp.remotes.values()][0]; const m = r?.heli; const a = window.__game; return m ? { visible: m.visible, alt: Math.round(m.position.y - a.ground.at(m.position.x, m.position.z, 999)), human: r.human.visible, car: !!r.car } : null; });
  res.aHeli = await ev(A, () => { const h = window.__game.aircraft.h; return { alt: Math.round(h.y - window.__game.aircraft.groundAt(h.x, h.z, h.y)), kmh: Math.round(h.speed * 3.6) }; });
  await B.screenshot({ path: `${out}/B-heli.png` });
  // A bails out with a parachute and opens it; B should see the canopy
  await ev(A, () => { const h = window.__game.aircraft.h; h.y += 120; });
  await A.keyboard.press('KeyF'); await simWait(A, 1);
  await A.keyboard.press('Space'); await simWait(A, 2);
  await simWait(B, 1.5);
  res.aChute = await ev(A, () => { const p = window.__game.player; return p.chute ? { open: p.chute.open, state: p.human.state } : null; });
  res.bSeesChute = await ev(B, () => { const r = [...window.__game.mp.remotes.values()][0]; return { canopy: !!r?.canopy?.visible, state: r?.human.state, heliPilotless: !!r?.heli?.visible }; });
}
// world host sync: host sets weather and time; guest follows
const host = res.aSees.isGuest ? B : A, guest = host === A ? B : A;
await ev(host, () => { const g = window.__game; g.env.setWeather('rain'); g.env.setHour(20); g.mp.syncWorld(); });
await simWait(guest, 2);
res.guestWorld = await ev(guest, () => ({ weather: window.__game.env.weather, hour: Math.round(window.__game.env.hour * 10) / 10 }));
res.maxPresenceBytes = await ev(A, () => window.__mockRoomMax || null);
// long Korean chat spam must not break sync (presence size cap)
await ev(A, () => { for (let i = 0; i < 8; i++) window.__game.mp.chat('가나다라마바사아자차카타파하'.repeat(8)); });
await simWait(A, 1.5);
res.maxPresenceBytesAfterSpam = await ev(A, () => window.__mockRoomMax || null);
await A.screenshot({ path: `${out}/A.png` });
await B.screenshot({ path: `${out}/B.png` });
// B leaves: A should drop the remote
if (MODE === 'room') await B.close(); else await ev(B, () => window.__game.mp.leave());
await new Promise((r) => setTimeout(r, MODE === 'room' ? 17000 : 4000));
await simWait(A, 0.5);
res.aAfterLeave = await ev(A, () => window.__game.mp.remotes.size);
res.errors = errors.slice(0, 30);
writeFileSync(`${out}/result.json`, JSON.stringify(res, null, 2));
console.log(JSON.stringify(res, null, 2));
await browser.close();
server.kill();
