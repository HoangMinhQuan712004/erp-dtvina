# Documents, catalogs, chains and data scope

The design is [docs/design/data-scope.md](../../docs/design/data-scope.md) and
[docs/design/permissions.md](../../docs/design/permissions.md); what was built and why it differs is in
[build-decisions.md](../../docs/design/build-decisions.md), phase 6.

## Declaring a type

- Declare each document type or catalog with `defineDocumentType()` and add it to `documentRegistryToken` from the
  feature's provider. Sources must be registered **before** the type that names them (that rule keeps the type graph
  acyclic), so register a subsystem's types in chain order.
- Give the type its identity tone (docs/design/visual-language.md, "Gán màu cho từng thứ"): `tone` in the definition
  (one of `DOCUMENT_TONES`, `server/documents/tone.ts`), or none to take its subsystem's. A feature that adds a
  subsystem declares that subsystem's tone once with `registry.declareSubsystemTone(subsystem, tone)`, the same tone as
  the subsystem's module on the rail (`withTone`); give a type its own tone when two types of one subsystem sit side by
  side. Without either the tone is hashed from the key, exactly as the client's `toneOf`. `registry.toneOf(type)`
  resolves it; the type description and `GET /api/search` (groups and exact items) carry it, and the client draws it
  through `documentTypeTone(type, tone)`. The tone lives in code, not in the type's table, so it needs no migration.
- Registration creates the composite `doc.<key>` (standard actions, the type's own actions, `group.<g>.view|edit` per
  information group), its row on the role page and its audit object type. Never write grants on its collection by hand.
- Read and write records through `documentServiceToken` or `/api/documents/:type/records`. Never query a document
  table around the service: the service applies the role scope, the automatic sources, hidden groups and the status
  rules together.

## The table of a type

Its migration (self-contained, like every migration) spells out the common columns next to the type's own fields:
`number`, `numberingSeriesId`, `referenceNo`, `unitId`, `ownerId`, `createdById`, `updatedById`, `status`,
`paramVersionId` (`string(64)`, nullable: the parameter version the document runs on), `lifecycleVersion`
(`integer`, nullable), `searchText`, `createdAt`, `updatedAt` and five `text` scope lists `scopeUsers`, `scopeUnits`,
`viewerUsers`, `approverUsers`, `workUnits`, plus the process columns of [process.md](process.md) (catalogs: `code`,
`active`, `searchText` and no lists or status; see `DOCUMENT_COLUMNS` / `CATALOG_COLUMNS` in
`server/documents/registry.ts` and the fixture `tests/server/documents-fixture.ts`). `DocumentService.create` writes
`paramVersionId` and `lifecycleVersion` on every insert, so a table without them cannot take a document.

- **Every document and catalog table has an index on `(createdAt, id)`**, in that order
  (`c.index(['createdAt', 'id'], { name: 'ix_<table>_created' })`): the list's default order is newest first, then
  `id` in the same direction (the service runs `id` the way the first sort key runs), so reading the index backwards
  gives a page in order at any depth with no extra sort (docs/design/perf-database.md 1c). It also serves the
  `createdAt` filter. A plain `(createdAt)` index does not satisfy it; `tests/server/documents-indexes.test.ts` checks
  every registered type for exactly these two columns.

- **A catalog table has a unique index on `code`** (`c.unique(['code'], { name: 'uq_<table>_code' })`), which also
  serves the `code` filter: the last guard of numbering ([numbering.md](numbering.md)). Documents are guarded by the
  registry's unique `(type, number)`.

- The lists are `|id1|id2|` text, sorted and unique (`toTokens`), because a record-access scope accepts plain
  conditions only, never `$json*`; a scope is `LIKE '%|id|%'`. Only `chain.recompute` rewrites
  `scopeUsers`/`scopeUnits`. The one exception is `DocumentService.create`, which inserts their starting values
  (`|creator|owner|` and `|unit|`) and calls `recompute` only when the new document is linked to sources; a document
  linked to nothing keeps those values, which are already its whole scope.
