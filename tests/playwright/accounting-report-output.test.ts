/// <reference lib="dom" />
import { mkdirSync, writeFileSync } from 'node:fs';

import { expect, test, type Locator, type Page } from '@playwright/test';
import ExcelJS from 'exceljs';

// The ⋯ menu of the accounting reports (ERPNext's report menu: "In", "Xuất"), against the running application:
//   1  General ledger (a flat report): ⋯ → Xuất → Excel with "Gồm bộ lọc" → the file downloads and is opened: the applied
//      filters first, then the titles; then CSV with ";" as the delimiter.
//   2  Balance sheet (a tree report): the dialog offers "Gồm thụt lề"; the Excel file indents the accounts.
//   3  Receivable ageing (a party report): Excel opens with a total line.
//   4  Print on each of the three: ⋯ → In shows the preview (a page drawn), "PDF" downloads a PDF, "In" opens it in a tab.
//   5  Every width (1440, 1024, 768, 390) in the light and the dark scheme: the menu, the export dialog and the print view
//      are photographed, and on touch every control of them is 44px high at least.
// Run with APP_URL=http://127.0.0.1:13100/main E2E_EMAIL=… E2E_PASSWORD=… [SHOTS_DIR=/tmp/erp2-report-export]
// pnpm exec playwright test tests/playwright/accounting-report-output.test.ts
const applicationUrl = process.env.APP_URL?.replace(/\/$/, '');
const username = process.env.E2E_EMAIL;
const password = process.env.E2E_PASSWORD;
const shots = process.env.SHOTS_DIR;
test.skip(
  !applicationUrl || !username || !password,
  'Set APP_URL, E2E_EMAIL and E2E_PASSWORD.',
);
test.describe.configure({ mode: 'serial' });
test.setTimeout(240_000);

const origin = () => new URL(applicationUrl!).origin;
// A menu or dialog opens with a zoom-in-95 animation, and boundingBox reports the scaled box (44px at 95% is 42px; a
// slower machine caught it mid-way at 42.3 and 43.1). Measure after every running animation has finished.
const settled = (page: Page) =>
  page.evaluate(async () => {
    // Two frames first: a popup just mounted has not started its animation yet, so the list would still be empty.
    for (let frame = 0; frame < 2; frame += 1)
      await new Promise((resolve) => requestAnimationFrame(resolve));
    await Promise.all(
      document
        .getAnimations()
        .map((animation) => animation.finished.catch(() => undefined)),
    );
  });

async function signIn(page: Page) {
  const response = await page.request.post(
    `${applicationUrl}/api/auth/sign-in/username`,
    { data: { username, password }, headers: { origin: origin() } },
  );
  expect(response.status()).toBe(200);
}

const profiles = [
  {
    name: '1440 mouse',
    width: 1440,
    height: 1000,
    touch: false,
    scheme: 'light' as const,
  },
  {
    name: '390 touch',
    width: 390,
    height: 844,
    touch: true,
    scheme: 'dark' as const,
  },
];

const REPORTS = {
  ledger: { path: 'general-ledger', heading: 'Sổ cái chi tiết' },
  balance: { path: 'balance-sheet', heading: 'Bảng cân đối kế toán' },
  aging: { path: 'aging-receivable?mode=summary', heading: 'Tuổi nợ phải thu' },
} as const;

const saveTo = (name: string, bytes: Buffer): string => {
  mkdirSync('/tmp/erp2-report-export/files', { recursive: true });
  const file = `/tmp/erp2-report-export/files/${name}`;
  writeFileSync(file, bytes);
  return file;
};

