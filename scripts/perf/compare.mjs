// Compares two measure-api.mjs result files: p50/p95 and SQL count before -> after, rows slower than 25 ms only.
//   node scripts/perf/compare.mjs before.json after.json
import fs from 'node:fs';

const [before, after] = process.argv.slice(2).map((file) => JSON.parse(fs.readFileSync(file, 'utf8')));
const byLabel = new Map(after.map((row) => [row.label, row]));
for (const row of before) {
  const next = byLabel.get(row.label);
  if (!next || (row.p50 < 25 && next.p50 < 25)) continue;
  const cell = (r) => `${String(r.p50).padStart(5)}/${String(r.p95).padStart(5)} sql ${String(r.sql).padStart(3)}`;
  console.log(`${row.label.padEnd(34)} ${cell(row)} -> ${cell(next)}`);
}
