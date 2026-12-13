// The old address of a flow goes to its type's page; with ?version= it opens the read-only view.
import { chromium } from '@playwright/test';
import { createApi } from './api.mjs';
const BASE = process.env.APP_BASE ?? 'http://127.0.0.1:13100/main';
const TYPE = process.env.PROCESS_TYPE ?? 'purchaseInvoice';
const api = createApi(BASE);
await api.signIn();
const browser = await chromium.launch();
const ctx = await browser.newContext({
  viewport: { width: 1440, height: 900 },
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
page.on(
  'console',
  (m) => m.type() === 'error' && console.log('CONSOLE ERROR', m.text()),
);
await page.goto(`${BASE}/settings/process/definitions/${TYPE}`, {
  waitUntil: 'networkidle',
});
const flows = await page.evaluate(
  async (type) =>
    (await (await fetch(`/main/api/approvals/flows?type=${type}`)).json()).data,
  TYPE,
);
const id = flows[0].id;
await page.goto(`${BASE}/settings/process/flows/${id}`, {
  waitUntil: 'networkidle',
});
await page.waitForTimeout(1500);
console.log('plain  ->', page.url());
await page.goto(`${BASE}/settings/process/flows/${id}?type=${TYPE}&version=1`, {
  waitUntil: 'networkidle',
});
await page.waitForTimeout(1500);
console.log(
  'version->',
  page.url(),
  (await page.getByText(/phiên bản 1/i).count()) > 0
    ? 'viewer open'
    : 'no viewer text',
);
await browser.close();
