/// <reference lib="dom" />
import { expect, test, type Page } from '@playwright/test';

// The flow of the 01/GTGT return (B16 part 2, screens), against the running application. It reads and changes nothing: the return is
// not stored and has no filing or adjustment (removed 2026-11-30).
//   1  November 2026: the figure [36] is 5.162.000 (output 12.657.000 less deducted 7.495.000).
//   2  No "Chỉnh" button and no "Chốt tờ khai" button on the form.
//   3  The figure of [32] opens the list of invoices by tax rate with the groups 8 % and 10 % already chosen; the way back shows the form.
// Run with APP_URL=http://127.0.0.1:13100/main E2E_EMAIL=… E2E_PASSWORD=… [SHOTS_DIR=…] pnpm exec playwright test
// tests/playwright/accounting-vat-return-flows.test.ts
const applicationUrl = process.env.APP_URL?.replace(/\/$/, '');
const username = process.env.E2E_EMAIL;
const password = process.env.E2E_PASSWORD;
const shots = process.env.SHOTS_DIR;
test.skip(
  !applicationUrl || !username || !password,
  'Set APP_URL, E2E_EMAIL and E2E_PASSWORD.',
);
test.setTimeout(240_000);

const origin = () => new URL(applicationUrl!).origin;
async function signIn(page: Page) {
  const response = await page.request.post(
    `${applicationUrl}/api/auth/sign-in/username`,
    { data: { username, password }, headers: { origin: origin() } },
  );
  expect(response.status()).toBe(200);
}
async function shot(page: Page, name: string) {
  if (shots) await page.screenshot({ path: `${shots}/${name}.png`, fullPage: true });
}

test.use({ viewport: { width: 1440, height: 1000 }, colorScheme: 'light' });

test('November 2026: the figures, no adjustment or filing, the drill into the invoices by rate', async ({ page }) => {
  await signIn(page);
  await page.goto(`${applicationUrl}/accounting/reports/vat-return?period=2026-11`);
  // 1
  const strip = page.locator('[data-slot=stat-strip]').first();
  await expect(strip).toContainText('5.162.000', { timeout: 60_000 });
  await shot(page, 'vat-return-1440-light');

  // 2
  await expect(page.locator('[data-slot=vat-adjust]')).toHaveCount(0);
  await expect(page.getByRole('button', { name: /Chốt tờ khai/u })).toHaveCount(0);

  // 3
  await page.getByRole('link', { name: /\[32\]/u }).first().click();
  await expect(page).toHaveURL(/tax-statement/u);
  await expect(page).toHaveURL(/groups=/u);
  await page.goBack();
  await expect(strip).toContainText('5.162.000', { timeout: 60_000 });
});
