// wave5b: screenshots of the report screens at five sizes, and the share of the viewport height the table takes.
// Usage: node scripts/ui-audit/wave5b-shots.mjs <outDir> [screenIds]   (E2E_EMAIL / E2E_PASSWORD from the environment)
import { chromium } from '@playwright/test';
import { mkdirSync, writeFileSync } from 'node:fs';
import { createApi } from './api.mjs';

const out = process.argv[2];
mkdirSync(out, { recursive: true });
const api = createApi();
await api.signIn();
const base = 'https://erpc.superbai.io/main/accounting/reports/';
const screens = (process.argv[3] ?? 'general-ledger,aging-receivable,trial-balance,balance-sheet,profit-and-loss,tt99-b01,vat-return,asset-register').split(',');
const sizes = [[1440, 900, false], [1166, 762, false], [1024, 768, false], [768, 1024, true], [390, 844, true]];
const result = [];
const browser = await chromium.launch();
for (const [w, h, touch] of sizes) {
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, hasTouch: touch, isMobile: w < 500 });
  await ctx.addCookies(api.cookies());
  const page = await ctx.newPage();
  for (const s of screens) {
    await page.goto(base + s, { waitUntil: 'networkidle' }).catch(() => {});
    await page.waitForTimeout(2500);
    await page.screenshot({ path: `${out}/${s}-${w}.png` });
    const m = await page.evaluate(() => {
      const el = document.querySelector('[data-slot=data-table], [data-slot=table-container], table');
      if (!el) return null;
      const r = el.getBoundingClientRect();
      const vis = Math.max(0, Math.min(r.bottom, innerHeight) - Math.max(r.top, 0));
      return { top: Math.round(r.top), visible: Math.round(vis), vh: innerHeight, pct: Math.round((vis / innerHeight) * 100) };
    });
    result.push({ screen: s, width: w, height: h, ...m });
    console.log(s, w, h, JSON.stringify(m));
  }
  await ctx.close();
}
await browser.close();
writeFileSync(`${out}/table-share.json`, JSON.stringify(result, null, 1));
