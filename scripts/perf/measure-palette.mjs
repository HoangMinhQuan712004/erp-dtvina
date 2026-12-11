// Đo hộp tìm kiếm Ctrl+K trên bản build: mở hộp, từng phím gõ, kết quả trang và kết quả server, mũi tên, rê chuột,
// mở một kết quả, đóng hộp. Mỗi số là ms từ sự kiện tới khung hình kế được vẽ; trung vị và (lớn nhất).
//
//   BASE=http://127.0.0.1:13200/main CONFIG=config.yml CPU=4 RTT=150 node scripts/perf/measure-palette.mjs
//
// Chỉ đọc. Đăng nhập admin bằng `users.initialAdmin` của CONFIG, không in ra. TRACE=1 tách thời gian thành
// script / style / layout / paint cho lần mở, một phím gõ và một lần rê chuột. QUERIES="hoa don,cong ty".
// CSS="…" chèn thêm CSS để so A/B (hiệu ứng, lớp mờ nền); ONLY=open chỉ đo mở và đóng.
import fs from 'node:fs';
import { chromium } from '@playwright/test';
import YAML from 'yaml';

const BASE = process.env.BASE ?? 'http://127.0.0.1:13200/main';
const CPU = Number(process.env.CPU ?? 4);
const RTT = Number(process.env.RTT ?? 150);
const REPS = Number(process.env.REPS ?? 5);
const QUERIES = (process.env.QUERIES ?? 'hoa don,ngan hang,cong ty').split(',');
const admin = YAML.parse(
  fs.readFileSync(process.env.CONFIG ?? 'config.yml', 'utf8'),
).users.initialAdmin;

const median = (list) => {
  const sorted = [...list].sort((a, b) => a - b);
  return sorted.length
    ? Math.round(sorted[Math.floor(sorted.length / 2)])
    : NaN;
};
const show = (label, list) =>
  console.log(
    `${label.padEnd(44)} ${String(median(list)).padStart(6)} ms  (max ${Math.round(Math.max(...list))}, n ${list.length})`,
  );

