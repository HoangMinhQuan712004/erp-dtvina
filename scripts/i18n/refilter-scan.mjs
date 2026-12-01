// Re-applies the current noise filter to a saved scan, so scans made before a filter change can be compared.
// Usage: node scripts/i18n/refilter-scan.mjs <label> [limit]
import { readFileSync } from 'node:fs';
import { englishWordsOf } from './english-words.mjs';

const label = process.argv[2] ?? 'before';
const limit = Number(process.argv[3] ?? 80);
const j = JSON.parse(readFileSync(`/tmp/erp2-tiengviet/scan-${label}.json`, 'utf8'));
const cleaned = (t) =>
  t.replace(/\S+@\S+/g, ' ').replace(/\S*[\d_#/\\]\S*/g, ' ').replace(/\b[A-Z]{1,4}\b/g, ' ').replace(/https?:\S+/g, ' ');
const byText = new Map();
for (const f of j.findings) {
  const words = englishWordsOf(cleaned(f.text));
  if (!words.length) continue;
  const k = `${f.kind}|${f.text}`;
  const e = byText.get(k) ?? { ...f, words, routes: new Set() };
  e.routes.add(f.route);
  byText.set(k, e);
}
console.log(`pages ${j.visited.length}; distinct english texts ${byText.size}`);
for (const e of [...byText.values()].slice(0, limit))
  console.log(`${e.text.slice(0, 100)} | ${e.kind} | <${e.words.join(',')}> | ${[...e.routes][0]} +${e.routes.size - 1}`);
