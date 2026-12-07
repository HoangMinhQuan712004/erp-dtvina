# Record page

The design is [docs/design/record-page.md](../../docs/design/record-page.md); what was built and why it differs is in
[build-decisions.md](../../docs/design/build-decisions.md), phase 11.

## Client

- The side column was rebuilt on 2026-11-25 to [docs/design/record-side.md](../../docs/design/record-side.md); its
  rules are in [components.md](components.md#owners-review-of-2026-11-25-the-record-side-column). Every block is a
  `SideSection` (`record-page/side-section.tsx`: one heading style, `placement='side' | 'main'`, `SideSectionAction`,
  `PropertyList`/`PropertyRow`, `hoverReveal`); never draw a block's own heading under it. `RecordAttachments` and
  `RecordComments` take `placement` and own their whole block. The first block, "Thuộc tính", is the type's `summary`
  rows plus the owner row (`OwnerRow`, the whole value is the "Đổi" button); it shows no name, type or status, and the
  owner is shown for every type that declares `owner` in `blocks`, a simple catalog included.
- A record opened from its list is a drawer over the list, not a page of its own (docs/design/drawer.md, "Chứng từ và
  danh mục", 2026-11-22): declare the list route with `DocumentListPage` and its `recordHref`, and as its child, at that
  address, a drawer route (`presentation: { kind: 'drawer' }`) whose component renders `DocumentRecordDrawer` from
  `client/components/record-page/record-drawer.tsx` with the same props as `RecordPage`. A click on a row opens it,
  keeping the list's query; Ctrl or Cmd + click and a middle click open it in a new tab. `RecordPage` lays itself out by
  its own width (`@container/record`), so the narrow drawer shows the phone header and the summary fold, and dragging it
  wide brings the side column back (`sideFromPx`, default 768, lets a page ask for more: the invoice drawer passes 1100 so its table keeps the width). See [components.md](components.md#route-drawer-resizing-full-size-record-drawers-2026-11-22).
- A type may shape the page without replacing it (2026-11-25, for catalogs): `icon`, `badges` (beside the title and in
  the summary), `blocks` (which side blocks show; all by default), `comments={false}` (no feed, no request),
  `stateActions` (header buttons for the record's state), `onDelete` (replaces the page's delete confirmation), `watch`
  (data scopes that re-read the record; empty it before leaving a record just deleted, else the closing drawer reads it
  and gets 404). `DocumentRecordDrawer` also takes `width`. An inactive catalog record is never editable. A header
  button with words must drop to its icon below `@xl/record`, or a long code breaks mid-word on a phone.
- Every page that opens one document or catalog record renders `RecordPage` from
  `#components/record-page/record-page`. It is a component, not a route: the type's record route renders it with its
  own tabs. Never build a second record layout.
- The type passes only what is its own: `tabs` (each with the `fields` it holds, so a failed save marks the tab of each
  field; a line key covers `<line>.<field>`), `summary` (the few numbers of "Tóm tắt"), `quickActions`, `menuItems`
  (before Xoá), `secondaryActions`, `createItems` (default: the process's execution parts whose type has a create
  page, linked with `?source=<type>:<id>`), `fieldLabel` for its own fields in Hoạt động, `recordHref` and `list`.
- The form state lives in the type's page: pass `dirty`, `onSave` (reject with the `ApiClientError` so field
  violations reach the tabs) and `onDiscard`. The page shows "Chưa lưu", makes Lưu the main button, saves on Ctrl+S and
  asks before leaving through `usePageLeave`. Tab switches call `leave.allow()` first: they are not leaving.
- `useRecordPage()` inside a tab gives the bundle, `editable` (update permission and, for a document, draft or
  returned; a document in review and later reads only), `errors` by field, `reload()` and `linkTo()`. Draw every field
  read-only when `editable` is false; the server refuses anyway (`NOT_EDITABLE`).
- The open tab is `detailTab` in the URL, written with `replace`; the first tab has no parameter. Hidden tabs
  (`hidden: true`) are left out.
- Hoạt động is not drawn under the tabs. `RecordPage` adds a last tab "Nhật ký" (`detailTab=log`) holding the activity
  feed, after the type's own tabs, so no type declares it. This is the application rule for every audited record
  (owner, 2026-11-24): see [components.md](components.md#a-records-change-log-is-its-own-nhật-ký-tab-owner-rule-2026-11-24).
  Comments stay where they are. Built as `RecordLogTab` (`record-activity.tsx`): filters Khoảng thời gian, Loại
  (`record`, `approval`, `work`: the first part of the audit action) and Người làm, in the address as `logFrom`,
  `logTo` (days), `logKind`, `logActor`, sent to `GET …/activity` as `from`/`to` (ISO), `kind`, `actorId`; a cursor is
  valid only with the filters it was read under (`usePagedFeed`'s `query`). Người làm lists
  `GET …/activity/actors` (the record's own rows only, so a linked document the viewer cannot open never names its
  actor), read only once the tab is open. Lines fold with `foldActivity`: three automatic steps in a row, and one
  person repeating one action within 60 s (`ACTIVITY_RUN_GAP_MS`). Reading the activity needs only the right to view
  the record, so the tab shows for everyone who sees the page; the unfiltered first page is still read beside the
  bundle.
- Data: one `GET /api/documents/:type/records/:id/page` for the record and the side column's light blocks; comments
  and activity read on their own, twenty at a time (`usePagedFeed`). Do not add per-block requests for what the bundle
  can carry; extend the bundle on the server instead.
- Layout follows the page's own width, not the viewport: from 768px of page width the side column stands beside
  the content, 288px wide up to 60rem of page and 320px from there (sticky under the header block); below that it
  folds into "Tóm tắt" under the header, and Tệp đính kèm and Bình luận become blocks of the main column
  (`placement='main'`), files first, neither under Nhật ký. With comments the column is exactly the height of the
  screen below the header: the top part (`record-side-top`, at most 55%) stays put and only `record-comments-list`
  scrolls; without comments, or on a screen under 35rem high, the column scrolls as one. The comment box is one line
  until focused or holding text; the mention list is a portal (`MentionPopup`) anchored to the box. `usePageFrame` measures the sticky block and the shell's scroller into `--record-sticky-height` and
  `--record-viewport-height`.
- An approver's pending task (`approval.taskId` in the bundle) replaces the main button with the approval session's
  `ApprovalDecisionBar` (`variant='compact'` in the header; the `sticky` block at the bottom on a phone). Otherwise a
  document with a process shows `ApprovalSubmitActions` (Gửi duyệt / Xác nhận / Rút lại) while nothing is unsaved.
- ‹ › walk the ids `DocumentListPage` remembered for the type (`rememberSequence`, session storage, the page of the list
  the person saw). Opened from elsewhere, they are hidden.
- Copying a link uses `copyText()` from `@nocobase/app-client`, never `navigator.clipboard`.
- `?comment=<id>` (a mention notice through `/records/:type/:id`) scrolls to, focuses and marks that comment when it
  is on the loaded page of comments.
- "Chứng từ liên quan" draws each pending part's open work from the bundle (`related.pending[].work`, sentence by
  `pendingWorkSentence`); never fetch `GET /api/work/documents/…` from the page for it.

### Where a record returns to (owner 2026-12-04)

A record opened from somewhere that is not its module (the Inbox, the bell, later global search, "Việc của tôi") must
close back to that place, not to the module's list (the person was lost in Bán hàng after × on a mention). The
mechanism is `client/lib/return-origin.ts`:

- The **opener** puts `state: originState(location, label)` on the link or `navigate` it uses (`useOriginState(label)`
  for a `<Link state>`): `{ origin: { to, label, idx } }`, `to` being the opener's own address (checked by `safeReturnTo`:
  an application path only, never `//host` or a scheme) and `idx` its `history.state.idx`.
- The **record** side reads it with `useReturnOrigin()` and leaves with `useGoOrigin()`, which goes back through
  history by the entries since `idx` (`navigate(-n)`), so the opener returns as the same entry, with its tab, filters and
  scroll place, exactly like the browser's Back; only when history no longer holds it does it `navigate(to, replace)`.
  `RouteOverlay` does this for ×, Esc and the backdrop of every drawer; `Breadcrumbs` shows "label / current title" and
  its arrow and link use it; `RecordPage` uses it for Xoá, the error page's button and shows its eyebrow as plain text.
- The state must survive the page's own rewrites of the address: `/records/:type/:id` forwards with
  `state={location.state}`, and `showTab` passes `state: location.state`. A new `setSearchParams`/`navigate(replace)`
  inside a record must do the same, or the origin is lost and × falls back to the list.
- No origin (typed link, reload, a link from the module's own list) keeps the old behaviour: back to the list.
- **Focus and Esc after a record** (`client/lib/return-focus.tsx`, `<ReturnFocus />` in `AppLayout`, one place for every
  opener; measured 2026-12-04 on the Inbox):
  - Coming back, the opener page is rebuilt, so the element that opened the record is gone and focus fell to `<body>`.
    An opener marks the element the person acts on with `data-return-focus="<stable key>"` (an Inbox row: its row key) and
    the thing to focus inside it with `data-return-focus-target`. `ReturnFocus` remembers the last marked click on the
    page (clicks inside a dialog, such as the Inbox drawer's own open button, keep it; clicks in the layout header, a
    menu or Ctrl+K clear it), and when the origin entry returns it waits up to ~4 s for the rebuilt marker, focuses it
    and scrolls it into view. No marker, or the row is gone (the bell, the palette, a filtered row): focus goes to
    `<main>` (`tabIndex=-1`), never `<body>`. It never takes focus the person has already moved elsewhere.
  - Esc: the panel (`RouteOverlay`, base-ui) owns Esc once it exists. A record under a lazy parent page has no panel
    while that parent loads (1 Esc in 3 did nothing at 900 ms after the click), so while an origin is set, no dialog,
    menu or listbox is open, focus is not in a text field and `main` still shows a `[data-slot=loading]`, `ReturnFocus`
    sends Esc to `useGoOrigin()`. Nothing can be dirty before the page exists; once it does, the overlay's own guard
    runs as before.
  - A new opener only adds the two `data-return-focus*` attributes to its rows; test in `tests/client/return-focus.test.tsx`.
- A **new way of opening a record** (search results, Việc của tôi, a link in a comment) gives its links
  `state={useOriginState(label)}` and nothing else; a test in the style of `tests/client/return-origin.test.tsx` says
  the record comes back to it. The drawer is modal, so its shell breadcrumb sits under the overlay and only ×, Esc and
  the backdrop are reachable there; the breadcrumb and its phone arrow matter for a record shown as a page.

## Attachments

- A record's files are `recordAttachments` (migration `202611221100`), one File Repository collection for every
  document type and catalog, keyed by (`type`, `recordId`); `uploadedById` and the record are stamped by the upload's
  Policy `create.defaults`, never sent by the browser. Domain logic is `RecordAttachmentService`
  (`server/documents/attachments.ts`); routes are `server/routes/record-attachments.ts`.
- `GET|POST /api/documents/:type/records/:id/attachments`, `DELETE …/:fileId`, `GET …/:fileId/content`. Listing and
  downloading need view on the record (`DocumentService.get`, 404 outside the scope); adding and removing need
  `canAct(…, 'update')` (403) and the same editable state as an edit (document draft or returned, catalog record on;
  otherwise `400 FAILED_PRECONDITION` `NOT_EDITABLE`), checked before the body is read. Audit rows `record.attach` /
  `record.detach` (category `data`, file name in `changes.details`).
- The File plugin's own routes are **not** mounted for these files: its content route under `accessPath` is public to
  anyone holding the UUID. `contentUrl` is the authorized `…/:fileId/content` with the base path; it sends
  `attachment`, `nosniff` and a sandbox CSP, and same-origin previews carry the session cookie.
- Upload and download go through `server/shared/file-transfer.ts` ([files.md](files.md)): the body is streamed to a
  temporary file, the download has `ETag` (the file id), `Last-Modified`, `Cache-Control: private, no-cache`, 304 and
  Range/206, all after the record check.
- Only `ALLOWED_ATTACHMENT_TYPES` (`server/documents/attachments.ts`) is accepted: PDF, Office and OpenDocument without
  macros, RTF, TXT, CSV, common images, ZIP/7z/RAR, EML/MSG. Anything else is 400 `FILE_TYPE_NOT_ALLOWED`, and so is a
  declared type that is active content (HTML, SVG, any XML, scripts, executables, `macroEnabled` Office), bytes that are
  an executable or start with markup, bytes that do not match the extension's signature, and an Office file holding a
  VBA project (`vbaProject.bin`, `_VBA_PROJECT`, OpenDocument Basic), even renamed. XML e-invoices go zipped or as PDF.
  The download's `Content-Type` comes from the allowlist (`servedContentType`), never from the upload; the file
  picker's `accept` lists the same extensions (keep both in step). Size is the `local` disk's `maxFileSizeMb` (413
  `FILE_TOO_LARGE`, domain `file`); a record holds at most 100 files (`ATTACHMENTS_FULL`). Removing a file deletes its
  row, then the stored object (a failure only warns).
- Deleting a document deletes its files: `DocumentService.onRemoved` runs `removeAllOf` inside the deleting transaction
  (rows go with the record, a rollback keeps both) and the stored objects are deleted after the commit. A catalog record
  is only turned off, so it keeps its files. Anything else that hangs off a document and must go with it uses the same
  hook.
- The client block is `RecordAttachments({ type, recordId, canEdit, className })` from
  `#components/record-attachments`: it loads its own list, uploads one request per file ("+" or drop), previews through
  the UI Library's `FilePreviewDialog` and removes after a confirmation. Pass `canEdit` from `useRecordPage().editable`.

## Server

The code is `server/record-page/` (`service.ts` the bundle and the activity, `comments.ts` the comments,
`notify.ts` the mention notice), the provider `server/providers/record-page.ts`, the routes
`server/routes/record-page.ts` and the migration `202611221000_create_record_comments` (it shares its timestamp with
`202611221000_create_excel`; both ran on existing databases, so neither is renamed, and the loader orders them by full
name; give new migrations an unused timestamp).
`tests/server/record-page.test.ts` is the example to copy.

- **The bundle** `GET /api/documents/:type/records/:id/page` reads through `DocumentService` only: `get` (404 and
  the denied row outside the scope), `refsFor`, `processView`, `related` and `canAct` per permission, then
  `ApprovalService.documentSummary` and the comment count. Its cost does not grow with the chain: `related` reads the
  closure up, the closure down, the registry rows and one visibility read per type met (never per document), at most
  `RELATED_CAP` (100) each way. The test measures the same query count for 1 and 10 documents below. A new block goes
  into the bundle only if it stays constant like that; otherwise it is a separate paged endpoint.
- `related.pending[].work` is at most `PENDING_WORK_CAP` (5) open work items per unfinished part, read only when a part
  is unfinished: `AssignmentService.ofSource` (one indexed read), the organisation snapshot and one name read. Keep it
  constant like the rest; the full list stays `GET /api/work/documents/:type/:id` of the assignment routes.
- `permissions` are the role's grant on this record **and** the status allowing it now (update and delete: draft or
  returned; changeOwner: not finished; cancel: cancellable status and nothing effective below; duplicate also needs
  create). Keep them in step with the service's own refusals, which stay the authority.
- **Huỷ in the page's "…" menu opens a plain `ConfirmDialog`** ("Huỷ <số>?", Frappe's "Permanently Cancel"), with no reason box and no per-type note (`cancelNote` is gone). The other steps that keep a reason (Đóng, Tạm dừng) still use the reason dialog. A draft has Xoá and no Huỷ, and the server agrees: Frappe refuses docstatus 0 to 2 (`document.py:1809`, "Cannot change docstatus from 0 (Draft) to 2 (Cancelled)"), so `CANCELLABLE_STATUSES` and the `cancel` step have no `draft` and `permissions.cancel` is false for a draft; a draft is deleted. An approved voucher's `allow_on_submit` fields are inputs in its view, not a block of the page: see `components.md` item 18.
- **Amend (Sửa đổi) is the main button of a cancelled document** (`toolbar.js:860`, `form.js` amend_doc :1513) and it opens a NEW FORM that saves nothing: the button goes to the type's create page with `?amend=<id>` (`createPath(type)`), the form reads `GET /documents/:type/records/:id/amendDraft` (`useAmendDraft`, `client/hooks/use-amend-draft.ts`; values and lines without the number, the cancelled number and the name the save will give) and `AmendNote` says "Sửa đổi từ … Khi lưu sẽ có số …-1". Only the save makes the record: `POST /documents/:type/records` with `amendedFrom: <id>` checks again that the document is cancelled and not yet amended (`amendOrigin`), names the new one like it with `-1` (`-2` after an amendment of an amendment, `naming.py` `_set_amended_name` :579) and writes `docRegistry.amendedFrom` (unique, so a document is amended once, `is_document_amended`). Closing the form leaves nothing behind. Every create form of a document type must read `useAmendDraft` (journal, invoices, payments, closing, allocation and the generic `doc-screen/create-screen.tsx`); a new create form of a document type does the same or its "Sửa đổi" button opens a blank form. The bundle carries `permissions.amend` and `amendment: {from, to}`; the header shows "Sửa đổi từ …" / "Đã sửa đổi thành …" as links. Needs `duplicate` on the record and `create` on the type, no new permission.
- A chain neighbour the caller may not open keeps its type only: `forbidden: true` with `id`, `number` and `status`
  null. `DocumentService.canView` and `viewable` check without the denied audit row; use them for checks made about
  someone other than the caller, `get` for the caller's own reads.
- **Comments** (`recordComments`): whoever may view the record may read and write its comments, with no action of
  their own on the role page. `POST` requires `Idempotency-Key` and runs through `executeIdempotentMutation` (the
  comment, its audit row `record.comment` and the receipt in one transaction); only the author deletes, softly
  (`deletedAt`), audited `record.commentDelete`. The audit rows carry the comment's id, never its text. `mentions` is
  the `|id|id|` token list, so "comments that mention me" is a plain `LIKE`.
- **Mention suggestions** (owner decision 2026-11-25): the @ box offers only people who may view that record.
  `GET …/records/:id/mentionOptions?search=` (`RecordCommentService.mentionSuggestions`) takes up to 200 people
  matching the typed name (`DocumentService.searchPeople`, accents ignored), checks them with `mayView` 20 at a time
  until 8 may view,
  and answers `{ people, hiddenMatches }`; `hiddenMatches` makes the client show a muted, unselectable line. `mayView`
  is the one check the notice also uses (below): never write a second rule. The caller must view the record (404).
  The author is offered like anyone else.
- **New owner** (owner decision 2026-11-25): `GET …/ownerOptions?search=` (`ownerSuggestions`, answers `data` and
  `meta.hiddenMatches`) offers people who `mayOwn` the record: they view it now, or a role of theirs views the type (the
  Personal scope then follows the owner). `PUT …/owner` refuses the others with 400 `OWNER_CANNOT_VIEW`. It is a
  necessary test only: a role limited to a unit may still not reach the record. The block uses `UserPicker` with
  `hiddenNote`. See [components.md](components.md#a-person-picker-for-one-record-offers-only-people-who-can-use-the-choice-owner-decision-2026-11-25).
- **Bulk owner change** (owner decision 2026-11-25, catalogs.md "Đợt 2"): `PUT /api/documents/:type/owner`
  `{ ids, ownerId }` (at most 500, operation key) judges each record with the caller's own `changeOwner` scope in a
  savepoint (`DocumentService.changeOwners`) and answers `{ changed, unchanged, rejected: [{ id, reason }] }`; each
  change writes that record's `record.changeOwner` row. The new owner is judged once at type level (`mayOwnType`: a
  role of theirs views the type), 400 `OWNER_CANNOT_VIEW` for the whole call otherwise. `GET /api/documents/:type/ownerOptions`
  offers those people. The Nhật ký names both people of a change of owner through the row's `people`.
- **Mentions** are told once (not on a replay), to each person named but the author who may view the record, judged
  (by `mayView`) before the comment's transaction with that person's own roles (`authz.for` with `subjects.resolveFor`) and
  automatic sources; a retry under the same key finds its receipt first and judges nobody. The notices are written to
  the notice outbox with the comment (source `comment`, scope
  `comment:<id>`) and sent by a job after the commit ([notifications.md](notifications.md), "The outbox"). Key
  `comment:<commentId>:mention:<userId>`; channels are the in-app and web push ones of `channelsOf` (no email); the
  text is the author, the type title and the number, never the comment. The target is
  `/records/<type>/<id>?comment=<commentId>`, which the client resolves to the type's record page. A failed send stays
  in its outbox row and is tried again; a person with every channel off counts as told.
  The scenario `erp2.recordComment.mention` is in the template directory with synthetic preview; its metadata keys are
  `recordComments.templates.*` in the client locales, its text `recordComments.notices.mention` in `server/locales`.
- **Activity** reads `AuditService.list` on the record with `includeLinked` (rows of other documents its steps caused),
  successful rows only, masked with the audit routes' own `groupVisibility` (role groups; an approver's extra groups
  on the document are not applied here). A row about another document the caller may not open is dropped; a `cause`,
  `details.sources` or `details.duplicateOf` naming one keeps only its type (`forbidden`). One visibility read per type
  met on the page. A masked field reads `'hidden'`.

