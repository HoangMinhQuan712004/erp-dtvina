import { expect, test, type Page } from '@playwright/test';

/**
 * The shared accounting document screen frame (`client/pages/accounting/doc-screen/screen-frame.tsx`) at 1440 and 390 against the
 * stored baseline in `tests/playwright/docscreen-baseline.test.ts-snapshots/`: a bank guarantee (no table, three groups), a budget
 * (two band rows, a control section), a payment request and an asset repair (a table, summary figures). Same recipe as
 * `payment-baseline.test.ts`: run on staging (`APP_URL`, `E2E_EMAIL` / `E2E_PASSWORD`); after a change the owner approved, run with
 * `--update-snapshots` and open the images before committing them. The records are the `[e2e] audit` drafts of wave 5a
 * (`scripts/ui-audit/screens.ts` measures the same ones); a missing one skips its screen.
 */
const applicationUrl = process.env.APP_URL ?? 'https://erpc.superbai.io/main';
const origin = new URL(applicationUrl).origin;

const SCREENS: Record<string, string> = {
  guarantee: '/accounting/bank-guarantees/62928884-261f-4298-86b6-6a880968884e',
  budget: '/accounting/budgets/7c11b924-3929-4b80-8c1a-0ec266a0de8e',
  request: '/accounting/payment-requests/68d82961-42f4-410f-9a8e-0f757e3ef877',
  repair: '/fixed-assets/asset-repairs/017080e7-9378-4dbd-a4ed-94fc1c354f7d',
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
      // The date cells start as today: freeze the clock so the image does not drift with the calendar.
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
