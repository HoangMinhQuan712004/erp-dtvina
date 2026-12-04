// Operates the v3 two-column Inbox against the dev account's real messages (inbox.md rules 21 to 23):
//   WIDTH=1440 HEIGHT=900 node check.mjs        (TOUCH=1 for 768 and 390; STEPS=recon prints only the list)
// Every step prints what was done and what was seen; screenshots go beside this file, taken after loading settles.
import fs from 'node:fs';
import { chromium } from '@playwright/test';

const env = Object.fromEntries(
  fs
    .readFileSync('/root/.config/erp2-e2e.env', 'utf8')
    .split('\n')
    .filter((l) => l.includes('='))
    .map((l) => [l.slice(0, l.indexOf('=')), l.slice(l.indexOf('=') + 1).replace(/^["']|["']$/g, '')]),
);
const base = env.APP_URL ?? 'http://127.0.0.1:13100/main';
const WIDTH = Number(process.env.WIDTH ?? 1440);
const HEIGHT = Number(process.env.HEIGHT ?? 900);
const TOUCH = process.env.TOUCH === '1';
const OUT = new URL('./', import.meta.url).pathname;
const tag = `${WIDTH}x${HEIGHT}`;
const say = (step, seen) => console.log(`${step} -> ${seen}`);
const squash = (text) => text.replace(/\s+/g, ' ').trim();

const browser = await chromium.launch();
const shot = async (page, name) => {
  await page.waitForLoadState('networkidle').catch(() => undefined);
  await page.waitForTimeout(400);
  const file = `${OUT}${tag}-${name}.png`;
  await page.screenshot({ path: file });
  return file;
};
const where = (page) => `${new URL(page.url()).pathname}${new URL(page.url()).search}`;
const rowsText = async (page, limit = 14) =>
  (await page.locator('[data-inbox-row]').evaluateAll((nodes, n) => nodes.slice(0, n).map((node) => node.innerText.replace(/\s+/g, ' ').trim()), limit));
const inView = (page, selector) =>
  page.evaluate((sel) => {
    const node = document.querySelector(sel);
    if (!node) return 'row not in DOM';
    const r = node.getBoundingClientRect();
    let parent = node.parentElement;
    while (parent && getComputedStyle(parent).overflowY !== 'auto') parent = parent.parentElement;
    const box = parent?.getBoundingClientRect();
    return box ? (r.top >= box.top - 1 && r.bottom <= box.bottom + 1 ? 'fully in view' : `outside the scroller (row ${Math.round(r.top)}..${Math.round(r.bottom)}, scroller ${Math.round(box.top)}..${Math.round(box.bottom)})`) : 'no scroller';
  }, selector);
try {
  const ctx = await browser.newContext({ locale: 'vi-VN', viewport: { width: WIDTH, height: HEIGHT }, hasTouch: TOUCH, isMobile: TOUCH, acceptDownloads: true });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  await page.goto(`${base}/login`);
  await page.locator('input[name=identifier]').fill(env.E2E_EMAIL);
  await page.locator('input[name=password]').fill(env.E2E_PASSWORD);
  await page.locator('button[type=submit]').click();
  await page.waitForURL((u) => !u.pathname.endsWith('/login'), { timeout: 90000 });
  await page.goto(`${base}/inbox?tab=all`);
  await page.locator('[data-inbox-row]').first().waitFor({ timeout: 60000 });
  say('Open /inbox?tab=all', `${(await rowsText(page, 200)).length} rows drawn; first: ${(await rowsText(page, 3)).join(' | ')}`);
  say('List head', squash(await page.getByTestId('inbox-list-head').innerText().catch(() => '(no wide head)')));
  say('Open screenshot', await shot(page, '01-open'));
  if (process.env.STEPS === 'recon') {
    console.log((await rowsText(page, 40)).join('\n'));
    process.exit(0);
  }
  const wide = WIDTH >= 1024;
  if (wide) {
    // Hover: the buttons show on the hovered row only.
    const first = page.locator('[data-inbox-row]').first();
    const box = await first.boundingBox();
    say('Row height', `${Math.round(box.height)} px; rows fully visible at first paint: ${await page.locator('[data-inbox-row]').evaluateAll((nodes) => nodes.filter((n) => { const r = n.getBoundingClientRect(); return r.top >= 0 && r.bottom <= innerHeight; }).length)}`);
    const visibleActions = async () =>
      page.locator('[data-slot=row-actions]').evaluateAll((nodes) => nodes.filter((n) => getComputedStyle(n).visibility === 'visible').length);
    say('Before hover', `${await visibleActions()} rows show their buttons`);
    await first.hover();
    say('Hover the first row', `${await visibleActions()} row shows buttons: ${await first.locator('[data-slot=row-actions] button, [data-slot=row-actions] a').evaluateAll((nodes) => nodes.map((n) => n.getAttribute('aria-label')))}`);
    say('Hover screenshot', await shot(page, '02-hover'));
    // Merged "N lần" row.
    const merged = page.locator('[data-inbox-row]', { hasText: /\d+ lần/ }).first();
    if (await merged.count()) {
      await merged.click();
      await page.getByTestId('inbox-pane').locator('[data-slot=file-row]').first().waitFor({ timeout: 20000 }).catch(() => undefined);
      say('Click the "N lần" row', `address ${where(page)}; pane: ${squash(await page.getByTestId('inbox-pane').innerText()).slice(0, 300)}`);
      say('Files listed', `${await page.locator('[data-slot=file-row]').count()} file rows, ${await page.locator('[data-action=download-file]:not([disabled])').count()} enabled "Tải" buttons`);
      const [download] = await Promise.all([
        page.waitForEvent('download', { timeout: 30000 }).catch(() => null),
        page.locator('[data-action=download-file]:not([disabled])').first().click(),
      ]);
      say('Press the first file\'s "Tải"', download ? `download started: ${download.suggestedFilename()}` : 'no download event');
      const [latest] = await Promise.all([
        page.waitForEvent('download', { timeout: 30000 }).catch(() => null),
        page.locator('[data-slot=inbox-pane-head] [data-action=download]').click(),
      ]);
      say('Press "Tải tệp mới nhất"', latest ? `download started: ${latest.suggestedFilename()}` : 'no download event');
      say('Merged screenshot', await shot(page, '03-merged'));
    } else say('Click the "N lần" row', 'no merged row in the data');
    // Returned notice.
    const returned = page.locator('[data-inbox-row]', { hasText: /trả lại/i }).first();
    if (await returned.count()) {
      await returned.click();
      await page.locator('[data-slot=result-document]').waitFor({ timeout: 20000 }).catch(() => undefined);
      await page.waitForTimeout(800);
      say('Click a returned notice', `pane: ${squash(await page.getByTestId('inbox-pane').innerText()).slice(0, 420)}`);
      say('Returned screenshot', await shot(page, '04-returned'));
    } else say('Click a returned notice', 'none in the data');
    // Mention.
    const mention = page.locator('[data-inbox-row]', { hasText: /nhắc đến/i }).first();
    if (await mention.count()) {
      await mention.click();
      await page.locator('[data-slot=mention-comment]').first().waitFor({ timeout: 20000 }).catch(() => undefined);
      say('Click a mention', `pane: ${squash(await page.getByTestId('inbox-pane').innerText()).slice(0, 300)}`);
      say('Mention screenshot', await shot(page, '05-mention'));
    }
    // J / K.
    await page.locator('body').click({ position: { x: WIDTH - 10, y: HEIGHT - 10 } });
    for (let n = 0; n < 6; n += 1) await page.keyboard.press('j');
    await page.waitForTimeout(500);
    const sel = '[data-inbox-row][data-selected=true]';
    say('Press J six times', `selected: ${squash(await page.locator(sel).first().innerText())}; ${await inView(page, sel)}; address ${where(page)}`);
    for (let n = 0; n < 3; n += 1) await page.keyboard.press('k');
    await page.waitForTimeout(500);
    say('Press K three times', `selected: ${squash(await page.locator(sel).first().innerText())}; ${await inView(page, sel)}`);
    say('J/K screenshot', await shot(page, '06-jk'));
    // ↗ then close.
    const target = page.locator(sel).first();
    await target.hover();
    const openBtn = target.locator('[data-action=open]');
    if (await openBtn.count()) {
      const label = squash(await target.innerText()).slice(0, 60);
      await openBtn.click();
      await page.waitForTimeout(2500);
      say('Press ↗ on the selected row', `address ${where(page)}`);
      say('Record screenshot', await shot(page, '07-record'));
      await page.keyboard.press('Escape');
      await page.waitForTimeout(2500);
      await page.locator('[data-inbox-row]').first().waitFor({ timeout: 30000 }).catch(() => undefined);
      say('Close the record (Esc)', `address ${where(page)}; selected: ${squash(await page.locator(sel).first().innerText().catch(() => '(none)'))} (was ${label}); ${await inView(page, sel)}`);
      say('Back-from-record screenshot', await shot(page, '08-back'));
    } else say('Press ↗', 'selected row has no record');
    // Old item address.
    const ids = await page.evaluate(async () => {
      const response = await fetch('/main/api/notificationInApp/messages?pageSize=100', { credentials: 'include' });
      return response.ok ? (await response.json()).data?.map((m) => m.id) ?? [] : [];
    });
    if (ids.length > 5) {
      const old = ids[ids.length - 1];
      await page.goto(`${base}/inbox?tab=todo&item=${old}`);
      await page.waitForTimeout(3000);
      say(`Open /inbox?tab=todo&item=<oldest of ${ids.length} loaded>`, `address ${where(page)}; selected: ${squash(await page.locator(sel).first().innerText().catch(() => '(none)'))}; ${await inView(page, sel)}`);
      say('Old-address screenshot', await shot(page, '09-old-item'));
    }
    // X multi-select.
    await page.goto(`${base}/inbox?tab=all`);
    await page.locator('[data-inbox-row]').first().waitFor();
    await page.locator('body').click({ position: { x: WIDTH - 10, y: HEIGHT - 10 } });
    await page.keyboard.press('j');
    await page.keyboard.press('x');
    await page.keyboard.press('j');
    await page.keyboard.press('x');
    await page.waitForTimeout(400);
    say('Press J, X, J, X', `selection bar: ${squash(await page.getByTestId('inbox-selection-bar').innerText().catch(() => '(none)'))}; checkboxes visible on ${await page.locator('[data-slot=row-check]').evaluateAll((n) => n.filter((x) => getComputedStyle(x).opacity === '1').length)} rows`);
    say('Multi-select screenshot', await shot(page, '10-picking'));
    await page.getByRole('button', { name: 'Bỏ chọn' }).click();
    // Shortcuts.
    await page.keyboard.press('?');
    await page.waitForTimeout(400);
    say('Press ?', `dialog: ${squash(await page.getByTestId('inbox-shortcuts').innerText().catch(() => '(none)')).slice(0, 200)}`);
    await page.keyboard.press('Escape');
    // Read all.
    // Make one message unread through its pane button, then read everything with the icon button.
    const row = page.locator('[data-inbox-row]', { hasText: /nhắc đến/i }).first();
    await row.click();
    await page.getByRole('button', { name: 'Đánh dấu chưa đọc' }).click();
    await page.waitForTimeout(1500);
    const unreadBefore = await page.locator('[data-inbox-row][data-unread=true]').count();
    say('Press "Đánh dấu chưa đọc" in the pane', `unread rows now ${unreadBefore}; the row's dot: ${await row.locator('[data-slot=unread-dot]').evaluate((n) => getComputedStyle(n).backgroundColor)}`);
    say('Unread screenshot', await shot(page, '11-unread'));
    await page.getByRole('button', { name: 'Đọc hết' }).click();
    await page.waitForTimeout(2500);
    say('Press the "Đọc hết" icon button', `unread rows ${unreadBefore} -> ${await page.locator('[data-inbox-row][data-unread=true]').count()}`);
  } else {
    // Narrow layouts keep the drawer: open a row and say what shows.
    const first = page.locator('[data-inbox-row]').first();
    await first.locator('[data-slot=row-link], [data-slot=row-select]').first().click();
    await page.waitForTimeout(2500);
    say('Tap the first row', `address ${where(page)}`);
    say('Narrow screenshot', await shot(page, '02-tap'));
  }
  say('Console errors', errors.length ? errors.slice(0, 5).join(' || ') : 'none');
} finally {
  await browser.close();
}
