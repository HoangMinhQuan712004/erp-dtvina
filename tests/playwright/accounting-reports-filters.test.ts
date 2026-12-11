/// <reference lib="dom" />
import {
  expect as baseExpect,
  test,
  type Locator,
  type Page,
} from '@playwright/test';

// The toolbar of the accounting reports (components.md, "Khung báo cáo"; docs/design/accounting-ui.md, "Làm lại 3", việc B),
// against the running application. At 1440, 1024 (mouse), 768 and 390 (touch), light and dark:
//   Tuổi nợ phải thu: before the figures the toolbar is ONE row (at 390 the day, "Lọc" and "⋯"; every other parameter is in
//     the panel); what is applied (the age ranges, "Diễn giải") shows as chips with "Về mặc định"; "Về
//     mặc định" puts it all back; a report saved from it (ERPNext Save, Related Reports) is kept and applies its filters again.
//   Sổ cái chi tiết: one, then three accounts chosen (112, 131, 511): every chip is one line high and as wide as its text,
//     with the panel closed and open.
//   Bảng cân đối số phát sinh: the day row and "Lọc"; the switch "Số ròng" turned off is a chip.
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
// The flows read "this month" against the November data: the browser's clock stays on 30 November (as accounting-b17-flows does), so
// the run does not depend on the day it is made. A report is drawn after a cold compile of its page: wait up to 15 seconds for it.
const expect = baseExpect.configure({ timeout: 15_000 });
test.beforeEach(async ({ page }) => {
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
      const panel = (page: Page) =>
        page.locator('[data-slot=report-filter-panel]');
      const openFilter = async (page: Page) => {
        await press(page.locator('[data-slot=report-filter-button]:visible').first());
        await expect(panel(page)).toBeVisible();
      };
      // Every change in the panel applies at once and the panel has no "Xong": Esc closes it.
      const closeFilter = async (page: Page) => {
        await page.keyboard.press('Escape');
        await expect(panel(page)).toHaveCount(0);
      };
      test.beforeEach(async ({ page }) => {
        await signIn(page);
      });
      // "Về mặc định" is a button on the applied line; on a phone it is in the report's one "⋯" (a second "⋯" on the toolbar row is gone).
      const resetToDefault = async (page: Page) => {
        const button = page.getByRole('button', { name: 'Về mặc định' });
        if (await button.count()) await press(button.first());
        else {
          await press(page.locator('[data-slot=report-menu]'));
          await press(page.getByRole('menuitem', { name: 'Về mặc định' }));
        }
      };
      const expectResetOffered = async (page: Page) => {
        if (profile.width >= 640)
          await expect(page.getByRole('button', { name: 'Về mặc định' })).toBeVisible();
        else {
          await press(page.locator('[data-slot=report-menu]'));
          await expect(page.getByRole('menuitem', { name: 'Về mặc định' })).toBeVisible();
          await page.keyboard.press('Escape');
        }
      };

      /** Every chip on the line is one chip high (a line of text) and its text is not cut by the page. */
      async function expectChipsWhole(page: Page, count: number) {
        const chips = page.locator('[data-slot=report-filter-bar] [data-slot=report-chip]:visible');
        await expect(chips).toHaveCount(count);
        for (const chip of await chips.all()) {
          const box = (await chip.boundingBox())!;
          expect(box.height).toBeLessThanOrEqual(46);
          expect(box.width).toBeGreaterThan(40);
        }
        // The applied row scrolls sideways inside its box: the page never does.
        const overflow = await page.evaluate(
          () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
        );
        expect(overflow).toBeLessThanOrEqual(1);
        const bar = (await page.locator('[data-slot=report-filter-bar]').boundingBox())!;
        expect(bar.height).toBeLessThan(profile.width < 768 ? 200 : count > 1 ? 240 : 170);
      }

      /** How many lines the controls of the toolbar stand on, before its chips (the applied line is not counted). */
      const controlRows = (page: Page) =>
        page.evaluate(() => {
          const bar = document.querySelector('[data-slot=report-filter-bar]');
          if (!bar) return -1;
          const tops = new Set<number>();
          for (const node of bar.querySelectorAll(
            'button, input, [role=combobox]',
          )) {
            // The applied line (chips and "Về mặc định") is not a row of controls (the toolbar wraps it in `report-applied-row`).
            if (node.closest('[data-slot=report-chip], [data-slot=scroll-row], [data-slot=report-applied-row]')) continue;
            const box = node.getBoundingClientRect();
            if (box.width < 4 || box.height < 8) continue;
            // By the middle of the control: a taller box on the same line has another top.
            tops.add(Math.round((box.top + box.height / 2 + scrollY) / 24));
          }
          return tops.size;
        });

      /** A phone has ONE row of controls before the figures (the brief's 390 rule); a wider window may wrap to two. */
      const expectRows = async (page: Page) => {
        const rows = await controlRows(page);
        expect(rows).toBeGreaterThanOrEqual(1);
        expect(rows).toBeLessThanOrEqual(profile.width < 640 ? 1 : 2);
      };

      test('aging: one row, the panel, chips, back to default, a saved report', async ({
        page,
      }) => {
        await page.goto(`${applicationUrl}/accounting/reports/aging-receivable?mode=detail`);
        await expect(
          page.getByRole('heading', { name: 'Công nợ phải thu' }),
        ).toBeVisible();
        await expect(page.locator('[data-slot=report-filter-bar]')).toBeVisible();
        await expect(page.locator('[data-slot=age-tabs]')).toBeVisible();
        await page.waitForLoadState('networkidle');
        // One row of controls before the figures; at the default there is no chip and no "Về mặc định".
        await expectRows(page);
        await expect(page.locator('[data-slot=report-chip]:visible')).toHaveCount(0);
        await expect(page.getByRole('button', { name: 'Về mặc định' })).toHaveCount(0);
        await shot(page, 'aging-closed');

        // "Lọc" opens the panel: each filter has a name and a boxed control.
        await openFilter(page);
        for (const name of ['Khoảng tuổi nợ (ngày)', 'Trung tâm chi phí', 'Nhóm khách hàng', 'Khu vực', 'Điều khoản thanh toán', 'Tài khoản phải thu'])
          await expect(panel(page).getByText(name, { exact: true })).toBeVisible();
        await shot(page, 'aging-panel');

        // The age ranges: typed, applied on Enter; then a chip says so.
        const ranges = panel(page).getByRole('textbox', { name: 'Khoảng tuổi nợ (ngày)' });
        await ranges.fill('15, 45, 75, 105');
        await ranges.press('Enter');
        await expect(page).toHaveURL(/ranges=/u);
        await shot(page, 'aging-panel-applied');
        await closeFilter(page);
        await expect(
          page.locator('[data-slot=report-chip]:visible').first(),
        ).toContainText('Khoảng tuổi: 15, 45, 75, 105');
        await expectChipsWhole(page, 1);
        await expectRows(page);
        await shot(page, 'aging-chips');

        // "Diễn giải": a chip of the row when there is room, a switch of the panel on a phone.
        const toggle = page.locator('[data-slot=toggle-chip]:visible').filter({ hasText: 'Diễn giải' }).first();
        if (await toggle.count()) await press(toggle);
        else {
          await openFilter(page);
          await press(panel(page).getByRole('switch', { name: 'Diễn giải' }));
          await closeFilter(page);
        }
        await expect(page).toHaveURL(/showRemarks=1|showRemarks=true/u);

        // A press on a chip opens the panel again; its × lets go of that filter.
        await press(page.locator('[data-slot=report-chip]:visible').first().locator('button').first());
        await expect(panel(page)).toBeVisible();
        await shot(page, 'aging-panel-from-chip');
        await closeFilter(page);
        // Save what is applied as a report under a name (ERPNext Save); "Về mặc định" clears it; the saved one applies it again.
        const reportName = `[e2e] Tuổi nợ ${profile.name} ${scheme}`;
        const saveMenu = page.getByRole('button', { name: 'Báo cáo đã lưu' });
        if (await saveMenu.count()) await press(saveMenu.first());
        else {
          await press(page.locator('[data-slot=report-menu]'));
          await press(page.getByRole('menuitem', { name: 'Báo cáo đã lưu' }));
        }
        await press(page.getByRole('menuitem', { name: 'Lưu báo cáo' }));
        await page.getByRole('textbox', { name: 'Tên báo cáo' }).fill(reportName);
        await shot(page, 'aging-save');
        await press(page.getByRole('button', { name: 'Lưu', exact: true }));
        // A name that exists is updated, not made again (`save_report`): the same run twice says so.
        await expect(page.getByText(new RegExp(`^(Đã lưu ${reportName.replace(/[[\]]/gu, '\\$&')}|Đã cập nhật báo cáo)`, 'u')).first()).toBeVisible();

        await press(
          page.locator('[data-slot=report-chip]:visible').first().getByRole('button', { name: /^Bỏ / }),
        );
        await expect(page).not.toHaveURL(/ranges=/u);


        await resetToDefault(page);
        await expect(page).not.toHaveURL(/showRemarks=/u);
        await expect(page.locator('[data-slot=report-chip]:visible')).toHaveCount(0);
        await expect(page.getByRole('button', { name: 'Về mặc định' })).toHaveCount(0);

        // Related Reports: a menu button on a wide row, the "⋯" menu on a phone's.
        const saved = page.getByRole('button', { name: 'Báo cáo đã lưu' });
        if (await saved.count()) await press(saved.first());
        else {
          await press(page.locator('[data-slot=report-menu]'));
          await press(page.getByRole('menuitem', { name: 'Báo cáo đã lưu' }));
        }
        await shot(page, 'aging-saved-menu');
        await press(page.getByText(reportName, { exact: true }).first());
        await expect(page).toHaveURL(/showRemarks=1|showRemarks=true/u);
        await expectResetOffered(page);
      });

      test('general ledger: one, then three accounts as chips', async ({ page }) => {
        await page.goto(`${applicationUrl}/accounting/reports/general-ledger`);
        await expect(
          page.getByRole('heading', { name: 'Sổ cái chi tiết' }),
        ).toBeVisible();
        await expectRows(page);
        // The account is a condition: it is chosen in the "Lọc" panel and shows as a chip.
        const pick = async (code: string) => {
          await openFilter(page);
          await press(page.getByRole('combobox', { name: 'Tài khoản' }).first());
          await page.getByPlaceholder('Gõ mã hoặc tên').last().fill(code);
          await press(page.getByRole('option', { name: new RegExp(`^${code}`, 'u') }).first());
          await closeFilter(page);
        };
        await pick('112');
        await expectChipsWhole(page, 1);
        await shot(page, 'ledger-1');
        await openFilter(page);
        await shot(page, 'ledger-1-panel');
        await closeFilter(page);
        await pick('131');
        await pick('511');
        await expectChipsWhole(page, 3);
        await expectRows(page);
        await shot(page, 'ledger-3');
        await openFilter(page);
        await shot(page, 'ledger-3-panel');
      });

      test('trial balance: the day row and "Lọc"; "Số ròng" off is a chip', async ({ page }) => {
        await page.goto(`${applicationUrl}/accounting/reports/trial-balance`);
        await expect(
          page.getByRole('heading', { name: 'Bảng cân đối số phát sinh' }),
        ).toBeVisible();
        await expectRows(page);
        await shot(page, 'trial-closed');
        // A yes or no: a chip of the row when there is room, a switch of the panel on a phone.
        const chip = page.locator('[data-slot=toggle-chip]:visible').filter({ hasText: 'Số ròng' }).first();
        if (await chip.count()) await press(chip);
        else {
          await openFilter(page);
          await press(panel(page).getByRole('switch', { name: 'Số ròng' }));
          await shot(page, 'trial-panel');
          await closeFilter(page);
        }
        await expect(page).toHaveURL(/showNetValues=false/u);
        // Under 640 the applied line says it in a chip; wider, the toggle chip of the row is the sign.
        if (profile.width < 640)
          await expect(page.locator('[data-slot=report-chip]:visible').first()).toContainText(
            'Hiện cả hai bên Nợ và Có',
          );
        await expectResetOffered(page);
        await shot(page, 'trial-chip');
      });
    });
  }
}
