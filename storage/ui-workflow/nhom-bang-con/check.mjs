// Check of the group rows and their panels (.agents/rules/shell.md, "A group is one row with a panel"):
// 1440 with a real mouse, 1024 and 768 (drawer), 390 (phone sheet), light and dark, and the time to open a panel.
// ONLY=light, ONLY=dark or ONLY=speed runs a part. Usage: set -a; . /root/.config/erp2-e2e.env; set +a; flock /tmp/erp2-heavy.lock node storage/ui-workflow/nhom-bang-con/check.mjs
import { chromium } from '@playwright/test';
import { createApi } from '../../../scripts/ui-audit/api.mjs';

const BASE = process.env.BASE ?? 'http://127.0.0.1:13100/main';
const OUT = new URL('.', import.meta.url).pathname;
const api = createApi(BASE);
await api.signIn();
const browser = await chromium.launch();
const errors = [];
const log = (...parts) => console.log(...parts);

async function open(width, height, theme, path) {
  const context = await browser.newContext({
    viewport: { width, height },
    colorScheme: theme,
    locale: 'vi-VN',
    ...(width < 1280 ? { hasTouch: true, isMobile: width < 768 } : {}),
  });
  await context.addCookies(
    api.cookies().map(({ name, value }) => ({
      name,
      value,
      domain: new URL(BASE).hostname,
      path: '/',
      secure: true,
    })),
  );
  const page = await context.newPage();
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(`${width} ${theme}: ${m.text()}`);
  });
  page.on('pageerror', (e) => errors.push(`${width} ${theme}: ${e.message}`));
  await page.goto(`${BASE}${path}`, { waitUntil: 'networkidle', timeout: 180000 });
  return { context, page };
}

const column = '[data-slot="app-module-sidebar"]';
const panel = '[data-slot="module-flyout"]';
const groupRows = (page, scope) =>
  page.$$eval(`${scope} [data-group-row]`, (rows) =>
    rows.map((r) => ({ name: r.textContent.trim(), active: r.hasAttribute('data-active') })),
  );
const panelState = (page) =>
  page.evaluate((selector) => {
    const box = document.querySelector(selector);
    if (!box) return null;
    const r = box.getBoundingClientRect();
    return {
      name: box.getAttribute('aria-label'),
      left: Math.round(r.left),
      top: Math.round(r.top),
      bottom: Math.round(r.bottom),
      width: Math.round(r.width),
      columns: box.querySelectorAll('[data-flyout-column]').length,
      links: box.querySelectorAll('a').length,
      selected: box.querySelector('a[aria-current="page"]')?.textContent ?? null,
      overflow: box.scrollHeight > box.clientHeight + 1,
    };
  }, panel);
async function moveTo(page, locator, from) {
  // A pointer already resting on the row has not been pointed at: start somewhere else.
  if (from) await page.mouse.move(1300, 100);
  const box = await locator.boundingBox();
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2, { steps: 8 });
  return box;
}

async function findPath(page, title) {
  // The address of a page, read from the group's panel.
  for (const row of await page.locator(`${column} [data-group-row]`).all()) {
    await row.click();
    const link = page.locator(`${panel} a`, { hasText: title });
    if (await link.count()) {
      const href = await link.first().getAttribute('href');
      await page.keyboard.press('Escape');
      return href.replace(/^\/main/, '');
    }
    await page.keyboard.press('Escape');
  }
  throw new Error(`no ${title}`);
}

