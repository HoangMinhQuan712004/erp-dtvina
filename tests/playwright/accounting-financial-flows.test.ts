/// <reference lib="dom" />
import { expect, test, type Page } from '@playwright/test';

// The flow of the financial statements (B16 part 1, screens), against the running application. It makes a prepared report of its
// own and takes it away at the end (deleted through the API):
//   1  B01 of the current year shows its two totals (since 2026-12-09 there is no temporary account 33882: Circular 99 has none, the
//      opening tool uses 3388, which sits inside line 320, so B01 carries no "does not balance" warning of its own).
//   2  A prepared report queued through the API (the 413 box does it in the browser, see accounting-p3-flows); "Lần chạy báo cáo"
//      shows it done and the row's menu offers "Mở", "Chạy lại" and "Xoá" and nothing else (no "Chốt", no "So sánh"); "Chạy lại"
//      makes a second one.
//   3  Cleanup: both runs deleted.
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

test('B01 totals, prepared report and rebuild', async ({ page }) => {
  await signIn(page);
  const before = new Set(await runIds(page));
  const made: string[] = [];
  try {
    // 1
    await page.goto(`${applicationUrl}/accounting/reports/tt99-b01`);
    // The "unbalanced balance sheet" check box (and its account links) was removed to follow ERPNext, which has none (remove-7, 07cb9984): the page
    // shows the two totals and the report opens.
    await expect(
      page
        .getByRole('group', { name: /B01-DN/u })
        .filter({ hasText: 'Tổng tài sản' }),
    ).toContainText('Tổng nguồn vốn', { timeout: 60_000 });
    await shot(page, 'flow-b01-totals');

    // 2
    const queued = await page.request.post(
      `${applicationUrl}/api/accounting/financial/runs`,
      {
        headers: {
          origin: origin(),
          'Idempotency-Key': `${Date.now()}.${crypto.randomUUID()}`,
        },
        data: { report: 'balanceSheet', filters: {} },
      },
    );
    expect(queued.status()).toBe(200);
    await page.goto(`${applicationUrl}/accounting/reports/report-runs`);
    await expect(page.getByText('Xong').first()).toBeVisible({
      timeout: 90_000,
    });
    made.push(...(await runIds(page)).filter((id) => !before.has(id)));
    expect(made.length).toBe(1);
    await page
      .getByRole('button', { name: /^Thao tác với/u })
      .first()
      .click();
    await expect(page.getByRole('menuitem', { name: 'Mở' })).toBeVisible();
    await expect(
      page.getByRole('menuitem', { name: 'Chạy lại' }),
    ).toBeVisible();
    await expect(page.getByRole('menuitem', { name: 'Xoá' })).toBeVisible();
    await expect(page.getByRole('menuitem', { name: 'Chốt' })).toHaveCount(0);
    await expect(page.getByRole('menuitem', { name: 'So sánh' })).toHaveCount(
      0,
    );
    await shot(page, 'flow-runs-menu');
    await page.getByRole('menuitem', { name: 'Chạy lại' }).click();
    await expect
      .poll(
        async () => (await runIds(page)).filter((id) => !before.has(id)).length,
        {
          timeout: 90_000,
        },
      )
      .toBe(2);
    made.splice(
      0,
      made.length,
      ...(await runIds(page)).filter((id) => !before.has(id)),
    );
    await expect(page.getByText('Xong')).toHaveCount(2, { timeout: 90_000 });
  } finally {
    // 3
    for (const id of made) {
      const headers = {
        origin: origin(),
        'Idempotency-Key': `${Date.now()}.${crypto.randomUUID()}`,
      };
      await page.request.delete(
        `${applicationUrl}/api/accounting/financial/runs/${id}`,
        {
          headers: {
            ...headers,
            'Idempotency-Key': `${Date.now()}.${crypto.randomUUID()}`,
          },
        },
      );
    }
  }
  const after = await runIds(page);
  expect(after.filter((id) => !before.has(id))).toEqual([]);
});
