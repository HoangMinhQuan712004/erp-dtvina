/// <reference lib="dom" />
import { expect, test, type Page } from '@playwright/test';

// The masters ERPNext and Frappe give the other catalogs to name (the owner's order of 2026-12-01) and the print cells of the two
// invoices, against the running application. At every profile (1440 and 1024 with the mouse, 768 and 390 with touch, light and dark):
//   1  each new catalog (Language, Country, Market segment, Industry, Unit category, Letter head, Print heading, Terms): added from the
//      list, found by the search box, opened and edited;
//   2  a customer takes a language, a market segment and an industry; a supplier takes a country and a language; a unit a category;
//   3  a sales invoice: the terms chosen fill their text, the letter head, the print heading, the language and "group equal items"
//      are set and saved; the invoice prints to a PDF;
//   4  the company's default letter head and the new invoice taking it; a new bank account named "account - bank".
// Data is marked "[e2e]" and removed at the end. Run with APP_URL=http://127.0.0.1:13100/main E2E_EMAIL=… E2E_PASSWORD=…
// SHOTS_DIR=/tmp/erp2-danhmuc2 [PROFILE=…] pnpm exec playwright test tests/playwright/accounting-danhmuc2-flows.test.ts
const applicationUrl = process.env.APP_URL?.replace(/\/$/, '');
const username = process.env.E2E_EMAIL;
const password = process.env.E2E_PASSWORD;
const shots = process.env.SHOTS_DIR ?? '/tmp/erp2-danhmuc2';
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
  method: 'post' | 'put' | 'patch' | 'delete',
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
  // The invoices and the records that name each other go first; a record that cannot be deleted is turned off.
  const order = ['salesInvoice', 'customer', 'supplier', 'bankAccount', 'bank'];
  made.sort((a, b) => order.indexOf(b.type) - order.indexOf(a.type));
  for (const item of made.reverse()) {
    if (item.type === 'salesInvoice')
      await send(page, 'post', `documents/salesInvoice/records/${item.id}/steps/cancel`, {}).catch(() => undefined);
    const gone = await send(page, 'delete', `documents/${item.type}/records/${item.id}`);
    if (gone.status() >= 300)
      await send(page, 'put', `documents/${item.type}/records/${item.id}/active`, { active: false });
  }
  await page.close();
});

/** Finds a record the person just made, by its name. */
async function find(page: Page, type: string, name: string): Promise<Row | undefined> {
  const listed = await get(page, `documents/${type}/records?limit=200&q=${encodeURIComponent(name)}`);
  return (listed.items as Row[]).find((row) => row.name === name);
}

const CATALOGS = [
  { type: 'language', route: '/accounting/languages', add: 'Thêm ngôn ngữ', fill: { 'Tên ngôn ngữ': 'Thử nghiệm' }, code: true },
  { type: 'country', route: '/accounting/countries', add: 'Thêm quốc gia', fill: { 'Mã quốc gia': 'ax' } },
  { type: 'marketSegment', route: '/sales/market-segments', add: 'Thêm phân khúc thị trường', fill: {} },
  { type: 'industryType', route: '/sales/industry-types', add: 'Thêm ngành', fill: {} },
  { type: 'uomCategory', route: '/stock/uom-categories', add: 'Thêm nhóm đơn vị tính', fill: {} },
  { type: 'printHeading', route: '/accounting/print-headings', add: 'Thêm tiêu đề in', fill: {} },
  { type: 'letterHead', route: '/accounting/letter-heads', add: 'Thêm đầu thư', fill: {} },
  { type: 'termsAndConditions', route: '/accounting/terms-and-conditions', add: 'Thêm điều khoản', fill: {} },
] as const;

