// A/B of the `:has()` rules that perf-client4a replaced with markers (docs/design/perf-client.md section 12).
// In one page, in one DOM state, each marker rule's selector is rewritten (CSSOM `selectorText`, same place in the
// cascade) to the `:has()` form it replaced, a second screenshot is taken, and the two are compared pixel by pixel
// (decoded in the browser). Differences are counted and the pair is kept in OUT.
//
//   BASE=http://127.0.0.1:13100/main WIDTH=1440 THEME=light node scripts/perf/has-ab.mjs
//   (WIDTH below 800 uses touch; THEME=light|dark; OUT=/tmp/erp2-perf-client4a/ab)
//
// Writes nothing to the database (reads, one `[e2e]`-free session; toasts are raised from the browser).
import fs from 'node:fs';
import { chromium } from '@playwright/test';
import YAML from 'yaml';

const BASE = process.env.BASE ?? 'http://127.0.0.1:13100/main';
const WIDTH = Number(process.env.WIDTH ?? 1440);
const THEME = process.env.THEME ?? 'light';
const OUT = process.env.OUT ?? '/tmp/erp2-perf-client4a/ab';
fs.mkdirSync(OUT, { recursive: true });
const admin = YAML.parse(fs.readFileSync('config.yml', 'utf8')).users.initialAdmin;

const PAIRS = [
  ['body[data-save-bar]', 'body:has([data-slot="save-bar"])'],
  ['body[data-bottom-overlay]', 'body:has(:is([data-slot="dialog-content"], [data-slot="alert-dialog-content"], [data-slot="sheet-content"][data-side="bottom"]))'],
  ['label[data-focus-visible]', 'label:has(> .sr-only:focus-visible)'],
  ['[data-slot="input-group"][data-control-focus]', '[data-slot="input-group"]:has([data-slot="input-group-control"]:focus-visible):not(:has([aria-invalid="true"]))'],
  ['[data-slot="toast-content"][data-has-description]', '[data-slot="toast-content"]:has([data-slot="toast-description"]:not(:empty))'],
  ['[data-slot="toast-icon"][data-tone="success"]', '[data-slot="toast-icon"]:has(.lucide-circle-check)'],
  ['[data-slot="toast-icon"][data-tone="error"]', '[data-slot="toast-icon"]:has(.lucide-octagon-x)'],
  ['[data-slot="toast-icon"][data-tone="warning"]', '[data-slot="toast-icon"]:has(.lucide-triangle-alert)'],
  ['[data-slot="alert-dialog-header"][data-with-media]', '[data-slot="alert-dialog-header"]:has([data-slot="alert-dialog-media"])'],
  ['[data-slot="alert"][data-with-action]', '[data-slot="alert"]:has([data-slot="alert-action"])'],
  ['[data-slot="sidebar-menu-item"][data-has-badge]', '[data-slot="sidebar-menu-item"]:has(> [data-slot="sidebar-menu-badge"])'],
  ['[data-slot="table-cell"]:not([data-pinned])[data-has-record-link]', '[data-slot="table-cell"]:not([data-pinned]):has([data-slot="record-link"])'],
  ['[data-slot="data-table-card"][data-has-record-link]', '[data-slot="data-table-card"]:has([data-slot="record-link"])'],
  ['[data-slot="table-row"][data-state="selected"][data-next-selected]', '[data-slot="table-row"][data-state="selected"]:has(+ [data-slot="table-row"][data-state="selected"])'],
];

