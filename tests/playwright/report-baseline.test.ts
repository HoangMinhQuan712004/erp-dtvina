import { expect, test, type Page } from '@playwright/test';

/**
 * Four accounting reports (general ledger, trial balance, balance sheet, receivable ageing) at 1440 and 390 against the stored
 * baseline in `tests/playwright/report-baseline.test.ts-snapshots/` (wave 5b). Run on staging (`APP_URL`, with the `E2E_EMAIL` /
 * `E2E_PASSWORD` account). The clock is frozen: the default period of a report and the age of an invoice come from "today".
 * To take new baselines after a change the owner approved: `pnpm exec playwright test tests/playwright/report-baseline.test.ts
 * --update-snapshots`, then open the images before committing them. Staging data moves a little (other sessions post
 * vouchers), so the comparison tolerates 2% of pixels; a layout change moves far more.
 */
const applicationUrl = process.env.APP_URL ?? 'https://erpc.superbai.io/main';
const origin = new URL(applicationUrl).origin;

const SCREENS: Record<string, string> = {
  ledger: '/accounting/reports/general-ledger',
  trial: '/accounting/reports/trial-balance',
  balance: '/accounting/reports/balance-sheet',
  aging: '/accounting/reports/aging-receivable',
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
      await context.clock.setFixedTime(new Date('2026-12-07T03:00:00Z'));
      const page = await context.newPage();
      await signIn(page);
      await page.goto(`${applicationUrl}${path}`);
      await page
        .locator('[data-slot=data-table], [data-slot=data-table-card]')
        .first()
        .waitFor({ timeout: 60_000 });
      await page.waitForLoadState('networkidle').catch(() => undefined);
      await page.waitForTimeout(1500);
      await expect(page).toHaveScreenshot(`${name}-${tag}-light.png`, {
        maxDiffPixelRatio: 0.02,
        animations: 'disabled',
      });
      await context.close();
    });
  }
}
