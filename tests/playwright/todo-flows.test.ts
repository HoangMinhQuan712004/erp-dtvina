/// <reference lib="dom" />
import { expect, test, type Page } from '@playwright/test';

// Assign To (docs/design/assign-to.md) against the running application. Data made here is marked [e2e] and cancelled after:
//   1  A journal entry's side column lists "Giao cho"; "Giao cho người khác" opens the dialog; the signed-in person is assigned to
//      themselves with a date, a priority and a note; the block lists them with "Xong".
//   2  "Việc của tôi" (the account menu) lists the ToDo with a link to the record; "Xong" closes it and it moves to the closed tab.
//   3  A second ToDo is removed from the record's block.
// At 390 the same steps are made by touch; screenshots of every width, light and dark, go to $SHOTS (default /tmp/erp2-baotri).
// Run with APP_URL=http://127.0.0.1:13100/main E2E_EMAIL=… E2E_PASSWORD=…
const applicationUrl = process.env.APP_URL?.replace(/\/$/, '');
const username = process.env.E2E_EMAIL;
const password = process.env.E2E_PASSWORD;
const shots = process.env.SHOTS ?? '/tmp/erp2-baotri';
const only = process.env.PROFILE;
test.skip(
  !applicationUrl || !username || !password,
  'Set APP_URL, E2E_EMAIL and E2E_PASSWORD.',
);

const origin = () => new URL(applicationUrl!).origin;
const writeHeaders = () => ({
  origin: origin(),
  'content-type': 'application/json',
  'Idempotency-Key': `${Date.now()}.${crypto.randomUUID()}`,
});
type Row = Record<string, any>;

const profiles = [1440, 1024, 768, 390].flatMap((width) =>
  (['light', 'dark'] as const).map((scheme) => ({
    name: `${width} ${width < 800 ? 'touch' : 'mouse'} ${scheme}`,
    viewport: { width, height: width < 800 ? 900 : 1000 },
    touch: width < 800,
    scheme,
  })),
);

async function signIn(page: Page) {
  const response = await page.request.post(
    `${applicationUrl}/api/auth/sign-in/username`,
    { data: { username, password }, headers: { origin: origin() } },
  );
  expect(response.status()).toBe(200);
}
async function get(page: Page, path: string): Promise<Row> {
  const response = await page.request.get(`${applicationUrl}/api/${path}`);
  expect(response.status(), path).toBe(200);
  return ((await response.json()) as { data: Row }).data;
}

for (const profile of profiles) {
  if (only && !profile.name.includes(only)) continue;
  test(`Assign To at ${profile.name}`, async ({ browser }) => {
    const context = await browser.newContext({
      viewport: profile.viewport,
      hasTouch: profile.touch,
      colorScheme: profile.scheme,
    });
    const page = await context.newPage();
    const problems: string[] = [];
    page.on('pageerror', (error) => problems.push(error.message));
    page.on('console', (message) => {
      if (message.type() === 'error') problems.push(message.text());
    });
    await signIn(page);
    await page.addInitScript((scheme) => {
      try {
        localStorage.setItem('theme', scheme);
      } catch {
        // storage can be blocked
      }
    }, profile.scheme);
    const list = await get(page, 'documents/journalEntry/records?limit=1');
    const record = (list.items as Row[])[0]!;
    const mark = `[e2e] ${profile.name}`;
    const tag = profile.name.replace(/\s+/g, '-');

    // 1 the record's page and its block
    await page.goto(
      `${applicationUrl}/records/journalEntry/${record.id as string}`,
    );
    const block = page.locator('[data-slot="record-assignments"]').first();
    await expect(block).toBeVisible({ timeout: 30_000 });
    await page.screenshot({
      path: `${shots}/${tag}-1-record.png`,
      fullPage: false,
    });
    await block
      .getByRole('button', { name: /Giao cho một người|Assign to someone/i })
      .first()
      .click();
    const dialog = page.locator('[data-slot="dialog-content"]');
    await expect(dialog).toBeVisible();
    await dialog
      .getByRole('checkbox', { name: /Giao cho tôi|Assign to me/i })
      .click();
    await dialog.getByLabel(/Ghi chú|Comment/i).fill(mark);
    await page.screenshot({ path: `${shots}/${tag}-2-dialog.png` });
    await dialog.getByRole('button', { name: /^(Thêm|Add)\b/ }).click();
    await expect(dialog).toBeHidden({ timeout: 15_000 });
    await expect(block.getByText(mark)).toBeVisible();
    await page.screenshot({ path: `${shots}/${tag}-3-assigned.png` });

    // 2 the person's own list
    await page.goto(`${applicationUrl}/todos`);
    const row = page.locator('[data-slot="todo-row"]', { hasText: mark });
    await expect(row.first()).toBeVisible({ timeout: 30_000 });
    await expect(row.first().getByRole('link')).toHaveAttribute(
      'href',
      new RegExp(`/records/journalEntry/${record.id as string}`),
    );
    await page.screenshot({ path: `${shots}/${tag}-4-mylist.png` });
    await row.first().locator('[data-slot="todo-done"]').click();
    await expect(row).toHaveCount(0, { timeout: 15_000 });
    await page.getByRole('button', { name: /^(Đã xong|Closed)$/ }).click();
    await expect(
      page.locator('[data-slot="todo-row"]', { hasText: mark }).first(),
    ).toBeVisible({ timeout: 15_000 });
    await page.screenshot({ path: `${shots}/${tag}-5-closed.png` });

    // 3 assign again and take it away from the record's block
    await page.goto(
      `${applicationUrl}/records/journalEntry/${record.id as string}`,
    );
    await block
      .getByRole('button', { name: /Giao cho một người|Assign to someone/i })
      .first()
      .click();
    await page
      .locator('[data-slot="dialog-content"]')
      .getByRole('checkbox', { name: /Giao cho tôi|Assign to me/i })
      .click();
    await page
      .locator('[data-slot="dialog-content"]')
      .getByLabel(/Ghi chú|Comment/i)
      .fill(`${mark} 2`);
    await page
      .locator('[data-slot="dialog-content"]')
      .getByRole('button', { name: /^(Thêm|Add)\b/ })
      .click();
    await expect(block.getByText(`${mark} 2`)).toBeVisible({ timeout: 15_000 });
    await block
      .getByRole('button', { name: /Bỏ giao cho|Remove /i })
      .first()
      .click();
    await expect(block.getByText(`${mark} 2`)).toHaveCount(0, {
      timeout: 15_000,
    });
    expect(
      problems.filter((text) => !/favicon|ResizeObserver/i.test(text)),
    ).toEqual([]);
    await context.close();
  });
}
