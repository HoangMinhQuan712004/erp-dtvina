/// <reference lib="dom" />
import { expect, test, type Page } from '@playwright/test';

// data-2 flows against the running application:
//   F37  "Chạy thuê bao" opens a Process Subscription form (posting date, optional subscription); it is saved and approved with the button.
//   F63  "Chạy phân bổ" opens a Process Deferred Accounting form; it is saved and approved; there is no "Nhật ký phân bổ" entry.
// Run with APP_URL=… E2E_EMAIL=… E2E_PASSWORD=… pnpm exec playwright test tests/playwright/accounting-data2-flows.test.ts
const applicationUrl = process.env.APP_URL?.replace(/\/$/, '');
const username = process.env.E2E_EMAIL;
const password = process.env.E2E_PASSWORD;
test.skip(!applicationUrl || !username || !password, 'Set APP_URL, E2E_EMAIL and E2E_PASSWORD.');
const SHOTS = '/tmp/erp2-data2';
test.use({ actionTimeout: 15_000 });

async function signIn(page: Page) {
  const response = await page.request.post(`${applicationUrl}/api/auth/sign-in/username`, {
    data: { username, password },
    headers: { origin: new URL(applicationUrl!).origin },
  });
  expect(response.status()).toBe(200);
}

type Row = Record<string, any>;
const origin = () => new URL(applicationUrl!).origin;
const headers = () => ({ origin: origin(), 'content-type': 'application/json', 'Idempotency-Key': `${Date.now()}.${crypto.randomUUID()}` });
const drawer = (page: Page) => page.getByRole('dialog').last();
const WIDTHS = [1440, 1024, 768, 390] as const;

test('process subscription and process deferred accounting are documents', async ({ browser }) => {
  test.setTimeout(420_000);
  const made: { type: string; id: string }[] = [];
  let setting: boolean | undefined;
  const probe = await browser.newContext();
  const api = await probe.newPage();
  await signIn(api);
  try {
    // The setting is read first: a hand-made deferral run is refused while it is on.
    const before = (await (await api.request.get(`${applicationUrl}/api/accounting/settings`)).json()) as { data: Row };
    setting = before.data.automaticallyProcessDeferredAccountingEntry === true;
    if (setting)
      expect((await api.request.put(`${applicationUrl}/api/accounting/settings`, { data: { automaticallyProcessDeferredAccountingEntry: false }, headers: headers() })).status()).toBe(200);

    for (const scheme of ['light', 'dark'] as const) {
      for (const width of WIDTHS) {
        const touch = width <= 768;
        const context = await browser.newContext({ viewport: { width, height: width === 390 ? 844 : 1000 }, hasTouch: touch, isMobile: width === 390, colorScheme: scheme });
        const page = await context.newPage();
        const tag = `${width}-${scheme}`;
        try {
          await signIn(page);
          // F37: a Process Subscription: the date is set, no subscription picked (all of them), saved as a draft, approved.
          await page.goto(`${applicationUrl}/accounting/process-subscriptions/new`, { waitUntil: 'networkidle' });
          await expect(drawer(page).getByText('Ngày ghi sổ')).toBeVisible();
          await page.screenshot({ path: `${SHOTS}/ps-form-${tag}.png` });
          await drawer(page).getByRole('button', { name: /Lưu nháp/u }).first().click();
          await expect(page).toHaveURL(/process-subscriptions\/[0-9a-f-]{36}/u, { timeout: 20_000 });
          const psId = /process-subscriptions\/([0-9a-f-]{36})/u.exec(page.url())![1]!;
          made.push({ type: 'processSubscription', id: psId });
          await drawer(page).getByRole('button', { name: 'Xác nhận' }).click();
          const ok = page.getByRole('alertdialog').or(page.getByRole('dialog')).last().getByRole('button', { name: /Duyệt|Xác nhận/u }).last();
          if (await ok.isVisible().catch(() => false)) await ok.click().catch(() => undefined);
          await page.waitForTimeout(2500);
          await page.screenshot({ path: `${SHOTS}/ps-after-click-${tag}.png` });
          await expect(drawer(page).getByText('Đã duyệt').first()).toBeVisible({ timeout: 20_000 });
          await page.screenshot({ path: `${SHOTS}/ps-approved-${tag}.png` });

          // F63: a Process Deferred Accounting, saved and approved.
          await page.goto(`${applicationUrl}/accounting/process-deferred/new`, { waitUntil: 'networkidle' });
          await drawer(page).getByRole('combobox', { name: /Loại/u }).first().click();
          await page.getByRole('option', { name: /Doanh thu chờ phân bổ/u }).first().click();
          await page.waitForTimeout(800);
          await page.screenshot({ path: `${SHOTS}/pd-form-${tag}.png` });
          await drawer(page).getByRole('button', { name: /Lưu nháp/u }).first().click();
          await expect(page).toHaveURL(/process-deferred\/[0-9a-f-]{36}/u, { timeout: 20_000 });
          const pdId = /process-deferred\/([0-9a-f-]{36})/u.exec(page.url())![1]!;
          made.push({ type: 'processDeferredAccounting', id: pdId });
          await drawer(page).getByRole('button', { name: 'Xác nhận' }).click();
          await page.waitForTimeout(3000);
          await expect(drawer(page).getByText('Đã duyệt').first()).toBeVisible({ timeout: 20_000 });
          await page.screenshot({ path: `${SHOTS}/pd-approved-${tag}.png` });
        } finally {
          await context.close();
        }
      }
    }
  } finally {
    for (const item of made.reverse())
      await api.request.post(`${applicationUrl}/api/documents/${item.type}/records/${item.id}/transitions/cancel`, { data: { reason: '[e2e]' }, headers: headers() });
    if (setting)
      await api.request.put(`${applicationUrl}/api/accounting/settings`, { data: { automaticallyProcessDeferredAccountingEntry: true }, headers: headers() });
    await probe.close();
  }
});
