/// <reference lib="dom" />
import { expect, test, type Page } from '@playwright/test';

// A1 (docs/design/accounting-audit-b.md, 3 and 4), against the running application. At every profile (1440 and 1024 with the
// mouse, 768 and 390 with touch, light and dark):
//   1  Đối trừ công nợ: the party is chosen; "Lọc" holds the invoice number, the limits and the amount ranges; a limit of 1
//      is a chip, "Lấy chứng từ" reads again, and when the list is cut the note says "Đang hiện 1 trên N" with a button that
//      raises the limit to 500.
//   2  Sổ cái chi tiết: "Lọc" holds "Số chứng từ đối ứng"; typed, it is a chip.
//   3  Bảng cân đối số phát sinh: "Hiện tài khoản nhóm" off is a chip and its × turns it on again.
//   4  Tuổi nợ phải thu: "Tính tuổi đến ngày" set to today is a chip.
//   5  An approved sales invoice: the customer's order number is an input in the view; typed, "Cập nhật" saves it (the record
//      has it), then it is put back as it was.
// Nothing is written. Run with APP_URL=http://127.0.0.1:13100/main E2E_EMAIL=… E2E_PASSWORD=… [SHOTS_DIR=…] [PROFILE=…]
// pnpm exec playwright test tests/playwright/accounting-a1-filters.test.ts
const applicationUrl = process.env.APP_URL?.replace(/\/$/, '');
const username = process.env.E2E_EMAIL;
const password = process.env.E2E_PASSWORD;
const shots = process.env.SHOTS_DIR;
const only = process.env.PROFILE;
test.skip(
  !applicationUrl || !username || !password,
  'Set APP_URL, E2E_EMAIL and E2E_PASSWORD.',
);

// A customer with more than one open invoice makes the cut note appear when the limit is 1 (A1_CUSTOMER).
const CUSTOMER = process.env.A1_CUSTOMER ?? 'Công ty TNHH Thương mại An Phát';
const profiles = [
  {
    name: '1440 mouse light',
    viewport: { width: 1440, height: 1100 },
    touch: false,
    scheme: 'light' as const,
  },
  {
    name: '1440 mouse dark',
    viewport: { width: 1440, height: 1100 },
    touch: false,
    scheme: 'dark' as const,
  },
  {
    name: '1024 mouse light',
    viewport: { width: 1024, height: 900 },
    touch: false,
    scheme: 'light' as const,
  },
  {
    name: '1024 mouse dark',
    viewport: { width: 1024, height: 900 },
    touch: false,
    scheme: 'dark' as const,
  },
  {
    name: '768 touch light',
    viewport: { width: 768, height: 1024 },
    touch: true,
    scheme: 'light' as const,
  },
  {
    name: '768 touch dark',
    viewport: { width: 768, height: 1024 },
    touch: true,
    scheme: 'dark' as const,
  },
  {
    name: '390 touch light',
    viewport: { width: 390, height: 844 },
    touch: true,
    scheme: 'light' as const,
  },
  {
    name: '390 touch dark',
    viewport: { width: 390, height: 844 },
    touch: true,
    scheme: 'dark' as const,
  },
];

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

