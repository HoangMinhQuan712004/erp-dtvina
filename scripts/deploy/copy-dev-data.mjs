// Copies the development application (SQLite database + stored files) into a deployed environment (PostgreSQL + the
// S3 bucket), so people sign in with the accounts they already have and see what they see now. Run it through
// `scripts/deploy/copy-dev-data.sh <env>`, which finds the containers and reads the environment's secrets; the rules,
// the tables left out and why are in .agents/rules/build-and-deploy.md, "Copying the development data".
//
//   PG_URL=postgres://... S3_ENDPOINT=http://... S3_BUCKET=... S3_ACCESS_KEY_ID=... S3_SECRET_ACCESS_KEY=... \
//     node scripts/deploy/copy-dev-data.mjs --yes [--sqlite storage/database.sqlite] [--files /srv/erp2/files] [--skip-files]
//
// READ ONLY on the development side: the SQLite file is opened read-only and every table is read inside one read
// transaction, so the copy is one consistent snapshot even while the development server writes. The target PostgreSQL
// is EMPTIED table by table (TRUNCATE) before it is filled: `--yes` is required, and the schema must already exist
// (the image's own `db apply` / first start made it; this script never creates or changes a schema).
import { createRequire } from 'node:module';
import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';

import knexFactory from 'knex';

const args = process.argv.slice(2);
const flag = (name) => args.includes(name);
const option = (name, fallback) => {
  const at = args.indexOf(name);
  return at >= 0 && args[at + 1] ? args[at + 1] : fallback;
};
const sqliteFile = path.resolve(option('--sqlite', 'storage/database.sqlite'));
const filesRoot = option('--files', '/srv/erp2/files');
const summaryFile = option('--summary', '');

if (!flag('--yes')) {
  console.error('Refusing to run without --yes: the target PostgreSQL is emptied table by table before it is filled.');
  process.exit(2);
}
if (!process.env.PG_URL) {
  console.error('PG_URL is not set.');
  process.exit(2);
}
if (!existsSync(sqliteFile)) {
  console.error(`${sqliteFile} does not exist.`);
  process.exit(2);
}

// What is NOT copied, and why. A name ending in `*` is a prefix.
const SKIPPED = [
  ['__nocobase_*', 'the target keeps its own history of migrations and seeds (it was made by the image, which ran them)'],
  ['session', 'sign-in sessions are bound to the old server; everyone signs in again'],
  ['verification', 'one-time codes and links of Better Auth, short-lived'],
  ['device_code', 'device sign-in codes, short-lived'],
  ['mutation_receipts', 'idempotency receipts of requests that already finished (they would only block retries)'],
  ['submission_queues', 'in-flight submission ordering state of the old process'],
  ['schedule_sync_locks', 'a lock held by the old process'],
  ['erp_cache_stamps', 'cache version stamps; the new process rebuilds them (copying would only invalidate nothing)'],
  ['foundation_snapshots', 'a derived snapshot of the capability page, rebuilt by the application'],
  ['mail_sync_runs', 'transient mail synchronisation runs'],
  ['mail_push_pending', 'transient mail push queue'],
];
const isSkipped = (name) =>
  SKIPPED.find(([pattern]) => (pattern.endsWith('*') ? name.startsWith(pattern.slice(0, -1)) : name === pattern));

// Columns that hold the key of a stored file, to prove each file is in the bucket afterwards.
const FILE_COLUMNS = [
  ['record_attachments', 'key'],
  ['print_template_revisions', 'file_key'],
  ['print_runs', 'file_key'],
  ['excel_tasks', 'file_key'],
  ['excel_tasks', 'error_file_key'],
  ['excel_tasks', 'plan_key'],
];

const quote = (name) => `"${name.replace(/"/gu, '""')}"`;

const sqlite = knexFactory({
  client: 'better-sqlite3',
  connection: { filename: sqliteFile, flags: ['SQLITE_OPEN_READONLY'] },
  useNullAsDefault: true,
});
const pg = knexFactory({ client: 'pg', connection: process.env.PG_URL, pool: { min: 1, max: 2 } });

const startedAt = new Date();
const summary = { copiedAt: startedAt.toISOString(), sqlite: sqliteFile, tables: [], skipped: [], problems: [] };
const problem = (message) => {
  summary.problems.push(message);
  console.error(`PROBLEM ${message}`);
};

