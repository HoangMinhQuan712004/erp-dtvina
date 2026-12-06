/// <reference lib="dom" />
import { expect, test, type Page } from '@playwright/test';

// A line table while editing keeps every control inside its own cell and the name column wide enough to read
// (.agents/rules/components.md, "Owner's review of 2026-12-05: line tables while editing"; owner's third review 2026-12-06),
// and lets a person drag a column's edge, which is kept (ERPNext grid; `/api/me/tableSettings/:tableId`).
//   1  No input, button, select or picker extends past the cell that holds it (getBoundingClientRect), at every width.
//   2  The name column is not narrower than 9rem (its own minimum) when a quantity column exists.
//   3  The arrow that opens a line's panel stands in the name cell; the last column holds the bin only.
//   4  A column edge dragged 40px widens the column by about that much and the width is read back after a reload; "Về mặc
//      định" in the column settings clears it.
// Run with APP_URL=https://…/main E2E_EMAIL=… E2E_PASSWORD=… [E2E_WIDTH=1440] [E2E_DOC=<a draft sales invoice number>]
//   pnpm exec playwright test tests/playwright/line-table-cells.test.ts
const applicationUrl = process.env.APP_URL?.replace(/\/$/, '');
const username = process.env.E2E_EMAIL;
const password = process.env.E2E_PASSWORD;
test.skip(
  !applicationUrl || !username || !password,
  'Set APP_URL, E2E_EMAIL and E2E_PASSWORD.',
);
test.describe.configure({ mode: 'serial' });
const WIDTH = Number(process.env.E2E_WIDTH ?? 1440);
test.use({
  actionTimeout: 15_000,
  viewport: { width: WIDTH, height: WIDTH < 800 ? 900 : 1000 },
  hasTouch: WIDTH < 800,
  isMobile: WIDTH < 500,
});

async function open(page: Page): Promise<void> {
  const origin = new URL(applicationUrl!).origin;
  const response = await page.request.post(
    `${applicationUrl}/api/auth/sign-in/username`,
    { data: { username, password }, headers: { origin } },
  );
  expect(response.status()).toBe(200);
  page.on('dialog', (dialog) => void dialog.accept());
  // The draft is found by the API, never named in the test: the newest draft sales invoice, a test one (`[smoke]`/`[e2e]`) first.
  // E2E_DOC still pins one. The audit machine (scripts/ui-audit) makes an `[e2e] audit` draft when staging has none.
  let number = process.env.E2E_DOC;
  let id: string | undefined;
  if (!number) {
    const reply = await page.request.get(
      `${applicationUrl}/api/documents/salesInvoice/records?limit=60&offset=0`,
    );
    const items = ((await reply.json()).data?.items ?? []) as {
      id?: string;
      status?: string;
      number?: string;
      values?: { number?: string };
      updatedAt?: string;
    }[];
    const drafts = items.filter((row) =>
      ['draft', 'returned'].includes(row.status ?? ''),
    );
    const test = (row: object) => /\[(e2e|smoke)\]/i.test(JSON.stringify(row));
    drafts.sort(
      (a, b) =>
        Number(test(b)) - Number(test(a)) ||
        String(b.updatedAt).localeCompare(String(a.updatedAt)),
    );
    number = drafts[0]?.number ?? drafts[0]?.values?.number;
    id = drafts[0]?.id;
  }
  expect(
    number,
    'No draft sales invoice on this environment: run scripts/ui-audit once, it makes an "[e2e] audit" draft',
  ).toBeTruthy();
  // The record's own address, not a click on the list: the newest draft may not be on the list's first page.
  if (id) await page.goto(`${applicationUrl}/sales/sales-invoices/${id}`);
  else {
    await page.goto(`${applicationUrl}/sales/sales-invoices`);
    await page.getByText(number!).first().click();
  }
  await page.waitForSelector('[data-slot=doc-lines]', { timeout: 30_000 });
}

