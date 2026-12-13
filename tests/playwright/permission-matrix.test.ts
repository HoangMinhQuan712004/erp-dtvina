/// <reference lib="dom" />
import {
  expect,
  test,
  type Browser,
  type BrowserContext,
  type Page,
} from '@playwright/test';

import { BIG_CATALOG, bigMatrix } from '../fixtures/permission-catalog.js';

// The Quyền tab of a role (docs/design/roles-page-ui.md, mục 6) against the running application, at 1440, 1024, 768
// (touch) and 390px: the layout switch, the grid's touch cells, the page inside the viewport. Nothing is saved: editing
// is entered and left with Thoát. The last test swaps the catalog and the role for the 50-module fake catalog in the
// browser only (the server is not touched) and measures a tick, a search and a layout switch.
// Run with APP_URL=http://127.0.0.1:13100/main E2E_EMAIL=… E2E_PASSWORD=… [SCREENSHOTS=dir] [PERF_BUILD=production]
//   pnpm exec playwright test tests/playwright/permission-matrix.test.ts
const applicationUrl = process.env.APP_URL?.replace(/\/$/, '');
const email = process.env.E2E_EMAIL;
const password = process.env.E2E_PASSWORD;
const screenshots = process.env.SCREENSHOTS;
test.skip(
  !applicationUrl || !email || !password,
  'Set APP_URL, E2E_EMAIL and E2E_PASSWORD.',
);

const GRID = /^(Lưới|Grid|网格)$/u;
const OVERVIEW = /^(Tổng quan|Overview|概览)$/u;

async function open(
  browser: Browser,
  width: number,
): Promise<{ context: BrowserContext; page: Page }> {
  const touch = width <= 768;
  const context = await browser.newContext({
    viewport: { width, height: width < 768 ? 844 : 900 },
    hasTouch: touch,
    isMobile: width < 768,
  });
  const response = await context.request.post(
    `${applicationUrl}/api/auth/sign-in/username`,
    {
      data: { username: email, password },
      headers: { origin: new URL(applicationUrl!).origin },
    },
  );
  expect(response.status()).toBe(200);
  const page = await context.newPage();
  return { context, page };
}

const fitsTheViewport = (page: Page) =>
  page
    .locator('html')
    .evaluate(
      (element) =>
        (element as unknown as { scrollWidth: number }).scrollWidth <=
        (element as unknown as { clientWidth: number }).clientWidth,
    );

const tab = (page: Page) => page.locator('[data-permission-layout]');

/** Column headers whose text does not fit (components.md, owner's review rule 6: headers never truncate). */
const cutHeaders = (page: Page) =>
  page.locator('[data-matrix-scroll="grid"] thead th').evaluateAll((cells) =>
    cells
      .filter((cell) => {
        const box = cell as unknown as {
          scrollWidth: number;
          clientWidth: number;
        };
        return box.scrollWidth > box.clientWidth + 1;
      })
      .map((cell) => (cell as unknown as { textContent: string }).textContent),
  );

/** The record header's name and description cut with "…" or wider than their box (Responsive check: they wrap). */
const cutHeader = (page: Page) =>
  page
    .locator(
      '[data-slot="detail-header"] [data-slot="detail-description"], [data-slot="detail-header"] h2',
    )
    .evaluateAll((elements) =>
      elements
        .filter((element) => {
          const box = element as unknown as {
            scrollWidth: number;
            clientWidth: number;
          };
          const style = getComputedStyle(element as unknown as Element);
          return (
            style.textOverflow === 'ellipsis' ||
            style.webkitLineClamp !== 'none' ||
            box.scrollWidth > box.clientWidth + 1
          );
        })
        .map(
          (element) =>
            (element as unknown as { textContent: string }).textContent,
        ),
    );

async function gotoPermissions(page: Page) {
  await page.goto(`${applicationUrl}/settings/permissions`);
  await expect(tab(page)).toBeVisible({ timeout: 30_000 });
}