for (const profile of profiles) {
  if (only && !profile.name.includes(only)) continue;
  test.describe(`a1 filters ${profile.name}`, () => {
    test.use({
      viewport: profile.viewport,
      hasTouch: profile.touch,
      isMobile: profile.touch,
      colorScheme: profile.scheme,
    });
    const slug = profile.name.replaceAll(' ', '-');
    const shot = async (page: Page, name: string) => {
      if (shots) {
        // The motion of the panel and the chips is over before the picture.
        await page.waitForTimeout(500);
        await page.screenshot({ path: `${shots}/${slug}-${name}.png` });
      }
    };
    const press = async (_page: Page, locator: ReturnType<Page['locator']>) => {
      if (profile.touch) await locator.tap();
      else await locator.click();
    };

    // "Xong" closes the panel; where Enter in a box has already closed it, there is nothing to press.
    const done = async (page: Page) => {
      // A phone's sheet keeps "Xong" in a footer of its own, outside the panel's fields.
      const button = page.getByRole('button', { name: 'Xong', exact: true });
      if (await button.first().isVisible()) await press(page, button.first());
      // The panel of a tablet has no "Xong" and stays open over the chips until it is dismissed (Esc, as a click outside would).
      else if (await page.getByRole('dialog', { name: 'Bộ lọc' }).isVisible()) {
        await page.keyboard.press('Escape');
        await expect(page.getByRole('dialog', { name: 'Bộ lọc' })).toBeHidden();
      }
    };

    test.beforeEach(async ({ page }) => {
      await signIn(page);
    });

    test('the reconciliation tool: the filters in "Lọc", the limits, the cut note', async ({
      page,
    }) => {
      await page.goto(`${applicationUrl}/accounting/reconciliation`);
      await press(page, page.locator('#recon-party'));
      await press(page, page.getByRole('option', { name: CUSTOMER }).first());
      await page.waitForTimeout(1200);
      await shot(page, 'recon-start');
      await press(page, page.locator('[data-slot=report-filter-button]'));
      const panel = page.locator('[data-slot=report-filter-panel]');
      await expect(panel).toBeVisible();
      await expect(
        panel.getByRole('textbox', { name: 'Số hoá đơn', exact: true }),
      ).toBeVisible();
      await expect(
        panel.getByRole('textbox', { name: 'Số thanh toán', exact: true }),
      ).toBeVisible();
      await shot(page, 'recon-panel');
      const limit = panel.getByRole('textbox', { name: 'Số hoá đơn tối đa' });
      await limit.fill('1');
      await limit.press('Enter');
      await shot(page, 'recon-panel-limit');
      await done(page);
      await expect(
        page
          .locator('[data-slot=report-chip]:visible')
          .filter({ hasText: /Số hoá đơn tối đa/u }),
      ).toBeVisible();
      const request = page.waitForRequest(
        (sent) =>
          /reconciliation\/entries/u.test(sent.url()) &&
          /invoiceLimit=1(&|$)/u.test(sent.url()),
      );
      await press(page, page.locator('[data-action=get-entries]'));
      await request;
      await page.waitForTimeout(1500);
      await shot(page, 'recon-fetched');
      const cut = page.locator('[data-slot=invoices-cut]');
      if (process.env.A1_CUSTOMER) await expect(cut).toBeVisible();
      if (await cut.count()) {
        await expect(cut).toContainText(/Đang hiện 1 trên/u);
        const raised = page.waitForRequest(
          (sent) =>
            /reconciliation\/entries/u.test(sent.url()) &&
            /invoiceLimit=500/u.test(sent.url()),
        );
        // A filter reads nothing by itself (ERPNext: only "Get Unreconciled Entries" reads): raising the limit sets it, the button reads.
        await press(page, page.locator('[data-action=raise-invoices]'));
        await press(page, page.locator('[data-action=get-entries]'));
        await raised;
      }
    });

    test('the general ledger: the counter-voucher is a filter and a chip', async ({
      page,
    }) => {
      await page.goto(`${applicationUrl}/accounting/reports/general-ledger`);
      await expect(
        page.getByRole('heading', { name: 'Sổ cái chi tiết' }),
      ).toBeVisible({ timeout: 30_000 });
      await press(page, page.locator('[data-slot=report-filter-button]'));
      const panel = page.locator('[data-slot=report-filter-panel]');
      const box = panel.getByRole('textbox', { name: 'Số chứng từ đối ứng' });
      await expect(box).toBeVisible();
      await box.fill('HDB-2026-00001');
      await box.press('Enter');
      await shot(page, 'ledger-panel');
      await done(page);
      await expect(page).toHaveURL(/againstVoucher=HDB-2026-00001/u);
      await expect(
        page
          .locator('[data-slot=report-chip]:visible')
          .filter({ hasText: /HDB-2026-00001/u }),
      ).toBeVisible();
      await shot(page, 'ledger-chip');
    });

    test('the trial balance: "Hiện tài khoản nhóm" off is a chip, its × turns it on', async ({
      page,
    }) => {
      await page.goto(`${applicationUrl}/accounting/reports/trial-balance`);
      await expect(
        page.getByRole('heading', { name: 'Bảng cân đối số phát sinh' }),
      ).toBeVisible({ timeout: 30_000 });
      await press(page, page.locator('[data-slot=report-filter-button]'));
      const panel = page.locator('[data-slot=report-filter-panel]');
      await press(
        page,
        panel.getByRole('switch', { name: 'Hiện tài khoản nhóm' }),
      );
      await shot(page, 'trial-panel');
      await done(page);
      await expect(page).toHaveURL(/showGroupAccounts=false/u);
      const chip = page
        .locator('[data-slot=report-chip]:visible')
        .filter({ hasText: /Ẩn tài khoản nhóm/u });
      await expect(chip).toBeVisible();
      // The leaf accounts are all there: hiding the groups does not hide the figures.
      await expect(page.getByText('Chưa có dữ liệu')).toHaveCount(0);
      await shot(page, 'trial-chip');
      await press(page, chip.getByRole('button', { name: /^Bỏ / }));
      await expect(page).not.toHaveURL(/showGroupAccounts/u);
    });

    test('the receivable ageing: "Tính tuổi đến ngày" is today and a chip', async ({
      page,
    }) => {
      await page.goto(`${applicationUrl}/accounting/reports/aging-receivable`);
      await expect(
        page.getByRole('heading', { name: 'Tuổi nợ phải thu' }),
      ).toBeVisible({ timeout: 30_000 });
      await press(page, page.locator('[data-slot=report-filter-button]'));
      const panel = page.locator('[data-slot=report-filter-panel]');
      await press(
        page,
        panel.getByRole('combobox', { name: 'Tính tuổi đến ngày' }),
      );
      await press(page, page.getByRole('option', { name: 'Hôm nay' }));
      await shot(page, 'aging-panel');
      await done(page);
      await expect(page).toHaveURL(/ageAsOn=today/u);
      await expect(
        page
          .locator('[data-slot=report-chip]:visible')
          .filter({ hasText: /Hôm nay/u }),
      ).toBeVisible();
      await shot(page, 'aging-chip');
    });

    test('an approved sales invoice: the order number is an input in the view and "Cập nhật" saves it', async ({
      page,
    }) => {
      const list = await page.request.get(
        `${applicationUrl}/api/documents/salesInvoice/records?limit=200`,
      );
      const items = (
        (await list.json()) as {
          data: {
            items: { id: string; status: string; poNo?: string | null }[];
          };
        }
      ).data.items;
      const target = items.find((item) => item.status === 'approved');
      test.skip(!target, 'No approved sales invoice on this database.');
      const before = target!.poNo ?? null;
      const send = (poNo: string | null) =>
        page.request.patch(
          `${applicationUrl}/api/documents/salesInvoice/records/${target!.id}`,
          {
            data: { values: { poNo } },
            headers: {
              origin: new URL(applicationUrl!).origin,
              'content-type': 'application/json',
              'Idempotency-Key': `${Date.now()}.${crypto.randomUUID()}`,
            },
          },
        );
      try {
        await page.goto(`${applicationUrl}/sales/sales-invoices/${target!.id}`);
        // No card and no "Sửa" button: the marked field is an input of the view, and "Cập nhật" shows once it changed.
        const update = page.getByRole('button', { name: 'Cập nhật' });
        const box = page.getByRole('textbox', {
          name: 'Số đơn đặt hàng khách',
        });
        await expect(box).toBeVisible({ timeout: 20_000 });
        await expect(update).toHaveCount(0);
        await shot(page, 'drawer-view');
        await box.fill('PO-A1-[e2e]');
        await shot(page, 'drawer-typed');
        await press(page, update);
        await expect(update).toHaveCount(0, { timeout: 15_000 });
        // The button goes as the save starts, not when it is stored (194 ms on PostgreSQL in Docker, 2026-12-04; faster on
        // SQLite, which hid the race): read until the stored value is the typed one.
        await expect
          .poll(
            async () => {
              const after = await page.request.get(
                `${applicationUrl}/api/documents/salesInvoice/records/${target!.id}`,
              );
              return ((await after.json()) as { data: { poNo: string } }).data
                .poNo;
            },
            { timeout: 10_000 },
          )
          .toBe('PO-A1-[e2e]');
        await shot(page, 'drawer-saved');
      } finally {
        await send(before);
      }
    });
  });
}
