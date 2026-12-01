/// <reference lib="dom" />
import { expect, test, type Page } from '@playwright/test';

// Flows 4 and 5 of System settings › Kế toán (docs/design/accounting-ui.md, "Luồng 4", "Luồng 5", "Kiểm từng luồng trên
// trình duyệt" 4 and 5), against the running application: the chart tab, whose books already have entries on the dev
// database, and the Khoá sổ tab. The steps of a chart load cannot be done for real on a database with entries, so the
// answers of `accounting/charts/*` (status, previews, the load) are given by the test; nothing reaches the server that
// writes. The closing date is likewise answered by the test and never saved: every change is left by "Bỏ thay đổi", or by
// Esc in the question that reopens a period, and a save that reached the server fails the test. This file stands apart
// from `accounting-settings-flows.test.ts` (flows 1 to 3), which another session writes.
// Run with APP_URL=http://127.0.0.1:13100/main E2E_EMAIL=… E2E_PASSWORD=… [SHOTS_DIR=…] pnpm exec playwright test
// tests/playwright/accounting-settings-flows-chart-closing.test.ts
const applicationUrl = process.env.APP_URL?.replace(/\/$/, '');
const username = process.env.E2E_EMAIL;
const password = process.env.E2E_PASSWORD;
const shots = process.env.SHOTS_DIR;
test.skip(
  !applicationUrl || !username || !password,
  'Set APP_URL, E2E_EMAIL and E2E_PASSWORD.',
);

async function signIn(page: Page) {
  const response = await page.request.post(
    `${applicationUrl}/api/auth/sign-in/username`,
    {
      data: { username, password },
      headers: { origin: new URL(applicationUrl!).origin },
    },
  );
  expect(response.status()).toBe(200);
}
const shot = async (page: Page, name: string) => {
  if (shots)
    await page.screenshot({ path: `${shots}/${name}.png`, fullPage: true });
};
const fitsTheViewport = (page: Page) =>
  page
    .locator('html')
    .evaluate(
      (element) =>
        (element as unknown as { scrollWidth: number; clientWidth: number })
          .scrollWidth <=
        (element as unknown as { clientWidth: number }).clientWidth,
    );

/** "Today" for the page, so the month strip does not depend on the day the test runs. */
const TODAY = new Date(2026, 10, 28, 9, 0, 0);

const account = (
  key: string,
  parentKey: string | null,
  number: string,
  name: string,
  line: number,
  rootType: string,
  problem = false,
) => ({
  key,
  parentKey,
  line,
  number,
  name,
  isGroup: parentKey === null,
  accountType: null,
  rootType,
  problem,
});
/** A chart long enough for the tree to scroll: 4 roots with 12 accounts under each. */
const treeOf = (bad: readonly number[]) => {
  const out: ReturnType<typeof account>[] = [];
  const roots: [string, string, string][] = [
    ['1', 'Tài sản', 'asset'],
    ['3', 'Nợ phải trả', 'liability'],
    ['5', 'Doanh thu', 'income'],
    ['6', 'Chi phí', 'expense'],
  ];
  let line = 2;
  for (const [number, name, rootType] of roots) {
    out.push(account(number, null, number, name, line++, rootType));
    for (let index = 1; index <= 12; index += 1) {
      const key = `${number}${String(index).padStart(2, '0')}`;
      const current = line++;
      out.push(
        account(
          key,
          number,
          key,
          `Tài khoản ${key} dài tên một chút để thử xuống dòng`,
          current,
          rootType,
          bad.includes(current),
        ),
      );
    }
  }
  return out;
};
const preview = (bad: readonly number[]) => ({
  data: {
    accounts: treeOf(bad),
    roots: 4,
    problems: bad.map((line) => ({
      line,
      code: line === 52 ? 'parentMissing' : 'noRootType',
      account: `Dòng ${line}`,
      value: '338 Phải trả khác',
    })),
    notes: [],
    file: null,
    missingRoots: [],
    missingTypes: [],
    refusal: null,
    defaults:
      bad.length === 0
        ? [
            {
              column: 'defaultReceivableAccount',
              number: '131',
              name: 'Phải thu',
            },
            {
              column: 'defaultPayableAccount',
              number: '331',
              name: 'Phải trả',
            },
          ]
        : [],
    defaultsMissing: [],
    ok: bad.length === 0,
  },
});

