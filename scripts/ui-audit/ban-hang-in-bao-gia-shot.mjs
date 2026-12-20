// The "In" of a quotation drawer prints the standard quotation template: opens the print screen and keeps a picture of it.
//   set -a; . /root/.config/erp2-e2e.env; set +a; flock /tmp/erp2-heavy.lock node scripts/ui-audit/ban-hang-in-bao-gia-shot.mjs <quotationId> <outFile>
import { chromium } from '@playwright/test';
import { createApi } from './api.mjs';

const BASE = process.env.APP_BASE ?? 'http://127.0.0.1:13100/main';
const [id, out] = process.argv.slice(2);
const api = createApi(BASE);
await api.signIn();
const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
await ctx.addCookies(
  api.cookies().map(({ name, value }) => ({ name, value, domain: new URL(BASE).hostname, path: '/', secure: true, httpOnly: true })),
);
const page = await ctx.newPage();
await page.goto(`${BASE}/sales/quotations/${id}`, { waitUntil: 'domcontentloaded' });
await page.getByRole('button', { name: 'Gửi khách' }).first().waitFor({ timeout: 60_000 });
const direct = page.getByRole('button', { name: /^In$/u }).first();
if (!(await direct.count())) {
  await page.getByRole('button', { name: /Thao tác khác|Khác|More/u }).first().click().catch(async () => {
    await page.locator('button:has(svg.lucide-ellipsis)').first().click();
  });
  await page.getByRole('menuitem', { name: /^In/u }).first().click();
} else await direct.click();
await page.getByRole('dialog').waitFor({ timeout: 30_000 });
await page.waitForTimeout(9000);
await page.screenshot({ path: out });
console.log((await page.getByRole('dialog').innerText()).slice(0, 400));
await browser.close();
