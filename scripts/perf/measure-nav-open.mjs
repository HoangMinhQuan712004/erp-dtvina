// Time to open the module drawer (768) and the phone's navigation sheet (390): `element.click()` to the second frame.
// Usage: E2E_EMAIL=… E2E_PASSWORD=… node scripts/perf/measure-nav-open.mjs   (BASE=…/main, CPU=1,4, REPS=7, PROFILE=1)
import { chromium } from '@playwright/test';
import { createApi } from '../ui-audit/api.mjs';

const BASE = process.env.BASE ?? 'http://127.0.0.1:13100/main';
const REPS = Number(process.env.REPS ?? 7);
const RATES = (process.env.CPU ?? '1,4').split(',').map(Number);
const CASES = [
  { width: 768, height: 1024, page: '/accounting', name: 'Kế toán' },
  { width: 768, height: 1024, page: '/stock', name: 'Kho' },
  { width: 390, height: 844, page: '/accounting', name: 'Kế toán' },
  { width: 390, height: 844, page: '/stock', name: 'Kho' },
];

const api = createApi(BASE);
await api.signIn();
const browser = await chromium.launch();
for (const spec of CASES.filter(
  (c) => !process.env.ONLY || `${c.width}${c.page}` === process.env.ONLY,
)) {
  const phone = spec.width < 768;
  const context = await browser.newContext({
    viewport: { width: spec.width, height: spec.height },
    hasTouch: true,
    isMobile: phone,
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
  await page.goto(`${BASE}${spec.page}`, { waitUntil: 'networkidle' });
  const trigger = phone
    ? '[data-slot="phone-navigation-button"]'
    : `.app-rail-item[aria-label="${spec.name}"]`;
  await page.waitForSelector(trigger);
  const cdp = await context.newCDPSession(page);
  for (const rate of RATES) {
    await cdp.send('Emulation.setCPUThrottlingRate', { rate });
    await page.waitForTimeout(2500);
    const times = [];
    let rows = 0;
    for (let i = 0; i < REPS; i += 1) {
      if (process.env.PROFILE && i === 2) {
        await cdp.send('Profiler.enable');
        await cdp.send('Profiler.setSamplingInterval', { interval: 100 });
        await cdp.send('Profiler.start');
      }
      const result = await page.evaluate(
        (selector) =>
          new Promise((resolve) => {
            const node = document.querySelector(selector);
            const t0 = performance.now();
            node.click();
            requestAnimationFrame(() =>
              requestAnimationFrame(() => {
                resolve({
                  ms: performance.now() - t0,
                  rows: document.querySelectorAll(
                    '[data-mobile="true"] .app-navigation a[href]',
                  ).length,
                });
              }),
            );
          }),
        trigger,
      );
      if (process.env.PROFILE && i === 2) {
        const { profile } = await cdp.send('Profiler.stop');
        report(profile);
      }
      times.push(Math.round(result.ms));
      rows = result.rows;
      await page.waitForTimeout(700);
      await page.keyboard.press('Escape');
      await page.waitForTimeout(1200);
    }
    const sorted = [...times].sort((a, b) => a - b);
    console.log(
      `${spec.width} ${spec.page} x${rate}: ${times.join(', ')} | median ${sorted[Math.floor(sorted.length / 2)]} ms, ${rows} links`,
    );
  }
  await context.close();
}
await browser.close();

/** The functions that took the most time of their own, and the total per script. */
function report(profile) {
  const byId = new Map(profile.nodes.map((node) => [node.id, node]));
  const self = new Map();
  profile.samples.forEach((id, k) => {
    const frame = byId.get(id).callFrame;
    const key = `${frame.functionName || '(anon)'} ${frame.url.split('/').pop().split('?')[0]}:${frame.lineNumber}`;
    self.set(key, (self.get(key) ?? 0) + (profile.timeDeltas[k] ?? 0));
  });
  console.log(
    [...self]
      .sort((a, b) => b[1] - a[1])
      .slice(0, 25)
      .map(([key, us]) => `  ${(us / 1000).toFixed(1)}ms ${key}`)
      .join('\n'),
  );
}
