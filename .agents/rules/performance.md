# Performance playbook for every module

Owner, 2026-12-01 to 12-03: "phải tối ưu người dùng cho trải nghiệm mượt nhất có thể", and every method found while
optimising must be written down so later modules use it from the start. This file is the entry point: the methods
in one place, each with where its detail, tool and guard test live. Read it before building any page, list, form,
report or endpoint, and add to it whenever an optimisation finds a new pattern (method, number before and after,
commit, test).

Budget (older figures; the binding table below wins where they differ): a click, key, hover or open paints within 100 ms on the production build at CPU x1 (over 200 ms is a
defect; CPU x4 is the weak-machine case); an interactive read p95 under 300 ms on the server; a write p95 under 500 ms.
Measure on the build, never judge speed on `pnpm dev` (2 to 3 times slower, about 700 modules per load against about
50; owner 12-03: "đừng quan tâm đến bản dev").

## Binding speed rules (owner, 2026-12-26: "phải bắt buộc tuân thủ")

Owner, on records that opened slowly and filled in piece by piece: "càng nhanh càng tốt, chứ không chỉ là 0,8". These rules bind
every screen, old and new, of both editions; they win over any older figure in this file. **A screen over a limit is not done**:
it is not approved and does not ship, however good it looks. A limit is a ceiling, not a goal: keep cutting while there is a real gain.

| From the click, packaged build, quiet machine                     | Ceiling |
| ----------------------------------------------------------------- | ------- |
| Something answers on screen (the drawer, the page, the open list) | 100 ms  |
| A record is complete, first time in the session                   | 500 ms  |
| A record is complete, seen before in the session                  | 200 ms  |
| A list, an overview or a new form is complete                     | 300 ms  |
| Home is complete                                                  | 500 ms  |
| A report is complete                                              | 600 ms  |
| The longest single block of the browser's main thread             | 200 ms  |
| The server's answer to any read that a screen waits for (p95)     | 150 ms  |

"Complete" means every fact of the first tab is there and nothing moves any more; only pictures may follow, in a space kept for them.

1. **One round.** A screen asks for everything it needs at once. No request waits for the answer of another; what depends on
   another answer is joined on the server (`server/record-page/open-reads.ts`), with the same permissions as the separate read.
2. **It appears once, not in pieces.** Head, side cards, lines and totals are drawn together, without the layout jumping.
3. **Nothing twice, nothing unneeded.** The same read is never sent twice for one opening. A closed tab, a form not opened, the
   assistant and the comments ask for nothing until they are opened. Never read 200 records to name five.
4. **What was seen is remembered** and shown at once, then read again quietly. Any write of one's own drops it: a figure from
   before the person's own action is never shown. It is dropped when another person signs in.
5. **Ready before the click.** The code of the next screen loads while the browser is idle; hovering or pressing a row starts its read,
   one at a time.
6. **No heavy sum in a request.** The server runs one calculation at a time, so a slow read makes everybody wait: index it, or
   keep the result.
7. **Long tables draw only the rows near the window.**
8. **Speed is never bought** with wrong figures, a skipped permission check, a removed feature or a changed look.

**Proof, every time.** Whoever builds or changes a screen measures it before and after on the packaged build and reports the
milliseconds beside the pictures, never the number of requests instead. The reviewer opens the picture strip (one picture every
100 ms from the click) and refuses a screen that is over a ceiling, fills in piece by piece, or became slower than its last figure.
A screen that cannot meet a ceiling is named with its cause to the coordinator, who alone may let it pass, in writing, with a date.
Screens that were over on 2026-12-26 are being brought under; until then they may not get slower.

### Forbidden: what has already made this app slow (owner, 2026-12-26: "cấm tuyệt đối")

Every line below was found slowing the real app. Writing one of them again is a defect, in new code and in code being changed.
There is no "just this once": a real need goes to the coordinator first. **Whoever finds a new cause of slowness adds it here in the
same change, with what to do instead and a guard that fails when it comes back.** The older bans in "Browser" and "Server" below hold too.

