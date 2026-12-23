# Architecture rules

The rules every new or changed feature follows so that it stays correct with more processes and does not become the
next bottleneck as data and users grow. This file is the law; the reasons, measurements and alternatives live in the
design documents it links to. [docs/design/architecture.md](../../docs/design/architecture.md) describes what exists
(components, request paths, background flows, state, the ranked bottlenecks of its section 6, cited below as "#n"), and
[docs/design/perf-program.md](../../docs/design/perf-program.md) holds the scale tiers, the order of work and the ten
items awaiting the owner.

## 1. How to use this file

Read it before designing or adding a route, a job or schedule, a cache, a list, a notice, a table or a client page
that loads data. Read the area's own rules file (section 3 names it) next, then tick the checklist at the end.

Every rule carries a status:

- **Now**: the code already does this, with the place it does it. Follow it as written.
- **Target**: designed in a `perf-*.md` document but not built. Never assume it exists. New code in that area must not
  make things worse than today, and must not build the Target either until the owner says "làm đi".
- **Pending owner decision**: tied to one of the ten open items in perf-program.md ("Cần chủ dự án quyết", cited as
  "owner item n"). Do not settle it in code.

When a rule here disagrees with the code, the code is the fact: report the mismatch instead of copying either side.

## 2. Shape of the system

Browser (React SPA, Service Worker for Web Push) → Caddy (TLS, compression, sends stored files on
`X-Accel-Redirect`) → Node process (Hono router, application routes, services, BullMQ workers, schedules, WebSocket
connections, in-memory caches, Logfire/OTel SDK) → PostgreSQL in production (SQLite on the dev machine), Redis (jobs,
schedules, queue, realtime Pub/Sub, locks), the local file disk, SMTP and push services, the OTel collector and SigNoz.
Details and the table of what each part keeps: architecture.md sections 1 and 7.

- **Now**: one pm2 process in fork mode (`ecosystem.config.js`), which serves requests and runs every job and schedule.
  All four Redis backends are registered (`server/plugins.ts:57-60`); sessions are stored in the database
  (`server/config/auth.ts:34`).
- **Target** (D4, D5 of [perf-multiprocess.md](../../docs/design/perf-multiprocess.md), tier 2): several web processes
  on their own ports behind Caddy with health checks, plus one background process that alone consumes jobs and
  schedules (`JOBS_REDIS_CONSUME=false` on the web processes). Not built.

**Invariant (applies Now):** new code must be correct when two or more processes run it at once, behind a load balancer
that may send consecutive requests of one person to different processes. Concretely: no correctness may depend on
memory of one process (sections 7 and 8), every job and schedule handler is idempotent and may run in any process
(section 6), and every handler is registered in every process.

## 3. Layers and boundaries

### Server

A request goes route → service → Repository or QueryAdapter.

- **Route** (`server/routes/`): mount `auth.required()` and `authz.middleware()` on the paths it owns, never
  `router.use('*', ...)`; validate input with `apiValidator()`; resolve the service from the container by its Token;
  call it; answer `{ data }` or throw `ApiError`. **Now**: `server/routes/documents.ts:315-319`; every file in
  `server/routes/` mounts its own guard on its own paths (for example `server/routes/excel.ts:275`). See
  [HTTP API design](../skills/nocobase-app-development/references/http-api.md) and
  [server routes](../skills/nocobase-app-development/references/server-routes.md).
- **Service** (`server/<module>/service.ts`, registered by `server/providers/<module>.ts`, listed in
  `server/providers/index.ts:19-36`): owns the domain logic, the transaction, the audit row and the notices. A route
  never opens a transaction or builds SQL itself.
- **Data access**: Repository with `withPolicy` for anything scoped by permissions (**Now**:
  `server/documents/service.ts:971`); QueryAdapter (`connection.query`) or knex for counters, locks and bulk statements
  inside the service. See
  [database and data access](../skills/nocobase-app-development/references/database-and-data.md).

Domain modules and who they may call. "Calls" lists the domain modules each one imports values from today (type-only
imports and provider constants left out); keep new imports pointing the same way. An import against this direction, or a
new cycle, is a design change to raise with the coordinator first. Notification scenarios also follow
[notification-templates.md](notification-templates.md); the files of comments live in
`server/record-page/comment-files.ts` and item pictures in `server/documents/attachments.ts` and follow
[files.md](files.md).

