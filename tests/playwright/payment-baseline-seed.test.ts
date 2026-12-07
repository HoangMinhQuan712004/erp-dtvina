/// <reference lib="dom" />
import { expect, test, type Page } from '@playwright/test';

/**
 * Makes the two records the payment baseline images are taken from (`payment-baseline.test.ts`): a draft and an approved receipt
 * of an approved invoice, all named "[e2e] wave4b baseline …" so the remark the server writes today is what the image shows.
 * It does nothing unless SEED=1, and prints the two ids to put in `payment-baseline.test.ts`:
 *
 *   SEED=1 APP_URL=https://erpc.superbai.io/main E2E_EMAIL=… E2E_PASSWORD=… pnpm exec playwright test tests/playwright/payment-baseline-seed.test.ts
 *
 * The cleaner `scripts/deploy/clean-wave4b-data.mjs` keeps the two ids it names in `KEEP_IDS`: change them there too.
 */
const applicationUrl = process.env.APP_URL?.replace(/\/$/, '');
const username = process.env.E2E_EMAIL;
const password = process.env.E2E_PASSWORD;
test.skip(
  process.env.SEED !== '1' || !applicationUrl || !username || !password,
  'Set SEED=1, APP_URL, E2E_EMAIL and E2E_PASSWORD.',
);
test.describe.configure({ mode: 'serial' });
test.use({ viewport: { width: 1440, height: 900 } });

const MARK = '[e2e] wave4b baseline';
const origin = () => new URL(applicationUrl!).origin;

async function api(
  page: Page,
  method: 'GET' | 'POST',
  path: string,
  body?: unknown,
): Promise<{ status: number; data: any }> {
  const response = await page.request.fetch(`${applicationUrl}/api${path}`, {
    method,
    headers: {
      origin: origin(),
      'content-type': 'application/json',
      'Idempotency-Key': `${Date.now()}.${crypto.randomUUID()}`,
    },
    data: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await response.text();
  let json: any;
  try {
    json = JSON.parse(text);
  } catch {
    json = {};
  }
  return { status: response.status(), data: json.data };
}

async function ensure(
  page: Page,
  type: string,
  name: string,
  values: Record<string, unknown> = {},
  extra: Record<string, unknown> = {},
): Promise<string> {
  const list = await api(
    page,
    'GET',
    `/documents/${type}/records?limit=50&q=${encodeURIComponent(name)}`,
  );
  const found = list.data?.items?.find(
    (item: { name?: string }) => item.name === name,
  );
  if (found) return found.id as string;
  const made = await api(page, 'POST', `/documents/${type}/records`, {
    values: { name, ...values },
    ...extra,
  });
  expect({ type, status: made.status }).toEqual({ type, status: 201 });
  return made.data.id as string;
}

/** An approved invoice of 800.000 for the baseline customer, and the payment form made from it, saved as a draft. */
async function draftReceipt(page: Page, reference: string): Promise<string> {
  const uom = await ensure(page, 'uom', `${MARK} Cái`);
  const customer = await ensure(page, 'customer', `${MARK} Khách hàng`);
  const group = await ensure(page, 'itemGroup', `${MARK} Nhóm`);
  const item = await ensure(
    page,
    'item',
    `${MARK} Mặt hàng`,
    { uom, itemGroup: group },
    { code: 'E2E-W4B-BASE' },
  );
  const invoice = await api(page, 'POST', '/documents/salesInvoice/records', {
    values: { postingDate: new Date().toISOString().slice(0, 10), customer },
    lines: { items: [{ values: { itemCode: item, qty: 1, rate: 800000 } }] },
  });
  expect(invoice.status).toBe(201);
  const id = invoice.data.id as string;
  const approved = await api(
    page,
    'POST',
    `/documents/salesInvoice/records/${id}/transitions/submit`,
    {},
  );
  expect(approved.status).toBe(200);
  await page.goto(
    `${applicationUrl}/accounting/payment-entries/new?fromInvoice=salesInvoice:${id}&back=/sales/sales-invoices/${id}`,
  );
  await page.locator('[data-slot=payment-fields]').waitFor({ timeout: 30_000 });
  await page.getByLabel('Số tham chiếu ngân hàng').fill(reference);
  await page
    .getByRole('button', { name: /Ngày tham chiếu ngân hàng/u })
    .click();
  await page.getByPlaceholder('dd/mm/yyyy').fill('06/12/2026');
  await page.keyboard.press('Enter');
  await page.waitForTimeout(600);
  await page.getByRole('button', { name: /Lưu nháp/u }).click();
  await page.waitForURL(
    (url) =>
      /\/accounting\/payment-entries\/[^/?]+/u.test(url.pathname) &&
      !url.pathname.endsWith('/new'),
    { timeout: 60_000 },
  );
  return page
    .url()
    .split('/accounting/payment-entries/')[1]!
    .split(/[?#]/u)[0]!;
}

test('a draft and an approved receipt for the payment baseline', async ({
  page,
}) => {
  await page.request.post(`${applicationUrl}/api/auth/sign-in/username`, {
    data: { username, password },
    headers: { origin: origin() },
  });
  const draft = await draftReceipt(page, `${MARK} UNC-1`);
  const toApprove = await draftReceipt(page, `${MARK} UNC-2`);
  const approved = await api(
    page,
    'POST',
    `/documents/paymentEntry/records/${toApprove}/transitions/submit`,
    {},
  );
  expect(approved.status).toBe(200);
  console.log(`BASELINE draft=${draft} approved=${toApprove}`);
});
