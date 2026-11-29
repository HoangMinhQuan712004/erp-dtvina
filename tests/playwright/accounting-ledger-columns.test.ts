/// <reference lib="dom" />
import { expect, test, type Page } from '@playwright/test';

// The money columns of the two ledgers are never cut (docs/design/accounting-ui.md, "Làm lại 3"; components.md, "a money
// column is never cut"): at 1440 and 1024 with the mouse and at 768 with touch, every Nợ, Có and Số dư cell of the general
// ledger and of the party ledger shows its whole figure, and the table fits its place (no cell lies outside the box that
// shows it). Run with APP_URL=http://127.0.0.1:13100/main E2E_EMAIL=… E2E_PASSWORD=… pnpm exec playwright test
// tests/playwright/accounting-ledger-columns.test.ts
const applicationUrl = process.env.APP_URL?.replace(/\/$/, '');
const username = process.env.E2E_EMAIL;
const password = process.env.E2E_PASSWORD;
test.skip(
  !applicationUrl || !username || !password,
  'Set APP_URL, E2E_EMAIL and E2E_PASSWORD.',
);

const profiles = [
  { name: '1440 mouse', viewport: { width: 1440, height: 1000 }, touch: false },
  { name: '1024 mouse', viewport: { width: 1024, height: 800 }, touch: false },
  { name: '768 touch', viewport: { width: 768, height: 1000 }, touch: true },
];

async function signIn(page: Page) {
  const response = await page.request.post(
    `${applicationUrl}/api/auth/sign-in/username`,
    {
      data: { username, password },
      headers: { origin: new URL(applicationUrl!).origin },
    },
  );
  expect(response.status()).toBe(200);
}

/** The money cells whose figure is cut by their own box or whose text lies outside the scroll box around the table. */
async function cutMoneyCells(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const cut: string[] = [];
    for (const cell of document.querySelectorAll<HTMLElement>(
      'td[data-column="debit"], td[data-column="credit"], td[data-column="balance"]',
    )) {
      // The figure itself (its text), not the cell's padding: the last cell may lie a few px under the edge of the box.
      const range = document.createRange();
      range.selectNodeContents(cell);
      const box = range.getBoundingClientRect();
      let holder = cell.parentElement;
      while (
        holder &&
        !(
          holder.scrollWidth > holder.clientWidth &&
          getComputedStyle(holder).overflowX !== 'visible'
        )
      )
        holder = holder.parentElement;
      const outside = holder
        ? box.right > holder.getBoundingClientRect().right + 1
        : false;
      const own = cell.scrollWidth > cell.clientWidth + 1;
      if (own || outside) cut.push((cell.textContent ?? '').trim());
    }
    return cut;
  });
}

for (const profile of profiles) {
  test.describe(profile.name, () => {
    test.use({
      viewport: profile.viewport,
      hasTouch: profile.touch,
      colorScheme: 'light',
    });
    for (const [label, path] of [
      ['general ledger', 'reports/general-ledger'],
      ['party ledger', 'reports/party-ledger'],
    ] as const) {
      test(`${label}: no money cell is cut`, async ({ page }) => {
        await signIn(page);
        // The columns as a new person sees them: widths this account once saved by dragging would hide the defaults.
        await page.route('**/api/me/tableSettings/**', (route) =>
          route.request().method() === 'GET'
            ? route.fulfill({
                status: 200,
                contentType: 'application/json',
                body: JSON.stringify({ data: null }),
              })
            : route.continue(),
        );
        await page.goto(`${applicationUrl}/accounting/${path}`);
        await expect(
          page.locator('td[data-column="balance"]').first(),
        ).toBeVisible({ timeout: 20_000 });
        // Let the columns be measured on the rows now drawn.
        await page.waitForTimeout(1500);
        expect(
          await page.locator('td[data-column="debit"]').count(),
        ).toBeGreaterThan(0);
        expect(await cutMoneyCells(page)).toEqual([]);
      });
    }
  });
}
