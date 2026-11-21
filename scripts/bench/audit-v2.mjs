// Phase 6j benchmark (docs/design/build-plan.md): the audit trail version 2 on Postgres, one million rows.
//
// Builds `bench_audit` with the columns and indexes of migrations 202611211000_create_audit and 202611211500_audit_v2,
// fills it with a year of activity, times the backfill the migration runs (1 000 rows per UPDATE, by primary key), then
// times the queries server/audit/service.ts compiles for a 50-row page: the first page, a module, units with their
// sub-units, a search word, the actor sort with and without a module, a deep keyset page, the last page, and the
// capped count. Every query runs warm 50 times; p50 and p95 are reported. Budget: 100 ms.
//
// Run against a scratch database only; the bench table is dropped first:
//   BENCH_PG=postgres://user:pass@127.0.0.1:55432/scratch node scripts/bench/audit-v2.mjs
import { realpathSync } from 'node:fs';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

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

const RUNS = 50;
const percentile = (values, p) =>
  [...values].sort((a, b) => a - b)[
    Math.min(values.length - 1, Math.floor((p / 100) * values.length))
  ];
async function time(sql, params = []) {
  for (let i = 0; i < 5; i += 1) await client.query(sql, params);
  const samples = [];
  for (let i = 0; i < RUNS; i += 1) {
    const start = process.hrtime.bigint();
    await client.query(sql, params);
    samples.push(Number(process.hrtime.bigint() - start) / 1e6);
  }
  return `p50 ${percentile(samples, 50).toFixed(2)} p95 ${percentile(samples, 95).toFixed(2)} ms`;
}

console.log('Building 1,000,000 audit rows…');
await client.query('DROP TABLE IF EXISTS bench_audit');
await client.query(`
  CREATE TABLE bench_audit (
    id varchar(32) PRIMARY KEY, occurred_at timestamptz NOT NULL, category varchar(16) NOT NULL,
    actor_type varchar(16) NOT NULL, actor_id varchar(64), actor_name varchar(255), action varchar(64) NOT NULL,
    object_type varchar(64), object_id varchar(64), object_label varchar(255), result varchar(16) NOT NULL,
    source varchar(16) NOT NULL, ip varchar(64), device_type varchar(16), session_id varchar(64),
    subsystem varchar(32), module varchar(64), actor_account varchar(255), actor_unit_id varchar(64),
    actor_unit_name varchar(255), actor_units json, api_key_id varchar(64), api_key_name varchar(255),
    search_text text)`);
// 2,000 people in 200 units, 10 document types in 3 subsystems plus the settings modules.
await client.query(`
  INSERT INTO bench_audit (id, occurred_at, category, actor_type, actor_id, actor_name, action, object_type,
                           object_id, object_label, result, source, ip, device_type, session_id, actor_unit_id,
                           actor_unit_name)
  SELECT lpad(n::text, 19, '0'), now() - (random() * interval '365 days'),
         CASE WHEN n % 20 < 17 THEN 'data' WHEN n % 20 < 19 THEN 'security' ELSE 'admin' END,
         'user', 'u' || (n % 2000), 'Người dùng ' || (n % 2000),
         CASE WHEN n % 20 < 17 THEN 'record.update' WHEN n % 20 < 19 THEN 'auth.signIn' ELSE 'user.update' END,
         CASE WHEN n % 20 < 17 THEN 'T' || (n % 10) ELSE 'user' END,
         'r' || (n % 100000), 'SO-' || (n % 100000),
         CASE WHEN n % 50 = 0 THEN 'denied' ELSE 'success' END, 'ui',
         '10.' || (n % 20) || '.' || (n % 250) || '.' || (1 + n % 12), 'desktop', 's' || (n % 50000),
         'p' || (n % 2000 / 10), 'Phòng ' || (n % 2000 / 10)
  FROM generate_series(1, 1000000) AS n`);
await client.query('CREATE INDEX ix_ba_time ON bench_audit (occurred_at, id)');
await client.query('ANALYZE bench_audit');

// The migration's backfill: read 1 000 ids after the last one, compute in the application, one UPDATE … CASE.
const normalize = (text) =>
  text
    .normalize('NFD')
    .replace(/\p{Mn}/gu, '')
    .replace(/[đĐ]/gu, 'd')
    .toLowerCase()
    .replace(/[|%_\s]+/gu, ' ')
    .trim();
const classify = (action, objectType) =>
  action.startsWith('auth.')
    ? ['settings', 'accounts']
    : objectType === 'user'
      ? ['settings', 'users']
      : action.startsWith('record.')
        ? [null, `doc.${objectType}`]
        : [null, null];