| Never                                                                                                 | Because                                                                                            | Instead                                                                                                                     |
| ----------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------- |
| `:has()` inside `:not()`, or with no class or attribute of its own in front of it                     | `:not(:has(…))` before `button` restyled the whole page 1 to 5 times per opening, 45 to 95 ms each | a `data-*` mark set from code                                                                                               |
| A read that starts only after another read has answered                                               | records opened in four waiting rounds                                                              | one round: joined on the server or sent together                                                                            |
| Holding a drawer or page back for its saved width or columns                                          | the first round of every opening was only that                                                     | all saved settings are read once a session                                                                                  |
| The same read sent twice for one opening                                                              | document types, settings and badges were read two or three times                                   | one shared read                                                                                                             |
| Reading a whole catalog (`limit=200`) to name or picture a few lines                                  | sent on every record                                                                               | ask for those ids, or let the page read carry them                                                                          |
| Loading a closed tab, a form not opened, or the assistant when a screen opens                         | a third of the requests of a record                                                                | load when opened, or while the browser is idle after the screen is complete                                                 |
| Drawing a list, then a grey frame, then the content in separate waits after a click                   | the click looked dead for 0.4 to 0.7 s                                                             | the frame in the first 100 ms, remembered content at once                                                                   |
| Measuring layout (`getBoundingClientRect`, `offsetWidth`) in an effect that runs on every draw        | a whole layout of the form each time, 60 to 80 ms                                                  | depend on stable keys, use a `ResizeObserver`                                                                               |
| Drawing every row of a long report or table                                                           | the browser was blocked for 0.7 to 1.4 s                                                           | only the rows near the window                                                                                               |
| Copying a definition or a big object on every call (`structuredClone`, JSON round trip)               | the largest server cost of a record page; 3.4 s on the roles page                                  | one frozen copy, shared                                                                                                     |
| A sum over whole ledgers inside a request (Home, search)                                              | 1.4 to 1.9 s, and everybody else waits meanwhile                                                   | an index, a kept result, or a job                                                                                           |
| Decoding pictures, camera frames or big files on the main thread                                      | the screen stutters while scanning                                                                 | a Web Worker                                                                                                                |
| Opening the camera without asking for its resolution, or a reader open to every kind of code          | codes not read, read slowly or read wrong                                                          | a high resolution with a fallback, only the kinds of code in use                                                            |
| A new element for every route on each change of address                                               | opening a drawer drew the whole list behind it again                                               | elements built once per route table (`app-router.tsx`)                                                                      |
| A drawer that slides in from outside the screen                                                       | nothing of the record was seen for 150 to 200 ms                                                   | the last 3rem, 150 ms; a kept drawer does not slide again                                                                   |
| Writing a style, then reading a size, in the same pass (and reading a size at mount)                  | the record was laid out again each time, 30 to 90 ms                                               | read all, then write, inside a `ResizeObserver`                                                                             |
| Reading records one by one for a yes or no the page already carries (service, lot, serial)            | 4 to 8 requests after the form showed, 600 ms later                                                | the rows that came with the page (`PaperRowsContext`, `usePaperFlags`)                                                      |
| A statement per document in a list of documents (`sales/invoiceSources`)                              | 550 ms; SQLite answers one request at a time, so every other read of the drawer waited behind it   | read lines and invoices of all documents at once: 85 ms, same answers                                                       |
| Waiting 350 ms before the first question about a paper just opened                                    | the stock column came that much later                                                              | settle only after the person types                                                                                          |
| Judging speed by the number of requests, on `pnpm dev`, or by a picture of the finished screen        | that is how all of this passed review                                                              | milliseconds from the click on the packaged build, with the picture strip                                                   |
| Reading `document.fonts.ready` once the fonts are here                                                | the browser lays the page out on the spot: 85 ms of a record opened again                          | `afterFonts()` (`client/lib/after-fonts.ts`); a `ResizeObserver` sees later fonts                                           |
| A ref callback written in the render that sets state                                                  | detached and attached at every commit, so the screen drew once more                                | `useCallback`                                                                                                               |
| Working the same answer out again at every call (switches off, `toLocaleDateString` with a time zone) | 3.5 ms a request and 20 ms a reopened record; 12 ms of formatters                                  | keep it by its key; one `Intl.DateTimeFormat`                                                                               |
| A look-up of the column or field by walking all fields, for every selected column (`@nocobase/db`)    | a page bundle 355 ms, 260 ms with a `WeakMap` per definition                                       | the memo in `patches/@nocobase__db`                                                                                         |
| A statement per order, line or step where a count is all that is shown                                | home work: 681 statements; 445 and 120 ms less after                                               | `list(…, { countOnly: true })`, `whereIn` for all orders at once                                                            |
| Leaving something every first caller must build (table names of the search)                           | the first search of a process took 2.1 s against 0.35 s                                            | warm it in `ready()`, one item at a time                                                                                    |
| Posting a browser notice that is no error (`ResizeObserver loop …`)                                   | a write on almost every record opened                                                              | drop it in `client/lib/error-reporter.ts`                                                                                   |
| A new object for a context that every record head reads (`DrawerHeadContext`) on each drawer render   | every configure of the drawer drew the whole form again, about 100 ms each on a draft invoice      | memoize the value; `#components/route-overlay`                                                                              |
| Calling a tab's `content(page)` straight in the record page's render                                  | the page's own width and foot-bar state drew a form of 900 components again                        | `TabBody` in `record-page.tsx`; anything a tab can see of the page is listed in `SEEN_BY_TABS`                              |
| Setting state to a new object for an answer equal to the one shown                                    | what came with the page was read once more and drew the form again                                 | return the old object (`useListData`, `usePartyRecord`, `useHeads`)                                                         |
| Asking a plugin's `permissionSets/grantableOptions` as it is                                          | 7.5 s on SQLite: it describes every collection on each call                                        | answered by the kept catalogue (`server/permissions/grantable-options-forward.ts`); 40 ms after the first call of a process |
| A CSS custom property written by script on a table's wrapper or container                             | every cell below inherits it and is restyled: 130 to 150 ms, three times on the stock summary      | write it on the element that reads it (`thead`)                                                                             |
| Preloading with `requestIdleCallback` alone                                                           | the main thread is idle while a screen waits: preloads took the connections ahead of its data      | `whenQuiet` (`client/lib/when-quiet.ts`); guard `tests/client/preload-order.test.ts`                                        |
| A media-query hook that sets state in an effect (`useIsMobile`)                                       | every screen that asked drew twice, forms of 600 to 900 components among them                      | `useSyncExternalStore` (`client/hooks/use-mobile.ts`)                                                                       |
| Bundling a form's cheap side reads into the record page's answer without timing it                    | a draft sales order was complete at 876 ms against 747 without (server does them one by one)       | measure both ways; keep the reads after the form                                                                            |
| A timer before the first read of a form, list or dialog                                              | the approval route was asked 400 ms after the form stood: a reopened new form took 611 ms instead of about 290 | ask at once, keep the answer for the next opening, delay only what is typed; guard `tests/client/draw-once.test.tsx` |
| Building a record tab nobody opened                                                                   | a draft built Comments, Log and Related (about 250 components) and drew them again with every change | `visited` in `record-page.tsx`; guard `tests/client/record-page.test.tsx` |
| A child handing a figure to its parent through an effect and state                                    | the lines' totals drew the whole form a second time, and again at each change of an amount         | a small store that only the readers listen to (`createSendStore`, `useSyncExternalStore`); guard `draw-once.test.tsx` |
| Building a picker, tooltip or dialog before it is touched                                             | a draft order held 20 comboboxes, 28 tooltips and 19 dialogs nobody had asked for                  | the plain button with the same classes and roles until hover, focus or press (`ChoiceCombobox`, `CatalogPicker`, `CutText`, `useEverOpen`); guard `draw-once.test.tsx` |
| Drawing the screen under a drawer again because the address changed                                   | opening a form redrew the list behind it: 380 components in the first frame instead of 231         | the page keeps the address it had on top (`client/routing/kept-drawers.tsx`); guard `draw-once.test.tsx` |

### A drawer opened again is only shown

The last 3 closed drawers of a list are kept, hidden in `<Activity>` (`client/routing/kept-drawers.tsx`), when the
page says so with `useKeepDrawer` (record pages that are read, not `draft` or `returned`). Any write of this person
drops them; each record has its own instance. Measured 2026-12-26, click to complete screen: sales order 590 to
143 ms, confirmed sales invoice 501 to 132 ms, purchase receipt 644 to 126 ms. A form being typed in is not kept.

## Server and database

Rules and history: [architecture.md](architecture.md) sections 7, 8, 12 and 14,
[perf-server.md](../../docs/design/perf-server.md), [perf-database.md](../../docs/design/perf-database.md).

1. **Query count does not grow with rows.** Batch lookups with `in`, never a statement per row. Guard it with a test
   that counts knex `query` events for 2 rows and for 10 rows (`tests/server/documents-write-queries.test.ts`,
   `tests/server/request-query-counts.test.ts`).
2. **Read a setting once per check, not once per helper.** Defaults of an item, its taxes, the company, the fiscal year
   are remembered for the duration of one validation or one transaction (`Memo` in `server/accounting/invoice-rules.ts`).
   A cache that outlives the request follows architecture.md section 7 (stamp or stated TTL, cleared by the writer,
   correct with two processes).
3. **Every filter and sort has an index that leads with the right column**, added by a new migration with `down`;
   check the plan with `EXPLAIN (ANALYZE, BUFFERS)` on PostgreSQL at tier-1 volume (`scripts/perf/seed-scale.mjs` on a
   scratch database, never on dev).
4. **Qualify `orderBy` with the table name** when the query selects every column: PostgreSQL binds a bare name to the
   output column and sorts the whole table (audit list: 539 ms to 0.2 ms at 300 000 rows).
5. **Bound parallel fan-out** and never take a second connection inside a read (global search:
   `GLOBAL_SEARCH_PARALLEL`, `tests/server/global-search-fanout.test.ts`).
6. **No deep copy or schema introspection on the hot path.** The patches to `@nocobase/authorization` (no
   `structuredClone` per check), `@nocobase/db` (`getPhysical` from the cached resolution, memoised `snakeCase`) and
   `@nocobase/app-plugin-authorization` (`describeCollection` once per definition) removed the top CPU costs; see
   [database.md](database.md) before touching them.
7. **No cold program start per request.** LibreOffice stays warm behind a UNO bridge (`server/print/warm-converter.ts`,
   `PRINT_WARM_CONVERTER`, `PRINT_WARM_IDLE_MINUTES`); the production build starts it with the application and keeps it
   (`PRINT_WARM_ALWAYS=0` turns that off; first print 4.0 s to 0.7 s); a child process dies with its owner (test kills the owner with
   SIGKILL).
8. **A page plus a footer over one large period**: order the page by the raw indexed columns (qualified, rule 4) with a
   partial index in that order so the grouping stops after the page, and run the independent footer statements together
   (`Promise.all`), not one after the other. Do not fold the footer into the page with window functions or a grouped
   subquery: PostgreSQL then sorts 60 000 rows on disk (Day Book, 500 ms against 140). A statement that waits for two
   others it does not need adds its whole time (VAT return).
9. **Row mapping is hot code too**: hundreds of wide rows through a regular expression per column cost tens of
   milliseconds; remember the converted name (`camelOf` in `server/accounting/budget-check.ts`).
10. **A row read by many helpers of one request is read once per request** with `memoizePerRequest`
    (`server/telemetry/request-store.ts`), and every writer of the row drops it (`forgetCompanyRow`, also on rollback); never a
    cache that outlives the request unless architecture.md section 7 allows it. Approval read the company 6 times, now once.
11. **Measure**: `PERF_SQL_TRACE=1` adds `x-sql-count`, `x-sql-ms`, `x-sql-slowest` to every response;
    `scripts/perf/measure-api.mjs` (about 55 endpoints), `measure-writes.mjs` (create, save, submit, cancel, delete),
    `log-stats.mjs`, `cpu-profile-top.mjs`; network rounds of a page at added RTT: `measure-waterfall.mjs`; first print:
    `measure-first-print.mjs`.
