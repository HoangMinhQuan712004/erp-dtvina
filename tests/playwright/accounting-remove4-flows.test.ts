/// <reference lib="dom" />
import { expect, test, type Page } from '@playwright/test';

// remove-4 flows against the running application (ERPNext payment_request.js, dunning.js, subscription.py):
//   1  An approved Inward payment request: "Gửi lại email" is one press that answers at once (no preview box) and there is no
//      "Tạo phiếu thu"; the dunning form has no hint lines; a new subscription saved with a start of today already has its invoice.
// Everything it makes is marked "[e2e]" and cancelled or removed at the end. Pictures go to SHOTS (default /tmp/erp2-remove4).
// Run with APP_URL=http://127.0.0.1:13100/main E2E_EMAIL=… E2E_PASSWORD=… pnpm exec playwright test tests/playwright/accounting-remove4-flows.test.ts
const applicationUrl = process.env.APP_URL?.replace(/\/$/, '');
const username = process.env.E2E_EMAIL;
const password = process.env.E2E_PASSWORD;
const shots = process.env.SHOTS ?? '/tmp/erp2-remove4';
test.skip(!applicationUrl || !username || !password, 'Set APP_URL, E2E_EMAIL and E2E_PASSWORD.');

const origin = () => new URL(applicationUrl!).origin;
const writeHeaders = () => ({
  origin: origin(),
  'content-type': 'application/json',
  'Idempotency-Key': `${Date.now()}.${crypto.randomUUID()}`,
});
type Row = Record<string, any>;

async function signIn(page: Page) {
  const response = await page.request.post(`${applicationUrl}/api/auth/sign-in/username`, {
    data: { username, password },
    headers: { origin: origin() },
  });
  expect(response.status()).toBe(200);
}
async function get(page: Page, path: string): Promise<Row> {
  const response = await page.request.get(`${applicationUrl}/api/${path}`);
  expect(response.status(), path).toBe(200);
  return ((await response.json()) as { data: Row }).data;
}
async function write(page: Page, path: string, data?: unknown): Promise<Row> {
  const response = await page.request.post(`${applicationUrl}/api/${path}`, { data, headers: writeHeaders() });
  expect(response.status(), `${path} ${response.status() >= 300 ? await response.text() : ''}`).toBeLessThan(300);
  return ((await response.json().catch(() => ({}))) as { data?: Row }).data ?? {};
}
async function undo(page: Page, type: string, id: string): Promise<void> {
  const base = `${applicationUrl}/api/documents/${type}/records/${id}`;
  const status = await page.request.get(`${base}/process`);
  const state = status.status() === 200 ? ((await status.json()) as { data: { status: string } }).data.status : 'gone';
  if (state === 'approved') await page.request.post(`${base}/cancel`, { data: { reason: 'test cleanup' }, headers: writeHeaders() });
  else if (state === 'draft') await page.request.delete(base, { headers: writeHeaders() });
}

/** An item that is not a fixed asset (an invoice row of a fixed-asset item must name the asset). */
async function serviceItem(page: Page): Promise<string> {
  const items = (await get(page, 'documents/item/records?limit=100')).items as Row[];
  const found = items.find((row) => !row.isFixedAsset && row.active !== false);
  expect(found, 'an ordinary item must exist').toBeTruthy();
  return found!.id as string;
}

const WIDTHS = [1440, 1024, 768, 390] as const;
async function pictures(page: Page, path: string, name: string): Promise<void> {
  await page.goto(`${applicationUrl}${path}`);
  await page.waitForLoadState('networkidle');
  for (const scheme of ['light', 'dark'] as const) {
    await page.emulateMedia({ colorScheme: scheme });
    for (const width of WIDTHS) {
      await page.setViewportSize({ width, height: 900 });
      await page.waitForTimeout(400);
      await page.screenshot({ path: `${shots}/${name}-${width}-${scheme}.png` });
    }
  }
  await page.emulateMedia({ colorScheme: 'light' });
  await page.setViewportSize({ width: 1440, height: 900 });
}

const made: { type: string; id: string }[] = [];
let request = '';
let invoice = '';
let customer = '';
let subscription = '';

test.describe.configure({ mode: 'serial' });