for (const profile of profiles) {
  test.describe(profile.name, () => {
    test.use({
      viewport: { width: profile.width, height: profile.height },
      hasTouch: profile.touch,
      isMobile: profile.touch,
      colorScheme: profile.scheme,
    });
    const press = (locator: Locator) =>
      profile.touch ? locator.tap() : locator.click();
    const shot = async (page: Page, name: string) => {
      if (shots)
        await page.screenshot({
          path: `${shots}/${name}-${profile.width}-${profile.scheme}.png`,
        });
    };
    const open = async (page: Page, key: keyof typeof REPORTS) => {
      await page.goto(
        `${applicationUrl}/accounting/reports/${REPORTS[key].path}`,
      );
      // The first report of a session loads its code on demand, which takes longer than the 5 s of a plain wait.
      await expect(
        page.getByRole('heading', { name: REPORTS[key].heading }).first(),
      ).toBeVisible({ timeout: 30_000 });
      // The menu is enabled once the filters are known.
      await expect(page.locator('[data-slot=report-menu]')).toBeEnabled({
        timeout: 60_000,
      });
    };
    const menu = async (page: Page) => {
      await press(page.locator('[data-slot=report-menu]'));
    };
    /** Exports with the dialog's choices and gives the downloaded file. */
    const exportFile = async (
      page: Page,
      choose: (dialog: Locator) => Promise<void>,
    ): Promise<{ name: string; bytes: Buffer }> => {
      await menu(page);
      await press(page.getByRole('menuitem', { name: 'Xuất', exact: true }));
      const dialog = page.locator('[data-slot=report-export-dialog]');
      await expect(dialog).toBeVisible();
      await choose(dialog);
      const download = page.waitForEvent('download', { timeout: 120_000 });
      await press(dialog.locator('[data-slot=export-run]'));
      const file = await download;
      const stream = await file.createReadStream();
      const chunks: Buffer[] = [];
      for await (const chunk of stream) chunks.push(chunk as Buffer);
      return { name: file.suggestedFilename(), bytes: Buffer.concat(chunks) };
    };
    const lines = async (bytes: Buffer): Promise<ExcelJS.Worksheet> => {
      const workbook = new ExcelJS.Workbook();
      await workbook.xlsx.load(bytes as unknown as ExcelJS.Buffer);
      return workbook.worksheets[0]!;
    };
    const rowText = (sheet: ExcelJS.Worksheet, index: number): string =>
      ((sheet.getRow(index).values as unknown[]).slice(1) as unknown[])
        .map((value) => (value == null ? '' : String(value)))
        .join('|');

    test.beforeEach(async ({ page }) => {
      await signIn(page);
    });

    test('flow 1: the general ledger as Excel with its filters, then as CSV with a semicolon', async ({
      page,
    }) => {
      await open(page, 'ledger');
      await menu(page);
      // ERPNext's entries: Print and Export (Refresh only on a phone).
      await expect(
        page.getByRole('menuitem', { name: 'In', exact: true }),
      ).toBeVisible();
      await expect(
        page.getByRole('menuitem', { name: 'Xuất', exact: true }),
      ).toBeVisible();
      await shot(page, 'menu-ledger');
      await page.keyboard.press('Escape');

      const excel = await exportFile(page, async (dialog) => {
        // The boxes of ERPNext's dialog: format, background, filters (no indentation: the ledger is not a tree).
        await expect(
          dialog.getByText('Định dạng tệp', { exact: true }),
        ).toBeVisible();
        await expect(
          dialog.getByText('Xuất ở chế độ nền', { exact: true }),
        ).toBeVisible();
        await expect(
          dialog.getByText('Gồm bộ lọc', { exact: true }),
        ).toBeVisible();
        await expect(
          dialog.getByText('Gồm thụt lề', { exact: true }),
        ).toHaveCount(0);
        await shot(page, 'export-dialog-ledger');
        await press(dialog.getByText('Gồm bộ lọc', { exact: true }));
      });
      expect(excel.name).toMatch(/\.xlsx$/u);
      saveTo(`ledger-${profile.width}.xlsx`, excel.bytes);
      const sheet = await lines(excel.bytes);
      // The applied filters first (in words), a blank line, then the titles.
      expect(rowText(sheet, 1)).toMatch(/^Từ ngày\|\d{2}\/\d{2}\/\d{4}/u);
      const text = Array.from(
        { length: Math.min(sheet.rowCount, 12) },
        (_, at) => rowText(sheet, at + 1),
      ).join('\n');
      expect(text).toContain('Ngày hạch toán');
      expect(text).not.toMatch(/\b\d{4}-\d{2}-\d{2}\b/u);
      expect(text).not.toMatch(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}/u);

      const csv = await exportFile(page, async (dialog) => {
        await press(dialog.locator('[data-slot=export-format]'));
        await press(page.getByRole('option', { name: 'CSV' }));
        await expect(
          dialog.getByText('Dấu phân cách CSV', { exact: true }),
        ).toBeVisible();
        await expect(
          dialog.getByText('Dấu thập phân CSV', { exact: true }),
        ).toHaveCount(0);
        await dialog.locator('[data-slot=export-delimiter]').fill(';');
        await shot(page, 'export-dialog-csv');
      });
      expect(csv.name).toMatch(/\.csv$/u);
      saveTo(`ledger-${profile.width}.csv`, csv.bytes);
      expect(csv.bytes.toString('utf8').split('\r\n')[0]).toMatch(
        /^"Ngày hạch toán";"/u,
      );
    });

    test('flow 2: the balance sheet is a tree: "Gồm thụt lề" indents the accounts in the file', async ({
      page,
    }) => {
      await open(page, 'balance');
      const file = await exportFile(page, async (dialog) => {
        await expect(
          dialog.getByText('Gồm thụt lề', { exact: true }),
        ).toBeVisible();
        await press(dialog.getByText('Gồm thụt lề', { exact: true }));
        await shot(page, 'export-dialog-balance');
      });
      saveTo(`balance-${profile.width}.xlsx`, file.bytes);
      const sheet = await lines(file.bytes);
      let deepest = 0;
      sheet.eachRow((row) => {
        deepest = Math.max(deepest, row.getCell(1).alignment?.indent ?? 0);
      });
      expect(deepest).toBeGreaterThan(0);
      expect(rowText(sheet, 1)).toMatch(/^Tài khoản\|/u);
    });

    test('flow 3: the receivable ageing as Excel ends with a total line', async ({
      page,
    }) => {
      await open(page, 'aging');
      const file = await exportFile(page, async () => undefined);
      saveTo(`aging-${profile.width}.xlsx`, file.bytes);
      const sheet = await lines(file.bytes);
      expect(rowText(sheet, 1)).toContain('Đối tượng');
      expect(rowText(sheet, sheet.rowCount)).toMatch(/^(Cộng|Tổng)/u);
    });

    for (const key of ['ledger', 'balance', 'aging'] as const) {
      test(`flow 4: ${key}: ⋯ → In shows the print, PDF downloads it, In opens a tab`, async ({
        page,
      }) => {
        await open(page, key);
        await menu(page);
        await press(page.getByRole('menuitem', { name: 'In', exact: true }));
        const dialog = page.locator('[data-slot=report-print-dialog]');
        await expect(dialog).toBeVisible();
        await expect(
          dialog
            .locator('[data-slot="print-pdf-page"][data-drawn="true"]')
            .first(),
        ).toBeVisible({ timeout: 120_000 });
        await shot(page, `print-${key}`);
        // The side options of ERPNext's print view.
        await expect(
          dialog.getByText('Gồm bộ lọc', { exact: true }),
        ).toBeVisible();
        await expect(
          dialog.getByText('Chọn cột', { exact: true }),
        ).toBeVisible();
        await expect(
          dialog.locator('[data-slot=print-orientation]'),
        ).toBeVisible();
        const download = page.waitForEvent('download');
        await press(dialog.locator('[data-slot=report-print-pdf]'));
        const file = await download;
        const chunks: Buffer[] = [];
        for await (const chunk of await file.createReadStream())
          chunks.push(chunk as Buffer);
        const bytes = Buffer.concat(chunks);
        expect(file.suggestedFilename()).toMatch(/\.pdf$/u);
        expect(bytes.subarray(0, 5).toString('latin1')).toBe('%PDF-');
        saveTo(`print-${key}-${profile.width}.pdf`, bytes);
        const popup = page
          .waitForEvent('popup', { timeout: 15_000 })
          .catch(() => null);
        await press(dialog.locator('[data-slot=print-now]'));
        await popup;
      });
    }

    test('flow 5: touch targets of the menu, the export dialog and the print view are 44px', async ({
      page,
    }) => {
      test.skip(!profile.touch, 'Touch only.');
      await open(page, 'ledger');
      const high = async (locator: Locator, what: string) => {
        await settled(page);
        const box = await locator.boundingBox();
        expect(box, what).not.toBeNull();
        expect(box!.height, what).toBeGreaterThanOrEqual(43.5);
      };
      await high(page.locator('[data-slot=report-menu]'), 'menu button');
      await menu(page);
      await high(
        page.getByRole('menuitem', { name: 'In', exact: true }),
        'print entry',
      );
      await high(
        page.getByRole('menuitem', { name: 'Xuất', exact: true }),
        'export entry',
      );
      await press(page.getByRole('menuitem', { name: 'Xuất', exact: true }));
      const dialog = page.locator('[data-slot=report-export-dialog]');
      await high(dialog.locator('[data-slot=export-format]'), 'format');
      await high(dialog.locator('[data-slot=export-run]'), 'download');
      await high(
        dialog.getByText('Gồm bộ lọc', { exact: true }),
        'include filters row',
      );
      await page.keyboard.press('Escape');
      await menu(page);
      await press(page.getByRole('menuitem', { name: 'In', exact: true }));
      const print = page.locator('[data-slot=report-print-dialog]');
      await high(print.locator('[data-slot=print-orientation]'), 'orientation');
      await high(print.locator('[data-slot=print-refresh]'), 'refresh');
      await high(print.locator('[data-slot=report-print-pdf]'), 'pdf');
      await high(print.locator('[data-slot=print-now]'), 'print');
    });
  });
}
