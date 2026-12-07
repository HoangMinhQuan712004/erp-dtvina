import { expect, test, type Page } from '@playwright/test';

/**
 * The payment entry screens (draft, approved) at 1440 and 390 against the stored baseline in
 * `tests/playwright/payment-baseline.test.ts-snapshots/`. The list is not here: its rows change with every payment a flow test makes, the audit covers it. Same recipe as `invoice-baseline.test.ts`: run on staging
 * (`APP_URL`, with the `E2E_EMAIL` / `E2E_PASSWORD` account); to take new baselines after a change the owner approved, run with
 * `--update-snapshots` and open the images before committing them. The records are the ones `payment-baseline-seed.test.ts` made (a draft and
 * an approved entry); a missing one skips its screen.
 */
const applicationUrl = process.env.APP_URL ?? 'https://erpc.superbai.io/main';
const origin = new URL(applicationUrl).origin;

const SCREENS: Record<string, string> = {
  draft: '/accounting/payment-entries/5b415d60-1f80-4164-8c12-374b1844892b',
  approved: '/accounting/payment-entries/a86117da-11f3-4fbe-8d74-842b736cb4b6',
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
      // Day counters and the overdue chip run from the clock: freeze it so the image does not drift with the calendar.
      await context.clock.setFixedTime(new Date('2026-12-07T03:00:00Z'));
      const page = await context.newPage();
      await signIn(page);
      await page.goto(`${applicationUrl}${path}`);
      const head = page.locator('[data-slot=record-header]');
      const found = await head
        .waitFor({ timeout: 60_000 })
        .then(() => true)
        .catch(() => false);
      test.skip(!found, `the record of ${name} is gone`);
      await page
        .waitForLoadState('networkidle', { timeout: 4000 })
        .catch(() => undefined);
      await page.waitForTimeout(1500);
      await expect(page).toHaveScreenshot(`${name}-${tag}-light.png`, {
        maxDiffPixelRatio: 0.02,
        animations: 'disabled',
      });
      await context.close();
    });
  }
}
