/// <reference lib="dom" />
import { expect, test, type Page } from '@playwright/test';

import { scanText } from '../fixtures/view-scan';

// U11-P1: an approved payment request and dunning, opened as a person reads them, pass the read-only scan (no raw id, no stored day,
// no "*" of a required field). The dev data may hold none, so the test makes its own: an "[e2e]" customer with an overdue invoice, the
// dunning and the payment request of that invoice, both approved. All of it is cancelled and the customer turned off at the end
// (P3; it used to skip when the sample data had none). Run with APP_URL=…/main E2E_EMAIL=… E2E_PASSWORD=…
// pnpm exec playwright test tests/playwright/accounting-read-screens.test.ts
const applicationUrl = process.env.APP_URL?.replace(/\/$/, '');
const username = process.env.E2E_EMAIL;
const password = process.env.E2E_PASSWORD;
test.skip(
  !applicationUrl || !username || !password,
  'Set APP_URL, E2E_EMAIL and E2E_PASSWORD.',
);

type Row = Record<string, any>;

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
const origin = () => new URL(applicationUrl!).origin;
const writeHeaders = () => ({
  origin: origin(),
  'content-type': 'application/json',
  'Idempotency-Key': `${Date.now()}.${crypto.randomUUID()}`,
});
async function write(
  page: Page,
  method: 'post' | 'put',
  path: string,
  data: unknown,
): Promise<Row> {
  const response = await page.request[method](`${applicationUrl}/api/${path}`, {
    data,
    headers: writeHeaders(),
  });
  const body = (await response.json().catch(() => ({}))) as { data?: Row };
  expect(
    response.status(),
    `${path} ${JSON.stringify(body).slice(0, 400)}`,
  ).toBeLessThan(300);
  return body.data ?? {};
}
/** The rows `fromInvoice` answers are flat; a create takes each as `{ values }`, as the form sends them. */
const rowsOf = (lines: Row): Row =>
  Object.fromEntries(
    Object.entries(lines).map(([name, rows]) => [
      name,
      (rows as Row[]).map((values) => ({ values })),
    ]),
  );
async function read(page: Page, path: string): Promise<Row> {
  const response = await page.request.get(`${applicationUrl}/api/${path}`);
  expect(response.status(), path).toBe(200);
  return ((await response.json()) as { data: Row }).data;
}

/** What the page's dialog (or main) shows, scanned with the rules of `tests/fixtures/view-scan.ts`. */
async function problemsOf(page: Page, url: string): Promise<string[]> {
  await page.goto(`${applicationUrl}${url}`, { waitUntil: 'networkidle' });
  await page.waitForTimeout(1500);
  const { text, stars } = await page.evaluate(() => {
    const root =
      document.querySelector('[role=dialog]') ??
      document.querySelector('main') ??
      document.body;
    const parts: string[] = [];
    const walker = document.createTreeWalker(root, 4);
    for (let node = walker.nextNode(); node; node = walker.nextNode())
      parts.push(node.nodeValue ?? '');
    return {
      text: parts.join(' '),
      stars: root.querySelectorAll('[data-slot="doc-required"]').length,
    };
  });
  const found = scanText(text);
  return [
    ...found.uuids.map((id) => `raw id ${id}`),
    ...found.isoDays.map((day) => `stored day ${day}`),
    ...(stars ? [`${stars} required star(s)`] : []),
  ];
}

test.describe('read-only screens of B13 and B15', () => {
  test.setTimeout(180_000);
  test('an approved payment request and dunning read clean', async ({
    page,
  }) => {
    await signIn(page);
    const made: { type: string; id: string }[] = [];
    try {
      const customer = (
        await write(page, 'post', 'documents/customer/records', {
          values: {
            name: `[e2e] Khách đọc ${Date.now()}`,
            customerType: 'company',
          },
        })
      ).id as string;
      made.push({ type: 'customer', id: customer });
      // An item that is not a fixed asset: a sale of an asset item asks for the asset (asset.py:415 / ACCOUNTING_ASSET_SALE_ASSET_REQUIRED).
      const itemRows = (await read(page, 'documents/item/records?limit=100'))
        .items as Row[];
      const item = itemRows.find(
        (row) => !row.isFixedAsset && row.active !== false,
      )!.id;
      const invoice = (
        await write(page, 'post', 'documents/salesInvoice/records', {
          values: {
            postingDate: '2026-09-01',
            dueDate: '2026-10-15',
            customer,
            remarks: '[e2e] read screens',
          },
          lines: {
            items: [{ values: { itemCode: item, qty: 1, rate: 2_000_000 } }],
          },
        })
      ).id as string;
      made.push({ type: 'salesInvoice', id: invoice });
      await write(
        page,
        'post',
        `documents/salesInvoice/records/${invoice}/transitions/submit`,
        {},
      );

      const dunningBody = await read(
        page,
        `accounting/dunnings/fromInvoice?salesInvoice=${invoice}`,
      );
      const dunning = (
        await write(page, 'post', 'documents/dunning/records', {
          values: dunningBody.values,
          lines: rowsOf(dunningBody.lines),
        })
      ).id as string;
      made.push({ type: 'dunning', id: dunning });
      await write(
        page,
        'post',
        `documents/dunning/records/${dunning}/transitions/submit`,
        {},
      );
      expect(
        (await read(page, `documents/dunning/records/${dunning}`)).status,
      ).toBe('approved');

      const requestBody = await read(
        page,
        `accounting/paymentRequests/fromInvoice?referenceDoctype=salesInvoice&referenceName=${invoice}`,
      );
      const request = (
        await write(page, 'post', 'documents/paymentRequest/records', {
          values: requestBody.values,
          lines: rowsOf(requestBody.lines),
        })
      ).id as string;
      made.push({ type: 'paymentRequest', id: request });
      await write(
        page,
        'post',
        `documents/paymentRequest/records/${request}/transitions/submit`,
        {},
      );
      expect(
        (await read(page, `documents/paymentRequest/records/${request}`))
          .status,
      ).toBe('approved');

      expect(
        await problemsOf(page, `/accounting/payment-requests/${request}`),
        'payment request',
      ).toEqual([]);
      expect(
        await problemsOf(page, `/accounting/dunnings/${dunning}`),
        'dunning',
      ).toEqual([]);
    } finally {
      for (const item of made.reverse()) {
        const base = `${applicationUrl}/api/documents/${item.type}/records/${item.id}`;
        if (item.type === 'customer')
          await page.request.put(`${base}/active`, {
            data: { active: false },
            headers: writeHeaders(),
          });
        else
          await page.request.post(`${base}/transitions/cancel`, {
            data: { reason: '[e2e] read screens cleanup' },
            headers: writeHeaders(),
          });
      }
    }
  });
});
