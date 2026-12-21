// Screens of the Bán hàng round 4 returns: the return note, the source note after a return, the return invoice, the add drawer and the list.
// Seeds test data on the dev database (a return note and a return invoice of two documents it finds); never touches staging.
//   set -a; . /root/.config/erp2-e2e.env; set +a; flock /tmp/erp2-heavy.lock node scripts/ui-audit/ban-hang-dot4-shots.mjs <outDir> [widths] [bat|tat] [seed]
/* global document */
import { chromium } from '@playwright/test';
import { mkdirSync, writeFileSync, existsSync, readFileSync } from 'node:fs';
import { createApi } from './api.mjs';

const BASE = process.env.APP_BASE ?? 'http://127.0.0.1:13100/main';
const out = process.argv[2];
const widths = (process.argv[3] ?? '1440,1165,1140,1024,768,390').split(',').map(Number);
const tag = process.argv[4] ?? 'bat';
const seed = process.argv[5] === 'seed';
mkdirSync(out, { recursive: true });
const heights = { 1440: 900, 1165: 900, 1140: 900, 1024: 768, 768: 1024, 390: 844 };
const api = createApi(BASE);
await api.signIn();
const today = new Date().toISOString().slice(0, 10);
const stateFile = `${out}/state.json`;

async function seedData() {
  const notes = await api.json(
    `/documents/deliveryNote/records?limit=40&sort=-createdAt&filter=${encodeURIComponent(JSON.stringify([{ field: 'status', op: 'eq', value: 'approved' }]))}`,
  );
  // One story as in the mocks: an invoice billed from a note, the goods back on a return note, then the return invoice that follows.
  const invoices = await api.json(
    `/documents/salesInvoice/records?limit=80&sort=-createdAt&filter=${encodeURIComponent(JSON.stringify([{ field: 'status', op: 'eq', value: 'approved' }]))}`,
  );
  let made;
  let inv;
  for (const row of invoices.data?.items ?? []) {
    if (row.isReturn === true || Number(row.progressReturned ?? 0) > 0) continue;
    const page = await api.json(`/documents/salesInvoice/records/${row.id}`);
    const line = page.data?.lines?.items?.[0];
    if (!line || !line.deliveryNote || !(Number(line.qty) >= 2) || !(Number(line.rate) > 0)) continue;
    const noteId = line.deliveryNote;
    const note = await api.json(`/documents/deliveryNote/records/${noteId}`);
    const noteLine = (note.data?.lines?.items ?? []).find((one) => one.itemCode === line.itemCode);
    if (!noteLine || note.data?.status !== 'approved' || Number(note.data?.progressReturned ?? 0) > 0) continue;
    const reason = 'Máy kêu to khi chạy';
    const created = await api.json('/documents/deliveryNote/records', {
      method: 'POST',
      body: {
        values: { isReturn: true, returnAgainst: noteId, customer: row.customer, returnReason: reason, postingDate: today },
        lines: { items: [{ values: { dnDetail: noteLine.id, qty: 1 } }], taxes: [] },
      },
    });
    if (created.status !== 201) continue;
    const step = await api.json(`/documents/deliveryNote/records/${created.data.id}/transitions/submit`, { method: 'POST', body: {} });
    if (step.status !== 200) {
      console.log('submit refused', step.status, JSON.stringify(step.error));
      continue;
    }
    made = { note: noteId, noteNumber: note.data?.number, returnNote: created.data.id };
    const body = {
      values: { isReturn: true, returnAgainst: row.id, customer: row.customer, postingDate: today, dueDate: today, returnKind: 'goods', updateOutstandingForSelf: true },
      lines: {
        items: [{ values: { itemCode: line.itemCode, salesInvoiceItem: line.id, qty: -1, rate: Number(line.rate) } }],
        taxes: (page.data?.lines?.taxes ?? []).map((tax) => ({ values: { chargeType: tax.chargeType, rate: tax.rate, accountHead: tax.accountHead, description: tax.description } })),
      },
    };
    const back = await api.json('/documents/salesInvoice/records', { method: 'POST', body });
    if (back.status !== 201) {
      console.log('invoice return refused', back.status, JSON.stringify(back.error).slice(0, 160));
      continue;
    }
    const done = await api.json(`/documents/salesInvoice/records/${back.data.id}/transitions/submit`, { method: 'POST', body: {} });
    if (done.status !== 200) {
      console.log('invoice submit refused', done.status, JSON.stringify(done.error).slice(0, 160));
      continue;
    }
    inv = { invoice: row.id, invoiceNumber: row.number, returnInvoice: back.data.id };
    break;
  }
  const sources = await api.json(
    `/documents/deliveryNote/records?limit=40&sort=-createdAt&filter=${encodeURIComponent(JSON.stringify([{ field: 'status', op: 'eq', value: 'approved' }]))}`,
  );
  const fresh = (sources.data?.items ?? []).find((row) => row.isReturn !== true && !(Number(row.progressReturned ?? 0) > 0) && row.id !== made?.note);
  const freshInvoice = (invoices.data?.items ?? []).find((row) => row.isReturn !== true && !(Number(row.progressReturned ?? 0) > 0) && row.id !== inv?.invoice);
  const state = { ...made, ...inv, freshNote: fresh?.id, freshInvoice: freshInvoice?.id };
  writeFileSync(stateFile, JSON.stringify(state, null, 2));
  return state;
}