const browser = await chromium.launch();
try {
  const context = await browser.newContext({
    locale: 'vi-VN',
    viewport: { width: 1440, height: 900 },
  });
  const page = await context.newPage();
  await page.goto(`${BASE}/login`);
  await page.locator('input[name=identifier]').fill(admin.username);
  await page.locator('input[name=password]').fill(admin.password);
  await page.locator('button[type=submit]').click();
  await page.waitForURL((u) => !u.pathname.endsWith('/login'), {
    timeout: 90000,
  });
  await page.goto(`${BASE}/`, { waitUntil: 'networkidle' });
  if (process.env.CSS) await page.addStyleTag({ content: process.env.CSS });
  const cdp = await context.newCDPSession(page);
  await cdp.send('Network.enable');
  await cdp.send('Network.emulateNetworkConditions', {
    offline: false,
    latency: RTT,
    downloadThroughput: -1,
    uploadThroughput: -1,
  });
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: CPU });
  await page.waitForTimeout(1500);

  const requests = [];
  page.on('request', (r) => {
    if (r.url().includes('/api/search?')) requests.push(r.url());
  });

  // In the page: when an event arrives, wait for the frame that follows it.
  await page.evaluate(() => {
    window.__frames = [];
    for (const type of ['keydown', 'click', 'pointermove'])
      window.addEventListener(
        type,
        (event) => {
          const t0 = event.timeStamp;
          requestAnimationFrame(() =>
            setTimeout(() =>
              window.__frames.push({ type, ms: performance.now() - t0 }),
            ),
          );
        },
        true,
      );
    // Marks the first time a selector shows up after `__watch`.
    window.__watch = (name, selector, gone = false) => {
      window[name] = undefined;
      const seen = () => Boolean(document.querySelector(selector)) !== gone;
      const observer = new MutationObserver(() => {
        if (!seen()) return;
        observer.disconnect();
        requestAnimationFrame(() =>
          setTimeout(() => (window[name] = performance.now())),
        );
      });
      observer.observe(document.body, {
        childList: true,
        subtree: true,
        attributes: true,
      });
    };
  });

  const frame = async (type, act) => {
    await page.evaluate(() => (window.__frames = []));
    await act();
    await page.waitForFunction(
      (t) => window.__frames.some((f) => f.type === t),
      type,
    );
    return page.evaluate(
      (t) => window.__frames.find((f) => f.type === t).ms,
      type,
    );
  };

  const input = '[data-slot=dialog-content] input';
  const trace = async (label, act, settle = 600) => {
    if (!process.env.TRACE) return;
    const events = [];
    const collect = (e) => events.push(...e.value);
    cdp.on('Tracing.dataCollected', collect);
    await cdp.send('Tracing.start', {
      traceConfig: {
        includedCategories: ['devtools.timeline', 'toplevel'],
      },
      transferMode: 'ReportEvents',
    });
    await act();
    await page.waitForTimeout(settle);
    const done = new Promise((resolve) =>
      cdp.once('Tracing.tracingComplete', resolve),
    );
    await cdp.send('Tracing.end');
    await done;
    cdp.off('Tracing.dataCollected', collect);
    const sum = {};
    let elements = 0;
    for (const e of events) {
      if (e.ph !== 'X' || !e.dur) continue;
      const bucket = {
        UpdateLayoutTree: 'style',
        Layout: 'layout',
        PrePaint: 'prepaint',
        Paint: 'paint',
        Layerize: 'paint',
        RasterTask: 'raster',
        FunctionCall: 'script',
        EvaluateScript: 'script',
        TimerFire: 'timer',
      }[e.name];
      if (!bucket) continue;
      sum[bucket] = (sum[bucket] ?? 0) + e.dur / 1000;
      if (e.name === 'UpdateLayoutTree')
        elements = Math.max(elements, e.args?.elementCount ?? 0);
    }
    console.log(
      `   trace ${label}: ${Object.entries(sum)
        .map(([k, v]) => `${k} ${Math.round(v)}`)
        .join(', ')} (ms); largest style recalc ${elements} elements`,
    );
  };

  /** Opens the palette and answers the ms until the field has focus and a frame is drawn. */
  const open = async (how) => {
    await page.evaluate((selector) => {
      window.__openedAt = undefined;
      window.__start = undefined;
      const once = (e) => {
        window.__start ??= e.timeStamp;
      };
      window.addEventListener('keydown', once, { capture: true, once: true });
      window.addEventListener('click', once, { capture: true, once: true });
      const check = () => {
        if (document.activeElement?.matches(selector))
          requestAnimationFrame(() =>
            setTimeout(() => (window.__openedAt = performance.now())),
          );
        else requestAnimationFrame(check);
      };
      requestAnimationFrame(check);
    }, input);
    if (how === 'key') await page.keyboard.press('Control+k');
    else
      await page
        .locator('.app-rail button[aria-haspopup=dialog]')
        .first()
        .click();
    await page.waitForFunction(() => window.__openedAt !== undefined);
    return page.evaluate(() => window.__openedAt - window.__start);
  };
  const close = async () => {
    await page.evaluate(() =>
      window.__watch('__closedAt', '[data-slot=dialog-content]', true),
    );
    await page.evaluate(() => {
      window.addEventListener(
        'keydown',
        (e) => (window.__escAt = e.timeStamp),
        { capture: true, once: true },
      );
    });
    await page.keyboard.press('Escape');
    await page.waitForFunction(() => window.__closedAt !== undefined);
    return page.evaluate(() => window.__closedAt - window.__escAt);
  };

  console.log(`# palette cpu x${CPU} rtt ${RTT} ms ${BASE}`);
  show('open, Ctrl+K, first time', [await open('key')]);
  await close();
  await page.waitForTimeout(500);
  const byKey = [];
  const byButton = [];
  const closes = [];
  for (let i = 0; i < REPS; i += 1) {
    byKey.push(await open('key'));
    await page.waitForTimeout(500);
    closes.push(await close());
    await page.waitForTimeout(500);
    byButton.push(await open('button'));
    await page.waitForTimeout(500);
    await close();
    await page.waitForTimeout(500);
  }
  show('open, Ctrl+K', byKey);
  show('open, rail button', byButton);
  show('close, Esc until gone', closes);
  await trace('open', () => page.keyboard.press('Control+k'));
  if (process.env.TRACE) {
    await close();
    await page.waitForTimeout(500);
  }

  if (process.env.ONLY !== 'open') {
    const keys = [];
    const pageResults = [];
    const serverResults = [];
    let asked = 0;
    for (const query of QUERIES) {
      await open('key');
      await page.waitForTimeout(600);
      requests.length = 0;
      await page.evaluate(() => {
        window.__watch('__pageAt', '[cmdk-item][data-value^="page:"]');
      });
      for (const [index, char] of [...query].entries()) {
        if (index === query.length - 1)
          await page.evaluate(() => {
            window.__watch(
              '__serverAt',
              '[cmdk-item][data-value^="document:"], [cmdk-item][data-value^="exact:"]',
            );
            window.addEventListener(
              'keydown',
              (e) => (window.__lastKeyAt = e.timeStamp),
              { capture: true, once: true },
            );
          });
        if (index === 0)
          await page.evaluate(() =>
            window.addEventListener(
              'keydown',
              (e) => (window.__firstKeyAt = e.timeStamp),
              { capture: true, once: true },
            ),
          );
        keys.push(
          await frame('keydown', () =>
            page.keyboard.press(char === ' ' ? 'Space' : char),
          ),
        );
        await page.waitForTimeout(60);
      }
      await page
        .waitForFunction(() => window.__serverAt !== undefined, undefined, {
          timeout: 15000,
        })
        .catch(() => undefined);
      const at = await page.evaluate(() => ({
        page:
          window.__pageAt === undefined
            ? undefined
            : window.__pageAt - window.__firstKeyAt,
        server:
          window.__serverAt === undefined
            ? undefined
            : window.__serverAt - window.__lastKeyAt,
      }));
      if (at.page !== undefined) pageResults.push(at.page);
      if (at.server !== undefined) serverResults.push(at.server);
      asked += requests.length;
      await page.waitForTimeout(600);
      await close();
      await page.waitForTimeout(500);
    }
    show('keystroke to paint', keys);
    if (pageResults.length) show('first key to page results', pageResults);
    if (serverResults.length)
      show(`last key to server results (rtt ${RTT})`, serverResults);
    console.log(
      `search requests while typing ${QUERIES.length} queries: ${asked}`,
    );

    await open('key');
    await page.keyboard.type(QUERIES[0], { delay: 40 });
    await page.waitForTimeout(2500);
    await trace('one keystroke', () => page.keyboard.press('Backspace'), 100);
    await page.waitForTimeout(2000);
    const arrows = [];
    for (let i = 0; i < 16; i += 1) {
      arrows.push(
        await frame('keydown', () =>
          page.keyboard.press(i < 10 ? 'ArrowDown' : 'ArrowUp'),
        ),
      );
      await page.waitForTimeout(60);
    }
    show('arrow key to paint', arrows);
    const boxes = await page
      .locator('[data-slot=dialog-content] [cmdk-item]')
      .evaluateAll((items) =>
        items
          .map((item) => item.getBoundingClientRect())
          .filter((r) => r.bottom < 600)
          .map((r) => ({ x: r.x + 60, y: r.y + r.height / 2 })),
      );
    const hovers = [];
    for (let i = 0; i < 16 && boxes.length > 1; i += 1) {
      const box = boxes[i % boxes.length];
      hovers.push(
        await frame('pointermove', () =>
          page.mouse.move(box.x + (i % 3), box.y),
        ),
      );
      await page.waitForTimeout(60);
    }
    if (hovers.length) show('hover a row to paint', hovers);
    let hoverAt = 0;
    await trace('hover 8 rows', async () => {
      for (let i = 0; i < 8; i += 1) {
        const box = boxes[hoverAt++ % boxes.length];
        await page.mouse.move(box.x, box.y);
        await page.waitForTimeout(60);
      }
    });
    await close();
    await page.waitForTimeout(500);

    // Open a page found by name: from Enter until the dialog is gone and the address changed and the new page is drawn.
    const opened = [];
    for (let i = 0; i < 3; i += 1) {
      await page.goto(`${BASE}/`, { waitUntil: 'networkidle' });
      // The shell has to be there before it hears Ctrl+K.
      await page
        .locator('.app-rail button[aria-haspopup=dialog]')
        .first()
        .waitFor();
      await page.waitForTimeout(800);
      await open('key');
      await page.keyboard.type('he thong tai khoan', { delay: 20 });
      await page.waitForTimeout(1500);
      const row = page.locator('[cmdk-item][data-value^="page:"]').first();
      const t0 = Date.now();
      await row.click();
      await page.waitForURL((u) => !/\/main\/?$/.test(u.pathname));
      await page
        .locator('[data-slot=dialog-content]')
        .waitFor({ state: 'detached' });
      await page.locator('main h1, main table').first().waitFor();
      opened.push(Date.now() - t0);
    }
    show('click a page result until it is drawn', opened);
  }
} finally {
  await browser.close();
}
