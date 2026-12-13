// Density measure + shots (docs: .agents/rules/components.md "Mật độ"). One browser, screens one by one, closed at the end.
// Usage: set -a; . /root/.config/erp2-e2e.env; set +a; node scripts/ui-audit/mat-do-do.mjs <outDir> [widths] [themes] [screens]
import { chromium } from '@playwright/test';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createApi } from './api.mjs';

const BASE = process.env.APP_BASE ?? 'http://127.0.0.1:13100/main';
const out = process.argv[2];
const widths = (process.argv[3] ?? '1440,1024,768,390').split(',').map(Number);
const themes = (process.argv[4] ?? 'light,dark').split(',');
const only = process.argv[5]?.split(',');
mkdirSync(out, { recursive: true });
const api = createApi(BASE);
await api.signIn();
const heights = { 1858: 1000, 1440: 900, 1024: 768, 768: 1024, 390: 844 };

const SCREENS = {
  caidat: { path: '/settings' },
  congty: { path: '/settings/accounting/company', wait: 8000 },
  nguoidung: { path: '/settings/users' },
  // A person opens as a drawer over the list (route overlay): measures the drawer's inner margin.
  nguoidung_ngankeo: { path: '/settings/users/402743539793924' },
  vaitro: { path: '/settings/permissions' },
  quytrinh: { path: '/settings/process/definitions' },
  khungsua: { path: '/settings/process/definitions/purchaseInvoice' },
  hoso: { path: '/me/profile' },
  hopthu: { path: '/inbox' },
  trangchu: { path: '/' },
  nhatky: { path: '/settings/audit/events' },
  apikey: { path: '/settings/api-keys' },
  xacthuc: { path: '/settings/authentication' },
  dangnhap: { path: '/login', signedOut: true },
};

/** Runs in the page: what the density rule talks about. */
function measure() {
  const visible = (el) => {
    const r = el.getBoundingClientRect();
    const s = getComputedStyle(el);
    return (
      r.width > 1 &&
      r.height > 1 &&
      s.visibility !== 'hidden' &&
      s.display !== 'none'
    );
  };
  const sizes = {};
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  for (let n = walker.nextNode(); n; n = walker.nextNode()) {
    const t = (n.textContent ?? '').replace(/\s+/g, ' ').trim();
    const el = n.parentElement;
    if (!t || !el || !visible(el) || el.closest('script,style')) continue;
    const px = Math.round(parseFloat(getComputedStyle(el).fontSize) * 10) / 10;
    sizes[px] = (sizes[px] ?? 0) + t.length;
  }
  const ctl = {};
  const sel =
    'button, [role=button], input:not([type=hidden]):not([type=checkbox]):not([type=radio]), select, [role=combobox], textarea';
  const skipBars = (el) => el.closest('[data-slot=sidebar], nav');
  for (const el of document.querySelectorAll(sel)) {
    if (!visible(el) || skipBars(el)) continue;
    // Inner inputs of a framed shell are not measured twice.
    if (el.closest('[role=combobox]') && el.getAttribute('role') !== 'combobox')
      continue;
    const h = Math.round(el.getBoundingClientRect().height);
    ctl[h] = (ctl[h] ?? 0) + 1;
  }
  const dialog = document.querySelector('[role=dialog]');
  let pad = null;
  if (dialog) {
    const dr = dialog.getBoundingClientRect();
    let min = Infinity;
    for (const el of dialog.querySelectorAll('*')) {
      if (!visible(el)) continue;
      const own = Array.from(el.childNodes).some(
        (n) => n.nodeType === 3 && n.textContent.trim(),
      );
      const isCtl = el.matches(
        'input, textarea, select, button, [role=combobox]',
      );
      if (!own && !isCtl) continue;
      min = Math.min(min, el.getBoundingClientRect().left - dr.left);
    }
    pad = { dialogWidth: Math.round(dr.width), leftmost: Math.round(min) };
  }
  return {
    body: getComputedStyle(document.body).fontSize,
    sizes,
    controls: ctl,
    drawer: pad,
    scrollW: document.documentElement.scrollWidth,
  };
}

const browser = await chromium.launch();
const jsonPath = `${out}/mat-do.json`;
const result = existsSync(jsonPath)
  ? JSON.parse(readFileSync(jsonPath, 'utf8'))
  : {};
for (const [name, spec] of Object.entries(SCREENS)) {
  if (only && !only.includes(name)) continue;
  for (const width of widths) {
    for (const theme of themes) {
      const ctx = await browser.newContext({
        viewport: { width, height: heights[width] ?? 900 },
        hasTouch: width < 1000,
        isMobile: width < 500,
        colorScheme: theme,
      });
      if (!spec.signedOut)
        await ctx.addCookies(
          api.cookies().map(({ name: n, value }) => ({
            name: n,
            value,
            domain: new URL(BASE).hostname,
            path: '/',
            secure: true,
            httpOnly: true,
          })),
        );
      const page = await ctx.newPage();
      try {
        await page
          .goto(BASE + spec.path, { waitUntil: 'networkidle' })
          .catch(() => {});
        await page.waitForTimeout(spec.wait ?? 3000);
        if (theme === 'dark')
          await page.evaluate(() =>
            document.documentElement.classList.add('dark'),
          );
        if (spec.act)
          await spec
            .act(page)
            .catch((e) =>
              console.log('ACT', name, width, e.message.split('\n')[0]),
            );
        await page.waitForTimeout(600);
        if (theme === 'light')
          result[`${name}@${width}`] = await page.evaluate(measure);
        await page.screenshot({ path: `${out}/${name}-${width}-${theme}.png` });
        writeFileSync(jsonPath, JSON.stringify(result, null, 1));
      } catch (e) {
        console.log('FAIL', name, width, theme, e.message.split('\n')[0]);
      }
      await ctx.close();
    }
  }
}
await browser.close();
writeFileSync(`${out}/mat-do.json`, JSON.stringify(result, null, 1));
console.log('done', Object.keys(result).length);
