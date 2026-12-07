/// <reference lib="dom" />
import {
  expect as baseExpect,
  test,
  type Locator,
  type Page,
} from '@playwright/test';

// Flows 1 to 6 of the accounting report screens (docs/design/accounting-ui.md section 8), against the running
// application, read-only (the only thing written is the Excel task of flow 3, which is not accounting data):
//   1  General ledger: this month, account 131; the opening line, the running balance and the totals show; a click on
//      an invoice line opens its drawer; closing it leaves the filters as they were.
//   2  Trial balance: Nợ equals Có in the total row; a branch opens; a click on account 511 opens the general ledger of
//      511 for the same days.
//   3  Party ledger of a sample customer, then "Xuất Excel": the background job runs to the end, and the Excel history
//      names the report, not `@report`.
//   4  Home: the "Phải thu" tile opens the receivable ageing already in Summary; an age range cuts the table; a party opens
//      its invoices in Detail (way back offered, date and ranges kept); an invoice opens its drawer; closing it leaves the
//      range cut as it was.
//   5  Tax statement, sales then purchases: this month, a total line under every rate group, the grand total equal to the
//      figure at the head, then the switch to "Mua vào".
//   6  Trial balance: account 111 shows one side by default; with the switch off both sides show; total Nợ equals total Có.
//   7  General ledger, 1440 only (a phone has cards, no heads): a click on the Nợ head sorts by it on the server and hides
//      Số dư; the Diễn giải column is widened by its handle; the gear hides Số dư (TK đối ứng is left out by itself at this width, and widening a column drops Đối tượng too) and "Cập nhật" saves it; after a
//      reload the width and the hidden column are still there; "Về mặc định" brings them back.
// Each flow runs at 1440 with the mouse and at 390 with touch, in the light and the dark scheme. Run with
// APP_URL=http://127.0.0.1:13100/main E2E_EMAIL=… E2E_PASSWORD=… [SHOTS_DIR=…] pnpm exec playwright test
// tests/playwright/accounting-reports-flows.test.ts
const applicationUrl = process.env.APP_URL?.replace(/\/$/, '');
const username = process.env.E2E_EMAIL;
const password = process.env.E2E_PASSWORD;
const shots = process.env.SHOTS_DIR;
test.skip(
  !applicationUrl || !username || !password,
  'Set APP_URL, E2E_EMAIL and E2E_PASSWORD.',
);
test.describe.configure({ mode: 'serial' });
// The flows read "this month" against the November data: the browser's clock stays on 30 November (as accounting-b17-flows does), so
// the run does not depend on the day it is made. A report is drawn after a cold compile of its page: wait up to 15 seconds for it.
const expect = baseExpect.configure({ timeout: 15_000 });
// Flow 3 starts a background job: its operation key carries the browser's time, which the server refuses when it is days old, so that flow
// keeps the real clock and asks for November by its days on the URL.
test.beforeEach(async ({ page }, testInfo) => {
  if (testInfo.title.startsWith('flow 3')) return;
  await page.clock.setFixedTime(new Date('2026-11-30T09:00:00'));
});

const origin = () => new URL(applicationUrl!).origin;
async function signIn(page: Page) {
  const response = await page.request.post(
    `${applicationUrl}/api/auth/sign-in/username`,
    { data: { username, password }, headers: { origin: origin() } },
  );
  expect(response.status()).toBe(200);
}

const profiles = [
  {
    name: '1440 mouse light',
    viewport: { width: 1440, height: 1000 },
    touch: false,
    scheme: 'light' as const,
  },
  {
    name: '390 touch dark',
    viewport: { width: 390, height: 844 },
    touch: true,
    scheme: 'dark' as const,
  },
];

