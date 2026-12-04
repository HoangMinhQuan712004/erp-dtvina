// What happens in the table when a click changes the whole set of rows (the first sort of the audit list): which columns
// the head has before and after, how many measure passes (`width: max-content` on the table) run, and the Layout /
// UpdateLayoutTree events of the step in time order.
//   BASE=http://127.0.0.1:13210/main CPU=1 STEP=sort node scripts/perf/sort-probe.mjs      (STEP=sort|next|search)
import fs from 'node:fs';
import { chromium } from '@playwright/test';
import YAML from 'yaml';

const BASE = process.env.BASE ?? 'http://127.0.0.1:13210/main';
const CPU = Number(process.env.CPU ?? 1);
const STEP = process.env.STEP ?? 'sort';
const MIN = Number(process.env.MIN ?? 5);
const admin = YAML.parse(fs.readFileSync('config.yml', 'utf8')).users
  .initialAdmin;
const browser = await chromium.launch();
try {
  const context = await browser.newContext({
    locale: 'vi-VN',
    viewport: { width: 1440, height: 900 },
  });
  await context.addInitScript(() => {
    window.__passes = [];
    for (const proto of [
      window.CSSStyleProperties?.prototype,
      CSSStyleDeclaration.prototype,
    ]) {
      const desc = proto && Object.getOwnPropertyDescriptor(proto, 'width');
      if (!desc?.set) continue;
      Object.defineProperty(proto, 'width', {
        ...desc,
        set(value) {
          if (value === 'max-content')
            window.__passes.push(Math.round(performance.now()));
          desc.set.call(this, value);
        },
      });
      break;
    }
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
  await page.goto(
    `${BASE}${process.env.PATH_ ?? '/settings/audit/events?pageSize=100'}`,
  );
  await page.waitForLoadState('networkidle');
  await page.waitForTimeout(2500);
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: CPU });
  // STRIP=1 (experiment only): take the `:has()` classes of the table rows and the sidebar wrapper off the page first,
  // to see what they cost in the step. STRIP=rows or STRIP=wrapper strips one of the two.
  if (process.env.STRIP)
    await page.evaluate((what) => {
      if (what !== 'wrapper')
        for (const tr of document.querySelectorAll('tr'))
          tr.classList.remove('has-aria-expanded:bg-muted/50');
      if (what !== 'rows')
        for (const w of document.querySelectorAll(
          '[class*="has-data-[variant=inset]"]',
        ))
          w.classList.remove('has-data-[variant=inset]:bg-sidebar');
    }, process.env.STRIP);
  // CSSFIX=1 (experiment only): the selected row's `--row-surface` comes from the root, as it would if it were declared
  // with the theme tokens, so a selection changes no inherited property of the row.
  if (process.env.CSSFIX)
    await page.addStyleTag({
      content:
        ":root, .theme-preview { --row-surface: color-mix(in srgb, var(--foreground) 6%, var(--hover)); } [data-slot='table-row'][data-state='selected'] { --row-surface: unset; }",
    });
  // RMRULES=<regex> (experiment only): delete every style rule whose text matches, to see which rules a step pays for.
  if (process.env.RMRULES)
    console.log(
      'rules removed:',
      await page.evaluate((source) => {
        const re = new RegExp(source);
        let removed = 0;
        const walk = (sheet) => {
          let rules;
          try {
            rules = sheet.cssRules;
          } catch {
            return;
          }
          for (let i = rules.length - 1; i >= 0; i--) {
            const rule = rules[i];
            if (
              rule.cssRules &&
              rule.cssRules.length &&
              !(rule instanceof CSSStyleRule)
            ) {
              walk(rule);
              continue;
            }
            if (re.test(rule.cssText)) {
              sheet.deleteRule(i);
              removed++;
            }
          }
        };
        for (const sheet of document.styleSheets) walk(sheet);
        return removed;
      }, process.env.RMRULES),
    );
  // ADDCSS=<css text> (experiment only): added to the page after RMRULES, to put back some of the rules taken out.
  if (process.env.ADDCSS)
    await page.addStyleTag({ content: process.env.ADDCSS });
  // LISTRULES=<regex>: print the style rules whose text matches (the first 160 characters of each).
  if (process.env.LISTRULES)
    for (const text of await page.evaluate((source) => {
      const re = new RegExp(source);
      const found = [];
      const walk = (sheet) => {
        let rules;
        try {
          rules = sheet.cssRules;
        } catch {
          return;
        }
        for (const rule of rules) {
          if (
            rule.cssRules &&
            rule.cssRules.length &&
            !(rule instanceof CSSStyleRule)
          )
            walk(rule);
          else if (re.test(rule.cssText))
            found.push(rule.cssText.slice(0, 160));
        }
      };
      for (const sheet of document.styleSheets) walk(sheet);
      return found;
    }, process.env.LISTRULES))
      console.log('rule:', text);
  const heads = () =>
    page.evaluate(() =>
      [...document.querySelectorAll('thead th[data-column]')]
        .map(
          (th) =>
            `${th.dataset.column}:${Math.round(th.getBoundingClientRect().width)}`,
        )
        .join(' '),
    );
  console.log('before', await heads());
  const events = [];
  cdp.on('Tracing.dataCollected', (e) => events.push(...e.value));
  await cdp.send('Tracing.start', {
    traceConfig: {
      includedCategories: [
        'devtools.timeline',
        'disabled-by-default-devtools.timeline',
        'blink',
        ...(process.env.INVAL
          ? ['disabled-by-default-devtools.timeline.invalidationTracking']
          : []),
      ],
    },
    transferMode: 'ReportEvents',
  });
  await page.evaluate(() => {
    window.__passes = [];
    window.__t0 = performance.now();
  });
  if (STEP === 'sort') await page.locator('thead th button').first().click();
  else if (STEP === 'next')
    await page
      .getByRole('button', { name: /sau|next/i })
      .last()
      .click();
  else if (STEP === 'selectall')
    await page
      .locator('thead input[type=checkbox], thead [role=checkbox]')
      .first()
      .click();
  else
    await page
      .locator('input[type=search], input[placeholder*="ìm"]')
      .first()
      .fill('a');
  await page.waitForTimeout(3000);
  const done = new Promise((resolve) =>
    cdp.once('Tracing.tracingComplete', resolve),
  );
  await cdp.send('Tracing.end');
  await done;
  const passes = await page.evaluate(() => ({
    at: window.__passes.map((t) => Math.round(t - window.__t0)),
  }));
  console.log('after ', await heads());
  console.log(
    'measure passes at (ms after the click):',
    JSON.stringify(passes.at),
  );
  const shown = ['Layout', 'UpdateLayoutTree'];
  const main = events.filter(
    (e) =>
      e.ph === 'X' &&
      e.dur &&
      ['Layout', 'UpdateLayoutTree', 'RunTask'].includes(e.name),
  );
  const t0 = Math.min(
    ...main
      .filter((e) => e.name === 'RunTask' && e.dur > 20000)
      .map((e) => e.ts),
  );
  for (const e of main
    .filter((x) => shown.includes(x.name) && x.dur / 1000 >= MIN && x.ts >= t0)
    .sort((a, b) => a.ts - b.ts))
    console.log(
      `${String(Math.round((e.ts - t0) / 1000)).padStart(6)} ms  ${e.name.padEnd(17)} ${Math.round(e.dur / 1000)} ms${e.args?.elementCount ? ` elements ${e.args.elementCount}` : ''}`,
    );
  if (process.env.INVAL) {
    // INVAL=1: why styles were invalidated (what changed on which node), by count.
    const why = new Map();
    for (const e of events) {
      if (
        e.name !== 'ScheduleStyleInvalidationTracking' &&
        e.name !== 'StyleRecalcInvalidationTracking'
      )
        continue;
      const d = e.args?.data ?? {};
      const key =
        `${e.name.replace('InvalidationTracking', '')} ${d.reason ?? ''} ${d.invalidationSet ?? ''} ${d.changedAttribute ? `attr=${d.changedAttribute}` : ''} ${d.changedClass ? `class=${d.changedClass}` : ''} <${d.nodeName ?? ''}>`.replace(
          /\s+/g,
          ' ',
        );
      why.set(key, (why.get(key) ?? 0) + 1);
    }
    for (const [key, count] of [...why]
      .sort((a, b) => b[1] - a[1])
      .slice(0, 16))
      console.log(`${count}x ${key.slice(0, 200)}`);
  }
  const recalcs = main.filter((e) => e.name === 'UpdateLayoutTree');
  console.log(
    `style recalcs: ${recalcs.length}, elements ${recalcs.reduce((sum, e) => sum + (e.args?.elementCount ?? 0), 0)}, ms ${Math.round(recalcs.reduce((sum, e) => sum + e.dur, 0) / 1000)}`,
  );
  console.log(
    `tasks >= 40 ms: ${main
      .filter((e) => e.name === 'RunTask' && e.dur >= 40000)
      .map(
        (e) => `${Math.round((e.ts - t0) / 1000)}+${Math.round(e.dur / 1000)}`,
      )
      .join(' ')}`,
  );
} finally {
  await browser.close();
}
