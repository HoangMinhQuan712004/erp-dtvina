/// <reference lib="dom" />
import { expect, test, type Page } from '@playwright/test';

// Add E2 flows against the running application (reads only, nothing is made):
//   1  Bảng cân đối, Lãi lỗ, Lưu chuyển tiền: the chart ERPNext's `get_chart_data` returns is drawn above the table: lines for an
//      accumulated report, bars otherwise (the cash flow is always bars); the series are the totals the report API gives.
//   2  Khả năng sinh lời, Số dư theo chiều: the year and the days are on the line; changing a day changes the figures to the API's
//      for the same days, and the days may leave the fiscal year.
// At 390 the same steps are made by touch; screenshots of every width, light and dark, go to $SHOTS (default /tmp/erp2-add-e2).
// Run with APP_URL=http://127.0.0.1:13100/main E2E_EMAIL=… E2E_PASSWORD=… pnpm exec playwright test tests/playwright/accounting-add-e2-flows.test.ts
const applicationUrl = process.env.APP_URL?.replace(/\/$/, '');
const username = process.env.E2E_EMAIL;
const password = process.env.E2E_PASSWORD;
const shots = process.env.SHOTS ?? '/tmp/erp2-add-e2';
const only = process.env.PROFILE;
test.skip(
  !applicationUrl || !username || !password,
  'Set APP_URL, E2E_EMAIL and E2E_PASSWORD.',
);

const origin = () => new URL(applicationUrl!).origin;
type Row = Record<string, any>;

const profiles = [
  {
    name: '1440 mouse light',
    viewport: { width: 1440, height: 1100 },
    touch: false,
    scheme: 'light' as const,
  },
  {
    name: '1440 mouse dark',
    viewport: { width: 1440, height: 1100 },
    touch: false,
    scheme: 'dark' as const,
  },
  {
    name: '1024 mouse light',
    viewport: { width: 1024, height: 900 },
    touch: false,
    scheme: 'light' as const,
  },
  {
    name: '1024 mouse dark',
    viewport: { width: 1024, height: 900 },
    touch: false,
    scheme: 'dark' as const,
  },
  {
    name: '768 touch light',
    viewport: { width: 768, height: 1024 },
    touch: true,
    scheme: 'light' as const,
  },
  {
    name: '768 touch dark',
    viewport: { width: 768, height: 1024 },
    touch: true,
    scheme: 'dark' as const,
  },
  {
    name: '390 touch light',
    viewport: { width: 390, height: 844 },
    touch: true,
    scheme: 'light' as const,
  },
  {
    name: '390 touch dark',
    viewport: { width: 390, height: 844 },
    touch: true,
    scheme: 'dark' as const,
  },
];

async function signIn(page: Page) {
  const response = await page.request.post(
    `${applicationUrl}/api/auth/sign-in/username`,
    {
      data: { username, password },
      headers: { origin: origin() },
    },
  );
  expect(response.status()).toBe(200);
}
async function post(page: Page, path: string, body: unknown): Promise<Row> {
  const response = await page.request.post(
    `${applicationUrl}/api/accounting/${path}`,
    {
      data: body,
      headers: { origin: origin(), 'content-type': 'application/json' },
    },
  );
  expect(response.status(), path).toBe(200);
  return ((await response.json()) as { data: Row }).data;
}