12. **An API that is slow only when calls are a second apart is a cost paid before the route runs.** Calls back to back take
    10 to 40 ms and calls 0.7 s apart 250 to 400 ms: a once-a-second job in a middleware (here `syncDimensionFields`,
    `server/routes/dimension-sync.ts`, mounted on every `/api` request, trusted for `SYNC_TTL_MS` = 1 s) pays on every second
    request, on every route, and blocks the event loop for everyone. Measuring one route in a loop hides it; space the calls.
    Fixed 2026-12-13: a request now reads one row, `dimensions` of `erp_cache_stamps` (1 ms), and syncs only when it moved.
    A job that must notice another process's change follows the same shape (a stamp the writer raises at COMMIT, one read per
    request), never a timer on the request path.
13. **`connection.collections.get()` copies the whole Collection resolution (`structuredClone`, about 1 ms a table).** Never
    call it inside a loop that multiplies (dimensions × tables was 300 reads a second, 300 ms); read once per table and reuse.
14. **Find a server-side stall by measurement, in this order** (2026-12-13, how item 12 was found):
    1. A temporary PostgreSQL with the staging dump on its own port, started with `-c log_statement=all` and
       `-c log_line_prefix='%m '`, and the BUILD (`pnpm build`, then `node server/standalone.js`) with `APP_SERVER_PORT`,
       `DB_DIALECT=postgres`, `DB_HOST`, `DB_PORT`, `DB_DATABASE`, `DB_USERNAME` and `DB_PASSWORD`. Copy `config.yml` into
       `dist/` with `app.publicOrigin` set to the test origin, and copy the password hash of a known account into the
       admin's `account` row.
    2. One call every 1.5 s (`scripts/perf/measure-flow-open.mjs` for a page, `scripts/perf/measure-spaced.mjs` for APIs).
       The PostgreSQL log shows what the request ran; a gap with no statement before the first one is Node time, not SQL.
    3. Start the server with `node --cpu-prof --cpu-prof-dir=<dir> server/standalone.js`, stop it with SIGINT and read the
       last seconds of the profile: self time by function, then inclusive time. `structuredClone` under `getResolution`
       named the cause.
    4. Name the caller with a preload (`node --import hook.mjs`) that wraps the suspect method and prints calls and time
       per argument and per synchronous stack (async stacks are cut at the first `await`).
    5. Two processes: start two builds on one database with distinct `SNOWFLAKE_WORKER_ID` and run
       `scripts/perf/measure-dimension-propagation.mjs`.

    Stop the servers and remove the container afterwards.

- **Open items of a ledger are kept, not re-added on every read (`payable_open_items`, 2026-12-17).** Payables summed the whole
  supplier payment ledger: 1048 ms on PostgreSQL at 50,000 invoices (95,000 rows). `server/accounting/ledger-sql.ts` now moves one
  row per voucher with every ledger write (`insertPle` adds; whoever delinks or deletes live rows calls `releaseOpenItems`), and
  `payableEntries` sums only the vouchers marked `is_open` (a column, so the planner can estimate it). On PostgreSQL the sum is a
  `CROSS JOIN LATERAL` per voucher: with a join on four columns the planner guesses one row and scans the ledger. Now 181 ms
  (SQLite 554 ms). Guard: `tests/server/purchasing-debts-performance.test.ts` (300 ms on PostgreSQL). A new writer of
  `payment_ledger_entries` must move the open items too, or the voucher is missing from the screens.

An overview or any short list that needs each record with its lines reads them together with `DocumentService.getMany(caller, type, ids)` (one read of the records, one per line table), never `get` in a loop. `tests/server/home-board-queries.test.ts` checks that the statements of an overview do not grow with its rows.

### Nhớ đệm theo dấu trạng thái

A structure built from several tables and read on nearly every request is kept in the process with a stamp of what it
was built from, and the stamp is read with ONE statement of scalar subqueries (counts, sums of versions, newest
timestamps) before the copy is used. Every process sees another's write without a message between them, and no write
path has to remember to clear anything. Never keep what was built inside a transaction. First use: the roles' work
queues (`AssignmentService.snapshot`, `queuesStamp`): a count of the menu's number went from a dozen or more
statements (receivers, open queues, two per role, the locked accounts) to the organisation's version plus the stamp.
Measured with one received role in the test world (SQLite, 50 calls of `counts`): 9 statements, 9.6 ms without the
kept copy; 3 statements, 2.6 ms with it.

## Browser

Rules and history: [components.md](components.md) "Smooth interaction budget" and "Rows, custom properties and `:has`
on hot paths", [perf-client.md](../../docs/design/perf-client.md) sections 9 to 15.

1. **Lists use `DataTable` and `useListData`.** Rows and body cells are memoised, unchanged rows keep their reference,
   readers that start together share one request. A new set of more than 40 rows draws in two steps; columns are
   measured only when a cell needs more than its natural width, and the measure is reused while rows, font and place stay the same.
   A page that chooses its columns from the width of its own wrapper (`useElementWidth`) draws the table only once that width is known (`placeKnown`): drawn at width 0 first, the table measured once for the wrong columns and again for the right ones (the ledger, 3 passes instead of 2; `tests/playwright/table-measure-passes.test.ts`).
   **No `transition` inside a list or a lines grid** (`[data-slot='data-table'] *`, `doc-lines`, unlayered rule in
   `styles.css`): a state change on 100 rows started 100s of fades (select all 108 to 94 ms, add a line 138 to 48 ms).
2. **A repeated element changes only `background` on hover**, with no `transition`, no `border-radius`,
   `box-shadow` or layout change (audit list paint 4 to 10 times lower).
3. **No `:has()`, no `mix-blend-mode` on repeated elements, no inherited CSS custom property set per frame on a
   container.** A condition the CSS needs is a `data-*` marker set from code (`client/lib/dom-markers.ts`; guard:
   `tests/client/dom-markers.test.tsx`; A/B: `scripts/perf/has-ab.mjs`).
4. **A box inside a heavy form keeps its own text** and tells the form when typing pauses (`useBufferedCommit`,
   `client/hooks/use-buffered-commit.ts`; money typing 120 ms to 16 ms a key). Never defer the form's change with
   `startTransition`.
5. **A multi-line form passes `cellDeps` and `rowDep` to `DocLines`**, with stable references, so adding or editing one
   line does not redraw the others (`tests/client/*row-memo.test.tsx` count draws).
6. **A cell never calls a hook the page already holds**: pass labels, formatters and lookups down; create
   `Intl.*Format` once; rows naming the same record share one lookup (`useOptionNames`).
7. **A dialog opened from a heavy page owns its state** (the page holds a ref and calls `ask(go)`, as `PostingConfirm`
   does); never read layout in a `useSyncExternalStore` snapshot without caching.
