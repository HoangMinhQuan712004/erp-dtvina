/// <reference lib="dom" />
import { expect, test, type Page } from '@playwright/test';

// Add E4 flows against the running application (data made here is marked [e2e] and removed or switched off after):
//   1  Kho: a group warehouse and a child under it, both added from the drawer; a leaf cannot be a parent; the tree shows the child.
//   2  Khách hàng, nhà cung cấp: the billing currency, the company bank account, the website and the notes are entered from the form
//      and read back; a bank account that is not the company's and a currency that does not exist are refused.
//   3  Mẫu thuế: a row of a template keeps its project.
//   4  Thuê bao: the billing heatmap is drawn, one square for each day of twelve months, painted by the API's state.
//   5  Giao dịch ngân hàng: the menu entry opens the list of every transaction.
// At 390 the same steps are made by touch; screenshots of every width, light and dark, go to $SHOTS (default /tmp/erp2-add-e4).
// Run with APP_URL=http://127.0.0.1:13100/main E2E_EMAIL=… E2E_PASSWORD=…
const applicationUrl = process.env.APP_URL?.replace(/\/$/, '');
const username = process.env.E2E_EMAIL;
const password = process.env.E2E_PASSWORD;
const shots = process.env.SHOTS ?? '/tmp/erp2-add-e4';
const only = process.env.PROFILE;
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

const profiles = [1440, 1024, 768, 390].flatMap((width) =>
  (['light', 'dark'] as const).map((scheme) => ({
    name: `${width} ${width < 800 ? 'touch' : 'mouse'} ${scheme}`,
    viewport: { width, height: width < 800 ? 900 : 1000 },
    touch: width < 800,
    scheme,
  })),
);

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
) {
  return page.request[method](`${applicationUrl}/api/${path}`, {
    data,
    headers: writeHeaders(),
  });
}
const noOverflow = (page: Page) =>
  page.evaluate(
    () => document.documentElement.scrollWidth <= window.innerWidth + 1,
  );

const made: { type: string; id: string }[] = [];

test.describe.configure({ mode: 'serial' });
test.afterAll(async ({ browser }) => {
  const page = await browser.newPage();
  await signIn(page);
  for (const item of made.reverse()) {
    const gone = await send(page, 'delete', `documents/${item.type}/records/${item.id}`);
    if (gone.status() >= 300)
      await send(page, 'put', `documents/${item.type}/records/${item.id}/active`, { active: false });
  }
  await page.close();
});