## The shared frame of wave 2 (2026-12-06; rules 1-36 of [record-layout.md](record-layout.md))

Built in `client/components/record-frame/` and `record-page/`. A screen that moves to the frame declares:

- **Tabs.** `RecordTab.count` (the number; 0 mutes the tab). `RecordPage` itself adds, after the type's tabs and in this
  order, `Tệp đính kèm N` (`FILES_TAB`, `detailTab=files`; left out when `blocks` omits `attachments`), `Bình luận N`
  (`COMMENTS_TAB`; left out with `comments={false}`) and `Nhật ký N`. A type never declares them. The strip is
  `RecordTabStrip` (`record-frame/tab-strip.tsx`): scrolls sideways, fades the edge that hides tabs (48px mask), scrolls the
  selected tab into view. `SideSection placement='tab'` draws a block as a whole tab with no heading of its own.
- **People.** `RecordPeopleGroup` ends the property column on every page: created by, last edited by, owner, and
  "Được giao" as a row (`AssignmentsBlock placement='row'`). The side column of an ordinary record page and the summary fold
  take it as `footer`; a document frame that has not moved to `propertyColumn` yet shows it under its first tab.
- **Head.** `purpose={(bundle) => …}` is the muted line under the code. `saveInHeader={false}` removes "Lưu" and "Chưa lưu"
  from the head (a frame saves in its bar). Under 36rem of page the ‹ › buttons move into "…" as "Bản trước", "Bản sau".
