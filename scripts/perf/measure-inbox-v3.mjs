// Đo độ trễ chọn dòng của Hộp thư hai cột (>= 1024 px) trên bản build: bấm một dòng, phím J/K, mở dòng gộp "N lần", rê chuột.
// Event Timing: từ lúc bấm tới khung hình kế được vẽ. Mốc: dưới 100 ms ở CPU x1.
//
//   BASE=http://127.0.0.1:13230/main CPU=1 WIDTH=1440 node scripts/perf/measure-inbox-v3.mjs
//
// Tin nhắn là của tài khoản đăng nhập (config.yml, users.initialAdmin, không in ra); duyệt và việc được giao là ROWS dòng giả
// có hình dạng thật (như measure-inbox.mjs). Không gửi duyệt, không ghi gì.
import fs from 'node:fs';
import os from 'node:os';
import { chromium } from '@playwright/test';
import YAML from 'yaml';

const BASE = process.env.BASE ?? 'http://127.0.0.1:13230/main';
const CPU = Number(process.env.CPU ?? 1);
const WIDTH = Number(process.env.WIDTH ?? 1440);
const ROWS = Number(process.env.ROWS ?? 150);
const REPEAT = Number(process.env.REPEAT ?? 5);
const admin = YAML.parse(fs.readFileSync(process.env.CONFIG ?? 'config.yml', 'utf8')).users.initialAdmin;
console.log(`# inbox v3 cpu x${CPU} width ${WIDTH} rows ${ROWS} base ${BASE} load ${os.loadavg().map((n) => n.toFixed(1)).join('/')}`);

const hour = 3600_000;
const iso = (ago) => new Date(Date.now() - ago).toISOString();
const tasks = Array.from({ length: ROWS }, (_, i) => ({
  taskId: `task-${i}`, kind: 'original', status: 'pending', type: 'purchaseOrder', typeTitle: 'Đề nghị mua hàng',
  recordId: `rec-${i}`, number: `A-2026-${String(i).padStart(5, '0')}`, round: 1, runStatus: 'running',
  level: { index: 0, title: 'Trưởng phòng' }, submitter: { id: 'u-lan', name: 'Nguyễn Thị Lan' }, delegatedFrom: null,
  addedBy: null, comment: null, dueAt: iso(-24 * hour), overdue: i % 7 === 0, createdAt: iso(i * 600_000), decidedAt: null,
  amount: (i + 1) * 1_000_000,
}));
const detail = (t) => ({
  ...t, runId: `run-${t.recordId}`, submittedAt: t.createdAt,
  actions: { approve: true, reject: true, answer: false, consult: false, addAfter: false, addWith: false, transfer: false },
  returnTargets: [], level: { ...t.level, returnTo: 'submitter', allowAdd: false, allowTransfer: false },
  document: { id: t.recordId, number: t.number, title: `Mua hàng ${t.number}`, amount: String(t.amount) },
  fields: [{ name: 'title', type: 'string', title: 'title' }, { name: 'amount', type: 'decimal', title: 'amount' }],
});

const probe = () => {
  window.__ev = [];
  window.__long = [];
  new PerformanceObserver((l) => l.getEntries().forEach((e) => window.__ev.push({ n: e.name, d: e.duration, i: e.interactionId > 0 }))).observe({ type: 'event', durationThreshold: 16, buffered: true });
  new PerformanceObserver((l) => l.getEntries().forEach((e) => window.__long.push(e.duration))).observe({ type: 'longtask', buffered: true });
};

