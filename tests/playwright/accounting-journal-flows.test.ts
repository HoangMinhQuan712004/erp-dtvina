/// <reference lib="dom" />
import { expect, test, type Locator, type Page } from '@playwright/test';

// The journal entry on the shared document frame (docs/design/accounting-ui.md, "Làm lại 2", job D), against the running application:
//   E  A new entry: an empty form, one line (111 debit 1.500.000), the balance block turns red and says by how much; "Thêm dòng cân"
//      adds the line that closes it (credit 1.500.000), the account 1121 is chosen, the block turns green; "Lưu nháp" opens the draft.
//   F  A refused save and the question of leaving: a bank entry without its bank document is refused (the strip names the cell and
//      the form is kept); a typed form asks "Còn N ô chưa lưu" with three ways out when the person goes to another page.
//   G  the draft is saved, then approved on its page; the approved entry reads (Nợ and Có level, one status),
//      its marked fields are edited in place and "Cập nhật" saves who it was paid to, and the entry is cancelled at the end.
// Each flow runs at 1440 with the mouse (light) and at 390 with touch (dark). Everything made is marked "[e2e]" and removed at the
// end. Run with APP_URL=http://127.0.0.1:13100/main E2E_EMAIL=… E2E_PASSWORD=… [SHOTS_DIR=…] [PROFILE=…] pnpm exec playwright test
// tests/playwright/accounting-journal-flows.test.ts
const applicationUrl = process.env.APP_URL?.replace(/\/$/, '');
const username = process.env.E2E_EMAIL;
const password = process.env.E2E_PASSWORD;
const shots = process.env.SHOTS_DIR;
const only = process.env.PROFILE;
test.skip(
  !applicationUrl || !username || !password,
  'Set APP_URL, E2E_EMAIL and E2E_PASSWORD.',
);

const origin = () => new URL(applicationUrl!).origin;
const E2E_MARK = '[e2e]';
// The field is "Trả cho / Nhận từ" in the form and the editor, "Chi cho hoặc thu từ" where the view names it.
const PAID_TO = /^(Trả cho|Chi cho)/u;

async function signIn(page: Page) {
  const response = await page.request.post(
    `${applicationUrl}/api/auth/sign-in/username`,
    { data: { username, password }, headers: { origin: origin() } },
  );
  expect(response.status()).toBe(200);
}
const writeHeaders = () => ({
  origin: origin(),
  'content-type': 'application/json',
  'Idempotency-Key': `${Date.now()}.${crypto.randomUUID()}`,
});

const profiles = [
  {
    name: '1440 mouse light',
    width: 1440,
    height: 1100,
    touch: false,
    scheme: 'light' as const,
  },
  {
    name: '390 touch dark',
    width: 390,
    height: 844,
    touch: true,
    scheme: 'dark' as const,
  },
];

const drawer = (page: Page): Locator => page.locator('[role=dialog]').first();
const idOfUrl = (page: Page): string =>
  page.url().match(/journal-entries\/([0-9a-f-]{36})/u)![1]!;

/** A tap on touch, a click with the mouse: the same call for both profiles. */
async function press(target: Locator): Promise<void> {
  await target.scrollIntoViewIfNeeded();
  await target.click();
}

/** The kind of entry: radios from 40rem of pane; under it all kinds are one select (journal form picker), as ERPNext's voucher_type. */
async function chooseKind(page: Page, label: string): Promise<void> {
  const radio = page.getByRole('radio', { name: label, exact: true });
  if (await radio.isVisible().catch(() => false)) return press(radio);
  await press(
    page.locator('[data-slot=journal-kind-select]').getByRole('combobox'),
  );
  await page
    .getByRole('option', { name: new RegExp(`^Phiếu ${label}$`, 'iu') })
    .click({ timeout: 20_000 });
}

/** Picks an account in the picker of a line cell: opens it, types, takes the option whose number starts with `number`. */
async function pickAccount(
  page: Page,
  row: Locator,
  number: string,
): Promise<void> {
  await row.getByRole('combobox').first().click();
  await page.getByPlaceholder('Gõ mã hoặc tên').fill(number);
  await page
    .getByRole('option', { name: new RegExp(`^${number}(?!\\d)`, 'u') })
    .first()
    .click({ timeout: 20_000 });
}