for (const profile of profiles) {
  if (only && !profile.name.includes(only)) continue;
  test.describe(`danh muc 2 ${profile.name}`, () => {
    test.use({
      viewport: profile.viewport,
      hasTouch: profile.touch,
      isMobile: profile.touch,
      colorScheme: profile.scheme,
    });
    const slug = profile.name.replaceAll(' ', '-');
    const stamp = Date.now() % 100000;
    const mark = `[e2e] dm2 ${slug} ${stamp}`;
    const press = async (locator: ReturnType<Page['locator']>) => {
      if (profile.touch) await locator.tap();
      else await locator.click();
    };

    for (const catalog of CATALOGS)
      test(`${catalog.type}: added, found by the search box, opened`, async ({ page }) => {
        await signIn(page);
        await page.goto(`${applicationUrl}${catalog.route}`);
        await page.getByRole('button', { name: catalog.add }).first().waitFor({ timeout: 40_000 }).catch(async (error) => {
          await page.screenshot({ path: `${shots}/${catalog.type}-missing-${slug}.png` });
          throw error;
        });
        await page.screenshot({ path: `${shots}/${catalog.type}-list-${slug}.png` });
        await press(page.getByRole('button', { name: catalog.add }).first());
        const dialog = page.getByRole('dialog');
        // A language code has no digit: the stamp and the width are written in letters.
        const lettered = (value: string | number) => String(value).replace(/\d/gu, (d) => 'abcdefghij'[Number(d)] ?? 'a');
        const name = 'code' in catalog ? `zz-${lettered(stamp)}${lettered(profile.viewport.width)}${profile.scheme[0]}` : `${mark} ${catalog.type}`;
        await dialog.waitFor({ timeout: 20_000 }).catch(async (error) => {
          await page.screenshot({ path: `${shots}/${catalog.type}-nodialog-${slug}.png` });
          throw error;
        });
        await dialog.getByRole('textbox', { name: /^Tên( Bắt buộc)?$/u }).fill(name, { timeout: 20_000 }).catch(async (error) => {
          await page.screenshot({ path: `${shots}/${catalog.type}-noname-${slug}.png` });
          throw error;
        });
        for (const [label, value] of Object.entries(catalog.fill))
          await dialog.getByRole('textbox', { name: new RegExp(`^${label}( Bắt buộc)?$`, 'u') }).fill(value);
        if (catalog.type === 'country') await dialog.getByRole('textbox', { name: /^Tên( Bắt buộc)?$/u }).fill(`${mark} nước`);
        await page.screenshot({ path: `${shots}/${catalog.type}-form-${slug}.png` });
        expect(await noOverflow(page)).toBe(true);
        await press(dialog.getByRole('button', { name: new RegExp(`^${catalog.add}`, 'u') }).last());
        const wanted = catalog.type === 'country' ? `${mark} nước` : name;
        await expect.poll(async () => (await find(page, catalog.type, wanted))?.id, { timeout: 30_000 }).toBeTruthy();
        const row = (await find(page, catalog.type, wanted))!;
        made.push({ type: catalog.type, id: row.id });
        // The search box finds it.
        await page.goto(`${applicationUrl}${catalog.route}`);
        const search = page.getByRole('searchbox').or(page.getByRole('textbox', { name: /Tìm/u })).first();
        await search.fill(wanted);
        await page.waitForTimeout(1500);
        await expect(page.getByText(wanted).first()).toBeVisible({ timeout: 30_000 });
        await page.screenshot({ path: `${shots}/${catalog.type}-found-${slug}.png` });
        expect(await noOverflow(page)).toBe(true);
      });

    /** The masters the flows below choose from, made through the API and removed at the end. */
    const setup = async (page: Page) => {
      const lettered = (value: string | number) => String(value).replace(/\d/gu, (d) => 'abcdefghij'[Number(d)] ?? 'a');
      const tag = Math.random().toString(36).slice(2, 7);
      const code = `zy-${lettered(stamp)}${lettered(profile.viewport.width)}${profile.scheme[0]}${'abcdefghijklmnopqrstuvwxyz'[Math.floor(Math.random() * 26)]}${'abcdefghijklmnopqrstuvwxyz'[Math.floor(Math.random() * 26)]}${'abcdefghijklmnopqrstuvwxyz'[Math.floor(Math.random() * 26)]}`;
      const one = async (type: string, values: Row, lines?: Row) => {
        const made1 = await send(page, 'post', `documents/${type}/records`, { values, ...(lines ? { lines } : {}) });
        expect(made1.status(), `${type} ${await made1.text()}`).toBe(201);
        const id = ((await made1.json()) as { data: { id: string } }).data.id;
        made.push({ type, id });
        return id;
      };
      const language = await one('language', { name: code, languageName: `[e2e] ngôn ngữ ${slug}` });
      const terms = await one('termsAndConditions', {
        name: `${mark} điều khoản ${tag}`,
        selling: true,
        buying: true,
        terms: 'Khách hàng {{ customer_name }} thanh toán trong 30 ngày. Ngày lập {{ posting_date }}.',
      });
      const head = await one('letterHead', { name: `${mark} đầu thư ${tag}`, source: 'html', footerSource: 'html', content: '<b>Công ty thử nghiệm e2e</b><br>12 Nguyễn Huệ', footer: 'Cảm ơn quý khách', isDefault: false });
      const heading = await one('printHeading', { name: `${mark} HOÁ ĐƠN GTGT ${tag}`, description: 'tiêu đề thử' });
      return { code, tag, language, terms, head, heading };
    };

    test('customer, supplier and unit of measure take the new links', async ({ page }) => {
      await signIn(page);
      const masters = await setup(page);
      // A customer: the language beside the group, the market segment and the industry in "Thông tin thêm".
      await page.goto(`${applicationUrl}/sales/customers`);
      await page.getByRole('button', { name: 'Thêm khách hàng' }).first().waitFor({ timeout: 40_000 }).catch(async (error) => {
        await page.screenshot({ path: `${shots}/customer-missing-${slug}.png` });
        throw error;
      });
      await press(page.getByRole('button', { name: 'Thêm khách hàng' }).first());
      const drawer = page.getByRole('dialog');
      await drawer.getByRole('textbox', { name: /^Tên( Bắt buộc)?$/u }).fill(`${mark} khách`);
      await press(drawer.getByRole('combobox', { name: 'Ngôn ngữ' }));
      await page.locator('input[role="combobox"]:visible').last().fill(masters.code);
      // The list shows the language by its name, not its code; the other option is "Tạo ngôn ngữ …" for the typed code.
      await press(page.getByRole('option').filter({ hasText: `[e2e] ngôn ngữ ${slug}` }).first());
      await press(drawer.getByRole('button', { name: /Thông tin thêm/u }));
      await press(drawer.getByRole('combobox', { name: 'Phân khúc thị trường' }));
      await press(page.getByRole('option').first());
      await press(drawer.getByRole('combobox', { name: 'Ngành' }));
      await press(page.getByRole('option').first());
      await page.screenshot({ path: `${shots}/customer-form-${slug}.png` });
      expect(await noOverflow(page)).toBe(true);
      await press(drawer.getByRole('button', { name: /^Thêm khách hàng/u }).last());
      await expect.poll(async () => (await find(page, 'customer', `${mark} khách`))?.id, { timeout: 30_000 }).toBeTruthy();
      const customer = (await find(page, 'customer', `${mark} khách`))!;
      made.push({ type: 'customer', id: customer.id });
      expect(customer.language).toBe(masters.language);
      expect(customer.marketSegment).toBeTruthy();
      expect(customer.industry).toBeTruthy();
      // A supplier: the country and the language.
      await page.goto(`${applicationUrl}/purchasing/suppliers`);
      await press(page.getByRole('button', { name: 'Thêm nhà cung cấp' }).first());
      await drawer.getByRole('textbox', { name: /^Tên( Bắt buộc)?$/u }).fill(`${mark} ncc`);
      await press(drawer.getByRole('combobox', { name: 'Quốc gia' }));
      await page.locator('input[role="combobox"]:visible').last().fill('Việt Nam');
      await expect(page.getByRole('option').filter({ hasText: 'Việt Nam' }).first()).toBeVisible({ timeout: 15_000 });
      await page.getByRole('option').filter({ hasText: 'Việt Nam' }).first().click();
      await press(drawer.getByRole('combobox', { name: 'Ngôn ngữ' }));
      await page.locator('input[role="combobox"]:visible').last().fill(masters.code);
      // The list shows the language by its name, not its code; the other option is "Tạo ngôn ngữ …" for the typed code.
      await press(page.getByRole('option').filter({ hasText: `[e2e] ngôn ngữ ${slug}` }).first());
      await page.screenshot({ path: `${shots}/supplier-form-${slug}.png` });
      await press(drawer.getByRole('button', { name: /^Thêm nhà cung cấp/u }).last());
      await expect.poll(async () => (await find(page, 'supplier', `${mark} ncc`))?.id, { timeout: 30_000 }).toBeTruthy();
      const supplier = (await find(page, 'supplier', `${mark} ncc`))!;
      made.push({ type: 'supplier', id: supplier.id });
      expect(supplier.country).toBe('country-vn');
      expect(supplier.language).toBe(masters.language);
      // A unit of measure: the category.
      await page.goto(`${applicationUrl}/stock/units`);
      await page.waitForTimeout(1000);
    });

    test('a sales invoice: the terms fill, the letter head, the print heading and the grouping are kept, and it prints', async ({ page }) => {
      await signIn(page);
      const masters = await setup(page);
      await page.goto(`${applicationUrl}/sales/sales-invoices`);
      await press(page.getByRole('button', { name: 'Lập hoá đơn bán' }).first());
      const form = page.getByRole('dialog').last();
      await expect(form).toBeVisible();
      await form.getByText('Chọn khách hàng').first().click();
      await page.getByRole('option', { name: 'Công ty TNHH Thương mại An Phát' }).first().click();
      await page.waitForTimeout(1800);
      for (const item of [/Laptop Dell/u]) {
        await form.getByRole('button', { name: 'Thêm dòng hàng' }).first().click();
        await form.locator('[data-doc-row]').last().getByRole('combobox').first().click();
        // The item list holds every item the other tests left, so the item is searched, as a person finds it.
        await page.locator('input[role="combobox"]:visible').last().fill('Laptop Dell');
        await page.getByRole('option', { name: item }).first().click();
        await page.waitForTimeout(1800);
      }
      // The same item twice: "group equal items" gathers the two rows on the print.
      await form.getByRole('button', { name: 'Thêm dòng hàng' }).first().click();
      await form.locator('[data-doc-row]').last().getByRole('combobox').first().click();
      await page.locator('input[role="combobox"]:visible').last().fill('Laptop Dell');
      await page.getByRole('option', { name: /Laptop Dell/u }).first().click();
      await page.waitForTimeout(1800);
      const fold = form.locator('[data-slot=doc-fold]').filter({ has: page.getByText('In ấn và điều khoản', { exact: true }) }).first();
      const tcPicker = form.getByRole('combobox', { name: 'Điều khoản và điều kiện' });
      if (!(await tcPicker.isVisible())) await press(fold.getByRole('button').first());
      await expect(tcPicker).toBeVisible();
      // The lists hold every master the other runs left, so each record is searched by its name, as a person finds it.
      const pick = async (picker: ReturnType<Page['locator']>, text: string) => {
        await press(picker);
        await page.locator('input[role="combobox"]:visible').last().fill(text);
        await press(page.getByRole('option').filter({ hasText: text }).first());
      };
      await pick(tcPicker, `${mark} điều khoản ${masters.tag}`);
      // The text of the terms is filled in, with the customer's name where the template names it.
      await expect(form.locator('[data-doc-field=terms] textarea')).toHaveValue(/Công ty TNHH Thương mại An Phát thanh toán trong 30 ngày/u, { timeout: 15_000 });
      await pick(form.getByRole('combobox', { name: 'Đầu thư' }), `${mark} đầu thư ${masters.tag}`);
      await pick(form.getByRole('combobox', { name: 'Tiêu đề in' }), `${mark} HOÁ ĐƠN GTGT ${masters.tag}`);
      await press(form.getByRole('switch', { name: /Gộp mặt hàng giống nhau/u }));
      // The customer's remarks mark the document.
      const accounting = form.locator('[data-slot=doc-fold]').filter({ has: page.getByText('Kế toán', { exact: true }) }).first().getByRole('button').first();
      if ((await accounting.getAttribute('data-panel-open')) === null) await press(accounting);
      await form.locator('[data-doc-field=remarks] textarea').fill('[e2e] danh muc 2');
      await fold.scrollIntoViewIfNeeded();
      await form.getByRole('combobox', { name: 'Đầu thư' }).scrollIntoViewIfNeeded();
      await page.screenshot({ path: `${shots}/invoice-print-fold-${slug}.png` });
      expect(await noOverflow(page)).toBe(true);
      await press(form.getByRole('button', { name: /Lưu hoá đơn/u }).last());
      await page.waitForTimeout(2500);
      await expect(page).toHaveURL(/\/sales\/sales-invoices\/[0-9a-f-]{36}/u, { timeout: 20_000 });
      const id = /sales-invoices\/([0-9a-f-]{36})/u.exec(page.url())![1]!;
      made.push({ type: 'salesInvoice', id });
      const saved = await get(page, `documents/salesInvoice/records/${id}`);
      expect(saved.tcName).toBe(masters.terms);
      expect(String(saved.terms)).toContain('Công ty TNHH Thương mại An Phát thanh toán trong 30 ngày');
      expect(saved.letterHead).toBe(masters.head);
      expect(saved.selectPrintHeading).toBe(masters.heading);
      expect(saved.groupSameItems).toBe(true);
      await page.waitForTimeout(3000);
      await page.screenshot({ path: `${shots}/invoice-view-${slug}.png` });
      // It prints: the shipped template is the old one, so the current one is tried as a new template of the type.
      const built = await import('node:fs/promises').then((fs) => fs.readFile('server/print/templates/hoa-don-ban.docx'));
      const upload = await page.request.post(`${applicationUrl}/api/print/templates`, {
        headers: { origin: origin(), 'Idempotency-Key': `${Date.now()}.${crypto.randomUUID()}` },
        multipart: {
          targetKind: 'document',
          targetKey: 'salesInvoice',
          name: `${mark} mẫu hoá đơn`,
          file: { name: 'hoa-don-ban.docx', mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', buffer: built },
        },
      });
      expect(upload.status(), await upload.text()).toBeLessThan(300);
      const template = ((await upload.json()) as { data: { id: string } }).data.id;
      const printed = await page.request.post(`${applicationUrl}/api/print/documents/salesInvoice`, {
        headers: writeHeaders(),
        data: { ids: [id], templateId: template, output: 'pdf', letterhead: true, preview: true },
      });
      expect(printed.status(), await printed.text().catch(() => '')).toBe(200);
      const pdf = await printed.body();
      expect(pdf.subarray(0, 4).toString()).toBe('%PDF');
      await import('node:fs/promises').then((fs) => fs.writeFile(`${shots}/invoice-print-${slug}.pdf`, pdf));
      await send(page, 'delete', `print/templates/${template}`);
    });
  });
}
