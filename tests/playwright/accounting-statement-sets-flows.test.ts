/// <reference lib="dom" />
import { expect, test, type Page } from '@playwright/test';

// The statements of Circular 99 (docs/design/accounting-fields/bctc-bo-sung.md 10.7) at 1440, 1024, 768 and 390: each page shows its
// figures with no sideways scroll of the page. Needs a company on Circular 99 with entries, whose current fiscal year is "không hoạt
// động liên tục" (B01-, B02- and B03-DNKLT); with STATEMENT_SET=going the year is a going concern (B01-, B02- and B03-DN).
// Reads only. Run with APP_URL=http://127.0.0.1:13990/main E2E_EMAIL=… E2E_PASSWORD=… [SHOTS_DIR=…] [STATEMENT_SET=going]
// pnpm exec playwright test tests/playwright/accounting-statement-sets-flows.test.ts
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

const going = process.env.STATEMENT_SET === 'going';
const [suffix, form] = going ? ['', 'DN'] : ['klt', 'DNKLT'];
const statements = [
  {
    path: `tt99-b01${suffix}`,
    title: `B01-${form} Báo cáo tình hình tài chính`,
    line: /TỔNG CỘNG NGUỒN VỐN|A - TÀI SẢN/,
  },
  {
    path: `tt99-b02${suffix}`,
    title: `B02-${form} Báo cáo kết quả hoạt động kinh doanh`,
    line: /Doanh thu bán hàng/,
  },
  {
    path: `tt99-b03${suffix}`,
    title: `B03-${form} Báo cáo lưu chuyển tiền tệ`,
    line: /Lưu chuyển tiền/,
  },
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
  test.describe(`statements ${form} ${profile.name}`, () => {
    test.use({
      viewport: profile.viewport,
      hasTouch: profile.touch,
      isMobile: profile.touch,
    });
    test('the three statements show their figures', async ({ page }) => {
      await signIn(page);
      for (const item of statements) {
        await page.goto(`${applicationUrl}/accounting/reports/${item.path}`);
        await expect(page.getByText(item.title).first()).toBeVisible({
          timeout: 60_000,
        });
        await expect(page.getByText(item.line).first()).toBeVisible({
          timeout: 30_000,
        });
        expect(
          await page.evaluate(
            () =>
              document.documentElement.scrollWidth <=
              document.documentElement.clientWidth + 1,
          ),
        ).toBe(true);
        if (shots) {
          await page.waitForTimeout(800);
          await page.screenshot({
            path: `${shots}/${profile.name}-${item.path}.png`,
          });
        }
      }
    });
  });
}