const browser = await chromium.launch();
try {
  const context = await browser.newContext({ locale: 'vi-VN', viewport: { width: WIDTH, height: 900 } });
  await context.addInitScript(probe);
  const page = await context.newPage();
  const cdp = await context.newCDPSession(page);
  await page.route(/\/api\/(approvals|work)\//, (route) => {
    const url = new URL(route.request().url());
    const path = url.pathname.replace(/^.*\/api\//, '');
    const json = (data) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(data) });
    if (path === 'approvals/tasks') return json({ data: { items: url.searchParams.get('view') === 'pending' ? tasks : [], nextCursor: null } });
    if (path === 'approvals/tasks/count') return json({ data: { pending: tasks.length } });
    const m = path.match(/^approvals\/tasks\/([^/]+)$/);
    if (m) { const t = tasks.find((x) => x.taskId === m[1]); return t ? json({ data: detail(t) }) : json({ data: {} }); }
    if (path === 'work/count') return json({ data: { assigned: 0, queue: 0 } });
    if (path === 'work/items') return json({ data: { items: [], nextCursor: null, units: [] } });
    return json({ data: [] });
  });
  // Sáu tin xuất Excel giống nhau trong ngày (gộp thành một dòng "6 lần"): dev thường không có dòng gộp để đo.
  const sibling = (n) => ({ id: `fake-x${n}`, deliveryId: `dx${n}`, notificationId: `nx${n}`, title: 'Đã xuất xong: Sổ cái chi tiết', body: 'Tệp đã sẵn sàng.', createdAt: new Date(Date.now() - n * 60_000).toISOString(), target: { type: 'route', path: `/excel/tasks/fake-${n}` } });
  await page.route(/\/api\/notificationInApp\/messages(\?|$)/, async (route) => {
    const response = await route.fetch();
    const body = await response.json();
    await route.fulfill({ response, json: { ...body, data: [...[1, 2, 3, 4, 5, 6].map(sibling), ...(body.data ?? [])] } });
  });
  await page.goto(`${BASE}/login`);
  await page.locator('input[name=identifier]').fill(admin.username);
  await page.locator('input[name=password]').fill(admin.password);
  await page.locator('button[type=submit]').click();
  await page.waitForURL((u) => !u.pathname.endsWith('/login'), { timeout: 90000 });
  await page.goto(`${BASE}/inbox?tab=all`);
  await page.waitForSelector('[data-inbox-row]', { timeout: 60000 });
  await page.waitForTimeout(3000);
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: CPU });
  console.log(`# dòng hiện: ${await page.locator('[data-inbox-row]').count()}; dòng gộp: ${await page.locator('[data-inbox-row]:has-text("lần")').count()}`);

  const op = async (label, fn, settle = 600) => {
    const results = [];
    for (let i = 0; i < REPEAT; i += 1) {
      await page.evaluate(() => { window.__ev = []; window.__long = []; });
      try { await fn(i); } catch (error) { console.log(`${label}\tFAILED ${String(error.message).split('\n')[0].slice(0, 120)}`); return; }
      await page.waitForTimeout(settle);
      const r = await page.evaluate(() => ({ ev: Math.max(0, ...window.__ev.filter((e) => e.i || window.__any).map((e) => e.d)), long: Math.max(0, ...window.__long), total: window.__long.reduce((a, b) => a + b, 0) }));
      results.push(r);
    }
    const f = (k) => results.map((r) => Math.round(r[k])).join('/');
    const worst = Math.round(Math.max(...results.map((r) => r.ev)));
    console.log(`${label}\tsự kiện dài nhất ${f('ev')} ms (tệ nhất ${worst})\tkhối dài nhất ${f('long')} ms\ttổng chặn ${f('total')} ms`);
  };
  const links = page.locator('[data-inbox-row] [data-slot=row-link], [data-inbox-row] [data-slot=row-select]');
  await op('bấm chọn một dòng', async (i) => { await links.nth(i + 1).click(); });
  await op('J (dòng kế)', async () => { await page.keyboard.press('j'); });
  await op('K (dòng trước)', async () => { await page.keyboard.press('k'); });
  const merged = page.locator('[data-inbox-row]:has-text("lần") [data-slot=row-link], [data-inbox-row]:has-text("lần") [data-slot=row-select]');
  if (await merged.count()) await op('mở dòng gộp "N lần"', async (i) => { await merged.nth(i % (await merged.count())).click(); });
  else console.log('mở dòng gộp "N lần"\t(không có dòng gộp trong dữ liệu)');
  await page.evaluate(() => { window.__any = true; });
  await op('rê chuột qua 8 dòng (mọi sự kiện)', async () => {
    for (let i = 3; i < 11; i += 1) { const box = await links.nth(i).boundingBox(); if (box) await page.mouse.move(box.x + 120, box.y + 20, { steps: 2 }); }
  }, 400);
} finally {
  await browser.close();
}
