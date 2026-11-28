/// <reference lib="dom" />
import { expect, test, type Page } from '@playwright/test';

// Flows 1 to 3 of System settings › Kế toán (docs/design/accounting-ui.md, "Luồng 1" to "Luồng 3" and "Kiểm từng luồng
// trên trình duyệt" 1 to 3), against the running application. Every save the flows make is undone at once by "Hoàn tác" and
// the value is read back after a reload; if the undo fails the test puts the old values back through the API before it
// reports. Nothing else is written. Flows 4 and 5 are in `accounting-settings-flows-chart-closing.test.ts`.
// Run with APP_URL=http://127.0.0.1:13100/main E2E_EMAIL=… E2E_PASSWORD=… [SHOTS_DIR=…] pnpm exec playwright test
// tests/playwright/accounting-settings-flows.test.ts
const applicationUrl = process.env.APP_URL?.replace(/\/$/, '');
const username = process.env.E2E_EMAIL;
const password = process.env.E2E_PASSWORD;
const shots = process.env.SHOTS_DIR;
test.skip(
  !applicationUrl || !username || !password,
  'Set APP_URL, E2E_EMAIL and E2E_PASSWORD.',
);

const origin = () => new URL(applicationUrl!).origin;
async function signIn(page: Page) {
  const response = await page.request.post(
    `${applicationUrl}/api/auth/sign-in/username`,
    { data: { username, password }, headers: { origin: origin() } },
  );
  expect(response.status()).toBe(200);
}
const shot = async (page: Page, name: string) => {
  if (shots) await page.screenshot({ path: `${shots}/${name}.png` });
};
const company = async (page: Page) =>
  (
    (await (
      await page.request.get(`${applicationUrl}/api/accounting/company`)
    ).json()) as { data: Record<string, unknown> }
  ).data;

/** The row of a setting by the id the search finds it with. */
const row = (page: Page, name: string) =>
  page.locator(`[data-slot="setting-row"][data-setting-id="${name}"]`);
const fitsTheViewport = (page: Page) =>
  page.evaluate(
    () =>
      document.documentElement.scrollWidth <=
      document.documentElement.clientWidth,
  );

