// In các nút, ô nhập, link trong <main> của vài trang (để viết script đo thao tác). BASE=... node scripts/perf/explore-page.mjs /a /b
import fs from 'node:fs';
import { chromium } from '@playwright/test';
import YAML from 'yaml';

const BASE = process.env.BASE ?? 'http://127.0.0.1:13200/main';
const admin = YAML.parse(fs.readFileSync('config.yml', 'utf8')).users.initialAdmin;
const b = await chromium.launch();
try {
  const c = await b.newContext({ viewport: { width: 1440, height: 900 }, locale: 'vi-VN' });
  const p = await c.newPage();
  await p.goto(`${BASE}/login`);
  await p.locator('input[name=identifier]').fill(admin.username);
  await p.locator('input[name=password]').fill(admin.password);
  await p.locator('button[type=submit]').click();
  await p.waitForURL((u) => !u.pathname.endsWith('/login'));
  for (const path of process.argv.slice(2)) {
    await p.goto(BASE + path);
    await p.waitForLoadState('networkidle');
    await p.waitForTimeout(800);
    console.log('==', path, await p.title());
    console.log(
      await p.evaluate(() =>
        [...document.querySelectorAll('main button, main input, main [role=combobox], main a, main th')]
          .slice(0, Number(70))
          .map((e) => `${e.tagName}${e.getAttribute('role') ? `[${e.getAttribute('role')}]` : ''} ${(e.getAttribute('href') || e.getAttribute('aria-label') || e.getAttribute('name') || e.getAttribute('placeholder') || e.textContent || '').trim().slice(0, 40)}`)
          .join('\n'),
      ),
    );
  }
} finally {
  await b.close();
}
