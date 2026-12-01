/// <reference lib="dom" />
import { expect, test, type Page } from '@playwright/test';

// U-B18 flow against the running application (ERPNext Budget):
//   1  A budget "[e2e]" of 12.000.000 for an "[e2e]" cost centre, account 6427, 2026, annual action Cảnh báo, is typed in the form and saved.
//   2  It is approved; a journal entry of 12.500.000 on 6427 for that cost centre is approved by the button: the question is the plain "Permanently Submit" one and
//      the Warn notice comes once, after the step, as a toast (nothing is kept: the screen has no strip).
//   3  The budget's annual action is changed to Dừng (the six actions that stay editable after approval).
//   4  A second entry is refused: a toast says so in Vietnamese, naming the budget and the excess.
//   5  The report "Ngân sách và thực tế" shows the variance of the cost centre.
//   6  The entries are cancelled, the budget is cancelled and the cost centre turned off.
// Run with APP_URL=http://127.0.0.1:13100/main E2E_EMAIL=… E2E_PASSWORD=… pnpm exec playwright test tests/playwright/accounting-b18-flows.test.ts
const applicationUrl = process.env.APP_URL?.replace(/\/$/, '');
const username = process.env.E2E_EMAIL;
const password = process.env.E2E_PASSWORD;
test.skip(
  !applicationUrl || !username || !password,
  'Set APP_URL, E2E_EMAIL and E2E_PASSWORD.',
);

const origin = () => new URL(applicationUrl!).origin;
const writeHeaders = () => ({
  origin: origin(),
  'content-type': 'application/json',
  'Idempotency-Key': `${Date.now()}.${crypto.randomUUID()}`,
});
type Row = Record<string, any>;
const SHOTS = '/tmp/erp2-ub18';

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
async function get(page: Page, path: string): Promise<Row> {
  const response = await page.request.get(`${applicationUrl}/api/${path}`);
  expect(response.status(), path).toBe(200);
  return ((await response.json()) as { data: Row }).data;
}
async function send(
  page: Page,
  method: 'post' | 'put' | 'patch',
  path: string,
  data?: unknown,
) {
  const response = await page.request[method](`${applicationUrl}/api/${path}`, {
    data,
    headers: writeHeaders(),
  });
  return {
    status: response.status(),
    body: (await response.json().catch(() => ({}))) as Row,
  };
}
const step = (page: Page, type: string, id: string, name: string) =>
  send(
    page,
    'post',
    `documents/${type}/records/${id}/transitions/${name}`,
    name === 'cancel' ? { reason: '[e2e]' } : {},
  );

test.use({ actionTimeout: 15_000 });
const MARK = `${Date.now()}`.slice(-6);

