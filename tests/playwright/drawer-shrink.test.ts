/// <reference lib="dom" />
import { expect, test, type Page } from '@playwright/test';

// Every drawer shrinks to 30rem, and what is in it is laid out by the drawer's width (owner 2026-12-06; docs/design/
// drawer.md "Co giãn" 3 and 7; .agents/rules/record-layout.md rule 34).
//   1  Dragging the left edge of a sales invoice's drawer and of a dunning notice's drawer to the far right stops at
//      480px (30rem), never at the default width.
//   2  At 480px nothing sideways: the drawer has no horizontal scroll, no element of it crosses its edges outside a
//      scroller of its own, and the last column of every table in it ends inside the drawer (or its scroller).
//   3  Double-clicking the edge returns to the default width.
// Run with APP_URL=https://…/main E2E_EMAIL=… E2E_PASSWORD=… (staging), then
//   pnpm exec playwright test tests/playwright/drawer-shrink.test.ts
const applicationUrl = process.env.APP_URL?.replace(/\/$/, '');
const username = process.env.E2E_EMAIL;
const password = process.env.E2E_PASSWORD;
test.skip(
  !applicationUrl || !username || !password,
  'Set APP_URL, E2E_EMAIL and E2E_PASSWORD.',
);
test.describe.configure({ mode: 'serial' });
test.use({ actionTimeout: 15_000, viewport: { width: 1440, height: 900 } });

const MIN = 480;
const SCREENS = [
  { name: 'sales invoice', list: '/sales/sales-invoices' },
  { name: 'dunning notice', list: '/accounting/dunnings' },
  { name: 'journal entry', list: '/accounting/journal-entries' },
  { name: 'payment entry', list: '/accounting/payment-entries' },
];

async function signIn(page: Page): Promise<void> {
  const origin = new URL(applicationUrl!).origin;
  const response = await page.request.post(
    `${applicationUrl}/api/auth/sign-in/username`,
    { data: { username, password }, headers: { origin } },
  );
  expect(response.status()).toBe(200);
}

for (const screen of SCREENS) {
  test(`${screen.name}: the drawer drags down to 480px with nothing sideways`, async ({
    page,
  }) => {
    await signIn(page);
    await page.goto(`${applicationUrl}${screen.list}`);
    await page
      .locator('main tbody tr')
      .first()
      .locator('a, button')
      .first()
      .click();
    const panel = page.locator('[data-slot=route-overlay-content]').last();
    await panel.waitFor({ timeout: 30_000 });
    await page.waitForLoadState('networkidle').catch(() => undefined);
    await page.waitForTimeout(1000);
    // The test account may have left this drawer at full size; the edge only exists on a drawer that is not.
    const pressed = panel.locator('[data-slot=drawer-expand][aria-pressed=true]');
    if (await pressed.count()) await pressed.first().click();
    const handle = page.locator('[data-slot=drawer-resize-handle]').last();
    await handle.waitFor();

    // A width kept by an earlier drag would be taken for the default: a double click first returns to the real one.
    await handle.dblclick();
    await page.waitForTimeout(400);
    const defaultWidth = Math.round((await panel.boundingBox())!.width);
    expect(defaultWidth).toBeGreaterThan(MIN);

    // 1: drag the edge to the far right of the window.
    const edge = (await handle.boundingBox())!;
    await page.mouse.move(edge.x + edge.width / 2, 300);
    await page.mouse.down();
    await page.mouse.move(1400, 300, { steps: 10 });
    await page.mouse.up();
    await page.waitForTimeout(400);
    expect(Math.round((await panel.boundingBox())!.width)).toBe(MIN);

    // 2: nothing sideways.
    const result = await panel.evaluate((root) => {
      const p = root.getBoundingClientRect();
      const inScroller = (node: Element) => {
        for (let o = node.parentElement; o && o !== root; o = o.parentElement) {
          const s = getComputedStyle(o);
          if (
            /(auto|scroll|hidden)/.test(s.overflowX) &&
            o.getBoundingClientRect().right <= p.right + 1
          )
            return true;
        }
        return false;
      };
      const crossing: string[] = [];
      for (const node of root.querySelectorAll('*')) {
        if (node.getAttribute('data-slot') === 'drawer-resize-handle') continue;
        const r = node.getBoundingClientRect();
        if (r.width === 0 || r.height === 0) continue;
        if ((r.right > p.right + 1 || r.left < p.left - 1) && !inScroller(node))
          crossing.push(`${node.tagName.toLowerCase()} ${Math.round(r.left)}-${Math.round(r.right)}`);
      }
      const cut: string[] = [];
      for (const table of root.querySelectorAll('table')) {
        const cells = [...table.querySelectorAll('tr:first-child > *')].filter(
          (c) => c.getBoundingClientRect().width > 0,
        );
        const last = cells.at(-1);
        if (last && last.getBoundingClientRect().right > p.right + 1 && !inScroller(last))
          cut.push(last.textContent?.trim().slice(0, 20) ?? '');
      }
      return {
        scroll: root.scrollWidth - root.clientWidth,
        page: document.documentElement.scrollWidth - innerWidth,
        crossing: crossing.slice(0, 5),
        cut,
      };
    });
    expect(result.scroll).toBeLessThanOrEqual(1);
    expect(result.page).toBeLessThanOrEqual(0);
    expect(result.crossing).toEqual([]);
    expect(result.cut).toEqual([]);

    // 3: a double click returns to the default width.
    await handle.dblclick();
    await page.waitForTimeout(400);
    expect(Math.round((await panel.boundingBox())!.width)).toBe(defaultWidth);
  });
}
