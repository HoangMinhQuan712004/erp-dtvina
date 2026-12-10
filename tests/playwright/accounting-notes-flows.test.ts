/// <reference lib="dom" />
import { expect, test, type Page } from '@playwright/test';

// The Thuyết minh (B09) of either circular (docs/design/accounting-fields/bctc-bo-sung.md 10): at 1440, 1024, 768 and 390 the list of notes,
// the record's page with its "Thuyết minh" tab, a figure typed into a box and saved when the box loses focus, and no sideways scroll of the page.
// It writes one typed figure (a note in the draft state). Run with APP_URL=http://127.0.0.1:13990/main E2E_EMAIL=… E2E_PASSWORD=… [SHOTS_DIR=…]
// [NOTE_NAME="B09-DN 2026" for another form: the note must exist; one of Circular 99 also shows its grouped columns and its column of words]
// pnpm exec playwright test tests/playwright/accounting-notes-flows.test.ts
const applicationUrl = process.env.APP_URL?.replace(/\/$/, '');
const email = process.env.E2E_EMAIL;
const password = process.env.E2E_PASSWORD;
const shots = process.env.SHOTS_DIR;
const noteName = process.env.NOTE_NAME ?? 'B09-DNN 2026';
const circular99 = /^B09-DN(KLT)? /.test(noteName);
test.skip(
  !applicationUrl || !email || !password,
  'Set APP_URL, E2E_EMAIL and E2E_PASSWORD.',
);

const profiles = [
  { name: '1440', viewport: { width: 1440, height: 1000 }, touch: false },
  { name: '1024', viewport: { width: 1024, height: 900 }, touch: false },
  { name: '768', viewport: { width: 768, height: 1024 }, touch: true },
  { name: '390', viewport: { width: 390, height: 844 }, touch: true },
];

async function signIn(page: Page) {
  const response = await page.request.post(
    `${applicationUrl}/api/auth/sign-in/email`,
    {
      data: { email, password },
      headers: { origin: new URL(applicationUrl!).origin },
    },
  );
  expect(response.status()).toBe(200);
}

for (const profile of profiles) {
  test.describe(`notes ${profile.name}`, () => {
    test.use({
      viewport: profile.viewport,
      hasTouch: profile.touch,
      isMobile: profile.touch,
    });
    test('the list, the record, the tab and a typed figure', async ({
      page,
    }) => {
      await signIn(page);
      const shot = async (name: string) => {
        if (shots) {
          await page.waitForTimeout(600);
          await page.screenshot({
            path: `${shots}/${profile.name}-${name}.png`,
          });
        }
      };
      const noSideScroll = async () =>
        expect(
          await page.evaluate(
            () =>
              document.documentElement.scrollWidth <=
              document.documentElement.clientWidth + 1,
          ),
        ).toBe(true);
      await page.goto(`${applicationUrl}/accounting/reports/financial-notes`);
      const row = page.getByText(noteName).first();
      await expect(row).toBeVisible({ timeout: 30_000 });
      await noSideScroll();
      await shot('1-list');
      await row.click();
      await expect(page.getByRole('tab', { name: /Thuyết minh/ })).toBeVisible({
        timeout: 30_000,
      });
      await shot('2-record');
      await page.getByRole('tab', { name: /Thuyết minh/ }).click();
      await expect(page.getByText('I. Đặc điểm hoạt động').first()).toBeVisible(
        {
          timeout: 30_000,
        },
      );
      await noSideScroll();
      await shot('3-tab');
      // A line the person names is a box; typed and left, it is saved.
      const box = page.getByRole('textbox').first();
      await expect(box).toBeVisible();
      await box.fill('Công ty cổ phần');
      await box.blur();
      await page.waitForTimeout(800);
      await shot('4-typed');
      // A table of figures: its title scrolled into view, the ledger's figures read only, the columns inside the page.
      const title = page.getByText(/^1\. Tiền/).first();
      await title.scrollIntoViewIfNeeded();
      await expect(title).toBeVisible();
      await shot('5-table');
      await noSideScroll();
      if (!circular99) return;
      // Headings over groups of columns, then a column that takes words.
      for (const [name, heading] of [
        ['6-groups', /^a\) Chứng khoán kinh doanh/],
        ['7-words', /^6\. Nợ xấu/],
      ] as const) {
        const table = page.getByRole('heading', { name: heading }).first();
        await table.evaluate((node) => node.scrollIntoView({ block: 'start' }));
        await shot(name);
        await noSideScroll();
      }
    });
  });
}
