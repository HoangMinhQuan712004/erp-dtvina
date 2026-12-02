/// <reference lib="dom" />
import { expect, test, type Page } from '@playwright/test';

// The price lines of a price list (docs/design/catalogs.md, "Bảng dòng giá"), against the running application at 1440
// with a mouse and at 390 by touch: add lines, a taken item that cannot be chosen again, delete a line, the form's and
// the server's errors under their line, and save. It makes its own unit, group, items and price list and deletes them.
// The application speaks Vietnamese here; the strings below are the app's own. Run with
//   APP_URL=http://127.0.0.1:13100/main E2E_EMAIL=… E2E_PASSWORD=… pnpm exec playwright test tests/playwright/price-lines.test.ts
const applicationUrl = process.env.APP_URL?.replace(/\/$/, '');
const email = process.env.E2E_EMAIL;
const password = process.env.E2E_PASSWORD;
test.skip(
  !applicationUrl || !email || !password,
  'Set APP_URL, E2E_EMAIL and E2E_PASSWORD.',
);

async function call(
  page: Page,
  method: 'POST' | 'PUT' | 'DELETE' | 'GET',
  path: string,
  data?: unknown,
) {
  const response = await page.request.fetch(`${applicationUrl}/api/${path}`, {
    method,
    data,
    timeout: 45_000,
    headers: {
      origin: new URL(applicationUrl!).origin,
      'Idempotency-Key': `${Date.now()}.${crypto.randomUUID()}`,
    },
  });
  const text = await response.text();
  expect(
    response.ok(),
    `${method} ${path} ${response.status()} ${text.slice(0, 400)}`,
  ).toBe(true);
  return text ? (JSON.parse(text) as { data: { id: string } }).data : undefined;
}

const create = async (
  page: Page,
  type: string,
  values: Record<string, string>,
  code?: string,
) =>
  (await call(page, 'POST', `documents/${type}/records`, { values, code }))!.id;

