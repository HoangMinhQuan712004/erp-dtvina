// Chrome trace of opening one page (login first, then goto PATH with tracing on): every Layout / UpdateLayoutTree / Paint
// event longer than MIN ms in time order, so a measure pass of the table (a layout of every row) shows as its own line.
//   BASE=http://127.0.0.1:13210/main PATH_=/accounting/reports/general-ledger CPU=1 MIN=8 node scripts/perf/trace-load.mjs
import fs from 'node:fs';
import { chromium } from '@playwright/test';
import YAML from 'yaml';

const BASE = process.env.BASE ?? 'http://127.0.0.1:13210/main';
const PATH_ = process.env.PATH_ ?? '/accounting/reports/general-ledger';
const CPU = Number(process.env.CPU ?? 1);
const MIN = Number(process.env.MIN ?? 8);
const admin = YAML.parse(fs.readFileSync('config.yml', 'utf8')).users
  .initialAdmin;
const browser = await chromium.launch();
try {
  const context = await browser.newContext({
    locale: 'vi-VN',
    viewport: { width: 1440, height: 900 },
  });
  const page = await context.newPage();
  const cdp = await context.newCDPSession(page);
  await page.goto(`${BASE}/login`);
  await page.locator('input[name=identifier]').fill(admin.username);
  await page.locator('input[name=password]').fill(admin.password);
  await page.locator('button[type=submit]').click();
  await page.waitForURL((u) => !u.pathname.endsWith('/login'), {
    timeout: 90000,
  });
  await page.waitForLoadState('networkidle');
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: CPU });
  const events = [];
  cdp.on('Tracing.dataCollected', (e) => events.push(...e.value));
  await cdp.send('Tracing.start', {
    traceConfig: {
      includedCategories: [
        'devtools.timeline',
        'disabled-by-default-devtools.timeline',
        'blink',
        'v8',
      ],
    },
    transferMode: 'ReportEvents',
  });
  await page.goto(`${BASE}${PATH_}`);
  await page.waitForLoadState('networkidle');
  await page.waitForTimeout(2500);
  const done = new Promise((resolve) =>
    cdp.once('Tracing.tracingComplete', resolve),
  );
  await cdp.send('Tracing.end');
  await done;
  const names = [
    'Layout',
    'UpdateLayoutTree',
    'Paint',
    'PrePaint',
    'Layerize',
    'FunctionCall',
    'EvaluateScript',
    'RunTask',
  ];
  const main = events.filter(
    (e) => e.ph === 'X' && e.dur && names.includes(e.name),
  );
  const t0 = Math.min(...main.map((e) => e.ts));
  const sum = {};
  for (const e of main)
    if (e.name !== 'RunTask') sum[e.name] = (sum[e.name] ?? 0) + e.dur / 1000;
  console.log(
    `totals (ms): ${Object.entries(sum)
      .map(([k, v]) => `${k} ${Math.round(v)}`)
      .join(', ')}`,
  );
  const shown = ['Layout', 'UpdateLayoutTree', 'Paint', 'Layerize'];
  for (const e of main
    .filter((x) => shown.includes(x.name) && x.dur / 1000 >= MIN)
    .sort((a, b) => a.ts - b.ts)) {
    const dirty = e.args?.beginData?.dirtyObjects;
    console.log(
      `${String(Math.round((e.ts - t0) / 1000)).padStart(6)} ms  ${e.name.padEnd(17)} ${Math.round(e.dur / 1000)} ms` +
        `${dirty !== undefined ? ` dirty ${dirty}/${e.args.beginData.totalObjects}` : ''}${e.args?.elementCount ? ` elements ${e.args.elementCount}` : ''}`,
    );
  }
  const tasks = main.filter((e) => e.name === 'RunTask' && e.dur / 1000 >= 40);
  console.log(
    `tasks >= 40 ms (start+length): ${tasks.map((e) => `${Math.round((e.ts - t0) / 1000)}+${Math.round(e.dur / 1000)}`).join(' ')}`,
  );
} finally {
  await browser.close();
}
