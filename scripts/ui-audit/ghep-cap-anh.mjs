// Puts two screenshots side by side (reference | build) into one image: node scripts/ui-audit/ghep-cap-anh.mjs <shotsDir> <outDir> <a:b,...> <tag:widths;...>
import { chromium } from '@playwright/test';
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';

const [dir, out, pairsArg, tagsArg] = process.argv.slice(2);
mkdirSync(out, { recursive: true });
const pairs = pairsArg.split(',').map((pair) => pair.split(':'));
const tags = tagsArg.split(';').map((item) => {
  const [tag, widths] = item.split('=');
  return [tag, widths.split('|').map(Number)];
});
const browser = await chromium.launch();
const page = await browser.newPage();
let made = 0;
for (const [tag, widths] of tags)
  for (const width of widths)
    for (const [a, b] of pairs) {
      const fa = `${dir}/${a}-${tag}-${width}.png`;
      const fb = `${dir}/${b}-${tag}-${width}.png`;
      if (!existsSync(fa) || !existsSync(fb)) continue;
      await page.setViewportSize({ width: width * 2 + 20, height: 100 });
      const html = `${out}/_ghep.html`;
      writeFileSync(
        html,
        `<body style="margin:0;background:#777;display:flex;gap:20px;align-items:flex-start"><img src="file://${fa}"><img src="file://${fb}"></body>`,
      );
      await page.goto(`file://${html}`);
      await page.waitForLoadState('load');
      await page.screenshot({ path: `${out}/${b}-vs-kho-${tag}-${width}.png`, fullPage: true });
      made += 1;
    }
await browser.close();
console.log(made);