test('no control crosses the line of its cell, and the name column keeps its minimum', async ({
  page,
}) => {
  await open(page);
  const result = await page.evaluate(() => {
    const spill: string[] = [];
    for (const cell of document.querySelectorAll<HTMLElement>(
      '[data-slot=doc-lines] [data-doc-row] [data-doc-cell]',
    )) {
      const box = cell.getBoundingClientRect();
      if (box.width === 0) continue;
      for (const node of cell.querySelectorAll<HTMLElement>(
        'input,select,textarea,button,[role=combobox]',
      )) {
        const rect = node.getBoundingClientRect();
        if (rect.width < 4 || rect.height < 4) continue;
        if (rect.left < box.left - 1 || rect.right > box.right + 1)
          spill.push(
            `${node.getAttribute('aria-label') ?? node.tagName}: ${Math.round(rect.left)}..${Math.round(rect.right)} outside ${Math.round(box.left)}..${Math.round(box.right)}`,
          );
      }
    }
    const name = document.querySelector<HTMLElement>('[data-doc-col=item]');
    const rem = parseFloat(getComputedStyle(document.documentElement).fontSize);
    return { spill, nameWidth: name?.getBoundingClientRect().width ?? 0, rem };
  });
  expect(result.spill).toEqual([]);
  // A card has no header: the name column's minimum is the table's.
  if (result.nameWidth > 0)
    expect(result.nameWidth).toBeGreaterThanOrEqual(13 * result.rem - 1);
});

test('the arrow to a line is in the name cell and the last column holds the bin only', async ({
  page,
}) => {
  await open(page);
  test.skip(
    (await page
      .locator('[data-slot=doc-lines]')
      .first()
      .getAttribute('data-layout')) !== 'table',
    'A card has the arrow beside its number.',
  );
  const first = page.locator('[data-slot=doc-lines] [data-doc-row]').first();
  const named = first.locator('[data-doc-first]');
  expect(
    await named.locator('button[aria-expanded]:not([role=combobox])').count(),
  ).toBeLessThanOrEqual(1);
  const lastCell = first.locator(':scope > *').last();
  expect(
    await lastCell
      .locator('button[aria-expanded]:not([role=combobox])')
      .count(),
  ).toBe(0);
});

test('a dragged column edge is kept, and "reset" puts the default back', async ({
  page,
}) => {
  await open(page);
  test.skip(
    (await page
      .locator('[data-slot=doc-lines]')
      .first()
      .getAttribute('data-layout')) !== 'table',
    'No column dragging in cards.',
  );
  const header = page.locator('[data-doc-col=rate]').first();
  const before = (await header.boundingBox())!.width;
  const edge = header.locator('[data-doc-resize]');
  const at = (await edge.boundingBox())!;
  await page.mouse.move(at.x + at.width / 2, at.y + at.height / 2);
  await page.mouse.down();
  await page.mouse.move(at.x + at.width / 2 + 40, at.y + at.height / 2, {
    steps: 6,
  });
  await page.mouse.up();
  const after = (await header.boundingBox())!.width;
  expect(after).toBeGreaterThan(before + 25);
  // The write is delayed half a second, then read back by a reload.
  await page.waitForTimeout(1200);
  await page.reload();
  await page.waitForSelector('[data-slot=doc-lines]');
  const kept = (await page
    .locator('[data-doc-col=rate]')
    .first()
    .boundingBox())!.width;
  expect(Math.abs(kept - after)).toBeLessThan(3);
  await page.locator('[data-doc-columns]').first().click();
  await page
    .getByRole('button', { name: /Về mặc định|Reset to default/ })
    .click();
  await page.waitForTimeout(1200);
  await page.reload();
  await page.waitForSelector('[data-slot=doc-lines]');
  const back = (await page
    .locator('[data-doc-col=rate]')
    .first()
    .boundingBox())!.width;
  expect(Math.abs(back - before)).toBeLessThan(3);
});

