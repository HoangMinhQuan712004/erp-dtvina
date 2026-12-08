import { expect, test, type Page } from '@playwright/test';

/**
 * The four invoice screens (sales and purchase, draft and approved) at 1440 and 390 against the stored baseline in
 * `tests/playwright/invoice-baseline.test.ts-snapshots/`. Run on staging (`APP_URL`, with the `E2E_EMAIL` / `E2E_PASSWORD` account). To take new
 * baselines after a change the owner approved: `pnpm exec playwright test tests/playwright/invoice-baseline.test.ts
 * --update-snapshots`, then open the images before committing them. The record ids are the self-made `[e2e]`/`[smoke]`
 * invoices of the wave 2c passes; a missing one skips its screen.
 */
const applicationUrl = process.env.APP_URL ?? 'https://erpc.superbai.io/main';
const origin = new URL(applicationUrl).origin;

const SCREENS: Record<string, string> = {
  sdraft: '/sales/sales-invoices/77eb3392-5e7e-436f-8a1e-bacf9d32f528',
  sapp: '/sales/sales-invoices/382076e0-e4e5-4a85-b4e0-111d4fcd9537',
  pdraft: '/purchasing/purchase-invoices/2f046039-5f04-4117-b75d-c9a2e247cf0b',
  papp: '/purchasing/purchase-invoices/95c98f15-5cbb-4e32-8a5e-b84c44063eed',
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
      // The screens count days ("quá 1 ngày") and show an overdue chip from the clock: freeze it on the day the baselines were
      // taken (2026-12-06) so the image does not drift with the calendar.
      await context.clock.setFixedTime(new Date('2026-12-06T03:00:00Z'));
      const page = await context.newPage();
      await signIn(page);
      await page.goto(`${applicationUrl}${path}`);
      await page
        .locator('[data-slot=record-header]')
        .waitFor({ timeout: 60_000 });
      await page.waitForLoadState('networkidle').catch(() => undefined);
      await page.waitForTimeout(1500);
      // The baseline lives in `invoice-baseline.test.ts-snapshots/` beside this file (Playwright keeps a name inside it).
      await expect(page).toHaveScreenshot(
        `${name}-${tag}-light.png`,
        // A day counter ("quá 4 ngày") and the clock-driven chips change a few pixels; a layout change changes far more.
        { maxDiffPixelRatio: 0.02, animations: 'disabled' },
      );
      await context.close();
    });
  }
}

// A unit never breaks inside a word, and the line table fits a 1166px window without a sideways bar (coordinator 2026-12-08: "[smo ke] Cái").
test('the draft invoice at 1166: no sideways bar, a unit breaks only between words', async ({
  browser,
}) => {
  const context = await browser.newContext({
    viewport: { width: 1166, height: 762 },
  });
  const page = await context.newPage();
  await signIn(page);
  await page.goto(`${applicationUrl}${SCREENS.sdraft}`);
  await page.locator('[data-slot=record-header]').waitFor({ timeout: 60_000 });
  await page.waitForLoadState('networkidle').catch(() => undefined);
  await page.waitForTimeout(1500);
  const result = await page.evaluate(() => {
    const lines = document.querySelector('[data-slot=doc-lines]')!;
    const broken: string[] = [];
    for (const button of lines.querySelectorAll(
      '[data-doc-role=rate] [data-slot=catalog-picker]',
    )) {
      const text = button.querySelector('span[title] > span');
      if (!text?.firstChild) continue;
      const walker = /\S+/gu;
      const value = text.textContent ?? '';
      for (let match = walker.exec(value); match; match = walker.exec(value)) {
        const range = document.createRange();
        range.setStart(text.firstChild, match.index);
        range.setEnd(text.firstChild, match.index + match[0].length);
        if (range.getClientRects().length > 1) broken.push(match[0]);
      }
    }
    return { over: lines.scrollWidth - lines.clientWidth, broken };
  });
  expect(result.over).toBeLessThanOrEqual(0);
  expect(result.broken).toEqual([]);
  await context.close();
});
