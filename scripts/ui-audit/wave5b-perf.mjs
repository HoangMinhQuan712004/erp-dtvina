// wave5b: how long the report interactions take on staging at CPU x1 (no throttling), 1440x900, mouse.
// For each interaction: `ui` = from the press to the second animation frame after it (the screen answered), `data` = to the end of the
// server read when the interaction asks the server for rows. Median of 7 presses. Usage: node scripts/ui-audit/wave5b-perf.mjs <out.json>
import { chromium } from '@playwright/test';
import { writeFileSync } from 'node:fs';
import { createApi } from './api.mjs';

const api = createApi();
await api.signIn();
const base = 'https://erpc.superbai.io/main/accounting/reports/';
const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
await ctx.addCookies(api.cookies());
const page = await ctx.newPage();
const median = (list) => [...list].sort((a, b) => a - b)[Math.floor(list.length / 2)];
const frames = () =>
  page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve(performance.now())))));

async function press(locator, { serverPart } = {}) {
  const ui = [];
  const data = [];
  for (let i = 0; i < 7; i += 1) {
    const reply = serverPart ? page.waitForResponse((r) => r.url().includes(serverPart), { timeout: 20000 }).catch(() => null) : null;
    // The press is made inside the page (`element.click()`), so the time is the application's, not Playwright's actionability waits.
    const element = await locator.elementHandle();
    await element.scrollIntoViewIfNeeded();
    const took = await element.evaluate(
      (node) =>
        new Promise((resolve) => {
          const start = performance.now();
          node.click();
          requestAnimationFrame(() => requestAnimationFrame(() => resolve(performance.now() - start)));
        }),
    );
    const start = (await page.evaluate(() => performance.now())) - took;
    ui.push(Math.round(took));
    if (reply) {
      await reply;
      await frames();
      data.push(Math.round((await page.evaluate(() => performance.now())) - start));
    }
    await page.waitForTimeout(400);
  }
  return { ui: median(ui), data: data.length ? median(data) : null };
}

const out = {};
await page.goto(`${base}trial-balance`, { waitUntil: 'networkidle' });
await page.waitForTimeout(2500);
const toggle = page.locator('[data-slot=data-table-tree-cell] [data-slot=data-table-tree-toggle]').first();
out.trialTreeToggle = await press(toggle);
out.trialSortNo = await press(page.locator('th[data-column=openingDebit] [data-slot=data-table-sort], th [data-slot=data-table-sort]').first());

await page.goto(`${base}general-ledger`, { waitUntil: 'networkidle' });
await page.waitForTimeout(2500);
out.ledgerSortDebit = await press(page.locator('th[data-column=debit] [data-slot=data-table-sort]').first(), { serverPart: '/accounting/reports/generalLedger' });
await page.goto(`${base}general-ledger`, { waitUntil: 'networkidle' });
await page.waitForTimeout(2500);
out.ledgerToggleCancelled = await press(page.locator('[data-slot=toggle-chip]').first(), { serverPart: '/accounting/reports/generalLedger' });

await page.goto(`${base}balance-sheet`, { waitUntil: 'networkidle' });
await page.waitForTimeout(2500);
out.balanceTreeToggle = await press(page.locator('[data-slot=data-table-tree-cell] [data-slot=data-table-tree-toggle]').first());
await browser.close();
console.log(JSON.stringify(out, null, 1));
writeFileSync(process.argv[2], JSON.stringify(out, null, 1));
