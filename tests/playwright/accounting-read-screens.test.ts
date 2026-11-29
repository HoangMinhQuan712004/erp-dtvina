/// <reference lib="dom" />
import { expect, test, type Page } from '@playwright/test';

import { scanText } from '../fixtures/view-scan';

// U11-P1: the approved payment request and dunning of the sample data, opened as a person reads them, pass the read-only scan
// (no raw id, no stored day, no "*" of a required field). It only reads: nothing is created or changed. Run with APP_URL=…/main E2E_EMAIL=… E2E_PASSWORD=…
// pnpm exec playwright test tests/playwright/accounting-read-screens.test.ts
const applicationUrl = process.env.APP_URL?.replace(/\/$/, '');
const username = process.env.E2E_EMAIL;
const password = process.env.E2E_PASSWORD;
test.skip(
  !applicationUrl || !username || !password,
  'Set APP_URL, E2E_EMAIL and E2E_PASSWORD.',
);

type Row = Record<string, any>;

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
async function firstOf(
  page: Page,
  type: string,
  wanted: (row: Row) => boolean,
): Promise<Row | undefined> {
  const response = await page.request.get(
    `${applicationUrl}/api/documents/${type}/records?limit=100`,
  );
  if (response.status() !== 200) return undefined;
  const items = ((await response.json()) as { data: { items: Row[] } }).data
    .items;
  return items.find(wanted);
}

/** What the page's dialog (or main) shows, scanned with the rules of `tests/fixtures/view-scan.ts`. */
async function problemsOf(page: Page, url: string): Promise<string[]> {
  await page.goto(`${applicationUrl}${url}`, { waitUntil: 'networkidle' });
  await page.waitForTimeout(1500);
  const { text, stars } = await page.evaluate(() => {
    const root =
      document.querySelector('[role=dialog]') ??
      document.querySelector('main') ??
      document.body;
    const parts: string[] = [];
    const walker = document.createTreeWalker(root, 4);
    for (let node = walker.nextNode(); node; node = walker.nextNode())
      parts.push(node.nodeValue ?? '');
    return {
      text: parts.join(' '),
      stars: root.querySelectorAll('[data-slot="doc-required"]').length,
    };
  });
  const found = scanText(text);
  return [
    ...found.uuids.map((id) => `raw id ${id}`),
    ...found.isoDays.map((day) => `stored day ${day}`),
    ...(stars ? [`${stars} required star(s)`] : []),
  ];
}

test.describe('read-only screens of B13 and B15', () => {
  test('an approved payment request and dunning read clean', async ({
    page,
  }) => {
    await signIn(page);
    const request = await firstOf(
      page,
      'paymentRequest',
      (row) => row.status === 'approved',
    );
    const dunning = await firstOf(
      page,
      'dunning',
      (row) => row.status === 'approved',
    );
    test.skip(
      !request && !dunning,
      'No approved payment request or dunning to read.',
    );
    if (request)
      expect(
        await problemsOf(page, `/accounting/payment-requests/${request.id}`),
        'payment request',
      ).toEqual([]);
    if (dunning)
      expect(
        await problemsOf(page, `/accounting/dunnings/${dunning.id}`),
        'dunning',
      ).toEqual([]);
  });
});
