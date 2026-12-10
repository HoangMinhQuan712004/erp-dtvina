// The rail's flyout timed the same way as check.mjs times a group's panel, on the same server, as a baseline.
import { chromium } from '@playwright/test';
import { createApi } from '../../../scripts/ui-audit/api.mjs';

const BASE = process.env.BASE ?? 'http://127.0.0.1:13100/main';
const api = createApi(BASE);
await api.signIn();
const browser = await chromium.launch();
for (const rate of [1, 4]) {
  const context = await browser.newContext({
    viewport: { width: 1440, height: 900 },
    locale: 'vi-VN',
  });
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
  await page.goto(`${BASE}/accounting`, { waitUntil: 'networkidle' });
  await page.waitForSelector('.app-rail-item[aria-label="Kho"]');
  const cdp = await context.newCDPSession(page);
  await cdp.send('Emulation.setCPUThrottlingRate', { rate });
  await page.waitForTimeout(3000);
  for (const name of ['Kho', 'Bán hàng']) {
    const times = [];
    for (let i = 0; i < 7; i += 1) {
      await page.mouse.move(1300, 100);
      await page.keyboard.press('Escape');
      await page.waitForTimeout(900);
      await page.evaluate((name) => {
        const cell = document.querySelector(
          `.app-rail-item[aria-label="${name}"]`,
        );
        window.__hover = new Promise((resolve) => {
          let t0;
          setTimeout(() => resolve(-1), 5000);
          cell.addEventListener(
            'pointermove',
            () => (t0 ??= performance.now()),
            { once: true },
          );
          const seen = new MutationObserver(() => {
            if (!document.querySelector('[data-slot="module-flyout"]')) return;
            seen.disconnect();
            requestAnimationFrame(() =>
              requestAnimationFrame(() =>
                resolve(performance.now() - t0 - 150),
              ),
            );
          });
          seen.observe(document.body, {
            subtree: true,
            childList: true,
            attributes: true,
            attributeFilter: ['data-slot'],
          });
        });
      }, name);
      const box = await page
        .locator(`.app-rail-item[aria-label="${name}"]`)
        .boundingBox();
      await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2, {
        steps: 4,
      });
      times.push(Math.round(await page.evaluate(() => window.__hover)));
    }
    const median = [...times].sort((a, b) => a - b)[3];
    console.log(
      `rail CPU x${rate} "${name}": hover after the 150 ms wait ${times.join(',')} median ${median} ms`,
    );
  }
  await context.close();
}
await browser.close();