8. **A page load makes no request that waits for one it could run beside**; no duplicate request for the same data
   (a record page opens with its bundle and first tab, comments and Nhật ký load when their tab is pressed, only their counts come first; the locale write went from 2 to 1 per load, role reads from 3 to 2).
   The chain every page starts with is measured in "rounds" (`scripts/perf/measure-waterfall.mjs`, `summarize-waterfall.mjs`, added round
   trip with `RTT=0,50,100,200`, `REPS=3` because the count wobbles by one): html, bundle, session, permissions, the page's chunk,
   its API, its list. What shortened it (perf-server.md, "Đợt 4"): the session is asked for by a preload in `index.html` before the
   bundle runs; `ClientRoute` requests the page's chunk while the permission snapshot is still on its way and only draws it once
   access is allowed; a list with a plain address asks for its first page and the person's table settings beside the type's
   description. A new page keeps to it: nothing it asks for waits for an answer it does not need.
   The start-up locale files (vi-VN, en-US and their static imports) are `modulepreload`ed in the built html by the `preloadStartupLocales`
   plugin in `vite.config.ts`, so they load beside the bundle instead of after it. **Measure rounds through an own h2 Caddy**
   (`tls internal`, `skip_install_trust`, `admin off`, `publicOrigin` equal to the Caddy origin): HTTP/1.1 straight to the server splits
   many parallel files into waves and adds fake rounds. For a fair before/after build HEAD and HEAD plus the change in two git worktrees
   (the worktree needs the main checkout's `packages/*/node_modules`), same machine, 3 reps, compare medians; time to quiet wobbles
   with other sessions' load, rounds do not.
   Do not preload an address that is not used on every page (the browser warns and the request is wasted); a preload only matches a
   later `fetch` made with the same credentials mode, so check the request count in the waterfall after adding one.
9. **Measure** on the build (`pnpm build`, then `pnpm start` on an own port, stopped right after):
   `scripts/perf/measure-interactions.mjs` (longest event, long tasks, `PROFILE=`, `TRACE=`),
   `audit-interactions.mjs` (`SETTLE=3000`), `hover-table.mjs`, `count-table-measure.mjs`, `measure-load.mjs`,
   `request-order.mjs`, `measure-pages-all.sh`.
10. **A list of rows keeps its rows memoised for real** (the Inbox): a query's `select` is a module-level function, derived arrays are
    `useMemo`, callbacks given to a memoised row are `useCallback`, state that every row would read (anything checked) travels as a
    `data-*` attribute on the list and a `group-data-[…]` class instead of a prop, the first 60 rows are drawn and more as the end nears,
    and a filter text goes through `useDeferredValue`. Without these every click redrew all rows (160 ms to select one, now under 90 ms at
    CPU x1; table in `docs/design/inbox-redo.md`, section 8). Measure with `scripts/perf/measure-inbox.mjs`.
11. **Choosing a line of a lines table (the detail panel) draws only the panel and the two lines that change** (2026-12-05, 20 lines).
    Causes found by measuring, not guessing (CPU profile of one click, `prof2.mjs`-style: start the profiler, `element.click()` inside
    `page.evaluate`, stop, print the inclusive tree): (a) the host form held the open line in `useState`, so each click drew the whole form
    (head, totals, every section); (b) `DocLines` worked out the details of all 20 lines to learn which have a panel (22 plans to open,
    43 to move one line, each plan builds every field of the line); (c) `formatAmount` and the date reader built a new `Intl.NumberFormat`
    / `DateTimeFormat` for every figure (a third of the 256 ms to open a line of an approved invoice at CPU x4). Fixes: the open line lives
    in `useOpenRowControl` (`document-form/open-row-control.ts`, `openControl` on `DocLines`; the form calls `.set(id)` to show a line from the
    error strip and is never drawn by a choice); "has a panel" is remembered per line signature and the next or previous line is found by
    looking outward (`panelNear`), so opening works out 4 plans and moving 5; one formatter per language (`formatAmount`, `parseAmount`,
    `dateFormat`). **Any new host of `DocLines` passes `openControl`, never `useState` for the open line; a formatter is never built inside a
    cell or a reader.** Guards: `tests/client/doc-lines-select-draws.test.tsx` (form draws 0, details plans at most 6, quantity-cell draws
    at most 2 per step), `tests/client/format-amount-cache.test.ts`. Staging, 1440 wide, Event Timing (pointerdown to the next frame, median of 5):
    CPU x1 open 72-88 to 56-72 ms, move 56-88 to 32-48, close 64 to 40-56; CPU x4 (weak machine) open 256-344 to 200-232, move 256-328 to 160-200,
    close 184-240 to 144-200, ↓ key 192-224 to 104-168 (sales draft, sales approved, purchase draft, journal; the rest of the x4 time is the
    browser's own style, layout and paint of about 2500 nodes).
    **The popup (2026-12-07, owner: the detail panel is a popup over the record):** the same `useOpenRowControl`, `RowSlot` and `panelNear`, only the
    place of the panel changed (a `Dialog` portal, `DocDetailsHost`). Staging, 1440, a journal of 20 lines, Event Timing as above (median of 5 to 15):
    CPU x1 open 74 ms, move 32, close 49; CPU x4 open 390, move 143, close 222 (open is dearer than the right column's 200-232 because the dialog
    mounts a portal, a focus trap and its backdrop). Script: `tests/playwright/line-popup.test.ts` (the move, median under 200 ms) and a CDP
    `Emulation.setCPUThrottlingRate` run.
    **Round 2 (same day):** no zoom/fade and no backdrop blur (composed `DialogPortal`/`DialogOverlay`/`Popup`, 150 ms of the first build), the
    cursor goes in after the first paint (`focus()` in the click's frame made a whole-record style recalculation), `modal='trap-focus'` (no
    scroll lock, no `inert` on the record), head and foot in the click's frame and the fields in the next one. Measured the same way:
    CPU x1 open 70-95 ms, move 26-37, close 48-67; CPU x4 open 270-350 (was 390), move 120-145, close 200-245. Not yet under the right column's
    200-232 at x4: a trace of the open shows one `UpdateLayoutTree` of 202 ms for 1068 elements (the fields of the panel and the rows that
    change class), the JavaScript is under 30 ms. What the trace and a mutation log of the open found (2026-12-07): no page-wide invalidation, the
    record behind gets no `aria-hidden`, `inert`, `pointer-events` or `data-*` on an ancestor (only 26 input `name`s, 10 backdrop styles, the
    class and style of the 5 cells of the selected row). The 202-350 ms `UpdateLayoutTree` is the one flush Base UI forces with
    `getAnimations({ subtree: true })` when the popup mounts, and it styles 1068 of 2475 elements (the 20-row table), 90 of them the popup;
    the popup's own subtree is cheap. The 1068 were the record behind, restyled by an inherited custom property (next paragraph). The popup does not lock the scroll (the backdrop and the head swallow the wheel; the body is `overscroll-contain`).
    **Cause found and fixed (2026-12-07):** a record opened from a list is itself a Dialog (route overlay), so the line's popup is a
    dialog over a dialog, and Base UI then writes the custom property `--nested-dialogs` on the parent popup. A custom property
    inherits, so that one write restyled every element of the record (1068 of 2475; the trace's 200-350 ms `UpdateLayoutTree`, and 330 ms between the
    click and the next task). `@property --nested-dialogs { inherits: false }` in `client/styles.css` restricts it to the popup itself;
    `tests/client/doc-line-details.test.tsx` keeps the rule and counts that opening draws no other row. How it was found: the tree of the page
    (nodes per branch) showed the record under a `dialog-portal`; a style tag with the `@property` added in the page took the open from 340 to 140 ms.
    A fixed-position popup or any picker over an overlay record had the same cost before. Staging, 20 lines, medians, CPU x1 / x4:
    open 74 / 390 before round 2, 70-95 / 270-350 after round 2, **34-41 / 122-164** now; move 26-32 / 123-168 (the old right column 104-168);
    close 17-19 / 67-91 (was 49 / 222).
    A way left: draw the fields in groups over several frames.

12. **Pressing a sort head on a 100-row `DataTable` (the ledger) takes 120-210 ms, and the cause is not the width measuring (2026-12-07,
    open).** Measured on staging at CPU x1, `scripts/ui-audit/wave5b-prof.mjs` cut at the second frame after the click: 200, 222, 187 ms
    (first, second, third press) before, 192, 191, 131 after. Trace of the click (`Tracing`, `devtools.timeline`): `UpdateLayoutTree`
    34 ms for 1142 elements at 87 ms and `Layout` 40 ms for 2598 objects at 122 ms, and about 85 ms of JavaScript before the first flush;
    the first DOM change lands at 100-160 ms. Counting the reads during the click: only 48 `scrollWidth` and 48 `clientWidth` (a
    handful of cells), so the two layout effects (the head measure and the cut-cell scan) are cheap in themselves; the 47-87 ms the CPU
    profile puts in the scan's effect is the one forced layout flush at its first read, which the browser would do for the paint anyway.
    **Tried and taken back:** skipping both passes when the rows are the same set in another order (`sameRowSet`), remembering a scan
    that found a cut cell, and not staging a reorder: no measurable gain (the numbers above), and drawing a reordered long list in
    full instead of a third first is a risk without a proven gain. **What is left to try** (not done): fewer elements per row on the
    first commit (about 12 cells and their children for each of 100 rows), a virtualized or `content-visibility: auto` body, and
    showing the sort arrow and the loading state from a small component outside the table so the click paints before the table
    re-renders. Measure with `Tracing` first (this item), not with the CPU profile's self times, which put layout flushes on the
    first function that reads a size.
13. **Something that opens after a hover delay is built during the delay** (the rail's flyout, 2026-12-10). The delay is
    free time: after 30 ms on the cell (a pointer sweeping past never gets that far) the panel is rendered with
    `visibility: hidden` and `inert`, positioned, and when the 150 ms end only the visibility changes
    (`prepared` in `client/hooks/use-module-flyout.ts`, keyed by cell so the same instance shows; the content is `memo`,
    so showing it redraws nothing). With it, two things that made the mount itself dear: the Base UI popover was replaced by
    a plain `fixed` box placed once from its cell's rectangle (a popover costs a store, floating-ui, observers and a forced
    style flush on mount), and the rail's cells are `memo` with handlers that never change, so opening redraws one cell,
    not every cell and its tooltip. One `useTranslation` for the whole panel instead of one per row. Production build,
    ms from the end of the delay to the frame showing the panel, medians: CPU x4 open 100-122 to 33-46, switch between
    cells 89-122 to 72-75; CPU x1 23-33 to 19-25. Guard: `tests/client/module-flyout.test.tsx` ("builds the panel hidden
    while the pointer waits"). Use it for any hover card or menu with a delay; do not use a popover component for a box
    whose place is already known.

    The panel of a group's row in the module sidebar (2026-12-11) is the same box and the same preparation. Two things made
    opening it redraw the whole column: a default `badges = {}` that gave a context a new value on every draw, and rows
    that read which panel is open. Now there is one `NO_BADGES` object, the rows are `memo`, and a group's row is told
    only whether it is the open one. Dev server, medians of 7, ms to the second frame, CPU x1 / x4: a click on the row
    30-23 to 15-16 / 93-108 to 63-68; hover, after the 150 ms wait, 16-17 to 15-16 / 63-75 to 32-35 (the rail's flyout,
    same server and method: 31-32 / 41-44). A click that no hover prepared builds the panel from nothing, which is the
    x4 figure. Measure: `ONLY=speed node storage/ui-workflow/nhom-bang-con/check.mjs` (needs `E2E_EMAIL`,
    `E2E_PASSWORD`; baseline `rail-baseline.mjs` beside it).

14. **A diagram whose shape is known is placed with CSS, not measured** (the subsystem overviews, 2026-12-11). Equal grid
    columns and fixed row and icon sizes let every arrow be a box positioned with `calc()`
    (`client/pages/subsystem-home/process-diagram.tsx`): no layout effect, no second paint, no resize observer.

    Opening the Kế toán overview from "Phiếu kế toán" by its menu row, production build, 1440 wide, ms from the press to
    the second frame, medians of 7. New page: diagram drawn 168 at CPU x1 and 698 at x4 (first visit 213 and 915); with
    "Cần chú ý" and "Mới cập nhật" filled 529 and 1125. The page it replaced (staging image 42f66fd8, same script, other
    data, so only the diagram figure compares): 182 and 788. Profiled and cut the same day: item 15. Measure:
    `storage/ui-workflow/tong-quan-moi/dung/do-toc-do.mjs` (`BASE=<app address>`, login from `/root/.config/erp2-e2e.env`).

15. **A route change must not redo work that depends only on the route tree** (2026-12-11, the Kế toán overview). A CPU
    profile of one click (`Profiler.start` over CDP on the build) showed one long task of 115 to 150 ms, most of it:
    - React Router's `matchRoutes` compiles a pattern for every registered route on each call, 7 to 11 ms, and one
      navigation asked about eight times. `matchRouteTree` now remembers the matches per tree and address. Ask through it,
      never call `matchRoutes` on the app's tree. (React Router's own `<Routes>` still matches twice per navigation.)
    - `resolveDocumentLinks` walked the tree for each of some sixty types, several times a page (17 ms): the tree is
      indexed by route name once (`client/lib/document-links.ts`).

    And what the person waits for around it:
    - **Show the last answer while asking again**: `useListData(path, { remember: true })`, or `recall`/`remember` of
      `#lib/remembered-answers` for a hand-written read. In memory, per tab, dropped on a 401/403/404 and when another
      person signs in; for small summaries somebody comes back to, never for a list or form being edited.
    - **Load a page's module when its link is hovered, touched or focused** (`useLinkPrefetch`, `route-modules.ts`).

    Same script and machine, ms to the second frame, before to after, medians of 7:

    |                                 | CPU x1     | CPU x4      |
    | ------------------------------- | ---------- | ----------- |
    | diagram, coming back            | 189 to 102 | 690 to 405  |
    | side blocks filled, coming back | 528 to 102 | 1047 to 405 |
    | diagram, first visit            | 235 to 133 | 900 to 549  |
    | side blocks filled, first visit | 788 to 602 | 1283 to 979 |

    A second run gave 104 and 481 (coming back), 138 and 460 for the first visit at x1: **at the 100 ms budget, not
    safely under it** (85 to 113 at x1). A first visit's side blocks wait for five reads that the server answers one after
    another, about 280 ms together (`homeSummary` alone 105 ms). Guard: `tests/client/overview-speed.test.tsx`.

16. **The command palette (Ctrl K), 2026-12-11** (owner: "tìm kiếm khá lag và chậm"). What was slow, found with a CPU
    profile on the build and the SQL count of one search, and what to do from the start:
    - **Never write a `\p{…}` regular expression inside a hot function.** The build turns the literal into
      `new RegExp(…)`, so it is compiled on every call: folding accents character by character was 200 of the 234 ms of
      one key. Keep it at module level, and remember folded characters and texts (`client/lib/search-text.ts`).
    - **A search box draws its text first and its rows after**: `useDeferredValue` and a `memo` list
      (`PaletteResults`). With cmdk the selection then has to be put back on the first row in an effect (it runs before
      the new rows exist), and Enter does nothing while the rows are behind the text. What does not depend on the text
      (the settings catalogue, the "New …" labels) is built once, not on every key.
    - **Keep the last answer while the next is on its way**, only the rows that still match the new text, so nothing
      blanks and Enter cannot open a row of the old text.
    - **A dialog opened all day has no fade, zoom or backdrop blur** (Esc to gone 217 to 116 ms; the blur is redone by
      the graphics card on every frame over it).
    - **A search over many tables first asks, in one statement, which of them hold the words** (`exists … union all`,
      `GlobalSearch.matching`), then reads only those through their permission-checked lists: 81 types, about 500
      statements and 0.8 to 1.3 s even for no match, to 6 statements and 45 ms. `getPhysical` reads the table's columns: remember the name.

    Production build, PostgreSQL, CPU x4, 150 ms round trip, medians in ms, two runs after (`scripts/perf/measure-palette.mjs`):

    |                                           | before      | after            |
    | ----------------------------------------- | ----------- | ---------------- |
    | Ctrl K until the field takes text (first) | 140 (268)   | 107 to 115 (139) |
    | the rail's button until it takes text     | 121         | 87 to 109        |
    | a key typed until painted                 | 811         | 36 to 37         |
    | first key until page results              | 480         | 199 to 217       |
    | last key until server results             | 2161        | 433 to 522       |
    | arrow key, hover                          | 23, 24      | 24, 23           |
    | Esc until gone                            | 259         | 110 to 118       |
    | a page result clicked until drawn         | 1341        | 313 to 347       |
    | `GET /api/search` on the server           | 780 to 1260 | 45 to 150        |

    Left: two letters that match 27 types still take about 400 ms on the server, and the first letter's rows (dozens of
    "New …" entries) about 200 ms at CPU x4. Guards: the "Speed guards" tests of `tests/client/command-palette.test.tsx`
    and the read count in `tests/server/global-search.test.ts`.

## Page reload (perf-load, 2026-12-14)

F5 on any page took 1.6 to 1.9 s on staging. Where it went, measured on the production build (image `2c0a777c`, restored staging
backup on a temporary PostgreSQL, own h2 Caddy; the box is shared, load 3 to 5, so compare builds only rep by rep):

- The network is not the bottleneck: HTML 105 ms, the entry script (about 740 KB gzip) is cached on a reload, assets are already
  `immutable`. The splash draws at about 800 ms, the shell at 1.1 s and the content at 1.4 to 1.5 s. The rest is the main thread:
  the entry module's top level (230 to 360 ms), the vi-VN dictionary (`rebrand`, `addResourceBundle`'s JSON clone: 90 to 130 ms),
  react-router compiling about 600 patterns, and the start-up requests that went one round trip each (session, brand, preferences
  and locale, permissions/framework/badges, page data: about 300 ms apart).
