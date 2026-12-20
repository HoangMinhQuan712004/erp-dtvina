// The ĐVT column of the purchase order (client/pages/purchasing/order/fields.tsx) at 1440 and 390: reads an existing order, creates nothing.
//   set -a; . /root/.config/erp2-e2e.env; set +a; flock /tmp/erp2-heavy.lock node scripts/ui-audit/ban-hang-dot2-don-mua.mjs <outDir>
/* global document */
import { chromium } from '@playwright/test';
import { mkdirSync } from 'node:fs';
import { createApi } from './api.mjs';

const BASE = process.env.APP_BASE ?? 'http://127.0.0.1:13100/main';
const out = process.argv[2];
mkdirSync(out, { recursive: true });
const api = createApi(BASE);
await api.signIn();
const list = await api.json('/documents/purchaseOrder/records?limit=20&sort=-createdAt');
const order = (list.data?.items ?? []).find((one) => one.status !== 'cancelled') ?? list.data?.items?.[0];
if (!order) throw new Error('no purchase order on dev');
const sizes = { 1440: 900, 390: 844 };
const browser = await chromium.launch();
const log = [];
for (const [width, height] of Object.entries(sizes)) {
  const ctx = await browser.newContext({
    viewport: { width: Number(width), height },
    hasTouch: Number(width) < 1000,
    isMobile: Number(width) < 500,
  });
  await ctx.addCookies(
    api.cookies().map(({ name, value }) => ({ name, value, domain: new URL(BASE).hostname, path: '/', secure: true, httpOnly: true })),
  );
  const page = await ctx.newPage();
  page.on('pageerror', (e) => log.push(`PAGE ERROR [${width}] ${e.message}`));
  await page.goto(`${BASE}/purchasing/purchase-orders/${order.id}`, { waitUntil: 'domcontentloaded', timeout: 90_000 });
  await page
    .waitForFunction(() => document.body.innerText.length > 200 && !/Đang tải trang/u.test(document.body.innerText), undefined, { timeout: 60_000 })
    .catch(() => log.push(`NOT SETTLED [${width}]`));
  await page.waitForTimeout(3500);
  await page.screenshot({ path: `${out}/don-mua-${width}.png` });
  await ctx.close();
}
await browser.close();
console.log(log.length ? log.join('\n') : 'ok', order.number);
