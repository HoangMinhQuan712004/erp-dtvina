// Screenshots of Quy trình duyệt and the common frame (docs/design/lam-lai-5-module.md): one browser, one screen at a time.
// Usage: set -a; . /root/.config/erp2-e2e.env; set +a; node scripts/ui-audit/process-shots.mjs <outDir> <step> [widths] [themes]
//   step: see STEPS   widths: 1440,1024,768,390   themes: light,dark
import { chromium } from '@playwright/test';
import { mkdirSync } from 'node:fs';
import { createApi } from './api.mjs';

const BASE = process.env.APP_BASE ?? 'http://127.0.0.1:13100/main';
const out = process.argv[2];
const step = process.argv[3];
const widths = (process.argv[4] ?? '1440,1024,768,390').split(',').map(Number);
const themes = (process.argv[5] ?? 'light,dark').split(',');
mkdirSync(out, { recursive: true });
const api = createApi(BASE);
await api.signIn();
const heights = { 1440: 900, 1024: 768, 768: 1024, 390: 844 };

const TYPE = process.env.PROCESS_TYPE ?? 'purchaseInvoice';

/** Each step: the address, an optional script of clicks, and a file name. */
const STEPS = {
  list: { path: '/settings/process/definitions' },
  type: { path: `/settings/process/definitions/${TYPE}` },
  'type-diagram': {
    path: `/settings/process/definitions/${TYPE}`,
    act: async (page) => {
      await page
        .getByText('Sơ đồ trạng thái')
        .first()
        .evaluate((el) => {
          let node = el;
          while (
            node &&
            !(
              node.scrollHeight > node.clientHeight + 20 &&
              getComputedStyle(node).overflowY !== 'visible'
            )
          )
            node = node.parentElement;
          if (node) node.scrollTop = node.scrollHeight;
        });
    },
  },
  'add-step': {
    path: `/settings/process/definitions/${TYPE}`,
    act: async (page) => {
      await page.getByLabel('Thêm bước ở đây').first().click();
    },
  },
  'add-step-when': {
    path: `/settings/process/definitions/${TYPE}`,
    act: async (page) => {
      await page.getByLabel('Thêm bước ở đây').first().click();
      await page.getByText('Khi…', { exact: true }).click();
      await page.waitForTimeout(800);
    },
  },
  'add-step-role': {
    path: `/settings/process/definitions/${TYPE}`,
    act: async (page) => {
      await page.getByLabel('Thêm bước ở đây').first().click();
      await page.getByRole('combobox', { name: 'Người duyệt' }).click();
      await page.getByRole('option', { name: /Người giữ vai trò/ }).click();
      await page.waitForTimeout(600);
      const list = page.getByRole('combobox', { name: 'Vai trò' });
      if (await list.count()) {
        await list.first().click();
        await page.getByRole('option').first().click();
      }
      await page.waitForTimeout(600);
    },
  },
  'step-menu': {
    path: `/settings/process/definitions/${TYPE}`,
    act: async (page) => {
      await page.locator('ol[aria-label] button[title]').first().click();
      await page.waitForTimeout(500);
    },
  },
  'edit-step': {
    path: `/settings/process/definitions/${TYPE}`,
    act: async (page) => {
      await page.locator('ol[aria-label] button[title]').first().click();
      await page
        .getByRole('menuitem', { name: /Sửa|Chỉnh/ })
        .first()
        .click();
      await page.waitForTimeout(1500);
      await page.getByTitle('Tên bước').click();
      await page.waitForTimeout(400);
    },
  },
  case: {
    path: `/settings/process/definitions/${TYPE}`,
    act: async (page) => {
      await page.getByText('Thêm trường hợp').first().click();
    },
  },
  parameters: {
    path: `/settings/process/definitions/${TYPE}`,
    act: async (page) => {
      await page.getByText('Tham số', { exact: true }).first().click();
    },
  },
  delegations: { path: '/settings/process/delegations' },
  'delegation-new': {
    path: '/settings/process/delegations',
    act: async (page) => {
      await page
        .getByText(/uỷ quyền hộ/i)
        .first()
        .click();
    },
  },
  runs: { path: '/settings/process/runs' },
  'print-templates': { path: '/settings/print/templates' },
  'ai-home': { path: '/settings/agents' },
};

const spec = STEPS[step];
if (!spec) throw new Error(`step? ${Object.keys(STEPS).join(' ')}`);
const browser = await chromium.launch();
for (const width of widths) {
  for (const theme of themes) {
    const ctx = await browser.newContext({
      viewport: { width, height: heights[width] ?? 900 },
      hasTouch: width < 1000,
      isMobile: width < 500,
    });
    // The session cookie is `__Secure-` prefixed: it must be sent as Secure, which Chrome allows on 127.0.0.1.
    await ctx.addCookies(
      api.cookies().map(({ name, value }) => ({
        name,
        value,
        domain: new URL(BASE).hostname,
        path: '/',
        secure: true,
        httpOnly: true,
      })),
    );
    const page = await ctx.newPage();
    // Anything the browser complains about while a screen is shown is printed: a screen with a console error is not done.
    page.on('console', (m) => {
      if (m.type() === 'error')
        console.log(`CONSOLE ERROR [${step} ${width}]`, m.text());
    });
    page.on('pageerror', (e) =>
      console.log(`PAGE ERROR [${step} ${width}]`, e.message),
    );
    page.on('response', (r) => {
      if (r.status() >= 400)
        console.log(`HTTP ${r.status()} [${step} ${width}]`, r.url());
    });
    await page
      .goto(BASE + spec.path, { waitUntil: 'networkidle' })
      .catch(() => {});
    await page.waitForTimeout(Number(process.env.SHOT_WAIT ?? 1500));
    if (theme === 'dark')
      await page.evaluate(() => document.documentElement.classList.add('dark'));
    if (spec.act) {
      await spec.act(page);
      await page.waitForTimeout(1200);
    }
    await page.screenshot({
      path: `${out}/process-${step}-${width}${theme === 'dark' ? '-dark' : ''}.png`,
    });
    await ctx.close();
  }
}
await browser.close();
