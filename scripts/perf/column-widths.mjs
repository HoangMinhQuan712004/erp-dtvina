// Prints the width of every column heading of a table after load (and after the next page when NEXT=1), to compare two builds:
// column widths must not change with a perf fix.
//   BASE=http://127.0.0.1:13210/main PATH_='/settings/audit/events?pageSize=100' WIDTH=1440 NEXT=1 node scripts/perf/column-widths.mjs
import fs from 'node:fs';
import { chromium } from '@playwright/test';
import YAML from 'yaml';

const BASE = process.env.BASE ?? 'http://127.0.0.1:13210/main';
const PATH_ = process.env.PATH_ ?? '/settings/audit/events?pageSize=100';
const WIDTH = Number(process.env.WIDTH ?? 1440);
const admin = YAML.parse(fs.readFileSync('config.yml', 'utf8')).users.initialAdmin;
const browser = await chromium.launch();
try {
  const context = await browser.newContext({ locale: 'vi-VN', viewport: { width: WIDTH, height: 900 } });
  const page = await context.newPage();
  await page.goto(`${BASE}/login`);
  await page.locator('input[name=identifier]').fill(admin.username);
  await page.locator('input[name=password]').fill(admin.password);
  await page.locator('button[type=submit]').click();
  await page.waitForURL((u) => !u.pathname.endsWith('/login'), { timeout: 90000 });
  await page.waitForLoadState('networkidle');
  await page.goto(`${BASE}${PATH_}`);
  await page.waitForSelector('table thead th[data-column]');
  await page.waitForLoadState('networkidle');
  await page.waitForTimeout(2500);
  const read = () =>
    page.evaluate(() =>
      [...document.querySelectorAll('table thead th[data-column]')]
        .map((th) => `${th.dataset.column}=${Math.round(th.getBoundingClientRect().width)}`)
        .join(' '),
    );
  console.log('load  ', await read());
  if (process.env.NEXT) {
    await page.getByRole('button', { name: 'Tới trang sau' }).click();
    await page.waitForTimeout(2500);
    console.log('next  ', await read());
  }
} finally {
  await browser.close();
}