for (const width of [1440, 1024, 768, 390]) {
  test(`shows the Quyền tab at ${width}px`, async ({ browser }) => {
    const { context, page } = await open(browser, width);
    try {
      await gotoPermissions(page);
      expect(await cutHeader(page)).toEqual([]);
      // A device that never chose: Tổng quan.
      await page.evaluate(() =>
        window.localStorage.removeItem('erp2.roles.permissionLayout'),
      );
      await page.reload();
      await expect(tab(page)).toHaveAttribute(
        'data-permission-layout',
        'overview',
        { timeout: 30000 },
      );
      const toGrid = page.getByRole('button', { name: GRID });
      if (width < 768) {
        // A phone shows Tổng quan only, with no switch.
        await expect(toGrid).toHaveCount(0);
      } else {
        await toGrid.click();
        await expect(tab(page)).toHaveAttribute(
          'data-permission-layout',
          'grid',
        );
        await expect(
          page.locator('[data-matrix-scroll="grid"] table'),
        ).toBeVisible();
        // Remembered on this device.
        await page.reload();
        await expect(tab(page)).toHaveAttribute(
          'data-permission-layout',
          'grid',
          { timeout: 30000 },
        );
        // No edit mode (owner 2026-12-13): whoever may edit has the cells to press at once.
        if ((await page.locator('[data-cell]:not([disabled])').count()) > 0) {
          // The grid hides the rows a filter takes out (display: none, d013518e): measure a cell that is on screen.
          const cell = page.locator('[data-cell]:visible').first();
          if (await cell.count()) {
            const box = await cell.boundingBox();
            expect(box!.width).toBeGreaterThanOrEqual(40);
            expect(box!.height).toBeGreaterThanOrEqual(40);
          }
          expect(await cutHeaders(page)).toEqual([]);
          expect(await cutHeader(page)).toEqual([]);
          expect(await fitsTheViewport(page)).toBe(true);
          if (screenshots)
            await page.screenshot({
              path: `${screenshots}/matrix-grid-edit-${width}.png`,
            });
        }
        if (screenshots)
          await page.screenshot({
            path: `${screenshots}/matrix-grid-${width}.png`,
          });
        await page.getByRole('button', { name: OVERVIEW }).click();
      }
      if (width < 768) {
        // A phone edits on Tổng quan; the header keeps its whole description there too.
        expect(await cutHeader(page)).toEqual([]);
        expect(await fitsTheViewport(page)).toBe(true);
        if (screenshots)
          await page.screenshot({
            path: `${screenshots}/matrix-overview-edit-${width}.png`,
          });
      }
      expect(await fitsTheViewport(page)).toBe(true);
      if (screenshots)
        await page.screenshot({
          path: `${screenshots}/matrix-overview-${width}.png`,
        });
      // Theo module has the same kind of head: the module's name and subtitle wrap there too.
      await page.goto(`${applicationUrl}/settings/permissions?tab=byModule`);
      await expect(
        page.locator('[data-slot="detail-header"] h2').first(),
      ).toBeVisible({ timeout: 30_000 });
      expect(await cutHeader(page)).toEqual([]);
      expect(await fitsTheViewport(page)).toBe(true);
    } finally {
      await context.close();
    }
  });
}

// The catalog with long Vietnamese names, in this browser only (the server is not touched).
const LONG_NAME = 'Phiếu đề nghị thanh toán';
const LONG_CATALOG = {
  ...BIG_CATALOG,
  types: BIG_CATALOG.types.map((type, index) =>
    index === 0 ? { ...type, title: LONG_NAME } : type,
  ),
};

async function withBigCatalog(page: Page, catalog: object = BIG_CATALOG) {
  await page.route(/\/api\/erp\/permissions\/catalog(\?.*)?$/u, (route) =>
    route.fulfill({ json: { data: catalog } }),
  );
  await page.route(
    /\/api\/erp\/permissions\/roles\/([^/?]+)(\?.*)?$/u,
    async (route) => {
      if (route.request().method() !== 'GET') return route.abort();
      const response = await route.fetch();
      const body = (await response.json()) as { data: object };
      return route.fulfill({
        json: {
          data: {
            ...body.data,
            unrestricted: false,
            editable: true,
            matrix: bigMatrix(),
          },
        },
      });
    },
  );
  await page.addInitScript(() => {
    try {
      window.localStorage.setItem('erp2.roles.permissionLayout', 'grid');
    } catch {
      // The test switches by hand below if storage is blocked.
    }
  });
}

test('reads a long name in full on a 768px touch screen', async ({
  browser,
}) => {
  const { context, page } = await open(browser, 768);
  try {
    await withBigCatalog(page, LONG_CATALOG);
    await page.goto(`${applicationUrl}/settings/permissions?granted=0`);
    await expect(tab(page)).toHaveAttribute('data-permission-layout', 'grid', {
      timeout: 30_000,
    });
    const name = page
      .locator('[data-matrix-scroll] tbody th button span')
      .filter({ hasText: LONG_NAME });
    await expect(name).toBeVisible();
    // Neither cut at the side nor clipped below: two lines at most, all of it shown.
    const clipped = await name.evaluate((element) => {
      const box = element as unknown as {
        scrollWidth: number;
        clientWidth: number;
        scrollHeight: number;
        clientHeight: number;
      };
      return (
        box.scrollWidth > box.clientWidth || box.scrollHeight > box.clientHeight
      );
    });
    expect(clipped).toBe(false);
    // Every standard column of the big catalog, risk group included, reads in full.
    expect(await cutHeaders(page)).toEqual([]);
    if (screenshots)
      await page.screenshot({
        path: `${screenshots}/matrix-grid-edit-768-long-name.png`,
      });
  } finally {
    await context.close();
  }
});

