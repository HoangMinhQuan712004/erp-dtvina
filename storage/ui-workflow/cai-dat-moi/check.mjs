// Check of the new System settings column and page (.agents/rules/shell.md, "System settings: the column and the page")
// against a throwaway instance: `pnpm nocobase screenshot --serve`, then
// SESSION=<its Session file> flock /tmp/erp2-heavy.lock node storage/ui-workflow/cai-dat-moi/check.mjs
import { readFileSync } from 'node:fs';
import { chromium } from '@playwright/test';

const session = JSON.parse(readFileSync(process.env.SESSION, 'utf8'));
const BASE = session.url.replace(/\/$/u, '');
const OUT = new URL('.', import.meta.url).pathname;
const only = process.env.ONLY;
const browser = await chromium.launch();
const errors = [];
const log = (...parts) => console.log(...parts);

async function open(width, height, theme, path, account = session) {
  const context = await browser.newContext({
    viewport: { width, height },
    colorScheme: theme,
    locale: 'vi-VN',
    ...(width < 1280 ? { hasTouch: true, isMobile: width < 768 } : {}),
  });
  const reply = await context.request.post(`${BASE}/api/auth/sign-in/email`, {
    data: { email: account.email, password: account.password },
    headers: { origin: new URL(BASE).origin },
  });
  if (!reply.ok()) throw new Error(`sign-in ${reply.status()}`);
  for (const [key, value] of [
    ['i18n.locale', 'vi-VN'],
    ['theme.mode', theme],
  ])
    await context.request.put(`${BASE}/api/users/me/preferences/${key}`, {
      data: { value },
      headers: { origin: new URL(BASE).origin },
    });
  const page = await context.newPage();
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(`${width} ${theme}: ${m.text()}`);
  });
  page.on('pageerror', (e) => errors.push(`${width} ${theme}: ${e.message}`));
  await page.goto(`${BASE}${path}`, {
    waitUntil: 'networkidle',
    timeout: 180000,
  });
  return { context, page };
}
const shot = (page, name) => page.screenshot({ path: `${OUT}${name}.png` });
const column = '[data-slot="app-module-sidebar"]';
const panel = '[data-slot="module-flyout"]';
const wait = (page, ms = 400) => page.waitForTimeout(ms);
const rows = (page, scope) =>
  page.$$eval(`${scope} a, ${scope} button[data-group-row]`, (list) =>
    list.map(
      (r) =>
        r.textContent.trim() +
        (r.hasAttribute('data-active') || r.getAttribute('aria-current') === 'page'
          ? ' [*]'
          : ''),
    ),
  );
/** The page scrolls inside `main > div`: how far it is taller than it shows. */
const overflow = (page) =>
  page.evaluate(() => {
    const box = document.querySelector('main > div');
    return {
      down: box.scrollHeight - box.clientHeight,
      side: document.documentElement.scrollWidth - window.innerWidth,
    };
  });
const header = (page) =>
  page.locator('header').first().innerText().then((t) => t.replace(/\n+/g, ' > '));

async function search(page, word, name) {
  const box = page.getByRole('searchbox');
  await box.fill(word);
  await wait(page);
  const found = await page
    .locator('main ul[aria-label] a')
    .evaluateAll((list) => list.map((a) => a.innerText.replace('\n', ' / ')));
  log(`  tìm "${word}": ${found.length} dòng:`, found.slice(0, 8).join(' | '));
  if (!found.length)
    log('   ', await page.locator('main [role=status]').first().innerText());
  if (name) await shot(page, name);
}

