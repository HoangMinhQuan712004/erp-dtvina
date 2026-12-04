// Median per step of the files an interleaved A/B run leaves (`<dir>/<tag>-<part>-x<cpu>-r<round>.<kind>`), side by side per tag.
//   node scripts/perf/ab-summary.mjs /tmp/erp2-perf-client7/ab x1 base mine2
// Reads the step lines of audit-interactions / measure-interactions (event, long task, block), measure-load (long task),
// the language scenario (time in the page) and addline-ab (style + layout + paint).
import fs from 'node:fs';
import path from 'node:path';

const [dir, cpu, ...tags] = process.argv.slice(2);
const median = (list) => {
  const sorted = [...list].sort((a, b) => a - b);
  return sorted.length ? sorted[Math.floor(sorted.length / 2)] : NaN;
};
const rows = new Map(); // label -> tag -> {field -> number[]}
const push = (label, tag, field, value) => {
  if (!Number.isFinite(value)) return;
  const byTag = rows.get(label) ?? new Map();
  rows.set(label, byTag);
  const values = byTag.get(tag) ?? {};
  byTag.set(tag, values);
  (values[field] ??= []).push(value);
};
for (const file of fs.readdirSync(dir)) {
  const m = new RegExp(`^(${tags.join('|')})-([ab])-${cpu}-r(\\d+)\\.(\\w+)$`).exec(file);
  if (!m) continue;
  const [, tag, , , kind] = m;
  const text = fs.readFileSync(path.join(dir, file), 'utf8');
  for (const line of text.split('\n')) {
    const cols = line.split('\t');
    if (kind === 'load' && cols.length >= 7 && cols[0].startsWith('/')) {
      push(`load ${cols[0].replace(/\?.*/, '')} ${cols[1]}`, tag, 'long', Number(cols[6]));
      continue;
    }
    if (kind === 'addline') {
      const c = /click (\d+): lines \d+ long \[([^\]]*)\] style (\d+) layout (\d+) paint (\d+)/.exec(line);
      if (c && Number(c[1]) > 1) push('add line at 100 lines', tag, 'sum', Number(c[3]) + Number(c[4]) + Number(c[5]));
      continue;
    }
    const wall = /in the page (\d+) ms/.exec(line);
    if (wall && kind.startsWith('lang')) {
      push(`${kind} time to the new language`, tag, 'page', Number(wall[1]));
      continue;
    }
    const step = /^([^\t]+)\t/.exec(line);
    if (!step) continue;
    const label = step[1].replace(/ #\d+$/, '');
    const num = (name) => Number(new RegExp(`${name} (\\d+) ms`).exec(line)?.[1]);
    const prefix = kind.startsWith('lang') ? `${kind} ` : '';
    push(prefix + label, tag, 'event', num('event'));
    push(prefix + label, tag, 'long', num('long'));
    push(prefix + label, tag, 'block', num('block'));
  }
}
const fields = ['event', 'long', 'block', 'page', 'sum'];
console.log(`step\t${tags.join('\t')}   (median over rounds, ms; n = samples)`);
for (const [label, byTag] of rows) {
  const cells = tags.map((tag) => {
    const got = byTag.get(tag);
    if (!got) return '-';
    const parts = fields.filter((f) => got[f]?.length).map((f) => `${f} ${median(got[f])}`);
    return `${parts.join(' ')} (n${Math.max(...fields.map((f) => got[f]?.length ?? 0))})`;
  });
  console.log(`${label}\t${cells.join('\t')}`);
}