for (const profile of profiles) {
  test.describe(profile.name, () => {
    test.use({
      viewport: profile.viewport,
      hasTouch: profile.touch,
      isMobile: profile.touch,
      colorScheme: profile.scheme,
    });
    const shot = async (page: Page, name: string) => {
      if (shots)
        await page.screenshot({
          path: `${shots}/${name}-${profile.viewport.width}-${profile.scheme}.png`,
        });
    };
    // A finger taps, a mouse clicks.
    const press = (locator: Locator) =>
      profile.touch ? locator.tap() : locator.click();

    test.beforeEach(async ({ page }) => {
      await signIn(page);
    });

    /** "Lọc" opens the panel of conditions (a popover at tablet widths and up, a sheet on a phone). */
    const openFilter = (page: Page) =>
      press(page.locator('[data-slot=report-filter-button]:visible').first());
    // Every change in the panel applies at once and the panel has no "Xong": Esc closes it.
    const closeFilter = async (page: Page) => {
      await page.keyboard.press('Escape');
      await expect(page.locator('[data-slot=report-filter-panel]')).toHaveCount(
        0,
      );
    };
    /** A yes or no: a chip on the row when there is room, a switch in the panel when the row is a phone's. */
    async function flip(page: Page, name: RegExp) {
      const chip = page
        .locator('[data-slot=toggle-chip]:visible')
        .filter({ hasText: name })
        .first();
      if (await chip.count()) return press(chip);
      await openFilter(page);
      await press(page.getByRole('switch', { name }));
      await closeFilter(page);
    }

    /** The days of the range field, as the field reads them ("01/11/2026 – 30/11/2026"). */
    const rangeText = (page: Page) =>
      page.locator('[data-slot=date-range-field] button').first().innerText();

    async function pickThisMonth(page: Page): Promise<string> {
      await press(page.locator('[data-slot=date-range-field] button').first());
      await press(page.getByRole('button', { name: 'Tháng này' }).first());
      // A ready-made range applies at once: both days are on the URL, from the first of the month.
      await expect(page).toHaveURL(/[?&]from=\d{4}-\d{2}-01(&|$)/u);
      await page.keyboard.press('Escape');
      // The field reads the days the URL now holds; those are the days the report was asked for.
      const params = new URL(page.url()).searchParams;
      const text = (day: string) => day.split('-').reverse().join('/');
      const days = `${text(params.get('from')!)} – ${text(params.get('to')!)}`;
      await expect(
        page.locator('[data-slot=date-range-field] button').first(),
      ).toContainText(days);
      await expect(page.locator('[data-slot=report-skeleton]')).toHaveCount(0);
      return days;
    }

    test('flow 1: general ledger, account 131, a voucher opens and closes', async ({
      page,
    }) => {
      await page.goto(`${applicationUrl}/accounting/reports/general-ledger`);
      await expect(
        page.getByRole('heading', { name: 'Sổ cái chi tiết' }),
      ).toBeVisible();
      const days = await pickThisMonth(page);
      expect(days).toMatch(/^01\/\d{2}\/\d{4} – \d{2}\/\d{2}\/\d{4}$/u);

      // Account 131 from the picker.
      await openFilter(page);
      await press(page.getByRole('combobox', { name: 'Tài khoản' }).first());
      await page.getByPlaceholder('Gõ mã hoặc tên').last().fill('131');
      await press(page.getByRole('option', { name: /131/u }).first());
      await closeFilter(page);
      await expect(
        page.locator('[data-slot=report-chip]:visible').first(),
      ).toContainText('131');
      await expect(page).toHaveURL(/accounts=/u);

      // The opening line, the running balance, the totals.
      await expect(page.locator('[data-slot=ledger-summary]')).toBeVisible();
      await expect(
        page.locator('[data-slot=ledger-summary] [data-figure=opening]'),
      ).toContainText(/Nợ|Có|0/u);
      // The opening, total and closing lines are fixed lines of the table (cards on a phone): their labels.
      await expect(page.locator('[data-line=opening]').first()).toContainText(
        'Số dư đầu kỳ',
      );
      // A table row (at 1440) or a card (at 390) per line of the ledger.
      const rows = page.locator(
        '[data-slot=ledger-row], tbody tr:has([data-slot=voucher-link])',
      );
      await expect(rows.first()).toBeVisible();
      expect(await rows.count()).toBeGreaterThan(0);
      // The totals and the closing balance are the strip's four figures (the same on every page), not lines under the table.
      await expect(
        page.locator('[data-slot=ledger-summary] [data-figure=closing]'),
      ).toContainText('Số dư cuối kỳ');
      await expect(
        page.locator('[data-slot=ledger-summary] [data-figure=debit]'),
      ).toContainText(/\d/u);
      await shot(page, 'flow1-ledger');

      // An invoice line opens its drawer; closing it keeps the filters.
      const invoice = page
        .locator('a[data-slot=voucher-link][href*="sales-invoices"]')
        .first();
      const number = (await invoice.innerText()).trim();
      const before = new URL(page.url()).search;
      await press(invoice);
      const drawer = page
        .locator('[role=dialog]')
        .filter({ hasText: number })
        .first();
      await expect(drawer).toBeVisible();
      await expect(page).toHaveURL(/sales-invoices\//u);
      await shot(page, 'flow1-drawer');
      await page.keyboard.press('Escape');
      await expect(drawer).toBeHidden();
      await expect(page).toHaveURL(/general-ledger\?/u);
      expect(new URL(page.url()).search).toBe(before);
      await expect(
        page.locator('[data-slot=report-chip]:visible').first(),
      ).toContainText('131');
      expect((await rangeText(page)).replace(/\s+/gu, ' ')).toBe(days);
    });

    test('flow 2: trial balance, Nợ equals Có, a branch opens, 511 opens its ledger', async ({
      page,
    }) => {
      await page.goto(`${applicationUrl}/accounting/reports/trial-balance`);
      await expect(
        page.getByRole('heading', { name: 'Bảng cân đối số phát sinh' }),
      ).toBeVisible();
      const days = await pickThisMonth(page);
      // The total is a fixed line of the table, a card on a phone.
      const total = page
        .locator('[data-line=total], [data-slot=trial-total]')
        .first();
      await expect(total).toBeVisible();
      // Debit equals credit in each pair of columns: the cells of the total row, read as numbers.
      const figures = async (): Promise<number[]> => {
        const text = await total.innerText();
        return [...text.matchAll(/\d{1,3}(?:\.\d{3})*/gu)].map((match) =>
          Number(match[0].replaceAll('.', '')),
        );
      };
      const sums = await figures();
      expect(sums).toHaveLength(6);
      expect(sums[0]).toBe(sums[1]);
      expect(sums[2]).toBe(sums[3]);
      expect(sums[4]).toBe(sums[5]);
      await expect(page.locator('[data-unbalanced]')).toHaveCount(0);

      // A closed branch opens: 333 hides 3331 until it is opened.
      const branch = page.getByRole('button', { name: /^Mở 333 /u }).first();
      const child = page.locator('a:visible').filter({ hasText: /^3331 / });
      await expect(child).toHaveCount(0);
      await press(branch);
      await expect(child.first()).toBeVisible();
      await shot(page, 'flow2-trial');

      // 511 opens the ledger of 511 for the same days.
      await press(
        page.locator('a:visible').filter({ hasText: /^511 / }).first(),
      );
      await expect(page).toHaveURL(/general-ledger\?/u);
      await expect(
        page.locator('[data-slot=report-chip]:visible').first(),
      ).toContainText('511');
      expect((await rangeText(page)).replace(/\s+/gu, ' ')).toBe(days);
      await expect(
        page
          .locator(
            '[data-slot=ledger-row], tbody tr:has([data-slot=voucher-link])',
          )
          .first(),
      ).toBeVisible();
      await shot(page, 'flow2-ledger-511');
    });

    test('flow 3: party ledger of a customer, then Xuất Excel runs to the end', async ({
      page,
    }) => {
      await page.goto(`${applicationUrl}/accounting/reports/party-ledger`);
      await expect(
        page.getByRole('heading', { name: 'Sổ chi tiết công nợ' }),
      ).toBeVisible();
      await page.goto(
        `${applicationUrl}/accounting/reports/party-ledger?from=2026-11-01&to=2026-11-30`,
      );
      await expect(page.locator('[data-slot=report-skeleton]')).toHaveCount(0);
      // The party is a condition: it is chosen in the "Lọc" panel and shows as a chip.
      await openFilter(page);
      await press(
        page.getByRole('combobox', { name: 'Đối tượng đã chọn' }).first(),
      );
      await page.getByPlaceholder('Gõ mã hoặc tên').last().fill('Minh Phát');
      await press(page.getByRole('option', { name: /Minh Phát/u }).first());
      await closeFilter(page);
      await expect(
        page.locator('[data-slot=report-chip]:visible').first(),
      ).toContainText('Minh Phát');
      await expect(page.locator('[data-line=group]').first()).toContainText(
        'Minh Phát',
      );
      await shot(page, 'flow3-party');

      const created = page.waitForResponse(
        (response) =>
          response.url().includes('/accounting/reports/export') &&
          response.request().method() === 'POST',
      );
      // ERPNext's menu: ⋯ → Xuất → Tải xuống.
      await press(page.locator('[data-slot=report-menu]'));
      await press(page.getByRole('menuitem', { name: 'Xuất' }));
      await press(page.getByRole('button', { name: 'Tải xuống' }));
      const response = await created;
      expect(response.status(), await response.text()).toBe(202);
      expect(response.request().headers()['idempotency-key']).toBeTruthy();
      const task = ((await response.json()) as { data: { id: string } }).data;
      // The progress dialog follows the job; the job ends completed and the file downloads by itself.
      const dialog = page.locator('[role=dialog], [role=alertdialog]').filter({
        hasText: /Excel/u,
      });
      await expect(dialog.first()).toBeVisible();
      await shot(page, 'flow3-progress');
      await expect
        .poll(
          async () => {
            const read = await page.request.get(
              `${applicationUrl}/api/excel/tasks/${task.id}`,
            );
            return ((await read.json()) as { data: { status: string } }).data
              .status;
          },
          { timeout: 60_000 },
        )
        .toBe('completed');

      // The Excel history names the report.
      await page.goto(`${applicationUrl}/excel`);
      await expect(page.getByText('Sổ chi tiết công nợ').first()).toBeVisible();
      await expect(page.getByText('@report')).toHaveCount(0);
      await shot(page, 'flow3-history');
    });
    test('flow 4: home tile, receivable ageing, an age range, a party, an invoice drawer', async ({
      page,
    }) => {
      await page.goto(`${applicationUrl}/accounting`);
      const tile = page.locator('[data-stat=receivable]');
      await expect(tile).toBeVisible();
      await expect(tile).toContainText(/\d/u);
      await shot(page, 'flow4-home');
      await press(tile);
      await expect(page).toHaveURL(/aging-receivable\?.*mode=summary/u);
      await expect(
        page.getByRole('heading', { name: 'Tuổi nợ phải thu' }),
      ).toBeVisible();
      await expect(page.locator('[data-slot=age-tabs]')).toBeVisible();

      // An age range that holds something: the first of the ranges (not "Chưa đến hạn") whose amount is not 0.
      const legend = page.locator(
        '[data-slot=age-tabs] [role=tab][data-slice]',
      );
      const count = await legend.count();
      let chosen = -1;
      for (let at = 0; at < count; at += 1) {
        const key = await legend.nth(at).getAttribute('data-slice');
        if (key === 'notDue' || key === 'all') continue;
        const text = (await legend.nth(at).innerText()).replace(/\s+/gu, ' ');
        // A tab reads "31–60 ngày 2 500.000": a range with no row ends in "0 0".
        if (!/ 0 0$/u.test(text)) {
          chosen = at;
          break;
        }
      }
      expect(chosen).toBeGreaterThanOrEqual(0);
      const range = legend.nth(chosen);
      const key = (await range.getAttribute('data-slice'))!;
      await press(range);
      await expect(page).toHaveURL(new RegExp(`slice=${key}(&|$)`, 'u'));
      await expect(
        page.locator(`[data-slot=age-tabs] [data-slice="${key}"]`),
      ).toHaveAttribute('aria-selected', 'true');
      await expect(
        page.locator('[data-slot=aging-party]:visible').first(),
      ).toBeVisible();
      await shot(page, 'flow4-slice');

      // A party opens its invoices in Detail; the way back is offered and the report date stays on the URL.
      const reportDate = new URL(page.url()).searchParams.get('reportDate');
      await press(page.locator('[data-slot=aging-party]:visible').first());
      await expect(page).toHaveURL(/parties=/u);
      await expect(page).not.toHaveURL(/mode=summary/u);
      await expect(page.locator('[data-slot=aging-back]')).toBeVisible();
      expect(new URL(page.url()).searchParams.get('reportDate')).toBe(
        reportDate,
      );
      await expect(
        page.locator('[data-slot=voucher-link]').first(),
      ).toBeVisible();
      await shot(page, 'flow4-detail');

      // An invoice opens its drawer; closing it leaves the range cut as it was.
      const link = page.locator('[data-slot=voucher-link]').first();
      const number = (await link.innerText()).trim();
      const before = new URL(page.url()).search;
      await press(link);
      const drawer = page
        .locator('[role=dialog]')
        .filter({ hasText: number })
        .first();
      await expect(drawer).toBeVisible();
      await shot(page, 'flow4-drawer');
      await page.keyboard.press('Escape');
      await expect(drawer).toBeHidden();
      expect(new URL(page.url()).search).toBe(before);
      await expect(page).toHaveURL(new RegExp(`slice=${key}(&|$)`, 'u'));
    });

    test('flow 5: tax statement, sales then purchases, total lines per rate group', async ({
      page,
    }) => {
      await page.goto(`${applicationUrl}/accounting/reports/tax-statement`);
      await expect(
        page.getByRole('heading', { name: 'Bảng kê hoá đơn theo thuế suất' }),
      ).toBeVisible();
      await press(page.getByRole('radio', { name: 'Bán ra' }));
      await pickThisMonth(page);
      await expect(page.locator('[data-line=group]').first()).toBeVisible();
      // Every group that has rows ends in its own total line; the grand total closes the table.
      const groups = await page.locator('[data-line=group]').count();
      expect(groups).toBeGreaterThan(0);
      await expect(page.locator('[data-line=subtotal]')).toHaveCount(groups);
      await expect(page.locator('[data-line=total]')).toHaveCount(1);
      const numbers = async (locator: Locator) =>
        (await locator.innerText())
          .split(/\s+/u)
          .filter((word) => /^-?\d{1,3}(\.\d{3})*$/u.test(word))
          .map((word) => Number(word.replaceAll('.', '')));
      // The grand total is the sum of the group lines, and equals the figures at the head of the page.
      const subs = await Promise.all(
        (await page.locator('[data-line=subtotal]').all()).map(numbers),
      );
      const grand = await numbers(page.locator('[data-line=total]'));
      expect(grand).toHaveLength(2);
      expect(subs.reduce((sum, line) => sum + (line.at(-2) ?? 0), 0)).toBe(
        grand[0],
      );
      expect(subs.reduce((sum, line) => sum + (line.at(-1) ?? 0), 0)).toBe(
        grand[1],
      );
      // The strip has four figures (invoices, taxable, tax, total value): the taxable and the tax are the grand total's two.
      const taxable = await numbers(
        page.locator('[data-slot=tax-summary] [data-figure=taxable]'),
      );
      const taxed = await numbers(
        page.locator('[data-slot=tax-summary] [data-figure=tax]'),
      );
      expect(taxable.at(-1)).toBe(grand[0]);
      expect(taxed.at(-1)).toBe(grand[1]);
      await shot(page, 'flow5-sales');

      await press(page.getByRole('radio', { name: 'Mua vào' }));
      await expect(page).toHaveURL(/kind=purchase/u);
      await expect(page.locator('[data-slot=report-skeleton]')).toHaveCount(0);
      await expect(
        page
          .locator('[data-slot=tax-result], [data-slot=report-empty]')
          .first(),
      ).toBeVisible();
      await shot(page, 'flow5-purchase');
    });

    test('flow 6: trial balance, 111 shows one side, the switch off shows both, Nợ equals Có', async ({
      page,
    }) => {
      await page.goto(`${applicationUrl}/accounting/reports/trial-balance`);
      await expect(
        page.getByRole('heading', { name: 'Bảng cân đối số phát sinh' }),
      ).toBeVisible();
      // A table row (1440) holding the link of 111, or its card (390).
      const row = page
        .locator(
          'tr:has(a[data-slot=account-link]:text-matches("^111 ")), [data-slot=trial-row][data-account="111"]',
        )
        .first();
      const sides = async () => {
        // A table row has its closing cells by column; at 390 the row is a card whose figures are the numbers of its grid.
        const all =
          (await row.locator('td').count()) > 0
            ? row.locator(
                'td[data-column=closingDebit], td[data-column=closingCredit]',
              )
            : row.locator('span.tabular-nums');
        const count = await all.count();
        const filled = async (at: number) =>
          /\d/u.test(await all.nth(at).innerText());
        // The last two cells are the closing Nợ and Có.
        return [await filled(count - 2), await filled(count - 1)];
      };
      await expect(row).toBeVisible();
      const net = await sides();
      expect(net.filter(Boolean)).toHaveLength(1);
      await shot(page, 'flow6-net');

      // Off: both sides show for 111, and the totals still agree.
      await flip(page, /Số ròng|Mỗi cột chỉ một bên/u);
      await expect(page).toHaveURL(/showNetValues=false/u);
      await expect.poll(sides).toEqual([true, true]);
      const total = page
        .locator('[data-line=total], [data-slot=trial-total]')
        .first();
      const text = await total.innerText();
      const sums = [...text.matchAll(/\d{1,3}(?:\.\d{3})*/gu)].map((m) =>
        Number(m[0].replaceAll('.', '')),
      );
      expect(sums[4]).toBe(sums[5]);
      await expect(page.locator('[data-unbalanced]')).toHaveCount(0);
      await shot(page, 'flow6-gross');
    });

    test('flow 7: ledger, sort by Nợ, widen Diễn giải, hide Số dư, it persists, reset', async ({
      page,
    }) => {
      // A phone draws cards, which have neither heads nor a gear: the flow is the table's.
      test.skip(
        profile.touch,
        'The column heads and the gear are the table at tablet widths and up.',
      );
      // Start from the default view: what an earlier run (or a person) saved for this table is let go of first.
      await page.request.delete(
        `${applicationUrl}/api/me/tableSettings/accounting.reports.generalLedger`,
        {
          headers: {
            origin: origin(),
            'Idempotency-Key': crypto.randomUUID(),
          },
        },
      );
      await page.goto(`${applicationUrl}/accounting/reports/general-ledger`);
      await expect(
        page.getByRole('heading', { name: 'Sổ cái chi tiết' }),
      ).toBeVisible();
      await pickThisMonth(page);
      const head = (column: string) =>
        page.locator(`th[data-column=${column}]`);
      await expect(head('debit')).toBeVisible();
      await expect(head('balance')).toBeVisible();

      // Sorting by Nợ goes to the server and is kept on the URL; the balance (right only in date order) gives way.
      const sorted = page.waitForResponse(
        (response) =>
          response.url().includes('/accounting/reports/generalLedger') &&
          response.url().includes('sortBy=debit'),
      );
      await head('debit').locator('[data-slot=data-table-sort]').click();
      await sorted;
      await expect(page).toHaveURL(/sortBy=debit&sortDir=asc/u);
      await expect(head('balance')).toHaveCount(0);
      await expect(
        page.locator('[data-slot=ledger-balance-note]'),
      ).toBeVisible();
      await shot(page, 'flow7-sorted');
      await page.getByRole('button', { name: 'Về thứ tự theo ngày' }).click();
      await expect(page).not.toHaveURL(/sortBy=/u);
      await expect(head('balance')).toBeVisible();

      // Widen the column that carries Diễn giải by dragging the handle at its right edge: its own column when the table has
      // room for eight (1200px and more), the Chứng từ column (the description is its second line) in the two-line layout
      // a 1440 window with the side bar open gets.
      const remarks = (await head('remarks').count())
        ? head('remarks')
        : head('voucher');
      const widthBefore = (await remarks.boundingBox())!.width;
      const handle = remarks.locator('[data-slot=data-table-resize]');
      const box = (await handle.boundingBox())!;
      // The handle straddles the edge; its half over the next heading is under that heading, so take the half inside.
      const grip = { x: box.x + 2, y: box.y + box.height / 2 };
      await page.mouse.move(grip.x, grip.y);
      await page.mouse.down();
      await page.mouse.move(grip.x + 140, grip.y, { steps: 8 });
      await page.mouse.up();
      await expect
        .poll(async () => (await remarks.boundingBox())!.width)
        .toBeGreaterThan(widthBefore + 60);
      const widened = (await remarks.boundingBox())!.width;

      // The gear: hide Số dư and press Cập nhật.
      await expect(head('balance')).toBeVisible();
      await page.locator('[data-slot=data-table-settings]').click();
      const dialog = page
        .getByRole('dialog')
        .filter({ hasText: 'Cấu hình cột' });
      const pin = (row: string) =>
        dialog
          .getByText(row, { exact: true })
          .locator('xpath=..')
          .getByRole('checkbox', { name: 'Dính' });
      await expect(dialog).toBeVisible();
      await dialog
        .getByText('Số dư', { exact: true })
        .locator('xpath=..')
        .getByRole('checkbox', { name: 'Hiện cột' })
        .click();
      await shot(page, 'flow7-settings');
      const saved = page.waitForResponse(
        (response) =>
          response.url().includes('/me/tableSettings/') &&
          response.request().method() === 'PUT',
      );
      await dialog.getByRole('button', { name: 'Cập nhật' }).click();
      expect((await saved).status()).toBe(204);
      await expect(dialog).toBeHidden();
      await expect(head('balance')).toHaveCount(0);

      // After a reload the saved view is still there: the column is gone and Diễn giải keeps its width.
      await page.reload();
      await expect(head('debit')).toBeVisible();
      await expect(head('balance')).toHaveCount(0);
      expect(
        Math.abs((await remarks.boundingBox())!.width - widened),
      ).toBeLessThan(24);
      await shot(page, 'flow7-reloaded');

      // Pin one column ("Dính"): it stays where it is while the table scrolls sideways; the choice is kept with the rest.
      await page.locator('[data-slot=data-table-settings]').click();
      await expect(dialog).toBeVisible();
      await pin('Ngày').click();
      const pinned = page.waitForResponse(
        (response) =>
          response.url().includes('/me/tableSettings/') &&
          response.request().method() === 'PUT',
      );
      await dialog.getByRole('button', { name: 'Cập nhật' }).click();
      expect((await pinned).status()).toBe(204);
      await page.reload();
      await expect(head('debit')).toBeVisible();
      await expect(head('balance')).toHaveCount(0);
      await page.locator('[data-slot=data-table-settings]').click();
      await expect(dialog).toBeVisible();
      await expect(pin('Ngày')).toBeChecked();
      await dialog.getByRole('button', { name: 'Về mặc định' }).click();
      await expect(head('balance')).toBeVisible();
      // The reset let go of the pin as well.
      await page.locator('[data-slot=data-table-settings]').click();
      await expect(dialog).toBeVisible();
      await expect(pin('Ngày')).not.toBeChecked();
    });
  });
}