- **Property column.** `frame='document'` plus `propertyColumn`. The page then offers the slots of
  `record-frame/slots.tsx` (`above`, `summary`, `detail`, `properties`, `bar`), and the tab's one component draws each part
  with `<DocumentFrame placement='page' top=… totals=… after=… lines=… bar=…>` (or `RecordSlot` directly): `top` above the
  tabs, `totals` the summary groups, `after` the rest of the column, `bar` under both columns. From 64rem the column stands
  beside the body and scrolls on its own; narrower, `summary` stands above the tabs and `properties` under the body.
  Groups are `PropertyGroup` (`record-frame/groups.tsx`): small muted title, label left and control right, `rare` only for
  a group that may close (In ấn), `forceOpen` for an error inside it.

State stays in the tab's component; the slots are portals, so a field edited in the column and one in the body are one form.
Slot boxes are `@container/doc`, so the document components keep their width rules.

### What wave 2c fixed on the invoices (2026-12-06, browser pass)

- **A group body is one column** (`PropertyGroup`: `grid-cols-[minmax(0,1fr)]`). A `col-span-2` child used to force a second
  column and squeeze every control; none may span. A `doc-field` inside is label left (`minmax(4.5rem,5.5rem)`, `gap-x-2`) and
  control right; a switch label grows to two lines instead of overlapping (`min-h-8`, `pointer-coarse:min-h-11`).
