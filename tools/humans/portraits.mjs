// Render dialogue portraits: node tools/humans/portraits.mjs id1,id2,... outdir
import { openPage } from './browser.mjs';
import path from 'path';
import fs from 'fs';
const HERE = path.dirname(new URL(import.meta.url).pathname);
const [ids, out] = process.argv.slice(2);
const { browser, page } = await openPage({ page: path.join(HERE, 'page'), three: path.join(HERE, '../../node_modules/three'), people: path.join(HERE, '../../assets/people') });
await page.goto('http://local/page/portrait.html?ids=' + ids);
await page.waitForFunction(() => window.done, null, { timeout: 600000 });
const res = await page.evaluate(() => window.out);
fs.mkdirSync(out, { recursive: true });
for (const [id, url] of Object.entries(res)) fs.writeFileSync(path.join(out, id + '.png'), Buffer.from(url.split(',')[1], 'base64'));
console.log('clips', (await page.evaluate(() => window.clipNames)).slice(0, 12).join(' '));
await browser.close();