function summary(values: readonly number[]) {
  const sorted = [...values].sort((a, b) => a - b);
  const median = sorted[Math.floor(sorted.length / 2)]!;
  return {
    median: Math.round(median * 10) / 10,
    max: Math.round(sorted.at(-1)! * 10) / 10,
  };
}

test('stays smooth on 50 modules: tick, search and layout switch', async ({
  browser,
}) => {
  const { context, page } = await open(browser, 1440);
  try {
    // The catalog and the role come from the fake 50-module catalog, in this browser only.
    await withBigCatalog(page);
    await page.goto(`${applicationUrl}/settings/permissions?granted=0`);
    await expect(tab(page)).toHaveAttribute('data-permission-layout', 'grid', {
      timeout: 30_000,
    });
    // A role the viewer may edit is needed; the first one usually is: its cells are there to press at once.
    await expect(
      page.locator('[data-cell]:not([disabled])').first(),
    ).toBeVisible();
    const results: Record<string, unknown> = {};
    const cdp = await context.newCDPSession(page);
    for (const rate of [1, 4]) {
      await cdp.send('Emulation.setCPUThrottlingRate', { rate });
      const cells = await page.locator('[data-cell]:not([disabled])').count();
      // The grid builds only the rows near the window (performance.md, 18): 50 modules are well over 300 cells, a window holds fewer.
      expect(cells).toBeGreaterThan(100);
      const ticks: number[] = await page.evaluate(
        // Milliseconds from the action to the second animation frame after it: the frame that shows the result.
        async () => {
          const wait = () =>
            new Promise<void>((resolve) =>
              requestAnimationFrame(() =>
                requestAnimationFrame(() => resolve()),
              ),
            );
          const list = [
            ...document.querySelectorAll<HTMLButtonElement>(
              '[data-cell]:not([disabled])',
            ),
          ];
          const times: number[] = [];
          for (let index = 0; index < 20; index += 1) {
            const cell = list[(index * 37) % list.length]!;
            const start = performance.now();
            cell.click();
            await wait();
            times.push(performance.now() - start);
          }
          return times;
        },
      );
      const searches: number[] = await page.evaluate(
        // Milliseconds from the action to the second animation frame after it: the frame that shows the result.
        async () => {
          const wait = () =>
            new Promise<void>((resolve) =>
              requestAnimationFrame(() =>
                requestAnimationFrame(() => resolve()),
              ),
            );
          const input = document.querySelector<HTMLInputElement>(
            '[data-slot="tab-toolbar"] input',
          )!;
          const setter = Object.getOwnPropertyDescriptor(
            HTMLInputElement.prototype,
            'value',
          )!.set!;
          const times: number[] = [];
          for (const text of ['order', '', 'pay', '', 'item', '']) {
            const before = document.querySelectorAll(
              '[data-matrix-scroll="grid"] tbody tr:not([hidden])',
            ).length;
            const start = performance.now();
            setter.call(input, text);
            input.dispatchEvent(new Event('input', { bubbles: true }));
            // Wait until the rows shown change (the grid hides the rows the search drops instead of removing them).
            for (let frame = 0; frame < 120; frame += 1) {
              await wait();
              if (
                document.querySelectorAll(
                  '[data-matrix-scroll="grid"] tbody tr:not([hidden])',
                ).length !== before
              )
                break;
            }
            times.push(performance.now() - start);
          }
          return times;
        },
      );
      const opens: number[] = await page.evaluate(
        // Opening a module writes `m` to the address: the rows must not all render again for it.
        async () => {
          const wait = () =>
            new Promise<void>((resolve) =>
              requestAnimationFrame(() =>
                requestAnimationFrame(() => resolve()),
              ),
            );
          const names = [
            ...document.querySelectorAll<HTMLButtonElement>(
              '[data-matrix-scroll="grid"] tbody tr:not([hidden]) th button[title]',
            ),
          ];
          const times: number[] = [];
          for (let index = 0; index < 6; index += 1) {
            const before = window.location.search;
            const start = performance.now();
            names[(index * 7 + 3) % names.length]!.click();
            for (let frame = 0; frame < 120; frame += 1) {
              await wait();
              if (window.location.search !== before) break;
            }
            await wait();
            times.push(performance.now() - start);
          }
          return times;
        },
      );
      // The search written to the address while modules open one after another, with a draft unsaved: none of
      // these leaves the draft, so the page never asks to discard it (two changes in flight used to).
      await expect(page.getByRole('alertdialog')).toHaveCount(0);
      const switches: number[] = [];
      for (let round = 0; round < 3; round += 1)
        for (const [name, layout] of [
          [OVERVIEW, 'overview'],
          [GRID, 'grid'],
        ] as const) {
          const button = page.getByRole('button', { name });
          const elapsed = await button.evaluate(async (element, target) => {
            const wait = () =>
              new Promise<void>((resolve) =>
                requestAnimationFrame(() =>
                  requestAnimationFrame(() => resolve()),
                ),
              );
            const start = performance.now();
            (element as HTMLButtonElement).click();
            while (
              document
                .querySelector('[data-permission-layout]')
                ?.getAttribute('data-permission-layout') !== target
            )
              await wait();
            await wait();
            return performance.now() - start;
          }, layout);
          switches.push(elapsed);
        }
      results[`cpu x${rate}`] = {
        cells,
        tick: summary(ticks),
        search: summary(searches),
        openModule: summary(opens),
        layoutSwitch: summary(switches),
      };
    }
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: 1 });
    test.info().annotations.push({
      type: 'performance',
      description: JSON.stringify(results),
    });
    console.log(`PERF ${JSON.stringify(results)}`);
    // A tick paints within what a person does not notice (100ms, RAIL) on the development build at full speed.
    expect(
      (results['cpu x1'] as { tick: { median: number } }).tick.median,
    ).toBeLessThan(100);
    // On the production build (PERF_BUILD=production, see .agents/rules/permission-matrix.md) a 4x slower CPU still
    // searches within a second and switches the layout within 0.6s.
    if (process.env.PERF_BUILD === 'production') {
      const slow = results['cpu x4'] as {
        search: { median: number };
        layoutSwitch: { median: number };
      };
      expect(slow.search.median).toBeLessThan(1000);
      expect(slow.layoutSwitch.median).toBeLessThan(600);
    }
  } finally {
    await context.close();
  }
});