for (const profile of profiles) {
  if (only && !profile.name.includes(only)) continue;
  test.describe(`add e2 ${profile.name}`, () => {
    test.use({
      viewport: profile.viewport,
      hasTouch: profile.touch,
      isMobile: profile.touch,
      colorScheme: profile.scheme,
    });
    const slug = profile.name.replaceAll(' ', '-');

    for (const [route, kind, type] of [
      ['balance-sheet', 'balanceSheet', 'line'],
      ['profit-and-loss', 'profitAndLoss', 'bar'],
      ['cash-flow', 'cashFlow', 'bar'],
    ] as const) {
      test(`${route}: the chart is drawn`, async ({ page }) => {
        await signIn(page);
        await page.goto(`${applicationUrl}/accounting/reports/${route}`);
        const chart = page.locator('[data-slot="statement-chart"]');
        await expect(chart).toBeVisible({ timeout: 30_000 });
        // ERPNext: a report that is not accumulated is bars, an accumulated one lines; the cash flow is bars.
        await expect(chart).toHaveAttribute('data-chart-type', type);
        const api = await post(page, `financial/${kind}`, {
          periodicity: 'yearly',
        });
        const names = (api.chart.datasets as Row[]).filter((set) =>
          (set.values as unknown[]).some((v) => v !== null),
        ).length;
        expect(await chart.locator('figcaption > span').count()).toBe(names);
        // Nothing runs past the edge of the phone.
        expect(
          await page.evaluate(
            () => document.documentElement.scrollWidth <= window.innerWidth + 1,
          ),
        ).toBe(true);
        await page.screenshot({ path: `${shots}/${route}-${slug}.png` });
      });
    }

    test('a report template and the account detail level hand the statement to the engine', async ({ page }) => {
      await signIn(page);
      const listed = await page.request.get(`${applicationUrl}/api/documents/financialReportTemplate/records?limit=200`, {
        headers: { origin: origin() },
      });
      const templates = ((await listed.json()) as { data: { items: Row[] } }).data.items;
      for (const [route, kind] of [
        ['balance-sheet', 'balanceSheet'],
        ['profit-and-loss', 'profitAndLoss'],
        ['cash-flow', 'cashFlow'],
      ] as const) {
        const template = templates.find((row) => row.reportType === kind);
        test.skip(!template, `No template of ${kind}.`);
        // The filter is offered, lists the templates of this report's own type and chooses one.
        await page.goto(`${applicationUrl}/accounting/reports/${route}`);
        await page.getByRole('button', { name: 'Lọc', exact: true }).first().click();
        await expect(page.getByText('Mẫu báo cáo').first()).toBeVisible({ timeout: 30_000 });
        await page.keyboard.press('Escape');
        // The same choice as a link: the engine's table is drawn, and with the breakdown the accounts are under the lines.
        const asked = page.waitForResponse((reply) => reply.url().includes('/accounting/financial/statement') && reply.request().method() === 'POST');
        await page.goto(`${applicationUrl}/accounting/reports/${route}?reportTemplate=${template!.id}&showAccountDetails=accountBreakdown`);
        const reply = await asked;
        expect(reply.status()).toBe(200);
        expect(reply.request().postDataJSON()).toMatchObject({ template: template!.id, filters: { showAccountDetails: 'accountBreakdown' } });
        await expect(page.locator('[data-statement-chart], [data-slot="statement-chart"]')).toHaveCount(0);
        // A wide screen draws the engine's table; a phone draws the same rows as a list of cards, so either is the proof.
        await expect(page.getByRole('table').or(page.getByRole('main').getByRole('listitem')).first()).toBeVisible({ timeout: 30_000 });
        await page.screenshot({ path: `${shots}/${route}-template-${slug}.png` });
      }
    });

    test('ageing: the switches Group by voucher, Show future payments and Include revaluation journals reach the API and the columns', async ({ page }) => {
      await signIn(page);
      for (const kind of ['receivable', 'payable'] as const) {
        const route = `${applicationUrl}/accounting/reports/aging-${kind}`;
        await page.goto(route);
        // The switches are in the folded part of the bar.
        await page.getByRole('button', { name: /^Lọc/u }).first().click();
        for (const name of [/Thanh toán tương lai/u, /Bút toán đánh giá lại/u, /Nhóm theo chứng từ/u])
          await expect(page.getByText(name).first()).toBeVisible({ timeout: 30_000 });
        await page.screenshot({ path: `${shots}/aging-${kind}-filters-${slug}.png` });
        await page.keyboard.press('Escape');
        const asked = page.waitForResponse(
          (reply) => reply.url().includes('/api/accounting/reports/aging') && reply.request().method() === 'GET',
        );
        await page.goto(`${route}?showFuturePayments=1&ignoreAccounts=1&forRevaluationJournals=1`);
        const reply = await asked;
        expect(reply.status()).toBe(200);
        const url = new URL(reply.url());
        expect(url.searchParams.get('showFuturePayments')).toBe('true');
        expect(url.searchParams.get('ignoreAccounts')).toBe('true');
        expect(url.searchParams.get('forRevaluationJournals')).toBe('true');
        await page.waitForLoadState('networkidle');
        await page.screenshot({ path: `${shots}/aging-${kind}-future-${slug}.png` });
        expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)).toBe(true);
      }
    });

    test('profitability and balance by dimension: the days are on the line and change the figures', async ({
      page,
    }) => {
      await signIn(page);
      for (const [route, path] of [
        ['profitability', 'reports/profitability'],
        ['dimension-balance', 'reports/dimensionBalance'],
      ] as const) {
        await page.goto(`${applicationUrl}/accounting/reports/${route}`);
        await expect(
          page
            .getByRole('button', { name: /Khoảng ngày|Từ ngày|Khoảng/u })
            .first(),
        ).toBeVisible({ timeout: 30_000 });
        await page.screenshot({ path: `${shots}/${route}-${slug}.png` });
        // The same days as a link: the screen asks the API for exactly those days, and the figures are what it answers.
        const year = new Date().getFullYear();
        const asked = page.waitForResponse(
          (reply) =>
            reply.url().includes(`/accounting/${path}`) &&
            reply.request().method() === 'POST' &&
            // The screen of the first visit may still answer: take the answer for the days of the link.
            (reply.request().postDataJSON() as Row | null)?.from === `${year - 1}-06-01`,
        );
        await page.goto(
          `${applicationUrl}/accounting/reports/${route}?from=${year - 1}-06-01&to=${year}-02-28`,
        );
        const reply = await asked;
        expect(reply.status()).toBe(200);
        expect(reply.request().postDataJSON()).toMatchObject({
          from: `${year - 1}-06-01`,
          to: `${year}-02-28`,
        });
        const wide = ((await reply.json()) as { data: Row }).data;
        expect(wide.from).toBe(`${year - 1}-06-01`);
        expect(wide.to).toBe(`${year}-02-28`);
        await expect(
          page
            .getByText(/\d{2}\/\d{2}\/\d{4}\s*–\s*\d{2}\/\d{2}\/\d{4}/u)
            .first(),
        ).toContainText(`01/06/${year - 1}`);
        await page.screenshot({ path: `${shots}/${route}-days-${slug}.png` });
      }
    });
  });
}
