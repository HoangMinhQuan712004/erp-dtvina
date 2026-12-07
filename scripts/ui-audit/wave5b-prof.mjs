// wave5b: CPU profile of one press on the general-ledger sort head (staging, CPU x1): where the first 100+ ms go.
// Usage: node scripts/ui-audit/wave5b-prof.mjs   (E2E_EMAIL / E2E_PASSWORD in the environment)
import { chromium } from '@playwright/test';
import { createApi } from './api.mjs';

const api = createApi();
await api.signIn();
const browser = await chromium.launch();
const ctx = await browser.newContext({
  viewport: { width: 1440, height: 900 },
});
await ctx.addCookies(api.cookies());
const page = await ctx.newPage();
await page.goto(
  'https://erpc.superbai.io/main/accounting/reports/general-ledger',
  { waitUntil: 'networkidle' },
);
await page.waitForTimeout(2500);
const cdp = await ctx.newCDPSession(page);
await cdp.send('Profiler.enable');
await cdp.send('Profiler.setSamplingInterval', { interval: 200 });
const sel = 'th[data-column=debit] [data-slot=data-table-sort]';
for (let i = 0; i < 3; i += 1) {
  await cdp.send('Profiler.start');
  const result = await page.evaluate(
    (selector) =>
      new Promise((resolve) => {
        const node = document.querySelector(selector);
        const t0 = performance.now();
        const marks = [];
        const observer = new MutationObserver(() =>
          marks.push(Math.round(performance.now() - t0)),
        );
        observer.observe(document.body, {
          subtree: true,
          childList: true,
          attributes: true,
        });
        node.click();
        requestAnimationFrame(() =>
          requestAnimationFrame(() => {
            const ui = Math.round(performance.now() - t0);
            setTimeout(() => {
              observer.disconnect();
              resolve({
                ui,
                mutations: marks.length,
                first: marks[0],
                last: marks.at(-1),
              });
            }, 1500);
          }),
        );
      }),
    sel,
  );
  const { profile } = await cdp.send('Profiler.stop');
  const self = new Map();
  const byId = new Map(profile.nodes.map((n) => [n.id, n]));
  profile.samples.forEach((id, k) => {
    const n = byId.get(id);
    const key = `${n.callFrame.functionName || '(anon)'} ${n.callFrame.url.split('/').pop()}:${n.callFrame.lineNumber}:${n.callFrame.columnNumber}`;
    self.set(key, (self.get(key) || 0) + profile.timeDeltas[k]);
  });
  console.log(JSON.stringify(result));
  console.log(
    [...self.entries()]
      .sort((a, b) => b[1] - a[1])
      .slice(0, 12)
      .map(([k, v]) => `${Math.round(v / 1000)}ms ${k}`)
      .join('\n'),
  );
  await page.waitForTimeout(500);
}
await browser.close();
