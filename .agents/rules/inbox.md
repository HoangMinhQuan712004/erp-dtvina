# The Inbox (Hộp thư)

Direction A "Dòng việc theo ngày" of `docs/design/inbox-redo.md`, built 2026-12-03. One list of rows for everything
that reaches a person: approval tasks, work items, plain notifications and the rounds they sent. Read this before
changing `client/pages/inbox.tsx`, `client/extensions/nocobase-inbox/` or what the bell, the sidebar and Home show.

## Where things are

- `client/pages/inbox.tsx` only gives the page its icon and tone and renders `InboxPage`.
- `client/extensions/nocobase-inbox/` (the application's own code now, not a generic block):
  - `rows.ts` the pure model: `buildRows` (messages about a waiting task or work item fold into its row; identical
    messages of one day merge into "N lần"; newest first), `documentTitle` (never writes the type code twice, never
    shows a raw key), the filters per tab, `groupByDay`, `selectionTotal`/`allApprovable`, and the address
    (`readSelection`, `readFilters`) that still understands the old parameters. Test: `tests/client/inbox-rows.test.ts`.
  - `use-inbox-data.ts` the queries (plugin messages, pending tasks, my work, my queue; handled, submitted and done
    work only on the Đã xử lý tab; `inbox/search` from two characters) and `useInboxCounts`, the one source of every
    unread and to-do number (bell, bell panel, sidebar, phone bar, Home, tab counts), capped by `capCount` ("99+").
  - `inbox-page.tsx` the page (header, tabs with counts, chips, selection bar, day groups, auto-load with a fallback
    button, keyboard keys, the confirm box, delegations); `inbox-row.tsx` one row; `inbox-drawer.tsx` the detail.
  - `deferred-decisions.tsx` + `deferred-context.ts` the 5-second approval window (see below).
- `server/routes/inbox.ts` `GET /api/inbox/search?q&offset&pageSize`: the viewer's own messages (taken from the
  session), words in any order without case or accents, newest first, reading at most the newest 3 000 rows with one
  indexed query (`notification_in_app_user_idx`) and `truncated` when older ones were not read. Test:
  `tests/server/inbox-search.test.ts` (signed out 401, only own messages, bad query 400, same query count at 5 and 400 rows).
- `GET /api/approvals/tasks` rows carry `amount` (`server/approval/money.ts` picks the type's money field: the first
  of `MONEY_FIELD_NAMES` the type has; one query per type, not per row). The client reads it with `isMoneyField` and
  `formatMoney` (`client/components/approval/money.ts`, VND without decimals). Test: the 80-million example in
  `tests/server/approval.test.ts`.

## Rules

1. **A new kind of thing in the Inbox is a row.** Add it to `buildRows` and `rowIdentity` (tone and icon); do not
   bring back a feed or category registry. Approval and assignment no longer register anything.
2. **Duyệt is deferred 5 seconds; Từ chối never is.** Approving (row button, drawer, "Duyệt và sang việc kế tiếp",
   "Duyệt N đơn") marks the row "Đã duyệt" at once and shows one toast with "Hoàn tác"; the request leaves after
   `UNDO_MS`. Leaving the page (link, tab close, reload, unmount) sends what waits at once with `fetch` and
   `keepalive`, because `ApiClient.request` has no `keepalive`. A failed send returns the row, says so, and checks the
   failed rows again once (the page applies a failure once, so "Bỏ chọn" works after it). Reject asks a mandatory
   comment, per item, and goes at once.
3. **Bulk approve is approvals only**, with one confirm box that lists each document with its amount and the total.
   The selection bar shows the money total only when every checked row is an approvable approval; a mixed
   selection offers read and delete instead.
4. **A phone has no action on the row**; the row opens the drawer where the buttons are. A desktop row has one: Duyệt,
   Nhận việc (`work/items/:id/claim`) or Tải tệp. No swipe.
5. **The address keeps the old links**: `?approvalTask=`, `?workItem=`, `?item=`, `?tab=`, `?kind=`, `?q=`, and the
   older `?view=todo`, `approvalItem`, `workEntry`. Notices already sent must keep opening. Push replaces nothing: opening
   a row pushes one history entry, so Back closes the drawer and keeps the scroll place.
6. **One unread number.** Anything that shows it uses `useInboxCounts`; never read the plugin's count again beside it.
7. **A row stays cheap**: `memo`, `content-visibility: auto`, hover changes only the background, the list loads more
   near the bottom (IntersectionObserver) rather than rendering everything. Windowed virtualization for 200+ rows and the
   "N tin mới" banner for arrivals are not built yet (Pending).
8. **Words**: the Inbox's copy is `client/locales/inbox-page/` (merged as `inboxPage`); a document field that has no
   translated title shows through `inboxPage.fieldNames` or its spaced name, never the raw key.

## Checking by hand

`storage/ui-workflow/inbox-build/check.mjs` operates the page in one Chromium at a given width
(`WIDTH=390 HEIGHT=844 TOUCH=1 node …`) with the test account of `/root/.config/erp2-e2e.env`; approvals and work are a
stateful stand-in with the real shapes (the dev database has no document type that starts an approval cheaply), the
messages are real. Timings: `scripts/perf/measure-inbox.mjs` on the build.
