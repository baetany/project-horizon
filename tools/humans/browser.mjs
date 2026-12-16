// Small helper: open a headless Chromium page that can import three.js
// modules and read local files through http://local/<root-name>/...
import { createRequire } from 'module';
import fs from 'fs';
import path from 'path';
const require = createRequire(import.meta.url);
let pw;
try { pw = require('playwright'); } catch { pw = require('/opt/node-tools/node_modules/playwright'); }

const MIME = { '.js': 'text/javascript', '.mjs': 'text/javascript', '.html': 'text/html', '.json': 'application/json', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp' };

export async function openPage(roots) {
  const browser = await pw.chromium.launch({ args: ['--no-sandbox'] });
  const page = await browser.newPage();
  page.on('console', (m) => { const t = m.text(); if (!t.includes('THREE.') || m.type() === 'error') console.log('[page]', t.slice(0, 400)); });
  page.on('pageerror', (e) => console.log('[pageerror]', e.message));
  await page.route('http://local/**', async (route) => {
    const url = new URL(route.request().url());
    const parts = decodeURIComponent(url.pathname).split('/').filter(Boolean);
    const root = roots[parts.shift()];
    if (!root) return route.fulfill({ status: 404, body: 'no root' });
    const file = path.join(root, ...parts);
    if (!file.startsWith(root) || !fs.existsSync(file)) return route.fulfill({ status: 404, body: 'missing ' + file });
    route.fulfill({ status: 200, body: fs.readFileSync(file), headers: { 'content-type': MIME[path.extname(file)] || 'application/octet-stream', 'access-control-allow-origin': '*' } });
  });
  await page.goto('http://local/page/index.html');
  return { browser, page };
}
