/// <reference lib="dom" />
import { expect, test, type Page } from '@playwright/test';

// A long list keeps its toolbar and its column heads in view while the page scrolls (docs/design/table.md, "Thanh công cụ
// và hàng tiêu đề dính"). Before the fix the table container was `overflow-x: auto`, so after 196 rows of the account
// tree the heads sat thousands of pixels above the screen. Read-only: it opens lists and scrolls. Run with
//   APP_URL=http://127.0.0.1:13100/main E2E_EMAIL=… E2E_PASSWORD=… pnpm exec playwright test tests/playwright/table-sticky-head.test.ts
const applicationUrl = process.env.APP_URL?.replace(/\/$/, '');
const username = process.env.E2E_EMAIL;
const password = process.env.E2E_PASSWORD;
test.skip(
  !applicationUrl || !username || !password,
  'Set APP_URL, E2E_EMAIL and E2E_PASSWORD.',
);

async function signIn(page: Page) {
  const response = await page.request.fetch(
    `${applicationUrl}/api/auth/sign-in/username`,
    {
      method: 'POST',
      data: { username, password },
      headers: { origin: new URL(applicationUrl!).origin },
    },
  );
  expect(response.ok()).toBe(true);
}

// Scrolls the page's own scroll box (the nearest vertical scroller above the table) to its end and measures.
async function scrollToEnd(page: Page) {
  return page.evaluate(() => {
    const head = document.querySelector('table thead th')!;
    const toolbar = document.querySelector('[data-slot="data-table-toolbar"]');
    let box: HTMLElement | null = (toolbar ?? head) as HTMLElement;
    while (
      box &&
      !(
        box.scrollHeight > box.clientHeight + 5 &&
        /auto|scroll/.test(getComputedStyle(box).overflowY)
      )
    ) {
      box = box.parentElement;
    }
    if (!box) return { scrolled: false } as const;
    box.scrollTop = box.scrollHeight;
    return {
      scrolled: true,
      scrollTop: box.scrollTop,
      boxTop: box.getBoundingClientRect().top,
    } as const;
  });
}

const measure = (page: Page) =>
  page.evaluate(() => {
    const head = document
      .querySelector('table thead th')!
      .getBoundingClientRect();
    const toolbar = document
      .querySelector('[data-slot="data-table-toolbar"]')
      ?.getBoundingClientRect();
    return {
      headTop: head.top,
      toolbarTop: toolbar?.top ?? null,
      toolbarBottom: toolbar?.bottom ?? null,
    };
  });

const PATHS = [
  { path: '/accounting/accounts', open: 'Mở hết', wide: true },
  { path: '/sales/customers', wide: true },
  { path: '/sales/items', wide: true },
];

for (const width of [1440, 1024, 768]) {
  for (const { path, open } of PATHS) {
    test(`toolbar and heads stay in view after scrolling: ${path} at ${width}px`, async ({
      page,
    }) => {
      await page.setViewportSize({ width, height: 700 });
      await signIn(page);
      await page.goto(`${applicationUrl}${path}`);
      await page.waitForSelector('table thead th[data-column]');
      if (open) {
        await page.getByRole('button', { name: open }).click();
        // The whole tree is drawn progressively; wait until it is all there.
        await expect
          .poll(() => page.locator('tbody tr').count(), { timeout: 20_000 })
          .toBeGreaterThan(100);
      }
      await page.waitForTimeout(800);
      const moved = await scrollToEnd(page);
      expect(moved.scrolled, 'the list is long enough to scroll').toBe(true);
      await page.waitForTimeout(400);
      const seen = await measure(page);
      // The toolbar sits at the top of the page's scroll box, the heads right under it.
      const boxTop = moved.scrolled ? moved.boxTop : 0;
      expect(
        Math.abs((seen.toolbarTop ?? boxTop) - boxTop),
      ).toBeLessThanOrEqual(2);
      const under = seen.toolbarBottom ?? boxTop;
      expect(Math.abs(seen.headTop - under)).toBeLessThanOrEqual(14);
      expect(seen.headTop).toBeGreaterThanOrEqual(boxTop - 1);
      expect(seen.headTop).toBeLessThan(boxTop + 120);
    });
  }
}

