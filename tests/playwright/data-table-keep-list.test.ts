/// <reference lib="dom" />
import { expect, test } from '@playwright/test';

// Record layout gate (docs/design/record-layout.md, 10b), against the running application: on each list and report, at
// 1440 and 390, the table keeps its column settings button and resize handles, and its last column lies whole inside the
// frame or the frame scrolls sideways. Run with APP_URL=… E2E_EMAIL=… E2E_PASSWORD=… pnpm exec playwright test
// tests/playwright/data-table-keep-list.test.ts
const applicationUrl = process.env.APP_URL?.replace(/\/$/, '');
const username = process.env.E2E_EMAIL;
const password = process.env.E2E_PASSWORD;
test.skip(
  !applicationUrl || !username || !password,
  'Set APP_URL, E2E_EMAIL and E2E_PASSWORD.',
);

const pages = [
  '/sales/sales-invoices',
  '/purchasing/purchase-invoices',
  '/accounting/journal-entries',
  '/sales/items',
  '/settings/users',
  '/accounting/reports/general-ledger',
  '/accounting/reports/trial-balance',
  '/accounting/reports/aging-receivable',
];

for (const width of [1440, 1024]) {
  test(`tables keep column settings, resize handles and the last column at ${width}`, async ({
    browser,
  }) => {
    const context = await browser.newContext({
      viewport: { width, height: 900 },
    });
    const page = await context.newPage();
    const origin = new URL(applicationUrl!).origin;
    const login = await page.request.post(
      `${applicationUrl}/api/auth/sign-in/username`,
      {
        data: { username, password },
        headers: { origin },
      },
    );
    expect(login.status()).toBe(200);
    for (const path of pages) {
      await page.goto(`${applicationUrl}${path}`);
      // Below the width where a list turns into cards (`data-table-card`) there is no table to check.
      const table = page.locator("[data-slot='data-table']").first();
      await expect(
        page
          .locator("[data-slot='table-row'], [data-slot='data-table-card']")
          .nth(1),
        path,
      ).toBeVisible({ timeout: 20_000 });
      if ((await table.locator("[data-slot='table-container']").count()) === 0)
        continue;
      const found = await table.evaluate((root) => {
        const container = root.querySelector("[data-slot='table-container']")!;
        const frame = container.getBoundingClientRect();
        const rights = [
          ...container.querySelectorAll(
            "[data-slot='table-header'] [data-slot='table-head']",
          ),
        ].map((head) => head.getBoundingClientRect().right);
        return {
          gear: root.querySelectorAll(
            "[data-slot='data-table-settings'], [data-slot='data-table-settings-overlay']",
          ).length,
          handles: root.querySelectorAll("[data-slot='data-table-resize']")
            .length,
          lastInside: Math.max(...rights) <= frame.right + 1,
          scrolls: container.scrollWidth > container.clientWidth + 1,
        };
      });
      expect(found.gear, `${path}: column settings button`).toBeGreaterThan(0);
      expect(found.handles, `${path}: resize handles`).toBeGreaterThan(0);
      expect(
        found.lastInside || found.scrolls,
        `${path}: last column whole or frame scrolls`,
      ).toBe(true);
    }
    await context.close();
  });
}
