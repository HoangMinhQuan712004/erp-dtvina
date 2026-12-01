// Source 4 (read-only): names in the dev database that read as English, per table with a `name` column.
// Usage: node scripts/i18n/db-names.mjs [storage/database.sqlite]   (uses the sqlite3 command line, never writes)
import { execFileSync } from 'node:child_process';
import { englishWordsOf } from './english-words.mjs';

const db = process.argv[2] ?? 'storage/database.sqlite';
const sql = (q) => execFileSync('sqlite3', ['-readonly', '-separator', '\t', db, q], { encoding: 'utf8', maxBuffer: 1 << 28 }).trim();
const tables = sql(`select name from sqlite_master where type='table' and name not like 'sqlite_%'`).split('\n');
for (const t of tables) {
  let cols;
  try {
    cols = sql(`select name from pragma_table_info('${t}')`).split('\n');
  } catch {
    continue;
  }
  const textCols = ['name', 'title', 'label', 'description'].filter((c) => cols.includes(c));
  for (const c of textCols) {
    let rows;
    try {
      rows = sql(`select distinct "${c}" from "${t}" where "${c}" is not null limit 2000`).split('\n');
    } catch {
      continue;
    }
    const bad = rows.filter((r) => englishWordsOf(r).length);
    if (bad.length) console.log(`${t}.${c}: ${bad.length}/${rows.length}  e.g. ${bad.slice(0, 5).map((b) => b.slice(0, 40)).join(' | ')}`);
  }
}
