// Leak scan (copy of scan-vi.mjs): walks the app in en-US / zh-CN and lists every Vietnamese word the person can read.
// Default records are data named in the install language, so they show up here as data (see .agents/rules/i18n-vi.md).
// Playwright scan: walks the running app in one language and lists every English word the person can read.
// It signs in with the test account, crawls the internal links from the home page and the known settings pages,
// and on each page opens the tabs, the "new / filter / export / print" buttons, the ⋯ menus and their dialogs
// (never confirms anything). Output: /tmp/erp2-tiengviet/scan-<label>.json
//
//   node scripts/i18n/scan-vi.mjs <label> [--locale vi-VN] [--max 160] [--width 1440] [--shots dir]
//
// Needs: the dev server up, /root/.config/erp2-e2e.env (APP_URL, E2E_EMAIL, E2E_PASSWORD). Heavy: run under
// `flock /tmp/erp2-heavy.lock`, one browser at a time.
import { chromium } from '@playwright/test';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
// Vietnamese-only letters (not shared with French or Spanish): đ and the horn / hook / dot-below vowels.
const VI = /[đĐơƠưƯạảấầẩẫậắằẳẵặẹẻẽếềểễệỉịọỏốồổỗộớờởỡợụủứừửữựỳỵỷỹ]/u;
const englishWordsOf = (t) => (VI.test(t) ? t.match(/\S*[đĐơƠưƯạảấầẩẫậắằẳẵặẹẻẽếềểễệỉịọỏốồổỗộớờởỡợụủứừửữựỳỵỷỹ]\S*/gu) ?? [] : []);

const args = process.argv.slice(2);
const label = args[0] ?? 'run';
const opt = (name, fallback) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 ? args[i + 1] : fallback;
};
const locale = opt('locale', 'vi-VN');
const MAX = Number(opt('max', '160'));
const width = Number(opt('width', '1440'));
const shots = opt('shots', '');
const OUT = '/tmp/erp2-tiengviet';
mkdirSync(OUT, { recursive: true });
if (shots) mkdirSync(shots, { recursive: true });

const env = Object.fromEntries(
  readFileSync('/root/.config/erp2-e2e.env', 'utf8')
    .split('\n')
    .filter((l) => l.includes('='))
    .map((l) => [l.slice(0, l.indexOf('=')), l.slice(l.indexOf('=') + 1).trim()]),
);
const base = env.APP_URL.replace(/\/$/, '');
const prefix = new URL(base).pathname.replace(/\/$/, '');

