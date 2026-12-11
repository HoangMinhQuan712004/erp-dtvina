// Mở 5 Tổng quan ở 4 khổ, sáng và tối; bấm một ô; kiểm người chỉ xem báo cáo.
import { createRequire } from 'module';
import fs from 'fs';
const require = createRequire('/root/jobs/erp2/package.json');
const { chromium } = require('@playwright/test');
const base = process.env.BASE ?? 'http://127.0.0.1:13180/main';
const S = process.env.REPORT_USER_DIR ?? '.'; // thư mục chứa report-user.json {username,password}
const out = '/root/jobs/erp2/storage/ui-workflow/tong-quan-not/';
fs.mkdirSync(out, { recursive: true });
const env = Object.fromEntries(fs.readFileSync('/root/.config/erp2-e2e.env','utf8').split('\n').filter(l=>l.includes('=')).map(l=>{const i=l.indexOf('=');return [l.slice(0,i).replace(/^export /,'').trim(),l.slice(i+1).trim().replace(/^['"]|['"]$/g,'')];}));
const reportUser = JSON.parse(fs.readFileSync(S+'/report-user.json','utf8'));
const browser = await chromium.launch();
async function signIn(username, password) {
  const c = await browser.newContext();
  const r = await c.request.post(base+'/api/auth/sign-in/username',{data:{username,password},headers:{origin:new URL(base).origin}});
  console.log('login', r.status());
  const state = await c.storageState();
  await c.close();
  return state;
}
const modules = ['accounting','purchasing','sales','stock','fixed-assets'];
const widths = [1440,1024,768,390];
const errors = [];
async function open(state, width, scheme) {
  const context = await browser.newContext({ storageState: state, viewport:{width, height: width < 500 ? 844 : 900}, colorScheme: scheme, locale:'vi-VN', serviceWorkers:'block', hasTouch: width < 900, isMobile: width < 500 });
  const page = await context.newPage();
  page.on('console', m => { if (['error','warning'].includes(m.type())) errors.push(`${width} ${scheme} ${page.url().replace(base,'')} ${m.text().slice(0,200)} ${m.location().url.replace(base,'')}`); });
  page.on('pageerror', e => errors.push(`${width} ${scheme} pageerror ${e.message.slice(0,200)}`));
  return { context, page };
}
const admin = await signIn(env.E2E_EMAIL, env.E2E_PASSWORD);
if (!process.env.ONLY_REPORT) for (const width of widths) for (const scheme of ['light','dark']) {
  const { context, page } = await open(admin, width, scheme);
  for (const m of modules) {
    await page.goto(`${base}/${m}`, { waitUntil:'networkidle' });
    await page.waitForSelector('[data-slot=module-home]');
    await page.waitForTimeout(300);
    const info = await page.evaluate(() => {
      const box = (s) => document.querySelector(s)?.getBoundingClientRect();
      const lanes = [...document.querySelectorAll('[data-slot=process-lane]')];
      const process = box('[data-slot=module-home-process]');
      const side = ['[data-slot=module-home-attention]','[data-slot=catalog-home-recent]'].map(box).filter(Boolean);
      const cut = [...document.querySelectorAll('[data-slot=process-lane] a > span:last-child')].filter(e => e.scrollHeight > e.clientHeight + 1).map(e => e.textContent);
      return {
        overflow: document.documentElement.scrollWidth - innerWidth,
        lanes: lanes.map(l => `${l.getAttribute('aria-label')}:${l.querySelectorAll('a').length}`),
        processHeight: process && Math.round(process.height),
        sideHeight: side.length ? Math.round(Math.max(...side.map(b=>b.bottom)) - Math.min(...side.map(b=>b.top))) : 0,
        cut,
      };
    });
    console.log(width, scheme, m, JSON.stringify(info));
    await page.screenshot({ path: `${out}${width}-${scheme}-${m}.png`, fullPage: true });
  }
  // Bấm một ô trên sơ đồ Tài sản.
  const step = page.locator('[data-slot=process-lane] a').first();
  const name = await step.getAttribute('aria-label');
  if (width < 900) await step.tap(); else await step.click();
  await page.waitForLoadState('networkidle');
  console.log(width, scheme, 'bấm ô', name, '->', page.url().replace(base,''), (await page.locator('h1').first().textContent())?.trim());
  await context.close();
}
const state = await signIn(reportUser.username, reportUser.password);
for (const width of widths) for (const scheme of ['light','dark']) {
  const { context, page } = await open(state, width, scheme);
  await page.goto(`${base}/accounting`, { waitUntil:'networkidle' });
  await page.waitForSelector('[data-slot=empty], [data-slot=module-home]');
  await page.waitForTimeout(300);
  const text = (await page.locator('main').first().innerText()).replace(/\s+/g,' ').slice(0,300);
  console.log(width, scheme, 'báo cáo:', text);
  await page.screenshot({ path: `${out}${width}-${scheme}-chi-bao-cao.png`, fullPage: true });
  const button = page.locator('main').getByRole('link', { name: 'Tất cả báo cáo' }).or(page.locator('main').getByRole('button', { name: 'Tất cả báo cáo' }));
  if (await button.count()) {
    if (width < 900) await button.first().tap(); else await button.first().click();
    await page.waitForURL('**/reports**');
    await page.waitForLoadState('networkidle');
    console.log(width, scheme, 'bấm nút ->', page.url().replace(base,''), 'số link báo cáo', await page.locator('[data-slot=entry-card] a').count());
    if (width === 1440 && scheme === 'light') await page.screenshot({ path: `${out}1440-light-chi-bao-cao-sau-khi-bam.png` });
  } else console.log(width, scheme, 'KHÔNG có nút');
  await context.close();
}
console.log('lỗi console:', errors.length);
for (const e of [...new Set(errors)].slice(0,30)) console.log(e);
await browser.close();
