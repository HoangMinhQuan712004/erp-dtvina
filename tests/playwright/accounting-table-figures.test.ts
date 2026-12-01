/// <reference lib="dom" />
import { expect, test, type Page } from '@playwright/test';

// The figure rule of the accounting tables (docs/design/table.md, "Độ rộng cột phải đo"; components.md, "Số tiền không
// bao giờ bị cắt"), against the running application. A column of figures never cuts a figure ("23.985…" in "Còn nợ"
// after the "Chưa trả" chip brought longer amounts than the first page had); the text columns give way first. A report
// reads a party's name in full. The search box of a phone shows its whole hint.
// Run with APP_URL=http://127.0.0.1:13100/main E2E_EMAIL=… E2E_PASSWORD=… pnpm exec playwright test
// tests/playwright/accounting-table-figures.test.ts
const applicationUrl = process.env.APP_URL?.replace(/\/$/, '');
const username = process.env.E2E_EMAIL;
const password = process.env.E2E_PASSWORD;
test.skip(
  !applicationUrl || !username || !password,
  'Set APP_URL, E2E_EMAIL and E2E_PASSWORD.',
);
test.use({ viewport: { width: 1440, height: 900 } });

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

/** Body cells that hold a figure and are cut: the text is wider than the cell. */
async function cutFigures(page: Page): Promise<string[]> {
  return page.evaluate(() =>
    [...document.querySelectorAll<HTMLElement>('tbody td')]
      .filter((cell) => {
        const text = (cell.innerText ?? '').trim();
        if (!/^[-−]?[\d.,\s]+$/u.test(text) || !/\d/u.test(text)) return false;
        return [cell, ...cell.querySelectorAll<HTMLElement>('*')].some(
          (element) => element.scrollWidth > element.clientWidth + 1,
        );
      })
      .map((cell) => cell.innerText.trim()),
  );
}

for (const [name, path] of [
  ['sales invoices', '/sales/sales-invoices'],
  ['purchase invoices', '/purchasing/purchase-invoices'],
] as const) {
  test(`${name}: "Còn nợ" shows whole figures after the "Chưa trả" chip`, async ({
    page,
  }) => {
    await signIn(page);
    await page.goto(`${applicationUrl}${path}`);
    await expect(page.locator('tbody tr').first()).toBeVisible();
    // "Chưa trả" is one of the quick views (a tab) of the list.
    const unpaid = page
      .getByRole('tab', { name: 'Chưa trả', exact: true })
      .first();
    await unpaid.click();
    await expect(unpaid).toHaveAttribute('aria-selected', 'true');
    await page.waitForTimeout(1200);
    expect(await page.locator('tbody tr').count()).toBeGreaterThan(0);
    expect(await cutFigures(page)).toEqual([]);
  });
}

for (const [name, path] of [
  ['payment entries', '/accounting/payment-entries'],
  ['journal entries', '/accounting/journal-entries'],
  ['general ledger', '/accounting/reports/general-ledger'],
  ['party ledger', '/accounting/reports/party-ledger'],
  ['trial balance', '/accounting/reports/trial-balance'],
  ['receivable aging', '/accounting/reports/aging-receivable'],
  ['payable aging', '/accounting/reports/aging-payable'],
  ['tax statement', '/accounting/reports/tax-statement'],
] as const) {
  test(`${name}: no figure is cut`, async ({ page }) => {
    await signIn(page);
    await page.goto(`${applicationUrl}${path}`);
    await page.waitForTimeout(2500);
    expect(await cutFigures(page)).toEqual([]);
  });
}

test('the tax statement reads each party name in full', async ({ page }) => {
  await signIn(page);
  await page.goto(`${applicationUrl}/accounting/reports/tax-statement`);
  await page.waitForTimeout(2500);
  const cut = await page.evaluate(() =>
    [...document.querySelectorAll<HTMLElement>('tbody td')]
      .filter((cell) => {
        const style = getComputedStyle(cell);
        return [cell, ...cell.querySelectorAll<HTMLElement>('*')].some(
          (element) =>
            element.scrollHeight > element.clientHeight + 1 &&
            getComputedStyle(element).overflow !== 'visible' &&
            style.display !== 'none',
        );
      })
      .map((cell) => cell.innerText.trim().slice(0, 40)),
  );
  expect(cut).toEqual([]);
});

for (const [name, path] of [
  ['sales', '/sales/sales-invoices'],
  ['purchase', '/purchasing/purchase-invoices'],
] as const) {
  test(`the ${name} invoice search box of a phone shows its whole hint, and the card checkbox sits on the number`, async ({
    browser,
  }) => {
    const context = await browser.newContext({
      viewport: { width: 390, height: 844 },
      hasTouch: true,
      isMobile: true,
    });
    const page = await context.newPage();
    await signIn(page);
    await page.goto(`${applicationUrl}${path}`);
    await expect(
      page.locator('[data-slot=data-table-card]').first(),
    ).toBeVisible();
    const hint = await page.evaluate(() => {
      const input = document.querySelector<HTMLInputElement>(
        'input[type=search], input[placeholder]',
      );
      if (!input) return undefined;
      const style = getComputedStyle(input);
      const canvas = document.createElement('canvas').getContext('2d')!;
      canvas.font = `${style.fontWeight} ${style.fontSize} ${style.fontFamily}`;
      return {
        text: canvas.measureText(input.placeholder).width,
        room:
          input.clientWidth -
          parseFloat(style.paddingLeft) -
          parseFloat(style.paddingRight),
      };
    });
    expect(hint).toBeDefined();
    expect(hint!.text).toBeLessThanOrEqual(hint!.room);
    const centres = await page.evaluate(() => {
      const card = document.querySelector('[data-slot=data-table-card]')!;
      const box = card.querySelector('[data-slot=data-table-card-select]')!;
      const link = card.querySelector('a')!;
      const centre = (element: Element) => {
        const rect = element.getBoundingClientRect();
        return rect.top + rect.height / 2;
      };
      return [centre(box), centre(link)];
    });
    expect(Math.abs(centres[0]! - centres[1]!)).toBeLessThanOrEqual(3);
    await context.close();
  });
}
