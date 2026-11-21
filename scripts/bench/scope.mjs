// Phase 6 benchmark (docs/design/build-plan.md, "Hiệu năng"): the data scopes of server/documents on Postgres.
//
// 100,000 documents in chains A → B → C → D (25,000 chains), 200 units, 2,000 people. Each document carries the scope
// lists the framework writes (`|id|id|` text: creators and owners, and units, of its whole chain). The queries are the
// ones the repository compiles for a 20-row page and its count:
//   personal:  "scope_users" like '%|<me>|%' escape '!'
//   unit:      OR of "scope_units" like '%|<unit>|%' escape '!' over the person's units (1, 5 and 25 units)
//   all:       no condition
// each with ORDER BY created_at DESC, id LIMIT 20, and count(*). Every query runs warm 200 times; p50 and p95 are
// reported, without and with pg_trgm GIN indexes on the two lists.
//
// Phase 6g adds advanced filters: `in` on status, "contains" on a text field and a line-table EXISTS, alone and with the
// personal scope.
//
// Run against a scratch database only; the bench tables are dropped first:
//   BENCH_PG=postgres://user:pass@127.0.0.1:55432/scratch node scripts/bench/scope.mjs
import { realpathSync } from 'node:fs';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

// `pg` arrives with the Postgres driver package, not as a direct dependency: load it from there.
const driver = realpathSync(
  fileURLToPath(
    new URL('../../node_modules/@nocobase/db-postgres', import.meta.url),
  ),
);
const { Client } = createRequire(`${driver}/package.json`)('pg');

const url = process.env.BENCH_PG;
if (!url) {
  console.error('Set BENCH_PG to a scratch Postgres database URL.');
  process.exit(2);
}
const client = new Client({ connectionString: url });
await client.connect();

const RUNS = 200;
const percentile = (values, p) => {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[
    Math.min(sorted.length - 1, Math.floor((p / 100) * sorted.length))
  ];
};
async function time(sql, params) {
  for (let i = 0; i < 10; i += 1) await client.query(sql, params);
  const samples = [];
  for (let i = 0; i < RUNS; i += 1) {
    const start = process.hrtime.bigint();
    await client.query(sql, params);
    samples.push(Number(process.hrtime.bigint() - start) / 1e6);
  }
  return {
    p50: percentile(samples, 50).toFixed(2),
    p95: percentile(samples, 95).toFixed(2),
  };
}

console.log('Building 100,000 documents…');
await client.query('DROP TABLE IF EXISTS bench_doc');
await client.query(`
  CREATE TABLE bench_doc (
    id uuid PRIMARY KEY,
    title varchar(255) NOT NULL,
    status varchar(32) NOT NULL,
    unit_id varchar(64),
    owner_id varchar(64),
    created_by_id varchar(64),
    scope_users text,
    scope_units text,
    viewer_users text,
    approver_users text,
    work_units text,
    created_at timestamp NOT NULL
  )`);
// Chain n has four documents; level L is made by person (n*4+L) % 2000 in unit (n*7+L*3) % 200. The lists of a chain
// are aggregated once per chain, then given to its four documents.
await client.query(`
  WITH docs AS (
         SELECT n, l,
                'u' || ((n * 4 + l) % 2000) AS person,
                'p' || ((n * 7 + l * 3) % 200) AS unit
         FROM generate_series(0, 24999) AS n, generate_series(0, 3) AS l),
       chains AS (
         SELECT n,
                '|' || string_agg(DISTINCT person, '|') || '|' AS users,
                '|' || string_agg(DISTINCT unit, '|') || '|' AS units
         FROM docs GROUP BY n)
  INSERT INTO bench_doc (id, title, status, unit_id, owner_id, created_by_id, scope_users, scope_units,
                         viewer_users, approver_users, work_units, created_at)
  SELECT gen_random_uuid(), 'Doc ' || d.n || '-' || d.l, 'approved', d.unit, d.person, d.person,
         c.users, c.units, '', '', '',
         now() - (d.n * interval '20 minutes') - (d.l * interval '1 minute')
  FROM docs d JOIN chains c USING (n)`);
