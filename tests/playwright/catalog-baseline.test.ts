import { expect, test, type Page } from '@playwright/test';

/**
 * The record screens of four catalogs (item, customer, account, price list), read, at 1440 and 390 against the stored
 * baseline in `tests/playwright/catalog-baseline.test.ts-snapshots/` (wave 6a). Run on staging (`APP_URL`, with the `E2E_EMAIL` / `E2E_PASSWORD` account). To take new
 * baselines after a change the owner approved: `pnpm exec playwright test tests/playwright/catalog-baseline.test.ts
 * --update-snapshots`, then open the images before committing them. The record ids are the self-made `[e2e]`/`[smoke]`
 * records of the audit; a missing one fails its screen.
 */
const applicationUrl = process.env.APP_URL ?? 'https://erpc.superbai.io/main';
const origin = new URL(applicationUrl).origin;

const SCREENS: Record<string, string> = {
  item: '/stock/items/bf9d35a6-43d3-43d6-ae4c-979390a64fc1',
  customer: '/sales/customers/2b7fb82e-ef8e-4001-add7-33ef803583ab',
  account: '/accounting/accounts/853daf4a-7af1-4c60-9932-861b20790c70',
  pricelist: '/sales/price-lists/8eab3843-7bf8-4a40-acc8-2ae88309cb79',
};

async function signIn(page: Page): Promise<void> {
  const reply = await page.request.post(
    `${applicationUrl}/api/auth/sign-in/username`,
    {
      data: {
        username: process.env.E2E_EMAIL,
        password: process.env.E2E_PASSWORD,
      },
      headers: { origin },
    },
  );
  expect(reply.ok()).toBe(true);
}

for (const [width, tag] of [
  [1440, '1440'],
  [390, '390'],
] as const) {
  for (const [name, path] of Object.entries(SCREENS)) {
    test(`${name} at ${tag} matches the baseline`, async ({ browser }) => {
      const context = await browser.newContext({
        viewport: { width, height: 900 },
        isMobile: width <= 390,
        hasTouch: width <= 390,
      });
      // The screens count days and show clock-driven chips: freeze the clock on the day the baselines were taken.
      await context.clock.setFixedTime(new Date('2026-12-06T03:00:00Z'));
      const page = await context.newPage();
      await signIn(page);
      await page.goto(`${applicationUrl}${path}`);
      await page
        .locator('[data-slot=record-header]')
        .waitFor({ timeout: 60_000 });
      await page.waitForLoadState('networkidle').catch(() => undefined);
      await page.waitForTimeout(1500);
      // The baseline lives in `catalog-baseline.test.ts-snapshots/` beside this file (Playwright keeps a name inside it).
      await expect(page).toHaveScreenshot(
        `${name}-${tag}-light.png`,
        // A day counter ("quá 4 ngày") and the clock-driven chips change a few pixels; a layout change changes far more.
        { maxDiffPixelRatio: 0.02, animations: 'disabled' },
      );
      await context.close();
    });
  }
}
