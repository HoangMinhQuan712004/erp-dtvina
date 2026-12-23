# The audit trail

How this application writes and reads `auditEvents` (docs/design/audit.md; build-plan.md phases 3 and 6j). The
service is `server/audit/service.ts`; routes are `server/routes/audit.ts`; refusals and the plugins' own writes come
from `server/audit/http-middleware.ts`.

## Writing a row

- Call `audit.record(tx, input)` with the connection of your own transaction, or `recordStandalone(input)` after it
  ends (refusals, failed sign-ins). Never read the organisation, the session or the permissions inside `record`:
  inside a transaction on SQLite a read through the root connection waits forever.
- Every row gets its subsystem and module from `classifyAudit` (`server/audit/modules.ts`): document types register
  `subsystem` and `module: doc.<key>` through `registerObjectType` (`server/providers/documents.ts`); administration
  goes to `settings` › one of `SETTINGS_MODULES`; `auth.*` to `settings` › `accounts`. A new kind of administration
  action needs a module key in `SETTINGS_MODULES`, its title `audit.modules.<key>` in the locales, and one of two
  ways to reach it: a rule in `classifyAudit`, or its object type registered from the feature's provider with
  `audit.registerObjectType({ type, subsystem: SETTINGS_SUBSYSTEM, module: '<key>' })`, as `work.step`
  (`server/providers/assignment.ts`), `excel.settings` (`server/providers/excel.ts`), the process, background-jobs
  and notification-settings providers do. The rules run first; a registered type is used when no rule matched.
  Rules changed after rows were written need a new migration to re-file those rows.
- The account (`username`, else email) comes from the session (`RequestCaller.account`); pass `actor.account` when you
  name another actor.
- The units are the person's at that moment, from `OrganizationService.peek()` — the snapshot already in memory, never
  a read. `recordStandalone` warms it first. A row written before any snapshot was loaded in the process has no units.
- A request with an API key records `apiKeyId` (the key is the session) and `apiKeyName`, read once per five minutes
  per key from the API Keys plugin's `apikey` table through the writing connection — the one read `record` may do.
- `searchText` is `|name|account|key|object label|ip|` through `normalizeAuditSearch` (no accents, `%`, `_` and `|`
  as spaces, so search words never need a LIKE escape).

## Actions the plugins answer (the outbox)

