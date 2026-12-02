// Screenshots of one page at 1440, 1024, 768 and 390 (touch), light and dark, to look at after a perf change.
//   BASE=http://127.0.0.1:13210/main PATH_=/settings/audit/events OUT=/tmp/erp2-perf-client4b/shots NAME=audit node scripts/perf/shots.mjs
import fs from 'node:fs';
import { chromium } from '@playwright/test';
import YAML from 'yaml';

const BASE = process.env.BASE ?? 'http://127.0.0.1:13210/main';
const PATH_ = process.env.PATH_ ?? '/settings/audit/events';
const OUT = process.env.OUT ?? '/tmp/erp2-perf-client4b/shots';
const NAME = process.env.NAME ?? 'page';
const admin = YAML.parse(fs.readFileSync('config.yml', 'utf8')).users.initialAdmin;
fs.mkdirSync(OUT, { recursive: true });
const browser = await chromium.launch();
try {
  for (const scheme of ['light', 'dark']) {
    for (const width of [1440, 1024, 768, 390]) {
      const context = await browser.newContext({
        locale: 'vi-VN',
        colorScheme: scheme,
        viewport: { width, height: 900 },
        hasTouch: width < 800,
      });
      const page = await context.newPage();
      await page.goto(`${BASE}/login`);
      await page.locator('input[name=identifier]').fill(admin.username);
      await page.locator('input[name=password]').fill(admin.password);
      await page.locator('button[type=submit]').click();
      await page.waitForURL((u) => !u.pathname.endsWith('/login'), { timeout: 90000 });
      await page.goto(`${BASE}${PATH_}`);
      await page.waitForLoadState('networkidle');
      await page.waitForTimeout(2500);
      await page.screenshot({ path: `${OUT}/${NAME}-${scheme}-${width}.png` });
      await context.close();
    }
  }
} finally {
  await browser.close();
}