- **On PostgreSQL the migration must add a trigram GIN index on each of the five lists**; without them a personal list
  takes 65–95 ms at 100 000 rows, with them 6 ms (scripts/bench/scope.mjs). The framework migration enables
  `pg_trgm`. In the type's migration:

  ```ts
  if (connection.dialect === 'postgres') {
    const knex = await connection.client<Knex>();
    for (const column of [
      'scope_users',
      'scope_units',
      'viewer_users',
      'approver_users',
      'work_units',
    ])
      await knex.raw(
        `CREATE INDEX ix_<table>_${column} ON <physical table> USING gin (${column} gin_trgm_ops)`,
      );
  }
  ```

  Spell out the physical table and column names the builder generated (snake case with `underscored`), and drop the
  indexes in `down`. Name the operator class with the schema of the `pg_trgm` extension
  (`SELECT extnamespace::regnamespace FROM pg_extension WHERE extname = 'pg_trgm'`): it need not be on the
  connection's search path, as in an isolated test schema (see `202611211500_audit_v2.ts`).

## Catalog links, choices, deletion (docs/design/catalogs.md)

The real catalogs are in `server/catalogs/types.ts`.

- `type: 'catalog', catalog: '<key>'` holds the id (`string(64)`) of a record of a catalog **registered before** this
  type, which must have a string `name` field outside information groups. A value being set must name a record in use
  (400 `REF_NOT_FOUND` / `REF_INACTIVE`); one the record already holds, in the header or on any line, may stay turned
  off. The service locks the named rows in the write transaction; never write such a column around it.
- `type: 'choice', options: [{ value, title }]` (title is a translation key), optional `default` applied on create.
  `min` and `max` limit `integer` and `decimal` (400 `INVALID_VALUE` on the field; a `max` below `min`, or on any other type, is refused at registration). A `boolean` field may declare `default: true | false`; the description sends it as the text "true" or "false". `digits: [precision, scale]` on a `decimal` repeats its migration column and refuses a value the column would round or cut (a JSON number past 2^53 must come as text). A required field cannot be emptied on update.
- Both filter with `eq`, `ne`, `in`, `notIn`, `empty`, `notEmpty`; never `contains`.
- The migration indexes **every catalog column, filterable or not** (deletion looks it up), led by it on a line table,
  and declares for each header one `belongsTo('<field>Record', <collection>, { foreignKey: '<field>', targetKey: 'id',
constraints: false })`: the list sorts the column by the named record's code through it.
- Reads return `refs.catalogs[<catalog>][<id>] = { code, name, active }`, without asking for view on that catalog.
  `GET /api/documents/:type/options/<field>` (or `<line>.<field>`) lists records in use for a picker, by code, an exact code first.
- A catalog may have lines: data of the record only (no quantities, sources or process). `unique: ['<field>']` on a
  line table refuses a repeated value (400 `DUPLICATE_LINE`) and needs a unique index on `(documentId, <field>)`. A line
  error names `lines.<key>.<index>.<field>`.
- `DELETE` removes a catalog record and its lines; 409 `RECORD_IN_USE` with `metadata { count, capped, usages }` while
  any registered type names it. Turning it off or on is `PUT .../records/:id/active` (permission `update`); a
  turned-off record cannot be edited.
- A catalog's pages have no page grant: its list route is `authz: { composite doc.<key>, view }` and opens for anyone who
  may view the catalog, whatever the record scope (owner decision 2026-11-25). The browser learns that from
  `GET /api/documents` (`DocumentService.viewableTypes`), see `.agents/rules/shell.md`, "Document view access".
  The same list answers every other `doc.*` action on the client: use `useDocumentCan(key, action)`, never `useCan`.

## Tree catalogs (accounting-plan.md, B1)