- `server/audit/http-middleware.ts` records what the plugins do on their own routes (sign-in, sign-out, password and
  session changes, `/api/users`, `/api/auth/api-key/`, `/api/authorization/`, role assignments). The plugins own their
  transactions, so these rows go through `auditOutbox` (migration `202611221200`): `audit.prepare(input)` before
  `next()` writes the provisional row (built then, with the request's caller, address and agent);
  `audit.settle(pending, rows)` after the answer writes the rows (the first takes the note's id) and deletes the note in
  one transaction. A failed settle keeps the built rows on the note (`final`); the sweep (`sweepOutbox`, every minute,
  notes older than two minutes) writes them, or the provisional row as `error` `OUTCOME_UNKNOWN` when there is no
  `final`, and never writes an id twice. A 5xx answer with nothing recorded is written as `error` `HTTP 5xx`.
- When `prepare` fails, an administration or password change is refused with 503 `AUDIT_UNAVAILABLE` before the plugin
  runs; sign-in and sign-out go ahead and write afterwards with `recordStandalone`. Refusals (`403`) change nothing and
  are written once, after the answer, without the outbox.
- A new plugin route to audit: add it to the middleware's tables so it gets a provisional row; never write its row only
  after `next()`. The app's own routes keep writing in their own transaction with `audit.record(tx, …)`.

Holding and releasing a purchase invoice's payment writes `accounting.invoiceHold` / `accounting.invoiceRelease` (object type `purchaseInvoice`) in the route's own transaction, with `details.releaseDate` and `details.reason`; a release also records the values it removed. The record page's Nhật ký tab words them in `activityLines`.

## Reading

- `GET /api/audit/events` pages by keyset. A sort is one of `AUDIT_SORTS`; rows are ordered by (column, time, id) in
  the chosen direction, and rows without a value come last, newest first, in both directions. Every sortable column has
  a (column, occurredAt, id) index; a new sortable column needs one in a new migration.
- A cursor carries its sort, order and a fingerprint of the filter; one used under another sort or filter is 400
  `AUDIT_CURSOR_MISMATCH`, and the page goes back to the first. `direction=prev` reads backwards from `prevCursor`,
  `direction=last` reads the end without a cursor. `total` counts to 1 000 (`totalCapped`), only when asked
  (docs/design/perf-database.md 6): `count` in `AuditQuery` (off by default, so the permission trail and the audit
  export never count; a record's Nhật ký tab shows a count on each of its filters, Tất cả, Sửa đổi, Chứng từ, Trạng
  thái, counted on the server with the first page only), `count=true` on the route, which by default counts a request
  without a cursor. The page keeps the first page's total while it turns pages (`useKeptCount` and `useShownCount`, as
  documents do: the rows before a page are those of the pages before its number), asks `count=true` for a link opened on
  a later page or when a page shows the kept total out of date, and `count=false` for the last page once it knows the
  total. `count` is not part of the cursor's fingerprint.
- Lists (`categories`, `actorIds`, `actions`, `unitIds`) are comma-separated, at most 100 values; units include their
  sub-units from the organisation snapshot unless `unitDescendants=false`.
- In the service only (not a URL parameter of `GET /api/audit/events`): `AuditQuery.objectIds` with `objectType` reads
  the rows of several objects of one type, at most `AUDIT_MAX_OBJECT_IDS` (500), through `ix_audit_events_object`;
  with `includeLinked` also the rows linking any of them (`pk_audit_links`). Tổ chức › Tổng quan reads a branch's
  recent `org.*` rows this way ([organization.md](organization.md)).
- Every row keeps the `requestId` of the request that wrote it. The permission trail groups the rows of one bulk
  change by it, or by time when each person was a request of its own (rule 2 of the owner's review in
  [components.md](components.md)). A bulk operation that should read as one line writes all its rows in one request,
  and no request writes two unrelated operations.
- `GET /api/audit/modules` lists the declared modules that have rows, one index probe each, kept for a minute.
- The filters' pickers use `GET /api/audit/options/people` (`UserDirectory`, disabled people included) and
  `GET /api/audit/options/units` (organisation snapshot, archived units included, with `parentId`): `?search=` matched
  word by word without accents, twenty results, id and name only, on `settings:audit.events` read alone. Never point an
  audit picker at `/api/erp/users` or `/api/org/units`: a viewer with only the audit permission is refused there.

## The page (phase 6k, client/pages/settings/audit/)

- The action filter lists the codes of `AUDIT_ACTIONS` in `model.ts`, grouped by module, because no endpoint lists
  them. A new action code written by the server must go there and get a name in `audit.actions` of the three locale
  files; `tests/client/app-locale-coverage.test.ts` reads the server's source and fails otherwise. A literal with an
  action's namespace that is not an action (an object type, a permission id) goes in that test's `notActions`.
- Each action type (`category`) has its own hue, `--audit-<category>` and `--audit-<category>-foreground` in
  `client/theme/themes/*.css`, which name identity tones (`--tone-*`, docs/design/visual-language.md). They draw the
  tile behind an action's icon (`ActionMark` in `parts.tsx`) and the type's pill in the drawer. A new category takes a
  tone of its own.
- The list's URL: `module` or `subsystem`, the advanced filter's `filter` and `q` (an old `preset=` is turned into its
  conditions on opening), `sort`/`order`, and the
  position `page`, `cursor`, `direction` (a cursor means nothing without its page; any change of filter or sort drops
  the position).

## Migrations on this table

The table grows to millions of rows. A migration that adds columns and fills them runs with `transaction: false`
(adding a column locks the table until commit), fills rows 1 000 at a time by primary key, and is safe to run again:
see `database/main/migrations/202611211500_audit_v2.ts`. On PostgreSQL name `gin_trgm_ops` with the schema of the
`pg_trgm` extension, which need not be on the connection's search path.

## The list opens on "Thay đổi" (2026-12-12, docs/design/soat-phien-truoc-lam.md)

`GET /api/audit/events?hideRoutine=true` leaves out successful `auth.signIn`, `auth.signOut` and `print.render`; a failed one stays. The list sends it by default and drops it with "Tất cả" (`view=all`), with any search, filter or link. The Kết quả and IP columns are hidden by default (a failure shows as a coloured label beside the action; the IP is in the row's detail); both stay in the column settings.

The first column of the list is a sentence ("Super Admin xoá mẫu in **Mẫu thử vòng 2**", kind and place under it, time at the right end); the person, unit, module, action and object columns are hidden by default and stay in the column settings. Every object label goes through `readableObjectLabel` in `audit/labels.ts` (type keys, numbering patterns, export file names and "notification id › channel" become names); a module never has to translate its own label, and a new writer that stores a code is shown readably without touching the row.

A row's sentence comes from `describeEvent` (`audit/sentence.ts`), which reads the before/after the row stores in `changes`; add a case there (and a `soatLam.audit.s.*` key in the three languages) when a new action's generic verb leaves the reader asking "what exactly changed". Identical rows next to each other (same person, sentence and object within 5 minutes) fold into one line on the loaded page only (`audit/grouping.ts`); cursors, counts and the Excel export are unchanged.
