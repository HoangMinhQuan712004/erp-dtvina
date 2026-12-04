/// <reference lib="dom" />
import { expect, test } from '@playwright/test';

// Owner order 2026-11-21: no pill buttons. Every Button variant and size, a Link styled as a button and the
// field-like controls resolve to one corner, --radius-control (8px); a button inside an input group and a segmented
// tab take it less their 3px inset; status badges stay pills and avatars stay round. Under a finger, icon buttons are
// 44px squares, not slivers. Run with APP_URL set to the running application entry, such as
// APP_URL=http://127.0.0.1:13100/main pnpm exec playwright test tests/playwright/control-shape.test.ts
const applicationUrl = process.env.APP_URL;
test.skip(!applicationUrl, 'Set APP_URL to the running application entry.');
const fixture = `${(process.env.FIXTURE_URL ?? applicationUrl)?.replace(/\/$/, '')}/tests/fixtures/control-shape.html`;

for (const preset of ['default', 'compact'])
  for (const mode of ['', '&dark'])
    test(`${preset}${mode ? ' dark' : ''}: every control shares the control radius`, async ({
      page,
    }) => {
      await page.goto(`${fixture}?preset=${preset}${mode}`);
      await page.getByTestId('control').first().waitFor();
      const shapes = await page.evaluate(() => {
        const radius = (element: Element) =>
          getComputedStyle(element).borderTopLeftRadius;
        const read = (testId: string) =>
          [...document.querySelectorAll(`[data-testid="${testId}"]`)].map(
            (element) => ({
              name: element.getAttribute('data-case') ?? testId,
              radius: radius(element),
              height: element.getBoundingClientRect().height,
            }),
          );
        const avatar = document.querySelector(
          '[data-testid="avatar"] [data-slot="avatar"]',
        )!;
        const disabled = document.querySelector(
          '[data-testid="disabled-primary"]',
        )!;
        const enabled = document.querySelector(
          '[data-testid="enabled-primary"]',
        )!;
        return {
          controls: read('control'),
          inner: read('inner'),
          pills: read('pill'),
          avatar: {
            radius: parseFloat(radius(avatar)),
            height: avatar.getBoundingClientRect().height,
          },
          disabled: {
            background: getComputedStyle(disabled).backgroundColor,
            opacity: getComputedStyle(disabled).opacity,
          },
          enabled: getComputedStyle(enabled).backgroundColor,
        };
      });
      expect(shapes.controls.length).toBeGreaterThan(40);
      for (const control of shapes.controls)
        expect(control.radius, control.name).toBe('8px');
      for (const control of shapes.inner)
        expect(control.radius, control.name).toBe('5px');
      // Status badges keep their own, rounder corner (a full pill at the small size tables use): they are state,
      // not controls.
      for (const pill of shapes.pills)
        expect(parseFloat(pill.radius), pill.name).toBeGreaterThan(8);
      expect(shapes.avatar.radius).toBeGreaterThanOrEqual(
        shapes.avatar.height / 2,
      );
      // A disabled primary is grey at full opacity, not a faded blue.
      expect(shapes.disabled.opacity).toBe('1');
      expect(shapes.disabled.background).not.toBe(shapes.enabled);
    });

test.describe('under a finger', () => {
  test.use({
    hasTouch: true,
    isMobile: true,
    viewport: { width: 390, height: 844 },
  });

  test('icon buttons are 44px squares and labelled buttons at least 44px high', async ({
    page,
  }) => {
    await page.goto(`${fixture}?preset=compact`);
    await page.getByTestId('control').first().waitFor();
    const sizes = await page.evaluate(() =>
      [...document.querySelectorAll('[data-testid="control"]')]
        .filter((element) =>
          /^button |^link/u.test(element.getAttribute('data-case') ?? ''),
        )
        .map((element) => {
          const rect = element.getBoundingClientRect();
          return {
            name: element.getAttribute('data-case')!,
            width: rect.width,
            height: rect.height,
          };
        }),
    );
    for (const size of sizes) {
      expect(size.height, size.name).toBeGreaterThanOrEqual(43.5);
      if (/ icon/u.test(size.name))
        expect(Math.abs(size.width - size.height), size.name).toBeLessThan(1);
    }
  });
});
