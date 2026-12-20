// Puts the approved mock and the build side by side in one picture, mock at the left: for the review of a screen against its mock.
//   node scripts/ui-audit/ban-hang-cap-anh.mjs <out.png> <mock.png> <build.png> [label-mock] [label-build]
import { chromium } from '@playwright/test';
import { readFileSync } from 'node:fs';

const [out, mock, build, labelMock = 'Mock', labelBuild = 'Bản dựng'] = process.argv.slice(2);
if (!out || !mock || !build) throw new Error('usage: <out.png> <mock.png> <build.png> [label-mock] [label-build]');
const uri = (file) => `data:image/png;base64,${readFileSync(file).toString('base64')}`;
const html = `<body style="margin:0;background:#fff;font:600 16px system-ui;display:flex;gap:16px;padding:12px;align-items:flex-start">
<figure style="margin:0"><figcaption style="padding:4px 0 8px">${labelMock}</figcaption><img style="border:1px solid #ccc;max-width:none" src="${uri(mock)}"></figure>
<figure style="margin:0"><figcaption style="padding:4px 0 8px">${labelBuild}</figcaption><img style="border:1px solid #ccc;max-width:none" src="${uri(build)}"></figure></body>`;
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 800, height: 600 } });
await page.setContent(html);
await page.waitForFunction(() => [...document.images].every((image) => image.complete));
await page.screenshot({ path: out, fullPage: true });
await browser.close();
