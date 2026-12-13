// At 390 the top bar's back arrow on a type page leads to the list of types (no second arrow under the tabs).
import { chromium } from '@playwright/test';
import { createApi } from './api.mjs';
const BASE = process.env.APP_BASE ?? 'http://127.0.0.1:13100/main';
const api = createApi(BASE);
await api.signIn();
const browser = await chromium.launch();
const ctx = await browser.newContext({
  viewport: { width: 390, height: 844 },
  hasTouch: true,
  isMobile: true,
});
await ctx.addCookies(
  api
    .cookies()
    .map(({ name, value }) => ({
      name,
      value,
      domain: new URL(BASE).hostname,
      path: '/',
      secure: true,
      httpOnly: true,
    })),
);
const page = await ctx.newPage();
await page.goto(`${BASE}/settings/process/definitions`, {
  waitUntil: 'networkidle',
});
await page.getByText('Hoá đơn mua', { exact: true }).first().click();
await page.waitForTimeout(1500);
console.log('before', page.url());
await page
  .locator('header button, header a')
  .filter({ has: page.locator('svg.lucide-arrow-left') })
  .first()
  .click();
await page.waitForTimeout(1500);
console.log('after', page.url());
await browser.close();
