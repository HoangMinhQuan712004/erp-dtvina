/// <reference lib="dom" />
import { expect, test, type Page } from '@playwright/test';

// U11-B12 tax flow against the running application (docs/design/accounting-ui.md; ERPNext's tax rules, get_party_details):
//   1  Two "[e2e]" customers, two "[e2e]" tax rules (customer A: the sales template "Thuế GTGT 10%"; customer B with a tax category:
//      a "[e2e]" 8% template). A new sales invoice for customer A takes the 10% template in by itself, and the tax table holds its row.
//   2  The tax table is edited by hand (rate 10 -> 5), then the customer is changed to B: the rule's 8% template replaces the table
//      at once (party.py set_taxes), with its rate.
//   3  The invoice is saved, approved ("Duyệt" in the Permanently Submit question) and cancelled; the tax rules are turned off.
// Run at 1440 with the mouse and at 390 with touch. Everything it makes is marked "[e2e]" and cancelled, removed or turned off at the end.
// APP_URL=http://127.0.0.1:13100/main E2E_EMAIL=… E2E_PASSWORD=… pnpm exec playwright test tests/playwright/accounting-b12-flows.test.ts
const applicationUrl = process.env.APP_URL?.replace(/\/$/, '');
const username = process.env.E2E_EMAIL;
const password = process.env.E2E_PASSWORD;
test.skip(
  !applicationUrl || !username || !password,
  'Set APP_URL, E2E_EMAIL and E2E_PASSWORD.',
);

const origin = () => new URL(applicationUrl!).origin;
const writeHeaders = () => ({
  origin: origin(),
  'content-type': 'application/json',
  'Idempotency-Key': `${Date.now()}.${crypto.randomUUID()}`,
});
type Row = Record<string, any>;

async function signIn(page: Page) {
  const response = await page.request.post(
    `${applicationUrl}/api/auth/sign-in/username`,
    { data: { username, password }, headers: { origin: origin() } },
  );
  expect(response.status()).toBe(200);
}
async function get(page: Page, path: string): Promise<Row> {
  const response = await page.request.get(`${applicationUrl}/api/${path}`);
  expect(response.status(), path).toBe(200);
  return ((await response.json()) as { data: Row }).data;
}
async function send(
  page: Page,
  method: 'post' | 'put' | 'delete',
  path: string,
  data?: unknown,
): Promise<Row> {
  const response = await page.request[method](`${applicationUrl}/api/${path}`, {
    data,
    headers: writeHeaders(),
  });
  expect(response.status(), path).toBeLessThan(300);
  return (
    ((await response.json().catch(() => ({}))) as { data?: Row }).data ?? {}
  );
}
const make = (page: Page, type: string, values: Row, lines?: Row) =>
  send(page, 'post', `documents/${type}/records`, {
    values,
    ...(lines ? { lines } : {}),
  });
const turnOff = (page: Page, type: string, id: string) =>
  send(page, 'put', `documents/${type}/records/${id}/active`, {
    active: false,
  });

const profiles = [
  { name: '1440 mouse', width: 1440, height: 1100, touch: false },
  { name: '390 touch', width: 390, height: 844, touch: true },
];

