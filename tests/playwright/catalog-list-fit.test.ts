/// <reference lib="dom" />
import { expect, test, type Page } from '@playwright/test';

// The width rule of every catalog list ("Làm lại 4", đợt R4-4; .agents/rules/components.md, "A catalog list fits its place"):
// at 1440 with the sidebar open, at 1024 and at 768 a list the person has not arranged never scrolls sideways, cuts no
// heading and no cell, and the name column does not take what the others need. The list is read as a person who saved
// no columns meets it (the saved arrangement is a person's own and keeps its scroll), so the column settings answer "none".
// Run with APP_URL=http://127.0.0.1:13100/main E2E_EMAIL=… E2E_PASSWORD=… pnpm exec playwright test
// tests/playwright/catalog-list-fit.test.ts
const applicationUrl = process.env.APP_URL?.replace(/\/$/, '');
const username = process.env.E2E_EMAIL;
const password = process.env.E2E_PASSWORD;
test.skip(
  !applicationUrl || !username || !password,
  'Set APP_URL, E2E_EMAIL and E2E_PASSWORD.',
);

const LISTS = [
  '/sales/items',
  '/sales/item-groups',
  '/sales/price-lists',
  '/sales/customers',
  '/sales/customer-groups',
  '/sales/territories',
  '/stock/warehouses',
  '/stock/uoms',
  '/accounting/cost-centers',
  '/accounting/fiscal-years',
  '/accounting/payment-terms-templates',
  '/accounting/payment-terms',
  '/accounting/banks',
  '/accounting/bank-accounts',
  '/accounting/modes-of-payment',
  '/accounting/sales-tax-templates',
  '/accounting/purchase-tax-templates',
  '/accounting/item-tax-templates',
  '/purchasing/suppliers',
  '/purchasing/supplier-groups',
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
  // A person who has saved no columns: the width rule is what decides what shows.
  await page.route(/\/api\/me\/tableSettings\/[^/]+$/u, (route) =>
    route.request().method() === 'GET'
      ? route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: '{"data":null}',
        })
      : route.abort(),
  );
}

async function fit(page: Page) {
  return page.evaluate(() => {
    const scroller = document.querySelector('table')?.closest<HTMLElement>('.overflow-x-auto');
    const table = document.querySelector('table');
    if (!scroller || !table) return null;
    const cut = [...table.querySelectorAll<HTMLElement>('th, td')]
      .filter((cell) =>
        [cell, ...cell.querySelectorAll<HTMLElement>('*')].some(
          (element) =>
            [...element.childNodes].some(
              (node) => node.nodeType === 3 && (node.textContent ?? '').trim(),
            ) &&
            element.clientWidth > 3 &&
            element.scrollWidth > element.clientWidth + 1 &&
            getComputedStyle(element).overflowX !== 'auto',
        ),
      )
      .map((cell) => (cell.textContent ?? '').trim().slice(0, 30));
    return {
      over: scroller.scrollWidth - scroller.clientWidth,
      cut: [...new Set(cut)],
    };
  });
}

for (const [name, viewport] of [
  ['1440 with the sidebar open', { width: 1440, height: 900 }],
  ['1024', { width: 1024, height: 768 }],
  ['768', { width: 768, height: 1024 }],
] as const) {
  test(`catalog lists fit their place at ${name}`, async ({ page }) => {
    await page.setViewportSize(viewport);
    await signIn(page);
    const bad: string[] = [];
    for (const path of LISTS) {
      await page.goto(`${applicationUrl}${path}`);
      await expect(page.locator('tbody tr, [data-slot=empty-state]').first()).toBeVisible();
      await page.waitForTimeout(900);
      const result = await fit(page);
      if (result && (result.over > 0 || result.cut.length))
        bad.push(`${path}: over ${result.over}, cut ${JSON.stringify(result.cut)}`);
    }
    expect(bad).toEqual([]);
  });
}