// ONLY=light|dark runs one theme's screens, ONLY=speed the timing alone.
const only = process.env.ONLY;
let booksPath;
for (const theme of ['light', 'dark'].filter((t) => !only || only === t)) {
  // 1440, mouse.
  const { context, page } = await open(1440, 900, theme, '/accounting');
  await page.waitForSelector(`${column} [data-group-row]`);
  const rows = await groupRows(page, column);
  log(`1440 ${theme} column rows:`, await page.$$eval(`${column} [data-sidebar="menu-button"]`, (r) => r.map((x) => x.textContent.trim()).join(' | ')));
  await page.screenshot({ path: `${OUT}1440-${theme}-cot.png` });
  for (const [index, row] of rows.entries()) {
    const locator = page.locator(`${column} [data-group-row]`).nth(index);
    const box = await moveTo(page, locator);
    await page.waitForSelector(panel);
    await page.waitForTimeout(250);
    const state = await panelState(page);
    log(`1440 ${theme} hover "${row.name}" rowTop=${Math.round(box.y)}`, JSON.stringify(state));
    await page.screenshot({ path: `${OUT}1440-${theme}-re-${String(index + 1).padStart(2, '0')}.png` });
  }
  // Travel from the last row into its panel, then away.
  const p = await page.locator(panel).boundingBox();
  await page.mouse.move(p.x + 40, p.y + p.height - 40, { steps: 15 });
  await page.waitForTimeout(700);
  log(`1440 ${theme} pointer inside panel, still open:`, Boolean(await panelState(page)));
  await page.mouse.move(1300, 60, { steps: 10 });
  await page.waitForTimeout(600);
  log(`1440 ${theme} pointer away, closed:`, !(await panelState(page)));
  // Keyboard.
  const setup = page.locator(`${column} [data-group-row]`, { hasText: 'Thiết lập' });
  await setup.focus();
  await page.keyboard.press('Enter');
  await page.waitForTimeout(150);
  const first = await page.evaluate(() => document.activeElement.textContent);
  await page.keyboard.press('ArrowDown');
  const second = await page.evaluate(() => document.activeElement.textContent);
  await page.keyboard.press('ArrowRight');
  const right = await page.evaluate(() => document.activeElement.textContent);
  await page.keyboard.press('Escape');
  await page.waitForTimeout(100);
  log(`1440 ${theme} keyboard: Enter→"${first}", ↓→"${second}", →→"${right}", Esc closed=${!(await panelState(page))} focus="${await page.evaluate(() => document.activeElement.textContent)}"`);

  booksPath ??= await findPath(page, 'Sổ tài chính');
  await page.goto(`${BASE}${booksPath}`, { waitUntil: 'networkidle' });
  await page.waitForSelector(`${column} [data-group-row][data-active]`);
  log(`1440 ${theme} on ${booksPath}, lit rows:`, (await groupRows(page, column)).filter((r) => r.active).map((r) => r.name));
  await moveTo(page, setup, true);
  await page.waitForSelector(panel);
  await page.waitForTimeout(250);
  log(`1440 ${theme} its panel:`, JSON.stringify(await panelState(page)));
  await page.screenshot({ path: `${OUT}1440-${theme}-so-tai-chinh.png` });
  await page.locator(`${panel} a`, { hasText: 'Năm tài chính' }).click();
  await page.waitForTimeout(800);
  log(`1440 ${theme} clicked "Năm tài chính" →`, new URL(page.url()).pathname, 'panel closed:', !(await panelState(page)));

  // System settings.
  await page.goto(`${BASE}/settings`, { waitUntil: 'networkidle' });
  await page.waitForSelector(`${column} [data-group-row]`);
  log(`1440 ${theme} settings group rows:`, (await groupRows(page, column)).map((r) => r.name));
  const technical = page.locator(`${column} [data-group-row]`).last();
  await technical.scrollIntoViewIfNeeded();
  await moveTo(page, technical, true);
  await page.waitForSelector(panel);
  await page.waitForTimeout(250);
  log(`1440 ${theme} settings panel:`, JSON.stringify(await panelState(page)));
  await page.screenshot({ path: `${OUT}1440-${theme}-cai-dat.png` });
  await context.close();

  // Tablet and phone.
  for (const [width, height] of [[1024, 768], [768, 1024], [390, 844]]) {
    const { context, page } = await open(width, height, theme, booksPath);
    const phone = width < 768;
    await page.locator(phone ? '[data-slot="phone-navigation-button"]' : 'header button:has(svg.lucide-panel-left)').first().tap();
    const sheet = '[data-mobile="true"] .app-navigation';
    await page.waitForSelector(`${sheet} [data-group-row]`);
    await page.waitForTimeout(500);
    log(`${width} ${theme} sheet rows:`, await page.$$eval(`${sheet} [data-sidebar="menu-button"]`, (r) => r.map((x) => x.textContent.trim() + (x.hasAttribute('data-active') ? '*' : '')).join(' | ')));
    await page.screenshot({ path: `${OUT}${width}-${theme}-cot.png` });
    await page.locator(`${sheet} [data-group-row]`, { hasText: 'Thiết lập' }).tap();
    await page.waitForSelector(`${sheet} [data-drill-back]`);
    await page.waitForTimeout(500);
    const back = page.locator(`${sheet} [data-drill-back]`);
    const size = await back.boundingBox();
    log(`${width} ${theme} tapped Thiết lập: back="${(await back.textContent()).trim()}" (${Math.round(size.height)}px, ${await back.getAttribute('aria-label')}), links=${await page.locator(`${sheet} a`).count()}, captions=${await page.$$eval(`${sheet} [data-slot="navigation-heading"]`, (h) => h.map((x) => x.textContent).join(','))}, lit=${await page.$$eval(`${sheet} a[aria-current="page"]`, (a) => a.map((x) => x.textContent).join(','))}, panel=${await page.locator(panel).count()}`);
    await page.screenshot({ path: `${OUT}${width}-${theme}-thiet-lap.png` });
    log(`${width} ${theme} page on screen in view, back on top:`, await page.evaluate((sheet) => {
      const row = document.querySelector(`${sheet} a[aria-current="page"]`).getBoundingClientRect();
      const top = document.querySelector(`${sheet} [data-drill-back]`).getBoundingClientRect();
      const view = document.querySelector(sheet).getBoundingClientRect();
      return { row: row.top >= top.bottom && row.bottom <= window.innerHeight, back: Math.round(top.top - view.top) };
    }, sheet));
    await back.tap();
    await page.waitForTimeout(300);
    log(`${width} ${theme} back: group rows=${await page.locator(`${sheet} [data-group-row]`).count()}`);
    await page.locator(`${sheet} [data-group-row]`, { hasText: 'Ngân hàng' }).tap();
    await page.locator(`${sheet} a`, { hasText: 'Nhập sao kê' }).tap();
    await page.waitForTimeout(900);
    log(`${width} ${theme} Ngân hàng → Nhập sao kê:`, new URL(page.url()).pathname, 'sheet closed:', !(await page.locator(sheet).count()));
    log(`${width} ${theme} sideways scroll:`, await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth));
    await context.close();
  }
}

