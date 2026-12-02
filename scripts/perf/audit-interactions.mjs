// Đo mọi thao tác trên trang Nhật ký (/settings/audit/events) với 50 hoặc 100 dòng: cuộn dọc và ngang, rê chuột, mở và đóng ngăn
// chi tiết, chuyển dòng khi ngăn mở, mở bộ lọc, gõ ô tìm, đổi trang, đổi cỡ trang, sắp xếp cột.
//
//   BASE=http://127.0.0.1:13100/main CPU=1 ROWS=50 node scripts/perf/audit-interactions.mjs
//   (ROWS=50|100, CPU=1|4, TRACE=<phần nhãn> tách Style/Layout/Paint, PROFILE=<phần nhãn> ghi cpuprofile, DUMP=1 in các nút của trang)
//
// Chỉ đọc: không ghi gì vào database. Đăng nhập bằng admin trong config.yml, không in ra.
import fs from 'node:fs';
import os from 'node:os';
import { chromium } from '@playwright/test';
import YAML from 'yaml';

const BASE = process.env.BASE ?? 'http://127.0.0.1:13100/main';
const CPU = Number(process.env.CPU ?? 1);
const ROWS = Number(process.env.ROWS ?? 50);
const WIDTH = Number(process.env.WIDTH ?? 1440);
const admin = YAML.parse(fs.readFileSync('config.yml', 'utf8')).users.initialAdmin;
const avail = Number(fs.readFileSync('/proc/meminfo', 'utf8').match(/MemAvailable:\s+(\d+)/)[1]) / 1024;
console.log(`# audit cpu x${CPU} rows ${ROWS} width ${WIDTH} base ${BASE} load ${os.loadavg().map((n) => n.toFixed(1)).join('/')} MemAvailable ${avail | 0} MB`);