test('the account tree: "Gập hết" can be pressed from the bottom of 196 rows', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 700 });
  await signIn(page);
  await page.goto(`${applicationUrl}/accounting/accounts`);
  await page.waitForSelector('table thead th[data-column]');
  await page.getByRole('button', { name: 'Mở hết' }).click();
  await expect
    .poll(() => page.locator('tbody tr').count(), { timeout: 20_000 })
    .toBeGreaterThan(100);
  const rowsOpen = await page.locator('tbody tr').count();
  await scrollToEnd(page);
  await page.waitForTimeout(400);
  const collapse = page.getByRole('button', { name: 'Gập hết' });
  await expect(collapse).toBeInViewport();
  await collapse.click();
  await expect
    .poll(() => page.locator('tbody tr').count(), { timeout: 20_000 })
    .toBeLessThan(rowsOpen);
});

test('a table wider than its place still scrolls sideways and its heads stay in view', async ({
  page,
}) => {
  await page.setViewportSize({ width: 768, height: 700 });
  await signIn(page);
  await page.goto(`${applicationUrl}/sales/items`);
  await page.waitForSelector('table thead th[data-column]');
  await page.waitForTimeout(1500);
  const container = page.locator(
    '[data-slot="data-table"] [data-slot="table-container"]',
  );
  const wide = await container.evaluate(
    (element) => element.scrollWidth > element.clientWidth + 1,
  );
  test.skip(!wide, 'the items table fits at this width');
  await container.evaluate((element) => element.scrollTo({ left: 120 }));
  await page.waitForTimeout(300);
  expect(
    await container.evaluate((element) => element.scrollLeft),
  ).toBeGreaterThan(50);
  const moved = await scrollToEnd(page);
  await page.waitForTimeout(400);
  const seen = await measure(page);
  const boxTop = moved.scrolled ? moved.boxTop : 0;
  expect(seen.headTop).toBeGreaterThanOrEqual(boxTop - 1);
  expect(seen.headTop).toBeLessThan(boxTop + 120);
});

// Column lines (owner, 2026-11-28): a head's right edge lines up with its body cells' right edge, and nothing is drawn at
// the table's outer left and right edges. Measured on the ::after each cell draws, scrolled down and sideways.
for (const { path, width } of [
  { path: '/sales/customers', width: 1440 },
  { path: '/sales/items', width: 1024 },
  { path: '/sales/items', width: 768 },
]) {
  test(`column lines are level from head to body and absent at the outer edges: ${path} at ${width}px`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 700 });
    await signIn(page);
    await page.goto(`${applicationUrl}${path}`);
    await page.waitForSelector('table thead th[data-column]');
    await page.waitForTimeout(1200);
    const read = () =>
      page.evaluate(() => {
        const line = (cell: Element) => {
          const style = getComputedStyle(cell, '::after');
          return style.content === 'none' ? null : style.width;
        };
        const heads = [...document.querySelectorAll('thead th')];
        const row = document.querySelector('tbody tr');
        const cells = row ? [...row.querySelectorAll('td')] : [];
        const rightOf = (cell: Element) => cell.getBoundingClientRect().right;
        const level = heads.every((head, index) => {
          const cell = cells[index];
          return !cell || Math.abs(rightOf(head) - rightOf(cell)) <= 1;
        });
        const last = cells.at(-1);
        return {
          level,
          width: line(cells[0]!),
          lastCell: last ? line(last) : null,
          borderRight: getComputedStyle(cells[0]!).borderRightWidth,
        };
      });
    const before = await read();
    expect(before.level).toBe(true);
    expect(before.width).toBe('1px');
    expect(before.lastCell).toBeNull();
    // Scroll down and sideways: the head's line must still be level with the body's.
    await page.mouse.wheel(0, 300);
    await page.evaluate(() => {
      const box = document.querySelector(
        '[data-slot="data-table"] [data-slot="table-container"][data-scroll-x]',
      );
      if (box) box.scrollLeft = 120;
    });
    await page.waitForTimeout(400);
    expect((await read()).level).toBe(true);
  });
}
