/// <reference lib="dom" />
import { expect, test, type Page } from '@playwright/test';

// B20-R flows against the running application (the three asset reports):
//   1  Sổ tài sản cố định: the card group "[e2e]" is chosen in the filter, the "[e2e]" card is listed with the figures the report API
//      gives for the same filter, and its number opens the card as a drawer over the report.
//   2  Sổ khấu hao tài sản: the "[e2e]" card's depreciation entry is listed; the entry's number opens the journal drawer.
//   3  Khấu hao và số dư tài sản: the "[e2e]" category is a row whose closing cost is the register's sum.
//   At 390 the same steps are made by touch.
// Reads only: it makes nothing, so it leaves nothing behind. Needs an approved "[e2e]" asset card with a depreciation entry.
// Run with APP_URL=http://127.0.0.1:13100/main E2E_EMAIL=… E2E_PASSWORD=… pnpm exec playwright test tests/playwright/accounting-asset-reports-flows.test.ts
const applicationUrl = process.env.APP_URL?.replace(/\/$/, '');
const username = process.env.E2E_EMAIL;
const password = process.env.E2E_PASSWORD;
test.skip(
  !applicationUrl || !username || !password,
  'Set APP_URL, E2E_EMAIL and E2E_PASSWORD.',
);

const origin = () => new URL(applicationUrl!).origin;
type Row = Record<string, any>;

async function signIn(page: Page) {
  const response = await page.request.post(
    `${applicationUrl}/api/auth/sign-in/username`,
    {
      data: { username, password },
      headers: { origin: origin() },
    },
  );
  expect(response.status()).toBe(200);
}
async function report(page: Page, name: string, body: unknown): Promise<Row> {
  const response = await page.request.post(
    `${applicationUrl}/api/accounting/reports/assets/${name}`,
    {
      data: body,
      headers: { origin: origin(), 'content-type': 'application/json' },
    },
  );
  expect(response.status(), name).toBe(200);
  return ((await response.json()) as { data: Row }).data;
}

test.use({ actionTimeout: 20_000 });

for (const [label, width, touch] of [
  ['desktop', 1440, false],
  ['phone', 390, true],
] as const) {
  test(`asset reports at ${width}: filter by the [e2e] group, the card and its entry open`, async ({
    browser,
  }) => {
    const context = await browser.newContext({
      viewport: { width, height: touch ? 844 : 900 },
      hasTouch: touch,
    });
    const page = await context.newPage();
    try {
      await signIn(page);
      const press = (locator: ReturnType<Page['locator']>) =>
        touch ? locator.tap() : locator.click();

      const all = await report(page, 'register', { limit: 200 });
      const card = (all.rows as Row[]).find((row) =>
        String(row.assetCategory?.name ?? '').startsWith('[e2e]'),
      );
      test.skip(!card, 'No "[e2e]" asset card on this database.');
      const category: string = card!.assetCategory.id;
      const expected = await report(page, 'register', {
        assetCategory: category,
        limit: 200,
      });

      // 1 Sổ tài sản cố định
      await page.goto(`${applicationUrl}/accounting/reports/asset-register`);
      await press(
        page.getByRole('button', { name: 'Lọc', exact: true }).first(),
      );
      await press(page.getByText('Mọi nhóm', { exact: true }).first());
      // There is more than one "[e2e]" group on a database the flows have run on: the card's own group is typed in full.
      // On a phone the list is a sheet whose search box takes no focus by itself.
      if (touch)
        await page
          .getByPlaceholder('Gõ mã hoặc tên')
          .fill(String(card!.assetCategory.name));
      else await page.keyboard.type(String(card!.assetCategory.name));
      await press(
        page
          .getByRole('option', { name: String(card!.assetCategory.name) })
          .first(),
      );
      await page.keyboard.press('Escape');
      await expect(page).toHaveURL(/category=/);
      await expect(page.getByText(String(card!.number)).first()).toBeVisible();
      await expect(
        page
          .getByText(
            Number(expected.total.assetValue).toLocaleString('vi-VN'),
            { exact: true },
          )
          .locator('visible=true')
          .first(),
      ).toBeVisible();
      await press(
        page.getByRole('link', { name: String(card!.number) }).first(),
      );
      await expect(page).toHaveURL(/asset-register\/assets\//);
      await expect(page.getByRole('tab', { name: 'Nhật ký' })).toBeVisible();
      await page.screenshot({
        path: `/tmp/erp2-b20r/e2e-register-card-${label}.png`,
      });

      // 2 Sổ khấu hao tài sản
      const ledger = await report(page, 'depreciationLedger', {
        assetCategory: category,
        from: '2000-01-01',
        to: '2099-12-31',
        limit: 50,
      });
      if ((ledger.rows as Row[]).length) {
        const entry = (ledger.rows as Row[]).find(
          (row) => row.depreciationEntry,
        )?.depreciationEntry as Row | undefined;
        await page.goto(
          `${applicationUrl}/accounting/reports/asset-depreciation-ledger?category=${category}&from=2000-01-01&to=2099-12-31`,
        );
        await expect(
          page.getByText(String(card!.number)).first(),
        ).toBeVisible();
        if (entry) {
          await press(
            page.getByRole('link', { name: String(entry.number) }).first(),
          );
          await expect(page).toHaveURL(
            /asset-depreciation-ledger\/journal-entries\//,
          );
          await page.screenshot({
            path: `/tmp/erp2-b20r/e2e-ledger-journal-${label}.png`,
          });
        }
      }

      // 3 Khấu hao và số dư tài sản
      const balances = await report(page, 'balances', {
        from: '2000-01-01',
        to: '2099-12-31',
        assetCategory: category,
        limit: 50,
      });
      await page.goto(
        `${applicationUrl}/accounting/reports/asset-balances?category=${category}&from=2000-01-01&to=2099-12-31`,
      );
      await expect(
        page.getByText(String(card!.assetCategory.name)).first(),
      ).toBeVisible();
      expect(Number(balances.total.netAssetValueAsOnToDate)).toBe(
        Number(expected.total.assetValue),
      );
    } finally {
      await context.close();
    }
  });
}