test('a budget warns, then stops, and the report shows the variance (1440 mouse, then 390 touch)', async ({
  browser,
}) => {
  test.setTimeout(420_000);
  const context = await browser.newContext({
    viewport: { width: 1440, height: 1000 },
  });
  const page = await context.newPage();
  const made: { type: string; id: string }[] = [];
  let centre = '';
  try {
    await signIn(page);
    const accounts = (await get(
      page,
      'documents/budget/options/account?search=6427',
    )) as unknown as Row[];
    const cash = (await get(
      page,
      'documents/journalEntry/options/accounts.account?search=111',
    )) as unknown as Row[];
    const expense = accounts.find((row) => row.number === '6427')!;
    const cashAccount = cash.find((row) => row.number === '111')!;
    expect(expense && cashAccount).toBeTruthy();
    const parent = (
      await get(page, 'documents/costCenter/records?limit=50')
    ).items.find((row: Row) => row.isGroup);
    const name = `[e2e] Bộ phận ${MARK}`;
    const created = await send(page, 'post', 'documents/costCenter/records', {
      values: { name, parentCostCenter: parent.id, isGroup: false },
    });
    expect(created.status).toBe(201);
    centre = created.body.data.id as string;

    // 1: the form
    await page.goto(`${applicationUrl}/accounting/budgets/new`, {
      waitUntil: 'networkidle',
    });
    await page
      .getByRole('combobox', { name: /Bộ phận/ })
      .first()
      .click();
    await page.getByRole('option', { name }).click();
    await page.getByRole('combobox', { name: /Tài khoản/ }).click();
    await page.keyboard.type('6427');
    await page
      .getByRole('option', { name: /Chi phí dịch vụ mua ngoài/ })
      .first()
      .click();
    await page.getByRole('combobox', { name: /Từ năm tài chính/ }).click();
    await page.getByRole('option', { name: '2026', exact: true }).click();
    await page.getByRole('combobox', { name: /Đến năm tài chính/ }).click();
    await page.getByRole('option', { name: '2026', exact: true }).click();
    await page.getByLabel(/Số tiền ngân sách/).fill('12000000');
    await page.getByRole('combobox', { name: 'Vượt ngân sách năm' }).click();
    await page.getByRole('option', { name: 'Cảnh báo' }).click();
    await page.screenshot({ path: `${SHOTS}/flow-1-form.png` });
    await page.getByRole('button', { name: /Lưu nháp/ }).click();
    await page.waitForURL(/budgets\/[0-9a-f-]{36}/, { timeout: 30_000 });
    const budgetId = page.url().match(/budgets\/([0-9a-f-]{36})/)![1]!;
    made.push({ type: 'budget', id: budgetId });
    await page.waitForLoadState('networkidle');
    await page.screenshot({ path: `${SHOTS}/flow-1-saved.png` });

    // the periods tab
    await page.getByRole('tab', { name: 'Kỳ phân bổ' }).click();
    await expect(
      page.locator('[data-slot="budget-period"], tbody tr').first(),
    ).toBeVisible();
    await page.screenshot({ path: `${SHOTS}/flow-1-periods.png` });

    // 2: approve
    expect((await step(page, 'budget', budgetId, 'submit')).status).toBe(200);
    const spend = async (amount: number) => {
      const entry = await send(page, 'post', 'documents/journalEntry/records', {
        values: { postingDate: '2026-11-15', userRemark: `[e2e] ${MARK}` },
        lines: {
          accounts: [
            {
              values: {
                account: expense.id,
                costCenter: centre,
                debitInAccountCurrency: amount,
                creditInAccountCurrency: 0,
              },
            },
            {
              values: {
                account: cashAccount.id,
                costCenter: centre,
                debitInAccountCurrency: 0,
                creditInAccountCurrency: amount,
              },
            },
          ],
        },
      });
      expect(entry.status).toBe(201);
      made.push({ type: 'journalEntry', id: entry.body.data.id });
      return entry.body.data.id as string;
    };
    const first = await spend(12_500_000);
    await page.goto(`${applicationUrl}/accounting/journal-entries/${first}`, {
      waitUntil: 'networkidle',
    });
    await page
      .getByRole('button', { name: /Xác nhận|Gửi duyệt|Duyệt/ })
      .first()
      .click();
    const ask = page
      .getByRole('alertdialog')
      .or(page.getByRole('dialog'))
      .last();
    await expect(ask).toContainText(/Duyệt vĩnh viễn/);
    // The question lists no budget: what the budget says comes after the step.
    await expect(ask).not.toContainText('500.000');
    await page.screenshot({ path: `${SHOTS}/flow-2-question.png` });
    await ask.getByRole('button', { name: /Duyệt/ }).last().click();
    // The Warn notice is a toast of the person who pressed (ERPNext msgprint): it names the budget and the excess.
    const notice = page
      .getByRole('region', { name: 'Notifications' })
      .getByRole('dialog')
      .filter({ hasText: /Ngân sách NS-/ })
      .first();
    await expect(notice).toBeVisible({ timeout: 20_000 });
    await expect(notice).toContainText('500.000');
    await page.waitForTimeout(600);
    await page.screenshot({ path: `${SHOTS}/flow-2-warning.png` });
    // Nothing is kept: the screen has no strip, and a reload shows none.
    await page.reload({ waitUntil: 'networkidle' });
    await expect(
      page.locator('[data-slot="budget-warning-strip"]'),
    ).toHaveCount(0);
    // The step went through: the entry is no longer a draft.
    await expect(
      page.getByRole('button', { name: /Trạng thái Nháp/ }),
    ).toHaveCount(0);

    // 3: after approval only the six actions change
    await page.goto(`${applicationUrl}/accounting/budgets/${budgetId}`, {
      waitUntil: 'networkidle',
    });
    await page.screenshot({ path: `${SHOTS}/flow-3-approved.png` });
    await page
      .getByRole('combobox', { name: 'Vượt ngân sách năm' })
      .first()
      .click();
    await page.getByRole('option', { name: /Dừng/ }).click();
    await page.getByRole('button', { name: /^Cập nhật/u }).click();
    await expect(
      page.getByRole('combobox', { name: 'Vượt ngân sách năm' }).first(),
    ).toContainText('Dừng');
    await page.screenshot({ path: `${SHOTS}/flow-3-stop.png` });

    // 4: the second entry is refused, in Vietnamese, with the link
    const second = await spend(1_000_000);
    await page.goto(`${applicationUrl}/accounting/journal-entries/${second}`, {
      waitUntil: 'networkidle',
    });
    await page.screenshot({ path: `${SHOTS}/flow-4-draft.png` });
    await page
      .getByRole('button', { name: /Xác nhận|Gửi duyệt|Duyệt/ })
      .first()
      .click();
    const confirm = page
      .getByRole('alertdialog')
      .or(page.getByRole('dialog'))
      .last()
      .getByRole('button', { name: /Duyệt/ })
      .last();
    await confirm.click();
    const block = page.getByText(/ngân sách/i).first();
    await expect(block).toBeVisible({ timeout: 20_000 });
    await expect(
      page.getByRole('dialog', { name: /Chưa duyệt được vì vượt ngân sách/ }),
    ).toContainText('Chứng từ làm vượt 1.500.000');
    await page.screenshot({ path: `${SHOTS}/flow-4-blocked.png` });

    // 5: the report
    await page.goto(`${applicationUrl}/accounting/reports/budget-variance`, {
      waitUntil: 'networkidle',
    });
    await expect(page.getByText(name).first()).toBeVisible({ timeout: 20_000 });
    await page.screenshot({ path: `${SHOTS}/flow-5-report.png` });

    // 390 with touch: the same screen and the report
    const phone = await browser.newContext({
      viewport: { width: 390, height: 844 },
      hasTouch: true,
    });
    const small = await phone.newPage();
    await signIn(small);
    await small.goto(`${applicationUrl}/accounting/reports/budget-variance`, {
      waitUntil: 'networkidle',
    });
    await expect(small.getByText(name).first()).toBeVisible({
      timeout: 20_000,
    });
    await small.screenshot({ path: `${SHOTS}/flow-5-report-390.png` });
    await small.goto(`${applicationUrl}/accounting/budgets/${budgetId}`, {
      waitUntil: 'networkidle',
    });
    await small.screenshot({ path: `${SHOTS}/flow-3-stop-390.png` });
    await phone.close();
  } finally {
    for (const item of made
      .filter((row) => row.type === 'journalEntry')
      .reverse())
      await step(page, item.type, item.id, 'cancel');
    for (const item of made.filter((row) => row.type === 'budget'))
      await step(page, item.type, item.id, 'cancel');
    if (centre)
      await send(page, 'put', `documents/costCenter/records/${centre}/active`, {
        active: false,
      });
    await context.close();
  }
});