// Addresses, ids, codes with digits and initials are data, not copy.
const cleaned = (t) =>
  t
    .replace(/\S+@\S+/g, ' ')
    .replace(/\S*[\d_#/\\]\S*/g, ' ')
    .replace(/https?:\S+/g, ' ');

const seeds = [
  '', '/inbox', '/settings', '/settings/users', '/settings/organization', '/settings/permissions',
  '/settings/numbering', '/settings/audit/events', '/settings/background-jobs', '/settings/database-explorer',
  '/settings/notifications/channels', '/settings/notifications/templates', '/settings/notifications/types',
  '/settings/notifications/history', '/settings/print/templates', '/settings/print/tags', '/settings/print/settings',
  '/settings/print/log', '/settings/process/definitions', '/settings/process/flows', '/settings/process/runs',
  '/settings/process/delegations', '/settings/general/system', '/settings/general/selling',
  '/settings/general/buying', '/settings/general/stock', '/settings/accounting/company',
  '/settings/accounting/chart', '/settings/accounting/closing', '/settings/accounting/settings',
  '/settings/accounting/exchange-rates', '/settings/accounting/auto-email', '/settings/excel',
  '/accounting', '/sales', '/stock', '/purchasing', '/todos', '/search', '/excel', '/account/push-devices',
];

const norm = (u) =>
  u
    .replace(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi, ':id')
    .replace(/\/\d+(?=\/|$|\?)/g, '/:n')
    .replace(/\?.*$/, '');

const findings = [];
const visited = [];
const perPattern = new Map();

const browser = await chromium.launch();
const ctx = await browser.newContext({ locale, viewport: { width, height: 900 } });
const page = await ctx.newPage();
const r = await page.request.post(`${base}/api/auth/sign-in/username`, {
  data: { username: env.E2E_EMAIL, password: env.E2E_PASSWORD },
  headers: { origin: new URL(base).origin },
});
if (r.status() !== 200) throw new Error(`sign-in ${r.status()}`);
// The signed-in user's saved language wins over the browser's, so answer its read with the language under test: the saved
// preference of the test account (shared with other runs) is never changed.
await page.route('**/api/users/me/preferences?*', async (route) => {
  if (route.request().method() !== 'GET') return route.continue();
  const res = await route.fetch();
  const body = await res.json().catch(() => ({}));
  await route.fulfill({ response: res, json: { ...body, data: { ...(body.data ?? {}), 'i18n.locale': locale } } });
});
await page.addInitScript((loc) => {
  try {
    localStorage.setItem('nocobase.locale:/main/', loc);
  } catch {
    // Storage is unavailable: the page keeps its own language.
  }
}, locale);

async function collect(where, route) {
  let items;
  for (let attempt = 0; attempt < 2 && !items; attempt++) {
    items = await page.evaluate(() => {
    const out = [];
    const push = (kind, text) => {
      const t = String(text ?? '').replace(/\s+/g, ' ').trim();
      if (t && /\p{L}/u.test(t)) out.push({ kind, text: t });
    };
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    for (let n = walker.nextNode(); n; n = walker.nextNode()) {
      const el = n.parentElement;
      if (!el || /^(SCRIPT|STYLE|NOSCRIPT)$/.test(el.tagName)) continue;
      const cs = getComputedStyle(el);
      if (cs.display === 'none' || cs.visibility === 'hidden') continue;
      push('text', n.nodeValue);
    }
    for (const el of document.querySelectorAll('[placeholder],[title],[aria-label],img[alt]')) {
      for (const a of ['placeholder', 'title', 'aria-label', 'alt']) if (el.hasAttribute(a)) push(a, el.getAttribute(a));
    }
    return out;
    }).catch(async () => {
      await settle();
      return undefined;
    });
  }
  if (!items) return;
  const seen = new Set();
  for (const it of items) {
    const key = `${it.kind}|${it.text}`;
    if (seen.has(key)) continue;
    seen.add(key);
    const words = englishWordsOf(cleaned(it.text));
    if (words.length) findings.push({ route, where, kind: it.kind, text: it.text.slice(0, 200), words });
  }
}

async function settle() {
  await page.waitForLoadState('networkidle', { timeout: 8000 }).catch(() => {});
  await page.waitForTimeout(600);
}

async function overlays(route) {
  // Tabs
  const tabs = page.locator('main [role=tab]:visible');
  const nt = Math.min(await tabs.count(), 14);
  for (let i = 0; i < nt; i++) {
    const tab = tabs.nth(i);
    const name = ((await tab.innerText().catch(() => '')) || '').trim().slice(0, 30);
    await tab.click({ timeout: 2000 }).catch(() => {});
    await settle();
    await collect(`tab:${name}`, route);
  }
  // Non-mutating openers: new / add / filter / export / print / import and the ⋯ menus
  const opener = /^(Create|New|Add|Filter|Export|Print|Import|Columns|Sort|Actions|新建|添加|新增|筛选|导出|打印|导入|列|排序|操作|Tạo|Thêm|Mới|Lọc|Bộ lọc|Xuất|Nhập|In|Cột|Sắp xếp|Hành động|Thao tác|Khác|Thêm thao tác)/i;
  const btns = page.locator('main button:visible, main [role=button]:visible');
  const nb = Math.min(await btns.count(), 40);
  const done = new Set();
  for (let i = 0; i < nb; i++) {
    const b = btns.nth(i);
    const text = ((await b.innerText().catch(() => '')) || '').trim();
    const aria = (await b.getAttribute('aria-label').catch(() => '')) || '';
    const name = text || aria;
    if (done.has(name) || done.size >= 8) continue;
    if (!(opener.test(name) || /thao tác|actions|操作|⋯|\.\.\.|more/i.test(aria) || (!text && /menu|tùy chọn/i.test(aria)))) continue;
    done.add(name);
    const url0 = page.url();
    await b.click({ timeout: 2000 }).catch(() => {});
    await settle();
    if (page.url() !== url0) {
      await collect(`nav:${name}`, route);
      await page.goBack({ waitUntil: 'networkidle' }).catch(() => {});
      await settle();
      continue;
    }
    await collect(`open:${name}`, route);
    // menu items that open a dialog (never confirmed)
    const items = page.locator('[role=menuitem]:visible');
    const ni = Math.min(await items.count(), 12);
    for (let j = 0; j < ni; j++) {
      const it = page.locator('[role=menuitem]:visible').nth(j);
      const itext = ((await it.innerText().catch(() => '')) || '').trim();
      if (!/^(In|Xuất|Duyệt|Huỷ|Sửa đổi|Lặp|Gán|Chia sẻ|Tạo|Thêm|Nhập|Gửi|Đóng|Tạm|Mở)/i.test(itext)) continue;
      const u1 = page.url();
      await it.click({ timeout: 2000 }).catch(() => {});
      await settle();
      if (page.url() !== u1) {
        await collect(`nav:${itext}`, route);
        await page.goBack({ waitUntil: 'networkidle' }).catch(() => {});
        await settle();
        break;
      }
      await collect(`dialog:${itext}`, route);
      await page.keyboard.press('Escape');
      await page.waitForTimeout(250);
      // reopen the menu for the next item
      await b.click({ timeout: 2000 }).catch(() => {});
      await page.waitForTimeout(300);
    }
    await page.keyboard.press('Escape');
    await page.waitForTimeout(250);
    await page.keyboard.press('Escape');
    await page.waitForTimeout(150);
  }
}

const queue = seeds.map((s) => `${prefix}${s}`);
const seen = new Set();
while (queue.length && visited.length < MAX) {
  const url = queue.shift();
  const pattern = norm(url);
  if (seen.has(url)) continue;
  const n = perPattern.get(pattern) ?? 0;
  if (n >= 2) continue;
  perPattern.set(pattern, n + 1);
  seen.add(url);
  try {
    await page.goto(`${base.replace(prefix, '')}${url}`, { waitUntil: 'domcontentloaded' });
  } catch (e) {
    visited.push({ url, error: String(e).slice(0, 100) });
    continue;
  }
  await settle();
  if (page.url().includes('/login')) throw new Error('signed out');
  await page.waitForTimeout(400);
  visited.push({ url: page.url().replace(base.replace(prefix, ''), '') });
  await collect('page', url).catch(() => {});
  if (shots) await page.screenshot({ path: `${shots}/${label}-${visited.length}.png` }).catch(() => {});
  const links = await page.evaluate(() => [...document.querySelectorAll('a[href]')].map((a) => a.getAttribute('href'))).catch(() => []);
  for (const l of links) {
    if (!l || !l.startsWith(prefix + '/') || /logout|sign-out|\/api\//.test(l) || l.includes('#')) continue;
    if (!seen.has(l)) queue.push(l);
  }
  await overlays(url).catch((e) => visited.push({ url, overlayError: String(e).slice(0, 100) }));
  writeFileSync(`${OUT}/scan-${label}.json`, JSON.stringify({ locale, width, visited, findings }, null, 1));
}
writeFileSync(`${OUT}/scan-${label}.json`, JSON.stringify({ locale, width, visited, findings }, null, 1));
console.log(`pages ${visited.length}, findings ${findings.length}`);
await browser.close();