- **Payment dimension is one chip** (`AccountingDocumentBadges`): "Quá hạn" red when overdue, else Chưa trả / Trả một phần /
  Đã trả. No second red mark beside it. The list shares the component.
- **Allow-on-submit** (`AllowRow` in `invoices/view.tsx`): an empty field or a switch that is off is a dashed box with a hint
  (`accountingInvoice.allowSwitchHint` for a switch). `writeOffAmount`, `paidAmount` and their base twins are not drawn at 0
  (`ZERO_NOT_SHOWN`, rule 18).
- **Purchase "Khác" group** draws `onHold`, and `releaseDate` + `holdComment` while it is on. A guard test
  (`tests/client/invoice-places-shown.test.tsx`) fails when a typed head field of `places.ts` is not a `data-doc-field` of the
  form; a field that shows only under a condition goes in its `CONDITIONAL` set with the reason.
- **Tab strip** scrolls explicitly so the selected tab sits clear of the 48px fade (no `scrollIntoView`).
- **Tab counts follow the blocks.** `useAttachmentCount` listens to `attachmentsScope(type, id)` (upload and removal announce
  it); `RecordComments` reports its total through `onTotal`, which `RecordPage` uses for the tab. Both were stale (0) before.
- **Type scale** in the frame: record code 20 bold, bar total 16 bold, facts term 14 / value 15 / sub 12 (own line boxes, so
  a pair never wraps mid-pair). Attachment rows are 44px by touch.