for (const width of [1440, 390]) {
  const phone = width < 640;
  test.describe(`at ${width}px`, () => {
    test.use({
      viewport: { width, height: phone ? 844 : 900 },
      hasTouch: phone,
      isMobile: phone,
      locale: 'vi-VN',
      // A button that never becomes clickable fails in 30 s with its name, not after the whole test timeout.
      actionTimeout: 30_000,
    });

    test('adds, refuses a repeat, deletes, shows each line’s errors and saves', async ({
      page,
    }) => {
      await call(page, 'POST', 'auth/sign-in/username', {
        username: email,
        password,
      });
      const stamp = `E2E ${width} ${Date.now()}`;
      const uom = await create(page, 'uom', { name: stamp });
      const itemGroup = await create(page, 'itemGroup', { name: stamp });
      const items: string[] = [];
      for (const n of [1, 2, 3])
        items.push(
          await create(
            page,
            'item',
            {
              // Item Naming By is Item Code (the ERPNext default, DEFAULT_NAMING): the code is typed and required (naming.ts itemNaming).
              name: `${stamp} mặt hàng ${n}`,
              itemGroup,
              uom,
              itemType: 'goods',
            },
            `${stamp} M${n}`,
          ),
        );
      let priceList: string | undefined;
      try {
        await page.goto(`${applicationUrl}/sales/price-lists/new`);
        const drawer = page.locator('[data-slot=catalog-create-drawer]');
        const lines = drawer.locator('[data-slot=price-line]');
        const price = (n: number) =>
          drawer.getByRole('textbox', { name: `Giá, dòng ${n}`, exact: true });
        const option = (n: number) =>
          page
            .getByRole('option')
            .filter({ hasText: `${stamp} mặt hàng ${n}` });
        const press = (name: string) => {
          // With a keyboard the primary button carries its shortcut ("Thêm bảng giá Ctrl Enter"); a touch screen shows none.
          const button = drawer.getByRole('button', {
            name: new RegExp(`^${name}( Ctrl Enter)?$`, 'u'),
          });
          return phone ? button.tap() : button.click();
        };
        const choose = async (n: number) => {
          await page
            .getByRole('combobox', { name: 'Gõ mã hoặc tên' })
            .fill(`${stamp} mặt hàng ${n}`);
          await (phone ? option(n).tap() : option(n).click());
          await expect(page.getByRole('option')).toHaveCount(0);
        };
        await drawer.locator('[data-field=name] input').fill(stamp);

        // Add two lines: each opens its item list.
        for (const n of [1, 2]) {
          await press('Thêm dòng');
          await choose(n);
        }
        await expect(lines).toHaveCount(2);

        // A taken item stands dimmed in another line's list, saying where it is.
        await press('Thêm dòng');
        await page
          .getByRole('combobox', { name: 'Gõ mã hoặc tên' })
          .fill(`${stamp} mặt hàng 1`);
        await expect(option(1)).toHaveAttribute('aria-disabled', 'true');
        await expect(option(1)).toContainText('Đã có ở dòng 1');
        await choose(3);

        // The form's own errors, each under its line.
        await price(1).fill('-5');
        await press('Thêm bảng giá');
        await expect(lines.nth(0).getByRole('alert')).toHaveText(
          'Không được âm.',
        );
        await expect(lines.nth(1).getByRole('alert')).toHaveText('Nhập giá.');
        await expect(price(1)).toBeFocused();

        // Deleting a line: the errors of the others follow them.
        if (phone) {
          await press('Thao tác với dòng 1');
          await page.getByRole('menuitem', { name: 'Xoá dòng' }).tap();
        } else await press('Xoá dòng 1');
        await expect(lines).toHaveCount(2);
        await expect(lines.nth(0).getByRole('alert')).toHaveText('Nhập giá.');
        await price(1).fill('2000');
        await price(2).fill('3000');
        await expect(
          drawer.locator('[data-slot=price-line] [role=alert]'),
        ).toHaveCount(0);

        // The server's error: an item taken out of use meanwhile, under its own line.
        await call(page, 'PUT', `documents/item/records/${items[2]}/active`, {
          active: false,
        });
        await press('Thêm bảng giá');
        await expect(lines.nth(1).getByRole('alert')).toHaveText(
          'Mặt hàng này vừa ngừng dùng. Chọn mặt hàng khác.',
        );
        await call(page, 'PUT', `documents/item/records/${items[2]}/active`, {
          active: true,
        });
        const saved = page.waitForResponse(
          (response) =>
            response.request().method() === 'POST' &&
            response.url().endsWith('/documents/priceList/records'),
        );
        await press('Thêm bảng giá');
        priceList = ((await (await saved).json()) as { data: { id: string } })
          .data.id;
        await expect(page).toHaveURL(new RegExp(`${priceList}$`, 'u'));

        // Read again from the server. The record's page lists its lines in the read-only table (DataTable, e6791aa4, 2026-11-28),
        // not in the form's rows, so each line is a table row (a list item on a phone) holding the item's name and its price. The dev server compiles the
        // page again on a reload: the first assertion after it waits long.
        await page.reload();
        await expect(
          page
            .getByRole('region', { name: 'Giá mặt hàng' })
            .locator('tr, li')
            .filter({ hasText: `${stamp} mặt hàng 2` }),
        ).toContainText('2.000', { timeout: 60_000 });
        await expect(
          page
            .getByRole('region', { name: 'Giá mặt hàng' })
            .locator('tr, li')
            .filter({ hasText: `${stamp} mặt hàng 3` }),
        ).toContainText('3.000');
        await expect(
          page
            .getByRole('region', { name: 'Giá mặt hàng' })
            .locator('tr, li')
            .filter({ hasText: `${stamp} mặt hàng 1` }),
        ).toHaveCount(0);
        expect(
          await page.evaluate(
            () =>
              document.documentElement.scrollWidth <=
              document.documentElement.clientWidth,
          ),
        ).toBe(true);
      } finally {
        if (priceList)
          await call(
            page,
            'DELETE',
            `documents/priceList/records/${priceList}`,
          );
        for (const id of items)
          await call(page, 'DELETE', `documents/item/records/${id}`);
        await call(page, 'DELETE', `documents/itemGroup/records/${itemGroup}`);
        await call(page, 'DELETE', `documents/uom/records/${uom}`);
      }
    });
  });
}