for (const profile of profiles)
  test(`a tax rule fills the invoice and replaces a hand-edited table (${profile.name})`, async ({
    browser,
  }) => {
    test.setTimeout(240_000);
    const context = await browser.newContext({
      viewport: { width: profile.width, height: profile.height },
      hasTouch: profile.touch,
      isMobile: profile.touch,
    });
    const page = await context.newPage();
    await signIn(page);
    const made: { type: string; id: string }[] = [];
    let invoice = '';
    try {
      const stamp = `${profile.width}-${Date.now() % 100000}`;
      // The sample's 10% template, and the account of its tax row for the 8% one.
      const templates = (
        await get(
          page,
          'documents/salesTaxesAndChargesTemplate/records?limit=100',
        )
      ).items as Row[];
      const ten = templates.find((row) => row.name === 'Thuế GTGT 10%');
      test.skip(!ten, 'The sample "Thuế GTGT 10%" template is missing.');
      const tenFull = await get(
        page,
        `documents/salesTaxesAndChargesTemplate/records/${ten!.id}`,
      );
      const taxRow = (tenFull.lines.taxes as Row[])[0]!;
      const category = await make(page, 'taxCategory', {
        name: `[e2e] Nhóm thuế ${stamp}`,
      });
      made.push({ type: 'taxCategory', id: category.id });
      const eight = await make(
        page,
        'salesTaxesAndChargesTemplate',
        { name: `[e2e] Thuế 8% ${stamp}`, isDefault: false },
        {
          taxes: [
            {
              values: {
                chargeType: 'onNetTotal',
                accountHead: taxRow.accountHead,
                costCenter: taxRow.costCenter,
                description: 'Thuế GTGT 8% [e2e]',
                rate: '8',
                includedInPrintRate: false,
                includedInPaidAmount: false,
                setByItemTaxTemplate: false,
                dontRecomputeTax: false,
              },
            },
          ],
        },
      );
      made.push({ type: 'salesTaxesAndChargesTemplate', id: eight.id });
      const customerA = await make(page, 'customer', {
        name: `[e2e] Khách thuế A ${stamp}`,
        customerType: 'company',
      });
      const customerB = await make(page, 'customer', {
        name: `[e2e] Khách thuế B ${stamp}`,
        customerType: 'company',
        taxCategory: category.id,
      });
      made.push(
        { type: 'customer', id: customerA.id },
        { type: 'customer', id: customerB.id },
      );
      const ruleA = await make(page, 'taxRule', {
        taxType: 'sales',
        salesTaxTemplate: ten!.id,
        customer: customerA.id,
        priority: 1,
      });
      const ruleB = await make(page, 'taxRule', {
        taxType: 'sales',
        salesTaxTemplate: eight.id,
        customer: customerB.id,
        taxCategory: category.id,
        priority: 1,
      });
      made.push(
        { type: 'taxRule', id: ruleA.id },
        { type: 'taxRule', id: ruleB.id },
      );

      const pick = async (name: string, text: string) => {
        await page.getByRole('combobox', { name, exact: true }).click();
        if (text) {
          // On touch the list opens in a sheet whose search box is not focused by itself; on the mouse the typing lands in the list.
          const search = page.getByRole('combobox', { name: 'Gõ mã hoặc tên' });
          if (await search.isVisible()) await search.fill(text);
          else await page.keyboard.type(text);
        }
        // The list filters after the typing: wait for the option that carries the text, not for the first one (the unfiltered list's).
        const option = text
          ? page.getByRole('option', { name: text }).first()
          : page.getByRole('option').first();
        await expect(option).toBeVisible({ timeout: 15_000 });
        await option.click();
      };
      const template = page.getByRole('combobox', {
        name: 'Mẫu thuế và phí',
        exact: true,
      });

      await page.goto(`${applicationUrl}/sales/sales-invoices/new`);
      // 1  customer A: the 10% template comes in by itself, with its row.
      await pick('Khách hàng', `Khách thuế A ${stamp}`);
      await expect(template).toContainText('Thuế GTGT 10%', {
        timeout: 20_000,
      });
      await page.getByRole('button', { name: 'Thêm dòng' }).first().click();
      // An item that is not a fixed asset (a sale of an asset item asks for the asset, asset.py:415) and has no item tax of its own (the
      // rule's rate must be the one that counts), found by its name: the sample mouse. The unfiltered list now starts with the tests' own items.
      const plainItem = (
        (await get(page, 'documents/item/records?q=Chu%E1%BB%99t&limit=100'))
          .items as Row[]
      ).find(
        (row) =>
          !row.isFixedAsset &&
          row.active !== false &&
          !String(row.name).startsWith('['),
      )!;
      await pick('Mặt hàng 1', String(plainItem.name));
      await page.getByLabel('Số lượng 1').fill('2');
      await page.getByLabel('Đơn giá 1').first().fill('100000');
      await page.keyboard.press('Tab');
      const rate = page.getByLabel('Thuế suất 1');
      await expect(rate).toHaveValue('10');
      // 2  a hand edit, then another customer: the rule's template replaces the table at once, as ERPNext does.
      await rate.fill('5');
      await page.keyboard.press('Tab');
      await pick('Khách hàng', `Khách thuế B ${stamp}`);
      await expect(template).toContainText(`[e2e] Thuế 8% ${stamp}`, {
        timeout: 20_000,
      });
      await expect(rate).toHaveValue('8');
      await expect(page.getByRole('button', { name: /^Dùng mẫu/ })).toHaveCount(
        0,
      );
      // 3  save, approve.
      await page.getByRole('button', { name: /^Lưu hoá đơn/ }).click();
      await expect(page).toHaveURL(/\/sales\/sales-invoices\/[0-9a-f-]{36}$/, {
        timeout: 30_000,
      });
      invoice = new URL(page.url()).pathname.split('/').pop()!;
      await page.getByRole('button', { name: /^Xác nhận/ }).click();
      await page
        .getByRole('dialog')
        .last()
        .getByRole('button', { name: /^Duyệt$/u })
        .last()
        .click();
      await expect
        .poll(
          async () =>
            (
              (await get(
                page,
                `documents/salesInvoice/records/${invoice}/process`,
              )) as Row
            ).status,
          { timeout: 30_000 },
        )
        .toBe('approved');
      // The 8% template's tax: 2 × 100.000 × 8% = 16.000 on 200.000.
      const saved = await get(
        page,
        `documents/salesInvoice/records/${invoice}`,
      );
      expect(Number(saved.grandTotal)).toBe(216000);
    } finally {
      if (invoice) {
        const status = await page.request.get(
          `${applicationUrl}/api/documents/salesInvoice/records/${invoice}/process`,
        );
        const state =
          status.status() === 200
            ? ((await status.json()) as { data: Row }).data.status
            : 'gone';
        const base = `${applicationUrl}/api/documents/salesInvoice/records/${invoice}`;
        if (state === 'approved')
          await page.request.post(`${base}/cancel`, {
            data: { reason: 'test cleanup' },
            headers: writeHeaders(),
          });
        else if (state === 'draft')
          await page.request.delete(base, { headers: writeHeaders() });
      }
      for (const { type, id } of made.reverse())
        await turnOff(page, type, id).catch(() => undefined);
      await context.close();
    }
  });
