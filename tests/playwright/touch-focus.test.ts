/// <reference lib="dom" />
import { expect, test, type Page } from '@playwright/test';

// A dialog or sheet opened by a finger focuses its panel: no ring on the close button, no on-screen keyboard over a
// panel not yet read (client/lib/touch-dialog-focus.ts). A mouse keeps Base UI's default, the first control.
// Run with APP_URL=http://127.0.0.1:13100/main pnpm exec playwright test tests/playwright/touch-focus.test.ts
const applicationUrl = process.env.APP_URL;
test.skip(!applicationUrl, 'Set APP_URL to the running application entry.');
const fixture = `${(process.env.FIXTURE_URL ?? applicationUrl)?.replace(/\/$/, '')}/tests/fixtures/touch-focus.html`;

const panels = [
  ['Open dialog', 'dialog-content'],
  ['Open sheet', 'sheet-content'],
] as const;

async function focused(page: Page, slot: string) {
  await page.locator(`[data-slot="${slot}"]`).waitFor();
  await page.waitForTimeout(300);
  return page.evaluate(() => ({
    slot: document.activeElement?.getAttribute('data-slot'),
    ring: document.activeElement?.matches(':focus-visible') ?? false,
  }));
}

test.describe('opened by a tap', () => {
  test.use({
    hasTouch: true,
    isMobile: true,
    viewport: { width: 390, height: 844 },
  });
  for (const [trigger, slot] of panels)
    test(`${slot} focuses its panel`, async ({ page }) => {
      await page.goto(fixture);
      await page.getByRole('button', { name: trigger }).tap();
      expect(await focused(page, slot)).toEqual({ slot, ring: false });
    });
});

test.describe('opened by a click', () => {
  for (const [trigger, slot] of panels)
    test(`${slot} keeps the default first focus`, async ({ page }) => {
      await page.goto(fixture);
      await page.getByRole('button', { name: trigger }).click();
      expect((await focused(page, slot)).slot).not.toBe(slot);
    });
});
