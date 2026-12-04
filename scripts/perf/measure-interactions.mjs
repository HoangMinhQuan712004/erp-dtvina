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
    // DROP_RULES=<regexp on the selector>: deletes every style rule whose selector matches (inside @media and @layer too), to
    // see what a kind of selector (':has\\(', 'selected') costs. Applies to the page as loaded; a later route keeps the sheet.
    if (process.env.DROP_RULES) {
      const dropped = await page.evaluate((source) => {
        const re = new RegExp(source);
        let count = 0;
        const walk = (list) => {
          for (let i = list.cssRules.length - 1; i >= 0; i--) {
            const rule = list.cssRules[i];
            if (rule.cssRules && !rule.selectorText) walk(rule);
            else if (rule.selectorText && re.test(rule.selectorText)) { list.deleteRule(i); count++; }
            else if (rule.cssRules && rule.selectorText) {
              // A nested rule (CSS nesting): look inside too.
              walk(rule);
            }
          }
        };
        for (const sheet of document.styleSheets) { try { walk(sheet); } catch { /* cross-origin sheet */ } }
        return count;
      }, process.env.DROP_RULES);
      console.log(`   dropped ${dropped} rules matching /${process.env.DROP_RULES}/`);
    }
    // INJECT_CSS=<css or @file>: a rule added to every page, for an A/B of a stylesheet rule (as hover-table.mjs does).
    if (process.env.INJECT_CSS) {
      const css = process.env.INJECT_CSS.startsWith('@') ? fs.readFileSync(process.env.INJECT_CSS.slice(1), 'utf8') : process.env.INJECT_CSS;
      await page.addStyleTag({ content: css });
    }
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

  // PATH_=/accounting/journal-entries: pick a row, pick all, open "Lọc", three rounds, on a list showing 100 rows (page size 100).
  if (pick.includes('select')) {
    const path = process.env.PATH_ ?? '/accounting/journal-entries';
    console.log(`## select: ${path}`);
    await go(path);
    console.log('rows', await page.locator('tbody tr').count());
    for (let round = 1; round <= 3; round++) {
      await op(`select a row #${round}`, () => page.locator('tbody tr input[type=checkbox], tbody tr [role=checkbox]').first().click());
      await op(`select all rows #${round}`, () => page.locator('thead input[type=checkbox], thead [role=checkbox]').first().click());
      await op(`unselect all #${round}`, () => page.locator('thead input[type=checkbox], thead [role=checkbox]').first().click());
      await op(`open filter #${round}`, () => page.getByRole('button', { name: 'Lọc', exact: true }).click());
      await page.keyboard.press('Escape');
      await page.waitForTimeout(300);
    }
  }

  // Expand and collapse of the rows of a report (the tree of accounts): the first row, then six more one after the other.
  if (pick.includes('tree')) {
    for (const path of ['/accounting/reports/trial-balance', '/accounting/reports/balance-sheet', '/accounting/reports/profit-and-loss']) {
      await go(path);
      const buttons = page.locator('tbody tr button[aria-expanded]');
      console.log(`## tree ${path}: expandable rows`, await buttons.count());
      if (!(await buttons.count())) continue;
      await op('expand first row', () => buttons.first().click());
      await op('collapse first row', () => buttons.first().click());
      await op('expand first row again', () => buttons.first().click());
      for (let i = 1; i <= 6; i++) await op(`expand row ${i + 1}`, async () => { const b = buttons.nth(i); if (await b.count()) await b.click(); }, 400);
      await op('collapse first row (children open)', () => buttons.first().click());
    }
  }

  // Dialogs of a voucher: "Duyệt" on a draft, "Huỷ" on an approved one, "In" (only opened, never confirmed).
  if (pick.includes('dialogs')) {
    console.log('## dialogs: /accounting/journal-entries');
    await go('/accounting/journal-entries');
    await page.getByRole('tab', { name: 'Nháp' }).click();
    await page.waitForTimeout(800);
    if (await page.locator('tbody tr td:nth-child(3)').count()) {
      await page.locator('tbody tr td:nth-child(3)').first().click();
      await page.locator(overlay).waitFor();
      await page.waitForTimeout(800);
      await op('open Duyệt dialog', async () => { await page.getByRole('button', { name: /^(Xác nhận|Duyệt)$/u }).first().click(); await page.getByRole('dialog').last().waitFor(); }, 400);
      await page.keyboard.press('Escape');
      await page.waitForTimeout(400);
      await page.keyboard.press('Escape');
    } else console.log('no draft voucher in this database');
    await go('/accounting/journal-entries');
    await page.getByRole('tab', { name: 'Đã duyệt' }).click().catch(() => undefined);
    await page.waitForTimeout(800);
    if (await page.locator('tbody tr td:nth-child(3)').count()) {
      await page.locator('tbody tr td:nth-child(3)').first().click();
      await page.locator(overlay).waitFor();
      await page.waitForTimeout(800);
      await op('open Thao tác khác menu', async () => { await page.getByRole('button', { name: 'Thao tác khác' }).first().click(); await page.getByRole('menuitem').first().waitFor(); }, 400);
      await op('open Huỷ dialog', async () => { await page.getByRole('menuitem', { name: 'Huỷ', exact: true }).click(); await page.getByRole('alertdialog').last().waitFor(); }, 400);
      await page.keyboard.press('Escape');
      await page.waitForTimeout(400);
      await op('open In (print) screen', async () => { await page.getByRole('button', { name: 'Thao tác khác' }).first().click(); await page.getByRole('menuitem', { name: /^In/u }).first().click(); await page.getByRole('dialog').last().waitFor(); }, 600);
    } else console.log('no approved voucher in this database');
  }

  // The account menu's language: Vietnamese to English and back; the time is until a heading of the page reads in the new language.
  if (pick.includes('language')) {
    console.log('## language switch');
    await go('/accounting/journal-entries');
    for (const [name, probe] of [['English', /Journal entr/iu], ['Tiếng Việt', /Phiếu kế toán/u]]) {
      await op(`open account menu`, () => page.getByRole('button', { name: /account menu|tài khoản/iu }).first().click(), 300);
      await op(`open language submenu`, () => page.getByRole('menuitem', { name: /Language|Ngôn ngữ/u }).first().hover(), 300);
      // LANG_DWELL=<ms>: the person reads the language list before choosing (the other languages load while the menu is open).
      await page.waitForTimeout(Number(process.env.LANG_DWELL ?? 0));
      // The time is taken in the page: from the pointerdown to the first heading in the new language, not from Playwright's polling.
      await page.evaluate((source) => {
        const re = new RegExp(source, 'iu');
        window.__langAt = 0;
        window.__langT0 = 0;
        document.addEventListener('pointerdown', () => { window.__langT0 = performance.now(); }, { capture: true, once: true });
        const check = () => {
          if (window.__langAt || !window.__langT0) return;
          if ([...document.querySelectorAll('h1,h2,[role=heading]')].some((h) => re.test(h.textContent ?? ''))) window.__langAt = performance.now() - window.__langT0;
        };
        new MutationObserver(check).observe(document.body, { childList: true, subtree: true, characterData: true });
      }, probe.source);
      const started = Date.now();
      await op(`switch to ${name}`, async () => { await page.getByRole('menuitemradio', { name }).click(); await page.getByRole('heading', { name: probe }).first().waitFor({ timeout: 15000 }); }, 600);
      console.log(`   wall time to the new language: ${Date.now() - started} ms, in the page ${Math.round(await page.evaluate(() => window.__langAt))} ms`);
    }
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

  // LINES=20,100: "Thêm dòng" with that many lines already in the voucher, three clicks each (the form redrew every old line).
  if (pick.includes('addline')) {
    console.log('## add line: /accounting/journal-entries/new');
    await go('/accounting/journal-entries');
    await page.locator('main a', { hasText: 'Tạo phiếu kế toán' }).first().click();
    await page.locator(overlay).waitFor();
    await page.waitForTimeout(800);
    const add = page.locator(`${overlay} button`, { hasText: /Thêm dòng|Thêm/ }).first();
    const rowsNow = () => page.locator(`${overlay} [data-doc-row]`).count();
    for (const target of (process.env.LINES ?? '20,100').split(',').map(Number)) {
      while ((await rowsNow()) < target) await add.click();
      await page.waitForTimeout(600);
      for (let i = 1; i <= 3; i++) await op(`add line with ${target} lines (click ${i})`, () => add.click(), 500);
    }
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
      await page.keyboard.press('Control+A');
      await page.keyboard.press('Backspace'); // the typed text matched nothing, so no option was there to pick and the supplier stayed empty
      await page.waitForTimeout(500);
      await op('pick first option', async () => { const o = page.locator('[role=option]').first(); if (await o.count()) await o.click(); });
    }
    // The form's lines load after the overlay opens; the add button is there only once the supplier is chosen.
    const add = page.locator(`${overlay} [data-slot=doc-lines] [data-slot=doc-line-add] button`).first();
    await add.waitFor({ timeout: 20000 }).catch(() => undefined);
    await page.waitForTimeout(1500);
    await op('add item line (1st)', () => add.click(), 500);
    for (let i = 0; i < 9; i++) await add.click().catch(() => undefined);
    await page.waitForTimeout(500);
    await op('add item line (with 10 lines)', () => add.click(), 500);
    const numeric = page.locator(`${overlay} input[inputmode=decimal], ${overlay} input[inputmode=numeric]`);
    console.log('numeric inputs', await numeric.count());
    // The quantity box can sit under the sticky header, so it is focused, not clicked.
    if (await numeric.count()) await op('type quantity (3 keys)', async () => { await numeric.first().scrollIntoViewIfNeeded(); await numeric.first().focus(); await page.keyboard.type('123', { delay: 60 }); });
    await op('close form (Esc)', async () => { await page.keyboard.press('Escape'); await page.waitForTimeout(300); });
  }

  if (pick.includes('report')) {
    console.log('## reports');
    for (const path of ['/accounting/reports/trial-balance', '/accounting/accounts', '/accounting/reports/general-ledger', '/accounting/reports/balance-sheet']) {
      await go(path);
      console.log(`# ${path} rows`, await page.locator('tbody tr').count());
      // The tree toggle is `data-table-tree-toggle` (its row, not the button, carries aria-expanded); "Mở hết" / "Thu gọn hết" open and close every branch.
      await op('expand first branch', async () => { const b = page.locator('tbody [data-slot=data-table-tree-toggle]').first(); if (await b.count()) await b.click({ timeout: 5000 }); else throw new Error('no tree toggle on this page'); });
      await op('collapse first branch', async () => { const b = page.locator('tbody [data-slot=data-table-tree-toggle]').first(); if (await b.count()) await b.click({ timeout: 5000 }); else throw new Error('no tree toggle on this page'); });
      await op('expand all', async () => { await page.getByRole('button', { name: /Mở hết/ }).first().click({ timeout: 5000 }); }, 1200);
      await op('collapse all', async () => { await page.getByRole('button', { name: /Thu gọn hết/ }).first().click({ timeout: 5000 }); }, 1200);
      await op('scroll report', async () => { await page.mouse.move(700, 500); for (let i = 0; i < 8; i++) { await page.mouse.wheel(0, 400); await page.waitForTimeout(40); } });
    }
  }

  await context.close();
} finally {
  await browser.close();
}
