// Screenshots and a timing run of the flow page (docs/design/luong-duyet-dag.md, 5; storage/ui-workflow/vong-3/luong-duyet-ux).
// Usage: set -a; . /root/.config/erp2-e2e.env; set +a; node scripts/ui-audit/flow-shots.mjs <outDir> <type> [widths]
// Opens the list, the type's flow page, the "+" menu, a step's panel and "Thử với chứng từ" at each width, prints every
// console error, and with TIMING=1 clicks 40 times (select a node, open and close a menu, add and undo a step) and
// prints the time from the click to the next painted frame.
/* global requestAnimationFrame, KeyboardEvent, document */
import { chromium } from '@playwright/test';
import { mkdirSync } from 'node:fs';
import { createApi } from './api.mjs';

const BASE = process.env.APP_BASE ?? 'http://127.0.0.1:13100/main';
const out = process.argv[2];
const type = process.argv[3] ?? 'purchaseInvoice';
const widths = (process.argv[4] ?? '1440,1024,768,390').split(',').map(Number);
const heights = { 1440: 900, 1024: 768, 768: 1024, 390: 844 };
mkdirSync(out, { recursive: true });
const api = createApi(BASE);
await api.signIn();
const browser = await chromium.launch();

for (const width of widths) {
  const ctx = await browser.newContext({
    viewport: { width, height: heights[width] ?? 900 },
    hasTouch: width < 1000,
    isMobile: width < 500,
  });
  await ctx.addCookies(
    api.cookies().map(({ name, value }) => ({
      name,
      value,
      domain: new URL(BASE).hostname,
      path: '/',
      secure: true,
      httpOnly: true,
    })),
  );
  const page = await ctx.newPage();
  page.on('console', (m) => {
    if (m.type() === 'error')
      console.log(`CONSOLE ERROR [${width}]`, m.text().slice(0, 300));
  });
  page.on('pageerror', (e) => console.log(`PAGE ERROR [${width}]`, e.message));
  page.on('response', (r) => {
    if (r.status() >= 400)
      console.log(`HTTP ${r.status()} [${width}]`, r.url());
  });
  const shot = (name) =>
    page.screenshot({ path: `${out}/${name}-${width}.png` });
  await page
    .goto(`${BASE}/settings/process/definitions`, { waitUntil: 'networkidle' })
    .catch(() => {});
  await page.waitForTimeout(1500);
  await shot('01-list');
  await page
    .goto(`${BASE}/settings/process/definitions/${type}`, {
      waitUntil: 'networkidle',
    })
    .catch(() => {});
  await page.waitForTimeout(1500);
  await shot('02-flow');
  const plus = page.locator('[data-plus]').first();
  if (await plus.count()) {
    await plus.click();
    await page.waitForTimeout(400);
    await shot('03-plus-menu');
    await page.keyboard.press('Escape');
  }
  const card = page
    .locator(
      '[data-node-id][data-kind="step"], button[data-node-id]:not([data-node-id*=":"])',
    )
    .first();
  if (await card.count()) {
    await card.click();
    await page.waitForTimeout(500);
    await shot('04-panel');
    await page
      .locator('[data-flow-panel] [role=tab]')
      .nth(1)
      .click()
      .catch(() => {});
    await page.waitForTimeout(300);
    await shot('05-panel-reject');
  }
  await page
    .getByRole('button', { name: /Thử với chứng từ/u })
    .click()
    .catch(() => {});
  await page.waitForTimeout(900);
  await shot('06-try');
  await page.keyboard.press('Escape');
  // The menu of "Từ chối →" on a card (mock 26).
  await page
    .goto(`${BASE}/settings/process/definitions/${type}`, {
      waitUntil: 'networkidle',
    })
    .catch(() => {});
  await page.waitForTimeout(1000);
  const line = page.locator('[data-reject-line]').first();
  if (await line.count()) {
    await line.click();
    await page.waitForTimeout(400);
    await shot('07-reject-menu');
    await page.keyboard.press('Escape');
  }
  // After the first change: the save bar appears (mock 15).
  const add = page.locator('[data-plus]').first();
  if (await add.count()) {
    await add.click();
    await page
      .getByRole('menuitem')
      .first()
      .click()
      .catch(() => {});
    await page.waitForTimeout(600);
    await shot('08-changed');
  }
  await page
    .goto(`${BASE}/settings/process/definitions/${type}?tab=states`, {
      waitUntil: 'networkidle',
    })
    .catch(() => {});
  await page.waitForTimeout(1200);
  await shot('09-states');
  await page
    .goto(`${BASE}/settings/process/definitions/${type}?tab=log`, {
      waitUntil: 'networkidle',
    })
    .catch(() => {});
  await page.waitForTimeout(800);
  await shot('10-log');
  if (process.env.EMPTY_TYPE) {
    await page
      .goto(`${BASE}/settings/process/definitions/${process.env.EMPTY_TYPE}`, {
        waitUntil: 'networkidle',
      })
      .catch(() => {});
    await page.waitForTimeout(1200);
    await shot('11-empty');
  }
  if (process.env.TIMING === '1') {
    // 40 interactions measured inside the page: from the dispatch of the event to the second painted frame after it,
    // so the driver's own round trip is not in the figure. Select, deselect, open and close the "+" menu, switch the
    // tabs of the panel, open and close the menu of a rejection, add a step and take it back.
    await page
      .goto(`${BASE}/settings/process/definitions/${type}`, {
        waitUntil: 'networkidle',
      })
      .catch(() => {});
    await page.waitForTimeout(1500);
    const step = (action, index) =>
      page.evaluate(
        async ({ action, index }) => {
          const nodes = [
            ...document.querySelectorAll('[data-node-id][data-kind]'),
          ];
          const t0 = performance.now();
          if (action === 'select')
            nodes[index % Math.max(nodes.length, 1)]?.click();
          else if (action === 'escape')
            document.body.dispatchEvent(
              new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }),
            );
          else if (action === 'plus')
            document.querySelector('[data-plus]')?.click();
          else if (action === 'tab')
            document
              .querySelectorAll('[data-flow-panel] [role=tab]')
              [index % 2]?.click();
          else if (action === 'reject')
            document.querySelector('[data-reject-line]')?.click();
          else if (action === 'item')
            document.querySelector('[data-add-menu] [role=menuitem]')?.click();
          else if (action === 'undo')
            document.querySelector('[data-flow-savebar] button')?.click();
          await new Promise((done) =>
            requestAnimationFrame(() => requestAnimationFrame(done)),
          );
          return performance.now() - t0;
        },
        { action, index },
      );
    const times = [];
    const slow = [];
    const plan = [
      'select',
      'tab',
      'tab',
      'escape',
      'reject',
      'escape',
      'plus',
      'escape',
      'plus',
      'item',
    ];
    // One unmeasured round first: the first menu or panel of a page load pays for the browser's own warm-up.
    for (const [i, action] of plan.entries()) {
      await step(action, i);
      await page.waitForTimeout(80);
    }
    await step('undo', 0);
    for (let round = 0; round < 4; round += 1) {
      for (const [i, action] of plan.entries()) {
        const ms = await step(action, round + i);
        times.push(ms);
        slow.push([ms, action]);
        await page.waitForTimeout(80);
      }
      await step('undo', 0);
    }
    times.sort((a, b) => a - b);
    slow.sort((a, b) => b[0] - a[0]);
    console.log(
      `SLOWEST [${width}] ${slow
        .slice(0, 4)
        .map(([ms, a]) => `${a} ${ms.toFixed(0)}ms`)
        .join(', ')}`,
    );
    const at = (q) =>
      times[Math.min(times.length - 1, Math.floor(times.length * q))].toFixed(
        0,
      );
    console.log(
      `TIMING [${width}] n=${times.length} median=${at(0.5)}ms p90=${at(0.9)}ms max=${times.at(-1).toFixed(0)}ms (inside the page, event to second frame)`,
    );
  }
  await ctx.close();
}
await browser.close();
