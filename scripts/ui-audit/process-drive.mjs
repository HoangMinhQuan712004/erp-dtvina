// Drives Quy trình duyệt as a person would (docs/design/lam-lai-5-module.md) on one document type and takes a picture at
// each step. It writes to the dev database (steps, a case): run it on the dev server only.
// Usage: set -a; . /root/.config/erp2-e2e.env; set +a; node scripts/ui-audit/process-drive.mjs <outDir> [width]
import { chromium } from '@playwright/test';
import { mkdirSync } from 'node:fs';
import { createApi } from './api.mjs';

const BASE = process.env.APP_BASE ?? 'http://127.0.0.1:13100/main';
const out = process.argv[2];
const width = Number(process.argv[3] ?? 1440);
const TYPE = process.env.PROCESS_TYPE ?? 'purchaseInvoice';
mkdirSync(out, { recursive: true });
const api = createApi(BASE);
await api.signIn();
const browser = await chromium.launch();
const ctx = await browser.newContext({
  viewport: { width, height: width === 390 ? 844 : 900 },
  hasTouch: width < 1000,
  isMobile: width < 500,
});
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
const shot = async (name) => {
  await page.waitForTimeout(900);
  await page.screenshot({ path: `${out}/process-${name}-${width}.png` });
};
const pick = async (label, option) => {
  await page.getByLabel(label, { exact: true }).first().click();
  await page.getByRole('option', { name: option }).first().click();
};
await page.goto(`${BASE}/settings/process/definitions/${TYPE}`, {
  waitUntil: 'networkidle',
});
await page.waitForTimeout(1500);
// 1. a first step: the default "Trưởng đơn vị của người lập".
await page.getByLabel('Thêm bước ở đây').first().click();
await page.waitForTimeout(800);
await page.getByRole('button', { name: 'Thêm bước' }).click();
await page.waitForTimeout(1500);
await shot('flows-one-step');
// 2. an empty "Người giữ vai trò…" step with the error shown.
await page.getByLabel('Thêm bước ở đây').last().click();
await page.waitForTimeout(800);
await pick('Người duyệt', 'Người giữ vai trò…');
await shot('add-step-role');
await page.getByRole('button', { name: 'Thêm bước' }).click();
await shot('add-step-error');
await page.getByLabel('Vai trò', { exact: true }).first().click();
await shot('add-step-role-open');
await page.getByRole('option').first().click();
await shot('add-step-role-filled');
await page.getByRole('button', { name: 'Thêm bước' }).click();
await page.waitForTimeout(1500);
// 3. a case.
await page.getByText('Thêm trường hợp').first().click();
await page.waitForTimeout(1000);
await shot('case-empty');
const value = page.getByRole('textbox').last();
await value.fill('500000000').catch(() => undefined);
await shot('case-filled');
await page.getByRole('button', { name: 'Thêm', exact: true }).click();
await page.waitForTimeout(1800);
await shot('flows-two-rows');
await browser.close();
