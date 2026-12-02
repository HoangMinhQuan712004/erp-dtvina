// Đo độ trễ thao tác (INP) trên trình duyệt thật: mỗi thao tác in thời gian sự kiện dài nhất (Event Timing: từ lúc bấm tới
// khung hình kế được vẽ, làm tròn 8 ms), khối chặn dài nhất (long task) và tổng thời gian chặn.
//
//   BASE=http://127.0.0.1:13200/main CPU=1 SCENARIOS=journal,invoice,list node scripts/perf/measure-interactions.mjs
//
// Chỉ đọc và mở form (không lưu gì): form tạo mới được mở, nhập thử, rồi bỏ (Esc, bỏ thay đổi). Đăng nhập admin bằng
// thông tin trong config.yml, không in ra. Mốc: dưới 100 ms mượt, trên 200 ms khựng.
import fs from 'node:fs';
import os from 'node:os';
import { chromium } from '@playwright/test';
import YAML from 'yaml';

const BASE = process.env.BASE ?? 'http://127.0.0.1:13200/main';
const CPU = Number(process.env.CPU ?? 1);
const WIDTH = Number(process.env.WIDTH ?? 1440);
const pick = (process.env.SCENARIOS ?? 'list,journal,invoice,report').split(',');
const admin = YAML.parse(fs.readFileSync('config.yml', 'utf8')).users.initialAdmin;
const avail = Number(fs.readFileSync('/proc/meminfo', 'utf8').match(/MemAvailable:\s+(\d+)/)[1]) / 1024;
console.log(`# interactions cpu x${CPU} width ${WIDTH} base ${BASE} load ${os.loadavg().map((n) => n.toFixed(1)).join('/')} MemAvailable ${avail | 0} MB`);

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
  await page.goto(`${BASE}/login`);
  await page.locator('input[name=identifier]').fill(admin.username);
  await page.locator('input[name=password]').fill(admin.password);
  await page.locator('button[type=submit]').click();
  await page.waitForURL((u) => !u.pathname.endsWith('/login'), { timeout: 90000 });
  await page.waitForLoadState('networkidle');
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: CPU });

  const reset = () => page.evaluate(() => { window.__ev = []; window.__long = []; });
  const op = async (label, fn, settleMs = 700) => {
    await reset();
    // PROFILE=<phần của nhãn thao tác>: ghi CPU profile của thao tác đó vào /tmp/erp2-perf-client/ (đọc bằng cpu-profile-top.mjs).
    const profiling = process.env.PROFILE && label.includes(process.env.PROFILE);
    // TRACE=<phần của nhãn>: tách thời gian của thao tác đó thành Style / Layout / Paint / Script bằng Chrome trace.
    const tracing = process.env.TRACE && label.includes(process.env.TRACE);
    const events = [];
    if (tracing) {
      cdp.on('Tracing.dataCollected', (e) => events.push(...e.value));
      await cdp.send('Tracing.start', { traceConfig: { includedCategories: ['devtools.timeline', 'disabled-by-default-devtools.timeline', 'blink', 'cc', 'v8'] }, transferMode: 'ReportEvents' });
    }
    if (profiling) { await cdp.send('Profiler.enable'); await cdp.send('Profiler.setSamplingInterval', { interval: 200 }); await cdp.send('Profiler.start'); }
    try {
      await fn();
    } catch (error) {
      console.log(`${label}\tFAILED ${String(error.message).split('\n')[0].slice(0, 100)}`);
      return;
    }
    await page.waitForTimeout(settleMs);
    if (tracing) {
      const done = new Promise((resolve) => cdp.once('Tracing.tracingComplete', resolve));
      await cdp.send('Tracing.end');
      await done;
      cdp.removeAllListeners('Tracing.dataCollected');
      const sum = {};
      for (const e of events) {
        if (e.ph !== 'X' || !e.dur) continue;
        const bucket = e.name === 'UpdateLayoutTree' || e.name === 'RecalculateStyles' ? 'style' : e.name === 'Layout' ? 'layout' : e.name === 'Paint' || e.name === 'PrePaint' || e.name === 'Layerize' ? 'paint' : e.name === 'FunctionCall' || e.name === 'v8.callFunction' ? 'script' : null;
        if (bucket) sum[bucket] = (sum[bucket] ?? 0) + e.dur / 1000;
      }
      console.log(`   trace ${label}: ${Object.entries(sum).map(([k, v]) => `${k} ${Math.round(v)} ms`).join(', ')}`);
    }
    if (profiling) {
      const { profile } = await cdp.send('Profiler.stop');
      fs.writeFileSync(`/tmp/erp2-perf-client/${label.replace(/\W+/g, '-')}.cpuprofile`, JSON.stringify(profile));
    }
    const r = await page.evaluate(() => ({
      ev: Math.max(0, ...window.__ev.filter((e) => !/^(pointer|mouse)(over|out|enter|leave|move)$/.test(e.n)).map((e) => e.d)),
      hover: Math.max(0, ...window.__ev.filter((e) => /^(pointer|mouse)(over|out|enter|leave|move)$/.test(e.n)).map((e) => e.d)),
      evName: (window.__ev.filter((e) => !/^(pointer|mouse)(over|out|enter|leave|move)$/.test(e.n)).sort((a, b) => b.d - a.d)[0] ?? {}).n ?? '',
      long: Math.round(Math.max(0, ...window.__long)),
      block: Math.round(window.__long.reduce((a, b) => a + b, 0)),
    }));
    const grade = r.ev > 200 ? 'KHUNG' : r.ev > 100 ? 'cham' : 'ok';
    console.log(`${label}\tevent ${Math.round(r.ev)} ms (${r.evName})\thover ${Math.round(r.hover)} ms\tlong ${r.long} ms\tblock ${r.block} ms\t${grade}`);
  };
  const go = async (path) => {
    await page.goto(`${BASE}${path}`);
    await page.waitForLoadState('networkidle');
    await page.waitForTimeout(600);
  };
  const overlay = '[data-slot=route-overlay-content]';

  if (pick.includes('list')) {
    console.log('## list: /accounting/journal-entries');
    await go('/accounting/journal-entries');
    await op('open drawer (click row)', () => page.locator('tbody tr td:nth-child(3)').first().click());
    await op('wait drawer', () => page.locator(overlay).waitFor(), 300);
    await op('switch tab in drawer', async () => { const t = page.locator(`${overlay} [role=tab]`).nth(1); if (await t.count()) await t.click(); });
    await op('close drawer (Esc)', async () => { await page.keyboard.press('Escape'); await page.locator(overlay).waitFor({ state: 'detached' }); });
    await op('sort column', () => page.locator('thead th button', { hasText: 'Số' }).first().click());
    await op('sort column again', () => page.locator('thead th button', { hasText: 'Ngày hạch toán' }).first().click());
    await op('tab Nháp', () => page.getByRole('tab', { name: 'Nháp' }).click());
    await op('tab Tất cả', () => page.getByRole('tab', { name: 'Tất cả' }).click());
    await op('type in search (6 keys)', async () => { const s = page.getByPlaceholder(/Tìm/).first(); await s.click(); await s.pressSequentially('PKT-26', { delay: 40 }); });
    await op('clear search', async () => { await page.getByPlaceholder(/Tìm/).first().fill(''); });
    await op('select a row', () => page.locator('tbody tr input[type=checkbox], tbody tr [role=checkbox]').first().click());
    await op('select all rows', () => page.locator('thead input[type=checkbox], thead [role=checkbox]').first().click());
    await op('open filter', () => page.getByRole('button', { name: 'Lọc', exact: true }).click());
    await page.keyboard.press('Escape');
    await op('scroll list', async () => { await page.mouse.move(700, 500); for (let i = 0; i < 8; i++) { await page.mouse.wheel(0, 300); await page.waitForTimeout(40); } });
  }

  if (pick.includes('journal')) {
    console.log('## journal form: /accounting/journal-entries/new');
    await go('/accounting/journal-entries');
    await op('open create form', () => page.locator('main a', { hasText: 'Tạo phiếu kế toán' }).first().click());
    await page.locator(overlay).waitFor().catch(() => undefined);
    await page.waitForTimeout(800);
    const names = await page.locator(`${overlay} button, ${overlay} input, ${overlay} [role=combobox]`).evaluateAll((els) => els.slice(0, 80).map((e) => `${e.tagName}:${(e.getAttribute('aria-label') || e.getAttribute('name') || e.getAttribute('placeholder') || e.textContent || '').trim().slice(0, 30)}`));
    if (process.env.DUMP) console.log(names.join(' | '));
    const add = page.locator(`${overlay} button`, { hasText: /Thêm dòng|Thêm/ }).first();
    await op('add line x1', () => add.click());
    for (let i = 0; i < 19; i++) await add.click().catch(() => undefined);
    await page.waitForTimeout(500);
    const numeric = page.locator(`${overlay} input[inputmode=decimal], ${overlay} input[inputmode=numeric]`);
    console.log('numeric inputs', await numeric.count());
    if (await numeric.count()) {
      await op('focus amount cell', () => numeric.first().click());
      await op('type amount (7 keys)', async () => { await numeric.first().pressSequentially('1234567', { delay: 60 }); });
      await op('type amount in last row', async () => { const n = numeric.last(); await n.click(); await n.pressSequentially('890', { delay: 60 }); });
    }
    await op('add line (20 -> 21)', () => add.click());
    await op('close form (Esc)', async () => { await page.keyboard.press('Escape'); await page.waitForTimeout(300); const d = page.getByRole('button', { name: /Bỏ|Huỷ|Đóng|Không lưu/ }).first(); if (await d.count()) await d.click().catch(() => undefined); });
  }

  if (pick.includes('invoice')) {
    console.log('## purchase invoice form: /purchasing/purchase-invoices');
    await go('/purchasing/purchase-invoices');
    await op('open create form', async () => { await page.locator('main a[href$="/new"]').first().click(); await page.locator(overlay).waitFor(); }, 900);
    const combos = page.locator(`${overlay} [role=combobox]`);
    console.log('comboboxes', await combos.count());
    if (await combos.count()) {
      await op('open first select', () => combos.first().click());
      await op('type to filter (3 keys)', async () => { await page.keyboard.type('Cty', { delay: 60 }); });
      await op('pick first option', async () => { const o = page.locator('[role=option]').first(); if (await o.count()) await o.click(); });
    }
    const add = page.locator(`${overlay} button`, { hasText: /Thêm dòng|Thêm/ }).first();
    for (let i = 0; i < 10; i++) await add.click().catch(() => undefined);
    const numeric = page.locator(`${overlay} input[inputmode=decimal], ${overlay} input[inputmode=numeric]`);
    console.log('numeric inputs', await numeric.count());
    if (await numeric.count()) await op('type quantity (3 keys)', async () => { await numeric.first().click(); await numeric.first().pressSequentially('123', { delay: 60 }); });
    await op('close form (Esc)', async () => { await page.keyboard.press('Escape'); await page.waitForTimeout(300); });
  }

  if (pick.includes('report')) {
    console.log('## reports');
    for (const path of ['/accounting/reports/trial-balance', '/accounting/reports/general-ledger', '/accounting/reports/balance-sheet']) {
      await go(path);
      console.log(`# ${path} rows`, await page.locator('tbody tr').count());
      await op('expand first row', async () => { const b = page.locator('tbody tr button[aria-expanded]').first(); if (await b.count()) await b.click(); });
      await op('scroll report', async () => { await page.mouse.move(700, 500); for (let i = 0; i < 8; i++) { await page.mouse.wheel(0, 400); await page.waitForTimeout(40); } });
    }
  }

  await context.close();
} finally {
  await browser.close();
}
