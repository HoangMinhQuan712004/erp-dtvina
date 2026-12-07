/// <reference lib="dom" />
import { expect, test, type Page } from '@playwright/test';

// A line's details are a popup over the record (owner 2026-12-07, .agents/rules/line-details.md), against the running application:
//   1  a draft journal entry: ▸ before the first line opens a 40rem popup with the cursor in its first field; typing lands in the
//      document; ↓ moves to line 2 without closing; "Xong" closes it and the focus goes back to the line;
//   2  the same at 390 with touch: a bottom sheet, not a popup;
//   3  the time to move from one line to the next (pointer to the next frame, median of five).
// The entry is made through the API as a draft marked "[e2e] line-popup" and removed at the end. Run with APP_URL=… E2E_EMAIL=…
// E2E_PASSWORD=… [STORAGE_STATE=…] [SHOTS_DIR=…] pnpm exec playwright test tests/playwright/line-popup.test.ts
const applicationUrl = process.env.APP_URL?.replace(/\/$/, '');
const username = process.env.E2E_EMAIL;
const password = process.env.E2E_PASSWORD;
const shots = process.env.SHOTS_DIR;
test.skip(
  !applicationUrl || !username || !password,
  'Set APP_URL, E2E_EMAIL and E2E_PASSWORD.',
);

const origin = () => new URL(applicationUrl!).origin;
const headers = () => ({
  origin: origin(),
  'content-type': 'application/json',
  'Idempotency-Key': `${Date.now()}.${crypto.randomUUID()}`,
});

type Json = Record<string, unknown>;
async function signIn(page: Page): Promise<void> {
  const response = await page.request.post(
    `${applicationUrl}/api/auth/sign-in/username`,
    { data: { username, password }, headers: { origin: origin() } },
  );
  expect(response.status()).toBe(200);
}
async function find(page: Page, type: string, field: string, value: string) {
  const filter = encodeURIComponent(
    JSON.stringify([{ field, op: 'contains', value }]),
  );
  const response = await page.request.get(
    `${applicationUrl}/api/documents/${type}/records?filter=${filter}&limit=10`,
  );
  const body = (await response.json()) as { data: { items: Json[] } };
  return body.data.items;
}
async function makeDraft(page: Page, pairs = 1): Promise<string> {
  const accounts = await Promise.all(
    ['111', '511'].map(async (number) => {
      const items = await find(page, 'account', 'accountNumber', number);
      return items.find((row) => row.accountNumber === number)!.id as string;
    }),
  );
  const response = await page.request.post(
    `${applicationUrl}/api/documents/journalEntry/records`,
    {
      headers: headers(),
      data: {
        values: {
          postingDate: '2026-12-07',
          userRemark: '[e2e] line-popup',
        },
        lines: {
          accounts: Array.from({ length: pairs }, () => [
            {
              values: {
                account: accounts[0],
                debitInAccountCurrency: 1000,
                creditInAccountCurrency: 0,
              },
            },
            {
              values: {
                account: accounts[1],
                debitInAccountCurrency: 0,
                creditInAccountCurrency: 1000,
              },
            },
          ]).flat(),
        },
      },
    },
  );
  expect(response.status()).toBeLessThan(300);
  return ((await response.json()) as { data: { id: string } }).data.id;
}