// Default: the two ends. WIDTHS=1024,768,1850 adds a run at other widths (a width under 1024 is driven by touch).
const sizes = (process.env.WIDTHS ?? '1440,390')
  .split(',')
  .map((width) => ({
    width: Number(width),
    height: width === '1850' ? 1000 : 900,
  }));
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

      test('flow 4, the books have entries: the status card and the lock, no source, no steps, no grey button', async ({
        page,
      }) => {
        await signIn(page);
        await page.goto(`${applicationUrl}/settings/accounting/chart`);
        const status = page.locator('[data-slot="chart-status"]');
        await expect(status).toBeVisible();
        await expect(status).toContainText('Bút toán đã ghi');
        await expect(status).toContainText('Đã có');
        const lock = page.locator('[data-slot="chart-locked"]');
        await expect(lock).toBeVisible();
        await expect(
          page.getByText('Không nạp lại được vì sổ đã có bút toán'),
        ).toBeVisible();
        await expect(
          lock.getByRole('button', { name: 'Mở hệ thống tài khoản' }),
        ).toBeVisible();
        await expect(page.getByRole('radio')).toHaveCount(0);
        await expect(
          page.getByRole('button', { name: 'Nạp hệ thống tài khoản' }),
        ).toHaveCount(0);
        expect(await fitsTheViewport(page)).toBe(true);
        await shot(page, `chart-locked-${tag}`);
      });

      test('flow 4, the steps: choose a file with two errors, see them, fix, choose again, load', async ({
        page,
      }) => {
        await signIn(page);
        const asked = { previewUpload: 0, upload: 0 };
        await page.route('**/api/accounting/charts/status', (route) =>
          route.fulfill({
            json: {
              data: {
                accounts: 196,
                costCenters: 12,
                hasEntries: false,
                chartOfAccounts: 'vn_tt99_2025',
              },
            },
          }),
        );
        await page.route('**/api/accounting/charts/preview-upload', (route) => {
          asked.previewUpload += 1;
          return route.fulfill({
            json: preview(asked.previewUpload === 1 ? [52, 117] : []),
          });
        });
        await page.route('**/api/accounting/charts/preview', (route) =>
          route.fulfill({ json: preview([]) }),
        );
        await page.route(
          /\/api\/accounting\/charts\/(upload|load)$/u,
          (route) => {
            asked.upload += 1;
            return route.fulfill({
              json: {
                data: {
                  accounts: 49,
                  costCenters: 3,
                  defaultsSet: [
                    'defaultReceivableAccount',
                    'defaultPayableAccount',
                  ],
                  defaultsMissing: [],
                },
              },
            });
          },
        );
        await page.goto(`${applicationUrl}/settings/accounting/chart`);
        const steps = page.locator('[data-slot="chart-step"]');
        await expect(steps).toHaveCount(3);
        const loadButton = page.getByRole('button', {
          name: 'Nạp hệ thống tài khoản',
        });
        await expect(loadButton).toBeDisabled();
        await expect(page.locator('[data-slot="chart-why"]')).toContainText(
          'Xem trước xong mới nạp được',
        );
        await shot(page, `chart-steps-${tag}`);

        // Choose the file source, then the file: the preview runs by itself, once.
        await press(page.getByRole('radio', { name: 'Từ tệp CSV hoặc Excel' }));
        expect(asked.previewUpload).toBe(0);
        const [chooser] = await Promise.all([
          page.waitForEvent('filechooser'),
          press(
            page.getByRole('button', { name: 'Chọn hoặc kéo thả tệp vào đây' }),
          ),
        ]);
        await chooser.setFiles({
          name: 'he-thong-tk-2026.csv',
          mimeType: 'text/csv',
          buffer: Buffer.from('Account Name,Parent Account\n'),
        });
        const chips = page.locator('[data-slot="chart-chips"]');
        await expect(chips).toContainText('2 lỗi');
        expect(asked.previewUpload).toBe(1);
        const problems = page.locator('[data-slot="chart-problems"]');
        await expect(problems).toContainText('Dòng 52');
        await expect(problems).toContainText('Dòng 117');
        await expect(loadButton).toBeDisabled();
        await expect(page.locator('[data-slot="chart-why"]')).toContainText(
          'Sửa 2 lỗi trong tệp rồi chọn lại tệp để nạp',
        );
        expect(await fitsTheViewport(page)).toBe(true);
        await shot(page, `chart-errors-${tag}`);

        // "Xem trong cây": line 52 comes into view inside the tree, which stays a bounded height.
        await press(
          problems.getByRole('button', { name: 'Xem trong cây' }).first(),
        );
        const row = page.locator('[data-tree-row="611"]');
        await expect(row).toBeVisible();
        await expect(row).toBeInViewport();
        const treeBox = await page
          .locator('[data-slot="chart-tree"]')
          .boundingBox();
        expect(treeBox!.height).toBeLessThanOrEqual(420);
        await shot(page, `chart-tree-${tag}`);

        // Fix the file and choose it again: the same button now says "Chọn tệp khác"; errors gone, load on.
        const [again] = await Promise.all([
          page.waitForEvent('filechooser'),
          press(page.getByRole('button', { name: 'Chọn tệp khác' })),
        ]);
        await again.setFiles({
          name: 'he-thong-tk-2026-da-sua.csv',
          mimeType: 'text/csv',
          buffer: Buffer.from('Account Name,Parent Account\n'),
        });
        await expect(chips).toContainText('Đã hết 2 lỗi');
        expect(asked.previewUpload).toBe(2);
        await expect(loadButton).toBeEnabled();
        await shot(page, `chart-fixed-${tag}`);

        // The question: "Huỷ" has the focus, the words say it cannot be undone; nothing is sent while it is "Huỷ".
        await press(loadButton);
        const question = page.getByRole('alertdialog');
        await expect(question).toBeVisible();
        await expect(question).toContainText('Không hoàn tác được');
        // A touch opening leaves the focus on the dialog itself (the browser shows no keyboard cursor); keys are for mouse.
        if (!touch)
          await expect(
            question.getByRole('button', { name: 'Huỷ' }),
          ).toBeFocused();
        await shot(page, `chart-confirm-${tag}`);
        if (touch) await press(question.getByRole('button', { name: 'Huỷ' }));
        else await page.keyboard.press('Escape');
        await expect(question).toBeHidden();
        expect(asked.upload).toBe(0);
        await press(loadButton);
        await press(
          page
            .getByRole('alertdialog')
            .getByRole('button', { name: 'Xoá và nạp' }),
        );
        const result = page.locator('[data-slot="chart-result"]');
        await expect(result).toContainText(
          'Đã nạp 49 tài khoản và 3 trung tâm chi phí',
        );
        await expect(result).toContainText('Đã điền 2 tài khoản mặc định');
        await expect(steps).toHaveCount(0);
        expect(asked.upload).toBe(1);
        expect(await fitsTheViewport(page)).toBe(true);
        await shot(page, `chart-loaded-${tag}`);
        await press(result.getByRole('button', { name: 'Xem tab Công ty' }));
        await expect(page).toHaveURL(/settings\/accounting\/company/u);
      });

      if (!touch)
        test('flow 4, dropping a file on the drop area previews it with no other press', async ({
          page,
        }) => {
          await signIn(page);
          let previews = 0;
          await page.route('**/api/accounting/charts/status', (route) =>
            route.fulfill({
              json: {
                data: {
                  accounts: 196,
                  costCenters: 12,
                  hasEntries: false,
                  chartOfAccounts: null,
                },
              },
            }),
          );
          await page.route(
            '**/api/accounting/charts/preview-upload',
            (route) => {
              previews += 1;
              return route.fulfill({ json: preview([]) });
            },
          );
          await page.goto(`${applicationUrl}/settings/accounting/chart`);
          const drop = page.locator('[data-slot="chart-drop"]');
          await expect(drop).toBeVisible();
          await drop.evaluate((element) => {
            const data = new DataTransfer();
            data.items.add(
              new File(['x'], 'tha-vao.csv', { type: 'text/csv' }),
            );
            for (const type of ['dragover', 'drop'])
              element.dispatchEvent(
                new DragEvent(type, {
                  bubbles: true,
                  cancelable: true,
                  dataTransfer: data,
                }),
              );
          });
          await expect(page.locator('[data-slot="chart-chips"]')).toContainText(
            'Không có lỗi',
          );
          expect(previews).toBe(1);
          await expect(
            page.getByRole('radio', { name: 'Từ tệp CSV hoặc Excel' }),
          ).toBeChecked();
        });

      test('flow 5, Khoá sổ: the months, a month to close, a month to reopen, the question, the quick buttons', async ({
        page,
      }) => {
        await signIn(page);
        await page.clock.setFixedTime(TODAY);
        let saved = 0;
        // The company as if the books were closed through 31/10/2026; it is never written.
        await page.route('**/api/accounting/company', async (route) => {
          if (route.request().method() === 'GET') {
            const response = await route.fetch();
            const body = await response.json();
            return route.fulfill({
              response,
              json: {
                ...body,
                data: {
                  ...body.data,
                  accountsFrozenTillDate: '2026-10-31',
                  roleAllowedForFrozenEntries: null,
                },
              },
            });
          }
          saved += 1;
          return route.fulfill({ status: 500, json: {} });
        });
        await page.goto(`${applicationUrl}/settings/accounting/closing`);
        const status = page.locator('[data-slot="closing-status"]');
        await expect(status).toContainText('Sổ đã khoá đến hết ngày');
        await expect(status).toContainText('31/10/2026');
        const months = page.locator('[data-slot="month-strip"] [data-month]');
        await expect(months).toHaveCount(12);
        await expect(
          page.locator('[data-month][data-state="locked"]'),
        ).toHaveCount(10);
        await expect(page.locator('[data-month="2026-11"]')).toHaveAttribute(
          'data-state',
          'open',
        );
        // The hint on the tab, and the shape of the strip at the width.
        await expect(page.getByRole('tab', { name: /Khoá sổ/u })).toContainText(
          'đến 31/10',
        );
        const boxes = await months.evaluateAll((elements) =>
          elements.map((element) => {
            const box = element.getBoundingClientRect();
            return { x: box.x, y: box.y, w: box.width, h: box.height };
          }),
        );
        expect(boxes.every((box) => box.h >= 40)).toBe(true);
        if (width < 640) {
          expect(new Set(boxes.map((box) => Math.round(box.y))).size).toBe(2);
          expect(
            boxes.filter(
              (box) => Math.round(box.y) === Math.round(boxes[0]!.y),
            ),
          ).toHaveLength(6);
        } else {
          expect(new Set(boxes.map((box) => Math.round(box.y))).size).toBe(1);
        }
        expect(await fitsTheViewport(page)).toBe(true);
        await shot(page, `closing-${tag}`);

        // Close November: the field takes the last day, the month is striped, the bar says the days.
        await press(page.locator('[data-month="2026-11"]'));
        await expect(
          page.getByRole('button', {
            name: /^Ngày khoá sổ \(khoá đến hết ngày\): 30\/11\/2026/u,
          }),
        ).toBeVisible();
        await expect(page.locator('[data-month="2026-11"]')).toHaveAttribute(
          'data-state',
          'willLock',
        );
        await expect(page.locator('[data-slot="month-legend"]')).toContainText(
          'Sẽ khoá khi lưu',
        );
        const bar = page.locator('[data-slot="save-bar"]');
        await expect(bar).toContainText('Khoá thêm tháng 11/2026');
        await expect(bar).toContainText(
          'chứng từ ngày 01/11/2026 đến 30/11/2026 không ghi, sửa, huỷ được',
        );
        const row = page.locator('[data-setting-id="accountsFrozenTillDate"]');
        await expect(row.locator('[data-slot="changed-chip"]')).toBeVisible();
        await expect(row.locator('[data-slot="previous-value"]')).toContainText(
          '31/10/2026',
        );
        // The big sentence still says what is saved.
        await expect(status).toContainText('31/10/2026');
        expect(await fitsTheViewport(page)).toBe(true);
        await shot(page, `closing-lockmore-${tag}`);
        await press(bar.getByRole('button', { name: 'Bỏ thay đổi' }));
        await expect(bar).toBeHidden();
        await expect(page.locator('[data-month="2026-11"]')).toHaveAttribute(
          'data-state',
          'open',
        );

        // Reopen: press September; October is amber; Lưu asks; "Giữ khoá" has the focus; Esc keeps the draft.
        await press(page.locator('[data-month="2026-09"]'));
        await expect(page.locator('[data-month="2026-10"]')).toHaveAttribute(
          'data-state',
          'willReopen',
        );
        await expect(page.locator('[data-slot="month-legend"]')).toContainText(
          'Sẽ mở lại khi lưu',
        );
        await expect(bar).toContainText('Mở lại tháng 10/2026');
        await shot(page, `closing-reopen-${tag}`);
        await press(bar.getByRole('button', { name: /^Lưu/u }));
        const question = page.getByRole('alertdialog');
        await expect(question).toContainText('Mở lại tháng 10/2026?');
        await expect(question).toContainText('01/10/2026 đến 31/10/2026');
        if (!touch)
          await expect(
            question.getByRole('button', { name: 'Giữ khoá' }),
          ).toBeFocused();
        await shot(page, `closing-question-${tag}`);
        if (touch)
          await press(question.getByRole('button', { name: 'Giữ khoá' }));
        else await page.keyboard.press('Escape');
        await expect(question).toBeHidden();
        expect(saved).toBe(0);
        await expect(page.locator('[data-month="2026-10"]')).toHaveAttribute(
          'data-state',
          'willReopen',
        );
        await press(bar.getByRole('button', { name: 'Bỏ thay đổi' }));
        await expect(bar).toBeHidden();

        // The quick buttons: the one that is already the value is dimmed and says so; another fills the field.
        const lastMonth = page.locator('[data-quick="lastMonth"]');
        await expect(lastMonth).toBeDisabled();
        await expect(lastMonth).toContainText('đang chọn');
        await press(page.locator('[data-quick="lastQuarter"]'));
        await expect(
          page.getByRole('button', {
            name: /^Ngày khoá sổ \(khoá đến hết ngày\): 30\/09\/2026/u,
          }),
        ).toBeVisible();
        await expect(lastMonth).toBeEnabled();
        await press(bar.getByRole('button', { name: 'Bỏ thay đổi' }));
        expect(await fitsTheViewport(page)).toBe(true);
        expect(saved).toBe(0);
      });

      if (!touch)
        test('flow 5, Khoá sổ by keyboard: arrows between months, Enter picks', async ({
          page,
        }) => {
          await signIn(page);
          await page.clock.setFixedTime(TODAY);
          await page.route('**/api/accounting/company', async (route) => {
            if (route.request().method() !== 'GET')
              return route.fulfill({ status: 500, json: {} });
            const response = await route.fetch();
            const body = await response.json();
            return route.fulfill({
              response,
              json: {
                ...body,
                data: { ...body.data, accountsFrozenTillDate: '2026-10-31' },
              },
            });
          });
          await page.goto(`${applicationUrl}/settings/accounting/closing`);
          await expect(page.locator('[data-month]')).toHaveCount(12);
          await page.locator('[data-month="2026-11"]').focus();
          await page.keyboard.press('ArrowRight');
          await expect(page.locator('[data-month="2026-12"]')).toBeFocused();
          await page.keyboard.press('ArrowLeft');
          await page.keyboard.press('ArrowLeft');
          await expect(page.locator('[data-month="2026-10"]')).toBeFocused();
          await page.keyboard.press('Enter');
          // 31/10 is the saved date, so nothing is changed and no bar shows.
          await expect(page.locator('[data-slot="save-bar"]')).toBeHidden();
          await page.keyboard.press('ArrowLeft');
          await page.keyboard.press('Enter');
          const bar = page.locator('[data-slot="save-bar"]');
          await expect(bar).toContainText('Mở lại tháng 10/2026');
          await bar.getByRole('button', { name: 'Bỏ thay đổi' }).click();
        });

      test('flow 5, nothing is closed on the dev database: "Sổ chưa khoá", months not coloured, quick buttons usable', async ({
        page,
      }) => {
        await signIn(page);
        await page.clock.setFixedTime(TODAY);
        await page.goto(`${applicationUrl}/settings/accounting/closing`);
        const status = page.locator('[data-slot="closing-status"]');
        await expect(status).toBeVisible();
        const frozen = await status.textContent();
        test.skip(
          !/Sổ chưa khoá/u.test(frozen ?? ''),
          'The dev database has a closing date.',
        );
        await expect(page.locator('[data-month]')).toHaveCount(12);
        await expect(
          page.locator('[data-month][data-state="locked"]'),
        ).toHaveCount(0);
        await expect(page.locator('[data-quick="lastMonth"]')).toBeEnabled();
        await shot(page, `closing-open-${tag}`);
      });
    });
  }
}