async function desktop() {
  const { page, context } = await open(1440, 900, 'light', '/settings');
  log('1440 /settings', await overflow(page));
  log(' cột:', (await rows(page, column)).join(' | '));
  await shot(page, '1440-trang');
  // Hover each group row of the column.
  for (const [index, row] of (
    await page.locator(`${column} [data-group-row]`).all()
  ).entries()) {
    const box = await row.boundingBox();
    await page.mouse.move(box.x + 20, box.y + box.height / 2, { steps: 4 });
    await page.mouse.move(box.x + 40, box.y + box.height / 2, { steps: 4 });
    await page.locator(panel).waitFor({ state: 'visible' });
    await wait(page, 250);
    log(' bảng con:', (await rows(page, panel)).join(' | '));
    await shot(page, `1440-bang-con-${index + 1}`);
  }
  await page.mouse.move(900, 500);
  await wait(page, 600);
  // Keyboard: Enter opens and enters the panel, Escape returns.
  const first = page.locator(`${column} [data-group-row]`).first();
  await first.focus();
  await page.keyboard.press('Enter');
  await wait(page);
  await page.keyboard.press('ArrowDown');
  log(
    ' bàn phím, đang đứng ở:',
    await page.evaluate(() => document.activeElement.textContent),
  );
  await shot(page, '1440-ban-phim');
  await page.keyboard.press('Escape');
  await wait(page);
  log(
    ' sau Escape:',
    await page.evaluate(() => document.activeElement.textContent),
  );
  // "/" and the search.
  await page.locator('main h1').click();
  await page.keyboard.press('/');
  log(
    ' "/" đưa vào ô:',
    await page.evaluate(() => document.activeElement.getAttribute('role')),
  );
  await search(page, 'thue', '1440-tim-thue');
  await search(page, 'mau in', '1440-tim-mau-in');
  await search(page, 'nhat ky', '1440-tim-nhat-ky');
  await search(page, 'xyzabc', '1440-tim-khong-co');
  await page.keyboard.press('Escape');
  // Company from System settings.
  await page.locator(`${column} a`, { hasText: 'Công ty' }).click();
  await page.waitForLoadState('networkidle');
  await wait(page, 1500);
  log(' Công ty từ Cài đặt:', await header(page));
  log('  cột:', (await rows(page, column)).join(' | '));
  await shot(page, '1440-cong-ty-tu-cai-dat');
  const tab = page.locator('main').getByText('Tỷ giá', { exact: true }).first();
  if (await tab.count()) {
    await tab.click();
    await wait(page, 1500);
    log(' sang thẻ Tỷ giá:', await header(page));
  }
  // Company from Kế toán.
  await page.locator('.app-rail a[aria-label="Kế toán"]').click();
  await page.waitForLoadState('networkidle');
  await page.mouse.move(900, 500);
  await wait(page, 600);
  await page.locator(`${column} [data-group-row]`, { hasText: 'Thiết lập' }).click();
  await wait(page);
  await page.locator(`${panel} a`, { hasText: 'Thiết lập kế toán' }).click();
  await page.waitForLoadState('networkidle');
  await wait(page, 1200);
  log(' Thiết lập kế toán:', page.url(), await header(page));
  await shot(page, '1440-thiet-lap-ke-toan');
  await page.locator('main').getByText('Công ty', { exact: true }).first().click();
  await wait(page, 1500);
  log(' Công ty từ Kế toán:', await header(page));
  await shot(page, '1440-cong-ty-tu-ke-toan');
  // The rail's panel of System settings, from another page.
  await page.goto(`${BASE}/`, { waitUntil: 'networkidle' });
  const gear = page.locator('.app-rail a[aria-label="Cài đặt hệ thống"]');
  const box = await gear.boundingBox();
  await page.mouse.move(box.x + 10, box.y + 10, { steps: 4 });
  await page.mouse.move(box.x + 20, box.y + 20, { steps: 4 });
  await page.locator(panel).waitFor({ state: 'visible' });
  await wait(page, 250);
  log(' bảng của bánh răng:', (await rows(page, panel)).join(' | '));
  await shot(page, '1440-bang-banh-rang');
  // A page of a group is marked in the column and in its panel.
  await page.goto(`${BASE}/settings/numbering`, { waitUntil: 'networkidle' });
  await wait(page, 800);
  log(' ở Đánh số, cột:', (await rows(page, column)).join(' | '));
  await shot(page, '1440-trang-con');
  await context.close();
}

