/// <reference lib="dom" />
import { expect, test, type Page } from '@playwright/test';

// docs/design/cai-dat-gon.md, wave 1: the operations. Company edit, save and undo; the right-corner menu; the Excel
// button's last row; Ctrl K.
// APP_URL=http://127.0.0.1:13100/main E2E_EMAIL=… E2E_PASSWORD=… pnpm exec playwright test tests/playwright/cai-dat-gon-1-actions.test.ts
const applicationUrl = process.env.APP_URL?.replace(/\/$/, '');
const username = process.env.E2E_EMAIL;
const password = process.env.E2E_PASSWORD;
test.skip(
  !applicationUrl || !username || !password,
  'Set APP_URL, E2E_EMAIL and E2E_PASSWORD.',
);

const shots = 'storage/ui-workflow/cai-dat-gon-1';

async function signIn(page: Page) {
  const origin = new URL(applicationUrl!).origin;
  const response = await page.request.post(
    `${applicationUrl}/api/auth/sign-in/username`,
    {
      data: { username, password },
      headers: { origin },
    },
  );
  expect(response.status()).toBe(200);
}

test('company edit, save and undo; right-corner menu; Excel row; Ctrl K', async ({
  browser,
}) => {
  test.setTimeout(240_000);
  const context = await browser.newContext({
    viewport: { width: 1440, height: 900 },
  });
  const page = await context.newPage();
  await signIn(page);

  // Company: change the address, save, undo.
  await page.goto(`${applicationUrl}/settings/accounting/company`);
  const address = page.getByLabel('Địa chỉ').first();
  await expect(address).toBeVisible();
  const before = await address.inputValue();
  await address.fill(`${before}[e2e]`);
  await expect(page.getByText('Đã sửa').first()).toBeVisible();
  await page.screenshot({ path: `${shots}/1440-company-edited.png` });
  await page.getByRole('button', { name: /^Lưu/u }).first().click();
  await expect(
    page.getByRole('button', { name: /Hoàn tác/u }).first(),
  ).toBeVisible();
  await page.screenshot({ path: `${shots}/1440-company-saved.png` });
  await page
    .getByRole('button', { name: /Hoàn tác/u })
    .first()
    .click();
  await page.waitForTimeout(800);
  await page.reload();
  await expect(page.getByLabel('Địa chỉ').first()).toHaveValue(before);
  await page
    .getByRole('heading', { name: 'Cách hiện số' })
    .first()
    .scrollIntoViewIfNeeded();
  await page.screenshot({ path: `${shots}/1440-company-numbers.png` });

  // Right-corner menu.
  await page
    .getByRole('button', { name: /Mở trình đơn tài khoản/u })
    .last()
    .click();
  await page.waitForTimeout(400);
  await page.screenshot({ path: `${shots}/1440-user-menu.png` });
  await page.keyboard.press('Escape');

  // Excel button of a table.
  await page.goto(`${applicationUrl}/accounting/journal-entries`);
  await page.waitForLoadState('networkidle');
  await page.getByRole('button', { name: /Excel/u }).first().click();
  await page.waitForTimeout(400);
  await page.screenshot({ path: `${shots}/1440-excel-menu.png` });
  await page.keyboard.press('Escape');

  // Ctrl K.
  for (const word of ['khoá sổ', 'tỷ giá', 'công ty', 'quốc gia']) {
    await page.goto(`${applicationUrl}/settings/accounting/company`);
    await page.waitForLoadState('networkidle');
    await page.keyboard.press('Control+k');
    await expect(page.getByRole('dialog')).toBeVisible();
    await page.keyboard.type(word);
    await page.waitForTimeout(700);
    await page.screenshot({
      path: `${shots}/1440-ctrlk-${word.replace(/\s/gu, '-')}.png`,
    });
    await page.keyboard.press('Escape');
  }
  await context.close();
});
