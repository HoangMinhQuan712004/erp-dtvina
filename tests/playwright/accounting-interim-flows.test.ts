/// <reference lib="dom" />
import { expect, test, type Page } from '@playwright/test';

// The interim statements of Circular 99 (docs/design/accounting-fields/bctc-bo-sung.md 10): at 1440, 1024, 768 and 390 each of the six
// pages shows its columns, the quarter can be changed, B03a has its two methods, and the page never scrolls sideways. It writes nothing.
// The company must keep its books under Circular 99, with a going-concern fiscal year.
// Run with APP_URL=http://127.0.0.1:13990/main E2E_EMAIL=… E2E_PASSWORD=… [SHOTS_DIR=…] pnpm exec playwright test tests/playwright/accounting-interim-flows.test.ts
const applicationUrl = process.env.APP_URL?.replace(/\/$/, '');
const email = process.env.E2E_EMAIL;
const password = process.env.E2E_PASSWORD;
const shots = process.env.SHOTS_DIR;
test.skip(
  !applicationUrl || !email || !password,
  'Set APP_URL, E2E_EMAIL and E2E_PASSWORD.',
);

const profiles = [
  { name: '1440', viewport: { width: 1440, height: 1000 }, touch: false },
  { name: '1024', viewport: { width: 1024, height: 900 }, touch: false },
  { name: '768', viewport: { width: 768, height: 1024 }, touch: true },
  { name: '390', viewport: { width: 390, height: 844 }, touch: true },
];

const forms = [
  { form: 'b01a', code: 'B01a-DN', head: 'Số cuối quý' },
  { form: 'b02a', code: 'B02a-DN', head: 'năm nay' },
  { form: 'b03a', code: 'B03a-DN', head: 'năm nay' },
  { form: 'b01b', code: 'B01b-DN', head: 'Số cuối quý' },
  { form: 'b02b', code: 'B02b-DN', head: 'năm nay' },
  { form: 'b03b', code: 'B03b-DN', head: 'năm nay' },
];

async function signIn(page: Page) {
  const response = await page.request.post(
    `${applicationUrl}/api/auth/sign-in/email`,
    {
      data: { email, password },
      headers: { origin: new URL(applicationUrl!).origin },
    },
  );
  expect(response.status()).toBe(200);
}

for (const profile of profiles) {
  test.describe(`interim ${profile.name}`, () => {
    test.use({
      viewport: profile.viewport,
      hasTouch: profile.touch,
      isMobile: profile.touch,
    });
    test('the six interim statements', async ({ page }) => {
      test.setTimeout(180_000);
      await signIn(page);
      for (const { form, code, head } of forms) {
        await page.goto(
          `${applicationUrl}/accounting/reports/tt99-${form}?quarter=1`,
        );
        await expect(page.getByText(code).first()).toBeVisible({
          timeout: 30_000,
        });
        await expect(page.getByText(head).first()).toBeVisible({
          timeout: 30_000,
        });
        // Change the quarter: the heading of the first column follows (the day on B01, the quarter on the others).
        await page.getByText('Quý II (bán niên)').first().click();
        await expect(page).toHaveURL(/quarter=2/);
        await expect(
          page
            .getByText(
              form.startsWith('b01')
                ? /30\/06\//
                : form === 'b03a'
                  ? /Luỹ kế năm nay/
                  : /Quý II năm nay/,
            )
            .first(),
        ).toBeVisible({
          timeout: 30_000,
        });
        expect(
          await page.evaluate(
            () =>
              document.documentElement.scrollWidth <=
              document.documentElement.clientWidth + 1,
          ),
          `${form} scrolls sideways`,
        ).toBe(true);
        if (shots) {
          await page.waitForTimeout(600);
          await page.screenshot({
            path: `${shots}/${profile.name}-${form}.png`,
          });
        }
      }
      await page.goto(`${applicationUrl}/accounting/reports/tt99-b03a`);
      await page.getByText('Trực tiếp', { exact: false }).first().click();
      await expect(page).toHaveURL(/method=direct/);
    });
  });
}
