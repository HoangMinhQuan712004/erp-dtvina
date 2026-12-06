/// <reference lib="dom" />
import { expect, test } from '@playwright/test';

// The tick column of a list (owner 2026-12-06: the column line ran over the tick): 40px wide (44 under a finger), the box in the
// middle of its cell with at least 8px each side, the head's box in line with the rows', and the text of the next column at least 8px
// right of the line. Lists with a tick column: the journal entries.
// Run with APP_URL=https://…/main E2E_EMAIL=… E2E_PASSWORD=… [E2E_WIDTH=1440]
const applicationUrl = process.env.APP_URL?.replace(/\/$/, '');
const username = process.env.E2E_EMAIL;
const password = process.env.E2E_PASSWORD;
test.skip(
  !applicationUrl || !username || !password,
  'Set APP_URL, E2E_EMAIL and E2E_PASSWORD.',
);
const WIDTH = Number(process.env.E2E_WIDTH ?? 1440);
test.use({
  actionTimeout: 15_000,
  viewport: { width: WIDTH, height: WIDTH < 800 ? 900 : 1000 },
  hasTouch: WIDTH < 800,
});
const LISTS = ['/accounting/journal-entries'];

for (const path of LISTS)
  test(`the tick column of ${path} keeps its box clear of the line and the text clear of it`, async ({
    page,
  }) => {
    const origin = new URL(applicationUrl!).origin;
    const response = await page.request.post(
      `${applicationUrl}/api/auth/sign-in/username`,
      { data: { username, password }, headers: { origin } },
    );
    expect(response.status()).toBe(200);
    await page.goto(`${applicationUrl}${path}`);
    await page.waitForLoadState('networkidle');
    await page.waitForTimeout(3000);
    const heads = await page.locator('[data-slot=data-table] thead th').count();
    test.skip(heads === 0, 'A card list has no tick column.');
    await page.waitForSelector('[data-slot=data-table] tbody tr td', {
      timeout: 30_000,
    });
    await page.waitForTimeout(1500);
    const m = await page.evaluate(() => {
      const table = document.querySelector<HTMLElement>('[data-slot=data-table]')!;
      const headCell = table.querySelector<HTMLElement>('thead th[data-column=select]');
      const row = table.querySelector('tbody tr')!;
      const bodyCell = row.children[0] as HTMLElement;
      const next = row.children[1] as HTMLElement;
      const box = (cell: HTMLElement | null) => {
        const c = cell?.querySelector<HTMLElement>('[role=checkbox]');
        if (!cell || !c) return null;
        const cell0 = cell.getBoundingClientRect();
        const r = c.getBoundingClientRect();
        // Under a finger the hit area is 44px; the drawn box is its 16-20px centre.
        return {
          width: Math.round(cell0.width),
          left: r.left - cell0.left,
          right: cell0.right - r.right,
          centreX: (r.left + r.right) / 2 - (cell0.left + cell0.right) / 2,
        };
      };
      const range = document.createRange();
      let node: Node | null = null;
      const walk = (n: Node) => {
        for (const child of n.childNodes) {
          if (node) return;
          if (child.nodeType === 3 && child.textContent!.trim()) node = child;
          else walk(child);
        }
      };
      walk(next);
      let textGap = 99;
      if (node) {
        range.selectNodeContents(node);
        textGap = range.getBoundingClientRect().left - bodyCell.getBoundingClientRect().right;
      }
      // Rule 30: a one-line row is 32px (44 under a finger); the tick and the first line share one centre even when a cell wraps.
      const rows = [...table.querySelectorAll<HTMLElement>('tbody tr')];
      const lowest = Math.min(...rows.map((r) => r.getBoundingClientRect().height));
      const offsets = rows.slice(0, 40).flatMap((r) => {
        const tick = r.querySelector<HTMLElement>('td[data-column=select] [role=checkbox]');
        const chip = r.querySelector<HTMLElement>('td:nth-child(3) > *');
        if (!tick || !chip) return [];
        const a = tick.getBoundingClientRect();
        const b = chip.getBoundingClientRect();
        return [Math.abs((a.top + a.bottom) / 2 - (b.top + b.bottom) / 2)];
      });
      return {
        head: box(headCell),
        body: box(bodyCell),
        textGap,
        lowest,
        worstOffset: offsets.length ? Math.max(...offsets) : 0,
      };
    });
    expect(m.body).not.toBeNull();
    const coarse = WIDTH < 800;
    for (const b of [m.head, m.body]) {
      expect(b).not.toBeNull();
      expect(b!.width).toBeGreaterThanOrEqual(coarse ? 43 : 39);
      expect(Math.abs(b!.centreX)).toBeLessThanOrEqual(1.5);
      // A finger's hit area fills the cell, so the clear room is measured on the mouse layout only.
      if (!coarse) {
        expect(b!.left).toBeGreaterThanOrEqual(8);
        expect(b!.right).toBeGreaterThanOrEqual(8);
      }
    }
    expect(Math.abs(m.head!.centreX - m.body!.centreX)).toBeLessThanOrEqual(1);
    expect(m.textGap).toBeGreaterThanOrEqual(8);
    expect(m.lowest).toBeLessThanOrEqual(coarse ? 46 : 34);
    // The second column's content (a chip or a text) is centred on the tick's line, not on the whole row.
    expect(m.worstOffset).toBeLessThanOrEqual(coarse ? 12 : 4);
  });
