// Smoke test: boots the game in headless Chromium (SwiftShader WebGL), starts a
// new game, runs scripted actions and saves screenshots + console errors.
// Usage: node tests/smoke.mjs [outDir] [scenario]
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
let chromium;
try { ({ chromium } = require('playwright')); } catch { ({ chromium } = require('/opt/node-tools/node_modules/playwright')); }
import { spawn } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';

const out = process.argv[2] || 'tests/out';
const scenario = process.argv[3] || 'basic';
mkdirSync(out, { recursive: true });
const port = 8000 + Math.floor(Math.random() * 900);
const server = spawn('node', ['tools/serve.mjs', String(port)], { stdio: 'ignore' });
await new Promise((r) => setTimeout(r, 600));

const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const page = await browser.newPage({ viewport: { width: +(process.env.W || 1280), height: +(process.env.H || 720) } });
if (process.env.Q) await page.addInitScript((q) => { try { localStorage.setItem('horizon.settings.v1', JSON.stringify({ quality: +q, adaptive: false })); } catch (e) { /* ignore */ } }, process.env.Q);
const errors = [], logs = [];
page.on('console', (m) => { const t = m.text(); if (m.type() === 'error') errors.push(t); else logs.push(t); });
page.on('pageerror', (e) => errors.push('PAGEERROR ' + e.message));
page.on('requestfailed', (r) => {
  const url = r.url(), why = r.failure()?.errorText || '';
  if (url.includes('fonts.g')) return;
  // switching radio station swaps the song file, and the browser drops the half-loaded one
  if (why === 'net::ERR_ABORTED' && /\/audio\/radio\/.+\.mp3$/.test(url)) { logs.push('[Horizon] radio download dropped ' + url); return; }
  errors.push('REQFAIL ' + url + ' ' + why);
});

const t0 = Date.now();
await page.goto(`http://localhost:${port}/index.html`);
await page.waitForFunction(() => document.getElementById('boot').classList.contains('hidden') || !document.getElementById('fatal').classList.contains('hidden'), null, { timeout: 240000 });
const bootMs = Date.now() - t0;
const fatal = await page.evaluate(() => !document.getElementById('fatal').classList.contains('hidden') && document.getElementById('fatalMsg').textContent);
const result = { bootMs, fatal, scenario };
if (!fatal) {
  await page.screenshot({ path: `${out}/01-title.png` });
  const steps = (await import(`./scenarios.mjs`)).default[scenario];
  if (steps) await steps(page, out, result);
  result.stats = await page.evaluate(() => {
    const g = window.__game;
    return { fps: g.fps, calls: g.renderer.info.render.calls, tris: g.renderer.info.render.triangles, geos: g.renderer.info.memory.geometries, tex: g.renderer.info.memory.textures, logErrors: g.__logErrors?.() };
  });
}
result.errors = errors.slice(0, 40);
result.logs = logs.filter((l) => l.includes('Horizon')).slice(0, 40);
writeFileSync(`${out}/result.json`, JSON.stringify(result, null, 2));
console.log(JSON.stringify(result, null, 2));
await browser.close();
server.kill();