test.beforeAll(async ({ browser }) => {
  const page = await browser.newPage();
  await signIn(page);
  const stamp = Date.now();
  customer = (await write(page, 'documents/customer/records', { values: { name: `[e2e] Khách remove4 ${stamp}`, customerType: 'company' } })).id as string;
  made.push({ type: 'customer', id: customer });
  const item = await serviceItem(page);
  invoice = (
    await write(page, 'documents/salesInvoice/records', {
      values: { postingDate: '2026-09-01', dueDate: '2026-10-15', customer, remarks: '[e2e] remove4' },
      lines: { items: [{ values: { itemCode: item, qty: 1, rate: 2_000_000 } }] },
    })
  ).id as string;
  made.push({ type: 'salesInvoice', id: invoice });
  await write(page, `documents/salesInvoice/records/${invoice}/transitions/submit`, {});
  const made1 = await get(page, `accounting/paymentRequests/fromInvoice?referenceDoctype=salesInvoice&referenceName=${invoice}`);
  request = (
    await write(page, 'documents/paymentRequest/records', {
      values: { ...made1.values, emailTo: 'e2e-buyer@example.test', subject: '[e2e] Thanh toán', message: '[e2e] Xin thanh toán' },
      lines: { paymentReference: (made1.lines.paymentReference as Row[]).map((values) => ({ values })) },
    })
  ).id as string;
  made.push({ type: 'paymentRequest', id: request });
  await write(page, `documents/paymentRequest/records/${request}/transitions/submit`, {});
  await page.close();
});

test.afterAll(async ({ browser }) => {
  const page = await browser.newPage();
  await signIn(page);
  if (subscription)
    await page.request.post(`${applicationUrl}/api/accounting/subscriptions/${subscription}/cancel`, { data: {}, headers: writeHeaders() });
  for (const item of made.reverse()) {
    if (item.type === 'customer')
      await page.request.put(`${applicationUrl}/api/documents/customer/records/${item.id}/active`, { data: { active: false }, headers: writeHeaders() });
    else await undo(page, item.type, item.id);
  }
  await page.close();
});

test('an inward payment request resends its email in one press and offers no receipt button', async ({ page }) => {
  await signIn(page);
  await page.goto(`${applicationUrl}/accounting/payment-requests/${request}`);
  const resend = page.getByRole('button', { name: 'Gửi lại email' }).first();
  await expect(resend).toBeVisible({ timeout: 40_000 });
  await expect(page.getByRole('button', { name: /Tạo phiếu thu|Tạo phiếu chi/u })).toHaveCount(0);
  await pictures(page, `/accounting/payment-requests/${request}`, 'payment-request');
  await resend.click();
  // One press: no dialog opens; the answer is a toast (sent, or the reason when no email channel is set up); the picture shows which.
  await expect(page.locator('[data-slot=letter-dialog]')).toHaveCount(0);
  await page.waitForTimeout(2500);
  await page.screenshot({ path: `${shots}/payment-request-after-resend.png` });
});

test('the dunning form carries no hint lines', async ({ page }) => {
  await signIn(page);
  await page.goto(`${applicationUrl}/accounting/dunnings/new?fromInvoice=${invoice}`);
  await expect(page.locator('[role=dialog]').first()).toBeVisible({ timeout: 40_000 });
  await expect(page.getByText(/Lãi suất % một năm/u)).toHaveCount(0);
  await expect(page.getByText(/Bấm "Lấy khoản quá hạn"/u)).toHaveCount(0);
  await pictures(page, `/accounting/dunnings/new?fromInvoice=${invoice}`, 'dunning');
});

test('a subscription saved with a start of today has its first invoice at once', async ({ page }) => {
  await signIn(page);
  const item = await serviceItem(page);
  const plan = (
    await write(page, 'documents/subscriptionPlan/records', {
      values: { name: `[e2e] Gói remove4 ${Date.now()}`, currency: 'VND', item, priceDetermination: 'fixedRate', cost: 1_000_000, billingInterval: 'month', billingIntervalCount: 1 },
    })
  ).id as string;
  made.push({ type: 'subscriptionPlan', id: plan });
  subscription = (
    await write(page, 'documents/subscription/records', {
      values: { partyType: 'customer', party: customer, startDate: new Date().toISOString().slice(0, 10), generateInvoiceAt: 'beginningOfPeriod' },
      lines: { plans: [{ values: { plan, qty: 1 } }] },
    })
  ).id as string;
  made.push({ type: 'subscription', id: subscription });
  const listed = await get(page, `accounting/subscriptions/${subscription}/invoices`);
  const bills = (Array.isArray(listed) ? listed : ((listed.items ?? []) as Row[])) as Row[];
  expect(bills.length).toBeGreaterThanOrEqual(1);
  await page.goto(`${applicationUrl}/accounting/subscriptions/${subscription}`);
  await page.getByRole('button', { name: 'Thao tác' }).first().click({ timeout: 40_000 });
  for (const name of ['Lấy cập nhật', 'Lấy cập nhật ngay', 'Huỷ thuê bao'])
    await expect(page.getByRole('menuitem', { name, exact: true })).toBeVisible();
  await page.keyboard.press('Escape');
  await pictures(page, `/accounting/subscriptions/${subscription}`, 'subscription');
});
