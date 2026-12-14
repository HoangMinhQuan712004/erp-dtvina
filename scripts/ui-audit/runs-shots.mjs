// Screenshots of Lượt chạy, a run's drawer, Uỷ quyền with its hint and "Thay hẳn một người" at 4 widths
// (docs/design/luong-duyet-dag.md, 5.8, 6.6, 8; mocks 20 to 25 of storage/ui-workflow/vong-3/luong-duyet-ux/mock-v2).
// The dev data has no waiting or stuck run, so the run endpoints answer from the fixtures below (the shapes are the
// real ones of server/approval/runs.ts); everything else (types, people, flow, locale) is the real dev server.
// Usage: set -a; . /root/.config/erp2-e2e.env; set +a; node scripts/ui-audit/runs-shots.mjs <outDir> [widths]
// With TIMING=1 it also prints the time from a click to the next painted frame, and the page-open times, on REAL data.
/* global requestAnimationFrame */
import { chromium } from '@playwright/test';
import { mkdirSync } from 'node:fs';
import { createApi } from './api.mjs';
import { installRunsMocks } from './fixtures/runs.mjs';

const BASE = process.env.APP_BASE ?? 'http://127.0.0.1:13100/main';
const out = process.argv[2];
const widths = (process.argv[3] ?? '1440,1024,768,390').split(',').map(Number);
const heights = { 1440: 900, 1024: 768, 768: 1024, 390: 844 };
mkdirSync(out, { recursive: true });
const api = createApi(BASE);
await api.signIn();

const browser = await chromium.launch();
const timing = [];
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
  await installRunsMocks(page, { locked: true });
  const shot = (name) =>
    page.screenshot({ path: `${out}/${name}-${width}.png` });
  // A page counts as open only when its real content is there (the splash with the purple mark is not): wait for the
  // selector that only the finished screen has, then for the skeletons to go. A screen that never shows it fails the run.
  const go = async (path, ready) => {
    await page
      .goto(`${BASE}${path}`, { waitUntil: 'domcontentloaded' })
      .catch(() => {});
    await page.waitForSelector(ready, { timeout: 25_000 });
    await page
      .waitForFunction(
        () =>
          !document.querySelector(
            '[data-slot=skeleton], [aria-busy=true], [data-loading=true]',
          ),
        null,
        { timeout: 10_000 },
      )
      .catch(() => {});
    await page.waitForTimeout(700);
  };
  const LIST = 'table tbody tr, [data-run-card]';
  const DRAWER = '[data-run-diagram]';

  await go('/settings/process/runs', LIST);
  await shot('20-luot-chay');
  await go('/settings/process/runs?view=stuck', '[data-slot=process-hint]');
  await shot('21-luot-chay-ket');
  await go('/settings/process/runs/run-1', DRAWER);
  await shot('22-mot-luot-dang-cho');
  await go('/settings/process/runs/run-4', DRAWER);
  await shot('22b-mot-luot-ket');
  await go('/settings/process/runs/run-7', DRAWER);
  await shot('23-mot-luot-xong');
  await go('/settings/process/delegations', '[data-slot=process-hint]');
  await shot('24-uy-quyen');
  await go(
    '/settings/process/delegations/replace?from=u5',
    '[aria-label="Tên người này đang nằm ở"] ul li',
  );
  await shot('25-thay-han-mot-nguoi');

  if (process.env.TIMING) {
    // Per operation, the time from the click to the second painted frame after it: open a drawer, change its tab, change a
    // filter (the run endpoints answer from the fixtures, the UI is the real one). Tens of samples each, the median is reported.
    // The click is made inside the page and timed there, to the second painted frame after it, so the figure is the
    // app's own work (Playwright's own waits and hit tests are not in it).
    const clickTime = (locator) =>
      locator.evaluate(async (element) => {
        const start = performance.now();
        element.click();
        await new Promise((resolve) =>
          requestAnimationFrame(() => requestAnimationFrame(resolve)),
        );
        return performance.now() - start;
      });
    const median = (list) =>
      Math.round(
        [...list].sort((a, b) => a - b)[Math.floor(list.length / 2)] ?? 0,
      );
    await go('/settings/process/runs', LIST);
    const opened = await page.evaluate(() => {
      const nav = performance.getEntriesByType('navigation')[0];
      return Math.round(nav.domContentLoadedEventEnd);
    });
    const samples = { openDrawer: [], changeTab: [], changeFilter: [] };
    const rows = page.locator(
      'table tbody tr:visible, [data-run-card]:visible',
    );
    for (let i = 0; i < 12; i += 1) {
      samples.openDrawer.push(
        await clickTime(rows.nth(i % Math.min(3, await rows.count()))),
      );
      await page.waitForSelector('[data-run-standing]', { timeout: 8000 });
      await page.waitForTimeout(400);
      const tabs = page.locator('[role=dialog] [role=tab]');
      samples.changeTab.push(await clickTime(tabs.nth(1)));
      samples.changeTab.push(await clickTime(tabs.nth(2)));
      samples.changeTab.push(await clickTime(tabs.nth(0)));
      await page.keyboard.press('Escape');
      await page
        .waitForSelector('[data-run-standing]', {
          state: 'detached',
          timeout: 4000,
        })
        .catch(() => {});
      await page.waitForTimeout(300);
      // The filter: the buttons of the segmented row, a select on a phone.
      if (width < 1024) {
        await page.locator('#runs-view').click();
        samples.changeFilter.push(
          await clickTime(page.getByRole('option').nth(i % 2 ? 0 : 1)),
        );
      } else {
        const radios = page.locator('[data-slot=segmented-buttons] label');
        samples.changeFilter.push(await clickTime(radios.nth(i % 2 ? 0 : 1)));
      }
      await page.waitForTimeout(400);
    }
    timing.push({
      width,
      domContentLoadedMs: opened,
      medianMs: Object.fromEntries(
        Object.entries(samples).map(([k, v]) => [k, median(v)]),
      ),
      maxMs: Object.fromEntries(
        Object.entries(samples).map(([k, v]) => [
          k,
          Math.round(Math.max(0, ...v)),
        ]),
      ),
    });
  }
  await ctx.close();
}
await browser.close();
if (timing.length) console.log(JSON.stringify(timing));
