// A/B for the cost of "Thêm dòng" on a voucher with many lines: the long task and the Style / Layout / Paint split of each click,
// with optional CSS injected into the page (CSS=...), to try a styling change without editing the source.
//   BASE=http://127.0.0.1:13100/main CPU=1 LINES=100 CSS='[data-slot=doc-lines] [role=cell]{contain:layout style}' node scripts/perf/addline-ab.mjs
import fs from 'node:fs';
import os from 'node:os';
import { chromium } from '@playwright/test';
import YAML from 'yaml';

const BASE = process.env.BASE ?? 'http://127.0.0.1:13100/main';
const CPU = Number(process.env.CPU ?? 1);
const LINES = Number(process.env.LINES ?? 100);
const admin = YAML.parse(fs.readFileSync('config.yml', 'utf8')).users.initialAdmin;
console.log(`# addline-ab cpu x${CPU} lines ${LINES} base ${BASE} load ${os.loadavg().map((n) => n.toFixed(1)).join('/')} css ${process.env.CSS ?? '(none)'}`);
const browser = await chromium.launch();
try {
  const context = await browser.newContext({ locale: 'vi-VN', viewport: { width: 1440, height: 900 } });
  await context.addInitScript(() => {
    window.__long = [];
    new PerformanceObserver((l) => l.getEntries().forEach((e) => window.__long.push(e.duration))).observe({ type: 'longtask', buffered: true });
  });
  const page = await context.newPage();
  const cdp = await context.newCDPSession(page);
  await page.goto(`${BASE}/login`);
  await page.locator('input[name=identifier]').fill(admin.username);
  await page.locator('input[name=password]').fill(admin.password);
  await page.locator('button[type=submit]').click();
  await page.waitForURL((u) => !u.pathname.endsWith('/login'), { timeout: 90000 });
  await page.waitForLoadState('networkidle');
  await page.goto(`${BASE}/accounting/journal-entries`);
  await page.locator('main a', { hasText: 'Tạo phiếu kế toán' }).first().click();
  const overlay = '[role=dialog]';
  await page.locator(overlay).waitFor();
  await page.waitForTimeout(800);
  if (process.env.CSS) await page.addStyleTag({ content: process.env.CSS });
  const add = page.locator(`${overlay} button`, { hasText: /Thêm dòng|Thêm/ }).first();
  const rowsNow = () => page.locator(`${overlay} [data-doc-row]`).count();
  while ((await rowsNow()) < LINES) await add.click();
  await page.waitForTimeout(800);
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: CPU });
  for (let i = 1; i <= 4; i++) {
    await page.evaluate(() => { window.__long = []; });
    const events = [];
    cdp.on('Tracing.dataCollected', (e) => events.push(...e.value));
    await cdp.send('Tracing.start', { traceConfig: { includedCategories: ['devtools.timeline', 'blink', 'cc'] }, transferMode: 'ReportEvents' });
    await add.click();
    await page.waitForTimeout(600);
    const done = new Promise((r) => cdp.once('Tracing.tracingComplete', r));
    await cdp.send('Tracing.end');
    await done;
    cdp.removeAllListeners('Tracing.dataCollected');
    const sum = { style: 0, layout: 0, paint: 0 };
    for (const e of events) {
      if (e.ph !== 'X' || !e.dur) continue;
      if (e.name === 'UpdateLayoutTree' || e.name === 'RecalculateStyles') sum.style += e.dur / 1000;
      else if (e.name === 'Layout') sum.layout += e.dur / 1000;
      else if (e.name === 'Paint' || e.name === 'PrePaint' || e.name === 'Layerize') {
        sum.paint += e.dur / 1000;
        // BREAK=1: the split of the paint time by event (the pre-paint walk, the display list, the layer tree).
        sum[e.name] = (sum[e.name] ?? 0) + e.dur / 1000;
      }
    }
    const long = await page.evaluate(() => window.__long.map(Math.round));
    console.log(`click ${i}: lines ${await rowsNow()} long ${JSON.stringify(long)} style ${Math.round(sum.style)} layout ${Math.round(sum.layout)} paint ${Math.round(sum.paint)} ms${process.env.BREAK ? ` (PrePaint ${Math.round(sum.PrePaint ?? 0)}, Paint ${Math.round(sum.Paint ?? 0)}, Layerize ${Math.round(sum.Layerize ?? 0)})` : ''}`);
  }
} finally {
  await browser.close();
}
