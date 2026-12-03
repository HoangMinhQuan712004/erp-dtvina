// Chụp từng khung của ba mockup v2 ra PNG và đo: chữ tràn, thanh cuộn ngang, nút dưới 44 px ở 390.
import { chromium } from '@playwright/test';
const F = [['a', 'v2-a-dong-viec'], ['b', 'v2-b-ban-quyet-dinh'], ['c', 'v2-c-the-giau-noi-dung']];
const OUT = 'storage/ui-workflow/inbox-redo';
const browser = await chromium.launch();
try {
  for (const [k, f] of F) {
    const page = await browser.newPage({ viewport: { width: 1480, height: 1000 } });
    await page.goto('file://' + process.cwd() + `/docs/design/mockups/inbox-redo/${f}.html`);
    const ids = await page.$$eval('.frame', (e) => e.map((x) => x.id));
    for (const id of ids) {
      const el = await page.$('#' + id);
      const name = `v2-${k}-${id.replace('f-', '')}`;
      await el.screenshot({ path: `${OUT}/${name}.png` });
      const rep = await el.evaluate((root) => {
        const out = { hscroll: root.scrollWidth > root.clientWidth + 1, clipped: [], small: [] };
        const isPhone = root.classList.contains('phone');
        for (const n of root.querySelectorAll('*')) {
          const cs = getComputedStyle(n);
          if (cs.overflowX === 'auto' || cs.overflow === 'hidden') continue;
          if (n.children.length === 0 && n.textContent.trim() && n.scrollWidth > n.clientWidth + 1 && cs.textOverflow !== 'ellipsis' && cs.display !== 'inline') out.clipped.push(n.textContent.trim().slice(0, 40));
          if (isPhone && n.tagName === 'BUTTON') { const r = n.getBoundingClientRect(); if (r.height < 43.5 || r.width < 43.5) out.small.push(n.textContent.trim().slice(0, 20) + ' ' + Math.round(r.width) + 'x' + Math.round(r.height)); }
        }
        return out;
      });
      console.log(name, JSON.stringify(rep));
    }
    await page.close();
  }
} finally { await browser.close(); }
