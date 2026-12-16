// End-to-end check used by `npm test`: builds nothing (run `npm run build`
// first), boots the game in headless Chromium and runs the full gameplay
// scenario, then asserts the results. Exit code 1 on any failure.
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';

const out = 'tests/out/e2e';
const env = { ...process.env, W: process.env.W || '960', H: process.env.H || '540', Q: process.env.Q || '0' };
const r = spawnSync('node', ['tests/smoke.mjs', out, 'game'], { env, stdio: 'inherit', timeout: 1500000 });
if (r.status !== 0) { console.error('smoke run failed'); process.exit(1); }
const res = JSON.parse(readFileSync(`${out}/result.json`, 'utf8'));
const checks = [
  ['boots without fatal error', !res.fatal],
  ['no console/page errors', res.errors.length === 0],
  ['story chapter 1 opens a new game', /^story/.test(res.storyAutoStart || '')],
  ['tutorial starts', /^tutorial/.test(res.tutorialStart || '')],
  ['enters own car with F', res.inCar === true],
  ['car accelerates', res.speedKmh > 15],
  ['tutorial completes with reward', res.tutorialDone?.done === true && res.tutorialMoney > 0],
  ['map opens', res.mapOpen === true],
  ['Esc closes map without pausing', res.mapClosed === true],
  ['pause menu opens', res.paused === true],
  ['manual save to slot 1', Array.isArray(res.slots) && res.slots.includes('1:ok')],
  ['load restores money', res.loadOk === true && res.moneyAfterLoad === res.tutorialDone?.money],
  ['mod shop applies paint, spoiler, engine', res.modResult?.spoiler === true && res.modResult?.engine === 1],
  ['dealership opens and sells a car', res.dealerOpen === '호라이즌 모터스' && res.bought?.cars?.includes('kestrel') && res.bought?.spawned],
  ['photo mode takes a photo', res.photoOn === true && /^1 /.test(res.photos || '')],
  ['Esc leaves photo mode without pausing', res.photoOffNotPaused === true],
  ['phone opens', res.phoneOpen === true],
  ['taxi mission starts', /^taxi/.test(res.taxi || '')],
  ['delivery mission starts', /^delivery/.test(res.delivery || '')],
  ['race starts with AI rivals', /racers 3/.test(res.race || '')],
  ['tour mission starts', /^tour/.test(res.m_tour || '')],
  ['safe-driving mission starts', /^safe/.test(res.m_safe || '')],
  ['photo mission starts', /^photo/.test(res.m_photo || '')],
  ['multiplayer panel opens', /PeerJS|공유/.test(res.multiPanel || '')],
  ['corrupted saves do not crash', res.corrupt && res.corrupt.slot3 === 'null'],
  ['road/ground faces point up', res.downFacing && res.downFacing.road === 0 && res.downFacing.nat === 0 && res.downFacing.mark === 0],
];
let fail = 0;
for (const [name, ok] of checks) { console.log((ok ? 'PASS ' : 'FAIL ') + name); if (!ok) fail++; }
console.log(`${checks.length - fail}/${checks.length} passed`);
process.exit(fail ? 1 : 0);
