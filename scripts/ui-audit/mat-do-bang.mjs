// Prints the density table from a mat-do.json: node mat-do-bang.mjs <json> [width]
import { readFileSync } from 'node:fs';

const j = JSON.parse(readFileSync(process.argv[2], 'utf8'));
const w = process.argv[3] ?? '1440';
for (const [k, v] of Object.entries(j)) {
  if (!k.endsWith('@' + w)) continue;
  const tot = Object.values(v.sizes).reduce((a, b) => a + b, 0);
  const top = Object.entries(v.sizes)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 3)
    .map(([s, n]) => `${s}px:${Math.round((100 * n) / tot)}%`)
    .join(' ');
  const c = Object.entries(v.controls)
    .sort((a, b) => b[1] - a[1])
    .map(([h, n]) => `${h}x${n}`)
    .join(' ');
  console.log(
    `${k.padEnd(22)} body ${v.body} | chữ ${top} | cao ${c}${v.drawer ? ` | ngăn ${v.drawer.leftmost}px/${v.drawer.dialogWidth}` : ''}`,
  );
}
