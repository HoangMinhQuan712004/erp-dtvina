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
6. **Tabs read Tất cả, Cần xử lý, Chưa đọc, Đã xử lý, left to right** (owner 2026-12-03: "Tất cả" stands first;
   `INBOX_TABS`). The tab that opens is still Cần xử lý while anything waits, else Tất cả, or the one remembered.
   **One unread number.** Anything that shows it uses `useInboxCounts`; never read the plugin's count again beside it.
7. **A row stays cheap**: `memo`, `content-visibility: auto`, hover changes only the background, the list loads more
   near the bottom (IntersectionObserver). From `WINDOW_FROM` (200) rows each day is cut into blocks of `BLOCK_ROWS` (40)
   and `WindowedBlock` (`windowed-block.tsx`) draws only the blocks within 900 px of the screen, an empty box of the
   measured height elsewhere; the block holding the open or keyboard-selected row is forced drawn. The search box is its
   own component (`SearchBox`): a keystroke redraws only it, and the page filters only on the text settled after 250 ms.
   New messages that arrive while the person is scrolled down more than 80 px (and not from their own read, unread or
   delete) show the "N tin mới" banner (`inbox-new-banner`) instead of moving the list.
8. **Every row has a left column**: the checkbox on desktop (always drawn, never only on hover), the unread dot beside
   it; on a phone only the dot. A row's action is the same kind of thing for the same kind of row (see `RowAction`):
   approval Xem + Duyệt, pool work Nhận việc, assigned work "Đã nhận" + Xem, Excel Tải tệp, a handled or sent row Xem,
   a plain notice none. The filter chips are Duyệt, Việc được giao, Nhắc hạn (Quá hạn), Excel, Hệ thống, each with its
   coloured tile (`kindIdentity`) and its count (`chipCounts`); a phone scrolls the chip row, so "Quá hạn" stays last.
9. **Type names are Vietnamese, never a code or an English fallback**: `typeLabel` returns the translated type name or
   nothing, `typeWord` falls back to "chứng từ". Never build a title from the type code.
