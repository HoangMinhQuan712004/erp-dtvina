# The patched `@nocobase/db`: shared Collection resolutions

> **Status 2026-12-08 (`@nocobase/db` 1.0.0-beta.32, template 2.0.0-beta.11).** The shared-resolutions patch described below is
> dropped: beta.32 ships its own `TransactionCollectionCache` and `CommittedCollectionCache`, which share resolutions across
> transactions and savepoints and publish them at COMMIT, the problem this patch solved. Only one change stays in
> `patches/@nocobase__db@1.0.0-beta.32.patch`: the `snakeCase` memo (`dist/src/naming/utils.js`), because upstream still
> recomputes the name for every selected column. The sections "What the patch does" and the rules about invalidation
> are kept as the description of the behaviour `tests/database/collection-cache-patch.test.ts` guards; if that test fails on
> a later `@nocobase/db`, the upstream cache lost the property, and the patch has to come back.
>
> One reason line per patch of the other packages: `@nocobase/authorization` (beta.19, `patches/@nocobase__authorization@1.0.0-beta.19.patch`)
> and `@nocobase/app-plugin-authorization` (beta.44) are re-made because upstream still clones the grant table on each check
> and still rebuilds `describeCollection` per check (both measured as top lines of `GET /api/documents`).

`@nocobase/db` 1.0.0-beta.29 builds a new `CollectionRegistry`, with an empty cache, for every transaction and savepoint. Each transaction therefore read the metadata document and inspected the physical table again for every Collection it touched: about 17 ms per inspection on PostgreSQL, and two per record in an Excel import, one transaction per record. A 5 000-row import took 218 s on PostgreSQL against a 120 s budget. The owner chose to patch the package (2026-11-21) rather than lower the import limit.

## What the patch does

`patches/@nocobase__db@1.0.0-beta.29.patch`, declared under `patchedDependencies` in `pnpm-workspace.yaml` with the exact version, adds one file and hooks three upstream files (reorganised 2026-11-23, docs/design/perf-database.md section 8, same behaviour):

