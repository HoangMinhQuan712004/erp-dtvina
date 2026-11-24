// Screenshots of mockup.html: every direction × scenario at 1440 and 390, plus the current dialog and a dark set.
// Run from the erp2 root: flock /tmp/erp2-heavy.lock node storage/ui-workflow/dialogs/shots.mjs [filter]
import { chromium } from '@playwright/test';
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';

const DIR = 'storage/ui-workflow/dialogs';
const url = pathToFileURL(resolve(DIR, 'mockup.html')).href;
const filter = process.argv[2] ? new RegExp(process.argv[2]) : null;
const scen = ['edit', 'add', 'danger', 'transfer', 'intake'];
const jobs = [];
for (const dir of ['A', 'B', 'C']) for (const s of scen) for (const w of [1440, 390]) jobs.push({ dir, s, w, st: 'dirty', theme: 'light' });
for (const w of [1440, 390]) jobs.push({ dir: 'A', s: 'edit', w, st: 'dirty', theme: 'light', now: 1 });
for (const s of scen) jobs.push({ dir: 'A', s, w: 1440, st: 'dirty', theme: 'dark' });
for (const st of ['clean', 'error']) for (const s of ['edit', 'add', 'danger']) jobs.push({ dir: 'A', s, w: 1440, st, theme: 'light' });

const browser = await chromium.launch();
for (const w of [1440, 390]) {
  const context = await browser.newContext({ viewport: { width: w === 1440 ? 1480 : 440, height: 1100 }, deviceScaleFactor: w === 1440 ? 1 : 2 });
  const page = await context.newPage();
  for (const j of jobs.filter((x) => x.w === w)) {
    const name = j.now ? `now-${j.s}-${j.w}` : `${j.dir}-${j.s}-${j.w}${j.theme === 'dark' ? '-dark' : ''}${j.st !== 'dirty' ? '-' + j.st : ''}`;
    if (filter && !filter.test(name)) continue;
    const q = new URLSearchParams({ dir: j.dir, s: j.s, st: j.st, theme: j.theme, w: String(j.w) });
    if (j.now) q.set('now', '1');
    await page.goto(`${url}?${q}`);
    await page.waitForTimeout(350);
    await page.locator('#stage').screenshot({ path: `${DIR}/shots/${name}.png`, animations: 'disabled' });
    console.log(name);
  }
  await context.close();
}
await browser.close();
