// Screens of "Gửi khách" on a quotation at each width, and the PDF of the quotation template (first page). Test data on the dev
// database only; nothing is sent: the dev mailbox is real, so a press on the send button is refused in the browser.
//   set -a; . /root/.config/erp2-e2e.env; set +a; flock /tmp/erp2-heavy.lock node scripts/ui-audit/ban-hang-gui-khach-shots.mjs <outDir> [widths]
import { chromium } from '@playwright/test';
import { execFileSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import { createApi } from './api.mjs';

const BASE = process.env.APP_BASE ?? 'http://127.0.0.1:13100/main';
const out = process.argv[2];
const widths = (process.argv[3] ?? '1440,1024,768,390').split(',').map(Number);
mkdirSync(out, { recursive: true });
const heights = { 1440: 900, 1024: 768, 768: 1024, 390: 844 };
const api = createApi(BASE);
await api.signIn();
const today = new Date().toLocaleDateString('sv');
const later = (days) => new Date(Date.now() + days * 86_400_000).toLocaleDateString('sv');
const mark = randomUUID().slice(0, 5);
const must = (reply, what) => {
  if (reply.status >= 300) throw new Error(`${what}: ${reply.status} ${JSON.stringify(reply.error)}`);
  return reply;
};
const make = async (type, values, extra = {}) =>
  must(await api.json(`/documents/${type}/records`, { method: 'POST', body: { values, ...extra } }), type).data.id;

const uom = await make('uom', { name: `Cái ${mark}` });
const itemGroup = await make('itemGroup', { name: `Nhóm ${mark}` });
const customer = await make('customer', {
  name: `Công ty TNHH Minh Long ${mark}`,
  email: 'mua.hang@minhlong.example.test',
  contactName: 'Chị Trần Lan Anh',
  address: '25 Lý Thường Kiệt, Hoàn Kiếm, Hà Nội',
});
const items = [];
for (const name of ['Bàn làm việc', 'Ghế xoay văn phòng', 'Tủ hồ sơ sắt'])
  items.push(await make('item', { name: `${name} ${mark}`, uom, itemGroup, isStockItem: false }, {}));
const quote = await make(
  'quotation',
  {
    customer,
    transactionDate: today,
    validTill: later(20),
    contactPerson: 'Chị Trần Lan Anh',
    terms: 'Giá chưa gồm vận chuyển. Giao hàng trong 7 ngày làm việc kể từ khi nhận đơn. Thanh toán 50% khi đặt hàng, 50% khi giao.',
  },
  { lines: { items: items.map((itemCode, i) => ({ values: { itemCode, qty: 10 + i * 5, rate: 1_200_000 + i * 350_000 } })), taxes: [] } },
);
must(await api.json(`/documents/quotation/records/${quote}/transitions/submit`, { method: 'POST', body: {} }), 'submit');

// The PDF the customer gets: the first page as a picture.
const cookie = api.cookies().map((c) => `${c.name}=${c.value}`).join('; ');
const pdf = await fetch(`${BASE}/api/sales/quotations/${quote}/pdf`, { headers: { cookie } });
if (pdf.status !== 200) throw new Error(`pdf ${pdf.status}`);
writeFileSync(`${out}/bao-gia.pdf`, Buffer.from(await pdf.arrayBuffer()));
execFileSync('pdftoppm', ['-f', '1', '-l', '1', '-png', '-r', '90', '-singlefile', `${out}/bao-gia.pdf`, `${out}/pdf-trang-1`]);

const log = [];
const browser = await chromium.launch();
for (const width of widths) {
  const ctx = await browser.newContext({
    viewport: { width, height: heights[width] ?? 900 },
    hasTouch: width < 1000,
    isMobile: width < 500,
  });
  await ctx.addCookies(
    api.cookies().map(({ name, value }) => ({ name, value, domain: new URL(BASE).hostname, path: '/', secure: true, httpOnly: true })),
  );
  const page = await ctx.newPage();
  page.on('console', (m) => m.type() === 'error' && log.push(`CONSOLE [${width}] ${m.text().slice(0, 200)}`));
  page.on('pageerror', (e) => log.push(`PAGE ERROR [${width}] ${e.message}`));
  await page.route('**/api/sales/quotations/*/send', (route) => {
    log.push(`SEND WAS PRESSED [${width}]`);
    return route.abort();
  });
  await page.goto(`${BASE}/sales/quotations/${quote}`, { waitUntil: 'domcontentloaded' });
  await page.getByRole('button', { name: 'Gửi khách' }).first().waitFor({ timeout: 60_000 });
  await page.waitForTimeout(1200);
  await page.screenshot({ path: `${out}/gui-khach-nut-${width}.png` });
  await page.getByRole('button', { name: 'Gửi khách' }).first().click();
  await page.getByRole('dialog').waitFor({ timeout: 30_000 });
  await page.getByText('Email của khách').waitFor({ timeout: 30_000 }).catch(() => undefined);
  await page.waitForTimeout(1200);
  await page.screenshot({ path: `${out}/gui-khach-hop-${width}.png` });
  // The trail after a send: the dev mailbox is real, so the row is added to the answer in the browser, in the shape the server
  // writes it (`emailSentTo`, tests/server/sales-quotation-send.test.ts reads the real row).
  await page.keyboard.press('Escape');
  await page.route('**/api/documents/quotation/records/*/activity?*', async (route) => {
    const reply = await route.fetch();
    const body = await reply.json();
    const list = body.data?.items ?? body.items;
    list.unshift({
      id: 'simulated-send',
      occurredAt: new Date().toISOString(),
      action: 'record.update',
      category: 'data',
      actor: list[1]?.actor ?? { type: 'user', id: 'x', name: 'Super Admin' },
      onBehalfOf: null,
      reason: null,
      changes: { fields: { emailSentTo: { from: null, to: 'Công ty TNHH Minh Long <mua.hang@minhlong.example.test>' } }, details: {} },
    });
    await route.fulfill({ response: reply, json: body });
  });
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.getByRole('tab', { name: /Nhật ký/u }).first().click();
  await page.waitForTimeout(2500);
  await page.screenshot({ path: `${out}/gui-khach-nhat-ky-${width}.png` });
  if (width === 1440) {
    // Mail not set up: the same box says so and gives the PDF.
    await page.getByRole('tab', { name: /Hàng hoá/u }).first().click();
    await page.route('**/api/sales/quotations/*/mail', async (route) => {
      const reply = await route.fetch();
      const body = await reply.json();
      body.data.mail = 'notConfigured';
      await route.fulfill({ response: reply, json: body });
    });
    await page.reload({ waitUntil: 'domcontentloaded' });
    await page.getByRole('button', { name: 'Gửi khách' }).first().click();
    await page.getByRole('dialog').waitFor({ timeout: 30_000 });
    await page.waitForTimeout(1500);
    await page.screenshot({ path: `${out}/gui-khach-chua-cau-hinh-1440.png` });
  }
  await ctx.close();
}
await browser.close();
console.log(`quotation ${quote}`);
console.log(log.length ? log.join('\n') : 'no console errors, nothing sent');
