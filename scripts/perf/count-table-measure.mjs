// How many times the table measures its columns (a layout of the whole table with width: max-content) while a page loads.
// Each pass costs a full layout of every row; a page that passes 3 times in a row blocks for that long.
//   BASE=http://127.0.0.1:13200/main PATH_=/accounting/reports/general-ledger node scripts/perf/count-table-measure.mjs
import fs from 'node:fs';
import { chromium } from '@playwright/test';
import YAML from 'yaml';

const BASE = process.env.BASE ?? 'http://127.0.0.1:13200/main';
const PATH_ = process.env.PATH_ ?? '/accounting/reports/general-ledger';
const admin = YAML.parse(fs.readFileSync('config.yml', 'utf8')).users.initialAdmin;
const browser = await chromium.launch();
try {
  const context = await browser.newContext({ locale: 'vi-VN', viewport: { width: 1440, height: 900 } });
  await context.addInitScript(() => {
    window.__passes = [];
    // The accessor below is not reachable in every Chrome build, so the style attribute of every <table> is watched too: a measure
    // pass sets `width: max-content` and puts the old value back in the same task, which are two attribute records.
    window.__tableStyle = [];
    new MutationObserver((records) => {
      for (const record of records)
        if (record.target.tagName === 'TABLE') window.__tableStyle.push(Math.round(performance.now()));
    }).observe(document, { attributes: true, attributeFilter: ['style'], subtree: true });
    // Chrome 135+ defines `width` on CSSStyleProperties, older ones on CSSStyleDeclaration.
    for (const proto of [window.CSSStyleProperties?.prototype, CSSStyleDeclaration.prototype]) {
      const desc = proto && Object.getOwnPropertyDescriptor(proto, 'width');
      if (!desc?.set) continue;
      Object.defineProperty(proto, 'width', {
        ...desc,
        set(value) {
          if (value === 'max-content') window.__passes.push(Math.round(performance.now()));
          desc.set.call(this, value);
        },
      });
    }
  });
  const page = await context.newPage();
  await page.goto(`${BASE}/login`);
  await page.locator('input[name=identifier]').fill(admin.username);
  await page.locator('input[name=password]').fill(admin.password);
  await page.locator('button[type=submit]').click();
  await page.waitForURL((u) => !u.pathname.endsWith('/login'), { timeout: 90000 });
  await page.waitForLoadState('networkidle');
  await page.evaluate(() => { window.__passes = []; window.__tableStyle = []; });
  await page.goto(`${BASE}${PATH_}`);
  await page.waitForLoadState('networkidle');
  await page.waitForTimeout(1500);
  console.log(PATH_, 'measure passes at (ms):', JSON.stringify(await page.evaluate(() => window.__passes)));
  const marks = await page.evaluate(() => window.__tableStyle);
  console.log(PATH_, `table style changes: ${marks.length} (about ${Math.ceil(marks.length / 2)} measure passes) at`, JSON.stringify(marks));
  // STEPS=1 (perf-client5): the passes each list action costs, on a page with a pager and sortable heads (Nhật ký: PATH_=/settings/audit/events?pageSize=100).
  if (process.env.STEPS) {
    const steps = {
      'next page': () => page.getByRole('button', { name: 'Tới trang sau' }).click(),
      'previous page': () => page.getByRole('button', { name: 'Tới trang trước' }).click(),
      'sort': () => page.locator('thead th button').first().click(),
      'sort again': () => page.locator('thead th button').first().click(),
    };
    for (const [name, run] of Object.entries(steps)) {
      await page.evaluate(() => { window.__passes = []; window.__tableStyle = []; });
      await run();
      await page.waitForTimeout(2500);
      console.log(`${name}: about ${Math.ceil((await page.evaluate(() => window.__tableStyle)).length / 2)} measure passes`);
    }
  }
} finally {
  await browser.close();
}
