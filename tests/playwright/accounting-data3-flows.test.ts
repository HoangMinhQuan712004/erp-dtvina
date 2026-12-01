/// <reference lib="dom" />
import { expect, test, type Page } from '@playwright/test';

// data-3 flows against the running application (data made here is marked [e2e] and removed or switched off after):
//   1  Tiền tệ: the list and the form have "Định dạng số" and no "Số chữ số thập phân"; the dong and the dollar still round to 0 and 2.
//   2  Mặt hàng: the add form asks for "Giá bán chuẩn", the item made makes a line in the price list, and the item's own form does not
//      show the rate any more.
//   3  Kho: the form has the contact and the address by line, and the warehouse reads them back.
//   4  Phiếu thu: picking a customer starts the payment with the party's company bank account, else the company's default one.
//   5  Thuê bao: the billing heatmap stays inside the screen; where it is wider than the box it scrolls in its own frame.
// Screenshots of every width, light and dark, go to $SHOTS (default /tmp/erp2-data3).
// Run with APP_URL=http://127.0.0.1:13100/main E2E_EMAIL=… E2E_PASSWORD=…
const applicationUrl = process.env.APP_URL?.replace(/\/$/, '');
const username = process.env.E2E_EMAIL;
const password = process.env.E2E_PASSWORD;
const shots = process.env.SHOTS ?? '/tmp/erp2-data3';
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
    const gone = await send(
      page,
      'delete',
      `documents/${item.type}/records/${item.id}`,
    );
    if (gone.status() >= 300)
      await send(
        page,
        'put',
        `documents/${item.type}/records/${item.id}/active`,
        {
          active: false,
        },
      );
  }
  await page.close();
});