async function narrow(width, height, theme = 'light') {
  const { page, context } = await open(width, height, theme, '/settings');
  const tag = `${width}${theme === 'dark' ? '-toi' : ''}`;
  log(tag, '/settings', await overflow(page));
  log(
    ' ô tìm tự chiếm con trỏ:',
    await page.evaluate(() => document.activeElement.getAttribute('role') === 'searchbox'),
  );
  await shot(page, `${tag}-trang`);
  const small = await page.evaluate(() =>
    [...document.querySelectorAll('main a, main input')]
      .map((e) => ({ t: e.textContent, h: e.getBoundingClientRect().height }))
      .filter((e) => e.h && e.h < 43),
  );
  log(' vùng chạm dưới 44px:', JSON.stringify(small));
  await search(page, 'thue', `${tag}-tim-thue`);
  await page.getByRole('searchbox').fill('');
  // The drawer or the phone's sheet.
  await page
    .locator(
      width < 768 ? '[data-slot="phone-navigation-button"]' : 'header button[aria-expanded]',
    )
    .first()
    .click();
  const sheet = '[role="dialog"]';
  await page.locator(sheet).waitFor();
  await wait(page, 600);
  log(' ngăn menu:', (await rows(page, sheet)).join(' | '));
  await shot(page, `${tag}-menu`);
  await page.locator(`${sheet} [data-group-row]`, { hasText: 'Kỹ thuật' }).click();
  await wait(page);
  log(' trong Kỹ thuật:', (await rows(page, sheet)).join(' | '));
  await shot(page, `${tag}-menu-ky-thuat`);
  await page.locator(`${sheet} [data-drill-back]`).click();
  await page.locator(`${sheet} [data-group-row]`, { hasText: 'Chứng từ' }).click();
  await wait(page);
  await shot(page, `${tag}-menu-chung-tu`);
  await page.locator(`${sheet} [data-drill-back]`).click();
  await page.locator(`${sheet} a`, { hasText: /^Công ty$/ }).click();
  await page.waitForLoadState('networkidle');
  await wait(page, 1500);
  log(' Công ty từ menu Cài đặt:', await header(page), await overflow(page));
  await shot(page, `${tag}-cong-ty`);
  await context.close();
}

if (!only || only === 'desktop') await desktop();
if (!only || only === 'narrow') {
  await narrow(1024, 768);
  await narrow(768, 1024);
  await narrow(390, 844);
}
if (!only || only === 'dark') {
  const { page, context } = await open(1440, 900, 'dark', '/settings');
  await wait(page, 1000);
  await shot(page, '1440-toi-trang');
  await context.close();
}
// Accounts with few permissions: LIMITED is a folder holding itquyen.json and ketoan.json (url, email, password).
if (only === 'limited')
  for (const name of ['itquyen', 'ketoan']) {
    const account = JSON.parse(
      readFileSync(`${process.env.LIMITED}/${name}.json`, 'utf8'),
    );
    const { page, context } = await open(1440, 900, 'light', '/settings', account);
    await wait(page, 1500);
    log(name, 'cột:', (await rows(page, column)).join(' | '));
    log(' trang:', (await rows(page, 'main')).join(' | '));
    await shot(page, `1440-it-quyen-${name}`);
    if (name === 'ketoan') {
      // The accounting settings are reached through Kế toán.
      await page.locator('.app-rail a[aria-label="Kế toán"]').click();
      await page.waitForLoadState('networkidle');
      await page.mouse.move(900, 500);
      await wait(page, 800);
      log(' cột Kế toán:', (await rows(page, column)).join(' | '));
      await page.locator(`${column} a`, { hasText: 'Thiết lập kế toán' }).click();
      await wait(page, 1500);
      log(' mở được:', await header(page));
      await shot(page, '1440-it-quyen-ketoan-thiet-lap');
    }
    await context.close();
  }
log('lỗi trình duyệt:', errors.length ? errors : 'không');
await browser.close();