console.log('Backfilling…');
const started = Date.now();
let after = '';
let batches = 0;
for (;;) {
  const { rows } = await client.query(
    `SELECT id, action, object_type, object_label, actor_id, actor_name, ip FROM bench_audit
     WHERE id > $1 AND search_text IS NULL ORDER BY id LIMIT 1000`,
    [after],
  );
  if (!rows.length) break;
  after = rows.at(-1).id;
  batches += 1;
  const params = [];
  const cases = {
    subsystem: [],
    module: [],
    actor_account: [],
    search_text: [],
  };
  for (const row of rows) {
    const [subsystem, module] = classify(row.action, row.object_type);
    const account = `${row.actor_id}@example.test`;
    cases.subsystem.push([row.id, subsystem]);
    cases.module.push([row.id, module]);
    cases.actor_account.push([row.id, account]);
    cases.search_text.push([
      row.id,
      `|${[row.actor_name, account, row.object_label, row.ip].map((p) => normalize(p ?? '')).join('|')}|`,
    ]);
  }
  const sets = Object.entries(cases).map(([column, values]) => {
    const whens = values.map(([id, value]) => {
      params.push(id, value);
      return `WHEN $${params.length - 1} THEN $${params.length}`;
    });
    return `${column} = CASE id ${whens.join(' ')} END`;
  });
  const ids = rows.map((row) => {
    params.push(row.id);
    return `$${params.length}`;
  });
  await client.query(
    `UPDATE bench_audit SET ${sets.join(', ')} WHERE id IN (${ids.join(', ')})`,
    params,
  );
}
console.log(
  `Backfill: ${batches} batches in ${((Date.now() - started) / 1000).toFixed(1)} s`,
);

console.log('Indexes…');
const indexStarted = Date.now();
for (const [name, columns] of [
  ['module', 'module, occurred_at, id'],
  ['subsystem', 'subsystem, occurred_at'],
  ['unit', 'actor_unit_id, occurred_at'],
  ['sort_actor', 'actor_name, occurred_at, id'],
  ['sort_unit', 'actor_unit_name, occurred_at, id'],
  ['sort_action', 'action, occurred_at, id'],
  ['sort_object', 'object_label, occurred_at, id'],
  ['sort_result', 'result, occurred_at, id'],
  ['sort_source', 'source, occurred_at, id'],
  ['sort_ip', 'ip, occurred_at, id'],
  ['sort_device', 'device_type, occurred_at, id'],
])
  await client.query(`CREATE INDEX ix_ba_${name} ON bench_audit (${columns})`);
await client.query('CREATE EXTENSION IF NOT EXISTS pg_trgm');
await client.query(
  'CREATE INDEX ix_ba_search ON bench_audit USING gin (search_text gin_trgm_ops)',
);
await client.query('ANALYZE bench_audit');
console.log(`Indexes: ${((Date.now() - indexStarted) / 1000).toFixed(1)} s`);

const page = (where, order = 'occurred_at DESC, id DESC') =>
  `SELECT * FROM bench_audit ${where ? `WHERE ${where}` : ''} ORDER BY ${order} LIMIT 51`;
const capped = (where) =>
  `SELECT count(*) FROM (SELECT id FROM bench_audit ${where ? `WHERE ${where}` : ''} LIMIT 1001) AS p`;
const units = "actor_unit_id IN ('p10','p11','p12','p13','p14')";
const deep = (
  await client.query(
    'SELECT actor_name, occurred_at, id FROM bench_audit WHERE actor_name IS NOT NULL ORDER BY actor_name, occurred_at, id OFFSET 600000 LIMIT 1',
  )
).rows[0];
const keyset = `actor_name IS NOT NULL AND actor_name >= $1 AND (actor_name > $1 OR (actor_name = $1 AND (occurred_at > $2 OR (occurred_at = $2 AND id > $3))))`;
const cases = [
  ['first page', page(''), []],
  ['module', page("module = 'doc.T3'"), []],
  ['units with sub-units', page(units), []],
  ['search word', page("search_text LIKE '%so-1234%'"), []],
  ['search common word', page("search_text LIKE '%nguoi%'"), []],
  [
    'sort by actor',
    page('actor_name IS NOT NULL', 'actor_name, occurred_at, id'),
    [],
  ],
  [
    'sort by actor + module',
    page(
      "actor_name IS NOT NULL AND module = 'doc.T3'",
      'actor_name, occurred_at, id',
    ),
    [],
  ],
  [
    'sort by actor, deep page',
    page(keyset, 'actor_name, occurred_at, id'),
    [deep.actor_name, deep.occurred_at, deep.id],
  ],
  ['last page', page('', 'occurred_at ASC, id ASC'), []],
  [
    'last page by actor',
    page('actor_name IS NULL', 'occurred_at ASC, id ASC'),
    [],
  ],
  ['capped count', capped(''), []],
  ['capped count, module', capped("module = 'doc.T3'"), []],
  ['capped count, search', capped("search_text LIKE '%so-1234%'"), []],
];
for (const [name, sql, params] of cases)
  console.log(`${name.padEnd(28)} ${await time(sql, params)}`);

await client.query('DROP TABLE bench_audit');
await client.end();
