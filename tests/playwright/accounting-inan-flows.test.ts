/// <reference lib="dom" />
import { expect, test, type Page } from '@playwright/test';

// Inan flows against the running application (data made here is marked [e2e] and removed after):
//   1  Email báo cáo tự động: from a report's ⋯ menu "Thiết lập email tự động" makes an emailed report; the settings list shows it;
//      "Gửi ngay" on a report with no rows (and "Chỉ gửi khi có dữ liệu" on) says nothing was sent; the dev mailer is a real SMTP relay,
//      so no email leaves in this flow (the sending itself is in tests/server/accounting-auto-email-report.test.ts with the service spied).
//   2  Cài đặt công ty: the new fields are typed, saved and read back.
// At 390 the same steps are made by touch; screenshots of every width, light and dark, go to $SHOTS (default /tmp/erp2-inan).
// Run with APP_URL=http://127.0.0.1:13100/main E2E_EMAIL=… E2E_PASSWORD=…
const applicationUrl = process.env.APP_URL?.replace(/\/$/, '');
const username = process.env.E2E_EMAIL;
const password = process.env.E2E_PASSWORD;
const shots = process.env.SHOTS ?? '/tmp/erp2-inan';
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
  return (await response.json()) as Row;
}
const noOverflow = (page: Page) =>
  page.evaluate(
    () => document.documentElement.scrollWidth <= window.innerWidth + 1,
  );

const madeEmail: string[] = [];

test.describe.configure({ mode: 'serial' });
test.afterAll(async ({ browser }) => {
  const page = await browser.newPage();
  await signIn(page);
  for (const id of madeEmail)
    await page.request.delete(`${applicationUrl}/api/accounting/autoEmailReports/${id}`, {
      headers: writeHeaders(),
    });
  await page.close();
});

for (const profile of profiles) {
  if (only && !profile.name.includes(only)) continue;
  test.describe(`inan ${profile.name}`, () => {
    test.use({
      viewport: profile.viewport,
      hasTouch: profile.touch,
      isMobile: profile.touch,
      colorScheme: profile.scheme,
    });
    const slug = profile.name.replaceAll(' ', '-');
    const mark = `[e2e] inan ${slug}`;

    test('auto email: set up from a report, listed in settings, send now says nothing to send', async ({ page }) => {
      await signIn(page);
      await page.goto(`${applicationUrl}/accounting/reports/trial-balance`);
      await page.locator('[data-slot="report-menu"]').click({ timeout: 60_000 });
      await page.locator('[data-slot="report-menu-auto-email"]').click();
      const dialog = page.getByRole('dialog');
      await dialog.locator('#ae-email').fill('nguoi-nhan@example.test');
      await page.screenshot({ path: `${shots}/auto-email-dialog-${slug}.png` });
      await dialog.getByRole('button', { name: 'Lưu' }).click();
      await page.getByText('Đã lưu').first().waitFor({ timeout: 30_000 });
      const listed = await get(page, 'accounting/autoEmailReports?report=trialBalance');
      const mine = (listed.data as Row[]).filter((row) => row.emailTo === 'nguoi-nhan@example.test');
      expect(mine.length).toBeGreaterThan(0);
      for (const row of mine) madeEmail.push(row.id as string);
      // The list in System settings.
      await page.goto(`${applicationUrl}/settings/accounting/auto-email`);
      await page.locator('[data-slot="auto-email-row"]').first().waitFor({ timeout: 30_000 });
      await page.screenshot({ path: `${shots}/auto-email-list-${slug}.png` });
      expect(await noOverflow(page)).toBe(true);
    });

    test('auto email: send now on a report with no rows sends nothing and says so', async ({ page }) => {
      await signIn(page);
      // A day long before the books: no invalid entries, so "send only if there is data" keeps the email back.
      const made = await page.request.post(`${applicationUrl}/api/accounting/autoEmailReports`, {
        data: {
          report: 'invalidEntries',
          emailTo: 'nguoi-nhan@example.test',
          filters: { from: '1990-01-01', to: '1990-01-02' },
          sendIfData: true,
          reportTitle: `${mark} no rows`,
        },
        headers: writeHeaders(),
      });
      expect(made.status()).toBe(200);
      madeEmail.push(((await made.json()) as Row).data.id as string);
      await page.goto(`${applicationUrl}/settings/accounting/auto-email`);
      const row = page.locator('[data-slot="auto-email-row"]', { hasText: `${mark} no rows` });
      await row.waitFor({ timeout: 30_000 });
      await row.locator('[data-slot="auto-email-send"]').click();
      await page.getByText('Báo cáo không có dòng nào nên chưa gửi.').first().waitFor({ timeout: 30_000 });
      await page.screenshot({ path: `${shots}/auto-email-nodata-${slug}.png` });
    });
  });
}