// Time to open: from the click (or the end of the hover delay) to the second frame after it.
for (const rate of !only || only === 'speed' ? [1, 4] : []) {
  const { context, page } = await open(1440, 900, 'light', '/accounting');
  await page.waitForSelector(`${column} [data-group-row]`);
  const cdp = await context.newCDPSession(page);
  await cdp.send('Emulation.setCPUThrottlingRate', { rate });
  await page.waitForTimeout(3000);
  for (const name of ['Thiết lập', 'Ngân hàng']) {
    const clicks = [];
    for (let i = 0; i < 7; i += 1) {
      clicks.push(
        await page.evaluate(
          ([column, name]) =>
            new Promise((resolve) => {
              const row = [...document.querySelectorAll(`${column} [data-group-row]`)].find((r) => r.textContent.trim() === name);
              const t0 = performance.now();
              row.click();
              requestAnimationFrame(() => requestAnimationFrame(() => resolve(performance.now() - t0)));
            }),
          [column, name],
        ),
      );
      await page.waitForTimeout(500);
      await page.keyboard.press('Escape');
      await page.waitForTimeout(700);
    }
    // Hover: from the moment the panel becomes visible's delay (150 ms after the first real move) to its frame.
    const hovers = [];
    for (let i = 0; i < 7; i += 1) {
      await page.mouse.move(1300, 100);
      await page.waitForTimeout(800);
      await page.evaluate(
        ([column, name]) => {
          const row = [...document.querySelectorAll(`${column} [data-group-row]`)].find((r) => r.textContent.trim() === name);
          window.__hover = new Promise((resolve) => {
            let t0;
            setTimeout(() => resolve(-1), 5000);
            row.addEventListener('pointermove', () => (t0 ??= performance.now()), { once: true });
            const seen = new MutationObserver(() => {
              if (!document.querySelector('[data-slot="module-flyout"]')) return;
              seen.disconnect();
              requestAnimationFrame(() => requestAnimationFrame(() => resolve(performance.now() - t0 - 150)));
            });
            seen.observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ['data-slot'] });
          });
        },
        [column, name],
      );
      const box = await page.locator(`${column} [data-group-row]`, { hasText: name }).boundingBox();
      // Several steps, so the pointer has really moved on the row.
      await page.mouse.move(box.x + 64, box.y + box.height / 2, { steps: 4 });
      hovers.push(await page.evaluate(() => window.__hover));
      if (process.env.DEBUG) log('hover', i, hovers.at(-1));
    }
    const median = (list) => Math.round([...list].sort((a, b) => a - b)[3]);
    log(`speed CPU x${rate} "${name}": click ${clicks.map(Math.round).join(',')} median ${median(clicks)} ms; hover after the 150 ms wait ${hovers.map(Math.round).join(',')} median ${median(hovers)} ms`);
  }
  await context.close();
}

log('console errors:', errors.length);
for (const line of [...new Set(errors)]) log('  ', line.slice(0, 300));
await browser.close();