const sizes = [
  { width: 1440, height: 900 },
  { width: 390, height: 844 },
];
for (const scheme of ['light', 'dark'] as const) {
  for (const { width, height } of sizes) {
    const touch = width < 1024;
    test.describe(`${scheme} at ${width}px`, () => {
      test.use({
        viewport: { width, height },
        hasTouch: touch,
        isMobile: width < 768,
        colorScheme: scheme,
      });
      const press = (locator: ReturnType<Page['locator']>) =>
        touch ? locator.tap() : locator.click();
      const tag = `${scheme}-${width}`;
      const before: { income?: unknown; creditLimit?: unknown } = {};

      test.beforeEach(() => {
        before.income = undefined;
        before.creditLimit = undefined;
      });

      test.afterEach(async ({ page }) => {
        // Whatever the test left, the dev data goes back to what it was.
        if (before.income === undefined) return;
        const now = await company(page);
        if (
          now.defaultIncomeAccount !== before.income ||
          now.creditLimit !== before.creditLimit
        ) {
          await page.request.put(`${applicationUrl}/api/accounting/company`, {
            data: {
              defaultIncomeAccount: before.income,
              creditLimit: before.creditLimit,
            },
            headers: { origin: origin() },
          });
        }
      });

      test('flow 1: explain, change the income account, save, undo', async ({
        page,
      }) => {
        await signIn(page);
        const start = await company(page);
        before.income = start.defaultIncomeAccount;
        before.creditLimit = start.creditLimit;
        await page.goto(`${applicationUrl}/settings/accounting/company`);
        await expect(row(page, 'defaultIncomeAccount')).toBeVisible({
          timeout: 20_000,
        });

        // 1. The explanation opens with its three parts and closes again.
        const receivable = row(page, 'defaultReceivableAccount');
        const explain = receivable.getByRole('button', { name: 'Giải thích' });
        await press(explain);
        const text = receivable.locator('[data-slot="explanation"]');
        await expect(text).toBeVisible();
        await expect(text).toContainText('Dùng để làm gì');
        await expect(text).toContainText('Đổi thì sao');
        await expect(text).toContainText('Ví dụ');
        await shot(page, `flow1-explain-${tag}`);
        await press(explain);
        await expect(text).toHaveCount(0);

        // 2. The list opens under the box, says what it filters, ticks the current value, truncates nothing.
        const income = row(page, 'defaultIncomeAccount');
        await expect(income.getByRole('combobox')).toContainText(/\d/);
        const oldText = (
          await income.getByRole('combobox').textContent()
        )?.trim();
        await press(income.getByRole('combobox'));
        const filterNote = page.locator('[data-slot="picker-filter-note"]');
        await expect(filterNote).toContainText('Doanh thu');
        await expect(filterNote).toContainText('chỉ tài khoản chi tiết');
        const options = page.getByRole('option');
        await expect(options.first()).toBeVisible();
        expect(await page.locator('[role="option"].truncate').count()).toBe(0);
        await expect(
          page.locator('[role="option"][aria-selected="true"]'),
        ).toHaveCount(1);
        await shot(page, `flow1-list-${tag}`);

        // Type a number the books have: 511 is the current one, so go to 515.
        if (touch)
          await page
            .getByRole('combobox', { name: 'Gõ mã hoặc tên' })
            .fill('515');
        else await page.keyboard.type('515');
        await expect(options.first()).toContainText('515');
        for (const option of await options.all())
          await expect(option).toContainText('515');
        await press(options.first());

        // 3. The row says what changed; the index and the bar count it.
        await expect(income).toHaveAttribute('data-changed', 'true');
        await expect(
          income.locator('[data-slot="changed-chip"]'),
        ).toBeVisible();
        const previous = (
          await income.locator('[data-slot="previous-value"]').textContent()
        )?.replace(/\s/g, '');
        expect(previous).toContain(oldText!.replace(/\s/g, ''));
        await expect(
          income.locator('[data-slot="picker-number"]'),
        ).toContainText('515');
        await expect(page.getByText('Đã sửa 1 ô')).toBeVisible();
        if (width >= 960)
          await expect(page.locator('[data-slot="group-index"]')).toContainText(
            'đã sửa 1',
          );
        // On a phone the bar does not cover the row that was changed once the page is scrolled to its end.
        if (touch) {
          await page.evaluate(() => {
            for (const element of document.querySelectorAll('*'))
              if (element.scrollHeight > element.clientHeight + 4)
                element.scrollTop = element.scrollHeight;
          });
          const bar = await page
            .getByRole('button', { name: /^Lưu(?! rồi)/ })
            .boundingBox();
          const last = await page
            .locator('[data-slot="setting-row"]')
            .last()
            .boundingBox();
          expect(last!.y + last!.height).toBeLessThanOrEqual(bar!.y + 1);
        }
        await shot(page, `flow1-changed-${tag}`);

        // 4. Save, then undo at once.
        if (touch)
          await press(page.getByRole('button', { name: /^Lưu(?! rồi)/ }));
        else await page.keyboard.press('Control+s');
        await expect(
          page.getByText(/Đã lưu 1 ô của tab Công ty/),
        ).toBeVisible();
        await shot(page, `flow1-saved-${tag}`);
        // The toast slides in; a click before it has stopped can land on the one behind it.
        await page.waitForTimeout(800);
        await press(page.getByRole('button', { name: 'Hoàn tác' }));
        await expect(page.getByText('Đã hoàn tác 1 ô')).toBeVisible();
        await page.reload();
        await expect(row(page, 'defaultIncomeAccount')).toBeVisible({
          timeout: 20_000,
        });
        expect((await company(page)).defaultIncomeAccount).toBe(before.income);
        await expect(
          row(page, 'defaultIncomeAccount').getByRole('combobox'),
        ).toHaveText(oldText!);
        expect(await fitsTheViewport(page)).toBe(true);
      });

      test('flow 1 by keys: Tab, Alt ↓, type, Enter, Esc leaves the value as it was', async ({
        page,
      }) => {
        test.skip(touch, 'Keyboard flow, with a mouse and a keyboard.');
        await signIn(page);
        await page.goto(`${applicationUrl}/settings/accounting/company`);
        const box = row(page, 'defaultIncomeAccount').getByRole('combobox');
        await expect(box).toBeVisible({ timeout: 20_000 });
        await expect(box).toContainText(/\d/);
        const old = (await box.textContent())?.trim();
        await box.focus();
        await page.keyboard.press('Alt+ArrowDown');
        await expect(page.getByRole('option').first()).toBeVisible();
        await page.keyboard.type('515');
        await page.keyboard.press('Escape');
        await expect(page.getByRole('option')).toHaveCount(0);
        expect((await box.textContent())?.trim()).toBe(old);
        await expect(row(page, 'defaultIncomeAccount')).not.toHaveAttribute(
          'data-changed',
          'true',
        );
      });

      test('flow 2: search from the page, from Ctrl K, and what does not match', async ({
        page,
      }) => {
        await signIn(page);
        await page.goto(`${applicationUrl}/settings/accounting/company`);
        await expect(row(page, 'defaultIncomeAccount')).toBeVisible({
          timeout: 20_000,
        });
        const search = page.getByRole('combobox', { name: 'Tìm cài đặt' });
        const opener = page.getByRole('button', { name: 'Tìm cài đặt' });

        if (touch) {
          await press(opener);
          await expect(search).toBeFocused();
        } else {
          // "/" goes to the search box; in a text box the slash is text.
          await page.keyboard.press('/');
          await expect(search).toBeFocused();
          await page.keyboard.press('Escape');
          await row(page, 'companyName').getByRole('textbox').focus();
          await page.keyboard.press('/');
          await expect(
            row(page, 'companyName').getByRole('textbox'),
          ).toHaveValue(/\//);
          await page.keyboard.press('Control+a');
          await page.keyboard.press('Backspace');
          await page.reload();
          await expect(row(page, 'defaultIncomeAccount')).toBeVisible({
            timeout: 20_000,
          });
          await page.keyboard.press('/');
        }
        const field = search;
        await field.fill('lam tron');
        const results = page.getByRole('option');
        await expect(results.first()).toBeVisible();
        const labels = await results.allTextContents();
        expect(labels.join(' | ')).toContain('Làm tròn');
        await shot(page, `flow2-results-${tag}`);

        // Pick the tax row by name: the page goes to the Settings tab and the row is in view with a ring.
        await press(
          page.getByRole('option', { name: /Làm tròn thuế theo từng dòng/ }),
        );
        await expect(page).toHaveURL(/\/settings\/accounting\/settings#/);
        const target = page.locator(
          '[data-slot="setting-row"][data-setting-id*="round"]',
        );
        await expect(target.first()).toBeInViewport();
        await expect(
          page.locator('[data-slot="setting-target-note"]'),
        ).toContainText('Kết quả tìm');
        await shot(page, `flow2-target-${tag}`);

        // By a value that is set: 131.
        await page.goto(`${applicationUrl}/settings/accounting/company`);
        await expect(row(page, 'defaultIncomeAccount')).toBeVisible({
          timeout: 20_000,
        });
        if (touch) await press(opener);
        else await page.keyboard.press('/');
        await search.fill('131');
        await expect(
          page.getByRole('option', { name: /Tài khoản phải thu khách hàng/ }),
        ).toBeVisible();

        // Nothing matches.
        await search.fill('zzz');
        await expect(
          page.getByText(/Không có cài đặt nào khớp “zzz”/),
        ).toBeVisible();
        await expect(
          page.getByText('Tìm trong toàn app (Ctrl K)'),
        ).toBeVisible();
        await shot(page, `flow2-empty-${tag}`);
        expect(await fitsTheViewport(page)).toBe(true);
      });

      test('flow 2 from another page: Ctrl K finds the setting and opens its row', async ({
        page,
      }) => {
        test.skip(touch, 'Ctrl K is a keyboard shortcut.');
        await signIn(page);
        await page.goto(`${applicationUrl}/`);
        await expect(page.getByRole('heading', { level: 1 })).toBeVisible({
          timeout: 20_000,
        });
        await page.waitForTimeout(4000);
        await page.keyboard.press('Control+k');
        await page.keyboard.type('làm tròn');
        const group = page.getByRole('group', { name: 'Cài đặt' });
        await expect(group).toBeVisible();
        await shot(page, `flow2-palette-${tag}`);
        await group.getByRole('option').first().click();
        await expect(page).toHaveURL(
          /\/settings\/accounting\/(company|settings)#/,
        );
        await expect(
          page.locator('[data-slot="setting-target-note"]'),
        ).toBeVisible();
      });

      test('flow 3: leave with a change, stay, discard, save and go, undo, offline', async ({
        page,
        context,
      }) => {
        await signIn(page);
        const start = await company(page);
        before.income = start.defaultIncomeAccount;
        before.creditLimit = start.creditLimit;
        await page.goto(`${applicationUrl}/settings/accounting/company`);
        const limit = row(page, 'creditLimit').getByRole('textbox');
        await expect(limit).toBeVisible({ timeout: 20_000 });
        const oldLimit = await limit.inputValue();
        const bump =
          oldLimit.replace(/\D/g, '') === '1234567' ? '7654321' : '1234567';

        // Leave with one change: the question, the focus on "Ở lại", Enter stays.
        await limit.fill(bump);
        await limit.blur();
        await press(page.getByRole('tab', { name: 'Khoá sổ' }));
        const dialog = page.getByRole('alertdialog');
        await expect(dialog).toBeVisible();
        await expect(dialog).toContainText('Còn 1 ô chưa lưu ở');
        await expect(dialog).toContainText('Công nợ');
        await expect(
          dialog.getByRole('button', { name: 'Ở lại' }),
        ).toBeFocused();
        if (touch) {
          const boxes = await dialog.getByRole('button').evaluateAll((nodes) =>
            nodes.map((node) => {
              const rect = node.getBoundingClientRect();
              return { x: rect.x, width: rect.width };
            }),
          );
          // Three buttons stacked: the same left edge, each as wide as the others.
          expect(new Set(boxes.map((box) => Math.round(box.x))).size).toBe(1);
          expect(new Set(boxes.map((box) => Math.round(box.width))).size).toBe(
            1,
          );
        }
        await shot(page, `flow3-leave-${tag}`);
        await page.keyboard.press('Enter');
        await expect(dialog).toHaveCount(0);
        await expect(page).toHaveURL(/\/settings\/accounting\/company/);
        expect((await limit.inputValue()).replace(/\D/g, '')).toBe(bump);

        // Discard: goes on to the tab, and the old limit is back when we return.
        await press(page.getByRole('tab', { name: 'Khoá sổ' }));
        await press(dialog.getByRole('button', { name: 'Bỏ thay đổi' }));
        await expect(page).toHaveURL(/\/settings\/accounting\/closing/);
        await press(page.getByRole('tab', { name: 'Công ty' }));
        await expect(row(page, 'creditLimit').getByRole('textbox')).toHaveValue(
          oldLimit,
        );

        // Save and go: the toast follows to the other tab and its "Hoàn tác" works there.
        await row(page, 'creditLimit').getByRole('textbox').fill(bump);
        await row(page, 'creditLimit').getByRole('textbox').blur();
        await press(page.getByRole('tab', { name: 'Khoá sổ' }));
        await press(dialog.getByRole('button', { name: 'Lưu rồi đi' }));
        await expect(page).toHaveURL(/\/settings\/accounting\/closing/);
        await expect(
          page.getByText(/Đã lưu 1 ô của tab Công ty/),
        ).toBeVisible();
        // The toast slides in; a click before it has stopped can land on the one behind it.
        await page.waitForTimeout(800);
        await press(page.getByRole('button', { name: 'Hoàn tác' }));
        await expect(page.getByText('Đã hoàn tác 1 ô')).toBeVisible();
        await page.goto(`${applicationUrl}/settings/accounting/company`);
        await expect(row(page, 'creditLimit').getByRole('textbox')).toHaveValue(
          oldLimit,
        );
        expect((await company(page)).creditLimit).toBe(before.creditLimit);

        // No network: the bar says so, the value stays; with the network back, "Bỏ thay đổi".
        const field = row(page, 'creditLimit').getByRole('textbox');
        await field.fill(bump);
        await field.blur();
        await context.setOffline(true);
        await press(page.getByRole('button', { name: /^Lưu(?! rồi)/ }));
        await expect(
          page
            .getByText('Không gửi được. Kiểm tra mạng rồi bấm Lưu lại.')
            .filter({ visible: true })
            .first(),
        ).toBeVisible();
        expect((await field.inputValue()).replace(/\D/g, '')).toBe(bump);
        await shot(page, `flow3-offline-${tag}`);
        await context.setOffline(false);
        await press(page.getByRole('button', { name: 'Bỏ thay đổi' }));
        await expect(field).toHaveValue(oldLimit);
        expect(await fitsTheViewport(page)).toBe(true);
      });
    });
  }
}
