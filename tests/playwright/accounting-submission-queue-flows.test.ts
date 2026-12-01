/// <reference lib="dom" />
import { expect, test, type Page } from '@playwright/test';

// A journal entry of more than 100 lines is submitted and cancelled in the background (Frappe's Submission Queue): the toast says it
// is queued, a yellow banner shows while it waits, the end is told by a notice, and a failure is a red banner with the error.
// Run with APP_URL=http://127.0.0.1:13100/main E2E_EMAIL=… E2E_PASSWORD=…
// pnpm exec playwright test tests/playwright/accounting-submission-queue-flows.test.ts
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
const api = (page: Page, path: string, init: Record<string, unknown> = {}) =>
  page.request.fetch(`${applicationUrl}/api/${path}`, {
    headers: {
      origin: origin(),
      'content-type': 'application/json',
      'Idempotency-Key': `${Date.now()}.${crypto.randomUUID()}`,
    },
    ...init,
  });

async function signIn(page: Page) {
  const response = await page.request.post(
    `${applicationUrl}/api/auth/sign-in/username`,
    { data: { username, password }, headers: { origin: origin() } },
  );
  expect(response.status()).toBe(200);
}

interface Account {
  id: string;
  isGroup?: boolean;
  active?: boolean;
  accountCurrency?: string;
  rootType?: string;
}

/** An `[e2e]` entry of `count` debit lines of 1 and one credit line of `count - skew`. */
async function makeEntry(page: Page, count: number, skew: number) {
  const list = await (await api(page, 'documents/account/records?limit=200')).json();
  const leaf = (list.data.items as Account[]).filter(
    (item) =>
      item.isGroup === false &&
      item.active !== false &&
      (!item.accountCurrency || item.accountCurrency === 'VND'),
  );
  const debit = leaf.find((item) => item.rootType === 'asset')!;
  const credit =
    leaf.find(
      (item) =>
        (item.rootType === 'liability' || item.rootType === 'equity') &&
        item.id !== debit.id,
    ) ?? leaf.find((item) => item.rootType === 'asset' && item.id !== debit.id)!;
  const line = (account: string, d: number, c: number) => ({
    values: { account, debitInAccountCurrency: d, creditInAccountCurrency: c },
  });
  const response = await api(page, 'documents/journalEntry/records', {
    method: 'POST',
    data: {
      values: { postingDate: '2026-11-30', userRemark: '[e2e] hàng đợi duyệt' },
      lines: {
        accounts: [
          ...Array.from({ length: count }, () => line(debit.id, 1, 0)),
          line(credit.id, 0, count - skew),
        ],
      },
    },
  });
  expect(response.status()).toBe(201);
  return (await response.json()).data.id as string;
}

const profiles = [
  { name: '1440 mouse', width: 1440, height: 1000, touch: false },
  { name: '390 touch', width: 390, height: 844, touch: true },
];

for (const profile of profiles) {
  test.describe(profile.name, () => {
    test.use({
      viewport: { width: profile.width, height: profile.height },
      hasTouch: profile.touch,
      isMobile: profile.touch,
    });
    const created: string[] = [];
    const open = async (page: Page, id: string) => {
      await page.goto(`${applicationUrl}/accounting/journal-entries/${id}`);
      await expect(page.locator('[data-slot=record-page]')).toBeVisible({
        timeout: 90_000,
      });
    };
    const press = (locator: ReturnType<Page['locator']>) =>
      profile.touch ? locator.tap() : locator.click();
    const noSideScroll = async (page: Page) =>
      expect(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= document.documentElement.clientWidth,
        ),
      ).toBe(true);

    test('Duyệt of 101 lines: queued toast, then done with a notice', async ({ page }) => {
      await signIn(page);
      const id = await makeEntry(page, 100, 0);
      created.push(id);
      await open(page, id);
      await press(page.getByRole('button', { name: 'Xác nhận', exact: true }).first());
      const go = page.getByRole('dialog').getByRole('button', { name: /Ghi sổ|Xác nhận|Duyệt/ }).last();
      if (await go.isVisible().catch(() => false)) await press(go);
      await expect(page.getByText(/thành công/).first()).toBeVisible({ timeout: 30_000 });
      await noSideScroll(page);
      await expect
        .poll(
          async () =>
            (await (await api(page, `documents/journalEntry/records/${id}`)).json()).data
              .status,
          { timeout: 60_000 },
        )
        .toBe('approved');
    });

    test('Huỷ of 101 lines goes to the queue and ends cancelled', async ({ page }) => {
      await signIn(page);
      const id = await makeEntry(page, 100, 0);
      created.push(id);
      const first = await api(page, `documents/journalEntry/records/${id}/transitions/submit`, {
        method: 'POST',
        data: {},
      });
      expect(first.status()).toBe(202);
      await expect
        .poll(
          async () =>
            (await (await api(page, `documents/journalEntry/records/${id}`)).json()).data
              .status,
          { timeout: 60_000 },
        )
        .toBe('approved');
      await open(page, id);
      await press(page.getByRole('button', { name: 'Thao tác khác' }));
      await press(page.getByRole('menuitem', { name: /Huỷ/ }).first());
      const reason = page.getByRole('textbox').last();
      if (await reason.isVisible().catch(() => false)) await reason.fill('[e2e] huỷ thử');
      await press(page.getByRole('button', { name: /Huỷ phiếu|Xác nhận huỷ|^Huỷ$/ }).last());
      await expect(page.getByText(/Huỷ thành công/).first()).toBeVisible({ timeout: 30_000 });
      await noSideScroll(page);
      await expect
        .poll(
          async () =>
            (await (await api(page, `documents/journalEntry/records/${id}`)).json()).data
              .status,
          { timeout: 60_000 },
        )
        .toBe('cancelled');
    });

    test('an unbalanced entry fails in the background: red banner with the error', async ({ page }) => {
      await signIn(page);
      const id = await makeEntry(page, 100, 10);
      created.push(id);
      await open(page, id);
      await press(page.getByRole('button', { name: 'Xác nhận', exact: true }).first());
      const go = page.getByRole('dialog').getByRole('button', { name: /Ghi sổ|Xác nhận|Duyệt/ }).last();
      if (await go.isVisible().catch(() => false)) await press(go);
      const banner = page.locator('[data-slot=submission-queue-banner]');
      await expect(banner).toBeVisible({ timeout: 30_000 });
      await expect(banner).toHaveAttribute('data-tone', 'red', { timeout: 30_000 });
      await expect(banner).toContainText('Total Debit must be equal to Total Credit');
      await noSideScroll(page);
    });

    test.afterAll(async ({ browser }) => {
      // The entries are `[e2e]` test data: a draft is deleted; an approved or cancelled one stays as its history.
      const context = await browser.newContext();
      const page = await context.newPage();
      await signIn(page);
      for (const id of created) {
        await api(page, `documents/journalEntry/records/${id}`, { method: 'DELETE' });
      }
      await context.close();
    });
  });
}
