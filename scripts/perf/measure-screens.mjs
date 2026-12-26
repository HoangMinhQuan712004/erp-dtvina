// Time from the click to the last change on screen, for the screens of screen-limits.json, against their ceilings
// (.agents/rules/performance.md, "Binding speed rules"). Run it on the packaged build; exit code 1 when one is over.
// Usage: E2E_EMAIL=… E2E_PASSWORD=… BASE=http://127.0.0.1:13620/main node scripts/perf/measure-screens.mjs   (REPS=5)
/* global history, dispatchEvent, PopStateEvent */
import fs from 'node:fs';
import { chromium } from '@playwright/test';
import { createApi } from '../ui-audit/api.mjs';

const BASE = process.env.BASE ?? 'http://127.0.0.1:13620/main';
const REPS = Number(process.env.REPS ?? 5);
const { block, screens } = JSON.parse(
  fs.readFileSync(new URL('./screen-limits.json', import.meta.url), 'utf8'),
);
const median = (list) =>
  [...list].sort((a, b) => a - b)[Math.floor(list.length / 2)];

const api = createApi(BASE);
await api.signIn();
const browser = await chromium.launch();
const context = await browser.newContext({
  viewport: { width: 1440, height: 900 },
});
// A `__Secure-` cookie must be set as secure, which Chromium accepts on 127.0.0.1.
await context.addCookies(
  api.cookies().map(({ name, value }) => ({
    name,
    value,
    domain: new URL(BASE).hostname,
    path: '/',
    secure: true,
  })),
);
const page = await context.newPage();
await page.goto(BASE, { waitUntil: 'networkidle' });

const push = (path) =>
  page.evaluate(
    (url) => {
      history.pushState({}, '', url);
      dispatchEvent(new PopStateEvent('popstate', { state: {} }));
    },
    `${new URL(BASE).pathname}${path === '/' ? '' : path}`,
  );

// Milliseconds from the action to the last change of the page, and the longest task in between.
async function timed(action) {
  await page.evaluate(() => {
    const seen = (window.__m = { from: performance.now(), last: 0, block: 0 });
    seen.watch = new MutationObserver(() => (seen.last = performance.now()));
    seen.watch.observe(document.body, {
      subtree: true,
      childList: true,
      characterData: true,
    });
    seen.tasks = new PerformanceObserver((list) => {
      for (const task of list.getEntries())
        seen.block = Math.max(seen.block, task.duration);
    });
    seen.tasks.observe({ type: 'longtask' });
  });
  await action();
  await page.waitForLoadState('networkidle');
  await page.waitForTimeout(1500);
  return page.evaluate(() => {
    const seen = window.__m;
    seen.watch.disconnect();
    seen.tasks.disconnect();
    return {
      ms: Math.round(Math.max(0, seen.last - seen.from)),
      block: Math.round(seen.block),
    };
  });
}

let over = 0;
for (const screen of screens) {
  const first = [];
  const again = [];
  for (let i = 0; i < REPS; i += 1) {
    await page.goto(
      `${BASE}${screen.kind === 'record' ? screen.path : screen.kind === 'home' ? '/me' : ''}`,
      { waitUntil: 'networkidle' },
    );
    await page.waitForTimeout(1500);
    if (screen.kind !== 'record') {
      first.push(await timed(() => push(screen.path)));
      continue;
    }
    const link = page.locator('table tbody tr [data-slot=record-link]').first();
    await link.waitFor();
    first.push(await timed(() => link.click()));
    await page.keyboard.press('Escape');
    await page.waitForTimeout(800);
    again.push(await timed(() => link.click()));
  }
  for (const [label, runs, limit] of [
    ['', first, screen.limit],
    [' (mở lại)', again, screen.again],
  ]) {
    if (!runs.length) continue;
    const ms = median(runs.map((run) => run.ms));
    const busy = median(runs.map((run) => run.block));
    const bad = ms > limit || busy > block;
    if (bad) over += 1;
    console.log(
      `${bad ? 'VƯỢT' : 'đạt '} ${screen.name}${label}: ${ms} ms (mức ${limit}), khối bận ${busy} ms (mức ${block})`,
    );
  }
}
await browser.close();
process.exit(over ? 1 : 0);