| Module        | Code                                           | Rules                                     | Calls                                                      |
| ------------- | ---------------------------------------------- | ----------------------------------------- | ---------------------------------------------------------- |
| audit         | `server/audit/`                                | [audit](audit.md)                         | telemetry                                                  |
| organization  | `server/organization/`                         | [organization](organization.md)           | shared, telemetry                                          |
| numbering     | `server/numbering/`                            | [numbering](numbering.md)                 | shared                                                     |
| documents     | `server/documents/`                            | [documents](documents.md)                 | audit, numbering, organization, process, shared, telemetry |
| process       | `server/process/`                              | [process](process.md)                     | documents                                                  |
| approval      | `server/approval/`                             | [approval](approval.md)                   | audit, documents, organization, shared                     |
| assignment    | `server/assignment/`                           | [assignment](assignment.md)               | approval, documents, organization, shared                  |
| record-page   | `server/record-page/`                          | [record-page](record-page.md)             | approval, documents                                        |
| import-export | `server/excel/`                                | [import-export](import-export.md)         | audit, documents, shared, telemetry                        |
| notifications | `server/notification-settings/`, `*/notify.ts` | [notifications](notifications.md)         | none                                                       |
| files         | `server/shared/file-transfer.ts`               | [files](files.md)                         | none                                                       |
| users         | `server/users/`                                | [users-permissions](users-permissions.md) | documents (search helpers), organization (tree), telemetry |
| permissions   | `server/permissions/`                          | [users-permissions](users-permissions.md) | documents, organization, users                             |

