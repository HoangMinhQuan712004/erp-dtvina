// Puts the v3 mockup (left) beside the built Inbox (right) in one image: node compose.mjs <mockup.png> <built.png> <out.png> <width> <height>
import fs from 'node:fs';
import { chromium } from '@playwright/test';
const [mock, built, out, w, h] = process.argv.slice(2);
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: Number(w) * 2 + 24, height: Number(h) + 40 } });
const html = `<body style="margin:0;background:#888;display:flex;gap:24px;font:14px sans-serif;color:#fff"><div><div style="height:40px;line-height:40px;padding-left:8px">Bản phác v3</div><img src="file://${mock}" width="${w}"></div><div><div style="height:40px;line-height:40px;padding-left:8px">Bản làm trên dev</div><img src="file://${built}" width="${w}"></div></body>`;
const file = out.replace(/\.png$/, '.html');
fs.writeFileSync(file, html);
await page.goto(`file://${file}`);
await page.waitForLoadState('load');
await page.screenshot({ path: out });
fs.unlinkSync(file);
await browser.close();