function convert(value, type) {
  if (value === null || value === undefined) return null;
  switch (type) {
    case 'boolean':
      return value === true || value === 1 || value === '1' || value === 'true' || value === 't';
    case 'json':
    case 'jsonb':
      return typeof value === 'string' ? value : JSON.stringify(value);
    case 'timestamp without time zone':
    case 'timestamp with time zone':
      // SQLite holds the host clock as text; a number is epoch milliseconds.
      if (typeof value === 'number' || /^\d{11,}(\.0)?$/u.test(String(value))) return new Date(Number(value)).toISOString();
      return value;
    case 'bigint':
    case 'integer':
    case 'smallint':
      return typeof value === 'bigint' ? value.toString() : value;
    default:
      return value;
  }
}

try {
  const sqliteTables = (
    await sqlite.raw("select name from sqlite_master where type='table' and name not like 'sqlite_%' order by name")
  ).map((row) => row.name);
  const pgTables = new Set(
    (await pg.raw("select table_name from information_schema.tables where table_schema='public' and table_type='BASE TABLE'")).rows.map(
      (row) => row.table_name,
    ),
  );
  const todo = [];
  for (const name of sqliteTables) {
    const skip = isSkipped(name);
    if (skip) {
      summary.skipped.push({ table: name, reason: skip[1] });
      continue;
    }
    if (!pgTables.has(name)) {
      // A table of a plugin the application does not register (the Mail plugin) that holds nothing is only a note.
      const held = Number((await sqlite(name).count('* as n').first()).n);
      if (held) problem(`table ${name} (${held} rows) is in the development database but not in the target schema`);
      else summary.skipped.push({ table: name, reason: 'not in the target schema and empty in development' });
      continue;
    }
    todo.push(name);
  }
  const targetOnly = [...pgTables].filter((name) => !sqliteTables.includes(name) && !isSkipped(name));
  for (const name of targetOnly) summary.skipped.push({ table: name, reason: 'exists only in the target (filled by the application)' });

  // One read transaction over SQLite: a snapshot.
  const rowsByTable = new Map();
  await sqlite.transaction(async (read) => {
    for (const name of todo) {
      const columns = (await read.raw(`pragma table_info(${quote(name)})`)).map((c) => c.name);
      rowsByTable.set(name, { columns, rows: await read(name).select() });
    }
  });

  // Accounting dimensions add a column (varchar(140), null) to the ledger and to every voucher table, and a partial index on
  // the ledger (server/accounting/dimension-schema.ts, `addDimensionColumns`). The target schema has them only for the
  // dimensions it created itself, so those of the copied rows are made here exactly the same way.
  const dimensionColumns = new Set(
    (rowsByTable.get('accounting_dimensions')?.rows ?? []).map((row) => String(row.fieldname)),
  );
  const addedDimensionColumns = [];

  // SQLite does not enforce varchar(n); PostgreSQL does. Find every value that is longer than its column BEFORE writing.
  const tooLong = [];
  for (const name of todo) {
    const limits = (
      await pg.raw(
        "select column_name, character_maximum_length as n from information_schema.columns where table_schema='public' and table_name=? and character_maximum_length is not null",
        [name],
      )
    ).rows;
    const { rows } = rowsByTable.get(name);
    for (const { column_name: column, n } of limits) {
      let longest = 0;
      let count = 0;
      for (const row of rows) {
        const value = row[column];
        if (typeof value === 'string' && value.length > n) {
          count += 1;
          longest = Math.max(longest, value.length);
        }
      }
      if (count) tooLong.push({ table: name, column, limit: n, longest, rows: count });
    }
  }
  summary.tooLong = tooLong;
  if (tooLong.length) {
    for (const entry of tooLong)
      problem(`${entry.table}.${entry.column} is varchar(${entry.limit}) in the target; ${entry.rows} row(s) hold up to ${entry.longest} characters`);
    throw new Error('Values too long for the target schema: widen those columns with a migration first (nothing was written).');
  }

  await pg.transaction(async (tx) => {
    // Rows are inserted table by table in any order: foreign keys (if the schema has any) are not checked until the end.
    await tx.raw("set session_replication_role = 'replica'");
    for (const name of todo) {
      const { columns, rows } = rowsByTable.get(name);
      const info = (
        await tx.raw(
          "select column_name, data_type, character_maximum_length, is_nullable, column_default from information_schema.columns where table_schema='public' and table_name=?",
          [name],
        )
      ).rows;
      const types = new Map(info.map((c) => [c.column_name, c.data_type]));
      for (const column of columns)
        if (!types.has(column) && dimensionColumns.has(column)) {
          await tx.raw(`alter table ${quote(name)} add column ${quote(column)} varchar(140) null`);
          types.set(column, 'character varying');
          info.push({ column_name: column, data_type: 'character varying', is_nullable: 'YES', column_default: null });
          addedDimensionColumns.push(`${name}.${column}`);
          if (name === 'gl_entries')
            await tx.raw(
              `create index if not exists ${quote(`gle_budget_${column}`)} on gl_entries (account, ${quote(column)}, posting_date) include (debit, credit) where is_cancelled = false and ${quote(column)} is not null`,
            );
        }
      for (const column of columns)
        if (!types.has(column)) problem(`${name}.${column} is in the development database but not in the target`);
      const shared = columns.filter((column) => types.has(column));
      for (const c of info)
        if (!columns.includes(c.column_name) && c.is_nullable === 'NO' && c.column_default === null)
          problem(`${name}.${c.column_name} is required in the target and absent in the development database`);
      await tx.raw(`truncate table ${quote(name)} restart identity cascade`);
      if (rows.length && shared.length) {
        const converted = rows.map((row) => Object.fromEntries(shared.map((column) => [column, convert(row[column], types.get(column))])));
        // 40 rows of a wide table stay under PostgreSQL's 65535 parameters; a narrow one takes more.
        const chunk = Math.max(1, Math.min(500, Math.floor(60000 / shared.length)));
        try {
          for (let at = 0; at < converted.length; at += chunk) await tx(name).insert(converted.slice(at, at + chunk));
        } catch (error) {
          // The statement itself is thousands of parameters long: report the table and the database's reason only.
          const reason = [error.code, error.column && `column ${error.column}`, error.detail, String(error.message).split(' - ').pop()]
            .filter(Boolean)
            .join(' ');
          throw new Error(`${name}: ${reason.slice(0, 400)}`);
        }
      }
      summary.tables.push({ table: name, rows: rows.length });
      console.log(`${String(rows.length).padStart(7)} ${name}`);
    }
    // Sequences that back a column are set past the highest value copied.
    const sequences = (
      await tx.raw(
        "select c.relname as table_name, a.attname as column_name, pg_get_serial_sequence(quote_ident(c.relname), a.attname) as seq from pg_class c join pg_attribute a on a.attrelid = c.oid and a.attnum > 0 and not a.attisdropped join pg_namespace n on n.oid = c.relnamespace where n.nspname = 'public' and c.relkind = 'r'",
      )
    ).rows.filter((row) => row.seq);
    for (const { table_name: table, column_name: column, seq } of sequences) {
      await tx.raw(`select setval(?, greatest((select coalesce(max(${quote(column)}), 0) from ${quote(table)}), 1), (select count(*) > 0 from ${quote(table)}))`, [seq]);
    }
    summary.sequencesReset = sequences.length;
    summary.dimensionColumnsAdded = addedDimensionColumns.length;
    await tx.raw("set session_replication_role = 'origin'");
  });

  // Stored files: the development disk's tree to the bucket, under the same keys.
  summary.files = { uploaded: 0, kept: 0, bytes: 0 };
  if (!flag('--skip-files')) {
    const need = ['S3_ENDPOINT', 'S3_BUCKET', 'S3_ACCESS_KEY_ID', 'S3_SECRET_ACCESS_KEY'].filter((name) => !process.env[name]);
    if (need.length) throw new Error(`${need.join(', ')} not set`);
    const pnpmDirectory = path.resolve('node_modules/.pnpm');
    const folder = readdirSync(pnpmDirectory).find((entry) => entry.startsWith('@aws-sdk+client-s3@'));
    if (!folder) throw new Error('@aws-sdk/client-s3 is not installed');
    const requireFrom = createRequire(path.join(pnpmDirectory, folder, 'node_modules', '@aws-sdk', 'client-s3', 'package.json'));
    const { S3Client, PutObjectCommand, HeadObjectCommand } = requireFrom('@aws-sdk/client-s3');
    const s3 = new S3Client({
      endpoint: process.env.S3_ENDPOINT,
      region: process.env.S3_REGION ?? 'us-east-1',
      forcePathStyle: true,
      credentials: { accessKeyId: process.env.S3_ACCESS_KEY_ID, secretAccessKey: process.env.S3_SECRET_ACCESS_KEY },
    });
    const bucket = process.env.S3_BUCKET;
    const walk = (dir) =>
      readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
        if (entry.name === '.nocobase-backup') return [];
        const full = path.join(dir, entry.name);
        return entry.isDirectory() ? walk(full) : [full];
      });
    const local = walk(filesRoot);
    const exists = async (key) => {
      try {
        return (await s3.send(new HeadObjectCommand({ Bucket: bucket, Key: key }))).ContentLength;
      } catch {
        return undefined;
      }
    };
    for (const file of local) {
      const key = path.relative(filesRoot, file).split(path.sep).join('/');
      const size = statSync(file).size;
      if ((await exists(key)) === size) {
        summary.files.kept += 1;
        continue;
      }
      await s3.send(new PutObjectCommand({ Bucket: bucket, Key: key, Body: readFileSync(file), ContentLength: size }));
      summary.files.uploaded += 1;
      summary.files.bytes += size;
    }
    summary.files.onDisk = local.length;

    // Attachments written by the development server name the `local` disk; here the files are on the `s3` disk.
    const moved = await pg('record_attachments').where({ disk: 'local' }).update({ disk: 's3' });
    summary.files.attachmentsMovedToS3 = moved;

    // Every key a row points to must be in the bucket (a key missing on the development disk is reported, not hidden).
    summary.files.referenced = 0;
    summary.files.missing = [];
    for (const [table, column] of FILE_COLUMNS) {
      const keys = (await pg(table).whereNotNull(column).select(column)).map((row) => row[column]);
      for (const key of keys) {
        summary.files.referenced += 1;
        if ((await exists(key)) === undefined) summary.files.missing.push({ table, column, key, onDevDisk: existsSync(path.join(filesRoot, key)) });
      }
    }
    if (summary.files.missing.length) problem(`${summary.files.missing.length} referenced file(s) are not in the bucket`);
  }

  // Checks: row counts, the general ledger by account, a checksum of the users.
  summary.checks = { rowCounts: 'ok', ledger: 'ok' };
  for (const { table, rows } of summary.tables) {
    const count = Number((await pg(table).count('* as n').first()).n);
    if (count !== rows) {
      summary.checks.rowCounts = 'MISMATCH';
      problem(`${table}: ${rows} rows copied from the development database, ${count} in the target`);
    }
  }
  const ledgerOf = async (db) =>
    new Map(
      (await db('gl_entries').select('account').sum({ debit: 'debit' }).sum({ credit: 'credit' }).count({ n: '*' }).groupBy('account')).map((row) => [
        row.account,
        { debit: Number(row.debit ?? 0), credit: Number(row.credit ?? 0), n: Number(row.n) },
      ]),
    );
  const [devLedger, targetLedger] = [await ledgerOf(sqlite), await ledgerOf(pg)];
  let ledgerDebit = 0;
  let ledgerCredit = 0;
  for (const [account, dev] of devLedger) {
    const target = targetLedger.get(account);
    ledgerDebit += dev.debit;
    ledgerCredit += dev.credit;
    if (!target || target.n !== dev.n || Math.abs(target.debit - dev.debit) > 0.005 || Math.abs(target.credit - dev.credit) > 0.005) {
      summary.checks.ledger = 'MISMATCH';
      problem(`ledger account ${account}: development ${JSON.stringify(dev)}, target ${JSON.stringify(target)}`);
    }
  }
  if (targetLedger.size !== devLedger.size) {
    summary.checks.ledger = 'MISMATCH';
    problem(`ledger has ${devLedger.size} accounts in development and ${targetLedger.size} in the target`);
  }
  summary.ledger = { accounts: devLedger.size, debit: ledgerDebit, credit: ledgerCredit };
  const fingerprint = async (db) => {
    const rows = await db('account').select('id', 'password').orderBy('id');
    return createHash('sha256').update(JSON.stringify(rows)).digest('hex').slice(0, 16);
  };
  summary.checks.accountPasswords = (await fingerprint(sqlite)) === (await fingerprint(pg)) ? 'ok' : 'MISMATCH';
  if (summary.checks.accountPasswords !== 'ok') problem('the stored password hashes differ');
} finally {
  await sqlite.destroy();
  await pg.destroy();
}

summary.finishedAt = new Date().toISOString();
console.log(JSON.stringify({ ...summary, tables: undefined, skipped: summary.skipped.length }, null, 2));
if (summaryFile) {
  const { writeFileSync } = await import('node:fs');
  writeFileSync(summaryFile, JSON.stringify(summary, null, 2));
}
process.exit(summary.problems.length ? 1 : 0);
