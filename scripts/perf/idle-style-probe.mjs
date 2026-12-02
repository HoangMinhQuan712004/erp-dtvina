// What the browser does on a page that nobody touches, and during one scroll: running animations, and the Style/Paint time of
// 2 s idle against 2 s of scrolling with the mouse away from the rows. Finds work that is not caused by the pointer.
//   BASE=http://127.0.0.1:13100/main PATH_=/settings/audit/events?pageSize=100 CPU=1 node scripts/perf/idle-style-probe.mjs
import fs from 'node:fs';
import { chromium } from '@playwright/test';
import YAML from 'yaml';

const BASE = process.env.BASE ?? 'http://127.0.0.1:13100/main';
const PATH_ = process.env.PATH_ ?? '/settings/audit/events?pageSize=100';
const CPU = Number(process.env.CPU ?? 1);
const admin = YAML.parse(fs.readFileSync('config.yml', 'utf8')).users.initialAdmin;
const browser = await chromium.launch();
try {
  const context = await browser.newContext({ locale: 'vi-VN', viewport: { width: 1440, height: 900 } });
  const page = await context.newPage();
  const cdp = await context.newCDPSession(page);
  await page.goto(`${BASE}/login`);
  await page.locator('input[name=identifier]').fill(admin.username);
  await page.locator('input[name=password]').fill(admin.password);
  await page.locator('button[type=submit]').click();
  await page.waitForURL((u) => !u.pathname.endsWith('/login'), { timeout: 90000 });
  await page.waitForLoadState('networkidle');
  await page.goto(`${BASE}${PATH_}`);
  await page.waitForLoadState('networkidle');
  await page.locator('tbody tr').first().waitFor({ timeout: 60000 });
  await page.waitForTimeout(1500);
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: CPU });
  if (process.env.INJECT_CSS) await page.addStyleTag({ content: process.env.INJECT_CSS });

  const animations = await page.evaluate(() => document.getAnimations().map((a) => `${a.constructor.name} ${a.effect?.target?.tagName ?? ''}.${String(a.effect?.target?.className ?? '').slice(0, 50)} ${a.playState}`));
  console.log(`running animations: ${animations.length}`, animations.slice(0, 5));

  const measure = async (label, fn) => {
    const events = [];
    cdp.on('Tracing.dataCollected', (e) => events.push(...e.value));
    await cdp.send('Tracing.start', { traceConfig: { includedCategories: ['devtools.timeline', 'disabled-by-default-devtools.timeline', 'blink', 'cc', 'v8'] }, transferMode: 'ReportEvents' });
    await fn();
    const done = new Promise((resolve) => cdp.once('Tracing.tracingComplete', resolve));
    await cdp.send('Tracing.end');
    await done;
    cdp.removeAllListeners('Tracing.dataCollected');
    const sum = {};
    const counts = {};
    for (const e of events) {
      if (e.ph !== 'X' || !e.dur) continue;
      const bucket = e.name === 'UpdateLayoutTree' || e.name === 'RecalculateStyles' ? 'style' : e.name === 'Layout' ? 'layout' : e.name === 'Paint' || e.name === 'PrePaint' || e.name === 'Layerize' ? 'paint' : undefined;
      if (!bucket) continue;
      sum[bucket] = (sum[bucket] ?? 0) + e.dur / 1000;
      counts[bucket] = (counts[bucket] ?? 0) + 1;
      if (bucket === 'style' && e.args?.elementCount) counts.elements = (counts.elements ?? 0) + e.args.elementCount;
    }
    console.log(`${label}: ${Object.entries(sum).map(([k, v]) => `${k} ${Math.round(v)} ms (${counts[k]}x)`).join(', ')}${counts.elements ? `, elements restyled ${counts.elements}` : ''}`);
  };
  await measure('idle 2 s', () => page.waitForTimeout(2000));
  await page.mouse.move(5, 5);
  await measure('scroll by script, mouse away', async () => {
    for (let i = 0; i < 8; i++) { await page.evaluate(() => window.scrollBy(0, 300)); await page.waitForTimeout(40); }
    await page.waitForTimeout(600);
  });
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.waitForTimeout(500);
  await page.mouse.move(700, 500);
  await measure('scroll by wheel, mouse over rows', async () => {
    for (let i = 0; i < 8; i++) { await page.mouse.wheel(0, 300); await page.waitForTimeout(40); }
    await page.waitForTimeout(600);
  });
} finally {
  await browser.close();
}
