/// <reference lib="dom" />
import { expect, test, type Locator, type Page } from '@playwright/test';

// The filter area of the accounting reports (components.md, "Khung báo cáo: hàng lọc chính, bộ lọc phụ, chip"), against the
// running application, read-only. At 1440, 1024, 768 (touch) and 390 (touch), light and dark:
//   Tuổi nợ phải thu: the line holds the report day, the party and "Tính tuổi nợ theo" at one height and "Lọc"; the
//     panel (a popover, a bottom sheet at 390) names each filter and boxes its control; a secondary filter that is on
//     (the age ranges, "Diễn giải") shows as a chip on the line, a press on the chip opens the panel, its × lets go.
//   Sổ cái chi tiết: one, then three accounts chosen (112, 131, 511): every chip is one line high and as wide as its text,
//     with the panel closed and open.
//   Bảng cân đối số phát sinh: the line holds the days and "Lọc"; the switch "Số ròng" turned off is a chip.
// Run with APP_URL=… E2E_EMAIL=… E2E_PASSWORD=… [SHOTS_DIR=…] pnpm exec playwright test
// tests/playwright/accounting-reports-filters.test.ts
const applicationUrl = process.env.APP_URL?.replace(/\/$/, '');
const username = process.env.E2E_EMAIL;
const password = process.env.E2E_PASSWORD;
const shots = process.env.SHOTS_DIR;
test.skip(
  !applicationUrl || !username || !password,
  'Set APP_URL, E2E_EMAIL and E2E_PASSWORD.',
);
test.describe.configure({ mode: 'serial' });

const origin = () => new URL(applicationUrl!).origin;
async function signIn(page: Page) {
  const response = await page.request.post(
    `${applicationUrl}/api/auth/sign-in/username`,
    { data: { username, password }, headers: { origin: origin() } },
  );
  expect(response.status()).toBe(200);
}

const profiles = [
  { name: '1440 mouse', width: 1440, touch: false },
  { name: '1024 mouse', width: 1024, touch: false },
  { name: '768 touch', width: 768, touch: true },
  { name: '390 touch', width: 390, touch: true },
];

