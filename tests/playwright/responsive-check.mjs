// Strict responsive check (.agents/rules/components.md, "Responsive check"). Opens each URL signed in as the
// initial administrator at iPhone 13, iPad portrait and iPad landscape with touch, takes a screenshot of each and
// reports what a document-wide scrollWidth check misses:
//   - an element past the viewport, or past the visible width of the scroll container it sits in, unless that
//     container is a deliberate horizontal scroller (`data-scroller`, `data-scroll-x="true"` as DataTable sets it, or a table/strip that scrolls on purpose:
//     listed as a warning so you confirm it shows an affordance);
//   - text wrapped one word per line;
//   - a clipped (ellipsized or line-clamped) heading, title or label that does not fit;
//   - an interactive target under 44px in either dimension, counting a touch-area pseudo-element.
// The credentials are read from config.yml inside the script and never printed.
//
// Usage, from the application root, with `pnpm dev` running:
//   node tests/playwright/responsive-check.mjs <out-dir> /settings/users /settings/audit/events ...
// Options: BASE (default http://127.0.0.1:13100/main), DEVICES=iphone13,ipad-portrait,ipad-landscape, SCHEME=dark.
// Exit code 1 when an error is found. Look at the screenshots as well: the script cannot judge balance or overlap.
/* global console, process, URL, document, getComputedStyle -- a Node script whose audit() runs in the page */
import fs from 'node:fs';
import path from 'node:path';
import { chromium } from '@playwright/test';
import YAML from 'yaml';

const [outDir, ...paths] = process.argv.slice(2);
if (!outDir || paths.length === 0) {
  console.error(
    'Usage: node tests/playwright/responsive-check.mjs <out-dir> <path> [path...]',
  );
  process.exit(2);
}
const BASE = process.env.BASE ?? 'http://127.0.0.1:13100/main';
const origin = new URL(BASE).origin;
const allDevices = {
  iphone13: { width: 390, height: 844, isMobile: true },
  'ipad-portrait': { width: 810, height: 1080, isMobile: false },
  'ipad-landscape': { width: 1080, height: 810, isMobile: false },
};
const devices = (
  process.env.DEVICES ?? Object.keys(allDevices).join(',')
).split(',');
fs.mkdirSync(outDir, { recursive: true });
const admin = YAML.parse(fs.readFileSync('config.yml', 'utf8')).users
  .initialAdmin;

