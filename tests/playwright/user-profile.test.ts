/// <reference lib="dom" />
import { expect, test, type Page } from '@playwright/test';

// A person's profile on the list-and-detail pattern (docs/design/roles-page-ui.md, mục 4, "Danh sách rộng" and
// "Người dùng theo khuôn"), against the running application: read only, nothing is saved. From a searched Users list
// the profile opens in a drawer over it with its head, its place in the list and Trước and Sau; the head stays while
// the tab scrolls; closing the drawer returns to the list with its search. Below 1024px it is
// driven by touch. Every width keeps the page inside the viewport. Signs in with an account that may read users and
// roles, given by whoever runs it; SHOTS_DIR, when set, receives a screenshot per width. Run with
// APP_URL=http://127.0.0.1:13100/main E2E_EMAIL=… E2E_PASSWORD=… pnpm exec playwright test tests/playwright/user-profile.test.ts
const applicationUrl = process.env.APP_URL?.replace(/\/$/, '');
const email = process.env.E2E_EMAIL;
const password = process.env.E2E_PASSWORD;
const shots = process.env.SHOTS_DIR;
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
  const touch = width < 1024;
  test.describe(`at ${width}px`, () => {
    test.use({
      viewport: { width, height: width < 768 ? 844 : 900 },
      hasTouch: touch,
      isMobile: width < 768,
    });
    test('opens a profile over the searched list, walks it and returns', async ({
      page,
    }) => {
      const press = (locator: ReturnType<Page['locator']>) =>
        touch ? locator.tap() : locator.click();
      await signIn(page);
      // A search every account matches ("@"), so the list has several people and Trước and Sau have somewhere to go.
      await page.goto(`${applicationUrl}/settings/users?q=%40`);
      const firstName = page
        // A person's name, not the "Lời mời" link (invitations) or "Người dùng mới" (create) that also lie under /settings/users/.
        .locator(
          'main a[href*="/settings/users/"]:not([href*="/invitations"]):not([href*="/users/create"])',
        )
        .first();
      await expect(firstName).toBeVisible();
      await press(firstName);

      const drawer = page.locator(
        '[role="dialog"][data-presentation="drawer"]',
      );
      const profile = drawer.locator('[data-detail-pane]');
      await expect(profile.getByRole('tab').first()).toBeVisible();
      await expect(page).toHaveURL(/[?&]q=%40/u);
      const next = profile.getByRole('button', {
        name: /Người sau|Next person/u,
      });
      await expect(next).toBeVisible();

      // Quyền: the table of roles, then Quyền thực tế and Kiểm tra under it, in the one scrolling body.
      await press(profile.getByRole('tab', { name: /Quyền|Access/u }));
      await expect(page).toHaveURL(/userTab=access/u);
      const body = profile.locator('[data-slot="tab-body"]');
      await expect(body.getByRole('region').first()).toBeVisible();
      const head = profile.locator('header').first();
      const top = (await head.boundingBox())?.y;
      await body.evaluate((element) => {
        (element as unknown as { scrollTop: number }).scrollTop = 10_000;
      });
      expect((await head.boundingBox())?.y).toBe(top);
      if (shots)
        await page.screenshot({
          path: `${shots}/profile-${width}-access.png`,
          fullPage: false,
        });
      expect(await fitsTheViewport(page)).toBe(true);

      // Sau keeps the tab and the list's search.
      const before = page.url();
      await press(next);
      await expect.poll(() => page.url()).not.toBe(before);
      await expect(page).toHaveURL(/userTab=access/u);
      await expect(page).toHaveURL(/[?&]q=%40/u);
      await expect(
        profile.getByRole('button', { name: /Người trước|Previous person/u }),
      ).toBeEnabled();

      // Closing the drawer returns to the list, with its search.
      await press(drawer.getByRole('button', { name: /^(Đóng|Close)$/u }));
      await expect(page).toHaveURL(/\/settings\/users\?q=%40$/u);
      await expect(drawer).toHaveCount(0);
      expect(await fitsTheViewport(page)).toBe(true);
    });
  });
}
