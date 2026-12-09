// Quét staging sau khi đổi tên sang Superbase: mở từng trang, bấm các nút chính, liệt kê chữ "noco" người dùng đọc được
// (văn bản, aria-label, placeholder, title, alt, tiêu đề tab) và chụp ảnh 1440 sáng.
//   node storage/ui-workflow/rebrand/after-scan.mjs <vi-VN|en-US>
// Cần /root/.config/erp2-e2e.env; chạy dưới `flock /tmp/erp2-heavy.lock`, một trình duyệt mỗi lúc.
import { chromium } from '@playwright/test';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';

const locale = process.argv[2] ?? 'vi-VN';
const tag = locale.slice(0, 2);
const OUT = new URL('.', import.meta.url).pathname;
mkdirSync(OUT, { recursive: true });
const env = Object.fromEntries(
  readFileSync('/root/.config/erp2-e2e.env', 'utf8')
    .split('\n')
    .filter((l) => l.includes('='))
    .map((l) => [l.slice(0, l.indexOf('=')), l.slice(l.indexOf('=') + 1).trim()]),
);
const base = 'https://erpc.superbai.io/main';
const origin = 'https://erpc.superbai.io';

const read = () =>
  document.evaluate && (() => {
    const re = /noco/i;
    const found = [];
    const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    for (let n; (n = w.nextNode()); ) {
      if (re.test(n.nodeValue) && !['SCRIPT', 'STYLE'].includes(n.parentElement?.tagName)) found.push('text: ' + n.nodeValue.trim().slice(0, 140));
    }
    for (const el of document.querySelectorAll('[aria-label],[placeholder],[title],[alt]'))
      for (const a of ['aria-label', 'placeholder', 'title', 'alt']) {
        const v = el.getAttribute(a);
        if (v && re.test(v)) found.push(a + ': ' + v.slice(0, 140));
      }
    if (re.test(document.title)) found.push('TAB TITLE: ' + document.title);
    return found;
  })();

const results = [];
const browser = await chromium.launch();
async function session(signedIn) {
  const ctx = await browser.newContext({ locale, viewport: { width: 1440, height: 900 }, colorScheme: 'light' });
  const page = await ctx.newPage();
  await page.addInitScript((loc) => {
    try { localStorage.setItem('nocobase.locale:/main/', loc); } catch { /* storage unavailable */ }
  }, locale);
  if (signedIn) {
    const r = await page.request.post(`${base}/api/auth/sign-in/username`, {
      data: { username: env.E2E_EMAIL, password: env.E2E_PASSWORD },
      headers: { origin },
    });
    if (r.status() !== 200) throw new Error('sign-in ' + r.status());
    await page.route('**/api/users/me/preferences?*', async (route) => {
      if (route.request().method() !== 'GET') return route.continue();
      const res = await route.fetch();
      const body = await res.json().catch(() => ({}));
      await route.fulfill({ response: res, json: { ...body, data: { ...(body.data ?? {}), 'i18n.locale': locale } } });
    });
  }
  return { ctx, page };
}

async function visit(page, name, path, actions) {
  try {
    await page.goto(base + path, { waitUntil: 'domcontentloaded' });
    await page.waitForTimeout(2500);
    const run = async (label) => {
      const found = await page.evaluate(read);
      const title = await page.title();
      await page.screenshot({ path: `${OUT}${tag}-${name}${label}.png` });
      results.push({ page: name + label, url: page.url().replace(origin, ''), title, found });
    };
    await run('');
    for (const [label, fn] of actions ?? []) {
      try {
        await fn(page);
        await page.waitForTimeout(1200);
        await run('-' + label);
      } catch (e) {
        results.push({ page: name + '-' + label, error: e.message.slice(0, 100) });
      }
    }
  } catch (e) {
    results.push({ page: name, error: e.message.slice(0, 100) });
  }
}

