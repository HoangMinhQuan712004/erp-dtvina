/// <reference lib="dom" />
import { mkdirSync, writeFileSync } from 'node:fs';

import { expect, test, type Locator, type Page } from '@playwright/test';
import ExcelJS from 'exceljs';

// The ⋯ menu on the reports added after the first output work (Sổ nhật ký, Tờ khai VAT, Sổ tài sản cố định), against the running
// application: ⋯ → Xuất → Excel is downloaded and opened; ⋯ → In shows the print view with the page drawn. 1440 with a mouse
// and 390 with touch.
// Run with APP_URL=http://127.0.0.1:13100/main E2E_EMAIL=… E2E_PASSWORD=…
// pnpm exec playwright test tests/playwright/accounting-report-output2.test.ts
const applicationUrl = process.env.APP_URL?.replace(/\/$/, '');
const username = process.env.E2E_EMAIL;
const password = process.env.E2E_PASSWORD;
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
  { name: '1440 mouse', width: 1440, height: 1000, touch: false },
  { name: '390 touch', width: 390, height: 844, touch: true },
];

const REPORTS = {
  dayBook: {
    path: 'reports/day-book',
    heading: 'Sổ nhật ký',
    first: 'Ngày hạch toán',
  },
  vat: {
    path: 'reports/vat-return',
    heading: 'Tờ khai thuế GTGT (01/GTGT)',
    first: 'Mã chỉ tiêu',
  },
  assets: {
    path: 'reports/asset-register',
    heading: 'Sổ tài sản cố định',
    first: 'Mã thẻ tài sản',
  },
} as const;

const saveTo = (name: string, bytes: Buffer): void => {
  mkdirSync('/tmp/erp2-report-export2/files', { recursive: true });
  writeFileSync(`/tmp/erp2-report-export2/files/${name}`, bytes);
};

for (const profile of profiles) {
  test.describe(profile.name, () => {
    test.use({
      viewport: { width: profile.width, height: profile.height },
      hasTouch: profile.touch,
      isMobile: profile.touch,
    });
    const press = (locator: Locator) =>
      profile.touch ? locator.tap() : locator.click();
    const open = async (page: Page, key: keyof typeof REPORTS) => {
      await page.goto(`${applicationUrl}/accounting/${REPORTS[key].path}`);
      await expect(
        page.getByRole('heading', { name: REPORTS[key].heading }).first(),
      ).toBeVisible();
      await expect(page.locator('[data-slot=report-menu]')).toBeEnabled({
        timeout: 90_000,
      });
    };
    const menu = async (page: Page) => press(page.locator('[data-slot=report-menu]'));

    for (const key of ['dayBook', 'vat', 'assets'] as const) {
      test(`${key}: ⋯ → Xuất → Excel is downloaded and opened`, async ({ page }) => {
        await signIn(page);
        await open(page, key);
        await menu(page);
        await expect(page.getByRole('menuitem', { name: 'In', exact: true })).toBeVisible();
        await press(page.getByRole('menuitem', { name: 'Xuất', exact: true }));
        const dialog = page.locator('[data-slot=report-export-dialog]');
        await expect(dialog).toBeVisible();
        const download = page.waitForEvent('download', { timeout: 120_000 });
        await press(dialog.locator('[data-slot=export-run]'));
        const file = await download;
        const chunks: Buffer[] = [];
        for await (const chunk of await file.createReadStream())
          chunks.push(chunk as Buffer);
        const bytes = Buffer.concat(chunks);
        expect(file.suggestedFilename()).toMatch(/\.xlsx$/u);
        saveTo(`${key}-${profile.width}.xlsx`, bytes);
        const workbook = new ExcelJS.Workbook();
        await workbook.xlsx.load(bytes as unknown as ExcelJS.Buffer);
        const sheet = workbook.worksheets[0]!;
        const first = (sheet.getRow(1).values as unknown[])
          .slice(1)
          .map((value) => String(value ?? ''));
        expect(first).toContain(REPORTS[key].first);
        // A file holds no id and no ISO day; the words are the screen's.
        const text = JSON.stringify(sheet.getSheetValues());
        expect(text).not.toMatch(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}/u);
        expect(text).not.toMatch(/"\d{4}-\d{2}-\d{2}"/u);
        expect(text).not.toMatch(/accountingReports\.|undefined/u);
      });

      test(`${key}: ⋯ → In shows the print with the page drawn`, async ({ page }) => {
        await signIn(page);
        await open(page, key);
        await menu(page);
        await press(page.getByRole('menuitem', { name: 'In', exact: true }));
        const dialog = page.locator('[data-slot=report-print-dialog]');
        await expect(dialog).toBeVisible();
        await expect(
          dialog.locator('[data-slot="print-pdf-page"][data-drawn="true"]').first(),
        ).toBeVisible({ timeout: 120_000 });
        await expect(dialog.locator('[data-slot=report-print-pdf]')).toBeVisible();
      });
    }

    test('dayBook: a long print draws only the pages near the box', async ({ page }) => {
      await signIn(page);
      await open(page, 'dayBook');
      await menu(page);
      await press(page.getByRole('menuitem', { name: 'In', exact: true }));
      const host = page.locator('[data-slot=report-print-dialog] [data-slot=print-pdf]');
      await expect(
        host.locator('[data-slot="print-pdf-page"][data-drawn="true"]').first(),
      ).toBeVisible({ timeout: 120_000 });
      const pages = Number(await host.getAttribute('data-pages'));
      await page.waitForTimeout(1500);
      const drawn = await host.locator('[data-slot="print-pdf-page"][data-drawn="true"]').count();
      // A report of many pages keeps a few canvases, never all of them.
      if (pages > 12) expect(drawn).toBeLessThan(pages);
      expect(drawn).toBeGreaterThan(0);
    });

    test('touch targets of the menu on the three reports are 44px', async ({ page }) => {
      test.skip(!profile.touch, 'Touch only.');
      await signIn(page);
      for (const key of ['dayBook', 'vat', 'assets'] as const) {
        await open(page, key);
        await settled(page);
        const box = await page.locator('[data-slot=report-menu]').boundingBox();
        expect(box?.height, key).toBeGreaterThanOrEqual(43.5);
        await menu(page);
        for (const name of ['In', 'Xuất']) {
          await settled(page);
          const item = await page.getByRole('menuitem', { name, exact: true }).boundingBox();
          expect(item?.height, `${key} ${name}`).toBeGreaterThanOrEqual(43.5);
        }
        await page.keyboard.press('Escape');
      }
    });
  });
}
