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

// perf-client5: a new set of more than 40 rows draws 30 of them in the first task and the rest in the next frame, once the
// columns are measured. The page must still end with every row in the DOM (Ctrl+F, print, select all read the DOM), the
// same column widths, and no further measure for the rows that came after the first 30.
test('Nhật ký draws all 100 rows after a page change, with the same widths and at most one measure', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(`${applicationUrl}/settings/audit/events?pageSize=100`);
  await page.waitForSelector('table tbody tr');
  await page.waitForLoadState('networkidle');
  await page.waitForTimeout(2500);
  const widths = () =>
    page.evaluate(() =>
      [...document.querySelectorAll<HTMLElement>('thead th[data-column]')].map(
        (cell) => `${cell.dataset.column}:${cell.offsetWidth}`,
      ),
    );
  const first = await widths();
  const before = await page.evaluate(() => window.__measurePasses);
  await page.getByRole('button', { name: 'Tới trang sau' }).click();
  await expect(page.locator('tbody tr')).toHaveCount(100, { timeout: 5000 });
  await page.waitForTimeout(2000);
  expect(
    (await page.evaluate(() => window.__measurePasses)) - before,
  ).toBeLessThanOrEqual(1);
  // The page may bring another set of columns (the unit column shows only when a row has a unit); the same set keeps its widths.
  const after = await widths();
  const ids = (list: string[]) => list.map((entry) => entry.split(':')[0]);
  if (ids(after).join() === ids(first).join()) expect(after).toEqual(first);
});
