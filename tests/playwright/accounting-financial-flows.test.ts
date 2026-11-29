/// <reference lib="dom" />
import { expect, test, type Page } from '@playwright/test';

// The flow of the financial statements (B16 part 1, screens), against the running application. It makes two report runs of its
// own and takes them away at the end (unlocked and deleted through the API); it locks nothing else:
//   1  B01 of the current year: the warning that it does not balance names account 33882 with its amount; the account's link opens
//      the general ledger; the way back shows the warning again.
//   2  "Lưu thành lần chạy" queues a run; "Lần chạy báo cáo" shows it done; "Chốt" locks it (the badge "Đã chốt" appears).
//   3  A second run of the same form; "So sánh" with the first run says the two give the same figures (or lists the difference).
//   4  Cleanup: both runs unlocked and deleted.
// Run with APP_URL=http://127.0.0.1:13100/main E2E_EMAIL=… E2E_PASSWORD=… [SHOTS_DIR=…] pnpm exec playwright test
// tests/playwright/accounting-financial-flows.test.ts
const applicationUrl = process.env.APP_URL?.replace(/\/$/, '');
const username = process.env.E2E_EMAIL;
const password = process.env.E2E_PASSWORD;
const shots = process.env.SHOTS_DIR;
test.skip(
  !applicationUrl || !username || !password,
  'Set APP_URL, E2E_EMAIL and E2E_PASSWORD.',
);
test.describe.configure({ mode: 'serial' });
test.setTimeout(240_000);

const origin = () => new URL(applicationUrl!).origin;
async function signIn(page: Page) {
  const response = await page.request.post(
    `${applicationUrl}/api/auth/sign-in/username`,
    { data: { username, password }, headers: { origin: origin() } },
  );
  expect(response.status()).toBe(200);
}

async function runIds(page: Page): Promise<string[]> {
  const response = await page.request.get(
    `${applicationUrl}/api/accounting/financial/runs?limit=100`,
    { headers: { origin: origin() } },
  );
  expect(response.status()).toBe(200);
  const body = (await response.json()) as { data: { id: string }[] };
  return body.data.map((row) => row.id);
}

async function shot(page: Page, name: string) {
  if (shots) await page.screenshot({ path: `${shots}/${name}.png` });
}

test.use({ viewport: { width: 1440, height: 1000 }, colorScheme: 'light' });

test('B01 warning, ledger and back, two runs, lock and compare', async ({ page }) => {
  await signIn(page);
  const before = new Set(await runIds(page));
  const made: string[] = [];
  try {
    // 1
    await page.goto(`${applicationUrl}/accounting/reports/tt99-b01`);
    await expect(page.getByText('Bảng cân đối không cân')).toBeVisible({ timeout: 60_000 });
    const account = page.locator('[data-slot=tt99-check] a', { hasText: '33882' });
    await expect(account).toBeVisible();
    await expect(account).toContainText('954.500.000');
    await shot(page, 'flow-b01-warning');
    await account.click();
    await expect(page).toHaveURL(/general-ledger/u);
    await page.goBack();
    await expect(page.getByText('Bảng cân đối không cân')).toBeVisible({ timeout: 60_000 });

    // 2
    await page.getByRole('button', { name: 'Lưu thành lần chạy' }).click();
    await page.goto(`${applicationUrl}/accounting/reports/report-runs`);
    await expect(page.getByText('Xong').first()).toBeVisible({ timeout: 90_000 });
    made.push(...(await runIds(page)).filter((id) => !before.has(id)));
    expect(made.length).toBe(1);
    await page.getByRole('button', { name: /^Thao tác với/u }).first().click();
    await page.getByRole('menuitem', { name: 'Chốt' }).click();
    await expect(page.getByText('Đã chốt').first()).toBeVisible();
    await shot(page, 'flow-runs-locked');

    // 3
    await page.goto(`${applicationUrl}/accounting/reports/tt99-b01`);
    await expect(page.getByText('Bảng cân đối không cân')).toBeVisible({ timeout: 60_000 });
    await page.getByRole('button', { name: 'Lưu thành lần chạy' }).click();
    await page.goto(`${applicationUrl}/accounting/reports/report-runs`);
    await expect
      .poll(async () => (await runIds(page)).filter((id) => !before.has(id)).length, {
        timeout: 90_000,
      })
      .toBe(2);
    made.splice(0, made.length, ...(await runIds(page)).filter((id) => !before.has(id)));
    await expect(page.getByText('Xong')).toHaveCount(2, { timeout: 90_000 });
    await page.getByRole('button', { name: /^Thao tác với/u }).first().click();
    await page.getByRole('menuitem', { name: 'So sánh' }).click();
    const dialog = page.getByRole('dialog');
    await dialog.getByRole('combobox').click();
    await page.getByRole('option').first().click();
    await expect(
      dialog.getByText(/Hai lần chạy cho cùng số liệu|Lần chạy này/u),
    ).toBeVisible({ timeout: 30_000 });
    await shot(page, 'flow-runs-compare');
  } finally {
    // 4
    for (const id of made) {
      const headers = { origin: origin(), 'Idempotency-Key': `${Date.now()}.${crypto.randomUUID()}` };
      await page.request.post(`${applicationUrl}/api/accounting/financial/runs/${id}/unlock`, {
        headers,
        data: {},
      });
      await page.request.delete(`${applicationUrl}/api/accounting/financial/runs/${id}`, {
        headers: { ...headers, 'Idempotency-Key': `${Date.now()}.${crypto.randomUUID()}` },
      });
    }
  }
  const after = await runIds(page);
  expect(after.filter((id) => !before.has(id))).toEqual([]);
});