10. **The approval drawer has one title** (the row's), the subtitle "Chờ bạn duyệt, cấp N trên M", the amount big, the
   lines table, the levels with their state, and omits every block that is empty (`approval-drawer.tsx`).
11. **Words**: the Inbox's copy is `client/locales/inbox-page/` (merged as `inboxPage`); a document field that has no
   translated title shows through `inboxPage.fieldNames` or its spaced name, never the raw key.

12. **A row's record is always one action away** (owner 2026-12-04: "phải vào mãi bên trong để mở được bản ghi"; two
    clicks to reach a record is a defect). By kind of row:
    - A notice with a page of its own (`row.href`: its route is not the Inbox's and not a file; `itemHref` in `rows.ts`)
      **is a real `<a href>`** (`Link`): click, Enter, a tap, Ctrl/Cmd-click and the middle button all open the page, and
      the row counts as read (`follow` in `inbox-page.tsx`, which also keeps the list's scroll place per history entry
      for Back). The desktop action column adds "Mở" and an arrow that reads the message in the drawer (`peek`;
      Shift+Enter does the same). A row with no page opens the drawer as before.
    - A row about a document (approval, work, a round I sent) keeps the drawer, because the decision is made there
      (the drawer holds levels, lines and the 5-second window); its **title is a real link to the document**
      (`row.doc`, `useDocumentHref`, the same resolution as the work panel) and the drawer has a clear "Mở chứng từ"
      button right under its head. Do not open the document page on a row click: the record page's decision bar has no
      undo window, no batch and no "sang việc kế tiếp".
    - The bell opens a message with a page straight there (not the Inbox first); a task or work message opens its
      drawer in the Inbox, an Excel notice its file card.
    - Any new kind of row must say how its record is reached in one action, and a test says so.
13. **"Nhắc đến" (a mention in a comment) is its own kind** (`mention`, `@` icon, magenta tone, chip with count),
    recognised by its route `/records/<type>/<id>?comment=` (`isMention`); it is not "Hệ thống". Other notices that
    still land in "Hệ thống" and may deserve their own kind later: returned-document and approval-result notices,
    Assign To (todo) notices, accounting mail, the submission queue's notices, and the settings' test message. The
    mention's text is not in the notice (server/record-page/notify.ts keeps the comment out of it on purpose), so the
    row shows the notice's own sentence, not an excerpt.
14. **A chip or tab that shows nothing of the loaded pages while older pages remain keeps loading** instead of saying
    "empty" (`emptyButMore`); the older mentions sit beyond the first 30 messages.
15. **Nothing in the list is pinned** (owner 2026-12-04, iPhone shot: a sticky day header hid the only row of its day and
    two headers stacked; the earlier per-day `<section>` fix was a guess). A day header is an ordinary block that scrolls
    with its rows at every width. A pinned title may never cover a row; if some other page pins one, it must show the
    row under it (scroll padding) and a test must say so (`tests/client/inbox-day-header.test.ts`).

16. **A record opened from the Inbox or the bell returns there** (owner 2026-12-04: × sent the person to the Khách hàng
    list). Every link that opens a record (`row.href`, the document title, "Mở chứng từ", the drawer's "Mở", Enter,
    the bell's items) carries `originState(...)` (`#lib/return-origin`); the record's ×, Esc, backdrop, breadcrumb and
    Xoá go back through history to the same Inbox entry (tab, chips, scroll). Mechanism and the rule for new openers:
    `record-page.md`, "Where a record returns to". The bell's label is "Hộp thư" on the Inbox page, else "Trang trước".

17. **The phone's top is thin** (owner 2026-12-04: "nhiều diện tích trống"). Below `md` the header (title only for screen
    readers, since the app bar already says "Hộp thư"; the to-do label, search, "Đọc hết", "…" on one line), the tabs
    and the chips are the first things *inside* the scroller (`usePhone`, `topBlock` in `inbox-page.tsx`), so they scroll
    away with the list; only the tab row stays, 48 px (`max-md:sticky`, the one `sticky` in the file). The search button
    stays here because the app bar's search is the app-wide one, not the messages'. From `md` up the block is outside
    the scroller as before. Measured at 390×844: pinned part 217 px + a pinned day header before, 48 px after; rows
    fully visible at first paint 2 before, 7 after.
18. **A phone reads a message with one touch-size button** (owner 2026-12-04: "làm như nào để vào xem chi tiết 1 cái hộp
    thư"). A row with a page keeps "tap = open the page"; it gets an ⓘ button (44×44, label "Xem nội dung",
    `data-slot=peek-phone`) at its end that opens the drawer, whose first control is the big "Mở …" button. The desktop
    arrow is the same icon and handler. A row with no page opens the drawer on tap. No swipe, no long press. On a phone
    the drawer is the existing full-width right drawer (Back closes it), not a new bottom sheet: one pattern for every
    record detail.

## Checking by hand

`storage/ui-workflow/inbox-build/check.mjs` operates the page in one Chromium at a given width
(`WIDTH=390 HEIGHT=844 TOUCH=1 node …`) with the test account of `/root/.config/erp2-e2e.env`; approvals and work are a
stateful stand-in with the real shapes (the dev database has no document type that starts an approval cheaply), the
messages are real. `storage/ui-workflow/inbox-open/` (`check.mjs`, `check2.mjs`, `check-bell.mjs`, `check-header.mjs`)
operates rule 12 against the dev account's real mentions; `storage/ui-workflow/inbox-return/` (`check.mjs`, `check2.mjs`) operates rule 16; `storage/ui-workflow/inbox-phone/` (`check.mjs` for 360 to 1440 widths, `flow.mjs` for rule 18) operates rules 15, 17, 18. Timings: `scripts/perf/measure-inbox.mjs` on the build (numbers in `docs/design/inbox-redo.md`, section 8).
