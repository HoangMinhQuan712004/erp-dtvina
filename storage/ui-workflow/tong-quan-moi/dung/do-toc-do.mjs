// Mở 5 Tổng quan ở 4 khổ, sáng và tối; đo tràn ngang, tên ô, vùng chạm, lỗi console; chụp ảnh.
import { createRequire } from 'module';
import fs from 'fs';
const require = createRequire('/root/jobs/erp2/package.json');
const { chromium } = require('@playwright/test');

const base = process.env.BASE ?? 'http://127.0.0.1:13100/main';
const out = '/root/jobs/erp2/storage/ui-workflow/tong-quan-moi/dung/';
fs.mkdirSync(out, { recursive: true });
const env = Object.fromEntries(
  fs.readFileSync('/root/.config/erp2-e2e.env', 'utf8').split('\n')
    .filter((l) => l.includes('=')).map((l) => {
      const i = l.indexOf('=');
      return [l.slice(0, i).replace(/^export /, '').trim(), l.slice(i + 1).trim().replace(/^['"]|['"]$/g, '')];
    }),
);
const modules = ['accounting', 'purchasing', 'sales', 'stock', 'fixed-assets'];
const widths = (process.env.WIDTHS ?? '1440,1024,768,390').split(',').map(Number);
const schemes = (process.env.SCHEMES ?? 'light,dark').split(',');

const browser = await chromium.launch();
const first = await browser.newContext();
const login = await first.request.post(base + '/api/auth/sign-in/username', {
  data: { username: env.E2E_EMAIL, password: env.E2E_PASSWORD },
  headers: { origin: new URL(base).origin },
});
console.log('login', login.status());
const state = await first.storageState();
await first.close();


for (const rate of [1, 4]) {
  const context = await browser.newContext({ storageState: state, viewport: { width: 1440, height: 900 }, locale: 'vi-VN', serviceWorkers: 'block' });
  const page = await context.newPage();
  await page.goto(`${base}/accounting/journal-entries`, { waitUntil: 'networkidle' });
  const cdp = await context.newCDPSession(page);
  await cdp.send('Emulation.setCPUThrottlingRate', { rate });
  const shell = [], data = [];
  for (let run = 0; run < 8; run++) {
    await page.waitForTimeout(1200);
    await page.evaluate(() => {
      window.__m = new Promise((done) => {
        let t0, drawn, filled;
        const paint = (set) => requestAnimationFrame(() => requestAnimationFrame(() => set(performance.now() - t0)));
        addEventListener('pointerdown', (e) => (t0 = e.timeStamp), { capture: true, once: true });
        let a = false, b = false;
        const look = () => {
          if (t0 === undefined) return;
          if (!a && document.querySelector('[data-slot=process-lane] a')) { a = true; paint((v) => { drawn = v; if (filled !== undefined) done([drawn, filled]); }); }
          if (!b && document.querySelector('[data-slot=catalog-home-recent] a') && document.querySelector('[data-attention]')) { b = true; paint((v) => { filled = v; if (drawn !== undefined) { watch.disconnect(); done([drawn, filled]); } }); }
        };
        const watch = new MutationObserver(look);
        watch.observe(document.body, { subtree: true, childList: true });
      });
    });
    await page.getByRole('link', { name: 'Tổng quan', exact: true }).first().click();
    const [d, f] = await page.evaluate(() => window.__m);
    shell.push(Math.round(d)); data.push(Math.round(f));
    await page.getByRole('link', { name: 'Phiếu kế toán', exact: true }).first().click();
    await page.waitForSelector('[data-slot=module-home-process]', { state: 'detached' });
    await page.waitForLoadState('networkidle');
  }
  const median = (v) => [...v].sort((a, b) => a - b)[Math.floor(v.length / 2)];
  console.log(`CPU x${rate} lần đầu: sơ đồ ${shell[0]} ms, đủ dữ liệu ${data[0]} ms`);
  console.log(`CPU x${rate} 7 lần sau: sơ đồ ${shell.slice(1)} (giữa ${median(shell.slice(1))}), đủ dữ liệu ${data.slice(1)} (giữa ${median(data.slice(1))})`);
  await context.close();
}
await browser.close();