- Method (reuse it): `scripts/perf/measure-reload.mjs` (cold/warm, marks html, js, splash, shell, content; `BASES=a,b` alternates
  builds rep by rep; `RTT=100` adds latency), `profile-load.mjs`, `load-frames.mjs`, `profile-lines.mjs`, `profile-window.mjs`
  and `profile-stacks.mjs` (CPU profiles mapped to original sources), `bundle-output.mjs`, `bundle-graph.mjs` (what the entry
  holds and which import edge pulls it in). Build for analysis with `APP_BUILD_SOURCEMAP=1` (add `APP_BUILD_MINIFY=0` for
  line-level names). A client-only change needs no image: assemble the vite output with `dist/client/{extensions,locales,pages}`
  and bind-mount it over `/app/dist/client` of the same image; the old client of that image is the "before".
- Traps: Chrome keeps nothing in its HTTP cache for an origin whose certificate error was bypassed, so a "warm" load behind
  `--ignore-certificate-errors` or `ignoreHTTPSErrors` is a cold one; pass `--ignore-certificate-errors-spki-list=<sha256 of
the key>` instead (the script does). `vite build` needs `NODE_OPTIONS=--max-old-space-size=3584` here.
- Done: (1) the route files no longer pull screens into the entry chunk (`invoices/kind-defs.ts`, `payments/kind-defs.ts`,
  `parseConditions` from `data-table/filter-model`, `RepostFields` and `LedgerMergeFields` behind `lazy`): entry 2459 to
  1974 KB raw, 740 to 589 KB gzip. (2) `index.html` starts the four requests that need no user id (permissions, accounting
  framework, assistant and inbox badges) as fetch preloads beside the bundle for a device that has signed in before
  (`erp2.login.identifier`): they start at 250 ms instead of 1.1 s and are used once, not twice. Since 24/12 the same list holds
  `features`, `work/badge` and the preferences of the person signed in last (`erp2.lastUserId`, kept by the features provider;
  the address matches only for that person), and `public/brand` is fetched by `index.html` itself and handed to
  `refreshBrand` (`window.__erp2Brand`): a preload cannot say `cache: no-cache` without cookies. (3) `rebrand` copies only what
  changes (was two arrays per node). (4) `prefetchRouteModules` uses the memoized `matchRouteTree`. (5) `company-day.ts` builds
  its `Intl.DateTimeFormat` on first use. (6) `vite.config.ts` memoizes react-router's `compilePath` (pure; it ran for every
  route on every address change). Guard: `tests/project/startup-load.test.ts`.