test('shows one tab body at a time and one detail after switching tabs and roles (owner 2026-12-13, performance)', async ({
  browser,
}) => {
  const { context, page } = await open(browser, 1440);
  try {
    await page.goto(`${applicationUrl}/settings/permissions?role=member`);
    await expect(tab(page)).toBeVisible({ timeout: 30_000 });
    const panes = page.locator('[data-detail-pane]');
    const history = page.getByText('Khoảng thời gian', { exact: true });
    // Three visits to Nhật ký and back: a tab left behind its body once (a keyed panel in the tab switch).
    for (let visit = 0; visit < 3; visit += 1) {
      await page.getByRole('tab', { name: /Nhật ký/u }).click();
      await expect(history).toHaveCount(1, { timeout: 30_000 });
      await page.getByRole('tab', { name: /^Quyền/u }).click();
      await expect(tab(page)).toBeVisible({ timeout: 30_000 });
      await expect(history).toHaveCount(0);
    }
    await expect(panes).toHaveCount(1);
    // Another role: one matrix, the row marked, the address follows (the page shows the change first).
    const other = page
      .locator('[data-list-row]:not([aria-current])')
      .filter({ hasText: /Kế toán trưởng/u });
    await other.first().click();
    await expect(page.locator('[data-list-row][aria-current]')).toContainText(
      'Kế toán trưởng',
    );
    await expect(page).toHaveURL(/role=ke-toan-truong/u, { timeout: 5_000 });
    await expect(page.locator('[data-permission-layout]')).toHaveCount(1);
    // Back returns to the role before, and the page and the address agree.
    await page.goBack();
    await expect(page).toHaveURL(/role=member/u, { timeout: 5_000 });
    await expect(page.locator('[data-list-row][aria-current]')).toContainText(
      'Thành viên',
    );
    await expect(page.locator('[data-permission-layout]')).toHaveCount(1);
    await page.goForward();
    await expect(page).toHaveURL(/role=ke-toan-truong/u);
    await expect(page.locator('[data-list-row][aria-current]')).toContainText(
      'Kế toán trưởng',
    );
  } finally {
    await context.close();
  }
});