function audit() {
  const vw = document.documentElement.clientWidth;
  const errors = [];
  const warnings = [];
  const name = (el) => {
    const id =
      el.getAttribute('data-slot') ||
      el.getAttribute('aria-label') ||
      el.tagName.toLowerCase();
    const text = (el.textContent || '')
      .trim()
      .replace(/\s+/g, ' ')
      .slice(0, 40);
    return text ? `${id} "${text}"` : id;
  };
  const visible = (el) => {
    const s = getComputedStyle(el);
    return (
      s.visibility !== 'hidden' &&
      s.display !== 'none' &&
      el.getClientRects().length > 0
    );
  };
  const scrollerOf = (el) => {
    for (
      let p = el.parentElement;
      p && p !== document.body;
      p = p.parentElement
    ) {
      const o = getComputedStyle(p).overflowX;
      if (o === 'auto' || o === 'scroll' || o === 'hidden' || o === 'clip')
        return p;
    }
    return null;
  };
  const all = [...document.body.querySelectorAll('*')].filter(visible);
  // 1. Past the viewport or past its scroll container.
  const reportedScrollers = new Set();
  for (const el of all) {
    const r = el.getBoundingClientRect();
    // Not a box a person sees: 1px form proxies (Base UI's hidden inputs), hairlines.
    if (r.width <= 2 || r.height <= 2) continue;
    const scroller = scrollerOf(el);
    if (!scroller) {
      if (r.right > vw + 1 || r.left < -1)
        errors.push(
          `beyond viewport (${Math.round(r.left)}..${Math.round(r.right)} of ${vw}): ${name(el)}`,
        );
      continue;
    }
    const sr = scroller.getBoundingClientRect();
    const overflowX = getComputedStyle(scroller).overflowX;
    if (r.right <= sr.right + 1 && r.left >= sr.left - 1) continue;
    if (overflowX === 'auto' || overflowX === 'scroll') {
      if (!reportedScrollers.has(scroller)) {
        reportedScrollers.add(scroller);
        const deliberate =
          scroller.hasAttribute('data-scroller') ||
          scroller.dataset.scrollX === 'true' ||
          scroller.matches(
            '[data-slot="stat-strip"], [data-slot="table-container"], [data-slot="scroll-tabs"] *',
          );
        (deliberate ? warnings : errors).push(
          `${deliberate ? 'horizontal scroller, confirm its affordance' : 'content scrolls sideways in an undeclared container'}: ${name(scroller)}`,
        );
      }
    } else if (
      !el.closest('[aria-hidden="true"]') &&
      el.children.length === 0 &&
      (el.textContent || '').trim()
    ) {
      errors.push(`clipped by its container: ${name(el)}`);
    }
  }
  // 2. One word per line, and 3. clipped headings and labels.
  for (const el of all) {
    const text = [...el.childNodes]
      .filter((n) => n.nodeType === 3)
      .map((n) => n.textContent)
      .join(' ')
      .trim();
    const words = text.split(/\s+/).filter(Boolean);
    if (words.length >= 3) {
      const range = document.createRange();
      range.selectNodeContents(el);
      const tops = new Set(
        [...range.getClientRects()].map((rect) => Math.round(rect.top)),
      );
      if (tops.size >= words.length)
        errors.push(
          `one word per line (${words.length} words, ${tops.size} lines): ${name(el)}`,
        );
    }
    const s = getComputedStyle(el);
    const clamped =
      s.textOverflow === 'ellipsis' ||
      (s.webkitLineClamp && s.webkitLineClamp !== 'none');
    if (
      clamped &&
      (el.scrollWidth > el.clientWidth + 1 ||
        el.scrollHeight > el.clientHeight + 1)
    ) {
      const heading = el.matches(
        'h1, h2, h3, [data-slot*="title"], header *, [data-slot="page-header"] *',
      );
      (heading ? errors : warnings).push(
        `text cut off${heading ? ' in a heading' : ''}: ${name(el)}`,
      );
    }
  }
  // 4. Touch targets.
  const small = [];
  for (const el of all) {
    if (
      !el.matches(
        'button, a[href], [role="button"], [role="tab"], [role="checkbox"], [role="switch"], [role="combobox"], input:not([type="hidden"]), select, textarea, summary',
      )
    )
      continue;
    if (
      el.matches('p a, li > a:only-child:not([class])') ||
      el.closest('[aria-hidden="true"]')
    )
      continue;
    const r = el.getBoundingClientRect();
    const after = getComputedStyle(el, '::after');
    const extendY =
      after.position === 'absolute'
        ? Math.max(0, -parseFloat(after.top) || 0) * 2
        : 0;
    const extendX =
      after.position === 'absolute'
        ? Math.max(0, -parseFloat(after.left) || 0) * 2
        : 0;
    if (r.height + extendY < 43.5 || r.width + extendX < 43.5)
      small.push(
        `${Math.round(r.width + extendX)}x${Math.round(r.height + extendY)} ${name(el)}`,
      );
  }
  if (small.length)
    warnings.push(
      `${small.length} targets under 44px: ${small.slice(0, 8).join('; ')}`,
    );
  return {
    errors: [...new Set(errors)].slice(0, 30),
    warnings: [...new Set(warnings)].slice(0, 30),
  };
}

let failed = false;
const browser = await chromium.launch();
try {
  for (const deviceId of devices) {
    const device = allDevices[deviceId];
    if (!device) throw new Error(`Unknown device ${deviceId}`);
    const context = await browser.newContext({
      viewport: { width: device.width, height: device.height },
      isMobile: device.isMobile,
      hasTouch: true,
      colorScheme: process.env.SCHEME === 'dark' ? 'dark' : 'light',
    });
    const signIn = await context.request.post(
      `${BASE}/api/auth/sign-in/email`,
      {
        data: { email: admin.email, password: admin.password },
        headers: { origin },
      },
    );
    if (signIn.status() !== 200)
      throw new Error(`Sign-in failed: ${signIn.status()}`);
    const page = await context.newPage();
    for (const route of paths) {
      await page.goto(`${BASE}${route}`);
      await page
        .waitForSelector('h1, [role="dialog"]', { timeout: 30000 })
        .catch(() => {});
      await page.waitForTimeout(1500);
      const file = path.join(
        outDir,
        `${route.replace(/[^a-z0-9]+/gi, '-').replace(/^-|-$/g, '') || 'home'}-${deviceId}.png`,
      );
      await page.screenshot({ path: file, fullPage: true });
      const result = await page.evaluate(audit);
      failed ||= result.errors.length > 0;
      console.log(
        `\n${route} @ ${deviceId} (${device.width}x${device.height}) -> ${file}`,
      );
      for (const error of result.errors) console.log(`  ERROR ${error}`);
      for (const warning of result.warnings) console.log(`  warn  ${warning}`);
      if (!result.errors.length && !result.warnings.length) console.log('  ok');
    }
    await context.close();
  }
} finally {
  await browser.close();
}
process.exit(failed ? 1 : 0);
