/// <reference lib="dom" />
import { expect, test } from '@playwright/test';

// Rule 37 (record-layout.md): the band of a draft between the head and the tab strip is short. From 64rem of pane a journal
// entry's band is ONE row (kind, date, purpose in a one-line box); a payment's is ONE row at 1440 too (rule 38: as many fields
// to a row as the width fits, each at least 12rem and a party or account 14rem; its five fields need 68rem of the record's 68.9rem).
// Measured at 1440 on the drafts of the baseline tests. Run on staging (APP_URL, E2E_EMAIL, E2E_PASSWORD).
const applicationUrl = process.env.APP_URL?.replace(/\/$/, '');
const username = process.env.E2E_EMAIL;
const password = process.env.E2E_PASSWORD;
test.skip(
  !applicationUrl || !username || !password,
  'Set APP_URL, E2E_EMAIL and E2E_PASSWORD.',
);
test.use({ viewport: { width: 1440, height: 950 } });

const DRAFTS = [
  {
    name: 'journal entry',
    // A draft journal entry is found (or made, named "[e2e] draft-band", and deleted after) through the API: the fixed record
    // this test once named is gone from staging.
    path: '',
    most: 70,
    rows: 1,
  },
  {
    name: 'payment entry',
    path: '/accounting/payment-entries/5b415d60-1f80-4164-8c12-374b1844892b',
    most: 90,
    rows: 1,
  },
  // The invoices (sales: 102px before, purchase: 124px): the kind is a select of the row, five fields in one row at 1440.
  {
    name: 'sales invoice',
    path: '/sales/sales-invoices/77eb3392-5e7e-436f-8a1e-bacf9d32f528',
    most: 70,
    rows: 1,
  },
  {
    name: 'purchase invoice',
    path: '/purchasing/purchase-invoices/2f046039-5f04-4117-b75d-c9a2e247cf0b',
    most: 70,
    rows: 1,
  },
];

for (const draft of DRAFTS) {
  test(`${draft.name}: the band above the tabs is ${draft.rows} row(s), under ${draft.most}px`, async ({
    page,
  }) => {
    await page.request.post(`${applicationUrl}/api/auth/sign-in/username`, {
      data: { username, password },
      headers: { origin: new URL(applicationUrl!).origin },
    });
    let made: string | undefined;
    let path = draft.path;
    if (draft.name === 'journal entry') {
      const listed = await page.request.get(
        `${applicationUrl}/api/documents/journalEntry/records?limit=50&offset=0`,
      );
      const items = ((await listed.json()).data?.items ?? []) as {
        id: string;
        status: string;
      }[];
      let id = items.find((item) => item.status === 'draft')?.id;
      if (!id) {
        const done = await page.request.post(
          `${applicationUrl}/api/documents/journalEntry/records`,
          {
            data: {
              voucherType: 'journalEntry',
              postingDate: new Date().toISOString().slice(0, 10),
              userRemark: '[e2e] draft-band',
            },
            headers: {
              origin: new URL(applicationUrl!).origin,
              'content-type': 'application/json',
              'Idempotency-Key': `${Date.now()}.${crypto.randomUUID()}`,
            },
          },
        );
        expect(done.status(), await done.text()).toBeLessThan(300);
        id = (await done.json()).data.id as string;
        made = id;
      }
      path = `/accounting/journal-entries/${id}`;
    }
    await page.goto(`${applicationUrl}${path}`);
    await page
      .locator('[data-slot=required-row], [data-slot=payment-fields]')
      .first()
      .waitFor({ timeout: 60_000 });
    await page.waitForTimeout(1200);
    const band = await page.evaluate(() => {
      const head = document.querySelector('[data-slot=record-header]')!;
      const tabs = [...document.querySelectorAll('[role=tablist]')].find(
        (list) =>
          /Phân bổ|Định khoản|Dòng hàng/u.test(list.textContent ?? '') &&
          list.getBoundingClientRect().height > 0,
      )!;
      return {
        height: Math.round(
          tabs.getBoundingClientRect().top -
            head.getBoundingClientRect().bottom,
        ),
        // The purpose line under the number repeats the "Diễn giải" box of a draft (rule 17): not printed.
        purposeLines: document.querySelectorAll('[data-slot=record-purpose]')
          .length,
        // The kind is a select of the band, never a strip of radios.
        radios: document.querySelectorAll('[data-slot=doc-kind-picker]').length,
        purposeBox: (() => {
          const box = document.querySelector<HTMLElement>(
            '[data-doc-field=userRemark] textarea',
          );
          return box ? Math.round(box.getBoundingClientRect().height) : null;
        })(),
      };
    });
    console.log(
      `STEP ${draft.name}: band ${band.height}px`,
      JSON.stringify(band),
    );
    expect(band.height).toBeLessThan(draft.most);
    if (draft.name === 'journal entry') expect(band.purposeLines).toBe(0);
    // Rule 38: the sentence the server makes from the band is not under the code; it is the "Diễn giải tự động" row of "Khác".
    if (draft.name === 'payment entry') {
      expect(band.purposeLines).toBe(0);
      await expect(
        page.locator('[data-doc-field=autoRemark]').first(),
      ).toContainText('Thu VND');
    }
    // A payment keeps the "KH / NCC" party toggle (a small control of the party label), the journal has no strip at all.
    expect(band.radios).toBe(draft.name === 'payment entry' ? 1 : 0);
    if (draft.name.endsWith('invoice'))
      expect(
        await page
          .locator(
            '[data-slot=required-row] #' +
              'kind, [data-slot=required-row] [id$=-kind]',
          )
          .count(),
      ).toBe(1);
    if (band.purposeBox !== null)
      expect(band.purposeBox).toBeLessThanOrEqual(34);
    if (made)
      await page.request.delete(
        `${applicationUrl}/api/documents/journalEntry/records/${made}`,
        {
          headers: {
            origin: new URL(applicationUrl!).origin,
            'Idempotency-Key': `${Date.now()}.${crypto.randomUUID()}`,
          },
        },
      );
  });
}
