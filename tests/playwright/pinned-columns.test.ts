/// <reference lib="dom" />
import { expect, test, type Locator, type Page } from '@playwright/test';

import { signIn as signInShared } from './support/session';

// "Dính" (pinned columns) of every table, like ERPNext's child grid (owner 2026-12-07: "cái dính làm giống bảng ở bên erpnext"):
//   - the tick box / row number column and the settings button always stick, the columns chosen "Dính" stick after them;
//   - a column's head sticks the same way as its cells, so head and body are level while the frame scrolls sideways;
//   - the head's ground and the pinned cells cover the whole width of the columns, not only the frame;
//   - hiding one column and pinning another in one "Cập nhật" keeps both after a reload; "Về mặc định" gives everything back.
// Runs at 1440 mouse, 1024 mouse and 768 touch against the running application. The journal entry it makes is "[e2e] dinh" and is
// removed at the end; the column settings of the e2e account go back to the default. Run with APP_URL=https://… E2E_EMAIL=… E2E_PASSWORD=…
// [SHOTS_DIR=…] pnpm exec playwright test tests/playwright/pinned-columns.test.ts --output <own dir>
const applicationUrl = process.env.APP_URL?.replace(/\/$/, '');
const username = process.env.E2E_EMAIL;
const password = process.env.E2E_PASSWORD;
const shots = process.env.SHOTS_DIR;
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

const profiles = [
  { name: '1440 mouse', width: 1440, height: 1000, touch: false },
  { name: '1024 mouse', width: 1024, height: 900, touch: false },
  { name: '768 touch', width: 768, height: 1000, touch: true },
];

const TOLERANCE = 1;
const gear = (page: Page) => page.locator('[data-doc-columns]').first();
const dialogRow = (page: Page, label: string): Locator =>
  page
    .locator('[role=dialog] li')
    .filter({ hasText: new RegExp(`^\\s*${label}`, 'u') })
    .first();

async function pick(page: Page, row: Locator, number: string) {
  await row.getByRole('combobox').first().click();
  await page.getByPlaceholder('Gõ mã hoặc tên').fill(number);
  await page
    .getByRole('option', { name: new RegExp(`^${number}(?!\\d)`, 'u') })
    .first()
    .click({ timeout: 20_000 });
}

async function resetDocColumns(page: Page) {
  await gear(page).click();
  await page.getByRole('button', { name: /Về mặc định/u }).click();
  await page.waitForTimeout(800);
}

/** The left edge of every head and of the first body row's cells of the line table, by column. */
async function lefts(page: Page) {
  return page
    .locator('[data-slot=doc-lines]')
    .first()
    .evaluate((frame) => {
      const grid = frame.querySelector('[data-slot=doc-lines-grid]')!;
      // Rule 38: the head row is its own sticky box beside the body frame (it stays under the tab strip while the page scrolls).
      const heads = [
        ...frame.parentElement!.querySelectorAll(
          '[data-slot=doc-lines-head] [role=columnheader]',
        ),
      ];
      const row = grid.querySelector('[data-doc-row]')!;
      const cells = [...row.querySelectorAll('[role=cell]')];
      const box = frame.getBoundingClientRect();
      const gridBox = grid.getBoundingClientRect();
      return {
        frameLeft: box.left,
        frameRight: box.right,
        gridWidth: gridBox.width,
        scrollWidth: frame.scrollWidth,
        scrollLeft: frame.scrollLeft,
        heads: heads.map((h) => ({
          left: h.getBoundingClientRect().left,
          right: h.getBoundingClientRect().right,
          position: getComputedStyle(h).position,
        })),
        cells: cells.map((c) => ({
          left: c.getBoundingClientRect().left,
          right: c.getBoundingClientRect().right,
          position: getComputedStyle(c).position,
        })),
      };
    });
}

