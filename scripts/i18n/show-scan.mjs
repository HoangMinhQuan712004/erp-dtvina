// Prints a scan result: counts by word and the findings grouped by text.  node scripts/i18n/show-scan.mjs <label> [limit]
import { readFileSync } from 'node:fs';

const label = process.argv[2] ?? 'before';
const limit = Number(process.argv[3] ?? 80);
const j = JSON.parse(readFileSync(`/tmp/erp2-tiengviet/scan-${label}.json`, 'utf8'));
console.log(`pages ${j.visited.length}, findings ${j.findings.length}`);
const byText = new Map();
for (const f of j.findings) {
  const k = `${f.kind}|${f.text}`;
  const e = byText.get(k) ?? { ...f, routes: new Set() };
  e.routes.add(f.route);
  byText.set(k, e);
}
console.log(`distinct texts ${byText.size}`);
for (const e of [...byText.values()].slice(0, limit))
  console.log(`${e.text.slice(0, 90)} | ${e.kind} | <${e.words.join(',')}> | ${[...e.routes][0]} +${e.routes.size - 1}`);