- Left, with the measured size: the agents plugin has no `sideEffects: false`, so its barrel pulls chat, `ai`, `@ai-sdk/react`
  and zod into the entry (about 280 KB minified; needs a change in the plugin or a pnpm patch); the command palette builds its
  page list eagerly (about 28 ms, the Home page's Recent block reads it too); i18next clones every bundle on load (about 50 ms
  for a 940 KB dictionary: split the dictionary per module and load it with its route); Caddy: `encode zstd gzip` could add
  `br` (about 15 % smaller than gzip for the entry), and `preload` hints for the entry chunk's own static imports could be
  sent as `Link` headers (proposal only; Caddy was not edited).
- **Round 2 (perf-load 2, 2026-12-14)**, same method, build of the working tree with and without the changes, two app
  containers on one restored PostgreSQL, alternated rep by rep, 15 reps, warm: Home `content` 1079 to 1016 ms (long tasks 420 to
  349), `/settings/permissions` 1085 to 945 ms. CPU profile (`profile-load.mjs`, `profile-stacks.mjs`) found, and now fixed:
  (1) `addResourceBundle` of i18next 51 ms: `JSON.parse(JSON.stringify())` of the whole vi-VN and en-US bundle; (2) `getLocaleLabel` 30 ms:
  `getLocaleDefinitions()` builds an `Intl.DisplayNames` per language (10 ms each cold) at start and in every `useLocale` render;
  both in `client/lib/shared-dictionaries.ts` (a patch of `I18nRuntime.prototype` from the app, `node_modules` untouched; `skipCopy`
  is i18next's own option, and the language names are written for the three shipped languages); (3) `buildRouteNavigation`,
  `buildPageNavigation`, `buildSettingsCatalog` ran again for the same routes and denied set (sidebar, selection, palette, Home;
  `withSettingsShell` returned a new array every call): now one answer per input pair (`route-navigation.ts`, `settings-shell.ts`);
  (4) the palette's `findRouteByName` walked the whole tree per name (12 ms): one index per tree (`command-palette-model.ts`).
  The palette's page list is no longer a cost worth moving (3 ms); Home's Recent block reads it, so it stays eager.
  **Not fixed, by decision:** the agents plugin. Measured in the entry (`bundle-contents.mjs`): `ai` 709 KB, `zod` 361 KB,
  `@ai-sdk/provider-utils` 152 KB, `@ai-sdk/react` 39 KB, plugin 282 KB of source before minifying (about 280 KB after, about 90
  KB gzip) and about 25 to 30 ms of evaluation (zod `init` 6 to 19 ms) plus its parse. Cause: `sideEffects: false` is already set; the
  eager edges are `shell/layout.js` -> `chat/provider.js` -> `chat/controller.js` (`import { Chat, useChat } from '@ai-sdk/react'`,
  `isToolUIPart` from `ai`) and `chat/api.js` (`DefaultChatTransport`, `UI_MESSAGE_STREAM_HEADERS` from `ai`), reached by
  `plugin.js` through the layout extension and the header button. A patch would make `ChatProvider` load `controller.js` and `api.js`
  with `import()` when the panel opens or the first chat call happens (the header button and `shell/attention.js` need only
  `chat/provider` state and `ChatApi.list`, which can use a plain `fetch` without `ai`). Risk: every plugin upgrade re-applies a
  patch on four files of compiled output; `chatPanelPreloader` already loads the panel lazily, so the seam exists.

## Checklist for a new module

- [ ] Server items 1 to 5 hold for every new endpoint, with a query-count test and an `EXPLAIN` on PostgreSQL for each
      list.
- [ ] Every list is a `DataTable`; every form with lines uses `DocLines` with `cellDeps`/`rowDep`, `openControl` and buffered number
      boxes.
- [ ] No new `:has()`, hover transition, blend mode or per-frame container variable.
- [ ] Measured on the build at CPU x1 and x4: every main interaction under 100 ms, numbers written in the module's
      perf doc section.
- [ ] Heavy runs under `flock /tmp/erp2-heavy.lock`, one at a time.

16. **Quyền tab of a role (2026-12-13, owner: "hiệu năng cực tệ, mục tiêu ≤100 ms")**: measured on a production client build
    (`vite build --config tests/fixtures/permission-matrix.vite.mts`, `vite preview` on 5193, backend on 13100), CPU x1, 1440, median of 5
    (`storage/ui-workflow/vong-3/vai-tro-sua-thang/hieu-nang.mjs`, table in `hieu-nang.md`). Cells, chips, undo and search are 18 to 50 ms.
    Over the budget: opening the tab (about 110 to first paint), the chip "Tất cả" (83 to 116), opening the drawer (66 to 76, near the line).
    A CPU profile of the chip "Tất cả" shows script at about 88 ms and the rest native style, layout and paint of 113 module lines.
    **Done:** the Overview's list of lines goes through `useDeferredValue` (a chip that brings in 113 lines draws first, first paint
    110 to 76 ms); the matrix model is built once and shared by the page and the tab (`use-model.ts`, it was built twice on each open).
    Guard: `tests/client/permission-matrix.test.tsx` ("keeps a Tổng quan line small": at most 13 elements in a line). Round 2 table in
    `storage/ui-workflow/vong-3/vai-tro-sua-thang/hieu-nang.md`. `roleUsage` costs 130 to 160 ms on the dev database; it only feeds the hint.
    **Tried and taken back:** `content-visibility: auto` with `contain-intrinsic-size` on the Tổng quan cards: no change in the figures.
    **Open:** virtualize or window the lines of the cards. Measure with `hieu-nang.mjs` (its probe counts DOM mutations, so a click that
    touches nothing reports "KHÔNG ĐỔI GÌ" instead of a fast time; an earlier version of it reported 8 to 13 ms for clicks that did nothing).
    A build that stops the machine: `vite build` needs `NODE_OPTIONS=--max-old-space-size=3072` and ends with an out-of-memory abort after
    "✓ built", which leaves a complete `dist`.

