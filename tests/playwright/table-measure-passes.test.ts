/// <reference lib="dom" />
import { expect, test } from '@playwright/test';

// perf-client4b: each pass of the DataTable's column measurement (`table.style.width = 'max-content'`, then the old value
// back) lays the whole table out again. The ledger measured 3 times on load (one of them only because `document.fonts.ready`
// resolved), Nhật ký 5 on load and 3 per page change. A measure that ends in the same widths as the one that found a cut
// cell is not repeated, and a table mounted after the fonts are done does not measure again for them. Read-only. Run with
//   APP_URL=http://127.0.0.1:13100/main E2E_EMAIL=… E2E_PASSWORD=… pnpm exec playwright test tests/playwright/table-measure-passes.test.ts
const applicationUrl = process.env.APP_URL?.replace(/\/$/, '');
const username = process.env.E2E_EMAIL;
const password = process.env.E2E_PASSWORD;
test.skip(
  !applicationUrl || !username || !password,
  'Set APP_URL, E2E_EMAIL and E2E_PASSWORD.',
);

declare global {
  interface Window {
    __measurePasses: number;
  }
}

// A pass sets `width: max-content` on the table's style and puts the old value back in the same task: two records of
// the style attribute. (Counting the `width` setter does not work: Chrome sets it on a layer a script cannot reach.)
const countPasses = () => {
  window.__measurePasses = 0;
  let records = 0;
  new MutationObserver((list) => {
    for (const record of list)
      if (record.target instanceof HTMLTableElement) records += 1;
    window.__measurePasses = Math.ceil(records / 2);
  }).observe(document, {
    attributes: true,
    attributeFilter: ['style'],
    subtree: true,
  });
};

test.beforeEach(async ({ page }) => {
  const response = await page.request.fetch(
    `${applicationUrl}/api/auth/sign-in/username`,
    {
      method: 'POST',
      data: { username, password },
      headers: { origin: new URL(applicationUrl!).origin },
    },
  );
  expect(response.ok()).toBe(true);
  await page.addInitScript(countPasses);
});

test('the general ledger measures its columns at most twice on load', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(`${applicationUrl}/accounting/reports/general-ledger`);
  await page.waitForSelector('table thead th[data-column]');
  await page.waitForLoadState('networkidle');
  await page.waitForTimeout(1500);
  // Two: the first with every column, the second after the columns that do not fit left (the width decides what fits).
  expect(await page.evaluate(() => window.__measurePasses)).toBeLessThanOrEqual(
    2,
  );
});

test('Nhật ký measures once when the page changes', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(`${applicationUrl}/settings/audit/events?pageSize=50`);
  await page.waitForSelector('table tbody tr');
  await page.waitForLoadState('networkidle');
  await page.waitForTimeout(2500);
  const onLoad = await page.evaluate(() => window.__measurePasses);
  expect(onLoad).toBeLessThanOrEqual(3);
  const before = onLoad;
  await page.getByRole('button', { name: 'Tới trang sau' }).click();
  await page.waitForTimeout(2500);
  expect(
    (await page.evaluate(() => window.__measurePasses)) - before,
  ).toBeLessThanOrEqual(1);
});
