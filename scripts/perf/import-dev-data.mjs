// Copies the dev SQLite database's business tables into a scratch PostgreSQL database (same schema, made by
// `db apply`), so the scale seed multiplies real rows. Never touches the dev database (read only).
//   PG_URL=postgres://perf:perf@127.0.0.1:55432/perf node scripts/perf/import-dev-data.mjs [sqlite file]
import knexFactory from 'knex';

const sqliteFile = process.argv[2] ?? 'storage/database.sqlite';
const sqlite = knexFactory({ client: 'better-sqlite3', connection: { filename: sqliteFile, readonly: true }, useNullAsDefault: true });
const pg = knexFactory({ client: 'pg', connection: process.env.PG_URL ?? 'postgres://perf:perf@127.0.0.1:55432/perf' });

// Authentication, authorization and framework tables keep the scratch database's own rows (its admin signs in).
const SKIP = /^(__nocobase|session$|account$|users?$|account$|accounts_auth|verifications?$|authorization|authentication|api_keys?|better_auth|rate_limit|operation_receipts|mutation_receipts|erp_cache_stamps|jobs|schedul|notification|mail|web_push|inbox)/u;

const names = (await sqlite.raw("select name from sqlite_master where type='table' and name not like 'sqlite_%'")).map((r) => r.name);
const pgTables = new Set((await pg.raw("select table_name from information_schema.tables where table_schema='public'")).rows.map((r) => r.table_name));
for (const name of names) {
  if (SKIP.test(name) || !pgTables.has(name)) continue;
  const columns = (await pg.raw("select column_name, data_type, character_maximum_length from information_schema.columns where table_schema='public' and table_name=?", [name])).rows;
  const types = new Map(columns.map((c) => [c.column_name, c.data_type]));
  const widths = new Map(columns.map((c) => [c.column_name, c.character_maximum_length]));
  const sqliteColumns = new Set((await sqlite.raw(`pragma table_info("${name}")`)).map((c) => c.name));
  const shared = [...types.keys()].filter((c) => sqliteColumns.has(c));
  if (!shared.length) continue;
  const rows = await sqlite(name).select(shared);
  if (!rows.length) continue;
  const fixed = rows.map((row) => {
    const out = {};
    for (const column of shared) {
      const value = row[column];
      const type = types.get(column);
      if (value === null || value === undefined) out[column] = null;
      else if (type === 'boolean') out[column] = value === true || value === 1 || value === '1' || value === 'true';
      else if (type === 'json' || type === 'jsonb') out[column] = typeof value === 'string' ? value : JSON.stringify(value);
      else if (type.startsWith('timestamp') && (typeof value === 'number' || /^\d{11,}(\.0)?$/u.test(String(value)))) out[column] = new Date(Number(value)).toISOString();
      else if (typeof value === 'string' && widths.get(column) && value.length > widths.get(column)) out[column] = value.slice(0, widths.get(column));
      else out[column] = value;
    }
    return out;
  });
  try {
    await pg(name).del();
    await pg.batchInsert(name, fixed, 500);
    console.log(`${String(rows.length).padStart(6)} ${name}`);
  } catch (error) {
    console.log(`FAILED ${name}: ${String(error.message).split("\n").slice(0,3).join(" ").slice(-220)}`);
  }
}
await pg.raw('ANALYZE');
await sqlite.destroy();
await pg.destroy();