for (const scheme of ['light', 'dark'] as const) {
  for (const profile of profiles) {
    test.describe(`${profile.name} ${scheme}`, () => {
      test.use({
        viewport: { width: profile.width, height: 1000 },
        hasTouch: profile.touch,
        isMobile: profile.touch && profile.width < 768,
        colorScheme: scheme,
      });
      const shot = async (page: Page, name: string) => {
        // A sheet or popover slides in: the picture is taken once it has stopped.
        if (shots) await page.waitForTimeout(450);
        if (shots)
          await page.screenshot({
            path: `${shots}/filters-${name}-${profile.width}-${scheme}.png`,
          });
      };
      const press = (locator: Locator) =>
        profile.touch ? locator.tap() : locator.click();
      test.beforeEach(async ({ page }) => {
        await signIn(page);
      });

      /** Every chip on the line is one chip high (a line of text) and as wide as its own text needs. */
      async function expectChipsWhole(page: Page, count: number) {
        const chips = page.locator('[data-slot=report-filter-bar] [data-slot=report-chip]:visible');
        await expect(chips).toHaveCount(count);
        for (const chip of await chips.all()) {
          const box = (await chip.boundingBox())!;
          expect(box.height).toBeLessThanOrEqual(46);
          // Not squeezed: wider than the × and a few letters, and its own text is not cut by overflow of the page.
          expect(box.width).toBeGreaterThan(70);
          expect(box.x + box.width).toBeLessThanOrEqual(profile.width + 1);
        }
        const bar = (await page.locator('[data-slot=report-filter-bar]').boundingBox())!;
        // Three chips and the line, wrapped as they must, are not a column of letters 450px high.
        expect(bar.height).toBeLessThan(profile.width < 768 ? 400 : count > 1 ? 260 : 200);
      }

      test('aging: the line, the panel, a chip that opens the panel again', async ({
        page,
      }) => {
        await page.goto(`${applicationUrl}/accounting/reports/aging-receivable?mode=detail`);
        await expect(
          page.getByRole('heading', { name: 'Tuổi nợ phải thu' }),
        ).toBeVisible();
        const bar = page.locator('[data-slot=report-filter-bar]');
        await expect(bar).toBeVisible();
        // The report has been read and the table drawn (its first measuring redraws the rows once); measure after that.
        await expect(page.locator('[data-slot=age-tabs]')).toBeVisible();
        await page.waitForLoadState('networkidle');
        // The line is the main filters and "Lọc": every control in it is one height (a phone stacks them full width).
        const heights = await bar
          .locator('button[aria-haspopup], button[role=combobox], [data-slot=report-filter-button]')
          .evaluateAll((nodes) =>
            nodes
              .filter((node) => (node as HTMLElement).offsetParent !== null)
              .map((node) => Math.round(node.getBoundingClientRect().height)),
          );
        expect(Math.max(...heights) - Math.min(...heights)).toBeLessThanOrEqual(4);
        // No heading of the table is cut with "…" while the table has the room: each head's text fits its box.
        if (profile.width >= 1024) {
          await expect(page.locator('thead th[data-leaf]').first()).toBeVisible();
          const cut = await page.evaluate(() =>
            [...document.querySelectorAll('thead th[data-leaf] *')]
              .filter((node) => node.children.length === 0 && node.scrollWidth > node.clientWidth + 1)
              .map((node) => node.textContent),
          );
          expect(cut).toEqual([]);
        }
        await shot(page, 'aging-closed');

        // "Lọc" opens the panel: each filter has a name and a boxed control.
        await press(page.locator('[data-slot=report-filter-button]'));
        const panel = page.locator('[data-slot=report-filter-panel]');
        await expect(panel).toBeVisible();
        for (const name of ['Khoảng tuổi nợ (ngày)', 'Trung tâm chi phí', 'Nhóm khách hàng', 'Khu vực', 'Điều khoản thanh toán', 'Tài khoản phải thu'])
          await expect(panel.getByText(name, { exact: true })).toBeVisible();
        await shot(page, 'aging-panel');

        // The age ranges: typed, applied on Enter; then a chip on the line says so.
        const ranges = panel.getByRole('textbox', { name: 'Khoảng tuổi nợ (ngày)' });
        await ranges.fill('15, 45, 75, 105');
        await ranges.press('Enter');
        await expect(page).toHaveURL(/ranges=/u);
        const switchRemarks = panel.getByRole('switch', { name: 'Diễn giải' });
        await press(switchRemarks);
        await expect(page).toHaveURL(/showRemarks=1|showRemarks=true/u);
        await shot(page, 'aging-panel-applied');
        // On a phone the panel is a bottom sheet whose foot ("Xong") sits outside the scrolling panel.
        await press((profile.touch ? page : panel).getByRole('button', { name: 'Xong' }));
        await expect(panel).toBeHidden();
        const button = page.locator('[data-slot=report-filter-button]');
        await expect(button).toContainText('2');
        await expectChipsWhole(page, 2);
        await expect(
          page.locator('[data-slot=report-chip]:visible').first(),
        ).toContainText('Khoảng tuổi: 15, 45, 75, 105');
        await shot(page, 'aging-chips');

        // A press on a chip opens the panel again; its × lets go of that filter.
        await press(
          page.locator('[data-slot=report-chip]:visible').first().locator('button').first(),
        );
        await expect(panel).toBeVisible();
        await shot(page, 'aging-panel-from-chip');
        // On a phone the panel is a bottom sheet whose foot ("Xong") sits outside the scrolling panel.
        await press((profile.touch ? page : panel).getByRole('button', { name: 'Xong' }));
        await press(
          page
            .locator('[data-slot=report-chip]:visible')
            .first()
            .getByRole('button', { name: /^Bỏ / }),
        );
        await expect(page).not.toHaveURL(/ranges=/u);
        await expectChipsWhole(page, 1);
      });

      test('general ledger: one, then three accounts as chips', async ({ page }) => {
        await page.goto(`${applicationUrl}/accounting/reports/general-ledger`);
        await expect(
          page.getByRole('heading', { name: 'Sổ cái chi tiết' }),
        ).toBeVisible();
        const pick = async (code: string) => {
          await press(page.getByRole('combobox', { name: 'Tài khoản' }).first());
          await page.getByPlaceholder('Gõ mã hoặc tên').last().fill(code);
          await press(page.getByRole('option', { name: new RegExp(`^${code}`, 'u') }).first());
        };
        await pick('112');
        await expectChipsWhole(page, 1);
        await shot(page, 'ledger-1');
        await press(page.locator('[data-slot=report-filter-button]'));
        await expect(page.locator('[data-slot=report-filter-panel]')).toBeVisible();
        await shot(page, 'ledger-1-panel');
        await press(
          page.locator('[data-slot=report-filter-panel]').getByRole('button', { name: 'Xong' }),
        );
        await pick('131');
        await pick('511');
        await expectChipsWhole(page, 3);
        await shot(page, 'ledger-3');
        await press(page.locator('[data-slot=report-filter-button]'));
        await expect(page.locator('[data-slot=report-filter-panel]')).toBeVisible();
        await shot(page, 'ledger-3-panel');
      });

      test('trial balance: the days and "Lọc"; "Số ròng" off is a chip', async ({ page }) => {
        await page.goto(`${applicationUrl}/accounting/reports/trial-balance`);
        await expect(
          page.getByRole('heading', { name: 'Bảng cân đối số phát sinh' }),
        ).toBeVisible();
        await shot(page, 'trial-closed');
        await press(page.locator('[data-slot=report-filter-button]'));
        const panel = page.locator('[data-slot=report-filter-panel]');
        await expect(panel).toBeVisible();
        await press(panel.getByRole('switch', { name: 'Số ròng' }));
        await expect(page).toHaveURL(/showNetValues=false/u);
        await shot(page, 'trial-panel');
        // On a phone the panel is a bottom sheet whose foot ("Xong") sits outside the scrolling panel.
        await press((profile.touch ? page : panel).getByRole('button', { name: 'Xong' }));
        await expectChipsWhole(page, 1);
        await expect(page.locator('[data-slot=report-chip]:visible').first()).toContainText(
          'Hiện cả hai bên Nợ và Có',
        );
        await shot(page, 'trial-chip');
      });
    });
  }
}