await client.query(
  'CREATE INDEX ix_bench_doc_created ON bench_doc (created_at DESC, id)',
);
await client.query('ANALYZE bench_doc');

const page = (where) =>
  `SELECT id, title, status, unit_id, owner_id, created_by_id, created_at FROM bench_doc
   ${where ? `WHERE ${where}` : ''} ORDER BY created_at DESC, id LIMIT 20`;
const count = (where) =>
  `SELECT count(*) FROM bench_doc ${where ? `WHERE ${where}` : ''}`;
// A capped total ("1 000+"), the way the audit list counts (phase 3).
const capped = (where) =>
  `SELECT count(*) FROM (SELECT 1 FROM bench_doc ${where ? `WHERE ${where}` : ''} LIMIT 1001) AS page`;
const like = (column, index) => `"${column}" like $${index} escape '!'`;
const units = (n) =>
  Array.from({ length: n }, (_, i) => `%|p${(i * 8) % 200}|%`);
const cases = [
  ['all', '', []],
  ['personal', like('scope_users', 1), ['%|u17|%']],
  ['unit x1', like('scope_units', 1), units(1)],
  [
    'unit x5',
    units(5)
      .map((_, i) => like('scope_units', i + 1))
      .join(' or '),
    units(5),
  ],
  [
    'unit x25',
    units(25)
      .map((_, i) => like('scope_units', i + 1))
      .join(' or '),
    units(25),
  ],
  [
    'personal or automatic',
    `(${like('scope_users', 1)}) or (${like('approver_users', 1)}) or (${like('viewer_users', 1)})`,
    ['%|u17|%'],
  ],
];

async function report(label) {
  console.log(`\n${label}`);
  for (const [name, where, params] of cases) {
    const rows = (await client.query(count(where), params)).rows[0].count;
    const list = await time(page(where), params);
    const total = await time(count(where), params);
    const top = await time(capped(where), params);
    console.log(
      `${name.padEnd(24)} rows ${String(rows).padStart(6)}  page p50 ${list.p50} p95 ${list.p95}  count p95 ${total.p95}  capped count p50 ${top.p50} p95 ${top.p95} ms`,
    );
  }
}

await report('Without list indexes');
await client.query('CREATE EXTENSION IF NOT EXISTS pg_trgm');
await client.query(
  'CREATE INDEX ix_bench_doc_scope_users ON bench_doc USING gin (scope_users gin_trgm_ops)',
);
await client.query(
  'CREATE INDEX ix_bench_doc_scope_units ON bench_doc USING gin (scope_units gin_trgm_ops)',
);
await client.query('ANALYZE bench_doc');
await report('With pg_trgm GIN on scope_users and scope_units');
for (const column of ['viewer_users', 'approver_users', 'work_units'])
  await client.query(
    `CREATE INDEX ix_bench_doc_${column} ON bench_doc USING gin (${column} gin_trgm_ops)`,
  );
await client.query('ANALYZE bench_doc');
await report('With pg_trgm GIN on all five lists');

// Recomputing a chain when a document is created: what DocumentChain.recompute writes, one UPDATE per changed row.
const sample = (
  await client.query("SELECT id FROM bench_doc WHERE title LIKE 'Doc 100-%'")
).rows.map((r) => r.id);
const write = await time(
  'UPDATE bench_doc SET scope_users = scope_users, scope_units = scope_units WHERE id = $1',
  [sample[0]],
);
console.log(
  `\nOne scope list UPDATE by id: p50 ${write.p50} p95 ${write.p95} ms (a chain of 4 writes at most 4)`,
);

