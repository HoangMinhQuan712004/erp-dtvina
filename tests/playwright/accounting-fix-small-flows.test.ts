/// <reference lib="dom" />
import { expect, test, type Page } from '@playwright/test';

// Three things taken back to ERPNext (journal_entry.js:326-331, payment_reconciliation.js:101-104), against the running application:
//   1  "Đảo bút toán" of an approved entry opens the add form already filled and NOT saved (`?reverse=<id>`, no number, Nợ and Có
//      swapped); saving it makes the one draft reversal.
//   2  "Đối trừ công nợ": choosing the customer reads nothing; "Lấy chứng từ chưa đối trừ" reads both tables.
// Everything made is marked "[e2e]" and removed or cancelled at the end. Run with APP_URL=http://127.0.0.1:13100/main
// E2E_EMAIL=… E2E_PASSWORD=… [SHOTS_DIR=…] pnpm exec playwright test tests/playwright/accounting-fix-small-flows.test.ts
const applicationUrl = process.env.APP_URL?.replace(/\/$/, '');
const username = process.env.E2E_EMAIL;
const password = process.env.E2E_PASSWORD;
const shots = process.env.SHOTS_DIR;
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

async function signIn(page: Page) {
  const response = await page.request.post(
    `${applicationUrl}/api/auth/sign-in/username`,
    { data: { username, password }, headers: { origin: origin() } },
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
  method: 'post' | 'delete',
  path: string,
  data?: unknown,
): Promise<number> {
  const response = await page.request[method](`${applicationUrl}/api/${path}`, {
    data,
    headers: writeHeaders(),
  });
  if (response.status() >= 300) console.log(path, await response.text());
  return response.status();
}

const profiles = [
  {
    name: '1440 mouse light',
    width: 1440,
    height: 1100,
    touch: false,
    scheme: 'light' as const,
  },
  {
    name: '1024 mouse dark',
    width: 1024,
    height: 900,
    touch: false,
    scheme: 'dark' as const,
  },
  {
    name: '768 touch light',
    width: 768,
    height: 1000,
    touch: true,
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
const idOfUrl = (page: Page): string =>
  new URL(page.url()).pathname.split('/').filter(Boolean).pop()!;

async function shot(page: Page, label: string, profile: string) {
  if (!shots) return;
  await page.screenshot({
    path: `${shots}/${label}-${profile.replace(/ /gu, '-')}.png`,
    fullPage: false,
  });
}

/** Nothing of the open entry form is wider than its box (390 once cut the template picker, the account and "Có"). */
async function expectNoSideOverflow(page: Page, label: string) {
  const drawer = page.locator('[data-slot=journal-create-drawer]');
  await expect(drawer).toBeVisible();
  const measured = await page.evaluate(() => {
    const box = document.querySelector(
      '[data-slot=journal-create-drawer]',
    ) as HTMLElement;
    const edge = box.getBoundingClientRect().right;
    const wide: string[] = [];
    for (const element of box.querySelectorAll<HTMLElement>(
      '[data-slot=doc-section], [data-slot=doc-section] *',
    )) {
      const rect = element.getBoundingClientRect();
      if (rect.width > 0 && rect.right > edge + 1)
        wide.push(
          `${element.tagName}.${String(element.className).slice(0, 40)} ${Math.round(rect.right)}>${Math.round(edge)}`,
        );
    }
    return {
      scroll: box.scrollWidth,
      client: box.clientWidth,
      page: document.documentElement.scrollWidth,
      view: window.innerWidth,
      wide: wide.slice(0, 5),
    };
  });
  expect(
    measured.scroll,
    `${label} drawer ${JSON.stringify(measured)}`,
  ).toBeLessThanOrEqual(measured.client);
  expect(
    measured.page,
    `${label} page ${JSON.stringify(measured)}`,
  ).toBeLessThanOrEqual(measured.view);
  expect(measured.wide, `${label} cut ${JSON.stringify(measured)}`).toEqual([]);
}

test.describe.configure({ mode: 'serial' });

for (const profile of profiles) {
  test.describe(profile.name, () => {
    test.use({
      viewport: { width: profile.width, height: profile.height },
      hasTouch: profile.touch,
      isMobile: profile.touch && profile.width < 600,
      colorScheme: profile.scheme,
    });

    test('the reversal opens unsaved and saves as the one draft', async ({
      page,
    }) => {
      await signIn(page);
      const accounts = (
        (await get(page, 'documents/account/records?limit=100')).items as Row[]
      ).filter(
        (row) =>
          row.isGroup === false &&
          row.active &&
          row.accountCurrency === 'VND' &&
          !['receivable', 'payable'].includes(row.accountType),
      );
      expect(accounts.length).toBeGreaterThan(1);
      const made = await page.request.post(
        `${applicationUrl}/api/documents/journalEntry/records`,
        {
          data: {
            values: {
              postingDate: new Date().toISOString().slice(0, 10),
              userRemark: '[e2e] reverse',
            },
            lines: {
              accounts: [
                {
                  values: {
                    account: accounts[0]!.id,
                    debitInAccountCurrency: 1234,
                    creditInAccountCurrency: 0,
                  },
                },
                {
                  values: {
                    account: accounts[1]!.id,
                    debitInAccountCurrency: 0,
                    creditInAccountCurrency: 1234,
                  },
                },
              ],
            },
          },
          headers: writeHeaders(),
        },
      );
      expect(made.status()).toBe(201);
      const original = ((await made.json()) as { data: Row }).data.id as string;
      let reversal = '';
      try {
        expect(
          await send(
            page,
            'post',
            `documents/journalEntry/records/${original}/transitions/submit`,
            {},
          ),
        ).toBe(200);
        const before = (
          await get(page, 'documents/journalEntry/records?limit=200')
        ).items as Row[];
        await page.goto(
          `${applicationUrl}/accounting/journal-entries/${original}`,
        );
        await page
          .getByRole('button', { name: /Thao tác|Actions|Thêm/u })
          .first()
          .click();
        await page.getByRole('menuitem', { name: /Đảo bút toán/u }).click();
        await expect(page).toHaveURL(/journal-entries\/new\?.*reverse=/u, {
          timeout: 15_000,
        });
        // Nothing is saved yet: the same number of entries, and the form is the add form with the lines already in.
        await expect(
          page.locator('[data-slot=journal-create-drawer]'),
        ).toBeVisible();
        await page.waitForTimeout(1500);
        expect(
          (
            (await get(page, 'documents/journalEntry/records?limit=200'))
              .items as Row[]
          ).length,
        ).toBe(before.length);
        await shot(page, 'reverse-form', profile.name);
        await expectNoSideOverflow(page, 'reverse form');
        // ERPNext's posting_date is an ordinary editable Date: no padlock on it.
        await expect(
          page.locator(
            '[data-slot=journal-create-drawer] [data-slot=locked-date], [data-slot=journal-create-drawer] [aria-label*="hoá" i][aria-label*="khoá" i]',
          ),
        ).toHaveCount(0);
        await page.getByRole('button', { name: /^Lưu/u }).first().click();
        await expect(page).toHaveURL(/journal-entries\/[0-9a-f-]{36}/u, {
          timeout: 20_000,
        });
        reversal = idOfUrl(page);
        const record = await get(
          page,
          `documents/journalEntry/records/${reversal}`,
        );
        expect(record.status).toBe('draft');
        expect(record.reversalOf).toBe(original);
        await shot(page, 'reverse-saved', profile.name);
      } finally {
        if (reversal)
          await send(
            page,
            'delete',
            `documents/journalEntry/records/${reversal}`,
          );
        await page.request.post(
          `${applicationUrl}/api/documents/journalEntry/records/${original}/transitions/cancel`,
          { data: { reason: '[e2e] done' }, headers: writeHeaders() },
        );
      }
    });

    test('the reconciliation reads only when the button is pressed', async ({
      page,
    }) => {
      await signIn(page);
      const reads: string[] = [];
      page.on('request', (request) => {
        if (request.url().includes('/api/accounting/reconciliation/entries'))
          reads.push(request.url());
      });
      await page.goto(`${applicationUrl}/accounting/reconciliation`);
      await page.locator('#recon-party').click();
      await page.getByRole('option').first().click();
      await expect(page.locator('[data-action=get-entries]')).toBeVisible({
        timeout: 15_000,
      });
      await page.waitForTimeout(1200);
      expect(reads).toHaveLength(0);
      await shot(page, 'recon-before', profile.name);
      await page.locator('[data-action=get-entries]').click();
      await expect
        .poll(() => reads.length, { timeout: 15_000 })
        .toBeGreaterThan(0);
      await page.waitForTimeout(800);
      await shot(page, 'recon-after', profile.name);
    });

    test('the new entry form and the form filled from a template do not overflow', async ({
      page,
    }) => {
      await signIn(page);
      await page.goto(`${applicationUrl}/accounting/journal-entries/new`);
      await expect(
        page.locator('[data-slot=journal-create-drawer]'),
      ).toBeVisible({ timeout: 15_000 });
      await page.waitForTimeout(1200);
      await expectNoSideOverflow(page, 'new form');
      await shot(page, 'new-form', profile.name);
      const date = page
        .locator(
          '[data-slot=journal-create-drawer] #journal-posting-date, [data-slot=journal-create-drawer] input[id*=postingDate]',
        )
        .first();
      if (await date.count()) await expect(date).toBeEnabled();
      const accounts = (
        (await get(page, 'documents/account/records?limit=100')).items as Row[]
      ).filter(
        (row) =>
          row.isGroup === false &&
          row.active &&
          !['receivable', 'payable'].includes(row.accountType),
      );
      const made = await page.request.post(
        `${applicationUrl}/api/documents/journalEntryTemplate/records`,
        {
          data: {
            values: {
              name: '[e2e] Mẫu form tràn',
              voucherType: 'journalEntry',
              isOpening: false,
            },
            lines: {
              accounts: [
                { values: { account: accounts[0]!.id } },
                { values: { account: accounts[1]!.id } },
              ],
            },
          },
          headers: writeHeaders(),
        },
      );
      expect(made.status()).toBe(201);
      const template = ((await made.json()) as { data: Row }).data.id as string;
      try {
        await page.locator('#journal-template-pick').click();
        await page
          .getByRole('option', { name: /\[e2e\] Mẫu form tràn/u })
          .first()
          .click();
        await expect(
          page.locator(
            '[data-slot=journal-create-drawer] [data-slot=lines-card], [data-slot=journal-lines]',
          ),
        ).toBeVisible();
        await page.waitForTimeout(2000);
        await expectNoSideOverflow(page, 'template form');
        await shot(page, 'template-form', profile.name);
      } finally {
        await send(
          page,
          'delete',
          `documents/journalEntryTemplate/records/${template}`,
        );
      }
    });

    test('the reconciliation reads again when the invoice or payment name changes, and only then', async ({
      page,
    }) => {
      await signIn(page);
      const reads: string[] = [];
      page.on('request', (request) => {
        if (request.url().includes('/api/accounting/reconciliation/entries'))
          reads.push(request.url());
      });
      await page.goto(`${applicationUrl}/accounting/reconciliation`);
      await page.locator('#recon-party').click();
      await page.getByRole('option').first().click();
      await expect(page.locator('[data-action=get-entries]')).toBeVisible({
        timeout: 15_000,
      });
      await page.waitForTimeout(1000);
      expect(reads).toHaveLength(0);
      await page.locator('[data-action=get-entries]').click();
      await expect.poll(() => reads.length, { timeout: 15_000 }).toBe(1);
      await page.locator('[data-slot=report-filter-button]').first().click();
      // A filter that is not a name reads nothing (the button does).
      const limit = page
        .getByRole('textbox', { name: /Giới hạn hoá đơn|Invoice limit/iu })
        .first();
      if (await limit.count()) {
        await limit.fill('5');
        await limit.press('Enter');
        await page.waitForTimeout(1200);
        expect(reads).toHaveLength(1);
      }
      const name = page
        .getByRole('textbox', { name: /Số hoá đơn|Invoice name/iu })
        .first();
      await name.fill('[e2e]-none');
      await name.press('Enter');
      await expect.poll(() => reads.length, { timeout: 15_000 }).toBe(2);
      expect(reads[1]).toContain('invoiceName=');
      await shot(page, 'recon-name', profile.name);
    });
  });
}
