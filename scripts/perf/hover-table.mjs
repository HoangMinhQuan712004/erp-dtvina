// Đo độ lag khi rê chuột xuống các dòng của một bảng (mặc định Nhật ký).
// Rê chuột từ dòng đầu xuống dòng cuối theo nhịp người thật, ghi Chrome trace (CDP Tracing) và tách thời gian
// Recalculate Style, Layout, Paint, Composite, Scripting; kèm thời gian mỗi khung hình (rAF).
//
//   APP_URL=http://127.0.0.1:13100/main E2E_EMAIL=… E2E_PASSWORD=… \
//   [PATH_=/settings/audit/events] [PAGE_SIZE=50] [CPU=1,4] [STEPS=6] \
//   node scripts/perf/hover-table.mjs
//
// Chạy lần lượt, dưới `flock /tmp/erp2-heavy.lock`. Chỉ đọc: không bấm gì ngoài rê chuột và chọn cỡ trang.
import { chromium } from '@playwright/test';

const base = (process.env.APP_URL ?? 'http://127.0.0.1:13100/main').replace(/\/$/, '');
const username = process.env.E2E_EMAIL;
const password = process.env.E2E_PASSWORD;
if (!username || !password) throw new Error('Set E2E_EMAIL and E2E_PASSWORD.');
const path = process.env.PATH_ ?? '/settings/audit/events';
const cpus = (process.env.CPU ?? '1,4').split(',').map(Number);
const steps = Number(process.env.STEPS ?? 6); // số bước chuột giữa hai dòng liền nhau
const passes = Number(process.env.PASSES ?? 2);
const size = process.env.PAGE_SIZE ? Number(process.env.PAGE_SIZE) : null;

const browser = await chromium.launch();
try {
  const context = await browser.newContext({ locale: 'vi-VN', viewport: { width: 1440, height: 900 } });
  const page = await context.newPage();
  const res = await page.request.fetch(`${base}/api/auth/sign-in/username`, {
    method: 'POST',
    data: { username, password },
    headers: { origin: new URL(base).origin },
  });
  if (!res.ok()) throw new Error(`sign-in ${res.status()}`);
  await page.goto(`${base}${path}`);
  await page.locator('main tbody tr').first().waitFor({ timeout: 90000 });
  await page.waitForLoadState('networkidle');
  if (size) {
    // Cỡ trang chọn qua ô chọn ở chân bảng.
    const trigger = page.locator('[data-slot=data-table-pagination] [role=combobox], [data-slot=select-trigger]').last();
    await trigger.click();
    await page.getByRole('option', { name: String(size), exact: true }).click();
    await page.waitForLoadState('networkidle');
    await page.waitForTimeout(500);
  }
  // INJECT_CSS="..." thêm CSS thử nghiệm để so A/B một nghi phạm mà không sửa mã.
  if (process.env.INJECT_CSS) await page.addStyleTag({ content: process.env.INJECT_CSS });
  const rows = await page.locator('main tbody tr').count();
  const cdp = await context.newCDPSession(page);
  const stats = await page.evaluate(() => ({
    nodes: document.querySelectorAll('*').length,
    rowNodes: document.querySelector('main tbody tr')?.querySelectorAll('*').length ?? 0,
  }));
  console.log(JSON.stringify({ path, rows, ...stats }));

  const run = async (cpu) => {
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: cpu });
    const events = [];
    cdp.on('Tracing.dataCollected', (e) => events.push(...e.value));
    await page.evaluate(() => {
      window.__f = [];
      let last = performance.now();
      const loop = (t) => {
        window.__f.push(t - last);
        last = t;
        if (!window.__stop) requestAnimationFrame(loop);
      };
      window.__stop = false;
      requestAnimationFrame(loop);
    });
    await cdp.send('Tracing.start', {
      traceConfig: { includedCategories: ['devtools.timeline', 'disabled-by-default-devtools.timeline', 'blink', 'cc', 'gpu', 'v8'] },
      transferMode: 'ReportEvents',
    });
    const boxes = await page.locator('main tbody tr').evaluateAll((trs) =>
      trs.map((tr) => {
        const r = tr.getBoundingClientRect();
        return { y: r.top + r.height / 2, left: r.left, width: r.width };
      }),
    );
    const t0 = Date.now();
    let x = boxes[0].left + 200;
    await page.mouse.move(x, boxes[0].y);
    for (let pass = 0; pass < passes; pass++) {
      for (let i = 0; i < boxes.length - 1; i++) {
        for (let s = 1; s <= steps; s++) {
          await page.mouse.move(x + s * 3, boxes[i].y + ((boxes[i + 1].y - boxes[i].y) * s) / steps);
          await page.waitForTimeout(8);
        }
        x += 3;
        if (x > boxes[0].left + 600) x = boxes[0].left + 200;
      }
    }
    const wall = Date.now() - t0;
    await page.waitForTimeout(300);
    const done = new Promise((resolve) => cdp.once('Tracing.tracingComplete', resolve));
    await cdp.send('Tracing.end');
    await done;
    cdp.removeAllListeners('Tracing.dataCollected');
    const frames = await page.evaluate(() => {
      window.__stop = true;
      return window.__f.slice(1);
    });
    const sum = { style: 0, layout: 0, paint: 0, composite: 0, script: 0, other: 0 };
    const longest = {};
    for (const e of events) {
      if (e.ph !== 'X' || !e.dur) continue;
      const ms = e.dur / 1000;
      const bucket =
        e.name === 'UpdateLayoutTree' || e.name === 'RecalculateStyles' ? 'style'
        : e.name === 'Layout' ? 'layout'
        : e.name === 'Paint' || e.name === 'PrePaint' || e.name === 'Layerize' ? 'paint'
        : e.name === 'Commit' || e.name === 'CompositeLayers' || e.name === 'UpdateLayer' ? 'composite'
        : e.name === 'FunctionCall' || e.name === 'EvaluateScript' || e.name === 'v8.callFunction' || e.name === 'EventDispatch' ? 'script'
        : null;
      if (!bucket) continue;
      sum[bucket] += ms;
      longest[e.name] = Math.max(longest[e.name] ?? 0, ms);
    }
    const sorted = [...frames].sort((a, b) => a - b);
    const pct = (p) => sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * p))];
    const r1 = (n) => Math.round(n * 10) / 10;
    console.log(
      JSON.stringify({
        cpu,
        wallMs: wall,
        frames: frames.length,
        frameP50: r1(pct(0.5)),
        frameP95: r1(pct(0.95)),
        frameMax: r1(sorted[sorted.length - 1]),
        over50: frames.filter((f) => f > 50).length,
        busyMs: Object.fromEntries(Object.entries(sum).map(([k, v]) => [k, Math.round(v)])),
        longestEventMs: Object.fromEntries(Object.entries(longest).map(([k, v]) => [k, r1(v)])),
      }),
    );
  };
  for (const cpu of cpus) {
    await run(cpu);
  }
} finally {
  await browser.close();
}