// Phase 6g (build-plan.md): advanced filters on top of the scopes, with the indexes `.agents/rules/documents.md` asks
// each type's migration for. Statuses vary; every document has three lines over 5,000 products.
console.log('\nPhase 6g filters: building statuses and 300,000 lines…');
await client.query(`UPDATE bench_doc SET status = (ARRAY['draft','review','returned','approved','active','paused',
  'completed','closed','cancelled'])[1 + abs(hashtext(id::text)) % 9]`);
await client.query('DROP TABLE IF EXISTS bench_line');
await client.query(`
  CREATE TABLE bench_line (
    id uuid PRIMARY KEY,
    document_id uuid NOT NULL,
    product varchar(64) NOT NULL,
    qty integer NOT NULL
  )`);
await client.query(`
  INSERT INTO bench_line (id, document_id, product, qty)
  SELECT gen_random_uuid(), d.id, 'P' || (abs(hashtext(d.id::text || k)) % 5000), 1 + k
  FROM bench_doc d, generate_series(0, 2) AS k`);
await client.query(
  'CREATE INDEX ix_bench_line_document ON bench_line (document_id)',
);
await client.query(
  'CREATE INDEX ix_bench_line_product ON bench_line (product, document_id)',
);
await client.query('CREATE INDEX ix_bench_doc_status ON bench_doc (status)');
await client.query(
  'CREATE INDEX ix_bench_doc_title ON bench_doc USING gin (lower(title) gin_trgm_ops)',
);
await client.query('ANALYZE bench_doc');
await client.query('ANALYZE bench_line');
// What the repository compiles: `in` as OR of equals, "contains" as lower(col) like lower(?), a line as EXISTS.
const statusIn = "(status = 'draft' or status = 'review')";
const contains = "lower(title) like lower('%100-%') escape '!'";
const line = (product) =>
  `exists (select 1 from bench_line l where l.document_id = bench_doc.id and l.product = '${product}')`;
const personal = like('scope_users', 1);
cases.length = 0;
cases.push(
  ['status in', statusIn, []],
  ['status in + personal', `${statusIn} and ${personal}`, ['%|u17|%']],
  ['contains title', contains, []],
  ['contains + personal', `${contains} and ${personal}`, ['%|u17|%']],
  ['line product', line('P123'), []],
  ['line product + personal', `${line('P123')} and ${personal}`, ['%|u17|%']],
  [
    'line + status + personal',
    `${line('P123')} and ${statusIn} and ${personal}`,
    ['%|u17|%'],
  ],
);
await report(
  'Phase 6g filters (lists indexed, status, title trigram, line indexes)',
);
// Phase 6h: the search column, `|number|title|` without accents, with a trigram GIN; every word "contains", as
// server/documents/search.ts writes it. A common word (every row), a rare one, two words, the ranked exact-number part.
await client.query('ALTER TABLE bench_doc ADD COLUMN search_text text');
await client.query(
  "UPDATE bench_doc SET search_text = '|' || lower(replace(title, ' ', '-')) || '|' || lower(title) || '|'",
);
await client.query(
  'CREATE INDEX ix_bench_doc_search ON bench_doc USING gin (search_text gin_trgm_ops)',
);
await client.query('ANALYZE bench_doc');
const word = (text) => `search_text like '%${text}%' escape '!'`;
cases.length = 0;
cases.push(
  ['search common word', word('doc'), []],
  ['search rare word', word('12345-'), []],
  ['search two words', `${word('doc')} and ${word('12345-')}`, []],
  ['search + personal', `${word('doc')} and ${personal}`, ['%|u17|%']],
  ['search + status in', `${word('12345-')} and ${statusIn}`, []],
  // Under three characters a trigram index cannot narrow the scan.
  ['search short common', word('do'), []],
  ['search short rare', word('9z'), []],
  ['search short + personal', `${word('do')} and ${personal}`, ['%|u17|%']],
  ['ranked exact part', `search_text like '|doc-12345-2|%' escape '!'`, []],
);
await report('Phase 6h search (trigram GIN on search_text)');
await client.query('DROP TABLE bench_line');

await client.query('DROP TABLE bench_doc');
await client.end();
