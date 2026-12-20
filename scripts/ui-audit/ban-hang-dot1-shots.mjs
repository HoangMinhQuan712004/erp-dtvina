// Screens of Báo giá và Đơn bán (Bán hàng đợt 1) at each width, with Kế toán on or off. Test data on the dev database only.
//   set -a; . /root/.config/erp2-e2e.env; set +a; flock /tmp/erp2-heavy.lock node scripts/ui-audit/ban-hang-dot1-shots.mjs <outDir> [widths] [bat|tat|kho]
// bat: Kế toán on; tat: Kế toán off (the answer of /api/features is changed in the browser); kho: Kho off the same way.
/* global document */
import { chromium } from '@playwright/test';
import { mkdirSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import { createApi } from './api.mjs';

const BASE = process.env.APP_BASE ?? 'http://127.0.0.1:13100/main';
const out = process.argv[2];
const widths = (process.argv[3] ?? '1440,1024,768,390').split(',').map(Number);
const tag = process.argv[4] ?? 'bat';
mkdirSync(out, { recursive: true });
const heights = { 1440: 900, 1024: 768, 768: 1024, 390: 844 };
const api = createApi(BASE);
await api.signIn();
const log = [];
const today = new Date().toLocaleDateString('sv');
const later = (days) => new Date(Date.now() + days * 86_400_000).toLocaleDateString('sv');
const mark = randomUUID().slice(0, 5);
const must = (reply, what) => {
  if (reply.status >= 300) throw new Error(`${what}: ${reply.status} ${JSON.stringify(reply.error)}`);
  return reply;
};
const make = async (type, values, extra = {}) =>
  must(await api.json(`/documents/${type}/records`, { method: 'POST', body: { values, ...extra } }), type).data.id;
const step = async (type, id, name, body = {}) =>
  must(await api.json(`/documents/${type}/records/${id}/transitions/${name}`, { method: 'POST', body }), `${type} ${name}`);

const settings = must(await api.json('/features/settings'), 'features').data;
const wasOff = (settings.items ?? []).filter((one) => !one.enabled).map((one) => one.key);
const wanted = wasOff.filter((key) => key !== 'sales' && key !== 'salesQuotes' && key !== 'salesOrdering' && key !== 'accounting');
// Kế toán has a closed period on dev and cannot really be switched off: the "tat" screens intercept the answer of /api/features in the
// browser (the way storage/ui-workflow/san-xuat/dot-0/chup.mjs does). The server data are the same; the client reads the part as off.
must(await api.json('/features/settings', { method: 'PUT', body: { version: settings.version, disabled: wanted } }), 'switch');

const uom = await make('uom', { name: `Cái ${mark}` });
const itemGroup = await make('itemGroup', { name: `Nhóm ${mark}` });
const warehouse = await make('warehouse', { name: `Kho ${mark}` });
const customer = await make('customer', { name: `Công ty Minh Long ${mark}` });
const limited = await make(
  'customer',
  { name: `Cửa hàng Hoa Mai ${mark}` },
  { lines: { creditLimits: [{ values: { creditLimit: 5_000_000 } }] } },
);
const items = [];
for (const name of ['Bàn làm việc', 'Ghế xoay văn phòng', 'Tủ hồ sơ sắt'])
  items.push(await make('item', { name: `${name} ${mark}`, uom, itemGroup, isStockItem: true }, {}));
const quoteLines = items.map((itemCode, index) => ({
  values: { itemCode, qty: 10 + index * 5, rate: 1_200_000 + index * 350_000 },
}));
const quote = async (who, validTill, extra = {}) =>
  make('quotation', { customer: who, transactionDate: today, validTill, ...extra }, { lines: { items: quoteLines, taxes: [] } });
const open = await quote(customer, later(20));
await step('quotation', open, 'submit');
const soon = await quote(limited, later(2));
await step('quotation', soon, 'submit');
const lost = await quote(customer, later(10));
await step('quotation', lost, 'submit');
must(await api.json(`/sales/quotations/${lost}/markLost`, { method: 'POST', body: { reasons: ['priceHigher', 'slowDelivery'], note: 'Khách chọn nơi khác' } }), 'lost');
const draft = await quote(customer, later(30));
const order = async (who, rows, extra = {}) =>
  make(
    'salesOrder',
    { customer: who, transactionDate: today, deliveryDate: later(7), setWarehouse: warehouse, poNo: `PO-${mark}-${Math.random().toString(36).slice(2, 5)}`, ...extra },
    { lines: { items: rows.map((row) => ({ values: { warehouse, deliveryDate: later(7), ...row } })), taxes: [] } },
  );
const placed = await order(customer, quoteLines.map((line) => ({ ...line.values, qty: 4 })));
await step('salesOrder', placed, 'submit');
const late = await order(customer, [{ itemCode: items[0], qty: 3, rate: 1_200_000, deliveryDate: later(-4) }], { deliveryDate: later(-4) }).catch(() => null);
if (late) await step('salesOrder', late, 'submit').catch(() => undefined);
const firstOfLimited = await order(limited, [{ itemCode: items[2], qty: 1, rate: 1_900_000 }]).catch(() => null);
if (firstOfLimited) await step('salesOrder', firstOfLimited, 'submit').catch(() => undefined);
const over = await order(limited, [{ itemCode: items[1], qty: 8, rate: 1_550_000 }]);
const orderDraft = await order(customer, [{ itemCode: items[2], qty: 2, rate: 1_550_000 }]);

const pages = {
  'trang-chu': '/sales',
  // The home of a company with nothing yet: the answers of the figures and of the recent lists are emptied in the browser.
  'trang-chu-trong': '/sales',
  'bg-ds': '/sales/quotations',
  'bg-moi': '/sales/quotations/new',
  'bg-mo': `/sales/quotations/${open}`,
  'bg-mat': `/sales/quotations/${lost}`,
  'bg-nhap': `/sales/quotations/${draft}`,
  'dbh-ds': '/sales/orders',
  'dbh-moi': `/sales/orders/new?quotation=${open}`,
  'dbh-giao': `/sales/orders/${placed}`,
  'dbh-nhap': `/sales/orders/${orderDraft}`,
  'dbh-han-muc': `/sales/orders/${over}`,
  ...(late ? { 'dbh-tre': `/sales/orders/${late}` } : {}),
};
const emptyDocs = /\/api\/documents\/(quotation|salesOrder|salesInvoice|paymentEntry)\/records/u;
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
  if (tag === 'tat' || tag === 'kho')
    await ctx.route('**/api/features', async (route) => {
      const reply = await route.fetch().catch(() => null);
      if (!reply) return route.abort();
      const body = await reply.json();
      const data = body.data ?? body;
      data.disabled = [...new Set([...(data.disabled ?? []), tag === 'kho' ? 'stock' : 'accounting'])];
      await route.fulfill({ response: reply, json: body.data ? { ...body, data } : data });
    });
  const page = await ctx.newPage();
  page.on('console', (m) => m.type() === 'error' && log.push(`CONSOLE [${width}] ${m.text().slice(0, 200)}`));
  page.on('pageerror', (e) => log.push(`PAGE ERROR [${width}] ${e.message}`));
  page.on('response', (r) => r.status() >= 400 && log.push(`HTTP ${r.status()} [${width}] ${r.url().slice(0, 120)}`));
  // A hot reload of the dev server can navigate the page under an evaluate: wait and ask again.
  const ask = async (fn) => {
    for (let attempt = 0; ; attempt++)
      try {
        return await page.evaluate(fn);
      } catch (error) {
        if (attempt >= 3) throw error;
        await page.waitForTimeout(2500);
      }
  };
  for (const [name, path] of Object.entries(pages)) {
    const emptied = name === 'trang-chu-trong';
    if (emptied) {
      await page.route('**/api/sales/home', (route) => route.fulfill({ json: { data: { currency: 'VND' } } }));
      await page.route(emptyDocs, (route) =>
        route.fulfill({ json: { data: { items: [], hasMore: false } } }),
      );
    }
    await page.goto(`${BASE}${path}`, { waitUntil: 'domcontentloaded', timeout: 90_000 });
    await page
      .waitForFunction(() => document.body.innerText.length > 200 && !/Đang tải trang/u.test(document.body.innerText), undefined, { timeout: 60_000 })
      .catch(() => log.push(`NOT SETTLED [${width}] ${name}`));
    await page.waitForTimeout(3500);
    await page.screenshot({ path: `${out}/${name}-${tag}-${width}.png` });
    if (emptied) {
      await page.unroute('**/api/sales/home');
      await page.unroute(emptyDocs);
    }
    if (tag === 'tat') {
      const words = await ask(() => document.body.innerText.match(/bút toán|tài khoản|\bTK ?\d+|\bNợ\b|\bGhi sổ\b/giu) ?? []);
      if (words.length) log.push(`ACCOUNTING WORDS [${width}] ${name}: ${[...new Set(words)].join(', ')}`);
    }
    const scrollX = await ask(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    if (scrollX > 1) log.push(`PAGE SCROLLS SIDEWAYS [${width}] ${name} by ${scrollX}px`);
  }
  await ctx.close();
}
await browser.close();
// Put the switches back as they were.
const now = must(await api.json('/features/settings'), 'features').data;
await api.json('/features/settings', { method: 'PUT', body: { version: now.version, disabled: wasOff } });
console.log(log.length ? log.join('\n') : 'no console errors, no failed requests, no sideways scroll');
