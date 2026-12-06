// Mở ngăn bản ghi trên staging, kéo mép trái tới từng bề rộng ngăn, chụp ảnh và đo tràn ngang / cột cuối bị cắt.
// Dùng: set -a; . /root/.config/erp2-e2e.env; set +a; TAG=truoc node probe.mjs [hdb|dunning|reval|item]
// Chỉ đọc: không lưu, không xác nhận. Bề rộng đã kéo được trả về mặc định bằng bấm đúp mép ở cuối.
import { chromium } from '@playwright/test';
import { createApi } from '../../../scripts/ui-audit/api.mjs';

const BASE = process.env.BASE ?? 'https://erpc.superbai.io/main';
const TAG = process.env.TAG ?? 'truoc';
const SCREEN_WIDTH = Number(process.env.VIEW ?? 1440);
const WIDTHS = (process.env.DRAWER ?? 'default,768,640,480').split(',');
const ROW = process.env.ROW ?? 'first'; // first | approved (hàng không phải Nháp)
const ALLTABS = process.env.ALLTABS === '1';
const which = process.argv.slice(2).length ? process.argv.slice(2) : ['hdb', 'dunning'];
const TARGETS = {
  hdb: { list: '/sales/sales-invoices' },
  dunning: { list: '/accounting/dunnings' },
  reval: { list: '/accounting/exchange-rate-revaluations' },
  item: { list: '/sales/items' },
};
const api = createApi(BASE);
await api.signIn();
const browser = await chromium.launch();
const out = [];
try {
  const context = await browser.newContext({ locale: 'vi-VN', viewport: { width: SCREEN_WIDTH, height: 900 } });
  await context.addCookies(api.cookies());
  const page = await context.newPage();
  for (const name of which) {
    const t = TARGETS[name];
    await page.goto(`${BASE}${t.list}`, { waitUntil: 'domcontentloaded' });
    await page.waitForLoadState('networkidle', { timeout: 15000 }).catch(() => undefined);
    // Bấm vào dòng đầu tiên của bảng để mở ngăn bản ghi.
    const rows = ROW === 'approved' ? page.locator('main tbody tr').filter({ hasNotText: 'Nháp' }) : page.locator('main tbody tr');
    if ((await rows.count()) === 0) { out.push({ name, skipped: 'không có dòng phù hợp' }); continue; }
    await rows.first().locator('a, button').first().click();
    const panel = page.locator('[data-slot=route-overlay-content]').last();
    await panel.waitFor({ timeout: 20000 });
    await page.waitForLoadState('networkidle', { timeout: 15000 }).catch(() => undefined);
    await page.waitForTimeout(1200);
    // Tài khoản thử có thể đã để ngăn hết cỡ: thu về trước khi kéo.
    const expandedBtn = panel.locator('[data-slot=drawer-expand][aria-pressed=true]');
    if (await expandedBtn.count()) { await expandedBtn.first().click(); await page.waitForTimeout(500); }
    const handle = page.locator('[data-slot=drawer-resize-handle]').last();
    for (const w of WIDTHS) {
      if (w === 'default') await handle.dblclick();
      else {
        const hb = await handle.boundingBox();
        const pb = await panel.boundingBox();
        const x0 = hb.x + hb.width / 2;
        // Kéo mép tới khi bề rộng ngăn đạt w (bị kẹp ở giới hạn nếu không tới được).
        await page.mouse.move(x0, 300);
        await page.mouse.down();
        await page.mouse.move(x0 + (pb.width - Number(w)), 300, { steps: 8 });
        await page.mouse.up();
      }
      await page.waitForTimeout(500);
      const tabCount = ALLTABS ? await panel.locator('[role=tab]').count() : 1;
      for (let ti = 0; ti < tabCount; ti += 1) {
      let tabName = 'main';
      if (ALLTABS && tabCount > 0) {
        const tab = panel.locator('[role=tab]').nth(ti);
        tabName = ((await tab.innerText()).split('\n')[0] || `t${ti}`).replace(/[^A-Za-z0-9]+/g, '').slice(0, 12) || `t${ti}`;
        await tab.click();
        await page.waitForTimeout(700);
      }
      const m = await panel.evaluate((el) => {
        const p = el.getBoundingClientRect();
        const bad = [];
        for (const n of el.querySelectorAll('*')) {
          const r = n.getBoundingClientRect();
          if (r.width === 0 || r.height === 0) continue;
          if (r.right > p.right + 1 || r.left < p.left - 1) {
            // một phần tử cuộn riêng chứa nó thì không tính là tràn
            let o = n.parentElement;
            let scrolled = false;
            while (o && o !== el) {
              const s = getComputedStyle(o);
              if (/(auto|scroll|hidden)/.test(s.overflowX) && o.getBoundingClientRect().right <= p.right + 1) {
                scrolled = true;
                break;
              }
              o = o.parentElement;
            }
            if (!scrolled) bad.push(`${n.tagName.toLowerCase()}${n.dataset.slot ? '[' + n.dataset.slot + ']' : ''} ${Math.round(r.left)}-${Math.round(r.right)}`);
          }
        }
        const hScrollers = [...el.querySelectorAll('*')].filter((n) => n.scrollWidth > n.clientWidth + 1 && /(auto|scroll)/.test(getComputedStyle(n).overflowX)).length;
        return { width: Math.round(p.width), left: Math.round(p.left), docScroll: document.documentElement.scrollWidth - innerWidth, bad: bad.slice(0, 8), badCount: bad.length, hScrollers, panelScroll: el.scrollWidth - el.clientWidth };
      });
      out.push({ name, tab: tabName, drawer: w, ...m });
      await page.screenshot({ path: `storage/ui-workflow/drawer-shrink/shots/${TAG}-${name}${ROW === 'approved' ? '-ok' : ''}-${tabName}-${SCREEN_WIDTH}-${w}.png` });
      }
    }
    await handle.dblclick();
    await page.keyboard.press('Escape');
    await page.waitForTimeout(300);
  }
} finally {
  await browser.close();
}
console.log(JSON.stringify(out, null, 1));