for (const profile of profiles) {
  test.describe(`pinned columns ${profile.name}`, () => {
    test.describe.configure({ mode: 'serial' });
    test.use({
      viewport: { width: profile.width, height: profile.height },
      hasTouch: profile.touch,
      isMobile: profile.touch,
    });
    const slug = profile.name.replaceAll(' ', '-');
    const shot = async (page: Page, name: string) => {
      if (shots)
        await page.screenshot({ path: `${shots}/sau-${slug}-${name}.png` });
    };
    let journalId = '';

    test.beforeEach(async ({ context }) => {
      await signInShared(context, applicationUrl!, username!, password!);
    });
    test.afterAll(async ({ browser }) => {
      const context = await browser.newContext();
      await signInShared(context, applicationUrl!, username!, password!);
      const api = context.request;
      if (journalId)
        await api.delete(
          `${applicationUrl}/api/documents/journalEntry/records/${journalId}`,
          { headers: writeHeaders() },
        );
      for (const id of [
        'documents.journalEntry',
        'lines.account-party-debit-credit',
      ])
        await api.delete(`${applicationUrl}/api/me/tableSettings/${id}`, {
          headers: writeHeaders(),
        });
      await context.close();
    });

    test('the line table: heads and cells stay level, Nợ and Có stay reachable', async ({
      page,
    }) => {
      // A draft with two lines.
      await page.goto(`${applicationUrl}/accounting/journal-entries/new`);
      await page
        .locator('[data-slot=journal-create-drawer]')
        .waitFor({ timeout: 30_000 });
      await page.waitForLoadState('networkidle');
      await page
        .getByLabel('Diễn giải')
        .first()
        .fill('[e2e] dinh', { timeout: 5000 })
        .catch(() => undefined);
      await page.getByRole('button', { name: 'Thêm dòng' }).click();
      const rows = page.locator('[data-doc-row]');
      await pick(page, rows.first(), '111');
      await rows
        .first()
        .getByRole('textbox', { name: /^Nợ 1/u })
        .fill('1500000');
      await page.locator('[data-action=add-balancing-line]').click();
      await pick(page, rows.nth(1), '1121');
      await page.getByRole('button', { name: 'Lưu nháp' }).click();
      await expect(page).toHaveURL(/journal-entries\/[0-9a-f-]{36}/u, {
        timeout: 30_000,
      });
      journalId = page.url().match(/journal-entries\/([0-9a-f-]{36})/u)![1]!;
      const frame = page.locator('[data-slot=doc-lines]').first();
      await frame.waitFor({ timeout: 30_000 });
      if ((await frame.getAttribute('data-layout')) === 'card') {
        test.info().annotations.push({
          type: 'note',
          description: 'cards at this width: no pinned columns',
        });
        await expect(gear(page)).toHaveCount(0);
        return;
      }

      // Pin Tài khoản (473) and Đối tượng (402), as in the owner's screenshots.
      await gear(page).click();
      await page.getByRole('heading', { name: 'Cấu hình cột' }).waitFor();
      for (const [label, width] of [
        ['Tài khoản', '473'],
        ['Đối tượng', '402'],
      ] as const) {
        const row = dialogRow(page, label);
        await row.getByRole('textbox').fill(width);
        await row.getByRole('checkbox').nth(1).check();
      }
      await page.getByRole('button', { name: /Cập nhật/u }).click();
      await page.waitForTimeout(1200);

      // Not scrolled: the number column and the gear stick already, the frame fills with the grid.
      let m = await lefts(page);
      expect(m.heads[0]!.position).toBe('sticky');
      expect(m.heads.at(-1)!.position).toBe('sticky');
      expect(m.heads[1]!.position).toBe('sticky');
      expect(m.heads[2]!.position).toBe('sticky');
      await shot(page, 'doc-chua-cuon');

      // Scrolled to the end.
      await frame.evaluate((n) => (n.scrollLeft = n.scrollWidth));
      await page.waitForTimeout(400);
      m = await lefts(page);
      expect(m.scrollWidth).toBeGreaterThan(m.frameRight - m.frameLeft);
      for (let i = 0; i < m.heads.length; i += 1) {
        expect(
          Math.abs(m.heads[i]!.left - m.cells[i]!.left),
          `head ${i} against its cell`,
        ).toBeLessThanOrEqual(TOLERANCE);
      }
      // Pinned columns stand still: # at the frame's left edge. When the pinned columns fit in the frame, Tài khoản follows it and
      // Đối tượng follows Tài khoản; when they are wider than the frame (the owner's 473 + 402), ERPNext's rule holds: a sticky cell
      // is kept inside its grid, so the last ones are pushed left at the very end (head and cell are pushed together, checked above).
      expect(
        Math.abs(m.heads[0]!.left - (m.frameLeft + 1)),
      ).toBeLessThanOrEqual(2);
      expect(m.heads[1]!.left).toBeCloseTo(m.heads[0]!.right, 0);
      const fits =
        m.heads[0]!.right - m.heads[0]!.left + 473 + 402 <=
        m.frameRight - m.frameLeft - 37;
      if (fits) expect(m.heads[2]!.left).toBeCloseTo(m.heads[1]!.right, 0);
      // The gear stays at the right edge, the head's ground reaches it.
      expect(m.heads.at(-1)!.right).toBeLessThanOrEqual(m.frameRight + 1);
      expect(m.heads.at(-1)!.right).toBeGreaterThanOrEqual(m.frameRight - 3);
      // The grid is as wide as its columns (a sticky cell stays inside it).
      expect(m.gridWidth).toBeGreaterThanOrEqual(m.scrollWidth - 1);
      await shot(page, 'doc-cuon-cuoi');

      // The thin line stands at the last pinned cell, head and body, while scrolled.
      const lines = await frame.evaluate((n) =>
        [...n.querySelectorAll('[data-pin-edge]')].map(
          (e) => getComputedStyle(e).boxShadow,
        ),
      );
      expect(lines.length).toBeGreaterThanOrEqual(2);
      for (const line of lines) expect(line).not.toBe('none');

      // Scrolled back to the start: no line.
      await frame.evaluate((n) => (n.scrollLeft = 0));
      await page.waitForTimeout(300);
      const none = await frame.evaluate((n) =>
        [...n.querySelectorAll('[data-pin-edge]')].map(
          (e) => getComputedStyle(e).boxShadow,
        ),
      );
      for (const line of none) expect(line).toBe('none');

      await resetDocColumns(page);

      // Two narrower pinned columns: the figures Nợ and Có scroll in beside them and show whole, clear of the pinned cells.
      await gear(page).click();
      await page.getByRole('heading', { name: 'Cấu hình cột' }).waitFor();
      for (const [label, width] of [
        ['Tài khoản', '200'],
        ['Đối tượng', '160'],
      ] as const) {
        const row = dialogRow(page, label);
        await row.getByRole('textbox').fill(width);
        await row.getByRole('checkbox').nth(1).check();
      }
      await page.getByRole('button', { name: /Cập nhật/u }).click();
      await page.waitForTimeout(1200);
      await frame.evaluate((n) => (n.scrollLeft = n.scrollWidth));
      await page.waitForTimeout(400);
      const figures = await frame.evaluate((n) => {
        const pinnedRight = n
          .parentElement!.querySelectorAll(
            '[data-slot=doc-lines-head] [role=columnheader]',
          )[2]!
          .getBoundingClientRect().right;
        const box = n.getBoundingClientRect();
        const out: {
          cell: [number, number];
          input: [number, number];
          clipped: boolean;
          sw: number[];
        }[] = [];
        // The cells of Nợ and Có: the 4th and 5th of each row (number, account, party, debit, credit, actions).
        for (const cell of [...n.querySelectorAll('[data-doc-row]')].flatMap(
          (row) => [...row.querySelectorAll('[role=cell]')].slice(3, 5),
        )) {
          const input = cell.querySelector('input');
          if (!input) continue;
          const c = cell.getBoundingClientRect();
          const i = input.getBoundingClientRect();
          out.push({
            cell: [c.left - pinnedRight, box.right - c.right],
            input: [i.left - c.left, c.right - i.right],
            clipped: input.scrollWidth > input.clientWidth + 1,
            sw: [input.scrollWidth, input.clientWidth, Math.round(c.width)],
          });
        }
        return out;
      });
      expect(figures.length).toBeGreaterThanOrEqual(4);
      for (const [at, figure] of figures.entries()) {
        expect(figure.clipped, JSON.stringify(figure)).toBe(false);
        // Two pinned columns here take about 430px of a 768px frame (their floors are 13rem and 11rem), so Nợ may sit under
        // them at the far end of the scroll; Có, the last figure, must be clear (coordinator 2026-12-08: money floors 5rem).
        if (at % 2 === 1) expect(figure.cell[0]).toBeGreaterThanOrEqual(-1);
        expect(figure.cell[1]).toBeGreaterThanOrEqual(-1);
        expect(figure.input[0]).toBeGreaterThanOrEqual(-1);
        expect(figure.input[1]).toBeGreaterThanOrEqual(-1);
      }
      // Every column has a set width here, yet the head's ground and the rows still reach the frame's right edge.
      m = await lefts(page);
      expect(m.heads.at(-1)!.right).toBeGreaterThanOrEqual(m.frameRight - 3);
      expect(m.cells.at(-1)!.right).toBeGreaterThanOrEqual(m.frameRight - 3);
      await frame.evaluate((n) => (n.scrollLeft = 0));
      await page.waitForTimeout(300);
      m = await lefts(page);
      expect(m.heads.at(-1)!.right).toBeGreaterThanOrEqual(m.frameRight - 3);
      await shot(page, 'doc-hep-cuon-cuoi');
      await resetDocColumns(page);
      await expect(
        page.locator('[data-slot=doc-lines] [data-pin-edge]').first(),
      ).toBeVisible();
    });

    test('hide one column and pin another in one update: both stay after a reload; Về mặc định gives all back', async ({
      page,
    }) => {
      test.skip(!journalId, 'needs the draft of the first test');
      await page.goto(
        `${applicationUrl}/accounting/journal-entries/${journalId}`,
      );
      const frame = page.locator('[data-slot=doc-lines]').first();
      await frame.waitFor({ timeout: 30_000 });
      if ((await frame.getAttribute('data-layout')) === 'card') return;
      await gear(page).waitFor({ timeout: 30_000 });
      const heads = () =>
        page
          .locator('[data-slot=doc-lines] [role=columnheader]')
          .allInnerTexts();
      const before = await heads();
      await gear(page).click();
      await page.getByRole('heading', { name: 'Cấu hình cột' }).waitFor();
      await dialogRow(page, 'Có').getByRole('checkbox').first().uncheck();
      await dialogRow(page, 'Tài khoản').getByRole('checkbox').nth(1).check();
      await page.getByRole('button', { name: /Cập nhật/u }).click();
      await page.waitForTimeout(1200);
      expect(await heads()).not.toContain('Có');
      await page.reload();
      await gear(page).waitFor({ timeout: 30_000 });
      await page.waitForTimeout(800);
      expect(await heads()).not.toContain('Có');
      const pinned = await page
        .locator('[data-slot=doc-lines-head] [data-doc-col=account]')
        .first()
        .evaluate((e) => getComputedStyle(e).position);
      expect(pinned).toBe('sticky');
      await resetDocColumns(page);
      await page.reload();
      await gear(page).waitFor({ timeout: 30_000 });
      await page.waitForTimeout(800);
      expect(await heads()).toEqual(before);
    });

    test('a list: one pinned column, scrolled sideways, head and body level; the tick box column sticks', async ({
      page,
    }) => {
      await page.goto(`${applicationUrl}/accounting/journal-entries`);
      const body = page.locator('[data-slot=data-table] [data-slot=table-row]');
      await body.first().waitFor({ timeout: 30_000 });
      await page.waitForTimeout(1000);
      const open = () =>
        page
          .locator('[data-slot=data-table] [aria-label="Cấu hình cột"]')
          .first()
          .click();
      await open();
      await page.getByRole('heading', { name: 'Cấu hình cột' }).waitFor();
      const items = page.locator('[role=dialog] li');
      await items.nth(1).getByRole('textbox').fill('300');
      await items.nth(1).getByRole('checkbox').nth(1).check();
      await items.nth(2).getByRole('textbox').fill('300');
      await page.getByRole('button', { name: /Cập nhật/u }).click();
      await page.waitForTimeout(1200);
      const box = page
        .locator('[data-slot=data-table] [data-slot=table-container]')
        .first();
      await box.evaluate((n) => (n.scrollLeft = n.scrollWidth));
      await page.waitForTimeout(400);
      const m = await box.evaluate((n) => {
        const heads = [...n.querySelectorAll('[data-slot=table-head]')];
        const row = n.querySelector(
          '[data-slot=table-body] [data-slot=table-row]',
        )!;
        const cells = [...row.querySelectorAll('[data-slot=table-cell]')];
        return {
          scrollable: n.scrollWidth > n.clientWidth,
          pairs: heads.slice(0, cells.length).map((h, i) => ({
            head: h.getBoundingClientRect().left,
            cell: cells[i]!.getBoundingClientRect().left,
            pinned: (h as HTMLElement).dataset.pinned ?? '',
          })),
        };
      });
      for (const pair of m.pairs)
        expect(Math.abs(pair.head - pair.cell)).toBeLessThanOrEqual(TOLERANCE);
      // The tick box column and the pinned column are stuck; the first one is the data table's selection column.
      expect(m.pairs[0]!.pinned).not.toBe('');
      expect(m.pairs.some((pair) => pair.pinned === 'start-edge')).toBe(true);
      await shot(page, 'list-cuon');
      await open();
      await page.getByRole('button', { name: /Về mặc định/u }).click();
      await page.waitForTimeout(800);
    });

    test('a list: hide one column and pin another in one update, reload: both stay', async ({
      page,
    }) => {
      await page.goto(`${applicationUrl}/accounting/journal-entries`);
      await page
        .locator('[data-slot=data-table] [data-slot=table-row]')
        .first()
        .waitFor({ timeout: 30_000 });
      await page.waitForTimeout(1000);
      const heads = () =>
        page
          .locator('[data-slot=data-table] [data-slot=table-head]')
          .allInnerTexts();
      const open = () =>
        page
          .locator('[data-slot=data-table] [aria-label="Cấu hình cột"]')
          .first()
          .click();
      await open();
      await page.getByRole('heading', { name: 'Cấu hình cột' }).waitFor();
      const items = page.locator('[role=dialog] li');
      const hidden = (await items.nth(3).innerText()).split('\n')[0]!.trim();
      await items.nth(3).getByRole('checkbox').first().uncheck();
      await items.nth(1).getByRole('checkbox').nth(1).check();
      await page.getByRole('button', { name: /Cập nhật/u }).click();
      await page.waitForTimeout(1200);
      expect(await heads()).not.toContain(hidden);
      await page.reload();
      await page
        .locator('[data-slot=data-table] [data-slot=table-row]')
        .first()
        .waitFor({ timeout: 30_000 });
      await page.waitForTimeout(1200);
      expect(await heads()).not.toContain(hidden);
      await expect(
        page.locator('[data-slot=data-table] [data-pinned=start-edge]').first(),
      ).toBeVisible();
      await open();
      await page.getByRole('button', { name: /Về mặc định/u }).click();
      await page.waitForTimeout(800);
      expect(await heads()).toContain(hidden);
    });
  });
}