A catalog is a tree the way ERPNext's NestedSet doctypes are (`frappe/frappe/utils/nestedset.py`): `tree: { parentField,
groupField, blockGroupWhenUsed? }` on its declaration, with a parent field that names the catalog itself
(`parentItemGroup`) and a boolean group flag (`isGroup`). Item groups, customer groups and territories are trees
(`server/catalogs/types.ts`); the accounts, cost centres and supplier groups will be, with the same declaration. The
logic is `server/documents/tree.ts`, called by `DocumentService` inside the write transaction; each function names the
nestedset.py lines it ports.

- **The table** (migration `202611270900_catalog_trees.ts` is the model, self-contained as always): `isGroup` (boolean, not
  null, default false), the parent column (`string(64)`, nullable, no foreign key, with the `belongsTo('<parent>Record')`
  every catalog column has), `lft` and `rgt` (integer, not null), `oldParent` (`string(64)`), indexes on the parent, on
  `isGroup` (a filterable field) and on `(lft, rgt)`, and one root created by the migration: a group with no parent, no
  code, `searchText` `||<name without accents>|`. `lft`, `rgt` and `oldParent` are never fields: not read, not filtered,
  not written by a client (`TREE_COLUMNS`, reserved names).
- **Rules**, as in ERPNext: one root (`validate_one_root`); a record saved without a parent takes the root (`validate` of
  customer_group.py, item_group.py, territory.py), the root itself none; the parent must exist, be a group
  (`TREE_PARENT_NOT_GROUP`) and not be the record or below it (`TREE_LOOP`); a record with children cannot be deleted
  (409 `TREE_HAS_CHILDREN`, checked before the "in use" rule, which still applies) nor stop being a group
  (`TREE_GROUP_HAS_CHILDREN`); `blockGroupWhenUsed` (customer groups) refuses making a record a group while another
  catalog names it (`TREE_GROUP_IN_USE`); a changed parent moves the whole subtree (`moveNode`, `update_move_node`).
  `lft`/`rgt` stay exact after every add, edit, move and delete. Unlike ERPNext, deleting closes the gap instead of
  leaving a hole.
- **Concurrency**: every write that changes a tree's shape takes `lockTree` first (the root rows `FOR UPDATE`; a PostgreSQL
  advisory transaction lock when there is no root; SQLite has one writer), before any other row of the write is locked.
  Reading the nodes goes through the transaction (`treeSql(tx, type)`), never the root connection: on SQLite that waits
  forever.
- **Pickers** (`GET /documents/:type/options/:field`, ERPNext filters only here and the server accepts any value): the
  tree's own parent field lists groups, without `exclude=<id>` and everything below it; a field naming a tree catalog
  from another type lists leaves only (customer.js 240 to 254, item.js 76) unless the field says `treeNodes: 'any'`;
  `purpose=filter` lists every node. The client's `CatalogPicker` takes `query` for these parameters.
- **Branch filter**: `descendants: true` on a condition of a field naming a tree catalog (`eq`, `ne`, `in`, `notIn`)
  takes the given records and everything below them (ERPNext's "descendants of (inclusive)"), expanded from the nested
  set in one query, up to 2 000 records (`INVALID_VALUE` past it).
- **Reading the tree**: `GET /documents/:type/tree/children?parent=<id>` (roots without `parent`, `limit` up to 500,
  `hasMore`) loads it level by level; `GET /documents/:type/records/:id/ancestors` gives the chain root first. Both need
  view on the catalog, whatever the record scope, like a picker. The "Cây" screen (`client/pages/catalogs/tree/`, accounting-ui.md section 1) is built for the six tree catalogs (`tree` in `config.ts`): `model.ts` holds the pure state (nodes, branches, open set, `flatten`, `levelOf`), `use-tree.ts` loads branches lazily and drives Mở hết / search reveal, `catalog-tree.tsx` is the treegrid, toolbar (same `DataTableSearch` and outline buttons as every table) and the phone one-level view, `tree-actions.tsx` and `move-dialog.tsx` the row menu. A new tree catalog needs only `tree: {...}` in its config; the choice is remembered per viewer in localStorage.
- Tests: `tests/server/catalog-trees.test.ts` (checks the nested set is exact after every step) and
  `tests/database/catalog-trees-migration.test.ts`.

### Several roots and per-type rules (accounting-plan.md, B2)

- `tree: { multiRoot: true }` (`treeOf(key, { multiRoot: true })`): a tree may have many roots, as ERPNext's chart of accounts has
  one per root type. A new record then has no default root parent, and `assertOneRoot` is skipped. Only the chart loader makes
  roots; the type's own rules say who may add one. Every other tree keeps one root.
- **A document made, approved or cancelled inside another document's transaction** (ERPNext does the child in the parent's
  database transaction, e.g. `make_exchange_gain_loss_journal`, `reconcile_dr_cr_note`, `book_deferred_income_or_expense`,
  `depreciate_asset`; erp2 until 2026-11-30 made it before or after the parent's transaction and a failure left the two out of step).
  Inside `DocumentService.join(tx, work)` the application's default root connection answers `tx` (`server/shared/joined-transaction.ts`,
  an `AsyncLocalStorage` per call chain): `create`, `transition`, `cancel`, `remove` and every read they make (scopes, organisation,
  numbering plan, the caller's permissions) use that one connection and their own transaction becomes a savepoint. Without it a call
  made from inside a transaction waited 60 s for a second pool connection (SQLite has one) or, on PostgreSQL, could not see what the
  parent wrote. Use it in a `DocumentRules.afterCreate`, an `onStep` hook, a posting listener or `useBeforeApproval`; `tx` is the
  transaction you were given. A child that fails throws and takes the parent with it, unless the parent catches the error: the child's
  own savepoint has gone back and the parent goes on (`tests/server/documents-nested-transaction.test.ts`). Permissions are checked as
  for any call, so the person who takes the parent's step needs the child's permission too. Do not use `tx.afterCommit` to make a
  document unless ERPNext itself enqueues it after the commit (a Process Subscription's run, Frappe Auto Repeat's job).
- `DocumentService.useRules(typeKey, rules)` (`server/documents/rules.ts`) gives a type its own checks: `prepare(caller)` reads
  before the transaction, then `beforeCreate`, `beforeUpdate`, `afterUpdate`, `beforeRemove`, `beforeActive` run inside it with
  the write's `tx` (and `lockTree` already taken for a tree type). A rule throws `DocumentError`; accounting's are
  `AccountingError` (`ACCOUNTING_*`, see [accounting.md](accounting.md)). It returns the way to remove the rules.

### Rules that see lines and filter a picker (accounting-plan.md, B3a)

`DocumentRules.lines(context, { id?, before?, values, lines })` runs after `beforeCreate`/`beforeUpdate` and before the lines are
checked against their declaration, so a rule can read and rewrite the rows being written (`fetch_from`: the rows of a payment
terms template copy fields from the term they name). `lines` is `undefined` when a save sends none. A catalog link may also
declare `pickWhere: { column: value }`: its picker lists only records of the target whose column holds the value (ERPNext's
`set_query`, e.g. a supplier's price list is a buying one); it is the picker's filter only, the rule that refuses a wrong value
is the type's own. The providers register in the order Accounting, Catalogs, Purchasing, because a catalog can only name
types registered before it.

### Late links and picker alternatives (accounting-plan.md, B3b)

A catalog field may declare `late: true` when the type it names is registered after it (a price list names items, an item's
defaults name a price list): `DocumentRegistry.add` keeps the link open and validates it, a catalog with a plain `name`, when
the target arrives; `unresolvedLateLinks()` lists any that never did and must be empty once the application has started.
`pickWhere` values may be a list (the column holds any of them). `pickWhereAny` is a list of alternative `pickWhere`
objects, at least one of which must hold (ERPNext's `get_expense_account`: an expense account, or one of a valuation type).
Both only filter the picker; the type's rules refuse a wrong value.

## Filters and line tables (phase 6g)

- A list filters only on the common columns (`DOCUMENT_FILTERABLE`: status, number, createdAt, ownerId, unitId;
  `CATALOG_FILTERABLE`: code, active, createdAt, ownerId) and on fields declared `filterable: true`; anything else is
  400 `FIELD_NOT_FILTERABLE`. Mark the fields the type shows in its list. Sorting is not limited by `filterable`.
- `ref: 'user' | 'unit'` on a string field that holds an id: `@me` then means the caller, and a unit condition with
  `descendants: true` takes every unit below from the organisation snapshot (no query). `ownerId`, `createdById`,
  `updatedById` and `unitId` are refs already.
- `in` / `notIn` take a list of at most 100 strings; `notIn` keeps rows with no value.
- A line table is declared in `lines` (key = the relation name). The document collection's migration declares a
  `hasMany` named after the key to the line collection; a filter `<key>.<field>` becomes `EXISTS` over that relation
  and only narrows the document scope. One collection, document or line, belongs to one type.
- **Every filterable column needs an index in the migration**, led by that column; each line table needs an index on
  its foreign key and on each filterable field (led by it, the foreign key second). On PostgreSQL a free-text field
  (string or text without a ref, filtered with "contains") also needs a trigram GIN index on `lower(column)`, because
  the repository compiles "contains" as `lower(col) like lower(?)`:
  `CREATE INDEX ix_<table>_<column>_trgm ON <physical table> USING gin (lower(<column>) gin_trgm_ops)`.
  `tests/server/documents-indexes.test.ts` checks every registered type against its real indexes.

## Search (phase 6h)

- Every document and catalog table has a `searchText` `text` column (in `DOCUMENT_COLUMNS` / `CATALOG_COLUMNS` and
  `INTERNAL_COLUMNS`: never returned, never filtered on directly). The service writes it in the same statement as the
  values on create and update: `|number|referenceNo|<searchable fields>|` (catalogs `|code|…|`), each part through
  `normalizeSearch` (no accents, "đ" as "d", lower case). See `server/documents/search.ts`.
- Declare `searchable: true` on the string or text fields a person types to find a record (name, title, partner name).
  Not on a field of an information group (refused), not on a ref, not on a line field.
- **Anything else that writes the number, the reference, the code or a searchable field must rewrite `searchText` with
  `searchTextOf(type, record)` in the same statement** — the numbering of a later phase included.
- Changing which fields are searchable on a type that has data needs a backfill of `searchText` in a new migration,
  spelled out in SQL for the columns of that moment (a migration never imports the evolving declaration).
- On PostgreSQL the migration adds `CREATE INDEX ix_<table>_search_text ON <physical table> USING gin (search_text
gin_trgm_ops)`; `tests/server/documents-indexes.test.ts` checks it when it runs on PostgreSQL.

- A list may ask `comments=true` for `commentCounts` (id to number of comments, ids with none absent): one grouped read of
  `recordComments` for the page, never one per row.

## Global search (phase 6l)

- `GET /api/search` (`server/documents/global-search.ts`) runs `DocumentService.list` with `q` on every registered type
  the caller may view, so it needs nothing per type; set `globalSearch: false` on a type that should stay out of
  Ctrl+K. Never add a shared search table: it would have to recompute every scope.
- `list` takes an optional connection (`{ connection }`) so global search can read inside a transaction with a local
  `statement_timeout` on PostgreSQL; any other caller leaves it out.

## Rules the service keeps

- 404 for a record outside the view scope, 403 when visible but the action is not granted; a denied row in the audit
  trail only for a record that exists.
- Resolve authorization and the organisation snapshot before opening a write transaction: on SQLite the transaction
  holds the only connection, and a read through the root connection inside it waits forever. Write standalone audit
  rows after the transaction ends.
- List totals are capped at `TOTAL_CAP` (1 000, `totalCapped`); show "1 000+". A page reads `limit + 1` records and
  answers `hasMore`; it counts only when asked (`count: true` in `DocumentService.list`, `count=true` on
  `GET /api/documents/:type/records`, which by default counts on the first page alone; docs/design/perf-database.md 1a).
  A list keeps the total of its filter, search and sort while it turns pages (`useKeptCount` before the request,
  `useShownCount` on the response, `client/hooks/use-kept-count.ts`) and drives "next" from `hasMore`. Each page read
  is checked against the kept total: the last page with rows gives the exact total; a page with more after it where
  the kept total ended, or an empty page past the first, asks `count=true` again for that position. Every list of a
  type's records does this, the type tab of the search page included (`client/pages/search/type-results.tsx`); never
  send `count=true` on every page. A server caller that shows a total passes
  `count: true` (global search, the Excel export's probe, the run history).
- **A rule's refusal names its reason and its cell.** A hook of `useRules` refuses by throwing a `DocumentError` (the
  accounting ones `AccountingError`, reason `ACCOUNTING_*`) with `field`: a header field, or `lines.<line>.<index>.<field>`
  for a cell of a line table (the index counts from 0). The API answers `error.reason` (the rule's own, never a generic
  one), `fieldViolations[0].field` (that path) and `error.metadata.location` = `{ field, line?, row? }` (`fieldLocation`
  in `server/documents/values.ts`; `row` counts from 1, as the form shows it), so a form shows the message at the cell
  without parsing the path. The same for a step: a `ProcessRule` (`rules.submit` and the other ruled steps) returns
  `{ code, message, field? }`; a `code` starting `ACCOUNTING_` becomes the error's reason and `field` its location
  (`server/process/rule-location.ts` carries the field past the lifecycle, which keeps only code and message in a blocker).
  Any other code stays `RULE_REJECTED` with no location. The disabled button shows `message` only. A hook that throws a
  plain `Error` is a 500, not a refusal.
- Approvers (`approverUsers`) see every information group of their document; viewers (`viewerUsers`) and coordinators
  (`workUnits`) see what their roles show.
- `authz.can()` is false for a conditional (database) decision. To ask "has this group or action at all", use
  `authorize()` and accept anything but `deny`.

## Submission keys

Each route below requires an `Idempotency-Key` (400 `OPERATION_KEY_REQUIRED` without one) and joins the submission
receipt inside the service's own transaction: the same key answers the first result again with
`Idempotency-Replayed: true`, a changed request under it is 409 `OPERATION_CONFLICT`. The receipt helper and its rules are in `server/shared/operation-receipt.ts` and [architecture.md](architecture.md), section 5.

- `POST /documents/:type/records` (`create`), `PATCH .../records/:id` (`update`), `DELETE .../records/:id`
  (`remove`), `POST .../:id/cancel`,
  `POST .../:id/transitions/:name` and `POST .../:id/duplicate`. A replay checks the caller's current role scope
  again (`stillMay`). A step without its own `requestId` uses the key as the request id, and the cancel step and
  Nhân bản hand their call down to `cancel` and `create`, so the inner write is the same receipt.
- Left out, naturally idempotent: `PUT .../:id/owner` and `PUT .../:id/active` (setting the same value changes
  nothing) and `POST .../draft`
  (a read).
- Client: the record page (`client/components/record-page/record-page.tsx`, one controller each for steps, Nhân bản
  and Xoá) and Gửi duyệt/Thu hồi (`client/components/approval/submit-actions.tsx`) send the key from
  `useSubmission`. No screen calls create or update yet; a record form must do the same.
- Tests: `tests/server/submission-receipts.test.ts`.

## Naming, duplicates and the disable flag (danhmuc, 2026-11-30)

`DocumentTypeDefinition.naming` (`server/documents/naming.ts`) names a record by its fields; `claimName` in `DocumentService` compares accent- and case-insensitively through the first segment of `searchText` and refuses (`NAME_TAKEN`) or suffixes ` - N` (customer). `canDisable: false` (`NO_DISABLE_FLAG` in `server/catalogs/types.ts`, mirrored by `canDisableCatalog` in the client config) marks a doctype with no `disabled`/`enabled` box: `setActive(false)` is refused and the client hides Ngừng dùng. A catalog needs `canDisable: false` unless its ERPNext doctype has that box. Tests: `tests/server/catalog-naming.test.ts`.

## Cancel and Amend (khung-1b, 2026-12-01)

A draft is never cancelled: `draft` is not in `CANCELLABLE_STATUSES` (`registry.ts`), as Frappe refuses docstatus 0 to 2 (`document.py:1809`); a draft is deleted. Amend opens a new unsaved form: `GET /documents/:type/records/:id/amendDraft` returns the cancelled record's values and lines without its number, `?amend=<id>` opens the create form on them, and only Save posts `amendedFrom` to `POST /documents/:type/records`, which names the record `name-1` (then `-2`). `docRegistry.amendedFrom` is unique, so a cancelled record is amended once. Closing the form leaves nothing behind. Each create screen reads the param through `useAmendDraft` and shows `AmendNote`.
