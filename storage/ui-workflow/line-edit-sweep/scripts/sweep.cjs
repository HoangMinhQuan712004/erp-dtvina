// node sweep.cjs <TAG> <OUTDIR> [screenIds comma] [widths comma]
const fs = require('fs');
const path = require('path');
const { open, BASE } = require('./lib.cjs');
const auditSrc = fs.readFileSync(path.join(__dirname, 'audit-fn.js'), 'utf8');
const screens = require('./screens.cjs');

const [TAG, OUT, ONLY, WIDTHS] = process.argv.slice(2);
const widths = (WIDTHS || '1780,1440,1280,1024,768,390').split(',').map(Number);
const only = ONLY && ONLY !== 'all' ? ONLY.split(',') : null;
fs.mkdirSync(OUT, { recursive: true });

// Variants: [width, dark]
const variants = [];
for (const w of widths) variants.push([w, false]);
for (const w of [1440, 390]) if (widths.includes(w)) variants.push([w, true]);

async function pickAll(page, container, max) {
  // Fill every empty catalog picker of the container with the option of the longest name among the first ones.
  for (let n = 0; n < max; n++) {
    const empties = container.locator('[data-slot=catalog-picker]:not([disabled])');
    const count = await empties.count();
    let done = true;
    for (let i = 0; i < count; i++) {
      const b = empties.nth(i);
      const txt = ((await b.textContent()) || '').trim();
      if (/^(Chọn|Chọn…|…)/.test(txt) || txt === '') {
        try {
          await b.scrollIntoViewIfNeeded({ timeout: 2000 });
          await b.click({ timeout: 3000 });
          await page.waitForSelector('[role=option]', { timeout: 4000 });
          await page.waitForTimeout(300);
          const idx = await page.evaluate(() => {
            const opts = [...document.querySelectorAll('[role=option]')].slice(0, 25);
            let best = 0, len = -1;
            opts.forEach((o, i) => { const l = (o.getAttribute('title') || o.textContent || '').length; if (l > len) { len = l; best = i; } });
            return best;
          });
          await page.locator('[role=option]').nth(idx).click({ timeout: 3000 });
          await page.waitForTimeout(350);
          if (await page.locator('[role=option]').count()) { await page.keyboard.press('Escape'); await page.waitForTimeout(250); }
          done = false;
          break;
        } catch (e) {
          await page.keyboard.press('Escape').catch(() => {});
          await page.waitForTimeout(150);
        }
      }
    }
    if (done) break;
  }
}

async function fillHead(page) {
  for (let n = 0; n < 8; n++) {
    const done = await page.evaluate(() => {
      const root = document.querySelector('[role=dialog]') || document.querySelector('main') || document.body;
      const el = [...root.querySelectorAll('button[role=combobox]')].find((b) => !b.closest('[data-slot=doc-lines],[data-slot=lines-editor]') && !b.disabled && /^(Chọn|Chọn…)/.test((b.textContent || '').trim()) && !b.closest('nav'));
      if (!el) return true;
      el.setAttribute('data-fill', '1');
      return false;
    });
    if (done) break;
    const b = page.locator('[data-fill="1"]').first();
    try {
      await b.scrollIntoViewIfNeeded({ timeout: 1500 });
      await b.click({ timeout: 2500 });
      await page.waitForSelector('[role=option]', { timeout: 3000 });
      await page.locator('[role=option]').first().click({ timeout: 2500 });
      await page.waitForTimeout(400);
    } catch (e) { await page.keyboard.press('Escape').catch(() => {}); }
    await page.evaluate(() => document.querySelectorAll('[data-fill]').forEach((e) => e.removeAttribute('data-fill')));
  }
}

async function expandAll(page) {
  for (let pass = 0; pass < 3; pass++) {
    const n = await page.evaluate(() => {
      let c = 0;
      for (const b of document.querySelectorAll('main button[aria-expanded="false"], [role=dialog] button[aria-expanded="false"], [data-slot=document-frame] button[aria-expanded="false"]')) {
        if (b.closest('nav,[data-slot=sidebar]')) continue;
        if (b.getAttribute('aria-haspopup')) continue;
        if (b.closest('[data-slot=doc-lines]')) continue;
        b.click(); c++;
      }
      return c;
    });
    if (!n) break;
    await page.waitForTimeout(500);
  }
}