const browser = await chromium.launch();
try {
  const context = await browser.newContext({
    locale: 'vi-VN',
    viewport: { width: WIDTH, height: 900 },
    hasTouch: WIDTH < 800,
    colorScheme: THEME,
    reducedMotion: 'reduce',
  });
  const page = await context.newPage();
  await page.goto(`${BASE}/login`);
  await page.locator('input[name=identifier]').fill(admin.username);
  await page.locator('input[name=password]').fill(admin.password);
  await page.locator('button[type=submit]').click();
  await page.waitForURL((u) => !u.pathname.endsWith('/login'), { timeout: 90000 });
  await page.waitForLoadState('networkidle');
  if (THEME === 'dark') await page.evaluate(() => { document.documentElement.classList.add('dark'); document.documentElement.dataset.theme = 'dark'; });

  // Rewrites the marker rules to their `:has()` form (to=old) or back (to=new); returns how many rules changed.
  const install = () => page.evaluate(([pairs, neg]) => {
    const found = [];
    const walk = (list) => {
      for (const rule of list.cssRules) {
        if (rule.selectorText) {
          let text = rule.selectorText;
          let old = text;
          for (const [n, o] of pairs) old = old.split(n).join(o);
          if (old !== text) found.push({ rule, text, old });
        }
        if (rule.cssRules) walk(rule);
      }
    };
    for (const sheet of document.styleSheets) { try { walk(sheet); } catch { /* cross-origin */ } }
    window.__swap = (to) => { let n = 0; for (const f of found) { try { f.rule.selectorText = to === 'old' ? (neg ? '.never-matches' : f.old) : f.text; n++; } catch (e) { console.log('swap failed', f.old, String(e)); } } return n; };
    window.__swapCount = found.length;
  }, [PAIRS, Boolean(process.env.NEGATIVE)]);
  await install();
  console.log(`# ab width ${WIDTH} ${THEME}: ${await page.evaluate(() => window.__swapCount)} marker rules found`);

  const diff = await context.newPage();
  await diff.goto('about:blank');
  const compare = async (a, b) => diff.evaluate(async ([x, y]) => {
    const load = async (s) => { const bmp = await createImageBitmap(await (await fetch(`data:image/png;base64,${s}`)).blob()); const c = new OffscreenCanvas(bmp.width, bmp.height); const g = c.getContext('2d'); g.drawImage(bmp, 0, 0); return g.getImageData(0, 0, bmp.width, bmp.height); };
    const ia = await load(x); const ib = await load(y);
    if (ia.width !== ib.width || ia.height !== ib.height) return { size: false };
    let n = 0; let max = 0;
    for (let i = 0; i < ia.data.length; i += 4) { const d = Math.max(Math.abs(ia.data[i] - ib.data[i]), Math.abs(ia.data[i + 1] - ib.data[i + 1]), Math.abs(ia.data[i + 2] - ib.data[i + 2])); if (d > 0) { n++; if (d > max) max = d; } }
    return { size: true, differing: n, max };
  }, [a.toString('base64'), b.toString('base64')]);

  const pair = async (name, clip) => {
    await page.waitForTimeout(500);
    const shot = () => page.screenshot({ animations: 'disabled', caret: 'hide', ...(clip ? { clip } : {}) });
    const attrs = await page.evaluate(() => ({ save: document.body.hasAttribute('data-save-bar'), overlay: document.body.hasAttribute('data-bottom-overlay'), group: document.querySelectorAll('[data-control-focus]').length, label: document.querySelectorAll('[data-focus-visible]').length, badge: document.querySelectorAll('[data-has-badge]').length, link: document.querySelectorAll('[data-has-record-link]').length, oldLink: document.querySelectorAll('td:has([data-slot=record-link]),[data-slot=data-table-card]:has([data-slot=record-link])').length, oldBadge: document.querySelectorAll('[data-slot=sidebar-menu-item]:has(> [data-slot=sidebar-menu-badge])').length, oldGroup: document.querySelectorAll('[data-slot=input-group]:has([data-slot=input-group-control]:focus-visible):not(:has([aria-invalid=true]))').length }));
    const a = await shot();
    await page.evaluate(() => window.__swap('old'));
    await page.waitForTimeout(250);
    const b = await shot();
    await page.evaluate(() => window.__swap('new'));
    const r = await compare(a, b);
    fs.writeFileSync(`${OUT}/${name}-${WIDTH}-${THEME}-markers.png`, a);
    fs.writeFileSync(`${OUT}/${name}-${WIDTH}-${THEME}-has.png`, b);
    console.log(`${name}\t${r.size === false ? 'SIZE DIFFERS' : `${r.differing} pixels differ (max channel ${r.max})`}\tbody ${JSON.stringify(attrs)}`);
  };
  const go = async (path) => { await page.goto(`${BASE}${path}`); await page.waitForLoadState('networkidle'); await page.waitForTimeout(600); await install(); };
  const toast = (type, title, description) => page.evaluate(async ([type, title, description]) => {
    const url = performance.getEntriesByType('resource').map((e) => e.name).find((n) => /components\/ui\/toast\.tsx/.test(n));
    const mod = await import(url.replace(/\?.*$/, '') + (url.includes('?') ? '?' + url.split('?')[1] : ''));
    mod.toast.add({ type, title, description, timeout: 0 });
  }, [type, title, description]);

  // 1. Sidebar badge + a list with selected rows and record links
  await go('/accounting/journal-entries');
  await pair('sidebar-and-list');
  const boxes = page.locator('tbody tr [role=checkbox], tbody tr input[type=checkbox]');
  for (const i of [0, 1, 2, 4]) await boxes.nth(i).click().catch(() => undefined);
  await pair('list-selected-run');
  // 2. Toasts of each kind, with and without a description, one at a time (the others stack behind the front one)
  const closeToasts = () => page.evaluate(async () => {
    const url = performance.getEntriesByType('resource').map((e) => e.name).find((n) => /components\/ui\/toast\.tsx/.test(n));
    (await import(url)).toast.close();
  });
  for (const [type, title, description] of [['success', 'Đã lưu', undefined], ['success', 'Đã lưu', 'Phiếu PKT-26 đã được duyệt'], ['error', 'Không lưu được', 'Mã lỗi E-1234'], ['warning', 'Cảnh báo', 'Kiểm tra lại số liệu'], ['info', 'Thông tin', undefined], ['loading', 'Đang tải', undefined]]) {
    await closeToasts();
    await page.waitForTimeout(400);
    await toast(type, title, description).catch((e) => console.log('toast failed', String(e).slice(0, 100)));
    await pair(`toast-${type}-${description ? 'desc' : 'plain'}`, { x: Math.max(0, WIDTH - 420), y: 700, width: Math.min(WIDTH, 420), height: 200 });
  }
  await closeToasts();
  // 3. A dialog (the command palette) with a toast on top of its footer (below 1024px the toast stands above it)
  await go('/accounting/journal-entries');
  await toast('success', 'Đã hoàn tác', 'Phiếu đã trở lại nháp');
  await page.locator('button:has(svg.lucide-search)').first().click().catch(() => undefined);
  await pair('dialog-open-with-toast');
  await page.keyboard.press('Escape');
  // 4. Focus rings: the list's search box (an input group), and a synthetic card label with an .sr-only radio
  await go('/accounting/journal-entries');
  for (let i = 0; i < 40; i++) {
    await page.keyboard.press('Tab');
    if (await page.evaluate(() => document.activeElement?.matches?.('[data-slot=input-group-control]'))) break;
  }
  await pair('search-focus');
  await page.evaluate(() => {
    const label = document.createElement('label');
    label.setAttribute('style', 'position:fixed;left:40px;top:120px;z-index:9999;display:block;padding:16px;border:1px solid #888;border-radius:8px;background:#fff;color:#000');
    label.innerHTML = '<input type="radio" name="ab" class="sr-only" id="ab-radio"> Thẻ chọn';
    document.body.appendChild(label);
  });
  await page.keyboard.press('Tab');
  await page.locator('#ab-radio').focus();
  await pair('label-focus', { x: 0, y: 80, width: Math.min(WIDTH, 400), height: 120 });
  await page.evaluate(() => {
    document.querySelector('#ab-radio')?.closest('label')?.remove();
    const group = document.createElement('div');
    group.setAttribute('data-slot', 'input-group');
    group.setAttribute('style', 'position:fixed;left:40px;top:120px;z-index:9999;width:240px;height:36px;border:1px solid #888;border-radius:8px;background:#fff');
    group.innerHTML = '<input data-slot="input-group-control" id="ab-group" style="width:100%;height:100%;background:transparent;color:#000" placeholder="nhóm nhập">';
    document.body.appendChild(group);
  });
  await page.keyboard.press('Tab');
  await page.locator('#ab-group').focus();
  await pair('group-focus', { x: 0, y: 80, width: Math.min(WIDTH, 400), height: 120 });
  await page.evaluate(() => document.querySelector('#ab-group').setAttribute('aria-invalid', 'true'));
  await page.keyboard.press('ArrowLeft');
  await pair('group-focus-invalid', { x: 0, y: 80, width: Math.min(WIDTH, 400), height: 120 });
  // 5. A SaveBar: the permission matrix of a role
  await go('/settings/permissions');
  await page.waitForTimeout(800);
  await pair('permissions-page');
  await diff.close();
} finally {
  await browser.close();
}