- **Comments have no reply.** The block lists, sends (Ctrl+Enter), mentions (`@`) and deletes; a "trả lời" control never
  existed in this code (no history of it).
- Manual flows are kept as `tests/playwright/invoice-frame-flows.test.ts` (self-made `[e2e]` records; `APP_URL` is staging).

### Wave 2c, second pass (2026-12-06)

- **The line-detail panel stands in the property column** whenever its slot is inside `[data-slot=record-property-column]`
  (`doc-line-details.tsx`: `side = slot !== null && (wide || slot is in the column)`), at any frame width. There is no "Xong"
  bar on desktop; the phone's side sheet keeps "Xong" and is full height. The panel title is one line (`CutText`, tooltip).
- **"Người" in the inline frame** (a document with `frame='document'` and no `propertyColumn`): `RecordPage` hands the people
  block through `RecordPeopleContext` / `useRecordPeople()` and `InlineDocumentFrame` draws it at the foot of the right column
  (`document-totals-slot`). It is drawn once, never also outside the frame.
- **Ledger tab count.** A type passes `ledgerType` (and `draftHasPreview={false}` when a draft has no preview) to `RecordPage`;
  the "Bút toán" tab reads `useLedgerCount` (draft: preview lines, else the posted entries) and refreshes on status change.
