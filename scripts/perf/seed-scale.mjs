// Multiplies the documents and ledger rows of a scratch PostgreSQL database (see import-dev-data.mjs) to the volume
// of tier 1 in docs/design/perf-program.md: tens of thousands of documents and several hundred thousand ledger lines,
// with the same shapes the app wrote. Each copy gets derived ids (md5 of the old id and the copy number), a numbered
// suffix and a creation time spread over past minutes, so lists have a real order. Never run it against dev data.
//   PG_URL=postgres://perf:perf@127.0.0.1:55432/perf node scripts/perf/seed-scale.mjs [copies=60] [parties=40]
import knexFactory from 'knex';

const copies = Number(process.argv[2] ?? 60);
const partyCopies = Number(process.argv[3] ?? 40);
const pg = knexFactory({ client: 'pg', connection: process.env.PG_URL ?? 'postgres://perf:perf@127.0.0.1:55432/perf' });
const ONE = (sql, b) => pg.raw(sql, b);

const columnsOf = async (table) =>
  (await ONE("select column_name from information_schema.columns where table_schema='public' and table_name=? order by ordinal_position", [table])).rows.map((r) => r.column_name);
const hasTable = async (table) => (await ONE("select 1 from information_schema.tables where table_schema='public' and table_name=?", [table])).rows.length > 0;

const ROOTS = ['sales_invoices', 'purchase_invoices', 'journal_entries', 'payment_entries'];
const NUMBERED = new Set(['number', 'voucher_number']);
const REFS = new Set(['id', 'document_id', 'voucher_no', 'against_voucher', 'against_voucher_no', 'record_id', 'reference_name', 'reference_no']);

// Which child tables hang under each root (a `document_id` column and the root's prefix).
const all = (await ONE("select table_name from information_schema.columns where table_schema='public' and column_name='document_id'")).rows.map((r) => r.table_name);
const children = (root) => all.filter((t) => t.startsWith(root.replace(/s$/u, '').replace(/ies$/u, 'y') + '_') || t.startsWith(root.replace(/ies$/u, 'y') + '_'));
const tables = new Set();
for (const root of ROOTS) {
  tables.add(root);
  for (const child of children(root)) tables.add(child);
}
for (const extra of ['gl_entries', 'payment_ledger_entries', 'doc_registry', 'journal_entry_accounts']) if (await hasTable(extra)) tables.add(extra);

await ONE('create temp table src_ids as ' + ROOTS.map((r) => `select id from ${r}`).join(' union ') + ';');
await ONE('create index on src_ids(id)');
// Only rows that belong to a cloned root document are copied (a ledger line of another type stays as it is).
const owner = { doc_registry: 'record_id', gl_entries: 'voucher_no', payment_ledger_entries: 'voucher_no', lifecycle_transitions: 'document_id' };
for (const table of tables) {
  const column = owner[table];
  const where = column && (await columnsOf(table)).includes(column) ? ` where "${column}" in (select id from src_ids)` : '';
  await ONE(`create temp table "src_${table}" as select * from "${table}"${where}`);
}
console.log('tables', [...tables].join(', '));

const derived = (column, k) =>
  `case when ${column} in (select id from src_ids) then md5(${column} || '#${k}')::uuid::text else ${column} end`;

for (let k = 1; k < copies; k += 1) {
  for (const table of tables) {
    const columns = await columnsOf(table);
    const select = columns.map((column) => {
      if (table === 'doc_registry' && column === 'key') return `"type" || ':' || ${derived('"record_id"', k)}`;
      if (NUMBERED.has(column)) return `case when "${column}" is null then null else "${column}" || '-${k}' end`;
      if (column === 'id') return `md5("id" || '#${k}')::uuid::text`;
      if (REFS.has(column)) return derived(`"${column}"`, k);
      if (column === 'created_at') return `"created_at" - interval '${k} minutes'`;
      return `"${column}"`;
    });
    try {
      await ONE(`insert into "${table}" (${columns.map((c) => `"${c}"`).join(', ')}) select ${select.join(', ')} from "src_${table}"`);
    } catch (error) {
      console.log(`copy ${k} ${table}: ${String(error.message).split('\n')[0].slice(0, 200)}`);
      throw error;
    }
  }
  if (k % 10 === 0) console.log(`copy ${k}/${copies}`);
}

// Parties and items: more rows of the catalogs the pickers and the search read.
for (const table of ['customers', 'items', 'suppliers']) {
  if (!(await hasTable(table))) continue;
  const columns = await columnsOf(table);
  await ONE(`create temp table "src_${table}" as select * from "${table}"`);
  const unique = new Set((await ONE("select a.attname from pg_index i join pg_attribute a on a.attrelid=i.indrelid and a.attnum = any(i.indkey) where i.indrelid=?::regclass and i.indisunique and not i.indisprimary", [table])).rows.map((r) => r.attname));
  for (let k = 1; k < partyCopies; k += 1) {
    const select = columns.map((column) => {
      if (column === 'id') return `md5(id || '#p${k}')::uuid::text`;
      if (unique.has(column)) return `"${column}" || '-${k}'`;
      if (column === 'created_at') return `"created_at" - interval '${k} minutes'`;
      return `"${column}"`;
    });
    await ONE(`insert into "${table}" (${columns.map((c) => `"${c}"`).join(', ')}) select ${select.join(', ')} from "src_${table}"`);
  }
}
await ONE('analyze');
for (const table of [...tables, 'customers', 'items']) console.log(String((await ONE(`select count(*) n from "${table}"`)).rows[0].n).padStart(8), table);
await pg.destroy();
