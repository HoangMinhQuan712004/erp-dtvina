// The four pages of docs/design/thiet-lap-cong-ty.md at four widths, against `pnpm dev`:
// set -a; . /root/.config/erp2-e2e.env; set +a; flock /tmp/erp2-heavy.lock node storage/ui-workflow/thiet-lap-cong-ty/shots.mjs
import { chromium } from '@playwright/test';

export const BASE = 'http://127.0.0.1:13100/main';
export const OUT = new URL('.', import.meta.url).pathname;
const ORIGIN = new URL(BASE).origin;
export const errors = [];

export async function open(browser, width, height, path) {
  const context = await browser.newContext({
    viewport: { width, height },
    locale: 'vi-VN',
    ...(width < 1280 ? { hasTouch: true, isMobile: width < 768 } : {}),
  });
  const who = process.env.E2E_EMAIL;
  let reply = await context.request.post(`${BASE}/api/auth/sign-in/username`, {
    data: { username: who, password: process.env.E2E_PASSWORD },
    headers: { origin: ORIGIN },
  });
  if (!reply.ok())
    reply = await context.request.post(`${BASE}/api/auth/sign-in/email`, {
      data: { email: who, password: process.env.E2E_PASSWORD },
      headers: { origin: ORIGIN },
    });
  if (!reply.ok()) throw new Error(`sign-in ${reply.status()}`);
  const page = await context.newPage();
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(`${width} ${page.url()}: ${m.text()}`);
  });
  page.on('pageerror', (e) => errors.push(`${width}: ${e.message}`));
  await go(page, path);
  return { context, page };
}

export async function go(page, path) {
  await page.goto(`${BASE}${path}`, { timeout: 180000 });
  await page.waitForFunction(
    () =>
      document.querySelectorAll(
        'main input, main [role="combobox"], main [role="switch"]',
      ).length > 0,
    undefined,
    { timeout: 120000 },
  );
  await page.waitForTimeout(1500);
}

export const PAGES = [
  ['cong-ty', '/settings/accounting/company'],
  ['tai-khoan-mac-dinh', '/settings/accounting/default-accounts'],
  ['thiet-lap-ke-toan', '/settings/accounting/settings'],
  ['ban-hang', '/settings/general/selling'],
  ['mua-hang', '/settings/general/buying'],
];

if (process.argv[1] === new URL(import.meta.url).pathname) {
  const browser = await chromium.launch();
  const widths = (process.env.WIDTHS ?? '1440,1024,768,390').split(',').map(Number);
  for (const width of widths) {
    const height = width >= 1024 ? 900 : width === 768 ? 1024 : 844;
    const { context, page } = await open(browser, width, height, PAGES[0][1]);
    for (const [name, path] of PAGES) {
      await go(page, path);
      const size = await page.evaluate(() => {
        const box = document.querySelector('main > div');
        const wide = [...document.querySelectorAll('main *')]
          .filter((el) => el.getBoundingClientRect().right > innerWidth + 1)
          .slice(0, 3)
          .map((el) => `${el.tagName} ${el.getAttribute('data-slot') ?? ''} ${el.textContent.slice(0, 30)}`);
        return {
          side: document.documentElement.scrollWidth - innerWidth,
          boxSide: box.scrollWidth - box.clientWidth,
          tall: box.scrollHeight - box.clientHeight,
          wide,
        };
      });
      console.log(width, name, JSON.stringify(size));
      await page.screenshot({ path: `${OUT}${width}-${name}.png` });
      // The whole page in one picture: the window grows by what the page scrolls.
      if (size.tall > 40) {
        await page.setViewportSize({ width, height: Math.min(height + size.tall, 6000) });
        await page.waitForTimeout(600);
        await page.screenshot({ path: `${OUT}${width}-${name}-ca-trang.png` });
        await page.setViewportSize({ width, height });
      }
    }
    await context.close();
  }
  await browser.close();
  console.log('console errors:', errors.length);
  for (const line of errors.slice(0, 20)) console.log(line.slice(0, 300));
}