for (const profile of profiles) {
  if (only && !profile.name.includes(only)) continue;
  test.describe(`journal entry ${profile.name}`, () => {
    test.describe.configure({ mode: 'serial' });
    test.use({
      viewport: { width: profile.width, height: profile.height },
      hasTouch: profile.touch,
      isMobile: profile.touch,
      colorScheme: profile.scheme,
    });
    const slug = profile.name.replaceAll(' ', '-');
    const shot = async (page: Page, name: string) => {
      if (shots)
        await page.screenshot({ path: `${shots}/${slug}-${name}.png` });
    };
    const made: string[] = [];

    test.beforeEach(async ({ page }) => {
      await signIn(page);
    });
    test.afterAll(async ({ browser }) => {
      const page = await browser.newPage();
      await signIn(page);
      for (const id of made) {
        const base = `${applicationUrl}/api/documents/journalEntry/records/${id}`;
        // A draft is deleted; an approved one is cancelled.
        const gone = await page.request.delete(base, {
          headers: writeHeaders(),
        });
        if (gone.status() >= 400)
          await page.request.post(`${base}/cancel`, {
            data: { reason: 'test cleanup' },
            headers: writeHeaders(),
          });
      }
      await page.close();
    });

    async function openNew(page: Page): Promise<void> {
      await page.goto(`${applicationUrl}/accounting/journal-entries/new`);
      await expect(
        page.locator('[data-slot=journal-create-drawer]'),
      ).toBeVisible({ timeout: 30_000 });
      await page.waitForLoadState('networkidle');
    }

    test('flow E: one line leaves a gap, "Thêm dòng cân" closes it, the draft is saved', async ({
      page,
    }) => {
      await openNew(page);
      const rows = page.locator('[data-doc-row]');
      await expect(rows).toHaveCount(0);
      await shot(page, 'flowE-empty');

      await press(page.getByRole('button', { name: 'Thêm dòng' }));
      await expect(rows).toHaveCount(1);
      await pickAccount(page, rows.first(), '111');
      await rows
        .first()
        .getByRole('textbox', { name: /^Nợ 1/u })
        .fill('1500000');
      const block = page.locator('[data-slot=doc-balance]');
      await expect(block).toHaveAttribute('data-level', 'false');
      await expect(block).toContainText('1.500.000');
      await shot(page, 'flowE-gap');

      // The button carries the difference, and the new line takes it on the side that is short.
      await press(page.locator('[data-action=add-balancing-line]'));
      await expect(rows).toHaveCount(2);
      await expect(
        rows.nth(1).getByRole('textbox', { name: /^Có 2/u }),
      ).toHaveValue('1.500.000');
      await pickAccount(page, rows.nth(1), '1121');
      await expect(block).toHaveAttribute('data-level', 'true');
      await shot(page, 'flowE-level');

      await press(page.getByRole('button', { name: 'Lưu nháp' }));
      await expect(page).toHaveURL(/journal-entries\/[0-9a-f-]{36}/u, {
        timeout: 30_000,
      });
      const id = idOfUrl(page);
      made.push(id);
      await expect(drawer(page).getByText(/^PKT-/u).first()).toBeVisible({
        timeout: 20_000,
      });
      await page.waitForTimeout(1200);
      await shot(page, 'flowE-saved');
      const record = await page.request.get(
        `${applicationUrl}/api/documents/journalEntry/records/${id}`,
      );
      const data = ((await record.json()) as { data: Record<string, unknown> })
        .data;
      expect(data.status).toBe('draft');
      expect(Number(data.totalDebit)).toBe(1500000);
      expect(Number(data.totalCredit)).toBe(1500000);
    });

    test('flow F: a refused save keeps the form and names the cell; leaving a typed form asks first', async ({
      page,
    }) => {
      await openNew(page);
      await chooseKind(page, 'Ngân hàng');
      // The bank entry starts with the company's bank account when it has one; a line is typed in any case.
      const rows = page.locator('[data-doc-row]');
      if ((await rows.count()) === 0)
        await press(page.getByRole('button', { name: 'Thêm dòng' }));
      await page.getByRole('button', { name: 'Lưu nháp' }).click();
      const strip = page.locator('[data-slot=doc-error-strip]');
      await expect(strip).toBeVisible();
      await expect(strip).toContainText(/Số chứng từ|Ngày chứng từ|Tài khoản/u);
      await expect(
        page.locator('[data-slot=journal-create-drawer]'),
      ).toBeVisible();
      await shot(page, 'flowF-refused');

      // Typed: going to another page asks, "Ở lại" has the focus.
      await page.goto(`${applicationUrl}/accounting/journal-entries/new`);
      await openNew(page);
      await chooseKind(page, 'Tiền mặt');
      await page.getByLabel(PAID_TO).first().fill(`${E2E_MARK} rời`);
      // Closing the drawer is the way out of the form; the cell is committed first by leaving it.
      await page.getByLabel(PAID_TO).first().blur();
      await press(
        page
          .locator('[data-slot=journal-create-drawer]')
          .getByRole('button', { name: /^(Đóng|Close)/u })
          .first(),
      );
      const question = page.getByRole('alertdialog');
      await expect(question).toBeVisible({ timeout: 10_000 });
      await expect(question.getByRole('button')).toHaveText([
        'Ở lại',
        'Bỏ thay đổi',
        'Lưu rồi đi',
      ]);
      await shot(page, 'flowF-leave');
      await question.getByRole('button', { name: 'Ở lại' }).click();
      await expect(question).toBeHidden();
    });

    test('flow G: the saved draft is approved from its page; the approved entry reads and its marked fields are edited in place and "Cập nhật"', async ({
      page,
    }) => {
      await openNew(page);
      const rows = page.locator('[data-doc-row]');
      await page.getByLabel(PAID_TO).first().fill(`${E2E_MARK} duyệt`);
      await press(page.getByRole('button', { name: 'Thêm dòng' }));
      await pickAccount(page, rows.first(), '111');
      await rows
        .first()
        .getByRole('textbox', { name: /^Nợ 1/u })
        .fill('200000');
      await press(page.locator('[data-action=add-balancing-line]'));
      await pickAccount(page, rows.nth(1), '1121');
      // Save the draft first (Ctrl S in the form); the approval is a second step on its own page.
      await press(page.getByRole('button', { name: 'Lưu nháp' }));
      await expect(page).toHaveURL(/journal-entries\/[0-9a-f-]{36}/u, {
        timeout: 30_000,
      });
      const id = idOfUrl(page);
      made.push(id);
      // The Submit button of the saved draft, then the usual question before posting.
      await press(page.getByRole('button', { name: /^(Xác nhận|Duyệt)$/u }));
      const permanently = page
        .getByRole('dialog')
        .last()
        .getByRole('button', { name: 'Duyệt', exact: true });
      await expect(permanently).toBeVisible({ timeout: 30_000 });
      await permanently.click();
      await expect(page.getByText('Đã duyệt').first()).toBeVisible({
        timeout: 30_000,
      });
      await page.waitForTimeout(1200);
      await shot(page, 'flowG-approved');
      await expect(
        drawer(page).locator('[data-slot=doc-balance]'),
      ).toHaveAttribute('data-level', 'true');

      // Frappe's allow_on_submit: the field is an input in the view itself, "Cập nhật" appears once it changed.
      const to = page.getByRole('textbox', { name: PAID_TO });
      await expect(page.getByRole('button', { name: 'Cập nhật' })).toHaveCount(
        0,
      );
      await to.fill(`${E2E_MARK} đã sửa`);
      await press(page.getByRole('button', { name: 'Cập nhật' }));
      await expect
        .poll(async () => {
          const record = await page.request.get(
            `${applicationUrl}/api/documents/journalEntry/records/${id}`,
          );
          return (
            (await record.json()) as {
              data: { payToRecdFrom?: string };
            }
          ).data.payToRecdFrom;
        })
        .toContain('đã sửa');
      await shot(page, 'flowG-allow-on-submit');
    });

    test('flow H: Duyệt is pressable on an unbalanced draft and the refusal comes back; balanced, it posts; Huỷ asks nothing but "Huỷ?"', async ({
      page,
    }) => {
      await openNew(page);
      const rows = page.locator('[data-doc-row]');
      await press(page.getByRole('button', { name: 'Thêm dòng' }));
      await pickAccount(page, rows.first(), '111');
      await rows
        .first()
        .getByRole('textbox', { name: /^Nợ 1/u })
        .fill('300000');
      await press(page.getByRole('button', { name: 'Lưu nháp' }));
      await expect(page).toHaveURL(/journal-entries\/[0-9a-f-]{36}/u, {
        timeout: 30_000,
      });
      made.push(idOfUrl(page));
      await page.waitForTimeout(1500);
      // A draft has Xoá in its menu and no Huỷ (Frappe: Delete only).
      await press(page.getByRole('button', { name: 'Thao tác khác' }).first());
      await expect(page.getByRole('menuitem', { name: 'Xoá' })).toBeVisible();
      await expect(page.getByRole('menuitem', { name: 'Huỷ' })).toHaveCount(0);
      await shot(page, 'flowH-draft-menu');
      await page.keyboard.press('Escape');
      // The Submit button is not disabled: pressing it brings the server's refusal.
      const submit = page.getByRole('button', { name: /^(Xác nhận|Duyệt)$/u });
      await expect(submit).toBeEnabled({ timeout: 20_000 });
      await press(submit);
      await expect(
        page.getByText(/Nợ.*Có|cân|lệch|chênh/u).first(),
      ).toBeVisible({ timeout: 20_000 });
      await shot(page, 'flowH-refused');
      // Balanced from the draft's own form, then approved through the usual question.
      await press(page.locator('[data-action=add-balancing-line]'));
      await pickAccount(page, rows.nth(1), '1121');
      await press(page.getByRole('button', { name: 'Lưu nháp' }));
      await page.waitForTimeout(1500);
      await press(page.getByRole('button', { name: /^(Xác nhận|Duyệt)$/u }));
      await press(
        page
          .getByRole('dialog')
          .last()
          .getByRole('button', { name: 'Duyệt', exact: true }),
      );
      await expect(page.getByText('Đã duyệt').first()).toBeVisible({
        timeout: 30_000,
      });
      // Huỷ: Frappe's "Permanently Cancel?" with no reason box.
      await press(page.getByRole('button', { name: 'Thao tác khác' }).first());
      await press(page.getByRole('menuitem', { name: 'Huỷ', exact: true }));
      const dialog = page.getByRole('alertdialog').last();
      await expect(dialog).toContainText(/Huỷ PKT-/u);
      await expect(dialog.getByRole('textbox')).toHaveCount(0);
      await shot(page, 'flowH-cancel');
      await press(
        dialog.getByRole('button', { name: 'Huỷ', exact: true }).last(),
      );
      await expect(page.getByText('Đã huỷ').first()).toBeVisible({
        timeout: 30_000,
      });
      // Frappe's Amend: the cancelled entry's main button; the copy is a draft named with -1 that points back.
      const cancelledNumber = (
        await page.getByRole('heading', { level: 1 }).first().innerText()
      ).trim();
      await shot(page, 'flowH-cancelled-amend');
      await press(page.getByRole('button', { name: 'Sửa đổi', exact: true }));
      // Amend opens a new unsaved form (form.js amend_doc): the note names the number the save will give, and nothing exists until Lưu nháp.
      await expect(page).toHaveURL(/journal-entries\/new\?amend=/u, {
        timeout: 30_000,
      });
      await expect(
        page.getByText(`Khi lưu sẽ có số ${cancelledNumber}-1`).first(),
      ).toBeVisible({ timeout: 30_000 });
      await press(page.getByRole('button', { name: 'Lưu nháp' }));
      await expect(page).toHaveURL(/journal-entries\/[0-9a-f-]{36}/u, {
        timeout: 30_000,
      });
      await expect(page.getByRole('heading', { level: 1 }).first()).toHaveText(
        `${cancelledNumber}-1`,
        { timeout: 30_000 },
      );
      made.push(idOfUrl(page));
      await expect(page.getByText('Sửa đổi từ').first()).toBeVisible();
      await expect(page.getByText('Nháp').first()).toBeVisible();
      await shot(page, 'flowH-amended');
      // The cancelled one now says where it went, and cannot be amended again.
      await press(
        page.getByRole('link', { name: cancelledNumber, exact: true }),
      );
      await expect(page.getByText('Đã sửa đổi thành').first()).toBeVisible({
        timeout: 30_000,
      });
      await expect(
        page.getByRole('button', { name: 'Sửa đổi', exact: true }),
      ).toHaveCount(0);
    });
  });
}