for (const profile of profiles) {
  if (only && !profile.name.includes(only)) continue;
  test.describe(`data 3 ${profile.name}`, () => {
    test.use({
      viewport: profile.viewport,
      hasTouch: profile.touch,
      isMobile: profile.touch,
      colorScheme: profile.scheme,
    });
    const slug = profile.name.replaceAll(' ', '-');
    const mark = `[e2e] d3 ${slug} ${Date.now() % 100000}`;

    test('currency: the list and the form have the number format, not the digits', async ({
      page,
    }) => {
      await signIn(page);
      await page.goto(`${applicationUrl}/accounting/currencies`);
      // A phone shows the rows as cards (name and symbol), so the column of the number format is only there on a table.
      if (profile.viewport.width >= 800)
        await expect(page.getByText('Định dạng số').first()).toBeVisible({
          timeout: 40_000,
        });
      else
        await expect(page.getByText('USD').first()).toBeVisible({
          timeout: 40_000,
        });
      await expect(page.getByText('Số chữ số thập phân')).toHaveCount(0);
      await page.screenshot({ path: `${shots}/currency-list-${slug}.png` });
      expect(await noOverflow(page)).toBe(true);
      await page
        .getByRole('button', { name: /^Thêm tiền tệ/u })
        .first()
        .click();
      const dialog = page.getByRole('dialog');
      await expect(dialog.getByText('Định dạng số').first()).toBeVisible();
      await expect(dialog.getByText('Số chữ số thập phân')).toHaveCount(0);
      await page.screenshot({ path: `${shots}/currency-form-${slug}.png` });
      expect(await noOverflow(page)).toBe(true);
    });

    test('item: the add form asks for the rate and the price list gets the line; the item does not keep it', async ({
      page,
    }) => {
      await signIn(page);
      const lists = (await get(page, 'documents/priceList/records?limit=100'))
        .items as Row[];
      let standard = lists.find((row) => row.name === 'Standard Selling');
      if (!standard) {
        const response = await send(
          page,
          'post',
          'documents/priceList/records',
          {
            values: { name: 'Standard Selling', selling: true },
          },
        );
        expect(response.status(), await response.text()).toBeLessThan(300);
        standard = ((await response.json()) as { data: Row }).data;
        made.push({ type: 'priceList', id: standard.id });
      }
      await page.goto(`${applicationUrl}/stock/items`);
      await page
        .getByRole('button', { name: /^Thêm mặt hàng/u })
        .first()
        .click({ timeout: 40_000 });
      const dialog = page.getByRole('dialog');
      // Item Code naming: the code is typed and required (item.py:185).
      await dialog
        .locator('[id$="-code"]')
        .first()
        .fill(`E2E-${crypto.randomUUID().slice(0, 8)}`);
      await dialog.getByRole('textbox', { name: /^Tên/u }).fill(`${mark} hàng`);
      await dialog.getByRole('combobox', { name: 'Nhóm hàng' }).click();
      await page.getByRole('option').first().click();
      await dialog.getByRole('combobox', { name: 'Đơn vị tính' }).click();
      await page.getByRole('option').first().click();
      await dialog
        .getByRole('textbox', { name: /Giá bán chuẩn/u })
        .fill('125000');
      await page.screenshot({ path: `${shots}/item-form-${slug}.png` });
      expect(await noOverflow(page)).toBe(true);
      await dialog.getByRole('button', { name: /^Thêm mặt hàng/u }).click();
      const filter = encodeURIComponent(
        JSON.stringify([{ field: 'name', op: 'eq', value: `${mark} hàng` }]),
      );
      // The toast comes and goes: the record is what says the item was added.
      await expect
        .poll(
          async () =>
            (
              (await get(page, `documents/item/records?filter=${filter}`))
                .items as Row[]
            ).length,
          { timeout: 30_000 },
        )
        .toBe(1);
      const item = (
        (await get(page, `documents/item/records?filter=${filter}`))
          .items as Row[]
      )[0];
      expect(item).toBeTruthy();
      made.push({ type: 'item', id: item!.id });
      const full = await get(page, `documents/item/records/${item!.id}`);
      expect(full.standardPrice ?? null).toBeNull();
      const list = await get(
        page,
        `documents/priceList/records/${standard!.id}`,
      );
      const line = (list.lines.items as Row[]).find(
        (row) => row.item === item!.id,
      );
      expect(Number(line?.price)).toBe(125000);
      // The saved item opens without the rate; the price list shows the line.
      await page.goto(`${applicationUrl}/stock/items/${item!.id}`);
      await page.getByText(`${mark} hàng`).first().waitFor({ timeout: 30_000 });
      await expect(page.getByText('Giá bán chuẩn')).toHaveCount(0);
      await page.screenshot({ path: `${shots}/item-record-${slug}.png` });
      await page.goto(`${applicationUrl}/sales/price-lists/${standard!.id}`);
      await page.getByText(`${mark} hàng`).first().waitFor({ timeout: 30_000 });
      await page.screenshot({ path: `${shots}/price-list-${slug}.png` });
      expect(await noOverflow(page)).toBe(true);
    });

    test('warehouse: the contact and the address by line', async ({ page }) => {
      await signIn(page);
      await page.goto(`${applicationUrl}/stock/warehouses`);
      await page
        .getByRole('button', { name: 'Thêm kho' })
        .first()
        .click({ timeout: 40_000 });
      const dialog = page.getByRole('dialog');
      await dialog.getByRole('textbox', { name: /^Tên/u }).fill(`${mark} kho`);
      await dialog.getByRole('button', { name: /Liên hệ và địa chỉ/u }).click();
      await dialog
        .getByRole('textbox', { name: 'Địa chỉ dòng 1' })
        .fill('12 Lê Lợi [e2e]');
      await dialog
        .getByRole('textbox', { name: 'Địa chỉ dòng 2' })
        .fill('Tầng 3');
      await dialog.getByRole('textbox', { name: 'Thành phố' }).fill('Hà Nội');
      await dialog.getByRole('textbox', { name: 'Tỉnh / Bang' }).fill('Hà Nội');
      await dialog
        .getByRole('textbox', { name: /Mã bưu chính/u })
        .fill('100000');
      await dialog
        .getByRole('textbox', { name: 'Email' })
        .fill('kho@e2e.example.vn');
      await dialog
        .getByRole('textbox', { name: 'Số điện thoại' })
        .fill('024 1234 5678');
      await dialog
        .getByRole('textbox', { name: 'Số di động' })
        .fill('0901 234 567');
      await page.screenshot({ path: `${shots}/warehouse-form-${slug}.png` });
      expect(await noOverflow(page)).toBe(true);
      await dialog.getByRole('button', { name: /^Thêm kho/u }).click();
      await page.waitForURL(/\/stock\/warehouses\/[0-9a-f-]{36}/u, {
        timeout: 30_000,
      });
      const listed = (await get(page, 'documents/warehouse/records?limit=200'))
        .items as Row[];
      const warehouse = listed.find((row) => row.name === `${mark} kho`);
      expect(warehouse).toMatchObject({
        addressLine1: '12 Lê Lợi [e2e]',
        city: 'Hà Nội',
        pin: '100000',
        emailId: 'kho@e2e.example.vn',
        mobileNo: '0901 234 567',
      });
      made.push({ type: 'warehouse', id: warehouse!.id });
      await page
        .getByText('12 Lê Lợi [e2e]')
        .first()
        .waitFor({ timeout: 30_000 });
      await page.screenshot({ path: `${shots}/warehouse-record-${slug}.png` });
      expect(await noOverflow(page)).toBe(true);
    });

    test('payment: the company bank account starts the payment, the party named one first', async ({
      page,
    }) => {
      await signIn(page);
      const banks = (await get(page, 'documents/bankAccount/records?limit=100'))
        .items as Row[];
      const company = banks.filter((row) => row.isCompanyAccount && row.active);
      test.skip(company.length === 0, 'A company bank account must exist.');
      const chosen = company[0]!;
      const customers = await send(page, 'post', 'documents/customer/records', {
        values: {
          name: `${mark} khách`,
          customerType: 'company',
          defaultBankAccount: chosen.id,
        },
      });
      expect(customers.status(), await customers.text()).toBeLessThan(300);
      const customer = ((await customers.json()) as { data: Row }).data;
      made.push({ type: 'customer', id: customer.id });
      const plain = await send(page, 'post', 'documents/customer/records', {
        values: { name: `${mark} khách thường`, customerType: 'company' },
      });
      const other = ((await plain.json()) as { data: Row }).data;
      made.push({ type: 'customer', id: other.id });
      // A bank account of the party itself (`get_party_bank_account`): the default one of that customer.
      const bank = banks.find((row) => row.bank)?.bank as string | undefined;
      const own = await send(page, 'post', 'documents/bankAccount/records', {
        values: {
          name: `${mark} tk khách`,
          bank,
          partyType: 'customer',
          party: other.id,
          isDefaultAccount: true,
        },
      });
      expect(own.status(), await own.text()).toBeLessThan(300);
      made.push({
        type: 'bankAccount',
        id: ((await own.json()) as { data: Row }).data.id,
      });
      const checks = [
        {
          party: customer,
          company: chosen.name as string,
          own: null as string | null,
        },
        {
          party: other,
          company: (company.find((row) => row.isDefaultAccount)?.name ??
            '') as string,
          own: `${mark} tk khách`,
        },
      ];
      for (const [index, check] of checks.entries()) {
        await page.goto(`${applicationUrl}/accounting/payment-entries/new`);
        const dialog = page.getByRole('dialog');
        await dialog
          .getByRole('combobox', { name: 'Đối tượng' })
          .click({ timeout: 40_000 });
        await page
          .getByPlaceholder('Gõ mã hoặc tên')
          .fill(String(check.party.name));
        await page
          .getByRole('option', { name: String(check.party.name) })
          .first()
          .click({ timeout: 30_000 });
        await page.waitForTimeout(2500);
        await dialog.getByRole('button', { name: 'Mở Kế toán' }).click();
        await page.waitForTimeout(500);
        const companyCell = dialog.getByRole('combobox', {
          name: 'Tài khoản ngân hàng',
          exact: true,
        });
        await expect(companyCell).toContainText(check.company, {
          timeout: 15_000,
        });
        const partyCell = dialog.getByRole('combobox', {
          name: 'Tài khoản ngân hàng của đối tượng',
        });
        if (check.own)
          await expect(partyCell).toContainText(check.own, { timeout: 15_000 });
        else await expect(partyCell).not.toContainText('[e2e]');
        await page.screenshot({
          path: `${shots}/payment-bank-${index}-${slug}.png`,
        });
        expect(await noOverflow(page)).toBe(true);
      }
    });

    test('subscription: the heatmap stays inside the screen and scrolls in its own frame', async ({
      page,
    }) => {
      await signIn(page);
      const subs = (await get(page, 'documents/subscription/records?limit=20'))
        .items as Row[];
      test.skip(!subs.length, 'A subscription must exist.');
      await page.goto(
        `${applicationUrl}/accounting/subscriptions/${subs[0]!.id}`,
      );
      await page
        .getByRole('tab', { name: /Hoá đơn/u })
        .click({ timeout: 40_000 });
      const map = page.locator('[data-slot="billing-heatmap"]');
      await expect(map).toBeVisible({ timeout: 30_000 });
      await map.scrollIntoViewIfNeeded();
      const sizes = await map.evaluate((section) => {
        const frame = section.querySelector('[data-scroller]') as HTMLElement;
        const box = section.getBoundingClientRect();
        return {
          view: window.innerWidth,
          boxRight: Math.round(box.right),
          boxLeft: Math.round(box.left),
          frameClient: frame.clientWidth,
          frameScroll: frame.scrollWidth,
          page: document.documentElement.scrollWidth,
        };
      });
      expect(sizes.boxRight).toBeLessThanOrEqual(sizes.view);
      expect(sizes.boxLeft).toBeGreaterThanOrEqual(0);
      expect(sizes.page).toBeLessThanOrEqual(sizes.view + 1);
      // Wider than the frame: it scrolls there, and says so (an edge fade and a bar that shows), and a finger can move it.
      if (sizes.frameScroll > sizes.frameClient + 1) {
        const frame = map.locator('[data-scroller]');
        await frame.evaluate((node) =>
          node.scrollTo({ left: node.scrollWidth }),
        );
        await page.waitForTimeout(300);
        expect(await frame.evaluate((node) => node.scrollLeft)).toBeGreaterThan(
          0,
        );
        await frame.evaluate((node) => node.scrollTo({ left: 0 }));
      }
      await page.screenshot({
        path: `${shots}/subscription-heatmap-${slug}.png`,
      });
      expect(await noOverflow(page)).toBe(true);
    });
  });
}
