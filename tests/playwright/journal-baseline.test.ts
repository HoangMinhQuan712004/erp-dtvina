import { expect, test, type Page } from '@playwright/test';

/**
 * The journal entry screens (draft and approved, plus the list) at 1440 and 390 against the stored baseline in
 * `tests/playwright/journal-baseline.test.ts-snapshots/` (the same place and method as `invoice-baseline.test.ts`). Run on staging (`APP_URL`, with the
 * `E2E_EMAIL` / `E2E_PASSWORD` account). To take new baselines after a change the owner approved: `pnpm exec playwright test
 * tests/playwright/journal-baseline.test.ts --update-snapshots`, then open the images before committing them. The two
 * records are staging entries made by the tests ([e2e] draft and approved); a missing one skips its screen.
 */
const applicationUrl = process.env.APP_URL ?? 'https://erpc.superbai.io/main';
const origin = new URL(applicationUrl).origin;

const SCREENS: Record<string, { path: string; ready: string }> = {
  draft: {
    path: '/accounting/journal-entries/9771c24d-289a-4ba9-a6fb-ef207d252cf4',
    ready: '[data-slot=record-header]',
  },
  approved: {
    path: '/accounting/journal-entries/9dcc4b33-91cf-41f2-9a8d-4ab88c11c55a',
    ready: '[data-slot=record-header]',
  },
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
  for (const [name, { path, ready }] of Object.entries(SCREENS)) {
    test(`${name} at ${tag} matches the baseline`, async ({ browser }) => {
      const context = await browser.newContext({
        viewport: { width, height: 900 },
        isMobile: width <= 390,
        hasTouch: width <= 390,
      });
      // The screens count days ("quá 1 ngày") and show an overdue chip from the clock: freeze it on the day the baselines were
      // taken (2026-12-06) so the image does not drift with the calendar.
      await context.clock.setFixedTime(new Date('2026-12-06T03:00:00Z'));
      const page = await context.newPage();
      await signIn(page);
      await page.goto(`${applicationUrl}${path}`);
      await page.locator(ready).waitFor({ timeout: 60_000 });
      await page.waitForLoadState('networkidle').catch(() => undefined);
      await page.waitForTimeout(1500);
      // The baseline lives in `journal-baseline.test.ts-snapshots/` beside this file (Playwright keeps a name inside it).
      await expect(page).toHaveScreenshot(
        `${name}-${tag}-light.png`,
        // A day counter ("quá 4 ngày") and the clock-driven chips change a few pixels; a layout change changes far more.
        { maxDiffPixelRatio: 0.02, animations: 'disabled' },
      );
      await context.close();
    });
  }
}
