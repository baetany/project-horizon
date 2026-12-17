// The title menu's credits panel lists every radio song with its licence.
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
export default async function (page, out, res) {
  await wait(1500);
  await page.evaluate(() => document.querySelector('#titleMenu button[data-act="credits"]').click());
  await wait(1500);
  res.credits = await page.evaluate(() => {
    const P = document.getElementById('panel');
    return { open: !P.classList.contains('hidden'), title: document.getElementById('panelTitle').textContent, stations: document.querySelectorAll('#panelBody .cr-st').length, songs: document.querySelectorAll('#panelBody .cr-st li').length, first: document.querySelector('#panelBody .cr-st li')?.textContent };
  });
  await page.screenshot({ path: `${out}/credits.png` });
  await page.evaluate(() => document.getElementById('panelClose').click());
  await wait(500);
  res.closed = await page.evaluate(() => document.getElementById('panel').classList.contains('hidden'));
}
