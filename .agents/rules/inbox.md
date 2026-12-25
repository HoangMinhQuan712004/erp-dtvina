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
  - `use-inbox-data.ts` the queries (plugin messages, pending tasks; handled and submitted only on the Đã xử lý tab.
    Work is not listed here (it lives on Công việc), so no number of this page counts it; `inbox/search` from two characters) and `useInboxCounts`, the one source of every
    unread and to-do number (bell, bell panel, sidebar, phone bar, Home, tab counts), capped by `capCount` ("99+").
  - `pane-row.tsx` the 56 px row of the two-column list (`PaneRowView`); `pane-bodies.tsx` the reading pane's frame and
    its bodies (`PaneBody`: approval, work, round, mention, result of an approval, notice and export files);
    `inbox-row.tsx` is the taller row of the drawer layouts (below 1024 px).
  - `inbox-page.tsx` the page (header, tabs with counts, chips, selection bar, day groups, auto-load with a fallback
    button, keyboard keys, the confirm box, delegations); `inbox-row.tsx` one row; `inbox-drawer.tsx` the detail (drawer body, also the pane's);
    `inbox-pane.tsx` the reading pane and its summary; `mention-body.tsx` the mention's pane; `inbox-link.tsx` a link to a record
    from the detail.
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
4. **A phone has no action on the row** (the 1024 px and wider list is rule 21: icon buttons on hover only); the row opens the drawer where the buttons are. A desktop row has one: Duyệt,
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
8. **Every row has a left column**: below 1024 px the checkbox on desktop (always drawn) and the unread dot beside
   it, on a phone only the dot; from 1024 px see rule 21 (the box takes the icon tile's place on hover or while picking). A row's action is the same kind of thing for the same kind of row (see `RowAction`):
   approval Xem + Duyệt, pool work Nhận việc, assigned work "Đã nhận" + Xem, Excel Tải tệp, a handled or sent row Xem,
   a plain notice none. The filter chips are Duyệt, Việc được giao, Nhắc đến, Excel, Kế toán, Hệ thống (rule 24) and Quá hạn, each with its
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
      **is a real `<a href>`** (`Link`): Ctrl/Cmd-click and the middle button open it in a new tab (the row counts as
      read, `follow`). A plain click is the page's (`go` in `inbox-page.tsx`: marks read, keeps the list's scroll place
      per history entry, makes the row the selected one, then navigates with `originState`): below 1024 px it opens the
      page, from 1024 px (rule 19) it selects the row into the reading pane. "Mở" on the row opens the page at every
      width; Enter does too. Below 1024 px the desktop action column also has an ⓘ arrow that reads the message in
      the drawer (`peek`; Shift+Enter does the same); the two-column layout has no ⓘ, the pane is the reading.
      A row with no page selects/opens its detail as before.
    - A row about a document (approval, work, a round I sent) keeps the drawer or pane, because the decision is made
      there (levels, lines and the 5-second window); its **title is a real link to the document** (`row.doc`,
      `useDocumentHref`), the detail has a clear "Mở chứng từ" button under its head, and the two-column row has "Mở".
      Do not open the document page on a row click: the record page's decision bar has no undo window, no batch and
      no "sang việc kế tiếp".
    - The bell opens a message with a page straight there (not the Inbox first); a task or work message opens its
      detail in the Inbox, an Excel notice its file card.
    - Any new kind of row must say how its record is reached in one action, and a test says so.
13. **"Nhắc đến" (a mention in a comment) is its own kind** (`mention`, `@` icon, magenta tone, chip with count),
    recognised by its route `/records/<type>/<id>?comment=` (`isMention`); it is not "Hệ thống". A reply to one's
    comment carries the same route and sits under the same chip; answered and named at once is one notice. The other
    notices that used to pile into "Hệ thống" now have their chips (rule 24). The mention's text is not in the notice
    (server/record-page/notify.ts keeps the comment out of it on purpose), so the row shows the notice's own sentence,
    not an excerpt.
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

19. **Laptop and wider reads in two columns** (owner 2026-12-04: the drawer "chiếm gần nửa màn, làm mờ và che danh sách";
    he chose the Gmail/Outlook way on a laptop). From **1024 px** (`WIDE_QUERY`, `useWide`: the app's `lg`, where the
    shell's sidebar sits beside the content; a portrait tablet 768 to 1023 is too narrow for a list plus a reading pane
    of a useful width) the page is the list column (`clamp(22rem, 40%, 34rem)`: 387 px at 1024, 489 at 1280, 544 from
    1440) and the reading pane (`inbox-pane.tsx`, always there, scrolls on its own, no overlay, nothing covered).
    Below 1024 px and on phones the drawer of commit `64e6618c` stays unchanged (rules 15 to 18). This is a deliberate
    exception to "a record's detail opens in a drawer" (components.md): only the Inbox, only on wide screens; every other
    module's record still opens in a drawer.
    - A click on a row shows it in the pane at once and marks it read; J/K move the selection (also with none yet) and
      the pane follows; Enter opens the record (not on a button of the pane or header). The address keeps
      `?item=`/`?approvalTask=`/`?workItem=` so old links and Back still work; **a selection never pushes history**
      (`replace` always), so Back leaves the Inbox in one press and the list's history is not filled by J/K. Going to a
      record first replaces the entry with the clicked row selected, then pushes the record, so ×/Esc/Back return with
      that row open.
    - The row is narrow (rule 21 draws it: 56 px, icon buttons only on hover; the older "actions on a line under it" is
      gone). Rows do not read the address (no `useLocation` inside a row): the
      origin is made when a link is followed, and every callback handed to a row is stable (`useStable`), so a
      selection redraws two rows.
    - The pane is `DrawerBody` (`inbox-drawer.tsx`) with `onGo` set: the same content as the drawer (approval, work,
      round, message, Excel card), its title a real link to the record, no ‹ › (J/K). Nothing selected: a summary (waiting
      on you, unread, the keys), never an empty box. Loading and errors are inside the pane; the list never jumps.
20. **A mention's pane shows the comment** (`mention-body.tsx`): the comment the notice names (`?comment=` of its route),
    read when the pane opens from `GET /api/documents/:type/records/:id/comments?through=<comment id>`, which reads back
    from the newest to that comment however old it is (the viewer's own right to the record is checked there, as when
    opening it; the notice still never holds the text), a short summary of the record from `…/page` (type, code, name,
    status: the page API has no field labels, so no other fields), and the big "Mở <loại> <mã>" button. The two requests
    load apart. Comments stand as on the record: older above, newer below, a reply with its one-line quote, pictures
    and files under the words; a comment with only pictures or files shows those, never an empty box. No right
    (401/403/404): "Bạn không còn quyền xem bản ghi này." and the button stays; a comment deleted since: the latest
    three, with a line saying so. Tests: `tests/client/inbox.test.tsx` (wide screen).

Focus after a record closes: both row components carry `data-return-focus={row.key}` and their main button
`data-return-focus-target`, so ×, Esc and Back put focus back on the row that opened it (mechanism and Esc while
loading: record-page.md, "Focus and Esc after a record"). Keep both attributes on any new row layout.

## Checking by hand

`storage/ui-workflow/inbox-build/check.mjs` operates the page in one Chromium at a given width
(`WIDTH=390 HEIGHT=844 TOUCH=1 node …`) with the test account of `/root/.config/erp2-e2e.env`; approvals and work are a
stateful stand-in with the real shapes (the dev database has no document type that starts an approval cheaply), the
messages are real. `storage/ui-workflow/inbox-open/` (`check.mjs`, `check2.mjs`, `check-bell.mjs`, `check-header.mjs`)
operates rule 12 against the dev account's real mentions; `storage/ui-workflow/inbox-return/` (`check.mjs`, `check2.mjs`) operates rule 16; `storage/ui-workflow/inbox-phone/` (`check.mjs` for 360 to 1440 widths, `flow.mjs` for rule 18) operates rules 15, 17, 18; `storage/ui-workflow/inbox-pane/` (`check.mjs`, `WIDTH=1440 HEIGHT=900 node …`, `TOUCH=1` for 768 and 390; `measure.mjs` click-to-pane) operates rules 19 and 20. Timings: `scripts/perf/measure-inbox.mjs` on the build (numbers in `docs/design/inbox-redo.md`, section 8).

21. **The laptop list is the v3 mockup** (owner 2026-12-04, "ổn rồi đó làm đi"; mockup
    `docs/design/mockups/inbox-redo/v3-laptop.html`, shot `storage/ui-workflow/inbox-redo/v3-laptop.png`; reason: the
    earlier two-column list showed six 120 px rows with a permanent "Tải tệp"/"Mở" on each, seven identical export
    notices, an unlit open row and a bottom strip of keys). From 1024 px (`wide`):
    - **The head** (`wideTop`): no title and no to-do sentence (the app bar says "Hộp thư", the "Cần xử lý" tab carries
      the count); one line of tabs with small counts, the "Đọc hết" icon button and "…" (delegations, keyboard
      shortcuts); then the search; then 26 px chips with a colour dot and a count that **wrap** onto a second line.
      The `?` key and "…" open the shortcuts dialog; **there is no permanent strip of keys**.
    - **The row** (`PaneRowView`, 56 px, `data-slot=row-link|row-select`): the unread dot, a 32 px tile, the title (bold
      while unread) and one line under it (who or what, then the amount and deadline chips), the time at the right and
      "N lần" under it. The icon buttons (Duyệt, Nhận việc, Tải tệp, Mở; `aria-label` and `title`) take the time's place
      only on hover, on the selected row and under keyboard focus; the checkbox takes the tile's place on hover, on a
      checked row and while any row is checked (`data-picking` of the list); the key X still picks. Hover changes only the
      background, no `:has()`.
    - **A click shows the row in the pane**; a row with a record is a real `<a>` to it, so Ctrl/Cmd-click and the middle
      button open the record in a new tab (the row counts as read); the "↗" button goes to the record in the same tab with
      the origin kept (rule 16). The title of a document row is no longer a separate link: the whole row is the link.
    - **Notices merge by kind, title and source in one day** (`mergeKey` in `rows.ts`): an export merges with its
      siblings though each has its own file; any other notice only when it leads to the same place (or, with none, says
      the same words), so two comments of one person stay two rows. The row carries `members` (its notices, newest
      first); read, unread and delete act on every `itemIds`; the pane lists each file with its time, row count and its
      own "Tải" and the main button downloads the newest; the drawer lists a file card per member. (This replaces the old
      rule that merged only notices with the same link.)
    - **The pane** (`PaneBody`): soft `muted` ground, a column at most 760 px wide; on top the kind and the time, then the
      large title (a link to the record), the sender or state line, and one row of buttons: the main one names its goal
      ("Mở PDN-2026-00042", "Mở Khách hàng KH00002", "Tải tệp", "Tải tệp mới nhất", "Mở trang liên quan"), then "Đánh
      dấu chưa đọc/đã đọc" and "Xoá" (not for a row that waits on the viewer). Content is cards: the reason and the
      document of a returned notice (rule 22), the comment and record summary of a mention (rule 20), the files of an
      export, the words of any other notice; approvals keep their detail (levels, lines, decision bar), work its panel
      and a round I sent its progress, in the same frame. No empty card is drawn.
22. **A notice of an approval's end is a returned/approved document** (`resultOf` in `rows.ts`): the notice's route is
    `/inbox?kind=approval&approvalItem=run:<type>:<record>:<run>&result=returned|approved` (`runPath` in
    `server/approval/service.ts` adds `result`; older notices lack it and read the outcome from the title's first
    words, used only for the icon). Its row is of the kind `approval` (rule 24: it sits under the "Duyệt" chip) and has its own tile (`rowIdentity`: rose "↩" returned, green check approved), `doc` (so "Mở"
    and the pane's main button lead to the document) and `result`. The pane reads, when it opens and with the viewer's own
    rights, `GET /approvals/documents/:type/:id/progress` (the round with that `runId`: the last no (or last yes) task gives
    the person, their level title as the role and their comment: the card "Lý do trả lại" / "Ý kiến khi duyệt", hidden
    when there is no comment) and the record page bundle (type, number or code, status badge, amount from the first of
    `MONEY_FIELD_NAMES`, creator "Bạn" when the creator is the round's submitter). No right: the document card says so
    and the button stays. Tests: `tests/client/inbox-v3.test.tsx`, `tests/client/inbox-rows.test.ts`.
23. **The open message is always on the list and in view** (owner 2026-12-04: the earlier build did not light the open
    row and the pane lost its place in the list): `activeKey` is the key of the row the pane shows (found by `?item=`
    among every merged row's `itemIds`, so a merged row is lit though the address names an older message); the row is
    highlighted and an effect scrolls it into view (`scrollIntoView({ block: 'nearest' })`, retried a few frames until the
    row exists) when the address, J/K, a click at the edge or Back from a record makes it the open one. A list that draws
    60 rows at a time first draws as far as that row. An address naming a message that is not on the loaded pages loads the
    next page one after another (at most 20, `MAX_FIND_PAGES`) until it shows; one the tab, chip or search hides makes
    those filters step aside once (to "Tất cả", else "Đã xử lý", chip and search cleared; `reconciled`) so the list and the
    pane never disagree. Clicking a row later never moves the filters: an approved row leaving "Cần xử lý" stays open in
    the pane.

24. **Every notice lands under the chip a person would look for** (owner 2026-12-04: "Hệ thống" held approval results,
    hand-over notices and accounting mail). `noticeKind` (`rows.ts`) decides from the notice's route alone, since that
    is the only mark a notice carries. All emitters, found by searching `target: { type: 'route'` in `server/`:

    | Emitter (`server/…`) | Route | Chip |
    | --- | --- | --- |
    | `approval/notify.ts`: assigned, forwarded, consulted, reminder, delegation, returned, approved (and the end of a round, `approval/service.ts` `runPath`) | `/inbox?approvalTask=`, `?approvalItem=run:…&result=`, `?approvalView=` | **Duyệt** (`approval`, amber) |
    | `assignment/notify.ts`: queued, assigned, returned, takenBack, cancelled, dispatchOverdue, workOverdue, escalated | `/inbox?workItem=` | **Việc được giao** (`work`, blue) |
    | `todo/notify.ts` (Assign To by hand): assigned, removed | `/records/<type>/<id>` with no `?comment=` | **Việc được giao** |
    | `record-page/notify.ts`: a mention, a reply | `/records/<type>/<id>?comment=` | **Nhắc đến** (`mention`, magenta) |
    | `excel/notify.ts`: finished, failed | `/excel/tasks/<id>` | **Excel** (`excel`, teal) |
    | `accounting/accounting-mail.ts` (dunning letter, payment request, auto repeat, deferrals, depreciation, auto-email report) and `documents/submission-queue.ts` (a posting that finished at `/accounting/…` or failed at `/settings/accounting/submission-queue/…`) | `/accounting/…`, `/settings/accounting…` | **Kế toán** (`accounting`, cyan, receipt icon) |
    | `notification-settings/service.ts`: the test messages | `/settings/notifications/…` | **Hệ thống** (`system`, violet) |

    Only what belongs to nobody else stays "Hệ thống" (a route the table above does not name, or no route). A new
    emitter either uses a route that already lands in a chip or adds its case to `noticeKind`, this table and a test
    (`tests/client/inbox-rows.test.ts`). **A notice is a row of its chip without being a task**: a notice of kind
    `approval` has no `task`, so it gets no Duyệt button and `allApprovable` is false; the tile (`rowIdentity`) still
    shows a returned or approved result. Seven chips (six and "Quá hạn") still fit on one line at 1024 px, wrapping onto
    a second line as rule 21 says. A posting-queue notice that finished leads to the document's own page, which may
    not be under `/accounting/` (a non-accounting document): it then stays "Hệ thống" until its route says otherwise.

25. **Small rules of the same pass** (owner 2026-12-04):
    - A row under its day header says only the clock (`rowTime(…, inDayGroup = true)` in `row-format.ts`); the day stays
      in the pane's file list and the drawer, which are not under a header.
    - The drawer's title never gets cut (rule 26 replaced the three-line clamp: `data-slot=inbox-drawer-title`, no
      `truncate`, no `line-clamp`): on a phone a cut title hid what the message was.
    - The command palette opens a record with `originState` (`client/components/command-palette.tsx`, `go(path, true)`),
      so closing the record returns to the page the palette was opened on, as the Inbox, the bell and "Việc của tôi" do.

26. **The drawer below 1024 px is the pane's body in a thinner frame** (owner 2026-12-04, "làm nốt các phần còn dở"; the
    drawer had been the old head with five icon buttons squeezing the title into a 140 px column, and none of rule 21's
    cards). `DrawerBody` (`inbox-drawer.tsx`) only builds `bar` and renders `PaneBody` with it; **there is one body**
    (`pane-bodies.tsx`) for every width, so a new card or button is added there once. Differences are only the frame:
    - `bar` (`data-slot=inbox-drawer-bar`) is the first thing in `PaneHead`, inside the scrolling column (it is not
      pinned, as rule 17 wants a thin top): the drawer's expand button when it has one, ‹ › on the left, "1 trên N" and
      × on the right, nothing else, 44 px on touch. Read/unread and Xoá are the head's own text buttons, as in the pane.
    - The title is under it across the whole width (`data-slot=inbox-drawer-title`, wraps, never cut).
    - Links carry `originState` (`PaneBody` reads it; the pane passes `onGo` instead), so × on the record returns here.
    - Phone only (`max-sm:`): the main button takes a whole line and may wrap its words, the two others share the next
      line, `PaneFacts` stack label above value. `max-lg:` trims the frame's padding. From 1024 px none of this applies.
    Tests: `tests/client/inbox-v3.test.tsx` ("the drawer of …"), `tests/client/inbox.test.tsx` (title not cut).
    Checked by hand with `storage/ui-workflow/inbox-v3c/check.mjs` (390, 768, 1440).

## Since 2026-12-23 (mockup dv-q8, wins over older rules here)

- No work or ToDo rows: work lives on `/work`. The Inbox holds approvals and messages.
- The wide list head is the tabs plus search, type filter (a menu), read all and ⋯; no chip row, and the search box opens on demand or with `/`.
- A pending approval reads "<type> chờ bạn duyệt" with the party under it; its pane is title and amount, the road strip, the lines with units, and "Mở chứng từ" beside Trả lại and Duyệt.

## Khách trả lời báo giá (2026-12-25)

- Loại tin `reply`: nhận ra ở tin có liên kết `/sales/quotations/<id>?mail=<mailId>` (`noticeKind` trong `rows.ts`). Tiêu đề là tên khách, dòng hai là lời đầu của khách (người không xem giá: câu chung); tin đẩy giữ câu chung.
- Bấm dòng là đọc ngay trong Hộp thư (`ReplyMessage`, nạp lười): không nút "Mở", không nút phụ trên dòng. Điện thoại có đầu riêng (quay lại, tiêu đề, khách, ⋯), không hàng nút dưới đáy.
- Tin "không tới khách" dùng cùng khung, tiêu đề "Thư chưa tới khách".

- "Báo giá lại" (nút giữa "Đặt đơn bán" và "Báo mất"): cuộc trao đổi của báo giá mới gồm cả thư của các báo giá nó thay (`quotationChain`, `mail-thread.ts`); thư gửi báo giá mới đi tiếp chuỗi thư cũ và điền địa chỉ khách vừa viết từ đó (`answeredFrom`, không đổi email trên hồ sơ khách). Thư của báo giá đã thay không có "Gửi lại".