17. **Opening the Vai trò page on PostgreSQL (2026-12-13, owner: the page waited about 2 s on staging)**: measured on staging with GET only,
    6.4 s on a cold cache and 1.9 to 4.7 s after; one call, `GET /api/authorization/permissionSets/options`, took 3.4 to 3.8 s and
    sent 495 KB, and the other calls of the page 15 to 180 ms. **The development database (SQLite) never showed it, so a page is
    measured on PostgreSQL too** (item 3 of the Database section above; a disposable `postgres:17-alpine` on a free port, removed
    afterwards; the harness builds the schema, which is what this cost follows, so staging data is not needed for it).
    **Cause, from a CPU profile of the call (a `node:inspector` Profiler around it):** 3.4 s of 4.4 s is `structuredClone`. The plugin's
    `authorizationOptions()` calls `compositeResources.list()`, which copies every composite resource deeply, once per item and again
    per action, hundreds of times; the `database.describe()` of the 81 collections was the small remainder, not the cause. The call is
    CPU on the event loop, so every other request of the page waited behind it. **Fix:** `server/routes/permissions.ts` hands the
    plugin a host that answers `compositeResources.list()` from one copy (`quickHost`) and, for the Vai trò page, an empty collection
    list; the answer is built once per process (it changes only with a deployment). The page reads `GET /api/erp/permissions/adminItems`
    (`useAdminItems`), the API key page reads `GET /api/erp/permissions/grantableOptions` (`catalogPath` of the plugin's
    `KeyPermissionEditor`). On PostgreSQL: plugin route 4.2 s, `adminItems` 109 ms first and 19 ms after, `grantableOptions` 132 ms first
    and 26 ms after; every other call of the page 10 to 17 ms.
    **Rules:** the Vai trò page and the API key page never call `permissionSets/options` or `permissionSets/grantableOptions`
    (`apiKeys/:id/catalog` of the API key detail is the plugin's own route and was not measured). Profile a slow server call before
    blaming the database: `structuredClone` or JSON work on the event loop looks like a slow query from the browser.
    Guards: `tests/server/permission-options-performance.test.ts` (on PostgreSQL: `NOCOBASE_TEST_DB_DIALECT=postgres POSTGRES_HOST=127.0.0.1
POSTGRES_PORT=<port> POSTGRES_USER=nocobase POSTGRES_PASSWORD=nocobase POSTGRES_DATABASE=nocobase_collection_builder PERF_OUT=<file>`;
    every call of the page under 100 ms, no collection in `adminItems`), `tests/server/permissions.test.ts` (the two routes and their
    sessions), `tests/client/permissions-page.test.tsx` (the page asks for `adminItems`).
18. **Long lists and tables build only what is near the scroll window (2026-12-13, Vai trò page)**: a list of over a hundred rows
    (the module list of "Theo module", the lines of Tổng quan) is cut with `#components/near-viewport` (`NearViewport` plus `chunksOf`): the
    first chunk builds at once, the others when they come within 600px of the scroller (the root is the nearest scrolling ancestor, not the page), and
    a built chunk stays built. The grid of Lưới windows its rows by index in the model (`data-row`, spacer rows above and below), and its arrow keys
    move by row and column index: a target row that is not built is scrolled to (`flushSync`) and then focused, never found through `data-cell` in the DOM.
    A chip or a toggle that only filters keeps its own `pending` state and writes the URL 250 ms later, so the click does not re-render the shell.
    A tooltip on every row of a long list is a plain `title` until the first pointer or focus on it (`ListRow`). Guard: `tests/client/near-viewport.test.tsx`,
    the DOM budget in `tests/client/permission-matrix.test.tsx`. Measured: Lưới 94 to 154 ms down to 49 to 88, chips 102 to 122 down to 72 to 88.
    Switching the role or the tab (2026-12-13, round 5): the page does not key `RoleView` by the role (that unmounted the whole detail and
    cost 45 dev ms in effects); what is open in it (the edit and delete dialogs) belongs to the role it was opened for. A role's detail is read
    with `remember: true` and read ahead by the page one role at a time when it is quiet (`prefetchRemembered`), and `useListData` shows the
    remembered answer of a new path at once, so a switch does not wait for the server. A change of role, tab or view shows at once and the
    address follows 250 ms later in one write (`goSoft` in `permissions/index.tsx`): with changes pending it goes through the leave guard
    at once, an address change from outside (Back, Forward) drops the unwritten one, and `safeGo` sends a waiting change with its own. Links
    built from the address (the history's lines) read the page's params, not `useLocation`. Do not put a `key` on a panel that returns a fragment
    in the tab switch of `roles-tab.tsx`: its old DOM stayed beside the new tab (`tests/playwright/permission-matrix.test.ts`, "one tab body").
    Measured on the build: open tab 89 / 68, switch role 90 / 94, Theo mô-đun 96 / 111 (was 147, 149, 185).

19. **A table row is its own paint layer: hover and scroll over a `DataTable` repaint one row, not the table (2026-12-15, Đánh số chứng từ,
    owner: "lướt rất lag")**. Measured in headless Chromium, CPU x4, a mouse sweep over the rows (`page.mouse.move`) and wheel scroll, with a
    CDP `Tracing` of `devtools.timeline` and `cc`; the same page next to `/settings/users` showed the page itself was no worse than another
    table. Idle: no paint. Wheel only: 17 paints. Mouse sweep only: 159 paints, one per move, 15-20 ms each (x4) on the root document, although
    the style invalidation (`disabled-by-default-devtools.timeline.invalidationTracking`) touched only the hovered row and its cells. A
    `<tr>` is not a paint layer, so Chromium re-recorded every cell of the table when one row changed its background. Making each body row
    a stacking context (`position: relative; z-index: 0`, `client/styles.css`) lets Chromium reuse the unchanged rows' paint: paint time
    over the whole run 840-1008 ms -> 367-492 ms on the 31-row numbering table (DPR 1 and 2), 1050-1300 -> 612-814 ms on Người dùng.
    Tried and no better than noise: removing the sticky filler cells when the table fits (69 -> 38 sticky elements), `contain: paint` on the
    container, `backdrop-filter: none` on the header, a flat page background instead of the radial gradient, no transitions (already off
    in `DataTable`). `will-change: transform` on the body halved the paint count but not the time. The software compositor of headless
    Chromium cannot show GPU raster or DPR cost; to check a scroll complaint there, measure paint time per hover, not frame time. Measure with
    the same sweep before and after: `Paint` count and ms from the trace, `HitTest`, `UpdateLayoutTree`, layer count (`LayerTree`).

## Forms and pop-ups (2026-12-24)

- A `:has()` rule costs by its subject: `> *`, a tag (`div`, `button`, `svg`, `input`) or `[data-slot=…]` (its attribute
  name is on hundreds of nodes) after the `:has` part makes the browser restyle the whole page on every insertion (one
  such rule: ~100 ms a pop-up). End the selector on a class or an attribute name only those nodes carry, or mark the state
  from code (`data-more-open`, `data-with-scan`, `data-last-row`).
- A list with a child route `new` has its code and first reads asked when idle (`client/routing/create-warmup.ts`); put
  a new create drawer under its list so it gets this.

## Reading a mailbox on a schedule (2026-12-25, `server/sales/mail-inbox.ts`)

- Nothing sent in 60 days means no connection. A lease row lets one process read; the connection is closed after each pass (30 s limit, backoff to 30 min).
- Keep `UIDVALIDITY` and the last UID; a pass with no new mail stops after EXAMINE. At most 200 headers a pass, bodies only for matched mail, attachments streamed, one query to match them all.
- Measured with a fake IMAP server and SQLite: no-new-mail pass 193-209 ms; first pass with 10 new mails and 2 MB of files 12 s (in the background, the fake server's chunked downloads); process RSS +52 MB after the first pass, then flat over 5 more. Opening a quotation: +1 indexed query (~0.1 ms), no network call; the list: +0 queries.

## The customer conversation (2026-12-25)

- One request per opened message or quotation dialog (`…/conversation`): header, every letter's line and only the opened letter's content; the list adds no request and no query per row. The block is a lazy chunk in Hộp thư.
- Measured on the trial (SQLite, 16 letters): 42 to 61 ms, 6,6 kB. Bundle size before and after was not measured (no production build on the shared 8 GB machine).

## A work order of several items (2026-12-25)

- The create box is one request (`…/makeLines`) however many lines; creating is one request. The list reads the joined name off the order head: no query per order.
- An order of several items reads its page, overview and `…/runs` (one join query); it asks no job card, BOM or sales order record.
- Measured on the trial (SQLite, dev server, admin): box open 1,2 s with 7 requests (1 data, 1 table setting, 5 pictures); overview 48 to 76 ms for two items, 43 to 52 ms for one item; runs 25 to 32 ms. Not measured: before this change, PostgreSQL, a production build, twelve items.

## Report pages (2026-12-25, `server/reports/`)

- One call per tab returns flat line facts; grouping, sorting, filtering by column, drill-down, print and Excel are worked out in the browser from them (`view.ts`), so none of those asks the server again. Only "nhập/xuất/tồn" asks for one item's movements when a figure is opened.
- Names, units, groups and owners are read once per id set (`mapById`, `namesById`), never per row. On the demo data every tab answers in 25 to 70 ms.
- Above 200 rows the table pages (`DataTable` pagination) instead of drawing everything; rows are not virtualised.
- Cell picking marks `td` elements by hand, so dragging redraws no row (`selection.ts`).

## Opening a record in one round (2026-12-26)

A record used to open in four rounds, each waiting on the one before, and filled in piece by piece.

- **The page read brings what the screen will ask.** `server/record-page/open-reads.ts` lists those reads per type; each runs through the app's own route with the caller's headers, so permissions are exactly those of the separate call, and a refused one is left out. The client (`client/lib/read-ahead.ts`) hands them to the request the screen then makes, and `useListData` shows them on the first render. A new read on a record screen is added to that list, with the same query string.
- **A record seen before shows at once** and is read again quietly. Any write of one's own drops the whole memory; a form being typed in (draft, returned) is never shown from memory.
- **All saved table and drawer settings are one read a session** (`me/savedTableSettings`).
- **Comments and history are read when their tab is opened.**
- **While a `GET` is answered, `collections.get()` hands out one frozen copy** (`server/providers/collection-read-cache.ts`): copying the definition on every call was the largest server cost of a page. Never change what it returns.
- **Forced layout.** A measure in `useLayoutEffect` costs a whole layout of the form (60–80 ms here). Depend on values that stay the same between renders (keys, not arrays made anew) and let a `ResizeObserver` tell of later changes.

## Reading a barcode with the camera (2026-12-26, `client/components/scan-*.ts`)

1. **Ask the camera for its size** (`ideal` 1920×1080, `scan-device.ts`). With none, phones give 640×480 and a long code or a
   code held away has about one point per bar.
2. **Name the symbologies** (`SCAN_FORMATS`), one result, the looks take turns (small and quick first, then full size, thorough, averaged
   down the columns; a look that read is used again); a code with no check digit needs two reads. Never "all formats, try everything, 255 results" per frame.
3. **Decode in a worker** (`scan-decode.worker.ts`, inlined so it also works from a CDN; the wasm stays our own file). Android
   keeps its own `BarcodeDetector`.
4. **The reader and camera start together**, and on touch screens the reader is fetched while idle.
5. Proof: `storage/ui-workflow/qt-bo-o/quet-ma/do/` (fake camera videos made by script, before and after, CPU ×4). A CPU throttle
   from DevTools does not slow workers: slow them in the test build.

## Long tables (2026-12-27)

Three layers in `client/components/data-table/`, each measured on the packaged build (old, new in turn, 7 runs, median ms to the last change):
stock ledger 2499 to 904 first and 2497 to 491 on return; stock summary 1376/952 to 891/420; lots 809/605 to 695/396; sales order report 1104/766 to 838/422; lists on return 400/247/363 to 270/207/216.

- **Widths are remembered** (`kept-measure.ts`): a table shown again is right on its first frame. Dropped when the user changes. A test that renders one `tableId` twice must call `forgetAnswers()` between cases.
- **The first measure draws only the rows that decide the widths** (`sample-rows.ts`): the first ones, the widest text of each field and each short word. A rows check measures again if a drawn row is cut.
- **Only the rows near the window are drawn** from 60 rows on (`row-window.ts`). Printing and `FILL_ROWS_EVENT` (copying report cells) draw them all; code that reads rows from the page dispatches that event first. The browser's find sees only drawn rows, so Ctrl+F, Cmd+F and F3 draw them all in the visible tables. Row ids may hold any character (a group report puts `\u0001` in them): never join them with a separator and split again, which looped the stock summary into "page could not be loaded".

## Home answers kept per person (2026-12-27)

`server/home-board/kept-answer.ts`: `homeWork`, `homeQuickCreate` and `homeSummary` are kept per person and checked against one statement that reads the write stamps (audit trail, bins, work items, todos, approvals, permissions, units). Repeat calls: `homeWork` 640–1150 to 25–50 ms, the two others 65 to 28 ms; a new draft shows at once. Any write recomputes everybody's answer, not only the changed type's. A new source of a Home figure must be in the stamp, or it stays old for up to 5 minutes. No memory for API-key calls; each process keeps its own.

## Draft purchase invoice: reads with its page (2026-12-27)

`open-reads.ts` now lists what the draft form asks. Median ms to the last change, old to new: open again 946 to 729 (8–9 requests to 0); first open 1153 to 1214, no gain (the server answers one request at a time, so the reads only move inside the page call). Taking the goods read back out made the first open slower still (1389).

**Still to do:** a draft form is still drawn several times after it opens (the record reaches the drawer through an effect, each later read redraws the whole form). Typing is within the ceiling: 45 ms a key in a line, 76–126 ms in a head field.

## Tried and taken out: sending a record page line by line (2026-12-27)

The page bundle was streamed (NDJSON: the record first, each read as ready, sub-requests sharing the caller's session).
A/B on the packaged build, 5 runs, time to the last change without and with it: confirmed invoice 681 / 716 ms, sales
order 727 / 674, work order 711 / 886, purchase order 652 / 665; the whole answer took the same time on the server.
The screen is drawn after the reads either way, so it was removed. On SQLite such a stream also needs a timer turn
after its first line, or nothing is flushed until the end. Try again only with a screen that draws before its reads.