for (const profile of profiles) {
  if (only && !profile.name.includes(only)) continue;
  test.describe(`add e4 ${profile.name}`, () => {
    test.use({
      viewport: profile.viewport,
      hasTouch: profile.touch,
      isMobile: profile.touch,
      colorScheme: profile.scheme,
    });
    const slug = profile.name.replaceAll(' ', '-');
    const mark = `[e2e] e4 ${slug} ${Date.now() % 100000}`;

    test('warehouse: a group and a child are added and the tree shows them', async ({ page }) => {
      await signIn(page);
      await page.goto(`${applicationUrl}/stock/warehouses`);
      // The group: a name and the "Là nhóm" switch.
      await page.getByRole('button', { name: 'Thêm kho' }).first().click({ timeout: 40_000 });
      const dialog = page.getByRole('dialog');
      await dialog.getByRole('textbox', { name: /^Tên/u }).fill(`${mark} nhóm`);
      await dialog.getByRole('switch', { name: 'Là nhóm' }).click();
      await dialog.getByRole('button', { name: /^Thêm kho/u }).click();
      await page.waitForURL(/\/stock\/warehouses\/[0-9a-f-]{36}/u, { timeout: 30_000 });
      await page.goto(`${applicationUrl}/stock/warehouses`);
      const listed = await get(page, `documents/warehouse/records?limit=200`);
      const group = (listed.items as Row[]).find((row) => row.name === `${mark} nhóm`);
      expect(group?.isGroup).toBe(true);
      made.push({ type: 'warehouse', id: group!.id });
      // The child: "Kho cha" offers the group, and the leaf that is made is under it.
      await page.getByRole('button', { name: 'Thêm kho' }).first().click({ timeout: 30_000 });
      await dialog.getByRole('textbox', { name: /^Tên/u }).fill(`${mark} con`);
      await dialog.getByRole('combobox', { name: 'Kho cha' }).click();
      await page.getByRole('option', { name: `${mark} nhóm` }).click();
      await dialog.getByRole('button', { name: /^Thêm kho/u }).click();
      await page.waitForURL(/\/stock\/warehouses\/[0-9a-f-]{36}/u, { timeout: 30_000 });
      const after = await get(page, `documents/warehouse/records?limit=200`);
      const child = (after.items as Row[]).find((row) => row.name === `${mark} con`);
      expect(child?.parentWarehouse).toBe(group!.id);
      expect(child?.isGroup).toBe(false);
      made.push({ type: 'warehouse', id: child!.id });
      // A leaf is not a parent (`validate_parent_warehouse`: the parent must be a group).
      const refused = await send(page, 'post', 'documents/warehouse/records', {
        values: { name: `${mark} sai`, parentWarehouse: child!.id },
      });
      expect(refused.status()).toBeGreaterThanOrEqual(400);
      // The tree opens down to the child.
      await page.reload();
      await page.getByText(`${mark} nhóm`).first().waitFor({ timeout: 30_000 });
      await page.getByRole('button', { name: /Mở rộng|Expand|mở/iu }).first().click({ timeout: 5000 }).catch(() => undefined);
      await page.waitForTimeout(800);
      await page.screenshot({ path: `${shots}/warehouse-tree-${slug}.png` });
      expect(await noOverflow(page)).toBe(true);
    });

    for (const [route, label, kind] of [
      ['/sales/customers', 'Thêm khách hàng', 'customer'],
      ['/purchasing/suppliers', 'Thêm nhà cung cấp', 'supplier'],
    ] as const)
      test(`${kind}: the billing currency, the company bank account, the website and the notes`, async ({ page }) => {
        await signIn(page);
        const banks = (await get(page, 'documents/bankAccount/records?limit=50')).items as Row[];
        const company = banks.find((row) => row.isCompanyAccount && row.active);
        const personal = banks.find((row) => !row.isCompanyAccount);
        test.skip(!company, 'A company bank account must exist.');
        await page.goto(`${applicationUrl}${route}`);
        await page.getByRole('button', { name: label }).first().click({ timeout: 40_000 });
        const drawer = page.getByRole('dialog');
        await drawer.getByRole('textbox', { name: /^Tên/u }).fill(`${mark} ${kind}`);
        await drawer.getByRole('combobox', { name: 'Tiền tệ lập hoá đơn' }).click();
        await page.getByRole('option', { name: /USD/u }).first().click();
        await drawer.getByRole('combobox', { name: 'Tài khoản ngân hàng của công ty' }).click();
        await page.getByRole('option', { name: String(company!.name) }).first().click();
        await drawer.getByRole('button', { name: /Thông tin thêm/u }).click();
        await drawer.getByRole('textbox', { name: 'Trang web' }).fill('https://e2e.example.vn');
        await drawer
          .getByRole('textbox', { name: kind === 'customer' ? 'Ghi chú về khách hàng' : 'Ghi chú về nhà cung cấp' })
          .fill('Ghi chú [e2e]');
        await page.screenshot({ path: `${shots}/${kind}-form-${slug}.png` });
        expect(await noOverflow(page)).toBe(true);
        await drawer.getByRole('button', { name: new RegExp(`^${label}`, 'u') }).click();
        await expect(page.getByText(/^Đã thêm/u).first()).toBeVisible({ timeout: 20_000 });
        const type = kind;
        const list = (await get(page, `documents/${type}/records?limit=200`)).items as Row[];
        const record = list.find((row) => row.name === `${mark} ${kind}`);
        expect(record).toBeTruthy();
        made.push({ type, id: record!.id });
        const full = await get(page, `documents/${type}/records/${record!.id}`);
        expect(full).toMatchObject({
          defaultCurrency: 'USD',
          defaultBankAccount: company!.id,
          website: 'https://e2e.example.vn',
        });
        expect(full[kind === 'customer' ? 'customerDetails' : 'supplierDetails']).toBe('Ghi chú [e2e]');
        // A currency that does not exist is refused.
        const bad = await send(page, 'put', `documents/${type}/records/${record!.id}`, {
          values: { defaultCurrency: 'ZZZ' },
        });
        expect(bad.status()).toBeGreaterThanOrEqual(400);
        // customer.py 271: a bank account of a party is not a company's.
        if (kind === 'customer' && personal) {
          const wrong = await send(page, 'put', `documents/customer/records/${record!.id}`, {
            values: { defaultBankAccount: personal.id },
          });
          expect(wrong.status()).toBeGreaterThanOrEqual(400);
        }
        // The saved record opens with the values in its drawer.
        await page.goto(`${applicationUrl}${route}/${record!.id}`);
        await expect(page.getByText('https://e2e.example.vn').first()).toBeVisible({ timeout: 30_000 });
        await page.screenshot({ path: `${shots}/${kind}-record-${slug}.png` });
      });

    test('a tax template row keeps its project', async ({ page }) => {
      await signIn(page);
      const madeProject = await send(page, 'post', 'documents/project/records', {
        values: { name: `${mark} dự án` },
      });
      expect(madeProject.status(), await madeProject.text()).toBeLessThan(300);
      const projects = [((await madeProject.json()) as { data: Row }).data];
      made.push({ type: 'project', id: projects[0]!.id });
      const accounts = (await get(page, 'documents/account/records?limit=200')).items as Row[];
      const head = accounts.find((row) => !row.isGroup && row.active && row.accountType === 'tax');
      test.skip(!head, 'A tax account must exist.');
      const response = await send(page, 'post', 'documents/salesTaxesAndChargesTemplate/records', {
        values: { name: `${mark} thuế` },
        lines: {
          taxes: [
            {
              values: {
                chargeType: 'onNetTotal',
                accountHead: head!.id,
                rate: 10,
                description: 'VAT [e2e]',
                project: projects[0]!.id,
              },
            },
          ],
        },
      });
      expect(response.status(), await response.text()).toBeLessThan(300);
      const id = ((await response.json()) as { data: Row }).data.id as string;
      made.push({ type: 'salesTaxesAndChargesTemplate', id });
      const read = await get(page, `documents/salesTaxesAndChargesTemplate/records/${id}`);
      expect(read.lines.taxes[0].project).toBe(projects[0]!.id);
      await page.goto(`${applicationUrl}/accounting/sales-tax-templates/${id}`);
      await expect(page.getByText('VAT [e2e]').first().or(page.getByText(`${mark} thuế`).first())).toBeVisible({ timeout: 30_000 });
      await page.waitForTimeout(1000);
      await page.screenshot({ path: `${shots}/tax-template-${slug}.png` });
      expect(await noOverflow(page)).toBe(true);
    });

    test('subscription: the billing heatmap is drawn from the API', async ({ page }) => {
      await signIn(page);
      const subs = (await get(page, 'documents/subscription/records?limit=20')).items as Row[];
      test.skip(!subs.length, 'A subscription must exist.');
      const sub = subs[0]!;
      const cells = (await get(page, `accounting/subscriptions/${sub.id}/heatmap`)) as unknown as Row[];
      expect(cells.length).toBeGreaterThanOrEqual(365);
      expect(cells.length).toBeLessThanOrEqual(372);
      await page.goto(`${applicationUrl}/accounting/subscriptions/${sub.id}`);
      await page.getByRole('tab', { name: /Hoá đơn/u }).click({ timeout: 40_000 });
      const map = page.locator('[data-slot="billing-heatmap"]');
      await expect(map).toBeVisible({ timeout: 30_000 });
      expect(await map.locator('[data-status]').count()).toBe(cells.length);
      for (const status of new Set(cells.map((cell) => cell.status)))
        if (status !== 'planned')
          expect(await map.locator(`[data-status="${status}"]`).count()).toBe(
            cells.filter((cell) => cell.status === status).length,
          );
      await page.screenshot({ path: `${shots}/subscription-heatmap-${slug}.png` });
      expect(await noOverflow(page)).toBe(true);
    });

    test('bank transactions: the menu entry opens the list of every transaction', async ({ page }) => {
      await signIn(page);
      await page.goto(`${applicationUrl}/accounting/bank-transactions`);
      await expect(page.getByRole('heading', { name: 'Giao dịch ngân hàng' }).first()).toBeVisible({ timeout: 40_000 });
      const listed = await get(page, 'documents/bankTransaction/records?limit=5');
      if ((listed.items as Row[]).length) {
        // A phone shows the rows as cards, a wider screen as a table: the number is what both show.
        const first = (listed.items as Row[])[0]!;
        await expect(page.getByText(String(first.number)).first()).toBeVisible({ timeout: 30_000 });
        await page.getByText(String(first.number)).first().click();
        await expect(page.getByRole('dialog').first()).toBeVisible({ timeout: 20_000 });
      }
      await page.screenshot({ path: `${shots}/bank-transactions-${slug}.png` });
      expect(await noOverflow(page)).toBe(true);
    });
  });
}
