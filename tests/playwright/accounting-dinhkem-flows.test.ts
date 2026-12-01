/// <reference lib="dom" />
import { readFileSync } from 'node:fs';

import { expect, test, type Page } from '@playwright/test';

// Email báo cáo tự động with an attached file: the four formats are made, listed in System settings, and "Tải xuống" gives the file
// the email carries (Excel, CSV, PDF, HTML). "Gửi ngay" is NOT pressed: the dev mailer is a real SMTP relay; the sending itself,
// with the files received, is in tests/server/accounting-auto-email-attachments.test.ts (a mail server of the test process).
// Data made here is marked [e2e] and removed after. Screenshots of every width, light and dark, go to $SHOTS.
// Run with APP_URL=http://127.0.0.1:13100/main E2E_EMAIL=… E2E_PASSWORD=…
const applicationUrl = process.env.APP_URL?.replace(/\/$/, '');
const username = process.env.E2E_EMAIL;
const password = process.env.E2E_PASSWORD;
const shots = process.env.SHOTS ?? '/tmp/erp2-dinhkem';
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
const FORMATS = ['xlsx', 'csv', 'pdf', 'html'] as const;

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

const made: string[] = [];
test.describe.configure({ mode: 'serial' });
test.afterAll(async ({ browser }) => {
  const page = await browser.newPage();
  await signIn(page);
  for (const id of made)
    await page.request.delete(`${applicationUrl}/api/accounting/autoEmailReports/${id}`, {
      headers: writeHeaders(),
    });
  await page.close();
});

for (const profile of profiles) {
  if (only && !profile.name.includes(only)) continue;
  test.describe(`dinhkem ${profile.name}`, () => {
    test.use({
      viewport: profile.viewport,
      hasTouch: profile.touch,
      isMobile: profile.touch,
      colorScheme: profile.scheme,
    });
    const slug = profile.name.replaceAll(' ', '-');

    test('the four formats are listed and "Tải xuống" gives each file', async ({ page }) => {
      test.setTimeout(240_000);
      await signIn(page);
      const names: string[] = [];
      const ids: string[] = [];
      try {
      for (const format of FORMATS) {
        const name = `[e2e] dinhkem ${slug} ${format}`;
        const response = await page.request.post(`${applicationUrl}/api/accounting/autoEmailReports`, {
          data: {
            report: 'trialBalance',
            emailTo: 'nguoi-nhan@example.test',
            format,
            sendIfData: false,
            reportTitle: name,
          },
          headers: writeHeaders(),
        });
        expect(response.status()).toBe(200);
        const id = ((await response.json()) as Row).data.id as string;
        made.push(id);
        ids.push(id);
        names.push(name);
      }
      await page.goto(`${applicationUrl}/settings/accounting/auto-email`);
      for (const name of names)
        await page.locator('[data-slot="auto-email-row"]', { hasText: name }).waitFor({ timeout: 30_000 });
      await page.screenshot({ path: `${shots}/list-${slug}.png`, fullPage: true });
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1),
      ).toBe(true);
      for (const [index, format] of FORMATS.entries()) {
        const row = page.locator('[data-slot="auto-email-row"]', { hasText: names[index]! });
        const [file] = await Promise.all([
          page.waitForEvent('download', { timeout: 120_000 }),
          row.locator('[data-slot="auto-email-download"]').click(),
        ]);
        expect(file.suggestedFilename()).toBe(`${names[index]}.${format}`);
        const bytes = readFileSync(await file.path());
        expect(bytes.byteLength, format).toBeGreaterThan(100);
        if (format === 'xlsx') expect(bytes.subarray(0, 2).toString()).toBe('PK');
        if (format === 'pdf') expect(bytes.subarray(0, 4).toString()).toBe('%PDF');
        if (format === 'html') expect(bytes.toString('utf8')).toContain('<table');
      }
      } finally {
        // At most 20 emailed reports a person may keep switched on: remove these at once.
        for (const id of ids)
          await page.request.delete(`${applicationUrl}/api/accounting/autoEmailReports/${id}`, {
            headers: writeHeaders(),
          });
      }
    });
  });
}