const reportFile = path.join(OUT, `report-${TAG}.json`);
const report = fs.existsSync(reportFile) ? JSON.parse(fs.readFileSync(reportFile, 'utf8')) : {};
const flush = () => fs.writeFileSync(reportFile, JSON.stringify(report, null, 1));
(async () => {
  for (const [width, dark] of variants) {
    const touch = width <= 768 ? width < 1024 : false;
    const hasTouch = width <= 768;
    const { browser, context, page: firstPage } = await open({ width, height: width <= 390 ? 844 : 900, dark, touch: hasTouch });
    try {
      for (const s of screens) {
        if (only && !only.includes(s.id)) continue;
        // A fresh page per screen: a dirty draft's beforeunload would keep the old one from leaving.
        const page = await context.newPage();
        page.on('dialog', (d) => d.accept().catch(() => {}));
        const key = `${s.id}-${width}${dark ? '-dark' : ''}`;
        try {
          await page.goto(`${BASE}${s.path}`, { waitUntil: 'domcontentloaded' });
          const waitFor = s.wait || '[data-slot=doc-lines],[data-slot=lines-editor],[role=dialog] button[aria-expanded],[data-slot=doc-section]';
          try { await page.waitForSelector(waitFor, { timeout: 15000 }); } catch (e) {
            await page.reload({ waitUntil: 'domcontentloaded' });
            await page.waitForSelector(waitFor, { timeout: 30000 });
          }
          await page.waitForTimeout(1200);
          if (s.before) await s.before(page, { width, hasTouch });
          await fillHead(page);
          await expandAll(page);
          await page.waitForTimeout(500);
          // the add buttons: one new line in each table that has none (so the row is seen)
          const addSel = '[data-slot=doc-line-add] button, [data-slot=lines-footer] button, [data-slot=lines-empty] button';
          let marks = await page.evaluate(() => {
            const out = [];
            document.querySelectorAll('[data-slot=doc-lines],[data-slot=lines-editor]').forEach((e, i) => { e.setAttribute('data-sweep', String(i)); out.push(i); });
            return out;
          });
          for (const m of marks) {
            const c = page.locator(`[data-sweep="${m}"]`);
            if (!(await c.count())) continue;
            const hasRow = await c.locator('[data-doc-row],li,tbody tr').count();
            if (!hasRow || s.addLines) {
              const add = c.locator(addSel).first();
              const times = hasRow ? 0 : 1;
              for (let k = 0; k < times; k++) {
                try { await add.scrollIntoViewIfNeeded({ timeout: 2000 }); await add.click({ timeout: 3000 }); await page.waitForTimeout(500); } catch (e) {}
              }
            }
            await pickAll(page, c, 12);
          }
          await page.waitForTimeout(500);
          marks = await page.evaluate(() => [...document.querySelectorAll('[data-sweep]')].map((e) => e.getAttribute('data-sweep')));
          let idx = 0;
          for (const m of marks) {
            const c = page.locator(`[data-sweep="${m}"]`);
            const visible = await c.isVisible().catch(() => false);
            if (!visible) continue;
            await c.scrollIntoViewIfNeeded().catch(() => {});
            await page.waitForTimeout(250);
            const box = await c.boundingBox();
            if (!box) continue;
            const file = `${s.id}-t${idx}-${width}${dark ? '-dark' : ''}-${TAG}.png`;
            const vp = page.viewportSize();
            const pad = 12;
            const clip = { x: Math.max(0, box.x - pad), y: Math.max(0, box.y - pad), width: Math.min(vp.width, box.width + pad * 2), height: Math.min(900, box.height + pad * 2) };
            await page.screenshot({ path: path.join(OUT, file), clip });
            const issues = await page.evaluate(`(${auditSrc})`).then((fn) => null).catch(() => null);
            const found = await page.evaluate(new Function('arg', `return (${auditSrc})(arg)`), { mark: m, touch: hasTouch && width < 1024 });
            report[`${s.id}-t${idx}-${width}${dark ? '-dark' : ''}`] = { file, w: Math.round(box.width), h: Math.round(box.height), issues: found };
            idx++;
          }
          // the detail panel of the first line that has one
          const sel = page.locator('[data-doc-select]').first();
          if (await sel.count()) {
            try {
              await sel.scrollIntoViewIfNeeded({ timeout: 2000 });
              await sel.click({ timeout: 3000 });
              await page.waitForTimeout(700);
              const mark = await page.evaluate(() => {
                const p = document.querySelector('[role=region][aria-label^="Chi tiết dòng"], [data-doc-detail-sheet]');
                if (!p) return null;
                p.setAttribute('data-sweep', 'panel');
                return true;
              });
              if (mark) {
                const c = page.locator('[data-sweep="panel"]');
                await pickAll(page, c, 6);
                await c.scrollIntoViewIfNeeded().catch(() => {});
                const box = await c.boundingBox();
                if (box) {
                  const vp = page.viewportSize();
                  const file = `${s.id}-panel-${width}${dark ? '-dark' : ''}-${TAG}.png`;
                  await page.screenshot({ path: path.join(OUT, file), clip: { x: Math.max(0, box.x - 8), y: Math.max(0, box.y - 8), width: Math.min(vp.width, box.width + 16), height: Math.min(vp.height, box.height + 16) } });
                  const found = await page.evaluate(new Function('arg', `return (${auditSrc})(arg)`), { mark: 'panel', touch: hasTouch && width < 1024 });
                  report[`${s.id}-panel-${width}${dark ? '-dark' : ''}`] = { file, w: Math.round(box.width), h: Math.round(box.height), issues: found };
                }
              }
            } catch (e) {}
          }
          if (idx === 0) report[key] = { file: null, issues: ['no table found'] };
        } catch (e) {
          report[key] = { file: null, issues: [`ERROR ${String(e.message).split('\n')[0]}`] };
        }
        flush();
        await page.close().catch(() => {});
      }
    } finally {
      await browser.close();
    }
  }
  flush();
  const bad = Object.entries(report).filter(([, v]) => v.issues.length);
  console.log(`tables captured: ${Object.values(report).filter((v) => v.file).length}, with issues: ${bad.length}`);
  for (const [k, v] of bad) console.log(k, '\n  ' + v.issues.join('\n  '));
})();
