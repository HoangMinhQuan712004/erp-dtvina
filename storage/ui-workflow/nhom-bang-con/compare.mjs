// Puts the owner's picture of the rail's flyout beside the new panel of a group's row: so-voi-anh-1.png.
// Usage: node storage/ui-workflow/nhom-bang-con/compare.mjs <owner's picture>
import { readFileSync } from 'node:fs';
import { chromium } from '@playwright/test';

const OUT = new URL('.', import.meta.url).pathname;
const picture = (path) =>
  `data:image/png;base64,${readFileSync(path).toString('base64')}`;
const side = (title, path) =>
  `<figure style="margin:0"><figcaption style="font:600 18px sans-serif;padding:0 0 8px">${title}</figcaption><img src="${picture(path)}" style="display:block;height:900px"></figure>`;

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 800, height: 600 } });
await page.setContent(
  `<body style="margin:0;background:#fff"><div id="both" style="display:inline-flex;gap:24px;padding:12px">${side('Ảnh 1 của chủ: bảng con trên thanh', process.argv[2])}${side('Mới: rê vào dòng nhóm “Thiết lập”', `${OUT}1440-light-so-tai-chinh.png`)}</div></body>`,
);
await page.locator('#both').screenshot({ path: `${OUT}so-voi-anh-1.png` });
await browser.close();
