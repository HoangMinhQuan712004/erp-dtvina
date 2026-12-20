// Screens of Phiếu giao hàng (Bán hàng đợt 2, vòng hai: draft with lot, serials, shortage) at each width, with Kế toán on or off. Test data on the dev database only, deleted at the end.
//   set -a; . /root/.config/erp2-e2e.env; set +a; flock /tmp/erp2-heavy.lock node scripts/ui-audit/ban-hang-dot2-shots.mjs <outDir> [widths] [bat|tat|kho] [--keep]
// bat: Kế toán on; tat: Kế toán off; kho: Kho off. The last two change only the answer of /api/features inside the browser, never the real switch.
/* global document */
import { chromium } from '@playwright/test';
import { mkdirSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import { createApi } from './api.mjs';

const BASE = process.env.APP_BASE ?? 'http://127.0.0.1:13100/main';
const out = process.argv[2];
const widths = (process.argv[3] ?? '1440,1140,1024,768,390').split(',').map(Number);
const tag = process.argv[4] ?? 'bat';
const keep = process.argv.includes('--keep');
mkdirSync(out, { recursive: true });
const heights = { 1440: 900, 1140: 900, 1024: 768, 768: 1024, 390: 844 };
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

const uom = await make('uom', { name: `Cái ${mark}` });
const itemGroup = await make('itemGroup', { name: `Nhóm ${mark}` });
const warehouse = await make('warehouse', { name: `Kho Thủ Đức ${mark}` });
const other = await make('warehouse', { name: `Kho Dĩ An ${mark}` });
const customer = await make('customer', { name: `Điện nước Tư Lành ${mark}` });
const mk = (name, extra = {}) => make('item', { name: `${name} ${mark}`, uom, itemGroup, isStockItem: true, ...extra });
const A = await mk('Dây điện đôi 2×2,5 mm²');
const B = await mk('Keo silicon trung tính 300 ml', { hasBatchNo: true });
const C = await mk('Quạt trần 5 cánh 56 inch', { hasSerialNo: true });
const D = await mk('Bóng LED tròn 9 W');
const items = [A, B, C, D];
const serials = ['QT56-2411-0871', 'QT56-2411-0872', 'QT56-2411-0874', 'QT56-2411-0879', 'QT56-2411-0880', 'QT56-2411-0883'].map((one) => `${one}-${mark}`);
const lot = `K2611-${mark}`;
const receiptLines = [
  { itemCode: A, qty: 50, tWarehouse: warehouse, basicRate: 800_000 },
  { itemCode: B, qty: 20, tWarehouse: warehouse, basicRate: 90_000, batchNo: lot, expiryDate: later(300) },
  { itemCode: C, qty: 6, tWarehouse: warehouse, basicRate: 1_100_000, serialNo: serials.join('\n') },
  { itemCode: D, qty: 6, tWarehouse: warehouse, basicRate: 30_000 },
  { itemCode: D, qty: 18, tWarehouse: other, basicRate: 30_000 },
];
const receipt = await make(
  'stockEntry',
  { stockEntryType: 'stock-entry-type-receipt', postingDate: today, toWarehouse: warehouse },
  { lines: { items: receiptLines.map((values) => ({ values })) } },
).catch((error) => {
  log.push(`STOCK ENTRY: ${error.message.slice(0, 300)}`);
  return null;
});
if (receipt) await step('stockEntry', receipt, 'submit').catch((error) => log.push(`STOCK SUBMIT: ${error.message.slice(0, 300)}`));
const orderQty = [12, 4, 6, 10];
const rates = [1_850_000, 180_000, 2_400_000, 65_000];
let orderCount = 0;
const orderBody = (extra = {}) => ({
  customer,
  transactionDate: today,
  deliveryDate: later(7),
  setWarehouse: warehouse,
  poNo: `TL-${mark}-${++orderCount}`,
  shippingAddress: '214 Lê Văn Việt, phường Tăng Nhơn Phú, TP Hồ Chí Minh',
  contactPerson: 'Anh Lành, 0908 214 336',
  ...extra,
});
const makeOrder = async (qtys, picks) => {
  const id = await make('salesOrder', orderBody(), {
    lines: { items: picks.map((index) => ({ values: { itemCode: items[index], warehouse, qty: qtys[index], rate: rates[index], deliveryDate: later(7) } })), taxes: [] },
  });
  await step('salesOrder', id, 'submit');
  return id;
};
const order = await makeOrder(orderQty, [0, 1, 2, 3]);
const noteOf = async (orderId, picks, qtyOf, extraLine = () => ({}), values = {}) => {
  const detail = (await api.json(`/documents/salesOrder/records/${orderId}`)).data?.lines?.items ?? [];
  return make(
    'deliveryNote',
    { customer, postingDate: today, postingTime: '14:00:00', setPostingTime: true, setWarehouse: warehouse, vehicleNo: '51C-482.16', driverName: 'Đặng Văn Hùng', ...values },
    {
      sources: [{ type: 'salesOrder', id: orderId }],
      lines: {
        items: picks.map((index, at) => ({
          values: { itemCode: items[index], warehouse, uom, stockUom: uom, conversionFactor: 1, qty: qtyOf(index), rate: rates[index], ...extraLine(index) },
          source: { type: 'salesOrder', id: orderId, lineId: detail[at]?.id },
        })),
        taxes: [],
      },
    },
  );
};
// The draft of the mock: all four lines at the order's quantity, the lot named, four of the six serials typed in, the D line short.
const draft = await noteOf(order, [0, 1, 2, 3], (index) => orderQty[index], (index) => (index === 1 ? { batchNo: lot } : index === 2 ? { serialNo: serials.slice(0, 4).join('\n') } : {}));
// A note already confirmed: the first item only (the order is partly delivered), another cancelled.
const delivered = await noteOf(order, [0], () => 4, () => ({}), { postingTime: '23:59:00' });
await step('deliveryNote', delivered, 'submit').catch((error) => log.push(`DELIVERY SUBMIT: ${error.message.slice(0, 300)}`));
const order2 = await makeOrder(orderQty, [0]);
const full = await noteOf(order2, [0], () => 12, () => ({}), { postingTime: '23:59:00' });
await step('deliveryNote', full, 'submit').catch((error) => log.push(`FULL SUBMIT: ${error.message.slice(0, 300)}`));
const order3 = await makeOrder(orderQty, [0]);
const cancelled = await noteOf(order3, [0], () => 5, () => ({}), { postingTime: '23:59:00' });
await step('deliveryNote', cancelled, 'submit').catch((error) => log.push(`CANCEL SUBMIT: ${error.message.slice(0, 300)}`));
await step('deliveryNote', cancelled, 'cancel').catch((error) => log.push(`CANCEL: ${error.message.slice(0, 300)}`));

// khonggia: the pages are read by the test sales user, who lacks the information group "Giá và chi phí".
let viewer = api;
if (tag === 'khonggia') {
  const adminEmail = process.env.E2E_EMAIL;
  const adminPassword = process.env.E2E_PASSWORD;
  process.env.E2E_EMAIL = process.env.E2E_SALES_USER;
  process.env.E2E_PASSWORD = process.env.E2E_SALES_PASSWORD;
  viewer = createApi(BASE);
  await viewer.signIn();
  process.env.E2E_EMAIL = adminEmail;
  process.env.E2E_PASSWORD = adminPassword;
}

const pages = {
  'trang-chu': '/sales',
  'don-ban': `/sales/orders/${order}`,
  'don-ban-du': `/sales/orders/${order2}`,
  'pgh-ds': '/sales/delivery-notes',
  'pgh-moi': `/sales/delivery-notes/new?source=salesOrder:${order}`,
  'pgh-xong': `/sales/delivery-notes/${delivered}`,
  'pgh-du': `/sales/delivery-notes/${full}`,
  'pgh-huy': `/sales/delivery-notes/${cancelled}`,
  'pgh-nhap': `/sales/delivery-notes/${draft}`,
  // The van's screens exist on a phone only (mocks phieu-giao-hom-nay, giao-mo, giao-quet, giao-du); they run last: they tick and scan.
  ...(Math.min(...widths) < 500
    ? { 'pgh-hom-nay': '/sales/delivery-notes?tab=today', 'pgh-len-xe': `/sales/delivery-notes?load=${draft}` }
    : {}),
};
const browser = await chromium.launch();
for (const width of widths) {
  const ctx = await browser.newContext({
    viewport: { width, height: heights[width] ?? 900 },
    locale: 'vi-VN',
    hasTouch: width < 1000,
    isMobile: width < 500,
  });
  await ctx.addCookies(
    viewer.cookies().map(({ name, value }) => ({ name, value, domain: new URL(BASE).hostname, path: '/', secure: true, httpOnly: true })),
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
  // The list shows "N ngày chưa lập hoá đơn" for a note of an earlier day: the answer of the list is moved back in the browser only.
  await ctx.route(/\/api\/documents\/deliveryNote\/records\?(?!.*limit=1&)/u, async (route) => {
    const reply = await route.fetch().catch(() => null);
    if (!reply) return route.abort();
    const body = await reply.json().catch(() => null);
    const items = body?.data?.items;
    if (Array.isArray(items)) {
      let shift = 0;
      for (const item of items)
        if (item.status === 'approved' && shift < 2) {
          const back = [6, 3][shift++];
          item.postingDate = new Date(Date.now() - back * 86_400_000).toLocaleDateString('sv');
        }
    }
    return route.fulfill({ response: reply, json: body });
  });
  // "Giao hôm nay" counts notes of earlier days still waiting for an invoice: the data holds none, so the browser is told there are two.
  await ctx.route(/\/api\/documents\/deliveryNote\/records\?.*limit=1(&|$)/u, async (route) => {
    const reply = await route.fetch().catch(() => null);
    if (!reply) return route.abort();
    const body = await reply.json().catch(() => null);
    if (body?.data && /%22lt%22/u.test(route.request().url())) body.data.total = 2;
    return route.fulfill({ response: reply, json: body });
  });
  const page = await ctx.newPage();
  page.on('console', async (m) => {
    if (m.type() !== 'error') return;
    const parts = await Promise.all(m.args().map((one) => one.jsonValue().catch(() => '?')));
    log.push(`CONSOLE [${width}] ${parts.map((one) => String(one).slice(0, 160)).join(' | ').slice(0, 420)} @${page.url().split('/').slice(-2).join('/')}`);
  });
  page.on('pageerror', (e) => log.push(`PAGE ERROR [${width}] ${e.message}`));
  page.on('response', (r) => r.status() >= 400 && log.push(`HTTP ${r.status()} [${width}] ${r.url().slice(0, 120)}`));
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
    if ((name === 'pgh-hom-nay' || name === 'pgh-len-xe') && width >= 500) continue;
    await page.goto(`${BASE}${path}`, { waitUntil: 'domcontentloaded', timeout: 90_000 });
    await page
      .waitForFunction(() => document.body.innerText.length > 200 && !/Đang tải trang/u.test(document.body.innerText), undefined, { timeout: 60_000 })
      .catch(() => log.push(`NOT SETTLED [${width}] ${name}`));
    await page.waitForTimeout(3500);
    await page.screenshot({ path: `${out}/${name}-${tag}-${width}.png` });
    if (name === 'pgh-nhap' && tag !== 'khonggia') {
      const button = page.getByRole('button', { name: /Quét sê-ri/u }).first();
      if (await button.count()) {
        await button.click();
        await page.waitForTimeout(1500);
        await page.screenshot({ path: `${out}/pgh-quet-${tag}-${width}.png` });
        await page.keyboard.press('Escape');
        await page.waitForTimeout(500);
      } else log.push(`NO SCAN BUTTON [${width}]`);
    }
    if (name === 'pgh-len-xe') {
      const box = page.getByRole('checkbox').first();
      if ((await box.count()) && (await box.isEnabled())) {
        await box.click();
        await page.waitForTimeout(1500);
        await page.screenshot({ path: `${out}/pgh-len-xe-tick-${tag}-${width}.png` });
      }
      const scan = page.getByRole('button', { name: /Quét .*sê-ri còn thiếu/u }).first();
      if (await scan.count()) {
        await scan.click();
        await page.waitForTimeout(1500);
        await page.screenshot({ path: `${out}/pgh-len-xe-quet-${tag}-${width}.png` });
        const field = page.getByPlaceholder(/gõ sê-ri/u);
        for (const serial of serials.slice(4)) {
          await field.fill(serial);
          await field.press('Enter');
          await page.waitForTimeout(1200);
        }
        await page.screenshot({ path: `${out}/pgh-len-xe-quet-xong-${tag}-${width}.png` });
        await page.getByRole('button', { name: /^Xong$/u }).click();
        await page.waitForTimeout(1500);
        await page.screenshot({ path: `${out}/pgh-len-xe-du-${tag}-${width}.png` });
      } else log.push(`NO VAN SCAN BUTTON [${width}]`);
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
if (!keep) {
  // Delete what was made: the draft note is deleted; submitted records are cancelled (they stay as cancelled test data).
  await api.json(`/documents/deliveryNote/records/${draft}`, { method: 'DELETE' });
  for (const note of [delivered, full]) await step('deliveryNote', note, 'cancel').catch(() => undefined);
  for (const one of [order, order2, order3]) await step('salesOrder', one, 'cancel').catch(() => undefined);
  if (receipt) await step('stockEntry', receipt, 'cancel').catch(() => undefined);
}
console.log(log.length ? log.join('\n') : 'no console errors, no failed requests, no sideways scroll');
console.log(JSON.stringify({ order, order2, order3, delivered, full, cancelled, draft, receipt }));
