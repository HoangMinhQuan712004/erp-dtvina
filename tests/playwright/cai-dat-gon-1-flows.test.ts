/// <reference lib="dom" />
import { expect, test, type Page } from '@playwright/test';

// docs/design/cai-dat-gon.md, wave 1: Công ty, Kế toán, the right-corner menu and the common tab strips.
// APP_URL=http://127.0.0.1:13100/main E2E_EMAIL=… E2E_PASSWORD=… pnpm exec playwright test tests/playwright/cai-dat-gon-1-flows.test.ts
const applicationUrl = process.env.APP_URL?.replace(/\/$/, '');
const username = process.env.E2E_EMAIL;
const password = process.env.E2E_PASSWORD;
test.skip(
  !applicationUrl || !username || !password,
  'Set APP_URL, E2E_EMAIL and E2E_PASSWORD.',
);

const shots = 'storage/ui-workflow/cai-dat-gon-1';
const widths = [
  { w: 1440, h: 900, touch: false },
  { w: 1024, h: 768, touch: true },
  { w: 768, h: 1024, touch: true },
  { w: 390, h: 844, touch: true },
];
const pages = [
  ['company', '/settings/accounting/company'],
  ['old-general-system', '/settings/general/system'],
  ['default-accounts', '/settings/accounting/default-accounts'],
  ['posting-rules', '/settings/accounting/settings'],
  ['closing', '/settings/accounting/closing'],
  ['exchange-rates-source', '/settings/accounting/exchange-rates'],
  ['chart-loader', '/settings/accounting/chart'],
  ['auto-email', '/settings/accounting/auto-email'],
  ['submission-queue', '/settings/accounting/submission-queue'],
  ['inbox', '/inbox'],
  ['todos', '/todos'],
  ['excel', '/excel'],
  ['push-devices', '/me/push-devices'],
  ['old-push-devices', '/account/push-devices'],
] as const;

async function signIn(page: Page) {
  const origin = new URL(applicationUrl!).origin;
  const response = await page.request.post(
    `${applicationUrl}/api/auth/sign-in/username`,
    {
      data: { username, password },
      headers: { origin },
    },
  );
  expect(response.status()).toBe(200);
}

for (const size of widths)
  test(`wave 1 pages at ${size.w}`, async ({ browser }) => {
    test.setTimeout(240_000);
    const context = await browser.newContext({
      viewport: { width: size.w, height: size.h },
      hasTouch: size.touch,
      isMobile: size.w < 800,
    });
    const page = await context.newPage();
    const errors: string[] = [];
    page.on('console', (message) => {
      if (message.type() === 'error') errors.push(message.text());
    });
    page.on('pageerror', (error) => errors.push(error.message));
    await signIn(page);
    for (const [name, path] of pages) {
      await page.goto(`${applicationUrl}${path}`);
      await page.waitForLoadState('networkidle');
      await page.waitForTimeout(600);
      await page.screenshot({ path: `${shots}/${size.w}-${name}.png` });
      const overflow = await page.evaluate(
        () =>
          document.documentElement.scrollWidth -
          document.documentElement.clientWidth,
      );
      expect(overflow, `${name} overflows sideways`).toBeLessThanOrEqual(0);
    }
    expect(
      errors.filter((text) => !/favicon|Failed to load resource/u.test(text)),
    ).toEqual([]);
    await context.close();
  });