const probe = () => {
  window.__ev = [];
  window.__long = [];
  window.__frames = [];
  new PerformanceObserver((l) => l.getEntries().forEach((e) => window.__ev.push({ n: e.name, d: e.duration }))).observe({ type: 'event', durationThreshold: 16, buffered: true });
  new PerformanceObserver((l) => l.getEntries().forEach((e) => window.__long.push(e.duration))).observe({ type: 'longtask', buffered: true });
  let last = performance.now();
  const tick = (now) => { window.__frames.push(now - last); last = now; requestAnimationFrame(tick); };
  requestAnimationFrame(tick);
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

  // ONLY=<part of a label>[,<part>]: runs just those steps (the ones that need an open drawer or a typed search fail alone).
  const only = process.env.ONLY ? process.env.ONLY.split(',') : undefined;
  const op = async (label, fn, settleMs = 700) => {
    settleMs = Math.max(settleMs, Number(process.env.SETTLE ?? 0)); // SETTLE=<ms>: wait at least this long after each step, so work that lands late is counted in its own step
    if (only && !only.some((part) => label.includes(part))) return;
    await page.evaluate(() => { window.__ev = []; window.__long = []; window.__frames = []; });
    const tracing = process.env.TRACE && label.includes(process.env.TRACE);
    const profiling = process.env.PROFILE && label.includes(process.env.PROFILE);
    const events = [];
    if (tracing) {
      cdp.on('Tracing.dataCollected', (e) => events.push(...e.value));
      await cdp.send('Tracing.start', { traceConfig: { includedCategories: ['devtools.timeline', 'disabled-by-default-devtools.timeline', 'blink', 'cc', 'v8', ...(process.env.INVAL ? ['disabled-by-default-devtools.timeline.invalidationTracking'] : []), ...(process.env.SELSTATS ? ['disabled-by-default-blink.debug'] : [])] }, transferMode: 'ReportEvents' });
    }
    if (profiling) { await cdp.send('Profiler.enable'); await cdp.send('Profiler.setSamplingInterval', { interval: 200 }); await cdp.send('Profiler.start'); }
    try {
      await fn();
    } catch (error) {
      console.log(`${label}\tFAILED ${String(error.message).split('\n')[0].slice(0, 110)}`);
      if (tracing) await cdp.send('Tracing.end').catch(() => undefined);
      return;
    }
    await page.waitForTimeout(settleMs);
    if (tracing) {
      const done = new Promise((resolve) => cdp.once('Tracing.tracingComplete', resolve));
      await cdp.send('Tracing.end');
      await done;
      cdp.removeAllListeners('Tracing.dataCollected');
      const sum = {};
      const counts = { recalcs: 0, elements: 0 };
      for (const e of events) {
        if (e.ph !== 'X' || !e.dur) continue;
        const bucket = e.name === 'UpdateLayoutTree' || e.name === 'RecalculateStyles' ? 'style' : e.name === 'Layout' ? 'layout' : e.name === 'Paint' || e.name === 'PrePaint' || e.name === 'Layerize' ? 'paint' : e.name === 'FunctionCall' || e.name === 'EvaluateScript' ? 'script' : undefined;
        if (bucket) sum[bucket] = (sum[bucket] ?? 0) + e.dur / 1000;
        if (bucket === 'style') {
          counts.recalcs += 1;
          counts.elements += e.args?.elementCount ?? 0;
        }
      }
      if (process.env.SELSTATS) {
        // SELSTATS=1: Chrome's selector statistics (time spent matching each selector during the step), the costliest first.
        const stats = new Map();
        for (const e of events) {
          const list = e.args?.selector_stats?.selector_timings;
          if (!list) continue;
          for (const t of list) {
            const key = t['selector'] ?? t.selector;
            const row = stats.get(key) ?? { us: 0, attempts: 0, matches: 0 };
            row.us += (t['elapsed (us)'] ?? t.elapsed ?? 0);
            row.attempts += t['match_attempts'] ?? 0;
            row.matches += t['match_count'] ?? 0;
            stats.set(key, row);
          }
        }
        console.log(`      selector stats: ${stats.size} selectors`);
        for (const [key, row] of [...stats].sort((a, b) => b[1].us - a[1].us).slice(0, 14)) console.log(`      ${Math.round(row.us / 1000)} ms  tried ${row.attempts} matched ${row.matches}  ${String(key).slice(0, 150)}`);
      }
      if (process.env.INVAL) {
        // INVAL=1: why styles were invalidated (Chrome's invalidation tracking): what changed on which element, by count.
        const why = new Map();
        for (const e of events) {
          if (e.name !== 'ScheduleStyleInvalidationTracking' && e.name !== 'StyleRecalcInvalidationTracking') continue;
          const d = e.args?.data ?? {};
          const key = `${e.name.replace('InvalidationTracking', '')} ${d.reason ?? ''} ${d.invalidationSet ?? ''} ${d.changedAttribute ? `attr=${d.changedAttribute}` : ''} ${d.changedClass ? `class=${d.changedClass}` : ''} ${d.changedId ? `id=${d.changedId}` : ''} ${d.extraData ?? ''} <${d.nodeName ?? ''}>`.replace(/\s+/g, ' ');
          why.set(key, (why.get(key) ?? 0) + 1);
        }
        for (const [key, count] of [...why].sort((a, b) => b[1] - a[1]).slice(0, 14)) console.log(`      ${count}x ${key.slice(0, 190)}`);
      }
      if (process.env.TOPN) {
        // TOPN=1: the trace events with the longest total time (nested ones count again inside their parents).
        const names = new Map();
        for (const e of events) if (e.ph === 'X' && e.dur) names.set(e.name, (names.get(e.name) ?? 0) + e.dur / 1000);
        for (const [name, ms] of [...names].sort((x, y) => y[1] - x[1]).slice(0, 14)) console.log(`      ${Math.round(ms)} ms  ${name}`);
      }
      console.log(`   trace ${label}: ${Object.entries(sum).map(([k, v]) => `${k} ${Math.round(v)} ms`).join(', ')}, ${counts.recalcs} style recalcs, ${counts.elements} elements restyled`);
    }
    if (profiling) {
      const { profile } = await cdp.send('Profiler.stop');
      fs.writeFileSync(`/tmp/erp2-perf-client/${label.replace(/\W+/g, '-')}.cpuprofile`, JSON.stringify(profile));
    }
    const r = await page.evaluate(() => {
      const hoverRe = /^(pointer|mouse)(over|out|enter|leave|move)$/;
      const frames = window.__frames.slice(1).sort((a, b) => a - b);
      return {
        ev: Math.max(0, ...window.__ev.filter((e) => !hoverRe.test(e.n)).map((e) => e.d)),
        evName: (window.__ev.filter((e) => !hoverRe.test(e.n)).sort((a, b) => b.d - a.d)[0] ?? {}).n ?? '',
        hover: Math.max(0, ...window.__ev.filter((e) => hoverRe.test(e.n)).map((e) => e.d)),
        long: Math.round(Math.max(0, ...window.__long)),
        block: Math.round(window.__long.reduce((a, b) => a + b, 0)),
        slow: frames.filter((f) => f > 50).length,
        worst: Math.round(frames[frames.length - 1] ?? 0),
      };
    });
    const grade = r.ev > 200 || r.long > 200 ? 'KHUNG' : r.ev > 100 || r.long > 100 ? 'cham' : 'ok';
    console.log(`${label}\tevent ${Math.round(r.ev)} ms (${r.evName})\thover ${Math.round(r.hover)} ms\tlong ${r.long} ms\tblock ${r.block} ms\tframes>50ms ${r.slow} worst ${r.worst} ms\t${grade}`);
  };

  const url = `/settings/audit/events?pageSize=${ROWS}`;
  const load = async () => {
    await page.goto(`${BASE}${url}`);
    await page.waitForLoadState('networkidle');
    await page.locator('tbody tr').first().waitFor({ timeout: 60000 });
    await page.waitForTimeout(800);
    // DROP_RULES=<regexp on the selector>: deletes every style rule whose selector matches, to price a kind of selector (A/B).
    if (process.env.DROP_RULES) {
      const dropped = await page.evaluate((source) => {
        const re = new RegExp(source);
        let count = 0;
        const walk = (list) => {
          for (let i = list.cssRules.length - 1; i >= 0; i--) {
            const rule = list.cssRules[i];
            if (rule.selectorText && re.test(rule.selectorText)) { list.deleteRule(i); count++; }
            else if (rule.cssRules) walk(rule);
          }
        };
        for (const sheet of document.styleSheets) { try { walk(sheet); } catch { /* cross-origin sheet */ } }
        return count;
      }, process.env.DROP_RULES);
      console.log(`   dropped ${dropped} rules matching /${process.env.DROP_RULES}/`);
    }
    // HAS_LIST=1 prints every rule whose selector has `:has(` with its index; DROP_HAS=lo-hi deletes those with an index in that range.
    if (process.env.HAS_LIST || process.env.DROP_HAS) {
      const spans = (process.env.DROP_HAS ?? '').split(',').filter(Boolean).map((part) => { const [a, b] = part.split('-').map(Number); return [a, b ?? a]; });
      const out = await page.evaluate(([spans, list]) => {
        const found = [];
        const walk = (rules, drop) => {
          for (let i = rules.cssRules.length - 1; i >= 0; i--) {
            const rule = rules.cssRules[i];
            if (rule.selectorText && rule.selectorText.includes(':has(')) found.push({ rule, parent: rules, at: i, text: rule.selectorText });
            if (rule.cssRules) walk(rule, drop);
          }
        };
        for (const sheet of document.styleSheets) { try { walk(sheet); } catch { /* cross-origin sheet */ } }
        found.reverse();
        const lines = found.map((f, n) => `${n}\t${f.text.slice(0, 200)}`);
        let dropped = 0;
        if (spans.length) {
          for (let n = found.length - 1; n >= 0; n--) {
            if (spans.some(([from, to]) => n >= from && n <= to)) { try { found[n].parent.deleteRule(found[n].at); dropped++; } catch { /* already gone */ } }
          }
        }
        return { lines: list ? lines : [], dropped, total: found.length };
      }, [spans, Boolean(process.env.HAS_LIST)]);
      if (out.lines.length) console.log(out.lines.join('\n'));
      console.log(`   :has rules ${out.total}, dropped ${out.dropped} (${process.env.DROP_HAS ?? '-'})`);
    }
    if (process.env.INJECT_CSS) {
      const css = process.env.INJECT_CSS.startsWith('@') ? fs.readFileSync(process.env.INJECT_CSS.slice(1), 'utf8') : process.env.INJECT_CSS;
      await page.addStyleTag({ content: css });
    }
  };
  await load();
  const rowCount = await page.locator('tbody tr').count();
  console.log(`## rows shown ${rowCount}`);
  if (process.env.DUMP) {
    console.log(await page.evaluate(() => [...document.querySelectorAll('button,[role=tab],[role=combobox],input')].map((b) => `${b.tagName} ${b.getAttribute('aria-label') ?? ''} ${(b.textContent ?? '').trim().slice(0, 30)} ${b.getAttribute('placeholder') ?? ''}`).join('\n')));
  }
  const overlay = '[data-slot=route-overlay-content]';
  const firstCell = (n) => page.locator('tbody tr').nth(n).locator('td').nth(2);

  await op('scroll page down (8 wheel steps)', async () => { await page.mouse.move(700, 500); for (let i = 0; i < 8; i++) { await page.mouse.wheel(0, 300); await page.waitForTimeout(40); } });
  await op('scroll page up', async () => { for (let i = 0; i < 8; i++) { await page.mouse.wheel(0, -300); await page.waitForTimeout(40); } });
  await op('scroll table sideways', async () => { await page.mouse.move(700, 500); for (let i = 0; i < 8; i++) { await page.mouse.wheel(300, 0); await page.waitForTimeout(40); } });
  await op('scroll table back', async () => { for (let i = 0; i < 8; i++) { await page.mouse.wheel(-300, 0); await page.waitForTimeout(40); } });
  await op('hover down 12 rows', async () => { for (let i = 0; i < 12; i++) { await page.locator('tbody tr').nth(i).hover(); await page.waitForTimeout(30); } }, 300);
  await op('open drawer (click row 1)', () => firstCell(0).click(), 900);
  await op('close drawer (Esc)', async () => { await page.keyboard.press('Escape'); await page.locator(overlay).waitFor({ state: 'detached', timeout: 10000 }); }, 600);
  await op('open drawer again (row 2)', () => firstCell(1).click(), 900);
  await op('close drawer again', async () => { await page.keyboard.press('Escape'); await page.locator(overlay).waitFor({ state: 'detached', timeout: 10000 }); }, 600);
  await op('open filter', () => page.getByRole('button', { name: 'Lọc', exact: true }).click(), 600);
  await op('pick a filter field', async () => { const item = page.getByRole('menuitem').first(); if (await item.count()) await item.click(); else await page.getByRole('option').first().click(); }, 800);
  await page.keyboard.press('Escape');
  await page.keyboard.press('Escape');
  await page.waitForTimeout(400);
  await load();
  await op('type in search (6 keys)', async () => { const s = page.locator('input[aria-label="Tìm trong nhật ký"], input[placeholder*="IP"]').first(); await s.click(); await s.pressSequentially('đăng', { delay: 60 }); }, 1000);
  await op('clear search', () => page.locator('input[aria-label="Tìm trong nhật ký"], input[placeholder*="IP"]').first().fill(''), 1000);
  await op('sort column (click heading)', () => page.locator('thead th button').first().click(), 900);
  await op('sort column again', () => page.locator('thead th button').first().click(), 900);
  await op('next page', () => page.getByRole('button', { name: 'Tới trang sau' }).click(), 1200);
  await op('previous page', () => page.getByRole('button', { name: 'Tới trang trước' }).click(), 1200);
  await op('change page size', async () => {
    await page.getByRole('combobox', { name: 'Số dòng mỗi trang' }).click();
    const target = ROWS === 50 ? '100' : '50';
    await page.getByRole('option', { name: target, exact: true }).click();
  }, 1500);
} finally {
  await browser.close();
}