- **The bottom bar stands at the pane foot on every screen.** Property-column frame: the tabs are at least as tall as the
  scrolling pane (`--record-viewport-height`) and the bar is `mt-auto`. Inline frame: the frame is `min-h` that room (do not
  use `@max-[..]/doc:` on the element that is itself `@container/doc`: a container query never tests its own container).
  A catalog drawer draws its own `DocBar`/"Sửa" bar inside the tab content and still floats under a short record (open item,
  `pages/catalogs/record-drawer.tsx`, outside wave 2c).
- **Property column is 20rem, 22rem from 80rem of the record**; labels are one line (`minmax(0,8rem)`, truncated with a
  title), a long read value is stacked under its label (`ReadRow`).
- **Required row of an invoice**: customer/supplier cell keeps at least 16rem and shrinks first; the other three cells keep
  fixed widths and labels do not wrap, so at 1440 all four stand on one row.

### Property column: long-value fields stack (owner review 2026-12-06)

1. A field whose control is a link picker or a select (account, tax template, terms template, currency, cost centre, project…)
   stands vertical in the column: label above, control the full column width, label never cut
   (`PropertyGroup` rule `doc-field:has(catalog-picker, select-trigger)`).
2. A short control (number, percent, date, switch) stays on one row: label left, control right.
3. Any cut text ends in "…" (a select's value is `block truncate`); a picker keeps its tooltip. Never clip text without "…".
4. An approved record keeps its read layout: a long value stands under its label.
5. `DocGrid` columns are `minmax(0,1fr)`, so a select cannot push its cell past the right edge (dunning at 390 spilled 6px).
6. Label track is 8rem; a label of more than 18 characters stands above its control even for a short one, and a date is at least 9rem. Two number boxes side by side must be one style: only a label that does not fit the track stacks, never the control alone.

## Wave 6a: catalogs on the shared frame (2026-12-07)

- **No fold anywhere in a catalog.** A titled group of fields is `<section data-slot='catalog-section'>`: a 12px muted title over the grid, always open (`fields.tsx`; a line table with `spec.fold` the same in `lines-editor.tsx`). Reading, a group with nothing to read is not drawn and the "dùng mặc định" hint stands under its title. `CatalogFold` is deleted; do not bring a `DocFold` back into `client/pages/catalogs/`.
- **`RecordSummaryFold` is no longer a fold.** It draws the side column's content as an open block (`data-slot='record-summary-block'`) under the head of a page narrower than the side column. Its `footer` ("Người") is passed only by pages that do not say `sideColumn`.
- **`RecordPage.sideColumn`.** By default the side column exists when the page has a number of `summary` or one of the blocks `quickActions`, `progress`, `approval`, `related` (`sideHasContent` in `side-content.ts`). With nothing but "Người" the page is one column and "Người" closes the body (rule 27). A page that says `sideColumn` itself (catalogs) draws "Người" itself, in its tab above its bar (`data-slot='catalog-people'`, hidden from 48rem when the side column holds it).
- **Files and comments tabs are on every catalog**, simple ones included (rule 25): `blocks` always lists `attachments` and `comments` is on.
- **The bar of a catalog tab stands at the pane foot** (`mt-auto` under a root as tall as the pane, `min-h-[calc(var(--record-viewport-height) - var(--record-sticky-height) - …)]`) for the edit bar and the narrow "Sửa" bar alike.
- **`CatalogConfig.mainLines`** names a catalog whose main content is one line table (a price list): its first tab is named after the table with its count ("Giá 38") and the table has no heading of its own (`LinesEditor.hideHeading`).
- **Read view is a facts line** (rules 3, 28): `FACTS_LINE` in `fields.tsx`, a wrapping row of muted label + `font-medium` value; long text takes a full row. Editing keeps the labelled grid.
- **A button hidden by CSS still counts as an action.** `stateActions(page, { narrowHead })` gets the head's narrowness; a catalog does not draw its head "Sửa" when `narrowHead` (the bar at the pane foot edits), so "⋯" sits beside "✕" at 390 (rule 36). The audit reads editing by `doc-bar`, not by the absence of `catalog-edit`.
- **`RecordPeopleGroup` draws nothing when it holds nothing** (system records with no creator, editor, owner and no assignment row), rule 18. A long single-word title (over 24 characters, e.g. a stored id) may break anywhere; a short one such as a number stays on one line.
- **Audit coverage of widths:** the audit runs every width only for the four catalogs with the most fields (customer, item, supplier, bankAccount); the others at 1440 and 390. Account and price list are covered at those two widths and by `catalog-baseline`.
