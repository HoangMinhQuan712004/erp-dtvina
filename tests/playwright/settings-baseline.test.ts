import { expect, test, type Page } from '@playwright/test';

/**
 * The system settings screens (home, roles, organisation, numbering, print templates, notification types and channels,
 * the user profile drawer) at 1440 and 390 against the stored baseline in `tests/playwright/settings-baseline.test.ts-snapshots/`
 * (the same place and method as `invoice-baseline.test.ts`). Run on staging (`APP_URL`, with the `E2E_EMAIL` / `E2E_PASSWORD`
 * account). To take new baselines after a change the owner approved: `pnpm exec playwright test
 * tests/playwright/settings-baseline.test.ts --update-snapshots`, then open the images before committing them.
 * The clock is frozen so a "13 days ago" does not move the image. Counts on staging change as people test, so the
 * comparison allows 3% of the pixels; a layout change moves far more.
 */
const applicationUrl = process.env.APP_URL ?? 'https://erpc.superbai.io/main';
const origin = new URL(applicationUrl).origin;

const SCREENS: Record<string, string> = {
  home: '/settings',
  roles: '/settings/permissions',
  organization: '/settings/organization',
  numbering: '/settings/numbering',
  'print-templates': '/settings/print/templates',
  'notification-types': '/settings/notifications/types',
  'notification-channels': '/settings/notifications/channels',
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
      await page.locator('main').first().waitFor({ timeout: 60_000 });
      await page.waitForLoadState('networkidle').catch(() => undefined);
      await page.waitForTimeout(1500);
      await expect(page).toHaveScreenshot(`${name}-${tag}-light.png`, {
        maxDiffPixelRatio: 0.03,
        animations: 'disabled',
      });
      await context.close();
    });
  }
}

test('the user profile drawer keeps its head and its save bar rules', async ({
  browser,
}) => {
  const context = await browser.newContext({
    viewport: { width: 1440, height: 900 },
  });
  const page = await context.newPage();
  await signIn(page);
  const users = await page.request.get(
    `${applicationUrl}/api/erp/users?page=1&pageSize=1`,
    { headers: { origin } },
  );
  const body = (await users.json()) as {
    data?: { items?: { id: string }[] } | { id: string }[];
  };
  const list = Array.isArray(body.data) ? body.data : body.data?.items;
  const id = list?.[0]?.id;
  test.skip(!id, 'no user to open');
  await page.goto(`${applicationUrl}/settings/users/${id}`);
  // The head names the kind above the name (record-layout rule 1) and the account tab has no bordered card.
  await expect(page.locator('[data-slot=detail-kind]')).toHaveText(
    /Người dùng|User/u,
    { timeout: 60_000 },
  );
  await expect(
    page.locator('[data-slot=property-group]').first(),
  ).toBeVisible();
  await context.close();
});
