// Puts the mock and the build side by side for the three return screens: mock | build, one image per state and width.
//   node scripts/ui-audit/ban-hang-dot4-ghep.mjs <shotsDir> <outDir>
// The mock named `-kt` is the one with Kế toán on, which is the build's `bat`; the mock without `-kt` is the build's `tat`.
import { chromium } from '@playwright/test';
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';

const [dir, out] = process.argv.slice(2);
const MOCKS = '/root/jobs/erp2/storage/ui-workflow/ban-hang/mau';
mkdirSync(out, { recursive: true });
const screens = ['phieu-giao-phieu-tra', 'phieu-giao-da-tra', 'hoa-don-hoa-don-tra'];
// The mocks exist at four widths; 1165 compares with 1440 and 1140 with 1024.
const mockWidth = { 1440: 1440, 1165: 1440, 1140: 1024, 1024: 1024, 768: 768, 390: 390 };
const browser = await chromium.launch();
const page = await browser.newPage();
const made = [];
for (const [tag, kt] of [['bat', '-kt'], ['tat', '']])
  for (const width of Object.keys(mockWidth).map(Number))
    for (const name of screens) {
      const mock = `${MOCKS}/${name}${kt}-${mockWidth[width]}.png`;
      const build = `${dir}/${name}-${tag}-${width}.png`;
      if (!existsSync(mock) || !existsSync(build)) continue;
      await page.setViewportSize({ width: mockWidth[width] + width + 20, height: 100 });
      const html = `${out}/_ghep.html`;
      writeFileSync(
        html,
        `<body style="margin:0;background:#777;display:flex;gap:20px;align-items:flex-start"><img src="file://${mock}"><img src="file://${build}"></body>`,
      );
      await page.goto(`file://${html}`);
      await page.waitForLoadState('load');
      const file = `${out}/${name}-${tag}-${width}.png`;
      await page.screenshot({ path: file, fullPage: true });
      made.push(file);
    }
await browser.close();
console.log(made.length);