// --- signed out ---
{
  const { ctx, page } = await session(false);
  await visit(page, 'login', '/login');
  await visit(page, 'forgot-password', '/forgot-password');
  await visit(page, '404', '/khong-co-trang-nay');
  await ctx.close();
}
// --- signed in ---
{
  const { ctx, page } = await session(true);
  const tabs = (p) => p.getByRole('tab');
  await visit(page, 'home', '');
  await visit(page, 'me', '/me');
  // Every page of the System settings sidebar (links found on the overview), with its tabs.
  await page.goto(base + '/settings');
  await page.waitForTimeout(2500);
  const links = [...new Set(await page.$$eval('a[href*="/main/settings"]', (as) => as.map((a) => a.getAttribute('href').replace('/main', ''))))];
  console.log('settings links:', links.length);
  for (const href of links) {
    const name = 's' + href.replace(/[^a-z0-9]+/gi, '-');
    await visit(page, name, href);
    const count = await tabs(page).count();
    for (let i = 1; i < Math.min(count, 8); i++) {
      try {
        await tabs(page).nth(i).click();
        await page.waitForTimeout(1000);
        const found = await page.evaluate(read);
        await page.screenshot({ path: `${OUT}${tag}-${name}-tab${i}.png` });
        results.push({ page: `${href} tab ${i}`, found });
      } catch (e) { results.push({ page: `${href} tab ${i}`, error: e.message.slice(0, 80) }); }
    }
  }
  // Add-runtime dialog.
  const runnerLink = links.find((h) => /runtimes|runner/i.test(h));
  if (runnerLink) {
    await page.goto(base + runnerLink);
    await page.waitForTimeout(2500);
    for (const label of [/Thêm|Add|Connect|Kết nối/i]) {
      try {
        await page.getByRole('button', { name: label }).first().click({ timeout: 8000 });
        await page.waitForTimeout(1500);
        results.push({ page: 'runner-add-dialog', found: await page.evaluate(read) });
        await page.screenshot({ path: `${OUT}${tag}-runner-add-dialog.png` });
        await page.keyboard.press('Escape');
      } catch (e) { results.push({ page: 'runner-add-dialog', error: e.message.slice(0, 80) }); }
    }
  }
  // Account menu.
  await page.goto(base + '/');
  await page.waitForTimeout(2000);
  try {
    await page.locator('header button').last().click();
    await page.waitForTimeout(800);
    results.push({ page: 'account-menu', found: await page.evaluate(read) });
    await page.screenshot({ path: `${OUT}${tag}-account-menu.png` });
  } catch (e) { results.push({ page: 'account-menu', error: e.message.slice(0, 80) }); }
  // Chat panel: the assistant button sits left of the avatar.
  await page.goto(base + '/');
  await page.waitForTimeout(2000);
  try {
    const buttons = page.locator('header button');
    const n = await buttons.count();
    await buttons.nth(n - 2).click({ timeout: 8000 });
    await page.waitForTimeout(2000);
    results.push({ page: 'chat-open', found: await page.evaluate(read) });
    await page.screenshot({ path: `${OUT}${tag}-chat-open.png` });
    try {
      await page.getByRole('button', { name: /Agent/ }).last().click({ timeout: 6000 });
      await page.waitForTimeout(1200);
      results.push({ page: 'chat-agent-picker', found: await page.evaluate(read) });
      await page.screenshot({ path: `${OUT}${tag}-chat-agent-picker.png` });
      const option = page.getByRole('option').first();
      if (await option.count()) {
        await option.click();
        await page.waitForTimeout(1200);
        results.push({ page: 'chat-agent-chosen', found: await page.evaluate(read) });
        await page.screenshot({ path: `${OUT}${tag}-chat-agent-chosen.png` });
      }
    } catch (e) { results.push({ page: 'chat-agent-picker', error: e.message.slice(0, 80) }); }
  } catch (e) { results.push({ page: 'chat-open', error: e.message.slice(0, 80) }); }
  await ctx.close();
}
await browser.close();
writeFileSync(`${OUT}${tag}-scan.json`, JSON.stringify(results, null, 1));
for (const r of results) console.log(r.page, '|', r.title ?? '', '|', r.error ?? (r.found.length ? r.found.join(' // ') : 'sạch'));