`documents` and `process` call each other as modules, but no file imports its way back to itself: `server/` has no
file-level import cycle. `process` takes from `documents` only `registry.ts` and `values.ts` (`DocumentError`,
`coerce`, the line input types; it imports only types, and `service.ts` re-exports it); `documents` takes
`declaration.ts`, `lifecycle.ts` and `documents.ts` from `process`. Never import `server/documents/service.ts` from
`server/process/`; a new cycle is a design change to raise first.
Several modules import constants from providers (`APP_NAMESPACE`, `appText` from `server/providers/audit.ts`, for
example `server/approval/notify.ts:14`; `ORG_SUBJECTS` in `server/permissions/service.ts:38`): an existing reverse
edge, not a pattern to extend. The organisation tree is read only through `OrganizationService` and the pure
functions of `server/organization/tree.ts`, never by querying its tables ([organization.md](organization.md), "Reading
the tree").

### Client

- **Now**: every page is declared in `client/routes.ts` (or a module's `routes.ts` it spreads) with a lazy
  `componentLoader` (`client/routes.ts:25`) and `authz` on the first page of each path; see
  [pages and routes](../skills/nocobase-app-development/references/frontend/references/page.md).
- **Now**: pages read through `useApiClient`; lists and records use `useListData` (`client/hooks/use-list-data.ts:58`),
  which defers reads while covered (`active`) and takes confirmed results from `announceDataChange`; the Inbox, Excel
  and assignment use React Query (`client/components/excel/model.ts:6`). Pages never call `fetch` for API data (the file
  previewer in `client/extensions/` fetches file bytes only).
- Shared UI comes from `client/components/` (`DataTable`, record page, route drawers); rules in
  [components.md](components.md) and [shell.md](shell.md).

## 4. The request path

- **Budget (Target, unmeasured)**: an ordinary user action stays under 300 ms p95 on the server; no action makes the
  person wait for other people's work; the event loop is never held more than 100 ms (perf-program.md, "Quy mô giả
  định"). End-to-end HTTP times on PostgreSQL have not been measured (architecture.md section 5), so treat the budget as
  the bar a new endpoint is measured against, not as a guarantee of today. **Now**: a request over 1 s is logged as slow
  (`server/telemetry/middleware.ts:14`).
- **No N+1 (Now)**: the number of queries of a request does not grow with the rows it returns. Read related names for a
  whole page in one query (the documents list does: about 7 queries warm for 10 and for 1 000 rows, asserted by
  `tests/server/documents.test.ts:553`). A new list or bundle endpoint gets the same kind of test.
- **Every list is bounded (Now)**: the validator caps the page (`limit` max 200 in `server/routes/documents.ts:184`, 100
  in `server/routes/audit.ts:137`); totals are counted up to `TOTAL_CAP` 1 000 by reading at most 1 001 ids
  (`server/documents/service.ts:214,1049`) and shown as "1 000+". Never an unbounded `findMany` or a full `count(*)` on
  a growing table in a request.
  **Exception (owner, 2026-12-01): accounting reports follow ERPNext and carry no row, column, year or page cap and no 413**
  (`query_report.py` reads everything). A big report is not cut; it becomes a Prepared Report when a run lasts over 15 s
  (`ReportRunService.read`, [accounting.md](accounting.md), "Báo cáo theo khung ERPNext"). The bound above is for the
  app's own lists and searches, not for the accounting reports.
- **Counting and paging (Now)**: a page reads `limit + 1` rows and answers `hasMore`; the capped count runs only when
  asked (1a and 6 of [perf-database.md](../../docs/design/perf-database.md)). Documents use `limit/offset` and count by
  default on the first page (`server/documents/service.ts:1029-1061`); the audit trail uses keyset paging and counts by
  default without a cursor (`server/audit/service.ts:1008`). The page keeps the first page's total while it turns pages
  (`client/hooks/use-kept-count.ts`). A new list counts only when asked and drives "next" from `hasMore`. **Pending
  owner decision** (owner item 5): cursor paging for documents (1b). A new large list follows the audit trail's keyset
  pattern where its sort columns are `NOT NULL`.
- **Every sort and filter has an index (Now)**: every filterable column has an index led by it, "contains" columns a
  trigram GIN on `lower(column)`, checked by `tests/server/documents-indexes.test.ts` ([documents.md](documents.md),
  "Filters and line tables"). A sort on a nullable column cannot use a plain index, because the Repository orders it
  with `CASE WHEN col IS NULL` (perf-database.md section 1). Every document and catalog table has a `(created_at, id)`
  index for the default order (1c, checked by the same test).
- **Data scope (Now)**: a document list's scope is plain conditions on the five `|id|` text columns with trigram GIN
  indexes, through `withPolicy`; never `$json*` in a scope ([documents.md](documents.md), "The table of a type").
  **Target** (2b, only if measurement at 1 million rows fails): `jsonb` arrays.
- **Authorization and the tree before the write (Now)**: resolve permissions and `OrganizationService.snapshot()` before
  opening a write transaction ([documents.md](documents.md), "Rules the service keeps"); on SQLite a read through the
  root connection inside a transaction waits forever. Code already inside a transaction that only reads the tree uses
  `snapshotFor(tx)` (one version query, the held snapshot when current; `server/organization/service.ts`
  `snapshotFor`), never `snapshotIn(tx)`, which is for organisation writes ([organization.md](organization.md)).
- **Timeouts**: **Now** global search runs each type in its own transaction with `SET LOCAL statement_timeout` 500 ms
  (`server/documents/global-search.ts:28,127`); there is no pool setting, so knex waits up to 60 s for a connection
  (`server/config/database.ts`, perf-multiprocess.md section 3). **Target** D6: pool acquire timeout 10 s; B4 of
  [perf-background.md](../../docs/design/perf-background.md): at most K types of global search hold a connection at
  once. Code that fans out queries in parallel (`Promise.all` over a list that grows) must bound the fan-out.

## 5. Writes and side effects

- **One transaction per business action (Now)**: the service writes the record, its lines, number, chain, progress and
  its audit row in one transaction (`server/documents/service.ts:1691-1889`). Audit rows go through
  `audit.record(tx, ...)` (`server/audit/service.ts:544`); refusals and failures after the transaction through
  `recordStandalone` (`:737`). Plugin routes that own their transaction are audited through the outbox
  (`server/audit/http-middleware.ts:279,325`). Rules: [audit.md](audit.md).
- **Locks stay in the database (Now)**: row locks `FOR UPDATE` (`server/approval/service.ts:1270`,
  `server/assignment/service.ts:616`) and the numbering counter's `INSERT ... ON CONFLICT ... RETURNING`
  (`server/numbering/service.ts:387`). The Redis lock is for work outside one transaction only
  ([redis-plugins.md](redis-plugins.md), Concurrency).
- **Submission keys (Now)**: standard Repository writes require an operation key
  (`server/providers/submission.ts:20-36`). Every custom route whose retry would write twice or repeat a side effect
  joins the receipt too: the route turns `Idempotency-Key` into an `OperationReceipt` (400 `OPERATION_KEY_REQUIRED`
  without one) and hands it to the service, which names the operation and its input, answers a retry from the receipt
  before any business check (`replayReceipt`) and runs its own transaction as a savepoint of the receipt's
  (`transactionUnder`), so receipt, business rows and audit row commit together (`server/shared/operation-receipt.ts`;
  for example `server/documents/service.ts` `create`, `server/approval/service.ts` `withRun`). Side effects after the
  transaction (Excel dispatch, delegation start) run only on the first execution. Comments and notification settings
  call `executeIdempotentMutation` directly (`server/record-page/comments.ts:216`,
  `server/notification-settings/service.ts:666`). The routes that joined are listed under "Submission keys" in
  [documents](documents.md), [approval](approval.md), [assignment](assignment.md), [files](files.md),
  [import-export](import-export.md) and [numbering](numbering.md); a route left out is naturally idempotent (a set to
  a value, a versioned reorder, a read) and says why there. The route checks the key's form and window before any work
  (`operationReceipt`), and expired receipts are pruned hourly in batches until none is left or 20 s have passed
  (`server/providers/submission.ts`). On the client every caller of such a route sends the key from
  `useSubmission().run(...)` or `useSubmissions().run(target, stamp, ...)` (`client/hooks/use-submissions.ts`), the same
  key for every retry of one click. A controller that lost an answer refuses other input until the same request is
  sent again, so: one controller per target (item, task, flow, file), replaced when the target's version or
  `updatedAt` changes; `settleSubmission` after a refused retry (a 4xx there means the first attempt did not commit);
  `ApprovalDecisionBar` mounted with `key={task.taskId}`; and `PendingSubmissionError` shown as `submission.pending`,
  never as a generic failure. See
  [submission protection](../skills/nocobase-app-development/references/submission.md).
- **Operation key (Now)**: the client makes it only with `operationKey()` from `#lib/server-clock`, never
  `${Date.now()}.${createUuid()}`: the server refuses a key from a device whose clock is wrong. The fetch wrapper there
  also moves the library's keys onto server time; an XHR upload does it itself (`comment-upload.ts`).
- **After commit (Now)**: `tx.afterCommit` hands the notice outbox's rows to the jobs backend
  (`server/approval/outbox.ts` `write`) and removes stored files of a deleted record
  (`removeAllOf`, `server/documents/attachments.ts`). `transaction()` resolves only after these callbacks, so the request waits
  for them, and a crash between COMMIT and the callback loses the callback's work. Put only short work there that is
  safe to lose or that a sweep repeats. Publish realtime events and cache invalidations after commit, never inside the
  transaction.
- **Outbox (Now)**: notices are written to `noticeOutbox` inside the business transaction (approval steps and
  reminders `server/approval/service.ts` `queue`, work changes `server/assignment/service.ts` `finish`, comments
  `server/record-page/comments.ts` `create`) and sent by one job per row of 200 after the commit, under a lease; the
  outbox sweep takes rows whose job never ran (perf-background.md B1; [notifications.md](notifications.md), "The
  outbox"). A new notice to people uses `outbox.write` with a handler for its source, never a new `afterCommit`
  loop.

## 6. Background work

- **When to make it a job**: anything that would make the person wait for other people's work (notices to a group,
  exports, imports) or that holds the event loop or a connection for long. **Now** examples: Excel tasks
  (`server/providers/excel.ts:208-211`), process follow-up actions (`server/providers/process.ts:61-62`), notice
  outbox rows (`erp2/notice-fanout` on executor `erp2.notices`, `server/providers/approval.ts` `startOutbox`),
  notification Deliveries (the plugin, on backend `notifications`).
- **Which backend (Now)**: everything goes through `@nocobase/jobs` (`getJobExecutor` / `getScheduleExecutor`) on Redis;
  never a raw `setInterval` or a BullMQ client in server code (none today: `server/` has no `setInterval`), because
  an interval runs once per process. Deliveries run on the `notifications` backend at concurrency 8 per process, notice outbox rows on
  `noticeOutbox` at 2 (`notification.outboxJobs`); Excel on the default backend at concurrency 1 ([notifications.md](notifications.md),
  architecture.md section 3). A new consumer that holds memory or a connection for long gets a backend of its own
  rather than raising the default's concurrency. **Target** B3: Excel on its own backend with a small and a large
  queue; **Pending owner decision** (owner item 7): one large Excel task per person at a time.
- **Idempotent and replayable (Now)**: a crashed process's job runs again after 30–90 s, and an interrupted job is
  replayed; handlers are idempotent by job id and publish after commit ([redis-plugins.md](redis-plugins.md), Jobs).
  Every process registers every handler, so any process may run any job.
- **Retry (Now)**: process follow-up actions 3 attempts, 30 s doubling (`server/process/lifecycle.ts:110`); notification
  Deliveries 3 attempts 15 s apart, unknown outcomes not retried (`server/config/notification.ts:12`).
- **Sweeps (Now)**: schedules run every minute on one process per tick, each in batches of `SWEEP_BATCH` 500
  (`server/approval/service.ts:82`, `server/assignment/service.ts:51`), one transaction per item. Notices they make go
  through the outbox (approval reminders, every work change); the notice outbox sweep (`erp2.notices`) requeues rows
  older than 3 minutes without a live lease, 500 per pass. **Target** B5: loop batches until done within 40 s, partial
  indexes on the due columns.
- **Event loop (Now)**: long loops yield (`yieldToEventLoop`, `server/excel/service.ts:2822`) and write progress at
  most every 700 ms (`:73`). A loop over a growing set must yield and must not hold the whole set in memory.
- **Excel (Now)**: a task runs as the person who started it, through `DocumentService` with the same scope and audit,
  one transaction per imported record ([import-export.md](import-export.md)). **Target** 5 of perf-database.md: export
  reads ids as a stream on PostgreSQL instead of one array (#9).
- **Background process (Target)**: D5, only the background process consumes. Code must not assume it runs in the
  process that served the request.

## 7. State and caches

A cache in process memory is allowed only when one of these holds: it checks a version or stamp read from the database
on every use, the data is immutable, or its TTL is short and the staleness it allows is acceptable and written down.
The process that writes clears its own entry at once. Permissions are never cached by TTL (perf-database.md section 7).

| Cache (Now)                      | Freshness                                 | Where                                            |
| -------------------------------- | ----------------------------------------- | ------------------------------------------------ |
| Organisation tree                | `version` once per request or transaction | `server/organization/service.ts:235-275`         |
| User directory                   | counter row by key once per request       | `server/users/directory.ts:64-72,142-155`        |
| Numbering patterns               | 30 s, cleared by the writer               | `server/numbering/service.ts:69`                 |
| Notification settings            | 5 s, cleared by the writer                | `server/notification-settings/service.ts:71,335` |
| API key names in the audit trail | 5 min                                     | `server/audit/service.ts:290`                    |
| Audit filter modules             | 60 s                                      | `server/routes/audit.ts:175`                     |
| Ageing result rows               | 60 s per process, up to 60 s stale on a ledger write made by another process; the writer clears its own at once; the Excel export never reads it | `server/accounting/reports/result-cache.ts` |
| Approval flow versions           | none needed: rows never change            | `server/approval/service.ts:309`                 |
| Process parameter versions       | none needed: rows never change            | `server/process/parameters.ts:76`                |
| Per-request memo                 | one request (`AsyncLocalStorage`)         | `server/telemetry/request-store.ts:23`           |
| Core caching (sessions)          | memory LRU, 2 000 entries, 5 min default  | `server/config/caching.ts:9-17`                  |

- Use `memoizePerRequest` for values several checks of one request need; it never outlives the request.
- **Cross-process invalidation**: **Target** D8, a Redis Pub/Sub channel (`cacheInvalidationToken`) that keeps each TTL
  as the safety net. It does not exist: a new cache today relies on a version check or an acceptable TTL.
- **Counters and rate limits**: the two application limits count per process (`server/routes/client-errors.ts:46`,
  `server/notification-settings/service.ts:278`); **Target** D9 moves them to the caching `Counter`. Do not add another
  in-memory limiter.
- **Sessions**: Better Auth keeps session copies, revocation marks and its rate counter in per-process core caching
  (#2). **Pending owner decision** (owner item 2): the Redis caching driver D1. Never add state of your own to core
  caching that must be seen by another process.

## 8. Database

- **Migrations (Now)**: immutable, self-contained, explicit `down`, every field, index and constraint spelled out
  ([migrations](../skills/nocobase-app-development/references/migrations.md)). A migration applied while older processes
  still run must be backward compatible (add first, remove later); **Target** D10 runs `pnpm nocobase db apply` once
  before restarting processes. Raw DDL from another process needs a server restart ([database.md](database.md)).
- **Indexes (Now)**: as in section 4 (including `(created_at, id)` on every document table), plus a catalog's unique
  `code` and the registry's unique `(type, number)`
  ([documents.md](documents.md)). **Target** (B5): partial indexes for the sweep queries, in a new migration.
- **Scope columns (Now)**: five `|id|` text lists per document table with PostgreSQL trigram GIN indexes; only
  `chain.recompute` writes `scopeUsers` and `scopeUnits` ([documents.md](documents.md)).
- **Snowflake ids (Now)**: audit rows and every Better Auth id use snowflake ids; `workerId` defaults to 0
  (`server/config/snowflake.ts:11`) and only 0–31 exist (`@nocobase/snowflake`). Two processes with the same worker
  collide. Until **Target** D3 (Redis lease), every concurrently running process needs its own `SNOWFLAKE_WORKER_ID` in
  0–31.
- **Pool (Now)**: knex default, at most 10 connections per process, shared by requests, Deliveries (8), notice outbox
  jobs (2, on their own backend `noticeOutbox`; each one query at a time), Excel, sweeps and global search (#3). **Target** D6: web 10, background 14, acquire 10 s. A new consumer that holds a connection
  counts against this pool; say how many it holds.
- **PgBouncer compatibility (Now, keep it)**: the code runs behind PgBouncer in transaction mode (**Target** D7, tier
  3), as checked in perf-multiprocess.md section 3. Keep it so: only `SET LOCAL` inside a transaction (as
  `server/documents/global-search.ts:127`), never a session-level `SET`; only transaction-level or row locks, never a
  session advisory lock; no named prepared statements (knex sends none); no `LISTEN/NOTIFY` (use Redis realtime).
- **SQLite on dev**: one connection and a synchronous driver. A stream or a read through the root connection inside a
  transaction hangs; measurements on SQLite never set a production budget (perf-background.md B6).

## 9. Realtime, polling and notices

- **Realtime (Now)**: the application publishes no events of its own; the Inbox and authentication plugins do,
  and the Redis broker carries them across processes ([redis-plugins.md](redis-plugins.md), Realtime). A new live
  update follows the [realtime Skill](../skills/nocobase-realtime/SKILL.md): an authorized topic, the event as a hint,
  the snapshot from a route, and a reconcile read kept because Pub/Sub drops messages during an outage.
- **Polling (Now)**: React Query's `refetchInterval` stops in a hidden tab (`client/components/excel/model.ts:139`); a
  hand-written interval checks `document.visibilityState` (`client/pages/settings/background-jobs/index.tsx:305`).
  Every new poll stops while the tab is hidden and polls only while something is running, as the Excel history does
  (`client/pages/excel/history.tsx`, P1 of [perf-client.md](../../docs/design/perf-client.md)). **Target** P2 (tier 2,
  owner accepted item 8 on 2026-11-23: queued Excel tasks poll every 5 s), P3.
- **Notices (Now)**: a notifier sends one notice per recipient and event, its key the notification's idempotency key
  ([approval.md](approval.md), "Notices and the sweep"), checks the switches of System settings › Thông báo just before
  building, and splits by person so one failure stays one person's ([notifications.md](notifications.md)). It runs in a
  notice outbox job, never in the request (section 5). New scenarios register as
  [notification-templates.md](notification-templates.md) says.

## 10. Files

- **Now**: uploads stream to a temporary file through `receiveUpload`; downloads go through `sendStoredFile` after the
  route authorized them, never `parseBody()`, `formData()`, `bodyLimit` or `Readable.toWeb` ([files.md](files.md)).
- **Now**: with `X-Sendfile-Type: X-Accel-Redirect` from the proxy and `FILE_ACCEL_REDIRECT=1`, the application answers
  an empty 200 with `X-Accel-Redirect` and Caddy sends the bytes (`server/shared/file-transfer.ts:322-370`); enabled on
  this machine since 2026-11-22 ([platform.md](../../docs/design/platform.md)). Production sets both (files.md,
  "Production: let the proxy send the files"), so Node does not stream stored files; a new file endpoint uses
  `sendStoredFile` so it inherits this.
- **Target** S2 (perf-client.md): Caddy serves `/main/assets/*` from disk. A shared disk for several machines is a
  tier 3 question (architecture.md section 7).

## 11. Client

- **Data loading (Now)**: `useListData` reads once per distinct path and on mount, and keeps the references of parts
  equal to what it shows (`replaceEqualDeep`, perf-client.md C2); React Query only where already used. Do not give
  business data a long `staleTime`: lists and records must show other people's changes when reopened (perf-client.md
  section 4). A page starts the reads that need only its route's ids in the same component, side by side, not after
  another read arrives: the record page reads its first tab beside its bundle (Q1). Comments and Nhật ký load when their
  tab is opened (or the address names it); before that the page only holds their counts, which come with the bundle.
  **Target** Q3, Q4.
- **Tables (Now)**: lists use `DataTable` with URL state (`useTableUrlState`) as [components.md](components.md) and
  [shell.md](shell.md) describe; pages are at most 100 rows, so rows are not virtualised (perf-client.md C4). Rows and
  phone cards are memoised components (C1): a host keeps `columns` in `useMemo` and `renderCard` in `useCallback` with
  everything they read, and a cell's output depends only on its record, its column and the row's selection
  ([components.md](components.md)). New table code must not add per-render work per row.
- **Lazy routes (Now)**: section 3; never import a page eagerly from `client/routes.ts`. **Target** B2: prefetch the
  chunk on hover or focus.
- **Icons (Now)**: `lucide-react` named imports only; never `DynamicIcon` or the whole `icons` set (perf-client.md F2).
- Start UI work from the [frontend workflow](../skills/nocobase-app-development/references/frontend/ui-workflow.md).

## 12. Observing and measuring

- **Now**: the Logfire SDK traces HTTP, database and pino automatically and sends traces and metrics to SigNoz, **only
  when a collector is named**: `OTEL_COLLECTOR_ENDPOINT` set (or `OTEL_SDK_DISABLED=false` for `127.0.0.1:4318`); with
  neither, which is every development machine and every Docker environment by default, the SDK is not loaded and log
  files and console output carry on unchanged (`server/telemetry/enabled.ts`, 2026-12-03); the
  trace id is the request id across log, trace and audit; logs carry ids, never business values or bodies
  ([logging.md](../../docs/design/logging.md)). Long-running paths are exempt from the slow-request warning
  (`server/telemetry/middleware.ts:20-25`); add a new long-running endpoint there.
- **Measuring a new endpoint**: assert its query count does not grow with rows (as `tests/server/documents.test.ts:553`
  does with knex query events); for a list, check the plan with `EXPLAIN (ANALYZE, BUFFERS)` on PostgreSQL at the data
  size of tier 1 (100 000 documents); write down p95 and the query count. **Target**: the k6 harness of perf-database.md
  section 9 for end-to-end numbers.
- **Smoothness budget (Now, owner 2026-12-01: "the smoothest experience possible")**: a click or a key answers in under
  100 ms on screen; server time of an interactive read p95 under 300 ms; a write p95 under 500 ms; a page load makes
  no request that waits for another it could run beside. Jank patterns and how to avoid them: a statement per row
  (batch with `in`), a read per request that changes rarely (cache it per section 7, stamped), a connection held while
  other work waits (never take a second connection inside a read; bound fan-out as global search does), structured
  clone or deep copy of shared objects on the hot path (the authorization patch avoids it), a cold program start per
  request (the print warm converter keeps LibreOffice running; set `PRINT_WARM_CONVERTER=0` to turn it off), an index
  that leads with the wrong column (check `EXPLAIN` on PostgreSQL), an unqualified `orderBy` on a query that selects
  every column (PostgreSQL binds the name to the output column, which holds the time as text, so the sort is computed
  and no index serves it: qualify it with the table, as `AuditService.list` does; 539 ms to 0.2 ms at 300 000 rows),
  and a `getPhysical`-style read of the catalog on every request (now answered from the cached resolution).
  A child process that must not outlive its owner (LibreOffice) is taken down by its bridge when the owner's pipe
  closes, since the idle timer dies with the owner.
- **Re-measuring**: start the server with `PERF_SQL_TRACE=1`; every response then carries `x-sql-count`, `x-sql-ms`,
  `x-sql-slowest-ms` and `x-sql-slowest` (server/telemetry/sql-trace.ts; off otherwise). `scripts/perf/measure-api.mjs`
  walks about 55 endpoints (p50, p95, SQL count), `measure-writes.mjs` the create/save/submit/cancel/delete of an
  invoice, `log-stats.mjs` summarises the request log, `cpu-profile-top.mjs` reads a `node --cpu-prof` file,
  `import-dev-data.mjs` and `seed-scale.mjs` build a scratch PostgreSQL at tier-1 volume (never run them on dev data).
  Record free RAM and load beside every number; results are in [perf-server.md](../../docs/design/perf-server.md).
- **Heavy commands (Now)**: every vitest, tsc, broad eslint, Playwright or performance run goes under
  `flock /tmp/erp2-heavy.lock`, one at a time, vitest `--maxWorkers=1` ([workspace.md](workspace.md)). Scope checks to
  the affected files ([testing](../skills/nocobase-app-development/references/testing.md)).

## 13. Where the code still breaks these rules

Do not copy these patterns; each has a Target or is reported here for the coordinator.

- Sessions, verification values and Better Auth's rate counter live in per-process memory; every process uses snowflake
  worker 0 (the worker id has 5 bits, 0 to 31) (#2, D1, D3).
- One default pool of 10 serves everything (#3, D6); Excel runs one task at a time per process (#4, B3).
- Global search is bounded now (B4: `GLOBAL_SEARCH_PARALLEL`, default 3, clock from the connection, 1.2 s total on
  PostgreSQL); on SQLite it stays sequential. At about 80 types it still costs 0.8 to 0.9 s and about 500 statements.
- The user directory holds the whole user table in each process's memory (#8); its stamp is a counter row raised by
  triggers on PostgreSQL and SQLite (`erpCacheStamps`), but another dialect still runs the full-table aggregate.
- Export reads every matching id into one array (`server/documents/service.ts:986`) (#9, Target 5).
- Two rate limiters count per process (section 7, D9); sweeps handle 500 items per minute (B5).
- Domain modules importing constants from `server/providers/` (section 3).

## 14. Checklist for a new feature

- [ ] Read this file, the area's rules file and the matching `perf-*.md` section; nothing relies on a Target.
- [ ] Follow [performance.md](performance.md): its server and browser methods and its checklist.
- [ ] Route: own `auth.required()` + `authz.middleware()` on its paths, `apiValidator()`, `describeRoute()`, logic in a
      service, no SQL in the route.
- [ ] New imports follow the module table; no new cycle.
- [ ] Correct with two processes: no correctness in process memory, distinct snowflake worker, handlers registered
      everywhere.
- [ ] List: capped page size, capped count, an index for every filter and sort, scope through `withPolicy`.
- [ ] Query count does not grow with rows, asserted in a test; parallel fan-out bounded.
- [ ] Write: one transaction with its audit row; authorization and tree read before it; operation key for effectful
      endpoints.
- [ ] Nothing slow or group-sized in the request or in `afterCommit`; jobs idempotent, retried, yielding within 100 ms.
- [ ] Any new cache has a version check or a stated TTL, is cleared by the writer, and appears in section 7.
- [ ] Migration self-contained with `down`, backward compatible with the running code; PostgreSQL indexes included.
- [ ] Only `SET LOCAL`, row or transaction locks, no named prepared statements, no `LISTEN/NOTIFY`.
- [ ] Files through `receiveUpload` / `sendStoredFile`.
- [ ] Client: lazy route, `useListData` or existing React Query, polling stops when hidden, `DataTable` for lists.
- [ ] Measured: query count and plan on PostgreSQL, heavy runs under `flock /tmp/erp2-heavy.lock`.