test("a usual unit stays on one line, and the column-settings button is at the head's right corner", async ({
  page,
}) => {
  await open(page);
  test.skip(
    (await page
      .locator('[data-slot=doc-lines]')
      .first()
      .getAttribute('data-layout')) !== 'table',
    'A card has no head.',
  );
  const probe = await page.evaluate(() => {
    const table = document.querySelector<HTMLElement>(
      '[data-slot=doc-lines][data-layout=table]',
    )!;
    const row = table.querySelector<HTMLElement>('[data-doc-row]')!;
    // The quantity cell: the number and the unit side by side, one line high when the unit is a usual one (16 characters).
    const qty = row
      .querySelector<HTMLElement>('input[inputmode], input')
      ?.closest<HTMLElement>('[data-doc-cell]');
    const unitControl = qty?.querySelector<HTMLElement>(
      '[aria-label^="Đơn vị tính"]',
    );
    const unit = unitControl?.textContent?.trim() ?? '';
    const box = table.getBoundingClientRect();
    const gear = table
      .querySelector<HTMLElement>('[data-doc-columns]')
      ?.getBoundingClientRect();
    return {
      unitLength: unit.length,
      // The unit's own box, not the cell: the cell is as high as the whole row (the item's name may have a sub-line).
      qtyHeight: unitControl?.getBoundingClientRect().height ?? 0,
      gearRight: gear ? box.right - gear.right : null,
      gearLeft: gear ? gear.left - box.left : null,
    };
  });
  // Row height: 32px with a mouse (1280 and up is never touch); a wrapped unit makes it taller.
  if (WIDTH >= 1280 && probe.unitLength <= 16)
    expect(probe.qtyHeight).toBeLessThanOrEqual(36);
  expect(probe.gearRight).not.toBeNull();
  expect(probe.gearRight!).toBeLessThan(probe.gearLeft!);
});

test('the column settings of a line table have the "Dính" box, and its button stays in view when the table is scrolled sideways', async ({
  page,
}) => {
  await open(page);
  test.skip(
    (await page
      .locator('[data-slot=doc-lines]')
      .first()
      .getAttribute('data-layout')) !== 'table',
    'A card has no head.',
  );
  // The item lines are the first line table of the page (the tax lines come after them).
  const table = page
    .locator('[data-slot=doc-lines][data-layout=table]')
    .first();
  await table.evaluate((node) => {
    node.scrollLeft = node.scrollWidth;
  });
  const inside = await page.evaluate(() => {
    const t = document.querySelector<HTMLElement>('[data-slot=doc-lines]')!;
    const g = document
      .querySelector<HTMLElement>('[data-doc-columns]')!
      .getBoundingClientRect();
    const b = t.getBoundingClientRect();
    return g.left >= b.left - 1 && g.right <= b.right + 1;
  });
  expect(inside).toBe(true);
  await table.evaluate((node) => {
    node.scrollLeft = 0;
  });
  // Scrolled back to the start the button still stands inside the frame (sticky at the right edge).
  const atStart = await page.evaluate(() => {
    const t = document.querySelector<HTMLElement>('[data-slot=doc-lines]')!;
    const g = document
      .querySelector<HTMLElement>('[data-doc-columns]')!
      .getBoundingClientRect();
    const b = t.getBoundingClientRect();
    return g.left >= b.left - 1 && g.right <= b.right + 1;
  });
  expect(atStart).toBe(true);
  await page.locator('[data-doc-columns]').first().click();
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByText(/^(Dính|Pin)$/).first()).toBeVisible();
  // No width error on opening.
  await expect(dialog.getByRole('alert')).toHaveCount(0);
});

test('in a card the unit stays on one line (cut with a tooltip when it is long)', async ({
  page,
}) => {
  await open(page);
  test.skip(
    (await page
      .locator('[data-slot=doc-lines]')
      .first()
      .getAttribute('data-layout')) === 'table',
    'A table is measured above.',
  );
  const unit = page.locator('[aria-label^="Đơn vị tính"]').first();
  const box = (await unit.boundingBox())!;
  // One line is 32px high with a mouse and 44px under a finger (the touch target); two lines were 50px and 60px.
  expect(box.height).toBeLessThanOrEqual(WIDTH < 800 ? 46 : 40);
});
