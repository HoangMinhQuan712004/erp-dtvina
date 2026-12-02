/// <reference lib="dom" />
import { expect, test, type Page } from '@playwright/test';

// System settings → Vai trò on the shared list-and-detail pattern (docs/design/roles-page-ui.md, mục 4 and 5), against
// the running application: read only, nothing is saved. From 1024px the role list sits beside the role; below, the
// role's name in the head opens it in a sheet. Every width keeps the page inside the viewport. Signs in with an account
// that may read roles, given by whoever runs it. Run with
// APP_URL=http://127.0.0.1:13100/main E2E_EMAIL=… E2E_PASSWORD=… pnpm exec playwright test tests/playwright/roles-page.test.ts
const applicationUrl = process.env.APP_URL?.replace(/\/$/, '');
const email = process.env.E2E_EMAIL;
const password = process.env.E2E_PASSWORD;
test.skip(
  !applicationUrl || !email || !password,
  'Set APP_URL, E2E_EMAIL and E2E_PASSWORD.',
);

async function signIn(page: Page) {
  const response = await page.request.post(
    `${applicationUrl}/api/auth/sign-in/username`,
    {
      data: { username: email, password },
      headers: { origin: new URL(applicationUrl!).origin },
    },
  );
  expect(response.status()).toBe(200);
}

const fitsTheViewport = (page: Page) =>
  page
    .locator('html')
    .evaluate(
      (element) =>
        (element as unknown as { scrollWidth: number; clientWidth: number })
          .scrollWidth <=
        (element as unknown as { clientWidth: number }).clientWidth,
    );

for (const width of [1440, 1024, 768, 390]) {
  test(`shows the role list and the role's tabs at ${width}px`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: width < 768 ? 844 : 900 });
    await signIn(page);
    await page.goto(`${applicationUrl}/settings/permissions?sub=assignees`);
    const pane = page.locator('[data-detail-pane]');
    await expect(pane.getByRole('tab').first()).toBeVisible();
    // The recipients tab: one table (cards on phones) under the "given to groups" row.
    await expect(
      pane.locator('section[aria-labelledby]').first(),
    ).toBeVisible();
    const list = page.locator('aside nav');
    if (width >= 1024) {
      await expect(list).toBeVisible();
      await expect(list.getByRole('listitem').first()).toBeVisible();
    } else {
      await expect(list).toHaveCount(0);
      // The name of the role is the button that opens the list.
      await pane.locator('h2').first().click();
      const sheet = page.getByRole('dialog');
      await expect(sheet.getByRole('navigation')).toBeVisible();
      await sheet.getByRole('listitem').nth(1).getByRole('button').click();
      await expect(sheet).toHaveCount(0);
    }
    expect(await fitsTheViewport(page)).toBe(true);

    // Lịch sử chung from the foot of the list keeps the page inside the viewport too.
    await page.goto(`${applicationUrl}/settings/permissions?tab=log`);
    await expect(pane.locator('h2').first()).toBeVisible();
    expect(await fitsTheViewport(page)).toBe(true);
  });
}
