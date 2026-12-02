/// <reference lib="dom" />
import { expect, test } from '@playwright/test';

// Owner's review of 2026-11-28: on a wide screen (about 1850 px) "Webs…", "Trạng t…", "Cập n…" were cut while a wide empty
// strip sat between the last column and the column-settings button. Headings must never be cut while the table has room,
// and spare width goes to the columns (Tên first) before the filler cell. Read-only: it only opens lists, cold and after a
// reload with the font cached. Run with
//   APP_URL=http://127.0.0.1:13100/main E2E_EMAIL=… E2E_PASSWORD=… pnpm exec playwright test tests/playwright/table-wide-headings.test.ts
const applicationUrl = process.env.APP_URL?.replace(/\/$/, '');
const username = process.env.E2E_EMAIL;
const password = process.env.E2E_PASSWORD;
test.skip(
  !applicationUrl || !username || !password,
  'Set APP_URL, E2E_EMAIL and E2E_PASSWORD.',
);

const PATHS = ['/stock/uoms', '/stock/items', '/sales/customers', '/accounting/accounts'];

for (const width of [1850, 1440, 1024, 768]) {
  for (const path of PATHS) {
    test(`no heading is cut and the filler stays small: ${path} at ${width}px`, async ({
      page,
    }) => {
      await page.setViewportSize({ width, height: 900 });
      const response = await page.request.fetch(
        `${applicationUrl}/api/auth/sign-in/username`,
        {
          method: 'POST',
          data: { username, password },
          headers: { origin: new URL(applicationUrl!).origin },
        },
      );
      expect(response.ok()).toBe(true);
      for (const pass of ['cold', 'warm']) {
        if (pass === 'cold') await page.goto(`${applicationUrl}${path}`);
        else await page.reload();
        await page.waitForSelector('table thead th[data-column]');
        await page.waitForTimeout(2500);
        const found = await page.evaluate(() => {
          const heads = [...document.querySelectorAll('table thead th[data-column]')];
          const cut = heads
            // The actions column's heading is for screen readers only (`sr-only`), not drawn.
            .filter((th) => th.querySelector('.sr-only') === null)
            .flatMap((th) =>
              [th, ...th.querySelectorAll('*')]
                .filter(
                  (element) =>
                    element.scrollWidth > element.clientWidth + 1 &&
                    getComputedStyle(element).overflow !== 'visible' &&
                    (element.textContent ?? '').trim() !== '',
                )
                .map(() => th.textContent?.trim()),
            );
          const filler = document.querySelector('thead [data-slot="data-table-filler"]');
          return {
            cut,
            // Data columns drawn: the selection box, the actions and the settings cell are not counted.
            columns: heads.filter(
              (th) =>
                th.querySelector('.sr-only') === null &&
                th.getAttribute('data-column') !== 'select',
            ).length,
            filler: filler ? Math.round(filler.getBoundingClientRect().width) : 0,
          };
        });
        expect(found.cut, `${pass} cut headings`).toEqual([]);
        // Every column is at its reasonable maximum before the filler gets any room, so it is never a wide strip. A table of
        // two or three short columns (the accounts tree: Tên and Loại tài khoản; Đơn vị tính: three) has every column at its
        // maximum at 1850px and no more to give: the spare width is its filler by design, so the check needs four columns.
        if (found.columns >= 4)
          expect(found.filler, `${pass} filler`).toBeLessThan(400);
      }
    });
  }
}

// The cause of a heading cut "for good" (owner, 2026-11-28): a press on a column's edge that never moved saved the
// stretched width of that moment as the person's own. A press without a drag must save nothing. Read-only.
test('a press on a column edge without a drag saves no width', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  const response = await page.request.fetch(
    `${applicationUrl}/api/auth/sign-in/username`,
    {
      method: 'POST',
      data: { username, password },
      headers: { origin: new URL(applicationUrl!).origin },
    },
  );
  expect(response.ok()).toBe(true);
  const settings = `${applicationUrl}/api/me/tableSettings/catalogs.itemGroup.tree`;
  const before = await (await page.request.get(settings)).text();
  await page.goto(`${applicationUrl}/stock/item-groups`);
  await page.waitForSelector('table thead th[data-column="name"]');
  await page.waitForTimeout(2000);
  const handle = page
    .locator('thead th[data-column="name"] [data-slot="data-table-resize"]')
    .first();
  const box = await handle.boundingBox();
  expect(box).not.toBeNull();
  await page.mouse.move(box!.x + box!.width / 2, box!.y + box!.height / 2);
  await page.mouse.down();
  await page.mouse.up();
  await page.waitForTimeout(1500);
  expect(await (await page.request.get(settings)).text()).toBe(before);
});
