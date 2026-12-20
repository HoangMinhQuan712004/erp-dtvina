// Screens of Phiếu giao hàng (Bán hàng đợt 2) at each width, with Kế toán on or off. Test data on the dev database only, deleted at the end.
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
const warehouse = await make('warehouse', { name: `Kho ${mark}` });
const customer = await make('customer', { name: `Công ty Minh Long ${mark}` });
const items = [];
for (const name of ['Bàn làm việc', 'Ghế xoay văn phòng', 'Tủ hồ sơ sắt'])
  items.push(await make('item', { name: `${name} ${mark}`, uom, itemGroup, isStockItem: true }));
// Stock on hand: a receipt of finished goods.
const receipt = await make(
  'stockEntry',
  { stockEntryType: 'stock-entry-type-receipt', postingDate: today, toWarehouse: warehouse },
  { lines: { items: items.map((itemCode) => ({ values: { itemCode, qty: 50, tWarehouse: warehouse, basicRate: 800_000 } })) } },
).catch((error) => {
  log.push(`STOCK ENTRY: ${error.message.slice(0, 200)}`);
  return null;
});
if (receipt) await step('stockEntry', receipt, 'submit').catch((error) => log.push(`STOCK SUBMIT: ${error.message.slice(0, 200)}`));
const rows = items.map((itemCode, index) => ({
  values: { itemCode, warehouse, qty: 10 + index * 5, rate: 1_200_000 + index * 350_000, deliveryDate: later(7) },
}));
const order = await make(
  'salesOrder',
  { customer, transactionDate: today, deliveryDate: later(7), setWarehouse: warehouse, poNo: `PO-${mark}` },
  { lines: { items: rows, taxes: [] } },
);
await step('salesOrder', order, 'submit');
const fromOrder = async (qtys) =>
  make(
    'deliveryNote',
    { customer, postingDate: today, setWarehouse: warehouse },
    {
      sources: [{ type: 'salesOrder', id: order }],
      lines: {
        items: (
          await Promise.all(
            [0, 1, 2].map(async (index) => {
              const detail = (await api.json(`/documents/salesOrder/records/${order}`)).data?.lines?.items?.[index];
              return detail && qtys[index]
                ? { values: { itemCode: items[index], warehouse, qty: qtys[index], rate: 1_200_000 + index * 350_000 }, source: { type: 'salesOrder', id: order, lineId: detail.id } }
                : null;
            }),
          )
        ).filter(Boolean),
        taxes: [],
      },
    },
  );
const delivered = await fromOrder([4, 4, 4]);
await step('deliveryNote', delivered, 'submit').catch((error) => log.push(`DELIVERY SUBMIT: ${error.message.slice(0, 300)}`));
const draft = await fromOrder([3, 3, 3]);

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
  'pgh-ds': '/sales/delivery-notes',
  'pgh-moi': `/sales/delivery-notes/new?source=salesOrder:${order}`,
  'pgh-xong': `/sales/delivery-notes/${delivered}`,
  'pgh-nhap': `/sales/delivery-notes/${draft}`,
};
const browser = await chromium.launch();
for (const width of widths) {
  const ctx = await browser.newContext({
    viewport: { width, height: heights[width] ?? 900 },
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
    await page.goto(`${BASE}${path}`, { waitUntil: 'domcontentloaded', timeout: 90_000 });
    await page
      .waitForFunction(() => document.body.innerText.length > 200 && !/Đang tải trang/u.test(document.body.innerText), undefined, { timeout: 60_000 })
      .catch(() => log.push(`NOT SETTLED [${width}] ${name}`));
    await page.waitForTimeout(3500);
    await page.screenshot({ path: `${out}/${name}-${tag}-${width}.png` });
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
  await step('deliveryNote', delivered, 'cancel').catch(() => undefined);
  await step('salesOrder', order, 'cancel').catch(() => undefined);
  if (receipt) await step('stockEntry', receipt, 'cancel').catch(() => undefined);
}
console.log(log.length ? log.join('\n') : 'no console errors, no failed requests, no sideways scroll');
console.log(JSON.stringify({ order, delivered, draft, receipt }));