- `dist/src/collection/registry/shared-resolutions.js`, a file of its own: all the logic and its reasons (`SharedCollectionResolutions`, `freezeResolution`, the registry's sharing methods installed on `CollectionRegistry`, the reuse before a load, and the four transaction steps begin, confirm, rollback and commit). A new file always applies on upgrade.
- Hooks of one to a few lines, each marked `PATCH`, on `collection/registry/registry.js` (four per-transaction fields, `get()`, the reuse and record in `getResolutionInternal()`, freezing in `scan()`, `dropShared()` in `invalidate()`/`invalidateAll()`, `installSharedResolutions()` at the end), `database/internal/knex/connection.js` (the shared set per root connection, the registry options, the four transaction calls, the schema-execution callback of `LazySchemaAdapter`) and `metadata/internal/database-document-store.js` (`observedVersion`, `readCurrentVersion()`). The file's header lists every hook.

- Each root `KnexDatabaseConnection` owns one `SharedCollectionResolutions`. Its transactions and savepoints read it. Nothing is shared across connections, tenants or processes.
- A transaction registry takes a shared resolution only when all of these hold:
  - its metadata binding was prepared before BEGIN and the naming cache generation is still current, which is the rule the naming snapshot already follows;
  - the entry was read under the metadata version this transaction reads;
  - neither the transaction nor an enclosing one has invalidated anything or executed schema operations.
- A savepoint starts from its enclosing transaction's naming index and metadata version, and reads what the enclosing transactions already resolved (their local cache and pending loads) before the shared set. This matters because `@nocobase/lifecycle` opens a savepoint inside every document save: without it each save re-read the metadata and inspected two tables again (about 55 ms a document on PostgreSQL).
- A transaction's own resolutions are published only after the outermost COMMIT. A released savepoint hands its loads to the enclosing transaction, which publishes them with its own; a rolled-back savepoint hands over nothing. Before the outermost COMMIT the metadata version is re-read; entries whose version changed are dropped. An entry is also dropped if any root invalidation happened since it was loaded. A rollback publishes nothing.
- A resolution is cloned once when it is loaded and then deep-frozen, and `collections.get()` returns that frozen definition instead of a `structuredClone` per call (about 1.6 ms a record in an import). `getResolution()`, `getPhysical()` and `scan()` still return copies. Searching every `@nocobase` package and the application found no caller that mutates what `get()` returns: they read fields, filter, spread or serialise it. Should one appear, the mutation now throws a `TypeError` in strict-mode code rather than silently changing a private copy; copy the definition first (`structuredClone`) at that call site.
- Everything shared is dropped by:
  - any invalidation of the root registry: a committed metadata or builder change, a migration or rollback run (the migrator invalidates everything after it), `disconnect()` or `resetManagedSchema()`;
  - any schema operation executed through the connection's schema adapter. This includes a transaction that ran one, both at COMMIT and at rollback, because MySQL commits DDL at once.

## What it does not cover

- **Raw DDL through `connection.client()` outside a migration.** It was already invisible to the root registry's cache upstream. Call `connection.collections.invalidate(name)` after it. Inside a migration the migrator's invalidation covers it.
- **Raw DDL from another process,** such as a migration run by a separate CLI while the server is up. Builder and metadata changes are safe because they change the metadata version that every transaction reads. Raw DDL leaves that version unchanged, so restart the server after such a migration, as the root registry already required.

## Tests

`tests/database/collection-cache-patch.test.ts` covers:

- reuse;
- a migration through the builder, then one by raw DDL, each followed by a transaction writing the new column;
- builder changes at the root and inside a transaction;
- a rolled-back DDL transaction and a rolled-back savepoint;
- metadata changes;
- an invalidation during a transaction;
- concurrent transactions;
- a rolled-back transaction publishing nothing;
- savepoints: reading the enclosing transaction's resolutions, publishing a released savepoint's loads only after the outermost COMMIT, a rolled-back savepoint or outer transaction publishing nothing, DDL and metadata changes inside a savepoint;
- the frozen definition from `get()` and the copy from `getResolution()`.

With `SharedCollectionResolutions.clear()` turned into a no-op, the raw-DDL step fails with `Field "rawNote" does not exist`. Run the test on SQLite and on PostgreSQL. It also passes on MySQL 8.0 (2026-11-21, with the Excel and documents server suites); MSSQL and Oracle are not verified yet. MySQL, OceanBase and Oracle commit DDL at once, so a schema change inside a transaction survives its rollback there with or without the patch: the two rollback-DDL tests then assert only the cleared shared set and a fresh resolution (`ddlCommitsAtOnce`). To run on a dialect, start one throwaway container and set the variables of `@nocobase/db-testing`'s README with `NOCOBASE_TEST_DB_DIALECT`; `storage/ui-workflow/excel-import-export/scripts/dialect-run.sh` does this for mysql, mssql and oracle and removes the container afterwards.

## Upgrading `@nocobase/db`

The patch must be re-made or dropped on every `@nocobase/db` upgrade. Keep the exact version in `patchedDependencies`: `pnpm install` then stops when the patch no longer applies, whereas a patch keyed by name alone that fails is skipped silently unless `ignorePatchFailures: false` is set.

1. Before changing anything, run `node scripts/check-db-patch.mjs <new version>`. It takes the unpatched package of that version, checks every hunk with `git apply --check`, prints each failing hunk with the lines around its place in the new file, and prints how the new version builds a transaction's `CollectionRegistry`. It changes nothing in the application.
2. If the new version shares resolutions with transaction registries itself (a cache handed from the root connection to `new CollectionRegistry` in `database/internal/knex/connection.js`), delete the patch file and its `patchedDependencies` line, keep the test, and run it.
3. Otherwise:
   - run `pnpm patch @nocobase/db@<new>`;
   - copy `shared-resolutions.js` over unchanged unless the script showed an API it uses changed, and redo the failing hooks by hand (every one is marked `PATCH`, and the file's header lists them);
   - run `pnpm patch-commit <dir>`;
   - delete the old patch file and its line;
   - run the test on both databases, then the Excel performance test (`tests/server/excel-performance.test.ts`, on PostgreSQL).

The owner decided on 2026-11-23 not to file the issue with NocoBase (docs/design/perf-program.md, item 9): the patch stays in the application, and this rule is how it is kept.

## Runtime columns (decided 2026-12-01, accounting dimensions)

An application table may gain or lose a column while the application runs, but only through the Collection Builder (`tx.builder.alterCollection`), never raw DDL, and in the transaction that saves the row that asks for it. The accounting dimensions do this (`server/accounting/dimension-schema.ts`, `.agents/rules/accounting.md` B11): creating a dimension adds one nullable string column to every table in `DIMENSION_TABLES`, deleting it drops them, as ERPNext does with a custom field per doctype. This is the one place the application departs from "a schema change is a migration"; the owner ordered ERPNext's behaviour, and the builder is what makes it safe with more than one process:

- A builder change moves the metadata version every transaction reads, so another process (not restarted) sees the new column on its next transaction. A second process sees the new FIELD of a registered document type only after its own `syncDimensionFields`, on its next `/api` request after the stamp `dimensions` of `erp_cache_stamps` moved (migration `202612141100_dimension_stamp`; the stamp rises when the dimension row commits, so the next request after the commit). `syncDimensionFields` reads each table's fields inside a transaction: read at the root, a second process keeps the table's old fields and never sees the new column (measured on two processes over PostgreSQL, 2026-12-13).
- Raw DDL for the partial ledger index (`gle_budget_<fieldname>`) goes through `connection.client()`; it is an index and changes no field, so the cache needs no invalidation for it.
- The column name is a scrubbed label (`^[a-z][a-z0-9]{0,39}$`), checked against every column the tables already have, so it is the same logical and physical name and cannot inject SQL into the index statement.
- `down` of the migration that introduced this (`202612010400`) restores the five fixed columns; a dimension made later has no migration of its own, so its column is dropped by that `down`.
- Tests: `tests/server/accounting-dimension-columns.test.ts` (seven dimensions, delete), `tests/server/accounting-dimension-two-process.test.ts` (a second application over the same database, started before the dimension exists), `tests/database/accounting-dimension-columns-migration.test.ts` (up, down, up).

## Other patches made for speed (2026-12-02, docs/design/perf-server.md)

- `@nocobase/db` patch also memoises `snakeCase` (`dist/src/naming/utils.js`, a Map of at most 50 000 names, emptied when full): the name conversion was a top CPU line of every query build. Same output.
- It also memoises the look-up of a field by walking a definition's fields (`fieldOfColumn` in `repository/internal/knex-execution-adapter.js`, `fieldsByName` in `query/internal/knex/adapter.js`, a `WeakMap` per definition): every selected column walked every field, and a record page bundle went from 355 to 260 ms. Same output (205 API answers compared). On a `@nocobase/db` upgrade, re-make it or check upstream looks fields up by name.
- `patches/@nocobase__authorization@1.0.0-beta.19.patch` (declared with the exact version in `pnpm-workspace.yaml`): `unsupported` and `composeComposite` read a resource's actions through `itemActionNames` and `peekAction` instead of cloning `items.get` (a structured clone of the grant table on each check). Marked `PATCH (erp2)`. On an `@nocobase/authorization` upgrade, re-make it the same way as the db patch above, or drop it if upstream no longer clones; run `tests/server/authorization-assignment-safety.test.ts` and `tests/server/permissions.test.ts`.
- `@nocobase/db` patch (2026-12-02): `getPhysical()` answers from the cached resolution instead of inspecting the table on every
  call (two statements on PostgreSQL; `lockRecords` did it for each catalog on every write). `load()` keeps the physical table in a
  non-enumerable `physicalSnapshot` of the resolution (copied and frozen by `freezeResolution`, so `getResolution()` is unchanged);
  a Collection that does not resolve falls back to the old inspection. Test: `tests/database/collection-cache-patch.test.ts`.
- `patches/@nocobase__app-plugin-authorization@1.0.0-beta.44.patch`: `describeCollection` (per-check metadata of a Collection) is made once
  per frozen definition (a `WeakMap`) and deep-frozen; it was the top line of `GET /api/documents`. A changed Collection is a new
  definition, so nothing goes stale. On upgrade re-make it like the others, or drop it if upstream caches; run
  `tests/server/documents-viewable.test.ts` and `tests/server/permissions.test.ts`.

## Running the tests on PostgreSQL

`NOCOBASE_TEST_DB_DIALECT=postgres` with a PostgreSQL 17 on `127.0.0.1:15432` (user and password `nocobase`, database `nocobase_collection_builder`; the defaults of `@nocobase/db-testing`). The harness gives every test file a schema of its own in that one database, but an extension belongs to the database, so test files running in parallel race on `CREATE EXTENSION IF NOT EXISTS pg_trgm` in the migrations ("duplicate key value violates unique constraint pg_extension_name_index"). Create it once before the run: `psql -c 'CREATE EXTENSION IF NOT EXISTS pg_trgm'`. Production is not affected: one process runs the migrations. Migration tests take 60 to 90 s each on PostgreSQL (the whole history is applied first), so run `tests/database` in shards (`--shard=i/6`), each under the 25-minute lock. A column that SQLite lets grow past its `length` fails here ("value too long for type character varying(n)"): a Link column is as wide as the id it links to (64).