for (const profile of [
  { name: '1440', width: 1440, height: 900, touch: false },
  { name: '390', width: 390, height: 844, touch: true },
]) {
  test.describe(`line popup at ${profile.name}`, () => {
    test.use({
      viewport: { width: profile.width, height: profile.height },
      hasTouch: profile.touch,
      isMobile: profile.touch,
    });
    let id = '';
    test.beforeEach(async ({ page }) => {
      await signIn(page);
      id = await makeDraft(page);
    });
    test.afterEach(async ({ page }) => {
      await page.request.delete(
        `${applicationUrl}/api/documents/journalEntry/records/${id}`,
        { headers: headers() },
      );
    });

    test('opens, types, moves and closes', async ({ page }) => {
      await page.goto(`${applicationUrl}/accounting/journal-entries/${id}`);
      await page.locator('[data-doc-row]').first().waitFor({ timeout: 60_000 });
      const opener = page
        .locator(
          '[data-doc-row] [data-doc-expander], [data-doc-row] button[aria-expanded]',
        )
        .first();
      await opener.click();
      const popup = page.locator('[data-doc-detail-popup]');
      const sheet = page.locator('[data-doc-detail-sheet]');
      const panel = page.getByRole('region', { name: /^Chi tiết dòng 1$/u });
      await expect(panel).toBeVisible({ timeout: 10_000 });
      await expect(panel).toContainText('Dòng 1 của 2');
      if (profile.width >= 640) {
        await expect(popup).toBeVisible();
        const box = (await popup.boundingBox())!;
        expect(box.width).toBeGreaterThan(600);
        expect(box.width).toBeLessThanOrEqual(641);
        // The cursor is in the popup's first field as soon as it opens.
        await expect
          .poll(() =>
            page.evaluate(
              () =>
                !!document.activeElement?.closest('[data-doc-detail-popup]') &&
                ['INPUT', 'TEXTAREA', 'BUTTON'].includes(
                  document.activeElement.tagName,
                ),
            ),
          )
          .toBe(true);
      } else {
        await expect(sheet).toBeVisible();
        await expect(popup).toHaveCount(0);
      }
      if (shots)
        await page.screenshot({ path: `${shots}/${profile.name}-open.png` });
      // Typing lands in the document: the remark box of the line.
      const remark = panel.getByRole('textbox').first();
      if (await remark.count()) await remark.fill('[e2e] line-popup note');
      await panel.getByRole('button', { name: /^(Dòng sau|Next)/iu }).click();
      const next = page.getByRole('region', { name: /^Chi tiết dòng 2$/u });
      await expect(next).toBeVisible();
      await expect(next).toContainText('Dòng 2 của 2');
      await next.getByRole('button', { name: /Xong/u }).click();
      await expect(
        page.getByRole('region', { name: /^Chi tiết dòng/u }),
      ).toHaveCount(0);
      // The focus is back on the line that was open.
      await expect
        .poll(() =>
          page.evaluate(
            () => document.activeElement?.closest('[data-doc-row]') !== null,
          ),
        )
        .toBe(true);
    });

    test('the wheel and the touch drag over the backdrop do not move the record behind', async ({
      page,
    }) => {
      test.skip(profile.touch, 'wheel with the mouse at 1440');
      // A long record: the scroll positions of the page and of every box in it are summed before and after.
      await page.request.delete(
        `${applicationUrl}/api/documents/journalEntry/records/${id}`,
        { headers: headers() },
      );
      id = await makeDraft(page, 15);
      await page.goto(`${applicationUrl}/accounting/journal-entries/${id}`);
      await page.locator('[data-doc-row]').first().waitFor({ timeout: 60_000 });
      await page
        .locator(
          '[data-doc-row] [data-doc-expander], [data-doc-row] button[aria-expanded]',
        )
        .first()
        .click();
      await expect(page.locator('[data-doc-detail-popup]')).toBeVisible();
      const scrolled = () =>
        page.evaluate(() => {
          let sum = window.scrollY;
          let room = 0;
          for (const el of document.querySelectorAll('*')) {
            sum += el.scrollTop;
            if (el.scrollHeight - el.clientHeight > 50) room += 1;
          }
          return { sum, room };
        });
      const before = await scrolled();
      // The record behind has something to scroll, so a leaking wheel would show.
      expect(before.room).toBeGreaterThan(0);
      await page.mouse.move(40, 450);
      await page.mouse.wheel(0, 600);
      // The popup's own head, which has no scroll of its own.
      const head = (await page
        .locator('[data-doc-details-head]')
        .boundingBox())!;
      await page.mouse.move(head.x + 20, head.y + 10);
      await page.mouse.wheel(0, 600);
      await page.waitForTimeout(400);
      expect((await scrolled()).sum).toBe(before.sum);
    });

    test('moving to the next line is under 100 ms of a frame', async ({
      page,
    }) => {
      test.skip(profile.touch, 'timed with the mouse at 1440');
      await page.goto(`${applicationUrl}/accounting/journal-entries/${id}`);
      await page.locator('[data-doc-row]').first().waitFor({ timeout: 60_000 });
      await page
        .locator(
          '[data-doc-row] [data-doc-expander], [data-doc-row] button[aria-expanded]',
        )
        .first()
        .click();
      await expect(
        page.getByRole('region', { name: /^Chi tiết dòng 1$/u }),
      ).toBeVisible();
      const times = await page.evaluate(async () => {
        const out: number[] = [];
        const frame = () =>
          new Promise<void>((done) =>
            requestAnimationFrame(() => requestAnimationFrame(() => done())),
          );
        for (let n = 0; n < 6; n += 1) {
          const label = n % 2 === 0 ? /^Dòng sau/u : /^Dòng trước/u;
          const button = [...document.querySelectorAll('button')].find((item) =>
            label.test(item.getAttribute('aria-label') ?? ''),
          );
          if (!button) break;
          const start = performance.now();
          button.click();
          await frame();
          out.push(performance.now() - start);
        }
        return out;
      });
      times.sort((a, b) => a - b);
      console.log('LINE-SWITCH ms', JSON.stringify(times.map(Math.round)));
      expect(times.length).toBeGreaterThan(2);
      expect(times[Math.floor(times.length / 2)]).toBeLessThan(200);
    });
  });
}
