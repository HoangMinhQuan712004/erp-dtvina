// Hover thật vẫn mở menu: chuột di chuyển tới avatar.
import fs from 'node:fs';
import { chromium } from '@playwright/test';
const env = Object.fromEntries(fs.readFileSync('/root/.config/erp2-e2e.env', 'utf8').split('\n').filter((l) => l.includes('=')).map((l) => [l.slice(0, l.indexOf('=')), l.slice(l.indexOf('=') + 1).replace(/^["']|["']$/g, '')]));
const base = env.APP_URL ?? 'http://127.0.0.1:13100/main';
const browser = await chromium.launch();
try {
  const page = await (await browser.newContext({ locale: 'vi-VN', viewport: { width: 1440, height: 900 } })).newPage();
  await page.goto(`${base}/login`);
  await page.locator('input[name=identifier]').fill(env.E2E_EMAIL);
  await page.locator('input[name=password]').fill(env.E2E_PASSWORD);
  await page.locator('button[type=submit]').click();
  await page.waitForURL((u) => !u.pathname.endsWith('/login'), { timeout: 90000 });
  await page.goto(`${base}/inbox?tab=all`);
  await page.locator('[data-inbox-row]').first().waitFor({ timeout: 60000 });
  await page.waitForTimeout(1500);
  await page.mouse.move(700, 400);
  await page.mouse.move(1408, 24, { steps: 12 });
  await page.waitForTimeout(700);
  console.log('hover thật (12 bước): menu =', await page.locator('[role=menu]').count());
  await page.mouse.move(700, 600, { steps: 8 }); await page.keyboard.press('Escape'); await page.waitForTimeout(500);
  console.log('sau khi rời + Esc: menu =', await page.locator('[role=menu]').count());
  await page.mouse.move(700, 400);
  await page.waitForTimeout(600); await page.mouse.move(1408, 24); // nhảy một phát từ trạng thái nghỉ
  await page.waitForTimeout(700);
  console.log('hover nhảy 1 phát: menu =', await page.locator('[role=menu]').count());
  await page.mouse.move(700, 600, { steps: 8 }); await page.keyboard.press('Escape'); await page.waitForTimeout(500);
  await page.locator('[aria-label="Mở trình đơn tài khoản"]').click();
  await page.waitForTimeout(500);
  console.log('nhấp avatar: menu =', await page.locator('[role=menu]').count());
} finally { await browser.close(); }
