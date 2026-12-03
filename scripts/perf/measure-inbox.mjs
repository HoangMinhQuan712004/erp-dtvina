// Đo độ trễ các thao tác của Hộp thư trên bản build (Event Timing: từ lúc bấm tới khung hình kế được vẽ, làm tròn 8 ms).
//
//   BASE=http://127.0.0.1:13210/main CPU=1 ROWS=150 node scripts/perf/measure-inbox.mjs
//
// Tin nhắn là của tài khoản đăng nhập (config.yml, users.initialAdmin, không in ra); việc duyệt và việc được giao là
// ROWS dòng giả có hình dạng thật (`/api/approvals`, `/api/work` được trả cục bộ, không ghi gì). Thao tác đọc và mở;
// không gửi duyệt. Mốc: dưới 100 ms mượt, trên 200 ms khựng. Chạy trên bản cũ (Hộp thư cũ) thì chỉ đo được những thao
// tác nó có (đổi tab, mở chi tiết, gõ tìm).
import fs from 'node:fs';
import os from 'node:os';
import { chromium } from '@playwright/test';
import YAML from 'yaml';

const BASE = process.env.BASE ?? 'http://127.0.0.1:13210/main';
const CPU = Number(process.env.CPU ?? 1);
const WIDTH = Number(process.env.WIDTH ?? 1440);
const ROWS = Number(process.env.ROWS ?? 150);
const REPEAT = Number(process.env.REPEAT ?? 3);
const admin = YAML.parse(fs.readFileSync(process.env.CONFIG ?? 'config.yml', 'utf8')).users.initialAdmin;
console.log(`# inbox cpu x${CPU} width ${WIDTH} rows ${ROWS} base ${BASE} load ${os.loadavg().map((n) => n.toFixed(1)).join('/')}`);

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
  const context = await browser.newContext({ locale: 'vi-VN', viewport: { width: WIDTH, height: 900 }, hasTouch: WIDTH < 800 });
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
  await page.goto(`${BASE}/login`);
  await page.locator('input[name=identifier]').fill(admin.username);
  await page.locator('input[name=password]').fill(admin.password);
  await page.locator('button[type=submit]').click();
  await page.waitForURL((u) => !u.pathname.endsWith('/login'), { timeout: 90000 });
  await page.goto(`${BASE}/inbox`);
  await page.waitForSelector('[data-inbox-row], [role=tab]', { timeout: 60000 });
  await page.waitForTimeout(3000);
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: CPU });
  const rows = await page.locator('[data-inbox-row]').count();
  console.log(`# dòng hiện: ${rows}`);

  const op = async (label, fn, settle = 700) => {
    const results = [];
    for (let i = 0; i < REPEAT; i += 1) {
      await page.evaluate(() => { window.__ev = []; window.__long = []; });
      try { await fn(i); } catch (error) { console.log(`${label}\tFAILED ${String(error.message).split('\n')[0].slice(0, 100)}`); return; }
      await page.waitForTimeout(settle);
      const r = await page.evaluate(() => ({ ev: Math.max(0, ...window.__ev.filter((e) => e.i).map((e) => e.d)), long: Math.max(0, ...window.__long), total: window.__long.reduce((a, b) => a + b, 0) }));
      results.push(r);
    }
    const f = (k) => results.map((r) => Math.round(r[k])).join('/');
    console.log(`${label}\tsự kiện dài nhất ${f('ev')} ms\tkhối dài nhất ${f('long')} ms\ttổng chặn ${f('total')} ms`);
  };
  const tab = (name) => page.getByRole('tab', { name }).first();
  await op('đổi tab Tất cả → Chưa đọc → Tất cả', async (i) => { await tab(/Chưa đọc/u).click(); await page.waitForTimeout(250); await tab(/Tất cả/u).click(); });
  await op('đổi tab sang Cần xử lý', async () => { await tab(/Cần xử lý/u).click(); });
  await op('bấm chip Duyệt', async () => { const chip = page.getByTestId('inbox-chips').getByRole('button', { name: /^Duyệt/u }).first(); await chip.click(); await page.waitForTimeout(250); await chip.click(); });
  await op('chọn một dòng (hộp chọn)', async (i) => { await page.locator('[data-inbox-row] [role=checkbox]').nth(i).click(); });
  await op('chọn thêm dòng thứ 5', async () => { await page.locator('[data-inbox-row] [role=checkbox]').nth(5).click(); });
  await page.keyboard.press('Escape');
  await op('mở ngăn kéo của một dòng', async (i) => { await page.locator('[data-inbox-row] > button.flex-1').nth(i).click(); await page.waitForTimeout(500); await page.keyboard.press('Escape'); }, 900);
  await op('gõ 8 chữ vào ô tìm', async () => { await page.getByPlaceholder(/Tìm trong hộp thư/u).pressSequentially('mua hang', { delay: 40 }); }, 1200);
  await page.getByPlaceholder(/Tìm trong hộp thư/u).fill('');
  await op('cuộn danh sách 1200px', async () => { await page.locator('[data-inbox-row]').first().locator('xpath=ancestor::*[contains(@class,"overflow-y-auto")][1]').evaluate((el) => { el.scrollTop = el.scrollTop > 0 ? 0 : 1200; }); });
} finally {
  await browser.close();
}
