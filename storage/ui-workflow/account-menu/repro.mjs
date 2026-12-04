// Tái hiện: menu tài khoản tự mở sau khi đóng bản ghi mở từ Hộp thư.  WIDTH=1440 HEIGHT=900 [TOUCH=1] [HOVER=1] node repro.mjs
import fs from 'node:fs';
import { chromium } from '@playwright/test';
const env = Object.fromEntries(fs.readFileSync('/root/.config/erp2-e2e.env', 'utf8').split('\n').filter((l) => l.includes('=')).map((l) => [l.slice(0, l.indexOf('=')), l.slice(l.indexOf('=') + 1).replace(/^["']|["']$/g, '')]));
const base = env.APP_URL ?? 'http://127.0.0.1:13100/main';
const W = Number(process.env.WIDTH ?? 1440), H = Number(process.env.HEIGHT ?? 900), TOUCH = process.env.TOUCH === '1';
const N = Number(process.env.N ?? 4);
const log = (...a) => console.log(`[${W}x${H}${TOUCH ? ' touch' : ''}]`, ...a);
const browser = await chromium.launch();
try {
  const ctx = await browser.newContext({ locale: 'vi-VN', viewport: { width: W, height: H }, hasTouch: TOUCH, isMobile: TOUCH && W < 800 });
  const page = await ctx.newPage();
  await page.goto(`${base}/login`);
  await page.locator('input[name=identifier]').fill(env.E2E_EMAIL);
  await page.locator('input[name=password]').fill(env.E2E_PASSWORD);
  await page.locator('button[type=submit]').click();
  await page.waitForURL((u) => !u.pathname.endsWith('/login'), { timeout: 90000 });
  // Một tin GIẢ (chỉ trong trình duyệt) trỏ tới bản ghi khách hàng thật, như tin nhắc tên.
  const real = await page.evaluate(async () => (await (await fetch('/main/api/notificationInApp/messages?pageSize=50', { credentials: 'include' })).json()).data);
  const mention = real.find((m) => /\/records\/customer\/[^/]+\?comment=/.test(m.target?.path ?? ''));
  const cid = /\/records\/customer\/([^/?]+)/.exec(mention.target.path)[1];
  const fake = { id: 'fake-rec', deliveryId: 'dfr', notificationId: 'nfr', title: 'TIN-GIẢ mở bản ghi', body: 'Tin giả.', createdAt: new Date().toISOString(), target: { type: 'route', path: `/records/customer/${cid}` } };
  await page.route(/\/api\/notificationInApp\/messages(\?|$)/, async (route) => { const response = await route.fetch(); const body = await response.json(); await route.fulfill({ response, json: { ...body, data: [fake, ...(body.data ?? [])] } }); });
  const how = (process.env.CLOSE ?? 'button,esc,back').split(',');
  const res = {};
  for (const mode of how) for (let i = 0; i < N; i++) {
    await page.goto(`${base}/inbox?tab=all`);
    await page.locator('[data-inbox-row]').first().waitFor({ timeout: 60000 });
    await page.waitForTimeout(1200);
    const rows = page.locator('[data-inbox-row]', { hasText: 'TIN-GIẢ' });
    log('rows before', await rows.count(), 'all', await page.locator('[data-inbox-row]').count());
    let opened = false;
    for (let r = 0; r < Math.min(await rows.count(), 60) && !opened; r++) {
      TOUCH ? await rows.nth(r).tap() : await rows.nth(r).click();
      await page.waitForTimeout(900);
      await page.waitForTimeout(800); const btn = page.locator('[role=dialog] [data-action=open-target], [data-action=open-target]').first(); if (TOUCH) log((await page.locator('[role=dialog]').innerText()).replace(/\s+/g,' ').slice(0,200), 'rows', await rows.count(), 'dialogs', await page.locator('[role=dialog]').count(), 'btn', await btn.count());
      if (!new URL(page.url()).pathname.endsWith('/inbox')) opened = true; else if (await btn.count()) { TOUCH ? await btn.tap() : await btn.click(); opened = true; }
    }
    if (!opened) { log('không có hàng nào có nút mở'); break; }
    await page.waitForURL((u) => !u.pathname.endsWith('/inbox'), { timeout: 20000, waitUntil: 'commit' });
    await page.waitForLoadState('networkidle').catch(() => undefined);
    await page.waitForTimeout(900);
    if (process.env.TRACE) {
      const bb = async (sel) => page.evaluate((q) => { const e = document.querySelector(q); const r = e?.getBoundingClientRect(); return r ? [r.x, r.y, r.width, r.height].map(Math.round) : null; }, sel);
      log('avatar box', await bb('[aria-label="Mở trình đơn tài khoản"]'));
      log('close box', await page.evaluate(() => { const b = [...document.querySelectorAll('button')].filter((x) => x.getAttribute('aria-label') === 'Đóng' || /Đóng/.test(x.innerText)).pop(); const r = b?.getBoundingClientRect(); return r ? [r.x, r.y, r.width, r.height].map(Math.round) : null; }));
      await page.evaluate(() => { const t = document.querySelector('[aria-label="Mở trình đơn tài khoản"]'); window.__ev = []; for (const n of ['pointerenter','pointerover','mouseenter','mouseover','pointermove','mousemove','focus','click','keydown']) { document.addEventListener(n, (e) => { const el = e.target; if (el === t || t?.contains(el) || n === 'keydown') window.__ev.push(`${Math.round(performance.now())} ${n} trusted=${e.isTrusted} mv=${e.movementX ?? ''},${e.movementY ?? ''}`); }, true); } new MutationObserver(() => { window.__ev.push(`${Math.round(performance.now())} trigger aria-expanded=${t.getAttribute('aria-expanded')} menus=${document.querySelectorAll('[role=menu]').length}`); }).observe(t, { attributes: true }); });
    }
    if (process.env.TRACE) { log('url', page.url()); log('buttons', JSON.stringify(await page.evaluate(() => [...document.querySelectorAll('[role=dialog] button, [role=dialog] a')].slice(0,12).map((b) => (b.getAttribute('aria-label') || '') + '|' + b.innerText.replace(/\s+/g, ' ').slice(0, 20))))); }
    const menusBefore = await page.locator('[role=menu]').count();
    if (mode === 'button') { const b = page.getByRole('button', { name: 'Đóng' }).last(); TOUCH ? await b.tap() : await b.click(); }
    else if (mode === 'esc') await page.keyboard.press('Escape');
    else await page.goBack();
    await page.waitForTimeout(1500);
    const opened2 = await page.locator('[role=menu]').count();
    const active = await page.evaluate(() => { const a = document.activeElement; return a ? `${a.tagName}${a.getAttribute('aria-label') ? `[${a.getAttribute('aria-label')}]` : ''}${a.getAttribute('data-inbox-row') !== null ? '[row]' : ''}` : null; });
    if (process.env.TRACE) log('events', JSON.stringify(await page.evaluate(() => window.__ev), null, 1));
    (res[mode] ??= []).push(opened2 > 0 ? 1 : 0);
    log(mode, i, 'url', new URL(page.url()).pathname, 'menu trước', menusBefore, 'menu sau', opened2, 'focus', active);
  }
  log('tổng', JSON.stringify(res));
} finally { await browser.close(); }
