/// <reference lib="dom" />
import { expect, test } from '@playwright/test';

// Owner's review of 2026-11-27: "Trạng t…", "Cập n…" cut in a list while the right side stayed empty. The columns were
// measured in the fallback font and kept after the web font arrived. This holds the font back for three seconds, waits for
// it, and checks no column heading of the list is cut. Read-only: it only opens the Đơn vị tính list. Run with
//   APP_URL=http://127.0.0.1:13100/main E2E_EMAIL=… E2E_PASSWORD=… pnpm exec playwright test tests/playwright/table-heading-font.test.ts
const applicationUrl = process.env.APP_URL?.replace(/\/$/, '');
const username = process.env.E2E_EMAIL;
const password = process.env.E2E_PASSWORD;
test.skip(
  !applicationUrl || !username || !password,
  'Set APP_URL, E2E_EMAIL and E2E_PASSWORD.',
);

for (const width of [1440, 1024]) {
  test(`no heading is cut after a late font at ${width}px`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 900 });
    const response = await page.request.fetch(
      `${applicationUrl}/api/auth/sign-in/username`,
      {
        method: 'POST',
        data: { username, password },
        headers: { origin: new URL(applicationUrl!).origin },
      },
    );
    expect(response.ok()).toBe(true);
    await page.route(/\.woff2?(\?|$)/, async (route) => {
      await new Promise((resolve) => setTimeout(resolve, 3000));
      await route.continue();
    });
    await page.goto(`${applicationUrl}/stock/uoms`);
    await page.waitForSelector('table thead th[data-column]');
    await page.waitForTimeout(6000);
    const cut = await page.evaluate(() =>
      [...document.querySelectorAll('table thead th[data-column]')]
        // The actions column's heading is for screen readers only (`sr-only`), not drawn.
        .filter((th) => th.querySelector('.sr-only') === null)
        .flatMap((th) =>
          [th, ...th.querySelectorAll('*')]
            .filter(
              (element) =>
                element.scrollWidth > element.clientWidth + 1 &&
                getComputedStyle(element).overflow !== 'visible' &&
                (element.textContent ?? '').trim() !== '',
            )
            .map(() => th.textContent?.trim()),
        ),
    );
    expect(cut).toEqual([]);
  });
}