const state = seed || !existsSync(stateFile) ? await seedData() : JSON.parse(readFileSync(stateFile, 'utf8'));
console.log(JSON.stringify(state));
const pages = {
  'tra-ds': '/sales/returns',
  ...(state.freshNote ? { 'tra-tao-phieu': `/sales/returns/new?returnType=deliveryNote&returnOf=${state.freshNote}` } : {}),
  ...(state.freshInvoice ? { 'tra-tao-hoadon': `/sales/returns/new?returnType=salesInvoice&returnOf=${state.freshInvoice}` } : {}),
  ...(state.returnNote ? { 'phieu-giao-phieu-tra': `/sales/delivery-notes/${state.returnNote}` } : {}),
  ...(state.note ? { 'phieu-giao-da-tra': `/sales/delivery-notes/${state.note}` } : {}),
  ...(state.returnInvoice ? { 'hoa-don-hoa-don-tra': `/sales/sales-invoices/${state.returnInvoice}` } : {}),
};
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
  if (tag === 'tat')
    await ctx.route('**/api/features', async (route) => {
      const reply = await route.fetch().catch(() => null);
      if (!reply) return route.abort();
      const body = await reply.json();
      const data = body.data ?? body;
      data.disabled = [...new Set([...(data.disabled ?? []), 'accounting'])];
      await route.fulfill({ response: reply, json: body.data ? { ...body, data } : data });
    });
  const page = await ctx.newPage();
  page.on('console', (m) => m.type() === 'error' && log.push(`CONSOLE [${width}] ${m.text().slice(0, 200)}`));
  page.on('pageerror', (e) => log.push(`PAGE ERROR [${width}] ${e.message}`));
  page.on('response', (r) => r.status() >= 400 && log.push(`HTTP ${r.status()} [${width}] ${r.url().slice(0, 120)}`));
  for (const [name, path] of Object.entries(pages)) {
    await page.goto(`${BASE}${path}`, { waitUntil: 'domcontentloaded', timeout: 90_000 });
    await page
      .waitForFunction(() => document.body.innerText.length > 200 && !/Đang tải trang/u.test(document.body.innerText), undefined, { timeout: 60_000 })
      .catch(() => log.push(`NOT SETTLED [${width}] ${name}`));
    await page.waitForTimeout(name === 'tra-ds' ? 3000 : 7000);
    await page.screenshot({ path: `${out}/${name}-${tag}-${width}.png` });
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    if (overflow > 1) log.push(`H-SCROLL [${width}] ${name}: ${overflow}px`);
  }
  await ctx.close();
}
await browser.close();
console.log(log.length ? log.join('\n') : 'no console errors, no failed requests, no horizontal scroll');
