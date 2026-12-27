# Components and styling

Read this before adding or changing a component, a shadcn primitive, a UI Library item, or the application's visual design.

**Two frames for a record.** In a project of short forms (`fullEntry` off) the entry and view screens of Bán hàng, Mua hàng, Kho, Tài sản and Sản xuất follow [short-form.md](short-form.md), which wins over this file. This file rules the full edition, the accounting screens, and every list, report and settings page. Comments, Nhật ký and "no Tệp đính kèm" hold for every record in both editions ([record-page.md](record-page.md)).

## Imports

Use package-local imports such as `#components/ui/button` and `#extensions/nocobase-auth-forms/form-parts`. `package.json#imports` declares their targets, and `components.json` uses the same prefixes for shadcn generation. Keep directory entry points explicitly mapped to their index files. Do not add a Vite alias or TypeScript `paths` mapping for these imports.

## shadcn/ui primitives

Use shadcn/ui for UI. The template ships only the primitives its shell and compositions use: `button`, `dialog`, `dropdown-menu`, `input`, `label`, `popover`, `spinner`, `toast` and `tooltip`. Check `client/components/ui/` first; if the primitive is not there, add it from the shadcn registry rather than writing your own. `yes n |` answers "no" when the CLI offers to overwrite a primitive that is already installed; without an answer, a non-interactive run stops at that question. Format the files it created and translate the English a few primitives carry, as [the shadcn guide](../skills/nocobase-app-development/references/frontend/references/shadcn.md) lists; otherwise keep them as the CLI writes them:

```bash
yes n | pnpm exec shadcn add card
pnpm exec prettier --write client/components/ui/card.tsx
```

**Owner rules on cards and dots (2026-11-20).** See DESIGN.md "Don't": no dot (`·`, `•`) between different pieces of information, and no card (list item, tile, notice, diagram node) with a border or coloured bar on only one side; a card shows its state through its whole frame, a tint or a chip. Layout lines (top bar rule, sidebar edge, pane dividers, tab underlines, table row rules, menu separators) are intended and stay; an earlier pass that removed them was reverted. The primitives in `client/components/ui/` are back to their shadcn form. `client/styles.css` ends with one app-wide fix: the theme's `--muted` equals the page colour, so segmented tabs (the primitive's default variant, plugins' copies and hand-built `bg-muted` tablists or radiogroups) get a faint foreground tint and the open tab the card colour.

Build your own components by composing these primitives, and put them in `client/components/`. A covering child page, independent detail or edit declares its complete navigation with `breadcrumb` or `usePageBreadcrumb`; the shell renders desktop breadcrumbs and the mobile parent arrow. Declare dynamic/logic parents before loading succeeds and keep them on failure. Use `BackButton` only without that shell navigation, with route/access context for target validation; never show duplicate return entries.

**Look components up in the shadcn skill.** The development Skill carries the shadcn/ui skill, unchanged from shadcn 4.21.0, in `.agents/skills/nocobase-app-development/references/frontend/shadcn/`. Read [the shadcn guide](../skills/nocobase-app-development/references/frontend/references/shadcn.md) first: it routes to the skill's rules and states where this application departs from them, among others `pnpm exec shadcn` instead of `npx shadcn@latest`, no `shadcn apply` or `--preset`, and create, edit and detail as `RouteDialog` or `RouteDrawer` child routes rather than a `Sheet`. `pnpm exec shadcn docs <name>` gives one primitive's documentation and examples for the Base UI version. For a whole page, start from the worked example that [the example index](../skills/nocobase-app-development/references/frontend/references/example.md) indexes.

## UI Library items

`PageContainer`, `PageHeader`, `RouteDialog`, `RouteDrawer`, `RouteChildPage` and `useRouteOverlay` in `client/components/` come from the NocoBase UI Library, as do the authentication blocks in `client/extensions/nocobase-auth-forms/`, `nocobase-auth-methods/`, `nocobase-auth-split-layout/` and `nocobase-device-approval/` that `client/pages/auth/` composes; like the rest of the source, they belong to the application. The inbox block in `client/extensions/nocobase-inbox/` that `client/pages/inbox.tsx` renders on `/inbox` stays the application's own (template 2.0.0-beta.11 moved the template's inbox into `@nocobase/app-plugin-notification-in-app/client`, registered here with `inboxRoute: false, headerButton: false`, and the notification settings pages into `@nocobase/app-plugin-notification/client` with `settingsPage: false`; see notifications.md and users-permissions.md). Where a page is not the application's own, customize it through the plugins' options and extension points, or `routeComponentOverrides`, rather than copying it in. `yes n | pnpm exec shadcn add @nocobase/<item>` adds another item from the library: a single component lands in `client/components/`, a complete feature in `client/extensions/nocobase-<item>/`. A date field and a list's `DataTable` are the application's own components: `DatePicker` in `client/components/date-picker.tsx` opens `DayPanel` from `#components/date-range-panel` (built on the shadcn `calendar` primitive) in a `popover`, as the "Dates" item under "Data table" describes, and reuse the template's standard `DataTable` and companions from `#components/data-table` (`client/components/data-table/`). They use the template's declared TanStack Table v8 dependency; do not generate a separate table engine or substitute a hand-written HTML table for a business list. Server pagination uses the same component's controlled `manualPagination`/`rowCount` and sorting props. Verify the installed version and the `useReactTable`/`getCoreRowModel` exports before reporting incompatibility; repair an incompatible dependency to the supported v8 range instead of recording a custom implementation as an accepted deviation. The CLI adds the packages an item or primitive needs to `dependencies`: move the new ones, such as `react-day-picker` for `calendar`, to `devDependencies`, as [where to declare a dependency](../skills/nocobase-app-development/references/dependencies.md) explains for everything client code imports, but leave `@nocobase/i18n` in `dependencies`, where the server needs it, and put back the `^` of its range, which the CLI pins.

## Route drawer: resizing, full size, record drawers (2026-11-22)

Application change in `client/components/route-overlay.tsx` and `drawer-resize.tsx` after `docs/design/drawer.md` (the owner's go-ahead of 2026-11-22). Every `RouteDrawer`:

- slides the last 3rem in over 150ms (`duration-150 ease-out`, none under reduced motion; owner 2026-12-26) and closes at once; `transition-none` keeps width and position from animating, so a dragged edge follows the pointer frame by frame. The backdrop dims without blur.
- resizes from its left edge (`DrawerResizeHandle`, role `separator`, 12px under a mouse and 44px under a finger, arrows ±32px, Home, End, Enter and a double click for the default). The narrowest width is `DRAWER_MIN_WIDTH` (30rem, 480px) for every drawer, or the drawer's own class width when that is narrower (owner 2026-12-06: it used to be the default width, so a 72rem record drawer could not be narrowed); the default width is measured with transitions off and is where it opens and what a double click returns to; the widest is the viewport less 240px, and a default wider than that opens at the widest. A stored width outside the limits is clamped on read. A drag writes the width straight onto the panel and renders nothing until release, then saves once. Below 640px there is no edge.
- expands from the icon button in its top left corner (`Maximize2` / `Minimize2`, `drawer.expand` / `drawer.collapse`, tooltip, `aria-pressed`); `expandable={false}` leaves it out. None on a phone. Expanded it is still a drawer (owner, 2026-11-24): modal, over the dimmed page, full height over the app header; only its left edge moves, to the right edge of the subsystem rail (`[data-slot="app-rail"]`, covering the module column; a shell without a rail uses the content area's left), and never right of where it stood, so expanding never narrows a drawer (coordinator, 2026-12-24). `useDrawerSize` sets just `left` and `width: auto`; the earlier full size, a framed page under the header with no backdrop, is gone and must not come back. Collapse returns to the stored width.
- keeps width and full size per person in `/api/me/tableSettings/drawer.<key>` under `drawer` (`useDrawerSettings`, schema in `server/providers/table-settings.ts`). The key is the route's name, or `resizeKey` when two routes show one drawer (`userProfile`, `documents.<type>`). Outside an application (a bare component test) nothing is saved. A copy in `localStorage` (`erp2.drawerSettings.<id>`) is read synchronously when a drawer opens, so a remembered width or full size shows on the first frame; a change waiting out the 300ms delay is sent when the drawer closes.
- opens at its final width before its page module or data load: a drawer wider than `sm:max-w-xl` declares its class in `client/components/drawer-widths.ts` (`DRAWER_WIDTH`, by route name) and passes the same constant to its `RouteDrawer`. A drawer missing there opens at the standard width the first time and jumps.
- dims its backdrop without blur through `[data-slot='dialog-overlay'][data-presentation='drawer']` in `client/styles.css`: the unlayered overlay rule there beats any utility class. Expanded keeps the same backdrop, border and modality as any drawer; a click on the dimmed sidebar closes it.
- **Exception, the Inbox on a laptop (owner 2026-12-04):** from 1024 px the Inbox does not open a detail in a drawer; it reads in a second column beside the list (inbox.md rule 19). Nothing else follows it: every other record, and the Inbox below 1024 px, opens in a drawer.
- lays its body out by its own width: the body is `@container/drawer`, so content uses `@md/drawer:`, `@3xl/drawer:` and the like, never `sm:`/`xl:` for its columns.
- `bare` is for a body with its own header: the drawer's title is `sr-only` and the drawer draws no head at all. `DocumentRecordDrawer` (`client/components/record-page/record-drawer.tsx`) uses it to put a whole `RecordPage` (`presentation='drawer'`, no breadcrumb, `@container/record`) in a drawer, and a user's profile (`client/pages/settings/user-admin/profile.tsx`) to show its `DetailHeader`.
- puts × in the row of the title, never in a bar of its own (owner, 2026-11-24: on a phone a 60px bar above the person's name held only ×). A plain drawer's head is the title with × at its end. In a `bare` drawer the record head takes the drawer's buttons through `useDrawerHeadControls()` (`client/components/drawer-head.tsx`) and renders them in its first row: the expand button first, before the tile or back button, and × last, after the pager and menu. `DetailHeader` and `RecordPage`'s header already do; any other head a bare drawer shows must call the hook, once per drawer. While no head has claimed them (loading, an error) the drawer draws both in its top corners over the body. Under a finger both stay 44px. Check at 390 and 768 that nothing sits above the record's name but the drawer's edge.
- never cuts a tab label at its edge without a sign that more tabs follow (owner, 2026-11-24: "Nhật k" at the right edge of a profile at 390, no chevron). Tab strips are `ScrollTabs` (`client/components/scroll-tabs.tsx`, used by `DetailTabs` and `RecordPage`): a chevron shows on the side that has more. It re-measures when the strip or the tabs inside it change size and once the web fonts are ready, because the tabs widen after the first measure (a count arriving, the font replacing the fallback). Check at 390 that either every tab fits or the › is there.

A list page behind a drawer reads its own address with `usePageSearchParams`, `usePageSearch`, `usePageNavigate` (`client/hooks/use-page-search.tsx`, `use-page-navigate.ts`) or `useListLocation`, never `useSearchParams`, `useLocation` or `useNavigate` directly: those render the whole list again on every drawer open and close. `PageRouteScope` (`client/routing/page-route-scope.tsx`, mounted by `ClientRoute`) and `PageSearchProvider` (in `RouteTreeProvider`) supply them. An element passed to a drawer's outlet or a shell component is memoized. `tests/client/drawer-rerender.test.tsx`, `drawer-resize.test.tsx`, `document-drawer.test.tsx` and `settings-record-drawers.test.tsx` cover these; `storage/ui-workflow/drawer/` holds the site probes (`jank-pages.mjs`, `drag-frames.mjs`, `default-widths.mjs`).

## Ngăn trên màn laptop (chủ dự án, 2026-12-24)

Cửa sổ rộng từ 1024px, cao tối đa 860px, dùng chuột: nội dung mọi `RouteDrawer` (đầu, thân, chân) vẽ ở 87,5% nhờ `[data-slot=drawer-zoom]` (`route-overlay.tsx`, `styles.css`, biến `--drawer-zoom`). Hộp thoại tạo mới (`route-overlay-content` dạng dialog) cũng thu 87,5%, chỉ một lần khi chồng trong ngăn. Tấm ngăn, tay kéo và danh sách ngoài giữ cỡ thường; hộp chọn, lịch mở qua portal cũng cỡ thường. Trong ngăn, `clientX` và `getBoundingClientRect()` là px màn hình còn `offsetWidth`, `clientWidth`, `scrollTop` và px ghi vào style là px của phần tử: trộn hai loại thì chia cho `cssZoom(element)` (`client/lib/css-zoom.ts`). Đừng đặt `zoom` lên tấm ngăn hay `html`; chữ 10, 11px trong ngăn được nâng lên 12px để không dưới 10,5px thật.

Trang đầy đủ đọc quá to cạnh các danh sách cũng thu 87,5% khi cùng điều kiện: Trang chủ, Hộp thư, Công việc, Vai trò và trang đầu Cài đặt hệ thống (lớp `laptop-zoom`, `styles.css`), 5 trang Tổng quan phân hệ (`module-board/board.css`). Chủ dự án chốt 24/12 buổi tối: Trang chủ và Hộp thư cũng thu.

## Styling and visual consistency

`DESIGN.md` at the application root is this application's visual design source. Its "Application Theme Mapping" section records how each value reaches the theme presets and which departures are deliberate; change the presets and that section together.

Style with the semantic Tailwind tokens — `bg-background`, `text-foreground`, `text-muted-foreground`, `border-border`, `bg-primary` — so pages follow the light and dark themes. Do not hard-code colors like `bg-white` or `text-gray-900`; they break the moment someone switches theme.

The neutral scale is slate, a grey with a light blue cast (`--muted`/`--sidebar` `#f1f5f9`, `--muted-foreground` `#5b6b82`, `--border` `#e2e8f0`, `--input` `#cbd5e1`; owner 2026-12-13 rejected the pure grey `#f5f5f5` set as "xám sịt" and asked for the old colours back), text `--foreground` `#0f172a`; dark `#0b1120` page, `#0f172a` card), with `--table-head`, `--table-column-line` and `--bar-ok/partial/late` as tokens and `text-12` to `text-20` (plus `text-28`, overview focus figures only) as the record type scale: the values are in [record-layout.md](record-layout.md) rule 21. The one accent is `--primary` of the theme (`#1d4ed8`; no per-company colour, owner 2026-12-15); the focus ring `--ring` is `var(--primary)`; no screen hard-codes an accent. Change a value in `client/theme/themes/*.css`, never on one screen.

**Visual consistency is a whole-application property.** Match the surrounding code's spacing, typography, and component choices. If a change genuinely calls for a different look, change the application's design tokens in `client/theme/themes/*.css` so every page moves together. Never restyle only the part you are working on — a page that looks different from the rest is a defect, not a customization.

The default brand palette and density live in `client/theme/themes/*.css`; shared hover/cursor and Badge geometry live in `client/styles.css`, outside generated shadcn primitives. For semantic status labels, use `StatusBadge` from `client/components/status-badge.tsx` with `neutral`, `info`, `warning`, `success` or `danger`; choose the tone by meaning and keep the visible status text. A document's status (draft, in review, returned, approved, in progress, paused, completed, closed, cancelled) takes `status=` instead of a tone: each has its own bright colour from the `--status-<name>` tokens, listed in `#components/document-status`; `tests/client/status-palette.test.ts` holds every one at 6:1 contrast. An approval's or an assignment's own state takes a grey tone, not a document colour. A badge beside a title or on a dense card is the small one, `size='sm'` on `StatusBadge` or `data-size='sm'` on `Badge`. Reuse these shared components and tokens in new pages so template upgrades can carry the design consistently.

Dialog and AlertDialog footer actions use the shared semantic-slot sizing rule in `client/styles.css`, including linked Buttons and RouteOverlay's composed DialogFooter. Keep route links and pending guards; avoid page height/padding patches. The [footer contract](../skills/nocobase-app-development/references/frontend/references/overlay.md#footer-ownership) explains precedence, wrapping and the source upgrade path for existing applications.

**Follow the UI guidelines.** [The UI guidelines](../skills/nocobase-app-development/references/frontend/ui-guidelines.md) set the conventions every page follows, among them the page header and the single placement of the primary action, empty states, row actions behind one "⋮" menu, dates picked from a `Calendar` in a `Popover` rather than a native date input, and medium-width drawers; the frontend workflow says how much of it to read for a change.

## Brand colour: removed (owner, 2026-12-15)

A company has no brand colour. The owner removed "Màu thương hiệu" from Công ty; the one accent is `--primary` of the theme (`client/theme/themes/*.css`) for every company. `GET /api/public/brand` answers three fields (name, `hasLogo`, `version`), `client/lib/brand-theme.ts` applies no stylesheet and `index.html` no longer reads a colour from `erp2.brand.v1` (an old cached `css` is ignored). The column `companies.brandColor` stays in the table, unused (no migration drops it); `PUT /api/accounting/company` refuses a body that names it (400). Do not bring a per-company colour back. Do not write a colour code in a component; use the tokens. Status colours (`--status-*`) and `--destructive` are theme colours as before.

**The logo block of Công ty** (owner, 2026-12-15): a row of its own under "Tiền tệ hạch toán", full width. A 176x72 tile shows the image `object-contain` in proportion on `bg-muted/40` (dashed with the text "Kéo ảnh vào đây hoặc bấm để chọn" while empty); a click opens the file chooser and a dropped file uploads. Beside it: where it is used, "PNG, JPG hoặc GIF, nền trong, tối đa 300 KB", then "Thay ảnh" (`outline`) and "Gỡ" (`ghost`, `text-destructive`). WebP and SVG are refused before sending, and a file over 300 KB too, with a red line saying why; the saved logo stays. In the "Đầu trang khi in" preview the logo is at most 44px high and 120px wide (print: 18 mm, 50 mm), no ground, no frame, never marked. The words last typed are marked pale yellow (`bg-yellow-100`) for 1.5 seconds and fade; only that one value, never a whole line. The paper uses `--font-serif`, which starts with Times New Roman (Georgia has no Vietnamese stacked marks on Windows).

## Standard process management

The template includes `FlowDiagram`, `LifecycleDiagram` and `client/extensions/nocobase-workflow-management/` source. Reuse them in the built-in Workflow management tabs when connecting business workflows. A fresh application shows an empty definition catalogue and execution history. `LifecycleDiagram.configuration` automatically offers configuration for authorized native parameter bindings, using the application’s real parameter editor and API. Read [Lifecycle UI](../skills/nocobase-app-development/references/lifecycle-ui.md) before wiring the workflow directory, definition and execution pages. `LifecycleDiagram` defaults to `presentation="process"` for compact approval/work cards and start/outcome pills, omitting backward and self-transition wires from the canvas and explaining them on node hover/focus; declare `states` in forward order, supply `stateKind` for visual semantics, and pass `exitStates` explicitly for shared multi-stage early-termination final outcomes (such as `rejected`, `voided`, or `cancelled`), passing `presentation="classic"` only when every return wire must be drawn. Preserve configuration and recorded-history behavior when selecting a presentation. UI Library names are shadcn registry items, not npm package names; an npm 404 is not evidence that a component is unavailable.

Use `RowActions` from `#components/row-actions` for every table row's actions: one icon-only "⋮" menu at the end of the row, the same on every page and in every record state, destructive items last after a separator, and nothing when the viewer has no action. A single action stays in the menu too. Show an action beside the menu (`exposed`) only when the user or a confirmed page design asks for it, never because it is frequent; the actions column shows no header text (`sr-only`) and, with the "Column settings" gear that `DataTable` puts in its header cell, stays pinned to the right (owner decision 2026-11-20, as in ERPNext). `DataTable` hands the same cell to the phone card.

Use `RecordLink` from `#components/record-link` for clickable record names and identifiers in lists and tables. It uses foreground text with medium weight, an underline on hover, and an underline plus focus outline for keyboard navigation. Preserve the native link semantics and route query context. Do not give record fields a permanent underline, primary-blue text, or a button-shaped surface. Keep action buttons and menu items on their own components; do not globally restyle every link in the application.

## Data table (built 2026-11-21 after docs/design/table.md)

`DataTable` follows ERPNext's list: no frame, a 30px header bar on `--muted`, 40px rows on thin rules closed by a rule
under the last row, the first visible data column bold as the record's name (`meta: { plain: true }` keeps a first
column that is not a name, such as a log's time, in the cell weight), `meta: { align: 'end' }` for a number column.
Its look lives in the `[data-slot='table-*']` and `[data-slot='data-table']` rules of `client/styles.css`; change it
there, never per page. It stands on the white working canvas (UI redesign 2026-11-21, "Surfaces" below), so do not
wrap a list in a card.

- The pagination foot: no row count (owner decision 2026-11-22); on the left only "N of M selected" while rows are
  selected; on the right rows per page, "Page N of M" (or "Page N" when the count is capped) and the four buttons. A
  page does not print its own total line under the table.
- A table inside a record's tab or side block (a lot list, a serial's history, any line list) whose rows all fit on
  one page shows no pagination foot at all (owner rejected K57b 2026-12-19: a three-row lot table carried "Số dòng
  mỗi trang", "Trang 1/1" and four buttons). The foot appears only once rows exceed the first page.
- In a card's label and value pair the value stays beside its label: under it and left-aligned in a two-column grid
  of pairs (numbers too: the table's right alignment does not carry into the card), or on the same row as its label
  across the full card width with the value at the right. A number pushed to the far edge of half a card, away from
  its label, is a defect (owner rejected K57b 2026-12-19, the item's Lô tab at 1024: "Còn … 40", "Giá của lô 100"
  centred under nothing). A table inside a two-column record stays a table and scrolls sideways (record-layout.md
  rules 22, 34); it is never turned into cards to dodge its width. Under 640px of pane a short form draws its lines as
  cards ([short-form.md](short-form.md), "Widths and the phone").

- `tableId` is required: a stable id such as `settings.users`, under which each person's column order, widths, hidden
  and pinned columns are saved (`userTableSettings`, `GET/PUT/DELETE /api/me/tableSettings/:tableId`, own row only).
  Renaming an id drops what people saved under the old one. Pass `null` for a table with no lasting identity, such as
  one in a dialog. Settings are read once per table per page load and written 500ms after the last change; a saved
  column the code no longer has is ignored, a new one is appended.
- A header click cycles ascending, descending, unsorted; `sortableColumns` limits it to what the endpoint sorts.
  Sorting stays in the URL, never in the saved settings. Dragging a header's right edge resizes it (64px minimum);
  dragging the header moves the column. Both are pointer only: the keyboard reorders and sets widths in "Column
  settings", the gear at the end of the header row, which is also the only place to hide or pin a column. A pinned
  column keeps its place and sticks once horizontal scrolling reaches it. Name a column whose header is not plain
  text with `meta: { label }` for that dialog.
- `bulkActions` turns on row checkboxes (Shift-click selects a range on the page; each phone card gets one too), and
  while rows are selected the header row becomes the bulk bar: "N selected", the first three actions not marked
  `menu` as buttons with their `icon`, the others under ⋯, and Clear (rule 8 of the owner's review below). Order the
  actions most frequent first; return only the actions the viewer may run; `destructive` ones ask first, and under ⋯
  come last after a line. The bar is the one place the count shows: the footer's "n of m selected" is off for a table
  with bulk actions. A table without bulk actions has no checkboxes. A new page or a new query clears the selection.
- `bulkDocked` keeps the header row while rows are selected and docks the bulk bar at the bottom of the window, for a
  screen whose mock draws it there (Người dùng, `mo-chon-nhieu`).
- Do not mount a dnd-kit `DndContext` around a table: it adds a live region (`role=status`) to every list and breaks
  the list's own loading announcements. The dialog uses dnd-kit only while it is open.
- Phones keep the cards; none of the column interactions apply there.

Advanced filter and search (phase 6i, docs/design/table.md "Lọc nâng cao" and "Tìm trong danh sách"):

- The toolbar holds the search, the "Filter" button, the phone's Sort, the view options and, at its right end, the ‹ ›
  column scroll buttons, never a filter control of its own (owner decisions 2026-11-22: no quick filters, no presets;
  there is no `filters`, `leadingFilter`, `quick` or `presets` any more). Every filter a list has is a field of
  `conditions`; a value the endpoint takes as its own URL parameter (the audit trail's `subsystem`/`module`, the Users
  list's `roleScope`/`role`) is a field whose `value`/`onChange` the page maps to those parameters, written in one
  history entry with `writeListQuery` from `#hooks/use-table-url-state`. A kind of record people used to pick as a
  preset is a field or a value: a boolean field ("With a channel off"), a choice value ("No unit"), a count compared
  (`failed gt 0`).
- `conditions={{ fields, value, onChange, mainGroup }}` on `DataTable` gives the chip filter (`filter-popover.tsx`,
  docs/design/table.md "Làm lại toàn bộ giao diện Lọc" and "Chip nhẹ"): the "Filter" button, with no count, opens the
  searchable field list (`FieldList`); a pick closes it, adds the new condition's chip (`controller.editing`) and opens
  that chip's `ConditionEditor`, with a ‹ back to the fields. Each condition is a light chip (`bg-accent`, no border, 28px,
  13px text, `rounded-md`, × of 14px) on the toolbar's own wrapping row right after "Filter", 6px apart, a range of days
  last; it reads as a short sentence (`useConditionSummary`: the operator only when it is not the usual one, numbers
  always but "equals") and opens its own editor, a popover placed to stay over the content (`alignWithin`), or under
  768px a bottom `Sheet`. × removes it and moves the focus on; from two conditions "Clear filters" follows the last chip
  and is the page's one clear (the toolbar's feedback clear hides while chips show). A value list keeps its order while
  its editor is open (the values ticked at opening lead). Under a finger the chip stays 28px to see and reaches 44px
  through `after:` press areas, so chip lines are 16px apart (`pointer-coarse:gap-y-4`). The
  editor's header (field, operator) and footer ("Remove filter", "Done") stay in view, its middle scrolls; every change
  applies at once, on every width; a condition without a value is dropped when its editor closes (`prune`), never
  "unfinished". Operators read "is / is not" for picked values, "contains", "is", and "in the range" for days. A list
  that is not a `DataTable` uses `DataTableConditionFilter` inside its own search row, which must `flex-wrap`.
- Spacing: the toolbar (chips included) and the table are 12px apart (`gap-3`) on every width, controls and chips in the
  toolbar 6px; the ‹ › buttons sit at the first line's right end, outside the wrapping part; with conditions the search
  box is 240px on a desktop. A list with no rows (empty, no match, failed) shows only its feedback block, without the
  column heads, so it never scrolls sideways; the heads stay while loading. No match under a filter has no frame or
  line round it.
- Dates: `#components/date-range-panel` is the one calendar of the application. `DateRangePanel` (ready-made ranges,
  typed From/To in the viewer's day order, one or two months, a light band between the ends, today ringed),
  `DayPanel` (one day), `DateRangeField` (a range as a field of its own) and `DatePicker` (opens `DayPanel`). Pass the
  calendar's parts through the module's `CALENDAR_COMPONENTS`: the shadcn `Calendar` declares them inline, which
  remounts every day on a re-render and loses the arrow keys' focus. `usePeriodPresets()` gives the ready-made ranges.
  A typed day the panel refuses (an end before the start) stays in its box as typed, with the reason under it; nothing
  applies and the calendar does not move until it is put right (`DayInput`'s `onCommit` answers `false`). Under 640px
  the ready-made ranges are one row that scrolls sideways.
- Old links: `useTableFilterUrlState({ legacyPresets: { key?, conditions } })` turns a `preset=` (or the page's own key)
  into its conditions on `filter`, replacing the history entry.
- `useTableFilterUrlState({ fields })` keeps them on the URL: `filter` (JSON; a date range by name such as
  `last30days`, "Me" as `@me`) pushes a history entry, `q` replaces it. `toServerConditions` turns them into the
  documents API's conditions (ranges into `gte`/`lte`, days on a datetime field into local instants).
- `DataTableSearch` has a × and the `/` shortcut; `noResults`/`noResultsAction` give the body's "nothing matched" text
  and "Clear search and filters".
- `DocumentListPage` (`#components/document-list`) is the list of any document type or catalog, built from
  `GET /api/documents/:type`; a type's page renders it (no route of its own). Its people and unit pickers default to
  the Organisation endpoints, which need Organisation permissions; pass `sources` once a viewer-level lookup exists.

Additions for the audit trail (phase 6k), general to every `DataTable`:

- A filter field may narrow itself: `operators` (only the operators its endpoint takes), `maxChoices` (a choice
  field whose endpoint takes one value keeps the latest pick; `maxChoices: 1`) and `periodGroups` (the date periods it
  offers, such as past and current only). `isComplete` and the editors honour all three.
- `pageBounds` drives the shared foot from a cursor endpoint: `hasPrevious`/`hasNext` decide the arrows; with
  `countCapped` the foot shows "Page N" without a total and turns "Last page" off. The foot never shows a row count
  (owner decision 2026-11-22), only "x of y selected" while rows are selected.
- `meta.defaultHidden` hides a column until a person shows it in "Column settings"; the saved settings store `hidden`
  only when it differs from the code's default. A host may also drop a column between renders (the audit trail drops
  Module once a module is chosen); the closed "Column settings" dialog follows the current columns.
- `#components/ui/toggle` (shadcn, added with the CLI) is the on/off shortcut; a pressed one takes the colour of what it
  finds, never the primary.

Owner's changes of 2026-11-21 (docs/design/table.md items 1, 2 and 4):

- Widths: once rows show, `DataTable` measures every visible column's width in the automatic layout, then switches to `table-fixed` with a `<colgroup>` of those widths (saved widths win) and a trailing filler cell before the row actions column (or the gear cell). Dragging one edge changes that column only; the filler takes the rest or the table scrolls. Measuring is redone only when the visible columns change, so paging does not make columns jump. A table that measures zero (hidden, jsdom) keeps the automatic layout, which is why unit tests see no filler.
- "Column settings" receives the measured widths and shows a number for every column; a measured width left unchanged is not saved.
- Sorting: a sortable header always shows a muted up-down arrow beside its name, not only on hover (owner, 2026-11-21); clicking the name cycles ascending, descending, unsorted. There is no ▾ sort menu beside the name (the owner removed it, 2026-11-21); do not add one back. A configurable header that cannot sort has the tooltip `dataTable.notSortable`. A server-sorted column needs an accessor (`accessorFn`) or TanStack reports it unsortable. Every data column sorts (owner's rule, 2026-11-21): when an endpoint cannot sort a column, add an application-owned sort path rather than disabling it — the Users list reads `GET /api/erp/users` (`server/routes/users-list.ts`) because the plugin sorts by name only: `server/users/sorted-list.ts` sorts and pages the ids in the database, reading the plugins' `user` and `authorizationPermissionSetAssignments` tables directly, and the plugin's service reads that page's records. On a Users, Authentication or Authorization plugin upgrade, run `tests/server/users-sorting.test.ts`; it fails when one of those columns changes. Only action columns and headers that are themselves controls stay unsortable.

### Figures are never cut, and widths follow the rows now shown (owner's review 2026-11-28, accounting)

1. **A column that does not wrap and has no width a person set never cuts a cell** ("Còn nợ" read "23.985…" beside a 282px customer column). The widths are measured on the first rows; a filter, a sort or a page then brought longer figures into a table already switched to the fixed layout. `DataTable` now looks at the body after every draw (`staleRows`, `data-table.tsx`): a cell of such a column wider than its box makes it measure again on the rows now drawn (naturals only rise, three tries per set of rows). The text columns give way first (`fitColumns`: only wrap columns have a floor below their natural width).
2. **A report reads a party's name, an account's name and a note in full**: no `line-clamp` in `client/pages/accounting/reports/`; the cell wraps and the row grows.
3. **A phone search hint fits its box** ("Số HĐ, khách hàng", not a sentence that ends in "kh"). A card that has a selection checkbox places `card.select` in its title row (centred on the number), never leaves it in the corner slot.
4. **Squeeze against the place minus the gear cell** (`fitColumns` gets `place - 40` when the table has no actions column): a table whose natural widths summed to within 40px of the place came out up to 40px wider than its box, its last column under the scroll edge (payments at 1024).
5. **A generic document list** (`DocumentListPage` without its own columns) gives the columns after the fourth an `autoHide` (last first), so the journal entries' dozen fields do not scroll sideways with the last cut at the edge. A hint in a search box names only the fields that fit a phone (`searchHint`), then "…". The invoice hints are "Số HĐ, khách hàng" and "Số HĐ, nhà cung cấp".
6. **A record's header gives the title 10rem on a phone** and lets the actions wrap in what is left; a title without a space (a number) is never broken at its hyphens. The three tab buttons of the reconciliation page wrap their text (`whitespace-normal`) instead of overlapping at 390. A highlighted heading (the chosen age range) is drawn with a ring, not padding, so it is not wider than the column that was measured.
7. **A `Button` with `render={<Link />}` carries `nativeButton={false}`**, or Base UI logs "expected a native <button>".
8. Test: `tests/playwright/accounting-table-figures.test.ts`.
   **States to open:** each invoice list with the "Chưa trả" chip at 1440 and 1024; the tax statement at 1440 with a long party name; the invoice list at 390 dark; run the in-page check "a body cell of a figure column has `scrollWidth > clientWidth`" on every accounting list and report.

**A form's save bar always stands at the foot of its drawer**, however little the form holds, with no extra scrollbar (owner 2026-12-22). In a record page the form takes `FRAME_FILL` (`components/document-form/frame-fill.ts`, what `DocumentFrame` uses); a create drawer makes the form a `flex-1` child of its column, and a `fieldset` around it takes `className='contents'` (a fieldset gives its children no height to fill). Check: the bar's bottom is within 2px of the drawer's at 1440, 1024, 768 and 390, on an empty form and on a form of one line.

### DataTable look, record layout wave 1a (2026-12-06; replaces the 40px row, the `--muted` head bar and the unframed table of "Data table" above)

`DataTable` is a 1px `--border` frame with 8px corners (on `table-container`, which clips the head), a 30px head bar on `--table-head` with 12px lower-case muted text, cells of 13px with 10px side padding, rows 32px (44px by touch; `height` on a row is a minimum, so a two-line cell grows it), square row ends, and column lines in `--table-column-line` (`--column-line` is now that token, for every table). The rules are scoped to `[data-slot='data-table']` at the end of `client/styles.css`; the line tables of a document and of a catalog are waves 1b and 1c. **In a short frame, typed or read, the head is 40px and a row 62px**, with an item's name on one line and whole on hover ([short-form.md](short-form.md), "Tables"); lists keep 30px and 32px in both editions. Test: `tests/client/data-table-look.test.ts`.

- **Every status chip carries the dot**: a chip that is not `StatusBadge` (the invoice payment chip, the asset's own states) sets `data-dot=''` itself next to `--badge-status`; a chip drawn without it beside "Nháp" is a defect.
- **Long text in a ledger cell wraps to two lines, then "…" with the whole text in a tooltip** (`CutText` takes `lines`, default 2; `lines={1}` only for a cell that must stay one row). It is never cut to one line while there is room.

### Column lines: every table has them, drawn in one place (owner, 2026-11-28; reverses table.md's old "no vertical rules")

1. **Every table draws a 1px `--border` line between each two columns**, from the head bar through the rows to the totals row, and none at the outer left and right edges. The rule lives once in `client/styles.css` ("Column lines"), as a `::after` on `[data-slot='table-head']` and `[data-slot='table-cell']` that are not `:last-child`. A table built from the `Table` primitives or `DataTable` gets it for free.
2. **A table made of raw `<th>`/`<td>` opts in with `data-column-lines` on the `<table>`** (hand-built ones: the work inbox, the ledger tab) and gives its cells inline padding so text never touches a line. Never switch the lines off on a new table, and never add `border-r`/`border-l` per page: that doubles them.
3. **A table that draws its own grid** (the permission matrix `grid.tsx`, "Theo module") keeps its group separators and does not opt in.
4. **Pinned cells keep their own scroll-edge shadow** (`data-pinned`); the line is the cell's own `::after`, so it sits on the pinned ground and does not double with that shadow. In a short frame a standing column has no shadow, only the line. The positioning rule is wrapped in `:where()` and skips `.sticky`, `.absolute`, `.fixed` and `[data-pinned]` so it never overrides a cell's own position.
5. Test: `tests/client/data-table.test.tsx` (slots and the rule) and `tests/playwright/table-sticky-head.test.ts` (head and body lines level, none at the last column).
6. **A pinned column's head sticks the way its cells do** (owner 2026-12-07, "làm giống bảng ERPNext"): head and body share one `left`, so they stay level while the frame scrolls sideways; the tick box or row number column and the settings button always stick, a column chosen "Dính" sticks after them, and a line table's grid is `w-max min-w-full` inside its scroll frame (a sticky cell is held inside its grid, which was only as wide as the frame). Column widths are 64 to 600px.
7. **There is no cap on the pinned columns' total width** (ERPNext has none, owner 2026-12-07): the person who pins two wide columns sees the rest scroll under them. Tests: `tests/playwright/pinned-columns.test.ts`, `tests/client/pinned-columns-settings.test.ts`.

### A long list keeps its toolbar and column heads in view (owner's review 2026-11-28, `docs/design/table.md` "Thanh công cụ và hàng tiêu đề dính")

After "Mở hết" the account tree is 196 rows; scrolled to the end, the search, "Lọc", "Cây | Bảng", "Gập hết" and the column heads were thousands of pixels above the screen. The cause: `Table`'s container is `overflow-x: auto`, which also makes it a **vertical** scroll box, so a sticky head bound to the container and never moved.

1. **Every `DataTable` list sticks its toolbar and its heads** while the page scrolls: the toolbar at the top of the page's scroll box, the heads right under it. Trees, tables, pinned columns, tables in a drawer or a card all follow.
2. **Never put `overflow-x: auto|hidden|scroll` on an element between a `DataTable` and the page's scroll box.** A wrapper with `overflow-hidden` (rounded card corners, say) breaks the sticky heads exactly as before; use `overflow-x: clip` (or `overflow: clip`), which does not make a scroll box. `styles.css` sets the container to `overflow-x: clip` while the table fits, and back to `auto` only when it is marked `data-scroll-x`.
3. **A table wider than its place** (portrait tablet, columns widened by hand) must scroll sideways, so its container keeps `overflow-x: auto` and `useStickyHead` (`client/components/data-table/sticky-head.ts`) moves the heads by `translateY(--data-table-head-shift)`, the distance the page scrolled. Do not "fix" it by giving the table its own vertical scrollbar: two nested vertical scrollbars are never allowed.
4. **The toolbar sticks only while it is compact**: at most 128px and a fifth of the scroll box (`data-sticky="true"` on it). A phone whose toolbar wraps into four lines of filters scrolls it away and the heads stick at the top instead; card lists have no heads, so on a phone only a one- or two-line toolbar sticks. The heads' top is `--data-table-sticky-top`, the toolbar's height when it sticks and 0 otherwise.
5. **Ground and layers.** A stuck toolbar takes the page's `--background` (`--card` inside a card, drawer or dialog); heads keep their `--muted` bar. Heads are `z-index: 2`, pinned heads 3, pinned body cells 1, the toolbar 20 (below popovers). Colours are tokens only.
6. **A page that adds its own sticky bar above a list** sets `--data-table-sticky-top` on the table's wrapper, or keeps the list in its own scroll box; do not stack two sticky bars at `top: 0`.

**States to open for this section:** account tree, "Mở hết", scroll to the end, press "Gập hết" from there; the account table scrolled down then sideways; customers (40 rows) and items (pinned checkbox and actions, scrolls sideways at 1440) at 1440, 1024, 768, 390; the journal-entry list; a sales tax template line table in a drawer; light and dark. Test: `tests/playwright/table-sticky-head.test.ts`.

## List and detail pages (2026-11-24, docs/design/roles-page-ui.md mục 4)

`#components/list-detail` is the shared shape of a page with a list on the left and one record on the right (first
user: System settings → Vai trò). `ListDetail` puts the list in a 240px aside from 1024px (272px from 1280px) and in a
sheet below that (from the left on tablets, from the bottom on phones); `listHidden` gives the detail the whole width.
`ListPane`/`ListRow` (one 40px line: 24px tile, name, one figure with its meaning in a tooltip; ↑↓ move between rows),
`DetailHeader` (sticky; when the list is not beside it the title becomes the outline button that opens the list; the name and the description wrap, never cut with "…", checked by `cutHeader` in `tests/playwright/permission-matrix.test.ts`),
`DetailTabs` (at most five tabs), `TabToolbar` (the search shrinks before the end button wraps; on a phone search and end share a line), `TabBody`, `SaveBar`, `SegmentedFilter` (shadcn `toggle-group`, one button per value with
its count; joined from 768px, separate buttons that wrap on a phone), `InfoTip`, `EmptyLine`, the skeletons and `DetailDrawer`. "/" focuses the search of the detail pane first,
then the list's, so every search box inside uses `shortcut={false}`. Optional parts, all off by default so Vai trò and
Người dùng are unchanged (organization-ui.md mục 9, 2026-11-24): `ListDetail resizableList` (a dragged or ←/→ edge,
240–440px, the width kept per browser under its `storageKey`), `ListPane actions` (a ⋯ menu of the whole list),
`below` (a line under the head that does not scroll) and a `create` that is `disabled` with its reason; `DetailHeader
actions` (record buttons such as "Sơ đồ"), `pager` (‹ › to the neighbouring records) and a back button 44px under
touch; `TabToolbar title` (the tab's heading in the search's place, so on a phone it shares the line with the main
button). `DataTableFilterButton` and
`DataTableConditionFilter` take `compact` for an icon-only Lọc button with a count dot, as in a list pane.

## Command palette and search highlight (phase 6l)

`client/components/ui/command.tsx` is the shadcn `command` primitive as the CLI wrote it (`cmdk` moved to `devDependencies`). The palette composes `Dialog`/`DialogContent` and `Command`/`CommandList`/`CommandGroup`/`CommandItem` itself rather than `CommandDialog`, because it needs `finalFocus` on the popup and a 56px input row instead of the primitive's 32px `CommandInput`; it uses cmdk's `Command.Input` directly for that row. Matched text is bold through `SearchHighlight` (`#components/search-highlight`), never coloured; matching is `#lib/search-text` (no accents, "đ" as "d", every word). See `.agents/rules/shell.md#global-search`.

Each palette row has a 28px icon tile in an identity tone (visual redo A1, `docs/design/visual-language.md`): a page takes its module's tone (`PalettePage.tone`, from the route's declared tone or the nearest module above it), list search the current page's tone, "see all" the search page's blue, the exact document its type's `strong` tile, create and a catalog their type's tone (`documentTypeTone(type, tone)`: the tone the server resolved for the type, which `/api/search` and the type description carry, else a hash of the key; see [documents.md](documents.md)), a document its own status colour (`--status-<x>` mixed at `--status-mix`, as its badge), and a retry or a type that did not answer the warning pair. The selected row is `bg-accent` with an Enter hint. `/search` uses the same tiles for its section headings (an `IconTile` of 24px) with small-cornered count chips in the type's tone; its tab counts are grey. Keep new rows on these rules instead of a grey tile or `primary`, which is for actions only. The input uses `autoFocus` as well as the dialog's `initialFocus`: without it a key typed straight after Ctrl+K was sometimes lost.

## Surfaces (UI redesign 2026-11-21)

Recorded in `docs/design/build-decisions.md` ("Làm lại UI/UX các trang đã build") and `docs/design/table.md` ("Bề mặt
của bảng"). The working canvas `--background` is white (DESIGN.md's `canvas`); parchment `#f5f5f7` is `--sidebar`,
`--muted` and `--secondary`. In dark the page stays `#161617`, the sidebar is `#1d1d1f` and its selected entry
`#2a2a2c`. So:

- A list, a form or a settings section sits straight on the page. Frame only a workspace that splits into panes (the
  Organization tree and its unit, one `rounded-xl border bg-card` frame with a layout divider between panes) or a
  group of related rows (the permission matrix sections). Never give a pane a one-sided border as a card accent.
- A tinted strip that must read against the page (a table's header bar, an icon tile, a chip) uses `--muted`; a hover
  uses `--hover`, which is lighter than `--muted`.
- Day fields use `DatePicker` from `#components/date-picker` (`DayPanel` of `#components/date-range-panel` in a
  `popover`): `yyyy-mm-dd` in and
  out, shown as day/month/year in the viewer's language, clearable, named by its `label`. Never a native
  `type='date'` input. `react-day-picker` and `date-fns` are client-only devDependencies.
- Phone lists give `renderCard`: Users, Organization members, the audit trail and the permission users tab do.
- `DataTable` draws each body row and phone card as a memoised component (perf-client.md C1): a row draws again only
  when its record (`original`), its index, the visible columns, its selection or the table's geometry changes. So a
  cell's output depends only on what its column definition receives; keep `columns` in `useMemo` listing everything the
  cells read (a new array is correct, but draws every row with the host); and keep `renderCard` in `useCallback`
  listing everything the card reads, never hidden behind a ref, or a card keeps an old value (the audit trail does
  this). `useListData` keeps unchanged rows' references (C2), so a re-read with nothing changed draws no row.

## Control shape and touch size (owner order 2026-11-21)

No button is a pill. Every `buttonVariants()` result (except multi-line `h-auto` ghost buttons), input, textarea,
select and combobox trigger, input group, toggle and segmented tab list takes one corner, `--radius-control` (0.5rem,
8px, the same in both presets); a button inside an input group and a segmented tab take
`calc(var(--radius-control) - 3px)`. The rules are in `client/theme/themes/{default,compact}.css`; never add
`rounded-full` to a button or field on a page, and never edit the Button primitive for it. Pills are only status badges;
circles only avatars and dots.

- A disabled primary or destructive button is grey at full opacity (`--muted` fill, `--muted-foreground` label), not a
  faded blue (`client/styles.css`).
- Touch sizing has one source: the `@media (pointer: coarse)` block of the tablet layout in `client/styles.css`
  (`.agents/rules/shell.md#tablet-layout`). Every `buttonVariants()` result (whatever its `data-slot`: a trigger renders
  it as `popover-trigger`, `combobox-trigger` and so on), input, input group, select and combobox trigger, tab,
  toggle and sortable table header is at least 44px high; icon-only buttons (`size-6` to `size-9`; the Button sets no
  `data-size`) are 44px squares. Small things that must keep their drawn size (checkbox, radio, switch, the "+N" of
  `OverflowPopover`) widen an invisible `::after` instead. Add a missing slot there, not a `pointer-coarse:` class on
  a page. A mouse keeps desktop sizes.
- `DataTable` on a screen narrower than its columns marks its container `data-scroll-x="true"`, keeps its bar visible
  (`scroll-shown`) and shows two "earlier / more columns" buttons above the table. In card mode a selection shows a
  bar docked at the bottom of the screen (fixed, full width on a phone, a floating bar over the list's column on a
  tablet showing cards). The table then ends, after its pagination, with a spacer as tall as the bar (its
  safe-area padding included) plus 8px, so the last card and the pagination scroll up clear of it. On a phone its
  actions are equal cells, icon above label. The sortable-column arrow always shows under touch, and the search's `/`
  hint only for a mouse.
- `DataTable` re-measures column widths when the table's own width changes, and when the measured columns are wider
  than the table it caps the widest columns without a saved width (never below 96px, `fitColumns`) so a desktop
  table wraps or truncates instead of scrolling; `ToneChipList` wraps. Only widths a person dragged, or more columns
  than fit at 96px, make it scroll.
- On a phone (below 640px) dialog, alert and sheet footers put their buttons in one row (Cancel left, action right,
  about 68px tall). A third, secondary action belongs in a menu or a text link on the page.
- A dialog, sheet, alert dialog or route overlay opened by touch focuses its panel, not the close button or a field
  (no ring, no keyboard popping up): route overlays through `initialFocus`, the primitives through
  `client/lib/touch-dialog-focus.ts` (installed in `client/index.tsx`); `tests/playwright/touch-focus.test.ts`.
- Under touch a `RecordLink` keeps its text line and widens an invisible `::after` to 44px; inside a `DataTable` cell
  or card it becomes a stretched link over the whole cell or card, the other controls there staying above it (one
  record link per card). Table rows are 44px. `collapsible-trigger` is 44px high. Do not add `pointer-coarse:` hit
  areas to record links on a page.
- **Touch sizes survive the compact preset (2026-12-19).** The compact preset sets `--spacing: 0.225rem`, and every Tailwind size utility is a multiple of it, so under it `size-11`, `min-h-11`, `h-11` and `min-w-11` (hundreds of `pointer-coarse:` uses) came out at 39.6px, a checkbox's 16px box at 14.4px, and a finger target built from them failed the 44px rule on every page (the UI audit of 2026-12-19: 84 touch errors on pages that were clean under the default preset). The `@media (pointer: coarse)` block at the top of the touch section of `client/styles.css` now puts the default scale back (`--spacing: 0.25rem`) on `:root[data-theme='compact']`, so `min-h-11` is 44px under a finger in both presets and a mouse keeps the compact density. Never write `pointer-coarse:min-h-[2.75rem]` or a page's own pixel size to work around it, and never restate `--spacing` in a component. A new preset that changes `--spacing` must do the same.
- **The audit knows the preset.** With a mouse the compact preset draws `h-8` at 28.8px, `h-7`/`size-7` at 25.2px and `h-6`/`size-6` at 21.6px (0.9 of 32/28/24, on purpose: tighter spacing). `controlHeights` (`scripts/ui-audit/checks/density.ts`) reads `--spacing` and accepts the scale of the preset the page runs in, the way `bodyFont` takes 13px in compact. Under touch the allowed height is 44px in both. Run it under both presets: `run.mjs --preset compact` and `--preset default` (the dev server's `defaultTheme` is `default` in `config.yml`; a build without that line opens compact).
- `tests/playwright/control-shape.test.ts` (fixture `tests/fixtures/control-shape.tsx`) checks every variant and size
  in both presets and modes, the 44px squares under touch, and that badges and avatars stay round.

## Mật độ: cỡ chữ, chiều cao, khoảng cách (owner order 2026-12-13, "sao mọi thứ nó cứ to đùng thế")

One density for the whole application, not only for record screens and tables. [record-layout.md](record-layout.md) rules 20 (type scale), 22 (row 32px) and 23 (field 32px) stay the source for documents and tables; this section covers everything they do not name: Settings, /me, Sign-in, Home, Inbox, drawers, dialogs, popovers. **The short frame uses the same scale of text sizes and has its own named heights**, approved by the owner on 2026-12-22 and valid only inside it: button 40, fact row 46, table head 40, table row 62, choice card 62, totals strip 84, the left column's side padding 22 ([short-form.md](short-form.md), "Sizes"). No other height joins that list without his approval.

- **The page's own text is 14px.** `--text-base` is 0.875rem in `default.css` (13px, 0.8125rem, in `compact.css`) and `body` keeps `text-base`, so any text that names no size is 14px. It used to be 17px, which is why every screen that did not set a size (the flow editor, Settings blocks) looked oversized. `html` stays 16px (rem is unchanged) and `--spacing` stays 0.25rem. Never put a size on a screen to get back to 17 or 18: **there is no 17px or 18px text anywhere** (`text-lg` is 18px: do not use it in the application's own screens).
- **Size by role.** Running text 14. A field label, a hint, secondary text, a chip 12. A block title 14 bold 600. A page or drawer title 20 (`text-20`; the title of a create screen or create drawer was `text-lg`, 18px, until 2026-12-19). A headline figure of an overview `text-28`. Table cells and record property rows keep 13 (rule 20), the purpose line 15, total rows 16. These are the utilities `text-12/13/14/15/16/20/28`; `text-xs/sm/base` mean 12/14/14.
- **Height by control, with a mouse.** Button, input, select, segmented control 32px (`h-8`, the primitives' default). A small button inside a line 28px (`h-7`). An extra small control or chip 20 to 24px (`h-5` to `h-6`). **No control is 36 or 40px**: `h-9`, `h-10`, `h-11` are not used on a button, input or select unless paired with the touch size below; the 40px button of the short frame is the one exception. By touch (`pointer-coarse`) every control is 44px; that comes from the touch block of `client/styles.css` ([Control shape and touch size](#control-shape-and-touch-size-owner-order-2026-11-21)), so a page never adds its own `pointer-coarse:` height.
- **Spacing only 4, 8, 12, 16, 24px** (`1`, `2`, `3`, `4`, `6`). Between fields in a block 8 to 12; between blocks 16; the inner margin of a block or card 12 to 16; **a drawer's inner margin is 16px, 24px only when the drawer is 64rem wide or more**; the short frame's columns have 22px (left) and 24px (right). No `p-6` or `gap-6` inside a small block, no `p-5`, `gap-5`, `space-y-5`, `mt-7`.
- **A line of information (label and value on one line) is 32px high**, never 40 to 48px; in the left column of the short frame it is 46px. A suggestion block ("Còn thiếu", the yellow "Chưa có …" strip) is at most about 64px: one line of text and one button.
- **Checked by the machine** (`scripts/ui-audit/checks/density.ts`, errors not suspicions): `controlHeights` (32/28/24 with a mouse, 44 by touch), `drawerPadding` (16, or 24 from 64rem), `bodyFont` (14, 13 in the compact theme), and `fontSizes` (rule 20's scale, now also inside the flow editor, which it used to skip). A short frame (`data-short-form`) is measured by its own heights: a finding that asks it for 32px is a wrong check, so correct the check, not the screen. `tests/client/theme-density.test.ts` holds the tokens. Run `scripts/ui-audit/mat-do-do.mjs <dir>` for the table of text sizes and control heights of the round-3 screens.

## Responsive check (required for every UI change)

Before reporting a page or shared component as done, run it at iPhone 13 (390×844), iPad portrait (810×1080) and iPad
landscape (1080×810), all with touch, and look at the screenshots:

```sh
node tests/playwright/responsive-check.mjs storage/ui-workflow/<task>/responsive /settings/users /settings/audit/events
```

It signs in from `config.yml` without printing credentials (`BASE`, `DEVICES`, `SCHEME=dark` options) and exits 1 on
an error. A change passes only when all of these hold at all three sizes:

- No element past the viewport or past the visible width of its scroll container, unless that container is a
  deliberate horizontal scroller that shows it scrolls (`data-scroll-x="true"` or `data-scroller`, with a visible bar
  or a cut edge under a pinned column). A document-wide `scrollWidth` check is not enough.
- No text wrapped one word per line (a table column too narrow for its content, a label squeezed beside a button).
- No ellipsized or line-clamped heading, page title, description or header label; wrap it instead.
- Every touch target is at least 44px in both directions, except an inline link inside a sentence.
- The screenshots look balanced: actions do not float beside wrapped text, nothing overlaps.

`PageHeader` already meets this (a grid: title row, description below in full, actions on their own row on a phone or
beside the title from 640px, never ellipsized); `StatStrip` is a two-column grid below 56rem of its own width (a
container query) and one row above.

## A record's change log is its own "Nhật ký" tab (owner rule, 2026-11-24)

This applies to every detail screen of one thing whose changes are audited, both now and in every future module: a
unit, a role, a user, a document, a catalog record, and anything added later.

- The change log lives in one tab of its own, named "Nhật ký" (key `log`; never "Lịch sử", "Hoạt động" or
  "Activity"). It holds the full history, newest first, loading more as the person scrolls.
- **On a record (every document and every catalog record, both editions, owner 2026-12-22)** it is a `DataTable` of four
  columns, "Lúc", "Người làm", "Việc" (a label coloured by kind) and "Nội dung", with the column settings at the end of
  its head. The filters are "Tất cả", "Sửa đổi", "Chứng từ", "Trạng thái" with counts, the person and a range of days, all
  answered by the server and kept in the page's address.
  - "Nội dung" says what happened in real words, with a sentence of its own for each kind of work: what another document
    did is told as that document's work ("PGH-2026-00021 giao 1 Bộ Khuôn ép nắp chai 28mm, đủ") by the person who
    confirmed it, never "Hệ thống đã chuyển trạng thái từ … sang …". A kind without a sentence takes the common one; no
    code shows.
  - An edit has one row per box: the box's name as on the form, the old value struck through, "thành", the new one, all
    as readable names. Over four boxes, "Xem cả N thay đổi" opens them in place. Only the boxes a person types and one
    "Tổng cộng" line show; figures the machine works out stay in the store. A line of a table says what was added, removed
    or changed, and an old row without that detail says "Sửa danh sách hàng".
  - Money and hidden boxes follow the viewer's information groups, in the sentences too.
- **On a role, a person, a unit and in the settings' own Nhật ký** it is `TrailList`, filtered by time range, kind of
  change and actor, paged by cursor, with one bulk operation drawn as one row (`groupTrail`, rule 2 of the review below).
- The tab drops what the screen already names: a role's Nhật ký does not repeat the role, a person's does not repeat
  the person, a unit's does not repeat the unit. The filter bar of a `TrailList` folds to one "Lọc" button with a count when the
  toolbar is narrow (rule 2 below: `FoldingFilterBar`, bottom sheet on a phone, popover elsewhere).
- No other tab carries the log. An Overview may show at most three of the latest changes, with a link that opens the
  Nhật ký tab. It never shows a growing list, and never a link to the global audit page in place of the tab.
- The tab follows the audit permission the record already has. A person who cannot read the record's audit does not
  see the tab; hide it, never show it empty.
  _Tổ chức (owner decision B, 2026-11-24):_ a unit's Nhật ký follows the read permission of Tổ chức, because Tổng
  quan already shows those rows to the same readers and the HR role holds Tổ chức without the audit trail. Its own
  endpoint (`GET /api/org/units/:unitId/log`) returns only the `org.*` rows of the unit and, on request, of the units
  below it, never another branch's or another module's, and needs no new permission key. Opening a line's "Chi tiết
  thao tác" drawer still needs the audit trail's grant; without it the lines are text.
- A line of the tab opens the shared "Chi tiết thao tác" drawer (`client/pages/settings/audit/event-detail.tsx`, the
  owner's choice of the drawer, 2026-11-24) declared as a child route `log/:eventId` of the record's own page with
  the audit's grant (`settings:audit.events` read), so it opens over that page with its address kept (overlay.md,
  "The same drawer over another page"; `settingsPermissionAuditEvent` under Vai trò, the unit's under Tổ chức), never
  a link to the audit page. The change words are the link (`RecordLink`) and the rest of the line opens it too. A
  grouped line (one bulk change, `groupTrail`) opens and closes with its arrow and each name under it opens its own
  row; a single row about many people opens in place like any line. A viewer without the audit's read right gets plain
  lines, never a link that answers 403. Where the tab already sits in a drawer (the user profile) a second drawer may
  not stack on it (overlay.md, stacking), so the details replace the list inside the same tab, with "Quay lại Nhật
  ký" back to the same filters and scroll, by an address key (`logEvent`) that a reload keeps and closing the profile
  drops (`AuditEventView`, `UserLog`). `TrailList` takes the target as `eventTo`; every later module does the same.
- A new tab for an existing route needs its page-permission title (`client/pages/settings/page-permission-titles.ts`)
  when the tab is addressable.
- Existing screens moved onto this rule on 2026-11-24: Vai trò and the user profile renamed their "Lịch sử" tab, Tổ
  chức added the tab to a unit, and the record page moved Hoạt động out from under every tab into its own tab (see
  [record-page.md](record-page.md)).

## Owner's review of 2026-11-24: what must not ship again

The owner rejected eight screens of Vai trò and Tổ chức as ugly (screenshots and fixes in
`storage/ui-workflow/fixes-1124/`). Every one had passed its tests and the responsive check, because nobody had opened
the state the owner opened. These rules apply to every page and shared component.

**States to open and screenshot before reporting UI as done**, in addition to the responsive check above: every
popover, menu and select opened with the longest real names; the empty state and the one-record state; edit mode as
well as read mode; a selection of several rows; and production-sized data (a history holding one bulk change of 40+
people, a unit path three levels deep, an activity line about a transfer); every drawer normal, expanded, collapsed
back, and expanded with the sidebar collapsed, checking that expanded it still covers the header, keeps the dim
backdrop and starts at the sidebar's right edge (Route drawer above); a report's filter panel open with secondary filters
ON, so their chips stand on the line (one, then three accounts of the longest real name, panel closed and open; owner,
2026-11-28). Use the real dev data, not a fixture with short
names.

1. **Pickers fit their content.** A popover that lists names is at least 280px wide (a unit picker about 320–360px).
   Each option is one line: the name, its parent path muted and truncated, the full path in a tooltip. An option
   wrapping onto three lines is a defect.
   Done in `UnitPicker` (`client/pages/settings/permissions/role-units.tsx`, every role picker of units): the list is
   `w-[min(22rem,calc(100vw-2rem))]` on `ComboboxContent`, units indented by depth in tree order, the search
   (`matchesSearch` over the path, so a parent's name finds its sub-units) shows the parent path after the name, each
   option has `title` and `aria-label` set to its path, and `ComboboxEmpty` holds an icon and a sentence. Any other
   picker of things with a path copies that shape.
   `OrgUnitPicker` (`#components/org-unit-picker`, every other unit picker) follows it too: its popover is at least
   352px (`sm:min-w-[22rem]`), a search result is one line (name, then the units above it muted) with the full path as
   `title`, and its `valueHint` prop shows a chosen unit's parent path muted beside its title in the trigger; give
   `valueHint` the parent path when `valueLabel` is a bare title (Tổ chức's "Chuyển").
2. **One operation is one history row.** Rows that one actor wrote in one action (a bulk assignment) show as one row,
   such as "Super Admin thêm 42 người vào vai trò", which expands to the names. Inside a record's own history, drop the
   words that repeat that record. A history's header sticks. "Tải thêm" is never a small button off to the left.
   Done in `groupTrail` (`client/pages/settings/permissions/trail-groups.ts`) under `TrailList`, which Vai trò ›
   Nhật ký, Nhật ký chung and a profile's permission log share: consecutive changes of who holds a role by one actor
   with the same change and reason group when they share a `requestId` or are at most 60 s apart (`GROUP_GAP_MS`); a
   role edit never groups. The line is a button with `aria-expanded` that opens the names below it. `TrailList` takes
   its scope from its query (`role`, `userId`, else everything) to drop the repeated role or person. Its header is
   `sticky top-0` on a plain `<table>` (the `Table` primitive's `overflow-x-auto` wrapper would capture the sticky),
   and a full-width "Tải thêm" loads the next page when it scrolls into view (`IntersectionObserver`). Another
   history copies the pure grouping function and these three choices.
   One object's own view names no part that is that object (round of 2026-11-24, after "… cho Bùi Thanh Sơn" showed in
   Bùi Thanh Sơn's own profile): in the `role` scope the role is dropped ("Thêm Lan", not "Thêm Lan vào Thành viên"),
   in the `user` scope a direct assignment or removal reads "Gán vai trò Thành viên" without "cho <person>" (`describe`
   in `trail.tsx`); a unit's Nhật ký drops the unit the same way. A line that names another object (a group the person
   belongs to) keeps it.
   The log's filters never push its first row down. On a phone the time, four Loại buttons and Người làm took about
   200px above the first row. `FoldingFilterBar` (`#components/list-detail`, `filter-bar.tsx`; used by `HistoryToolbar`
   in `client/pages/settings/permissions/log-tab.tsx` for Vai trò › Nhật ký, Nhật ký chung and the profile's Nhật ký,
   and by a unit's Nhật ký) keeps every filter on one line only while its own width allows it:
   `TabToolbar` is a container (`@container/log`), the inline filters show from `@min-[50rem]/log` (`@min-[66rem]/log`
   with Vai trò). Narrower, the time range stays and the rest fold into one outline "Lọc" button that counts the
   filters on (a filled count chip, the button tinted, `aria-label` "Lọc, 2 bộ lọc đang bật"). On a phone
   (`PHONE_QUERY`) it opens a bottom `Sheet` (`max-h-[85dvh]`, safe-area padding), elsewhere a `Popover` 30rem wide (Loại's buttons scroll
   instead of wrapping off a phone, and a unit's five labels need that width). The folded
   filters stand labelled one under another, with "Xoá bộ lọc" and "Xong" at the foot. The panel mounts only while
   open, so the inline and folded controls never both exist for a screen reader or a test. A container query, not a
   viewport one, folds a narrow drawer or pane on a wide screen too. One control may ride beside "Lọc" (`extra`, a
   unit's "Gồm các cấp dưới"): it stays on the line while the bar's content box is at least 32rem wide, measured on
   `TabToolbar` itself with a `ResizeObserver` (the panel sits in a portal outside the container, and the toolbar's
   inner box shrinks to its children, so measuring it would never let the control back), and below that it moves into the panel,
   where it counts as a filter while off its default and "Xoá bộ lọc" resets it. Every later toolbar of a
   `TrailList` uses `FoldingFilterBar`; none builds its own fold (round of 2026-11-24, a unit's Nhật ký took three rows at 390).
3. **Activity lines are short.** Lead with the object and the change ("Bùi Thanh Sơn: Tổ bán lẻ → Tổ dự án"); the actor
   and the time go on a muted second line, the time relative or with its date, never a bare hh:mm:ss. Clamp a line to
   two rows, and never let a card overflow its column.
   Done in `Recent` (`client/pages/settings/organization/overview/unit-overview.tsx`, Tổ chức › Tổng quan). The mark
   beside a line is the kind of change (`CHANGE_ICONS`: a 24px `IconTile` per action), never the actor's avatar, since
   the line may lead with another person's name. The main line (`ChangeWords`, `line-clamp-2`) says who or what:
   "Thêm Bùi Thanh Sơn vào Tổ dự án", "Sửa tên và trưởng đơn vị: Tổ dự án", a transfer as `moveShort` (`{{from}} → {{to}}`) with
   the unit names as `record-link` buttons. The muted second line is `byWhen` ("{{actor}}, {{when}}") with
   `relativeTime(at, locale)` from `#extensions/nocobase-inbox/model` in a visible `<time title>` holding the exact
   time. Translated sentences take React parts through `SLOT` and `fillSlots`. The server shapes the rows
   (`recentLines` in `server/organization/recent.ts`): `people` (first three of `peopleCount`), `fields`, and rule 2's
   grouping of the same change by one actor on one unit within a minute into one line with `count` ("2 lần"). Another
   activity list copies this split: kind icon, a sentence with names, a quiet who-and-when line, grouping on the server.
   Since rule 11 Tổng quan shows three lines (`RECENT_ROWS`), the words live in `overview/change-words.tsx`
   (`ChangeWords`, `MoveWords`; `withUnit={false}` drops the unit where a column names it) and their pieces in
   `overview/change-slots.ts` (`CHANGE_ICONS`, `SLOT`, `fillSlots`), shared with the unit's Nhật ký tab, whose lines
   name up to 50 people (`recentLines(rows, people, limit, LOG_PEOPLE)`) so a long list opens in place.
4. **One action, one place.** The same button never shows twice on one screen (a toolbar and an empty state). A
   default filter that would leave the page empty (such as "Đã cấp 0") starts on "Tất cả" instead. An empty state is a
   block with an icon, one sentence and one action that is not already visible. A note that is true of every record
   does not sit at the top of every record.
   _Vai trò → Quyền:_ the default filter depends on the data. With no `granted` in the address, the tab opens on "Đã
   cấp" only when the role holds something; `granted=1|0` overrides it. A chosen-but-empty "Đã cấp" shows `EmptyState`,
   whose action is "Hiện tất cả module", not a second "Sửa quyền". The note that the catalog has no types is the last
   line of the "Chú giải" popover (`LegendButton`'s `note` prop), not a footer band (rule 10). The colour legend is a "Chú giải" popover button (`LegendButton`,
   `permissions/matrix/parts.tsx`), not a line above the content; reuse it for any legend longer than one short row.
5. **Toolbars do not jump between modes.** Entering edit mode does not swap a button for a vaguer one in the same spot
   ("Sửa quyền" becoming "Hàng loạt"). Editing actions live in the `SaveBar`. A label says what happens, and no label
   ends with an ellipsis (R4-4 rule 7 at the end of this file replaces the old "an ellipsis means a dialog opens").
   _Vai trò → Quyền:_ the toolbar's end runs "Chú giải", then the view-mode action, then the layout switch last.
   Entering edit mode only removes "Sửa quyền", so nothing to its right moves. "Sao chép từ…" and "Bật/tắt theo
   cột…" are SaveBar `start` extras, ghost buttons with an icon (rule 10). When the tab is narrower than 54rem they show only the icon,
   named by `aria-label` and `title`. This is a container query: `@container` on the tab root and
   `@max-[54rem]:hidden` on the label. Use the same pattern when a SaveBar's extras would push it onto a second line.
6. **Headers never truncate** (already a responsive-check rule, and "Xoá ⚠" / "X… ⚠" still shipped). A marker shared
   by a group of columns (⚠ on the risk columns) goes once on the group header, not in every column.
   _Vai trò → Quyền:_ standard grid columns size to their label: `whitespace-nowrap`, no `max-w`, and full words
   ("Nhân bản", "Đổi phụ trách", not "N.bản" and "Đổi PT"). `cutHeaders` in `tests/playwright/permission-matrix.test.ts`
   fails when any `thead th` has a `scrollWidth` larger than its `clientWidth`, at 1440, 1024 and 768. Copy that check
   into the browser test of any new table.
7. **Figures are tiles, not a sentence.** Counts on an Overview are `StatStrip`-style tiles aligned with the cards'
   grid, never loose text between the cards.
   Done on Tổ chức › Tổng quan with `StatTile size='compact'` (`#components/stat-tile`): about 64px tall, a 24px icon
   that steps aside below 11rem of tile width, a small label and the hint beside the number. Three tiles in one row
   (`grid grid-cols-3`) across the cards' width. A zero that says nothing gets no tile of its own: archived units below
   are a hint on "Đơn vị bên dưới" only when there are some. A unit with nothing below keeps one tile in the first
   place. Use `compact` where figures support a page; the default size stays for a summary page that leads with them
   (Home, through `StatStrip`).
   _Superseded on Tổ chức › Tổng quan by rule 11:_ tiles there were still boxes beside boxes, so its figures became a
   strip of plain numbers. `StatTile size='compact'` stays for a page whose figures sit among cards.
8. **The bulk-selection bar shows its common actions.** The two or three common actions are buttons, the rest go in ⋯,
   with one count and a clear button. A selected row has one continuous background, checkbox cell included, and the
   count is not repeated in the footer. Fix this in the shared component (`DataTable`, `#components/list-detail`) so
   every list gets it.
   Done in `DataTable`'s bulk bar: the first three `DataTableBulkAction`s not marked `menu: true` are buttons (give
   each an `icon`; a narrow bar shows the icon with the label as name and tooltip), the rest go under ⋯ ("Thao tác
   khác"); the footer drops its count whenever `bulkActions` is set; adjacent selected rows lose their inner corners
   and rule, and pinned columns draw their edge only while the table is scrolled under them. On a phone each card gets
   a checkbox (`DataTableCardParts.select`, placed top-left when the card does not place it) and the bar docks at the
   bottom of the screen. A new page only orders its actions and marks the seldom ones `menu`.
9. **Choice dialogs stay short.** Show modes as a compact grid of small option tiles (an icon and a one-line
   description, with details only for the chosen mode). A dependent option ("Kiểu chia") appears only when it applies.
   The body scrolls between a fixed header and footer, and the content the dialog exists for (its "Người nhận" list)
   is visible without scrolling at 1024×768.
   Done in the Đổi cách nhận việc dialog (`client/pages/settings/organization/unit-intake.tsx`): `RadioGroup` as
   `grid grid-cols-2 gap-2`, each option a `Label` card (`has-data-checked:border-primary has-data-checked:bg-accent`,
   `has-focus-visible:ring-3`) holding a 32px `IconTile` (`MODE_ICONS`, `MODE_TONES`), the name and one short line,
   with the `RadioGroupItem` wrapped in `<span className='sr-only'>` (Base UI renders a hidden input beside it that
   otherwise takes a place in the row); the chosen mode's full sentence sits under the grid. The dependent option is a
   `SegmentedFilter` (`#components/list-detail`) shown only for that mode. `DialogContent` is
   `flex max-h-[calc(100dvh-2rem)] flex-col overflow-hidden` plus `PHONE_SHEET` (a bottom sheet on a phone) and the
   form between header and `DialogFooter` scrolls. Another mode dialog copies this markup.
10. **The foot of a page has one bar, and an edit bar has exactly one primary button.** No note, hint or legend sits
    as a band of its own above or below the save bar; it goes in a popover ("Chú giải") or on the page it belongs to.
    The bar lines up with the content above it, not with the screen edge. Its tools (undo, redo, the session's own
    actions) are ghost buttons with an icon; the change count is itself the button that opens the review, instead of
    a separate "Xem thay đổi"; leaving (Thoát, Bỏ thay đổi) is one secondary button; Lưu is the only primary button
    and keeps its normal width. No row of same-sized outline buttons.
    Done in the shared `SaveBar` (`#components/list-detail`, `tab-parts.tsx`), the bar of settings, roles and people (a
    record of a short form has its foot on the drawer's bottom instead, [short-form.md](short-form.md)): a floating card (`rounded-lg border
bg-popover shadow-md`) inset by the toolbar's margin (`mx-3 md:mx-5 mb-3`), so its edge lines up with the search;
    on a phone it sticks to the foot of the screen in two fixed lines, the words and tools first and the two end
    buttons splitting the second, the same with and without changes. `MatrixSaveBar`
    (`permissions/matrix/save-bar.tsx`), the only caller today (Vai trò › Quyền and Theo module), renders the count as
    a link-styled button with `aria-haspopup='dialog'` that opens the review, "Đang lưu…" in its place while saving,
    `variant='secondary'` for Thoát and Bỏ thay đổi, and a `PendingButton` Lưu whose `pendingLabel` is "Lưu", so the
    spinner does not widen it. `client/styles.css` lifts the toast viewport above the bar while one is on screen
    (`body[data-save-bar]`, set by `useSaveBarMarker` in `SaveBar`), so a toast never covers Lưu. Another editing session passes its words and
    buttons to `SaveBar` in the same order.
11. **An Overview is not cards in cards.** Rejected on Tổ chức › Tổng quan (v2): a framed block for each part, tiles
    inside a framed area, two columns of unequal framed blocks that never lined up, and a recent-changes list that
    grew to fill half the tab. An Overview answers who leads, what needs doing, what is below and what changed lately,
    with these choices:
    - Figures are one strip of plain numbers divided by thin vertical lines, under them a hairline; no tile, no frame.
    - Below, two columns separated by space, not frames: the main column (what needs doing, the structure, the recent
      changes) and a side column of fixed width (who leads, how work comes in, the people). Sections are divided by a
      hairline only, and each heading carries its count and, at the right, the one place it leads.
    - Every list line has one shape: a 24px icon or avatar, a main line and a muted second line, a number, a chevron;
      the whole line is the button, at least 44px tall. Different blocks never draw their rows differently.
    - The change log stays out: at most three changes and a link that opens the record's Nhật ký tab ("A record's
      change log is its own Nhật ký tab" above).
    - Below about 680px of content it is one column in the order the owner reads it: figures, who leads, what needs
      doing, the structure, the rest. The columns dissolve (`display: contents`) and `order` interleaves them.

    Done in `UnitOverview` (`client/pages/settings/organization/overview/unit-overview.tsx`): `Figures` (a `grid` of
    four numbers, two by two below 680px; three for a unit with nothing below), `Section` (heading, count, `more` link,
    `border-b`, `order` for one column, `last` to drop the final line), `Line` (the one row shape) used by Cần xử lý,
    Đơn vị con trực tiếp ("Trưởng: …" under each name) and, for a unit with nothing below, Thành viên (avatar, seat or
    state badge, job title); the side column holds Người phụ trách (a `dl`), Nhận việc (mode chip, its target, the
    steps, "Đổi") and Thành viên trực tiếp (`AvatarStack`). The container query is `@min-[680px]` on the tab's
    `@container`. Another Overview copies `Section` and `Line` rather than drawing cards. Mockup and screenshots:
    `storage/ui-workflow/fixes-1124/org-overview-v3/`.

12. **No inputs for a reader.** A person who may not change a record sees its fields as read-only values (a label
    over the value, as the facts beside them), never as bordered inputs, read-only or not. Rejected on the user
    profile's Tài khoản tab, where Tên, Tên đăng nhập and Email stayed inputs above "Bạn xem được tài khoản này nhưng
    không sửa được". Done in `AccountTab` (`client/pages/settings/user-admin/account-tab.tsx`): without `update` it
    draws a `dl` and no `<form>`; an empty value reads "Chưa đặt". An editor gets no button under the fields either
    (rules 5 and 10): the tab renders its own `TabBody` and, only while a field differs from the saved account, the
    floating `SaveBar` at the foot of the drawer ("Chưa lưu", "Ctrl+S để lưu", Huỷ, Lưu; Ctrl+S or ⌘S saves).

13. **People do not read JSON.** Rejected in Chi tiết thao tác: its "Chi tiết" printed the row's raw JSON
    (`"role": "member"`, `"subject": {"type": "user", "id": "3989…"}`, `"reason": "userDeleted"`), its Vietnamese
    broken in the mono face. Anything a person reads is labelled lines in their language, like Thời gian and Thao tác:
    a role by its title, a person or unit by name, never an id; a reason as a sentence ("Tài khoản bị xoá"); a change
    as "trước → sau" per labelled field. A key without a label shows its own name made readable, never hidden. Raw
    data and ids only tracing needs (API route, job id, the row an undo reverted) sit only behind the folded
    "Thông tin kỹ thuật".
    Done in `client/pages/settings/audit/detail-values.tsx` (`DetailsLines`, `ChangeLines`, `RowLines`,
    `SnapshotLines`) with `detail-keys.ts` (`labelOf`: `audit.detail.keys.<key>` or `prettyKey`;
    `TECHNICAL_DETAIL_KEYS`). `GET /api/audit/events/:id` answers `meta.refs` (`server/audit/refs.ts`): the names of
    the people, units, roles and document types the row's `changes` points to, so a head's id reads as their name. The
    mono face is `JetBrains Mono Variable` (`@fontsource-variable/jetbrains-mono`, Vietnamese subset) at the front of
    `--font-mono` in every theme: Liberation Mono, which Linux browsers pick from the system stack, has no
    precomposed Vietnamese letters. Another detail of stored data copies these components, never a `<pre>`.

Each fix of 2026-11-24 records the component or prop it added under the rule it implements, so the next page reuses
it instead of solving it again.

## Owner's review of 2026-11-25: the record side column

The owner rejected the record page's side column ("cái bên phải thiết kế xấu quá, tạo cảm giác ui/ux rất khó chịu").
Screenshots, references and the static mock are in `storage/ui-workflow/record-side-redesign/`; the redesign is
[docs/design/record-side.md](../../docs/design/record-side.md) (built the same day). These rules apply to every side
column, side panel and feed, not only `RecordPage`; a new side block uses `SideSection` rather than its own markup. A
short form has no side column at the right: its left column follows [short-form.md](short-form.md), and rules 1 to 4, 8
and 9 below still hold there.

1. **A block has exactly one heading.** A component placed inside a block never draws its own heading under the
   block's (a muted title, then the component's own bold title and "+"). The embedded component either owns the whole
   block, heading and action included, or draws no heading.
2. **One heading style per column.** Every block of a column uses the same heading size, weight, colour and spacing,
   drawn by one shared component; four styles in one column (muted 500, bold 600, base 600, summary title) is a
   defect.
3. **Every value carries its label in view.** A person, number or date in a side column sits on a "label, value" row;
   a block whose heading scrolls away must not leave a bare value behind ("A Super Admin" alone at the top of the
   column).
4. **Do not repeat the sticky header.** A side column or summary never repeats the record's name, type or status
   badges that the sticky header already shows.
5. **An empty block in a narrow column is one muted line.** No icon tile, no title, no two-line description: the large
   `EmptyState` is for a page or a list's whole body, never for a block under about 400px wide.
6. **The comment box stands at the bottom of the Bình luận tab** (owner 2026-12-22): one line at rest with the picture,
   file and "Gửi" buttons in view, growing with its text to six lines. Ctrl Enter sends, Enter makes a new line; the
   keyboard hint never shows under touch. What is half written is kept on the device when the tab or the drawer closes.
   The thread and its files: [record-page.md](record-page.md).
7. **Per-item actions appear on demand.** A side list's per-item actions are behind one "⋯"/"⋮" that shows on hover or
   keyboard focus with a mouse, stays while its menu is open, and is always shown under touch. Never a permanent column
   of trash icons. A comment is the exception: its reply button is always drawn, on everyone's, and its "⋯" ("Sửa",
   "Xoá") only on the reader's own.
8. **A linked item is marked by a fading tint across its block.** The item a notice opens (`?comment=`) gets the
   `--accent` tint over the block's full width, fading after a few seconds; never a coloured ring or rounded frame, and
   never wider than its column (the ring was cut off at the column's edge).
9. **Suggestion lists float above everything.** A mention or autocomplete list renders in a portal anchored to its
   field, flips to the side with room (above under touch), and is never clipped by a scroll container or pushed below
   the screen (only two of eight names showed under the comment box).
10. **A sticky side column keeps its top in view** (full edition). When a column holds a growing feed, only the feed scrolls; the
    column never scrolls as one long strip that hides the record's properties above it.
11. **The side column and the main column scroll on their own (owner, 2026-12-05; full edition).** With the side column beside the fields, the page's head and tabs stay; the page's body is as tall as the room under them (`--record-viewport-height` minus `--record-sticky-height`) and the main column (`record-main`) and the side column are each a scroll area with `overscroll-contain`: the wheel over one never moves the other or the page. One column (under 48rem of page) and a landscape screen under 35rem tall keep one page scroll. A document frame (`frame='document'`) does the same from 64rem with its own two columns (rule in the document frame section below). Test: `tests/client/two-column-scroll.test.tsx`.

States to open for any side column or feed, in addition to the list of 2026-11-24 above: a comment of one's own and of
someone else, reached by mouse and by keyboard; the mention list opened from the box at the bottom; a long feed scrolled
up until it loads more; `?comment=` of the last comment and of one several pages up; a comment with only pictures and one
with files; the read-only viewer; each at 1440 normal and expanded, 1024 and 768 with touch, and 390.

## A person picker for one record offers only people who can use the choice (owner decision 2026-11-25)

A box that picks a person to hand or tell something about ONE record must not offer people for whom that is empty or
silent. Ask the record's own route (`GET …/records/:id/mentionOptions`, `…/ownerOptions`), never the type-wide
`options/ownerId` or the directory: the server checks each match in batches (20 at a time, up to 200, stop at 8) with
one rule per purpose in `RecordCommentService` (`mayView` for who is told, `mayOwn` for who may own), and the same rule
refuses a direct call. When it left someone out it says so (`hiddenMatches`; `meta.hiddenMatches` for `UserPicker`) and
the box ends with one muted, unselectable line, even when nobody else matches. Places that already hand the person
access are left alone: approvers join `approverUsers` and assignees `viewerUsers`, so a person picked there sees the
record from then on (approval.md, assignment.md). A new picker for one record states which of the two it is.

## Catalog screens (2026-11-25, `docs/design/catalogs.md`)

- Every catalog uses the same pages in `client/pages/catalogs/`. Switch one on by adding its entry to
  `CATALOG_CONFIGS` (`config.ts`, data only, imported at startup); routes, menu, document links, drawer widths and page
  permission titles follow from it. A catalog's own components (a line table, a summary that reads more) go in
  `CATALOG_PARTS` (`parts.ts`). Do not write a page per catalog. A project of short forms keeps this configuration and
  draws the record and the add box by [short-form.md](short-form.md), "Catalogs and centred boxes".
- **A linked record shows its name only, never its code glued in front** (owner, 2026-11-25: "đừng có ghép mã với tên
  vào mã như thế, khó chịu lắm"). This holds for the picker's value and its options, a field in the drawer, a list
  cell, a filter chip, a price line, the "add several" list, a dialog title, a record drawer's title, the module
  home's recent list and the Ctrl+K palette rows (a number shows only for a record with no name). The code stays searchable and has its
  own column on the record's own list; it is not repeated beside a name anywhere else. One exception, decided
  2026-11-27 (docs/design/accounting-ui.md, "Tài khoản trong ô chọn"): the picker of an account or cost center draws
  its number (131, 3331) in a narrow tabular column left of the name, because accountants call these by number. The
  option's `number` comes apart from `name` (`documents/<type>/options/<field>` and `accounting/options/:kind`); it is
  not glued into `name`. Other catalogs keep the name-only rule.
- **The people of a record stand in one block and nowhere else.** The full edition ends the property column with
  `RecordPeopleGroup` (created by, last edited by, owner, "Được giao"); a short form ends its left column with "Phụ trách",
  "Được giao" and "Người tạo" with the date, by each type's mock (a customer and an item have no "Người tạo"), and who
  edited last is only in Nhật ký. No "Ngày tạo" or "Sửa lần cuối" fact stands outside that block on a detail screen that
  has a Nhật ký tab (a list's column stays).
- **A text box never shows the corner resize grip** and grows with its text (`styles.css` base layer); a disabled button
  inside a framed box must not grey the box. **An expanded drawer's form fills the width beside the side column**: no
  tab, panel or form of an expandable drawer is capped with `max-w-*`, or the expanded drawer shows an empty band. These
  hold on every screen of the application, not only the shared record page (owner, 2026-11-25).
- `CatalogPicker` (`#components/catalog-picker`) picks one record of a catalog: server search through
  `documents/<type>/options/<field>`, a bottom sheet below 640px, `ids=` to name a value the page does not know,
  `unavailable` for choices another line already took.
- A catalog link field uses `LinkPicker` (`client/pages/catalogs/link-picker.tsx`), not `CatalogPicker` directly: where the
  viewer may `create` that catalog (`useDocumentCan`) the list ends with a "Tạo <tên> “<chữ gõ>”" row (`creator` prop,
  a real list item so arrows and Enter reach it). A name-only catalog is made at once; one with another required field
  opens its Add dialog (`quick-create.tsx`, a `FormDialog`) over the form. Owner order 2026-11-25: this is a dialog over
  a dialog or drawer, an exception to overlay.md's "a dialog opens only a confirmation". The dialog sits inside the
  form below in React's tree, so it stops Enter from reaching that form's own handler. List filters never get the row.
- A combobox that draws its own loading and "nothing matches" lines puts them inside `ComboboxEmpty`: without it Base
  UI lets Esc on an empty list close the dialog around the field. A phone trigger drawn as an outline Button needs
  `role='combobox'`, or the theme paints it as a blue action.
- A line table of a form keys its field errors by line position (`lines.<key>.<index>.<field>`): move them with the
  lines on every edit (`movedProblems`, `untouchedProblems` in `form-model.ts`; a record page sets them with
  `replaceErrors`). `PriceLinesEditor` (`price-lines.tsx`) is the pattern: one DOM that is a table from 40rem of its own
  width and blocks below. A `RecordSummaryItem` whose `value` is not plain text also gives `text`.
- `DocumentListPage` takes a `view` (`DocumentListView`) when a list needs its own header, columns, filters, phone
  card or empty states; querying, URL state, paging and row opening stay in the page.
- `DangerDialog` options may be `disabled` and carry content `after` them (the list of places a record is used in).
  `EmptyState variant='filtered'` takes `actionLabel`. `StatTile`'s `value` is any node (a skeleton while counting).
- A switch is named by a `Label htmlFor` its id; a `<label>` wrapped around `Switch` leaves it without a name.

## Form dialogs: direction A, the identity dialog (owner choice 2026-11-24)

The owner found the form dialogs "too plain" and chose direction A of [docs/design/dialogs.md](../../docs/design/dialogs.md)
(mockup `storage/ui-workflow/dialogs/mockup.html`, shots `A-*.png`). It is decided and built for the Users page (phase 1,
2026-11-25); every new or changed dialog follows it, and the other pages (Tổ chức, Vai trò, Đánh số) are replaced in the
order of that doc's "Kế hoạch triển khai". The doc holds the full rules and the six overlay tokens; the essentials:

- **Where a task opens.** Already on a record's drawer or page: edit in place in its tab with `SaveBar`, never a dialog
  over the drawer for that record's own fields. A short task from a list or the bulk bar (quick create, edit up to 8
  fields, pick or move, configure one thing, confirm, danger): a centred dialog. A record with tabs, a form over 8
  fields or with line tables: `RouteDrawer`. A page only for full-screen editors. The row menu's "Sửa thông tin" keeps
  its dialog.
- **Sizes** `sm` 480 (confirm, danger), `md` 600 (edit, pick, move), `lg` 720, `xl` 880; height at most the window less
  64px; header and footer fixed, only the body scrolls.
- **Header has an identity**: a 44px avatar, module or unit icon tile, or an avatar stack (danger: light red tile), a
  small line naming the task ("Sửa người dùng"), the record's name 18px bold; chips (status badge, unit, role, a
  relevant fact) on their own row below. No "·".
- **Body** in titled groups (13px bold title, one muted sentence, a thin rule between groups, no boxes). A group of one
  field has no title. Optional fields say "không bắt buộc" in small muted text on the label line, never `*`. Errors sit
  under the field with how to fix it or who holds the value; a save with errors focuses the first one.
- **Footer**: left a status ("Chưa có thay đổi", "Đã sửa Email" with Hoàn tác, the error count, or what happens next);
  right a text-style Huỷ and one primary button naming the task and count ("Chuyển 3 người", "Tắt tài khoản"), hugging
  its text (min 88px), `Ctrl ↵` / Esc hints only with a mouse. Same background as the body, thin top rule.
- **Danger**: the safer option first and preselected (Tắt before Xoá vĩnh viễn), the concrete consequences for this
  record, a red button naming the action; type-to-confirm only when it cannot be undone and the record has history or
  several are affected.
- **Layer**: scrim darkens only (`--overlay-scrim`, no blur), one soft shadow, open 180ms fade and 8px rise, close at
  once, no motion with reduced motion. **Phone (below 640px)**: a bottom sheet with a grab bar, sticky header and footer,
  footer in two rows (status, then the two buttons sharing the row at 44px), no shortcut hints.

**Alignment ("thụt thò", owner 2026-11-24).** Each misalignment the owner disliked in the first mockup is a rule:

| Seen                                                                        | Rule                                                                                                                                                       |
| --------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------- |
| A boxed "không bắt buộc" made one label taller, so paired inputs misaligned | "không bắt buộc" is small plain text on the label line; it never makes the label taller.                                                                   |
| Of two fields in a row, only one had a hint, so the bottoms were uneven     | Paired fields both have no hint or both exactly one line; a long hint moves into the group's sentence.                                                     |
| Name and chips indented by the avatar width: two left edges                 | Avatar and name share one row, vertically centred; the chip row starts at the body's left edge. Header, body and footer share one edge: 24px (phone 16px). |
| Group title "Hồ sơ" right above the label "Tên"                             | A group of one field has no group title.                                                                                                                   |
| One option tile's name wrapped to two lines beside one-line tiles           | Option names stay on one line; when one would wrap, drop columns (4 to 2).                                                                                 |
| A long sentence beside the from → to chips squeezed into a narrow column    | The from → to chips take one row; the sentence always goes on its own row below.                                                                           |
| Up, down, remove buttons on a phone pushed the name to wrap and cut         | Below 640px a row's secondary buttons fold into one ⋯ button (44px); names and sublines are never cut for buttons.                                         |
| Stacked avatars hid the initials                                            | Stacked 32px avatars overlap at most 6px with a 2px ring of the dialog background.                                                                         |
| A grey Lưu twice as wide as Huỷ                                             | Footer buttons hug their text (min 88px); only on a phone do the two share the row.                                                                        |

The build adds a browser test that opens each dialog at 1440, 1024, 768 and 390 and fails when inputs in one row differ
in top by more than 1px, the chip row, body and footer do not share a left edge, an option name is taller than one
line, or list text is cut; screenshots of clean, dirty and error states with the longest dev names, as in "States to
open" above.

### Overlays: the identity dialog in code (`#components/overlay`)

Never hand-build a dialog's head, groups or footer; compose these. Strings go through `overlay.*` and the page's own keys
(en-US, vi-VN and zh-CN). The Users page is the reference: `client/pages/settings/user-form.tsx` (a route dialog),
`user-admin/password.tsx` and `invite-dialog.tsx` (`FormDialog`), `user-admin/bulk.tsx` (`MoveDialog`, `DangerDialog`).

- `OverlayHeader({ lead, eyebrow, title, description, meta })`. `lead` is `PersonLead` (44px avatar), `TileLead` (icon
  tile), `DangerLead` or `StackLead` (32px avatars, 6px overlap). `eyebrow` names the task, `title` the record, `meta`
  holds the chips on their own row. The dialog's accessible name is eyebrow plus title; `description` is read aloud only.
- `FormSection({ title, description, columns: 1 | 2 })` is one group: the hairline between groups comes from the sibling
  rule in `client/styles.css`, never from a border you add. Two columns apply only from 30rem of dialog width (container
  query), so a narrow dialog stacks them. `FormField({ id, label, optional, hint, error })` writes the label, the
  "không bắt buộc" word (never `*`), `FieldHint` and `FieldError` (role alert, `data-feedback-field-error`) and wires
  `aria-describedby`; mark a changed input with `data-changed='true'` to tint its border.
- `OverlayFooter({ primary: { label, form | onClick, disabled, busy, pendingLabel, destructive }, changed, onUndo,
errorCount, note, cleanText, onCancel, cancelLabel, hideCancel, extra })`. The status line shows, in this priority:
  the error count (with Hoàn tác beside it), saving, the changed fields (with Hoàn tác), the note, "Chưa có thay đổi".
  Give the primary button a label that names the task; Ctrl/⌘ ↵ presses it from any field while it is enabled.
- `FormDialog({ open, onClose, size: 'sm' | 'md' | 'lg' | 'xl', header, footer, children, dirty, busy, role })`: a
  centred dialog (a bottom sheet below 640px). With `dirty`, Esc, the close button and Cancel ask first ("Bỏ thay đổi" or
  "Tiếp tục sửa"); nothing closes while `busy`. `DangerDialog({ title, eyebrow, meta, consequences, options, onConfirm,
Without `children` it draws no body at all (no empty band between head and footer), e.g. the posting confirm with no warnings.
tone, ... })` lists the consequences, preselects the first (safer) option and asks for the typed word only for an option
  with `confirmText`; it is an `alertdialog`. `MoveDialog({ subjects, preview, target, footer, ... })` names the people
  moved, then the target field, then the from → to chips with their sentence on a row below.
- `ConfirmDialog({ title, eyebrow, lead, description, children, confirmLabel, tone: 'danger' | 'neutral', informational,
extra, ... })` is the one-step question and replaces `AlertDialog` and the old `ConfirmAction` body (`ConfirmAction`
  in `settings/shared.tsx` is now a thin wrapper over it). `informational` is a message or a picker with one "Đóng"
  button (the Excel type picker, the invitation link, the dispatch list). Never build a dialog from the raw `Dialog` or
  `AlertDialog` primitives in a page: use `FormDialog`, `ConfirmDialog`, `DangerDialog`, `MoveDialog` or `RouteDialog`.
- The danger button is solid red from the `--destructive-solid` / `--destructive-solid-foreground` tokens (white text in
  both modes; `--destructive` itself is the light red used for text and borders and reads as a disabled button under a
  light label in dark mode). `DangerDialog` shows its options as visible radios; the radio always shows the option the
  primary button names (a choice that disappears falls back to the first, safe one).
- A route dialog (`RouteDialog` in `client/components/route-overlay.tsx`) takes the same frame when it is given `header`,
  `size` or `status` (an `OverlayFooter` props object). To avoid a frame jump while its page loads, list the route name in
  `client/components/overlay/identity-routes.ts` (`identityDialogSizeOf`). The close guard stays the navigation guard of
  the route, relabelled "Bỏ thay đổi" / "Tiếp tục sửa".
- A dirty form computes `changed` from the saved values, never from "has the user typed"; Hoàn tác resets the draft.
- Tests: `tests/client/overlay-dialogs.test.tsx` (footer states, Hoàn tác, Ctrl ↵, Esc, danger, move) and
  `tests/playwright/identity-dialogs.test.ts` (the alignment table above at 1440/1024/768/390; run it with `APP_URL`,
  `E2E_EMAIL`, `E2E_PASSWORD`, optionally `SHOTS_DIR` and `SCHEME=dark`). Dialogs that need data the dev database does
  not have (a failed notification delivery, a work step, a delegation, a record with an owner) are covered by the
  vitest page tests only, not by the browser alignment test.
- `DangerDialog`'s footer `note` (what cannot be undone) shows only while an option marked `destructive` is chosen; an
  option can carry its own `note`. A safe option (disable) must not warn about permanent deletion (2026-11-25).
- Browser check of the rest of the dialogs (2026-11-25, `storage/ui-workflow/dialogs-a/rest/`): opened and checked were the
  invite dialog and its row actions, Đặt uỷ quyền hộ, Vai trò mới, Gán vai trò, the profile's Thu hồi phiên and the
  notification type's Gửi thử cho tôi. The dev database has no document type, so the Excel picker, the numbering and
  process dialogs, work steps, the approval decision and dispatch have no button to open them there.

## Three colour layers and the identity components (2026-11-21)

`docs/design/visual-language.md` adds an identity layer on purpose; DESIGN.md (top note) still governs the action
layer. Pick a colour by its layer, never invent one:

- **Action**: `--primary`/`--ring`, buttons, links, focus, the selected or pressed thing. Nothing else colours a
  button or a link.
- **Status**: `--status-*` through `StatusBadge`, always a pill with text (the section above) and a 6 px dot of its colour before the text (2026-12-06, record-layout rule 21).
- **Identity**: `--tone-<name>` with `-surface`, `-foreground`, `-border`, for blue, cyan, teal, green, lime, amber,
  orange, rose, magenta, violet and the neutral slate (`--tone-mix` 14% light, 22% dark). Tailwind classes such as
  `bg-tone-teal-surface text-tone-teal-foreground`; the typed list, `toneOf(id)` (stable hash, never slate) and the
  spelled-out `TONE_CLASSES` are in `#components/tone`. Never build a tone class from a template string. Shapes keep
  the layers apart: identity is a square tile, a round avatar or a small-cornered chip, never a pill.
  `tests/client/tone-palette.test.ts` holds every tone at 6:1; `--chart-1..5` are blue, amber, teal, rose, violet and
  `--audit-*` are aliases (data cyan, export magenta, security violet, administration lime).

Components, in `client/components/`:

- `IconTile` (`#components/icon-tile`): 24 in a row or block title, 32 in a stat tile, 40 in a page header, 48 in an
  empty state; `variant='strong'` for at most one thing per screen.
- `PersonAvatar` and `AvatarStack` (`#components/person-avatar`): photo or Vietnamese initials (`initialsOf`: the first
  letters of the last two words, the same at every size), tone hashed from the user id; `decorative` when the name is
  written beside it; a stack shows four then "+N".
- `ToneChip` and `ToneChipList` (`#components/tone-chip`): a unit, role or scope; a table cell shows the first chip and
  "+N", which opens all of them on hover, tap or Enter (`OverflowPopover`).
- `StatTile` and `StatStrip` (`#components/stat-tile`): only on a summary page (Home, the System settings home), three
  or four figures. A working page (settings, a list to work through) has none (2026-11-22, docs/design/table.md "Số
  liệu trên trang danh sách"): a figure that is a thing's state goes on that thing's row, a figure people filter by
  becomes a field of the advanced filter (presets were dropped on 2026-11-22), anything else is dropped. No "N items" total, no banner in their place.
- `PageHeader` gained `icon`/`tone` and `primaryAction` (an icon button of 44px named by its label on a phone); without
  them it is unchanged. Its `stats` prop was removed on 2026-11-22; a summary page lays out its own `StatStrip`.
- `EmptyState` (`#components/empty-state`): tile, title, one sentence, one action; `variant='filtered'` names the
  filter and offers "Clear filters". Its create action must not repeat the header's (ui-guidelines L7); a page wiring
  it in step 4 decides which of the two shows it, and the default list states S2/S3 stay until that page is redone.

Steps 3 to 5 of the doc are done: step 3 is visual redo A1 and A2 (2026-11-21); step 4 the redone Users, Permissions
and Organization pages ([users-permissions.md](users-permissions.md), "Client pages"); step 5 the stored `tone`
columns, `orgUnits.tone` (migration 202611212000) and `erpRoleProfiles.tone` (202611212100), see
[organization.md](organization.md). Visual redo A1 (`storage/ui-workflow/visual-redo-a1/design.md`) added:

- Module tones beside the route: wrap an application route's `navigation` in `withTone({ ..., tone })` from
  `#lib/module-tone`; a plugin route's tone goes in `PLUGIN_MODULE_TONES` by route id, a page without navigation in
  `SHELL_PAGE_TONES`. Read a tone with `declaredTone(route)` or `routeTone(route)` (slate fallback). Keep a settings
  module's tone equal to its `SETTINGS_MODULE_TONES` entry; `tests/client/module-tones.test.ts` checks both.
- `toneVariables(tone)` in `#components/tone`: the `--tone-current*` CSS variables, for a rule in `styles.css` that
  tints by data attribute (the rail's active cell) instead of a class per tone.
- The System settings page (`settings-home.tsx`) is a search box over every setting and four blocks of short rows
  (owner, 2026-12-11: no big cards, no counts, no chevron per row); see
  [shell.md](shell.md#system-settings-the-column-and-the-page-owner-2026-12-12-docsdesigncai-dat-gonmd-mục-1).
- Home (`client/pages/home/dashboard.tsx`): linked `StatTile`s (unread, to do, and users and units for a viewer who
  may read them) and recent pages and documents, read from `useCommandPalette().pages` and `.recent`.
- The inbox (`client/extensions/nocobase-inbox/`, [inbox.md](inbox.md)) takes `icon` and `tone` for its header and empty states. A row's
  title wraps to two lines (`line-clamp-2`), never truncates a document number on a phone; the page header's search takes
  its own row on a phone so it is never overlapped by the buttons beside it.

Visual redo A2 (2026-11-21, `storage/ui-workflow/visual-redo-a2/design.md`) added:

- `CellStack`, `PersonCell`, `TileCell` in `#components/data-table` (`cells.tsx`): a two-line cell, an avatar cell and
  an icon-tile cell. Use them for a name with a second line rather than restyling a cell per page.
- `DataTable` props `emptyState` and `noResultsState`: put an `EmptyState` (filtered variant for no results) there;
  without them the table keeps its grey line.
- `SettingsModulePage` takes its header tone from the route name in `client/pages/settings/module-tones.ts`
  (`SETTINGS_MODULE_TONES`) and its icon from the module's `navigation`; add a module there rather than passing a tone
  per page. It also accepts `icon`, `tone` and `primaryAction` overrides.
- `unitToneOf(unitId, parentOf?, storedTone?)` in `#components/unit-tone`: a unit's chip tone is its top-level unit's
  tone, walking up with `parentOf`; that unit's stored tone (`orgUnits.tone`, read through `storedTone`) wins, else
  its id is hashed. Without `parentOf` (the tree cannot be read) the unit's own id is used. The audit trail's
  `useUnitTone()` reads `org/units` only with `settings:org.units` read.
- `AuthPage` (`client/pages/auth/shared.tsx`) shows a mark above the heading through the new `mark` slot of
  `AuthSplitLayout`: the application's initial on primary by default, or `icon`/`tone` for a task page.

## A list control that sets the sort must not also set the page (2026-11-25)

`useTableUrlState.onSortingChange` already drops `page` from the address. A toolbar control that calls
`table.setSorting(...)` and then `table.setPageIndex(0)` makes two address writes in one tick, and the second one is built
from the old query, so the sort is lost (the catalogs' sort choice did exactly this; `tests/client/catalog-owner-list.test.tsx`
catches it). Set the sort only.

## Owner's review of 2026-11-25 (second session): catalog tables at 1024/768 and switches on touch

Three defects seen when the catalogs were checked in the browser. Each is now a rule, and its states must be opened
before a change to it is called done.

1. **No column overlaps another, at any width.** A catalog table with many columns (Mặt hàng at 1024) cut headers to
   "Giá bá…", "Trạng t…" and the "Đang dùng" chip was drawn under "Người phụ trách". Rule: a column that cannot fit is
   left out, not squeezed. `DataTable` columns take `meta.autoHide` (a number: lower stays longer; none means never
   left out), `meta.fitWidth` (room the column needs, default 140) and `meta.minWidth` (the floor it is squeezed to,
   so a chip or a header is never cut). While the table's place is too narrow, `columnsLeftOut`
   (`column-settings.ts`) drops the columns with the highest `autoHide` first and never a column without one; the
   rule stops as soon as one does not fit, so a more important column is never missing while a less important one
   shows. It applies only until the person chooses columns in "Cấu hình cột" (saved `hidden` replaces it); the dialog
   shows the left-out columns unticked and ticking one turns the rule off for that table. Catalog lists
   (`client/pages/catalogs/list-page.tsx`) keep Mã, Tên, Trạng thái, Người phụ trách and the type's `keep: true`
   column (`CatalogColumn.keep`: Giá bán chuẩn, Điện thoại), the other columns of `config.columns` leave last-first
   and "Cập nhật" leaves before all of them. Do not patch one page's widths; change `autoHide` in its config.
   States to open: every catalog list at 1440, 1024, 768 (and 390 cards), with the sidebar open and collapsed; no
   horizontal scroll at 1024 and 768; no cut header and no chip under another column; "Cấu hình cột" lists the
   left-out columns unticked and ticking one shows it.
2. **A table that fits its place does not scroll inside itself.** Customer at 768 scrolled 844px in 647px and pushed
   "Người phụ trách" off screen. It follows from rule 1: the kept columns plus the reserved cells (checkbox, actions,
   gear: 100px) are what must fit, and `fitColumns` squeezes the rest down to each column's `minWidth`.
3. **A switch is touchable.** The shadcn `Switch` is 32 by 18px and is not edited. Use `#components/touch-switch`
   (`TouchSwitch`): the row is a `<label>` for the switch, so a tap on the text or the space beside it toggles, the
   switch's hit area grows to 44px high under `pointer-coarse`, and the row is at least 44px. Catalog form switches
   (Tạm khoá giao dịch, Phải là số nguyên, Thêm tiếp) all use it. States to open: each of those switches on a touch
   screen (390 and 768 with touch): tap the text, tap beside the switch, tap just above and below it; measure the
   row (at least 44px).

### Second round, same day: width estimates and the name column

4. **Do not hide columns that fit.** The first rule dropped Đơn vị tính, Loại and Hạn mức at 1440 with the sidebar open
   (a 1094px place) although they fit before. Cause: a flat 140px estimate per column and 100px reserved. `fitWidth`
   is the column's real width by kind (list-page `fitOf`: code 96, status chip 112, amount 110, phone 120, catalog
   chip 120, choice 100, owner 160, "Cập nhật" 130), and 80px is reserved for the checkbox, actions and gear. A
   test (`tests/client/table-fit-and-touch-switch.test.tsx`) holds Mặt hàng and Khách hàng at 1094px with every
   column but "Cập nhật". When a column changes, change its `fitWidth` too. States to open: 1440 sidebar open and
   collapsed; only "Cập nhật" is missing, nothing else, no horizontal scroll.
5. **The name column is squeezed last and may wrap.** At 768 (a 647px place) Khách hàng cut the name
   ("Nguyễn Văn B...") and "Người phụ trách". `fitColumns` now fills up water-level style: a column with a higher
   `minWidth` (the name, 150; the owner, 140) keeps it while the others shrink to theirs; `meta.wrap` lets the name
   and the owner's name take two lines (`line-clamp-2`) instead of one cut line. States to open: Khách hàng at 768
   with a long company name and a long contact name; both read in two lines, the headers are not cut, no
   horizontal scroll.

### Third round, same day: column widths are measured, not estimated

6. **A column's width is measured in the browser, never estimated.** Rounds one and two guessed widths (`fitWidth`
   by kind, a flat 80px reserved) and a browser check still found cut headers, a name that never wrapped and a table
   15px wider than its place at 768. `DataTable` now measures: in the layout phase of the first render it draws every
   column, sets the table to `width: max-content`, reads each header's width (its natural width, including the sort
   mark) and each column's natural width, and keeps them (`naturals`, only raised). `columnsLeftOut` decides with
   those numbers and the measured width of the checkbox and actions cells; only a document without layout (the
   jsdom tests) falls back to the declared `fitWidth`. A column that cannot squeeze is never narrower than its natural
   width; a `wrap` column is never narrower than `minWidth` or its heading. So a heading is never cut ("…") and a
   table the person did not arrange never scrolls. Do not copy measured widths into a test or a config; a test
   that asserts pixel widths from a browser belongs in the Playwright check, not in vitest.
7. **A cell that clamps its lines must also set `whitespace-normal`.** Table cells are `whitespace-nowrap`, which the
   `line-clamp-2` span inherited, so the name never wrapped. `CellStack wrap` and the name and owner spans now carry
   `whitespace-normal`; use it on any text meant to wrap inside a cell.
8. **The owner is an avatar in a compact place.** Under 720px (`isCompactPlace`, `COMPACT_PLACE`) a column with
   `meta.compact` draws its short form: the owner column shows the avatar alone (name as its title and accessible
   name) under the heading "Phụ trách" (`catalogs.common.ownerShort`, vi/en/zh). Cells and headings read the table's
   width with `useTablePlace()`. The kept column (`keep`, `autoHide: -1`) is the last optional column to leave, but
   it does leave: Điện thoại is dropped at 768 when Mã, Tên, Trạng thái and Phụ trách leave no room for it.
   States to open (measured by script, not by eye): Mặt hàng and Khách hàng at 1440 with the sidebar open and
   collapsed, 1024 and 768: scrollWidth equals clientWidth, no heading and no cell cut (`scrollWidth >
clientWidth`), no cell overlapping the next, the name wraps to two lines when it is long.

## Owner's review of 2026-11-27: the accounting and purchasing menus, pages that cannot be used, cut headings

Four defects the owner rejected in Kế toán and Mua hàng. Each is a rule for every module, present and future.

1. **A business module's menu draws its groups as headed sections, like Kho and Bán hàng.** Kế toán and Mua hàng drew
   them as collapsible sub-menus with arrows, indented items and wrapped names, because `BUSINESS_MODULES`
   (`client/lib/navigation-transform.ts`) was a hand-written list of two. It is now read from `CATALOG_MODULES`, so a
   module added in `client/pages/catalogs/modules.ts` is drawn the same way with nothing to remember. A module that is
   not a catalog module (it has its own pages) must be added to the same list on purpose. Test:
   `tests/client/business-module-menu.test.ts`.
2. **A page that cannot enter its main part stays off the menu.** A catalog whose substance is a child table (the lines
   of a tax template, the terms of a payment terms template, the account row of a mode of payment) is useless until the
   form has the line editor: the owner opened them and found nothing to fill. Such a config carries `pending: 'U2'` in
   `CATALOG_CONFIGS` with a comment naming what it waits for. A pending catalog has no route, no menu entry, no home
   card and no document link (`CATALOG_PLACES` and `routes.ts` skip it); the API and the data stay. A group left with
   no entry is not drawn. Remove the flag in the build group that ships the editor (U2 for these five). Before
   switching any catalog on, open its Add form and check the record's main part can be filled.
3. **Every catalog of a module that exists in the server has a config.** The three accounting catalogs of B2 (Tài
   khoản, Trung tâm chi phí, Năm tài chính) were built on the server and had no `CATALOG_CONFIGS` entry, so no route
   and no menu entry: a catalog with a server type and no config is invisible. Done as lists first; the tree form is
   U1.
4. **A column heading is never cut while the table has room.** Rejected: "Trạng t…" and "Cập n…" with a wide empty
   strip at the right (Mẫu thuế bán hàng at 1440). Cause, found in the browser with the web font held back for three
   seconds: the table measures its columns once the rows show, and that can happen while the page still draws in the
   fallback font; the columns are then measured too narrow (Trạng thái 98px, needed 101px) and kept after the Inter
   web font arrives. `DataTable` now includes a font epoch (`useFontEpoch`, `viewport.ts`, bumped by the document's
   `loadingdone`) in its measurement key, so it measures again when a font finishes loading. Anything else that
   measures text in the browser (a column, a chip row, a clamp) must also re-measure after fonts load. Test:
   `tests/playwright/table-heading-font.test.ts` (holds the font back, then checks no heading is cut) and
   `tests/client/data-table-fonts.test.tsx`.

**States to open before reporting UI as done, added 2026-11-27:**

- Every menu of every module (Kế toán, Mua hàng, Kho, Bán hàng): groups are headed sections, no arrows, nothing
  collapses, no name wraps at 1440, 1024, 768 and, in the sheet, 390 with touch.
- Every item a menu offers is opened, and its Add form is opened: if the record's main part cannot be entered, the item
  is not on the menu.
- A list with the web font slowed (hold `*.woff2` for three seconds in Playwright) and with it cached: no heading cut,
  and a table with few columns does not stop short of its place without a reason.
- Every UI task is opened in a real browser at 1440, 1024, 768 and 390 (touch) before it is reported done; passing
  vitest is not the check.

## Owner's review of 2026-11-28: trees are drawn by `DataTable`, Cây and Bảng look alike, wide screens

1. **A tree is a table: `DataTable` draws it (owner: "cây thì bản chất nó cũng là dạng bảng mà").** Never hand-draw a
   grid for hierarchical data. Pass `tree` to `DataTable` (`client/components/data-table/tree-mode.tsx`): the rows are
   flattened levels with `aria-level`/`aria-expanded` (`role="treegrid"`), the `tree.column` cell carries the indent and
   the open/close toggle, children are read per level with skeleton rows while they load, keyboard arrows move between
   rows (`tree-focus.ts`). The catalog trees (`client/pages/catalogs/tree/catalog-tree.tsx`) are the model; the filter is
   the table's own "Lọc" (`conditions`), the toolbar holds no filter control of its own. Tests:
   `tests/client/data-table-tree.test.tsx`, `tests/client/catalog-tree-page.test.tsx`.
2. **Cây and Bảng differ only in how the rows are arranged.** Same toolbar (search, Lọc and the Cây|Bảng switch at the
   same x and y), same column heading style, row height, borders, ⋮ menu and gear. A switch that makes anything jump is a
   defect. Open the same page in both views at 1440, 1024, 768, 390 and compare. Known, deliberate differences: Bảng
   alone has the checkbox column, Sort, Excel, and the parent and owner columns; Cây has a fixed order.
3. **"Mở hết" and "Gập hết" are icon-only buttons on the toolbar, right after the Cây|Bảng switch** (outline, the same
   height as the buttons beside them, tooltip and `aria-label` from `dataTable.tree.*`, 44px on touch), visible only in
   Cây; in Bảng that place is the Sort box. They were first put in the name column's heading and then here
   (owner, 2026-11-28: "trông như nút sắp xếp và dấu ✕"); see rule 10 below.
4. **Spare width goes to the columns, not to the filler cell**; see `docs/design/table.md` ("Bề rộng dư"). A wide
   screen (1850px) must not show a wide empty strip beside a cut heading.
   A table of two or three columns has every column at its cap and still has room: `growColumns(…, overflow)` shares
   the rest past the caps, in proportion, so the filler keeps only odd pixels. The filler check (under 400px) in
   `table-wide-headings.test.ts` applies to every table; never loosen it by column count.
5. **A heading is measured for every column, sortable or not.** Only sortable headings (`data-table-sort`) were
   measured, so a plain column (a tree's Số hiệu) was squeezed below its heading. Every heading is wrapped in
   `data-table-sort` or `data-table-heading` and counted in the column's floor.
6. **A press on a column edge that does not move saves nothing.** The resize handle saved the cell's current width on
   every pointer-up, so one click near an edge stored the stretched width of that moment as the person's own, and the
   column kept it for good (Số hiệu 64px with its heading cut; Tên 709px past the place). `onResizeEnd` now fires only
   after a drag.
7. **The font race has two doors.** `loadingdone` is missed when the font arrives before the table subscribes, so
   `useFontEpoch` also bumps once on `document.fonts.ready`; and a table that finds a heading cut after measuring
   (`stale`, at most twice) measures again. Tests: `tests/client/data-table-fonts.test.tsx` and
   `tests/playwright/table-wide-headings.test.ts` (1850, 1440, 1024, 768; cold and after reload; filler under 400px; the
   press-without-drag case).

8. **A tree puts the number in the tree column, never in a column of its own** (owner, 2026-11-28: an empty "Số hiệu"
   column 250px wide, with the indent of the tree in the next one). The first column is the tree column: arrow, indent by
   level, then the number (muted) and the name, "▸ 111 Tiền mặt"; a node without a number shows only its name. The
   number is `tree.number`, or the code when the catalog shows one. Bảng keeps Số hiệu and Tên as columns. ERPNext draws
   its chart of accounts the same way ("111 - Tiền mặt").
9. **The header bar is one piece.** The filler cell carries its own `data-slot`, which hid it from the header rule, so
   the bar broke into pieces beside the gear and the gear cell looked like a different-coloured block in the dark. Every
   cell of a header row, the filler too, takes the header's token (`--muted`). A cell with an opaque ground of its own
   (a pinned one) must follow every tint of its row (hover, selected, `data-fresh`, the keyboard's focus), or the tint
   stops short of the row actions.
10. **No action inside a column heading that looks like a sort or close mark.** A heading holds its text, its sort arrow
    and the resize edge; an action button beside "Tên" was read as sorting and as ✕. Put it on the toolbar.
11. **Every screen is checked on the dark ground too.** Set the system scheme to dark (Playwright `colorScheme`) and look
    at the same states: borders, tinted rows, the header bar, arrows and chips are the first to break there.
12. **Cây and Bảng share one address for the search text and the filter** (`q`, `filter`): the switch keeps both. A tree
    answers Home and End like ↑ and ↓ (first and last row). A catalog flagged `noOwner` (every accounting set-up catalog,
    owner 2026-11-28) has no owner column, filter, bulk change or side block.

**States to open, added 2026-11-28:** every tree catalog in Cây and Bảng at 1440, 1024, 768, 390 (touch); open all,
close all, search, Lọc, ⋮ menu, Thêm con; one list at 1850px, loaded cold and after a reload; a click on a column edge
followed by a reload (the width must not change); **every one of these on the dark ground as well as the light**.

## Owner's review of 2026-11-28 (U2): fixed choices, line tables, fields that follow other fields

Each item is a defect the owner rejected; none may ship again. The code is `client/pages/catalogs/inputs.tsx`
(`ChoiceField`), `choice-rules.ts`, `lines-editor.tsx`, `line-specs.tsx`, `conditions.ts`, `line-checks.ts`.

1. **Danh sách mở ngay dưới ô, thẳng mép trái, không bao giờ đè lên ô** (chủ, 24/12/2026, cả app). `SelectContent`
   đã mặc định `alignItemWithTrigger={false}`; đừng bật lại. Danh sách được phép rộng hơn ô, không được cắt tên.
2. **Joined buttons only for two or three short labels (up to 14 characters each, 28 in all), and never cut.**
   `Segments` measures itself; if the buttons do not fit the room they hand over to a select. A table cell never gets
   joined buttons (`compact`). A label too long for the buttons is a select, whatever the number of values.
3. **Yes/No is a switch, never a select or two buttons.** A field with the values `yes/no` or `true/false` is
   `TouchSwitch` with the answer written beside it ("Có/Không").
4. **Ô nào phải có ô tìm** (chủ, 24/12/2026): danh sách lấy từ bản ghi (thiết bị, trạm, kho, người, vai trò, định
   mức, lô, đơn vị của mặt hàng, mẫu in…) thì LUÔN có, dù mới vài dòng; danh sách giá trị cố định thì trên 8
   (`SELECT_UP_TO`, `#lib/choice-limit`). Cố định và ngắn giữ `Select`. Danh sách đã nạp sẵn dùng `ChoiceCombobox`
   (`#components/choice-combobox`: tìm không dấu, dòng phụ `note`, số bên phải `side`); danh mục tìm trên máy chủ dùng
   `CatalogPicker`. Không viết thêm ô chọn khác.
5. **An empty select says what to do ("Chọn…"), it is never a blank box.**
6. **A field that follows another field is data, not code in a form.** `depends`, `mandatory`, `readOnlyWhen` and
   `lineRules` in `config.ts` (`Rule` of `conditions.ts`) hold ERPNext's `depends_on`, `mandatory_depends_on` and
   `read_only_depends_on`; the form, the card, the table cell and the check before saving all read them, and the
   server checks again (the server decides). A hidden field is never required and never sent as an error. The unit
   beside a number follows another field's value (`units`, `UnitRule`).
7. **A line table is `LinesEditor` with a `LinesSpec`, never a hand-drawn table per catalog.** Wide: a table of the main
   cells; the other fields of the line open in the line's panel (a button at the end of the row, or "Mở chi tiết dòng" in its menu; never a strip under the row, [line-details.md](line-details.md)); narrow (under `tableFrom`, measured, not
   guessed): a card per line with the same fields. The ⋮ menu has open details, insert above, duplicate, move up and
   down, remove. A one-field table is `single`: no heading when it repeats the label. A heading never wraps to two lines
   (U3 supersedes the earlier "may wrap"): `LineCell.need` (rem) says how wide a cell must be, the table keeps the cells
   that fit the measured width and moves the highest `drop` first into the line's details.
8. **A cell the server takes from another record is taken at once.** Choosing a term fills the row (`fetchOnPick`), and
   the server keeps it as `fetch_if_empty` does: the description and mode of payment follow the term, the share and the
   days the person changed stay.
9. **A yes/no cell the person never touched is sent as no, not as nothing.** The server gives a field its default when
   the client sends `null` for it on a new record or line (it was a 500, "NOT NULL constraint failed").
10. **A table of a record that is only shown has the columns that tell one record from another, and no horizontal
    scroll at 1440 and 1024.** The accounts table: Số hiệu, Tên, Tài khoản cha, Loại gốc, Loại tài khoản, Là nhóm, Tiền
    tệ; the rest start hidden and can be switched on (`hidden`, `hideStatus`). Columns the person saved (`me/tableSettings`)
    override these defaults. A yes/no column reads Có/Không, never `true`/`false`.
11. **One name for one thing.** "Trung tâm chi phí" everywhere, not "Bộ phận" on a tax row.

**States to open when checking a catalog with a line table or fixed choices** (every one, at 1440, 1024, 768 and 390
with touch): the list; the create form; add two lines; change a line, remove a line; change the value that hides or shows
a field (the type of due date, a discount, the type of charge, "Không áp dụng"); open every select and combobox and look
where it opens and whether a label is cut; save a broken record (no row, shares not 100, a row that refers to a later row,
a repeated name) and read the errors, at the cell and at the table; save a good record and reopen it; edit a sample record,
save, and put it back.

## Owner's review of 2026-11-28 (U3): one-row tables, inherited text, long cells (`docs/design/accounting-ui.md` U3)

1. **A child table that can hold one row is drawn as plain fields.** `LinesSpec.single: true` (accounts, credit limits,
   item and item-group defaults): the cells are the form's own fields, stored in the child table; the server keeps one
   row per company. Never a table with an add-line button for it.
2. **An empty cell says where its value comes from.** "Thừa hưởng từ nhóm X: 5111 Doanh thu" or "Thừa hưởng từ công ty: …"
   in muted text, from `GET /api/accounting/inherited` (`useInheritedHints`). The hint is read only; it is never saved.
   Cells that exist only when the company or settings ask for them (`accounts.advanceAccount`,
   `creditLimits.overdueBillingThreshold`) stay out until the server answers.
3. **A chosen value is never cut.** In a table cell the picker wraps the name (`break-words`, `h-auto`); an empty cell
   reads "Chọn…", never the long field label. A date cell reads "Chọn ngày".
4. **One word per field in a placeholder.** A combobox's trigger, search box and empty text use the field's own label
   (`{{field}}`), so "Loại tài khoản" never asks for "loại gốc".
5. **A saved line is a summary, an unsaved one is open.** `LinesSpec.collapse` makes a saved card one line plus its
   `main` cells as words; its "Sửa dòng" button opens the panel with every cell as input (the old "Mở đủ ô" tier is gone, 2026-12-05).
   Cards with problems and new lines show their inputs on the card.
6. **A link column is text, number first, never a chip** ("112 Tiền gửi ngân hàng"). The shared renderer in `list-page.tsx`
   does it; `CatalogLabel.number` carries the number of an account or cost centre. There is no `chip` config any more.
7. **A field whose target depends on another field is a dynamic link** (`dynamicLink {typeField, targets}`, options at
   `GET /api/documents/:type/options/:field/linked`); changing the type clears the value.

States to open for U3: each of customer, customer group, supplier, supplier group, item, item group, bank account at four
widths: hint visible, type a value, save, clear, save a bad value; add a tax row, break the net range, remove the row.

## Accounting settings forms (U4, 2026-11-28; redone 2026-11-28, "Settings forms and the linked-record field" below)

The Kế toán tabs are one form each on the framework's `layout='form'` (label left, control right in a 26rem column, groups as
cards with a tone-coloured icon tile, a save bar that says what changed and never covers the last row). The rules that
still stand from the first build, restated for the new rows:

- A tab keeps a draft and shows the `SaveBar` only when the draft differs from the saved record (`useAccountingForm`, `FormFrame`); leaving with unsaved changes asks through the three-button question.
- An account field takes leaf accounts only, filtered by root and use as ERPNext's `setup_queries` (`FILTERS` in `company.tsx`), and shows "số hiệu tên". A cleared one shows "Chọn…".
- **An empty field says why.** An account or catalog row that is empty and has no choice in the catalog (`useHasChoices`) carries an amber note with a link to the catalog that would fill it. A row that is empty but has choices says nothing.
- A server refusal shows at the row it names, as in item 5 below; a refusal's words come from `accounting.refusals.<reason>` before the generic text.
- A switch row keeps its Có/Không label at least 44px wide. A reader sees "Có"/"Không" and the chosen option as text (`readOnly` of `SwitchSettingRow`/`ChoiceSettingRow`), never a disabled control.
- The tax choice is one `ChoiceSettingRow` that writes two flags; the ageing limits are number boxes with "+ Mốc", × inside each box, and preview chips of the ranges they make, and still save the old comma text. A limit that does not grow is told on its row after the box is left, and the save sends nothing.
- Anything that cannot be undone (reopening a closed period, loading a chart over an existing one) is confirmed in an `AlertDialog` that names the numbers it will change; its default action is the cancel.
- A list of codes from the server is shown through the same labels as the pickers, never as the raw key.

**Rows are findable, not explained (remove-7 F137, 2026-11-30).** The two accounting settings tabs have no "Giải thích" button, no progress counter ("4/4", "thiếu N") beside a group, no suggestion button for an empty account and no search box in the page head: ERPNext's `company.json` and `accounts_settings.json` have none. The catalogue's ids are the rows' `name`s; it is still registered with `registerSettingsIndex` and feeds the "Cài đặt" group of Ctrl K (`command-palette.tsx`); a module appears in the palette's pages once, at its first tab, so a setting is offered when its path lies in the folder of a page the viewer may open. Ask whether a locale key exists with `keyExists(t)`, never `i18n.exists` (the default namespace is not the application's).

## Accounting documents (U5, 2026-11-28, `docs/design/accounting-ui.md` sections 4 and 7.1)

- A document of the accounting module reuses the catalog form instead of writing its own: its fields are a `CatalogConfig`-shaped constant (`client/pages/accounting/journal/config.ts`, never added to `CATALOG_CONFIGS`, so no catalog route, home card or picker follows), drawn by `CatalogFields` once per group over one draft, with `LinesEditor` between them. The rules that show, require or lock a field are data (`depends`, `mandatory`, `readOnlyWhen`, `lineRules`), not `if`s in the screen.
- The frame is `client/components/accounting-document/`: `LedgerTab` ("Bút toán": the preview while a draft, the posted entries after, a reversal dimmed, the wait for a large document's background posting), `PostingConfirmDialog` ("Ghi sổ <số>?" with the server's cautions, which never block), `PostingStatusBadge`. A new accounting document type uses these, not copies.
- A draft whose posting the server refuses (unbalanced, a party missing) answers the preview with the rule's error, not entries: the tab shows its reason and line as "Chưa ghi sổ được vì", never "Không tải được".
- `ApprovalSubmitActions` with a `gate` keeps the "Xác nhận" button while a rule blocks the step; pressing it sends the step as it is and the refusal lands at the cell its `metadata.location` names (`fieldErrorsOf` rebuilds the path `lines.<line>.<row-1>.<field>`), and the page moves to the tab that holds it. Without a gate a blocked step shows no button, as before. The question "Ghi sổ?" is asked only when the step is allowed.
- Total debit, total credit and the difference are always on screen under the lines; the server's refusal of the balance (`difference`) shows under them in red.
- A saved line holds both amounts, the unused side as 0; the form shows that side empty (`withoutZeroSides`, applied to the stored draft and the edited one so a line is never "changed" by it). A read-only line table shows a dash, not 0.
- A row of fields that every rule hides leaves no gap (`CatalogFields`), so a hidden pair such as the write-off fields does not leave a blank band.
- The generic document list shows a choice by its option title, never its key, and gives the number, status, amount and date columns room to show whole (`fit` in `document-list.tsx`); the generic card does the same.
- A request that changes data sends the operation key the submission provider makes (`timestamp.uuid`); a bare UUID is refused with `INVALID_OPERATION_KEY`. A button that creates something (Đảo bút toán) goes through `useSubmission`, like Lưu.
- The module's documents sit first in its menu under "Chứng từ", above the catalogs, and first on its home page.

## Owner's review of 2026-11-28 (UI fixes after U5)

Each item is a defect found in screenshots; none may ship again.

1. **A chosen value is never cut, in any picker.** `CatalogPicker`'s closed field grows (`h-auto`, `break-words`) instead of
   ending in "…", in a form of two columns at 1440 as well as in a table cell. "511 Doanh thu bán hàng và cung cấp dịc…"
   was cut. Fix a cut value in the shared component, never on one page. The × that clears a value stands inside the box and the number lines up with the first line of the name, so
   a long name wraps under itself and never pushes the number between lines.
2. **No button with only an icon and no context.** An icon-only button is allowed only where its meaning is plain from
   the place it stands (the ⋮ of a row, × next to a field it clears, with `aria-label`). A block of the record's side
   column that holds icon buttons alone, with no heading, is not allowed: every action there shows its name, the block has
   its heading ("Thao tác nhanh"), and a block with nothing of its own to offer is left out. A tooltip does not count as a
   label: it never shows on touch.
3. **An error of a file names the row, what the file says, and why it fails.** "“111 Tiền mặt”: cột tài khoản cha ghi
   "99 Không có", nhưng tệp không có tài khoản nào có số hiệu và tên đó", never a key as the server builds it
   ("99 - Không có"). A row whose parent is missing is listed once; its children are not repeated.
4. **The sample data gives the company a real name.** `seed-accounting` replaces an empty name or the default "Công ty"
   with a made-up one; a name a person set stays.

**States to open for this section:** every accounting form and catalog form that has an account or catalog picker with a
long name chosen, at 1440, 1024, 768 and 390; a record drawer's side column with and without quick actions; the cards of every
accounting list at 390 (no raw key, no raw date); the chart preview with a broken parent.

## Settings forms and the linked-record field (accounting settings redo, 2026-11-28, `docs/design/accounting-ui.md` "Làm lại")

Sessions A and B. The kit is `client/components/settings-form/` (import `#components/settings-form`); the page frame is
`SettingsModulePage layout='form'`.

1. **A settings page made of a form uses `layout='form'`.** The header, the tab row and the content share one column,
   `mx-auto max-w-[70rem]`, which is also the container (`@container/settings`) every row measures: widths are asked of the
   frame (`@[640px]/settings:`, `@[960px]/settings:`), never of the screen. `full`, the default, is unchanged. A tab never
   names the page: the head says the module's name and one sentence; a tab hint (`tabHints`, a short muted word after the tab's
   name) is for a state worth knowing, never a count or a dot.
2. **The row is the unit of rhythm.** `SettingRow`: label (14px, 500) and a hint left, the control in a **fixed 26rem
   column** right, so account numbers stand in one column down the page; below 640px of the frame the label and hint sit
   above and the control takes the width. A yes/no setting is `SwitchSettingRow` (switch and Có/Không at the right edge of the
   same row, no frame of its own); one of a few long choices is `ChoiceSettingRow` (round radios, a sentence each); a field that
   shows only because another is on sits in `RevealRows` (a muted band with a line saying why). A reader gets `ReadOnlyValue`,
   text where the control would be. `id` of a row is the setting's id (the field's name): `#<id>` in the address and the
   settings search reach it through `data-setting-id`.
   Tidied 2026-12-16 (owner: "bạn nhớ quy tắc gọn gàng về ui lúc trước đã đặt không"): **a hint only where the label can be
   read wrong**, never one that repeats the label or the group's line; a value that can never be changed is not a row; a reader
   sees every value as `ReadOnlyValue` (a linked record through `PickedValue`, `#components/picked-value`), never a faded
   picker or a padlock box; one padlock per row. Rows have 10px above and below; a label without a hint stands on its control's middle line.
3. **A group is a card** (`SettingsGroup`): thin border on all four sides, radius 12px, the group's tone on its 32px icon tile
   only (never on the card's ground or text), a title and one sentence on what the group is for. The index (`GroupIndex`,
   from 960px of the frame, sticky) says per group, in this order, "lỗi N", "đã sửa N", "thiếu N", then the count.
4. **A changed row says so.** Accent ground, "Đã sửa" after the label, and under the control "Trước khi sửa: <old value>"
   struck through. The save bar (`SaveBar` inside the frame, sticky 16px above the foot) says "Đã sửa N ô", the groups with
   changes, and, after a refused save, a text button "N ô cần sửa trước khi lưu" that walks through the refused fields; Lưu shows
   its shortcut (`Ctrl S`) in the button. The page keeps the bar's height free at its foot (measured, not guessed), so the last row
   is never covered. The bar never separates its words with a dot.
5. **A refused save names every field.** `useAccountingForm` keeps all violations, not the first: each goes under its own row,
   the page scrolls the first one to the middle of the screen and puts the caret in its control (`focusSetting`), and the
   message goes as soon as the value changes. A network failure is "Không gửi được…" in the bar and loses nothing.
6. **Leaving with a change asks with three buttons when the form can save itself**: `usePageLeave(dirty, busy, discard, { save,
summary })`; "Ở lại" is first and focused (Enter never loses or sends anything), then "Bỏ thay đổi", then "Lưu rồi đi"
   (primary). A refused save keeps the person on the page, where the form shows what was refused. Without `save` the question
   is the two-button one every other form has.
7. **After a save, say what it did and give the way back.** The toast (10 seconds) says "Đã lưu N ô của tab …", one sentence of
   consequence in plain words, the link "Xem Nhật ký" and the button "Hoàn tác", which sends the values from before in one save
   of its own (the server checks it again, the log records it). It goes on working after the person has moved to another tab.
8. **The settings search** (`SettingsSearch`): `/` from anywhere that is not a field puts the caret in it (a `/` typed in a
   field, a combobox or a contenteditable is a character); accent-blind, every word must appear in the label, synonyms, hint,
   explanation, group name or the value held now; results group by tab; Esc closes the list, a second Esc clears; a pick goes to
   `<tab path>#<id>` and the row is outlined for 4 seconds with "Kết quả tìm “…”", caret in its control (`useSettingTarget`,
   called by the form frame once data is in). On a phone the box opens a full-screen sheet with the search on top.
9. **The linked-record field (`CatalogPicker`).** The × is **inside** the box, a sibling of the open button (a button holds no
   button), before the arrow; the field is the same width with and without a value; Delete on the closed field clears it. The
   chosen value and every list row are a two-column grid aligned on the **first line**: the number (bold, tabular, coloured by
   the account's root type through `--root-asset|liability|equity|income|expense-fg`) and the name, which wraps and is never
   cut (no `truncate`). The list may open with the filter's own sentence (`filterNote`), says how many match at its foot
   (`footerNote` adds a sentence), and shows "thuộc …" under a name while searching when the option carries `parentLabel`.
   Options carry `rootType` for accounts (`/accounting/options/account`, `/documents/:type/options/:field`, `refs.catalogs`).

**States to open for this section:** the Kế toán tabs at 1440, 1024, 768, 390 and 1850, both modes; an account field open, with a
long name chosen at 390; two fields edited (row, index, bar), "Bỏ thay đổi"; a tab change with something unsaved (three
buttons); `/` and a search that crosses tabs; a catalog form with a linked field (customer) and a line table (sales tax
template) at 1440 and 390.

## Accounting document chips and required cells (U6 fixes, 2026-11-28)

1. **The head of an accounting document draws three chips at most, from `AccountingDocumentBadges`** (`client/components/accounting-document/document-badges.tsx`, used by invoices and journal entries): the document's status; the payment chip only once the document is approved; the posting chip ("Đã ghi sổ") only while posting is pending or failed. A posting that went through is the normal state and says nothing. Never draw a second posting badge on a page.
2. **A required cell has no "không bắt buộc" and no clear button.** `DatePicker` takes `clearable={false}` and the catalog picker and line cells pass it whenever the field is required by the field table, `mandatory` or `expected`. A cell the field table requires but the server fills in before refusing goes in `expected` (drawn as required, never blocks a draft).
3. **A read-only list of lines is one `DataTable`** (`LinesSpec.view`, or the cells of the spec that have a `width` when there is no `view`): the main columns, a foot line of totals (`bottomLines`), a click or Enter on a row opens the rest of the line's cells ([line-details.md](line-details.md)); a short form has every cell as a column and nothing to open; at 390 (the table's own width under `view.from`) it stays cards. See "Read-only line tables in a record's view" below. A shared change here is checked on the journal entry too.

**States to open:** an approved partly paid invoice at 1440, 1024, 768 and 390 in both themes; a draft with the posting date switch on and off; a journal entry drawer.

## Accounting report screens (U9, 2026-11-28, `docs/design/accounting-ui.md` section 8)

Every accounting report stands in `ReportPage` (`#components/accounting-report/report-frame`): header with "Xuất Excel" and no "?" help (ERPNext's `query_report.js` has none; removed 2026-11-30, remove-7 F114), then the filter bar, then `ReportState`. Do not draw a report without it.

- Filters live on the URL (`usePageSearchParams`); a screen reads them with `read*Filters` in `client/pages/accounting/reports/model.ts` and every change reads the report again. A link from one report to another carries `from`, `to` and the choice (trial balance account → general ledger of that account).
- `ReportState` owns the states, as `query_report.js` has them: loading skeleton, 403, other error, and "Nothing to show" (no clear-filters button, no export, no "Dừng"). A report that took over 15 s is a prepared report: the page shows `PreparedBox` (409 `ACCOUNTING_REPORT_PREPARED`). A new report must not invent its own.
- A long report is read ONE PAGE AT A TIME BY NUMBER with `usePagedReport` (`reports/use-report.ts`): `page` and `pageSize` (50, 100 or 200; 100 by default) are on the URL (`use-report-paging.ts`), the page asked for replaces the one shown, and the cursor of a neighbour page is kept only for that query so a turn of the page is one indexed statement. There is no "Tải thêm" anywhere in accounting. A change of filter, tab, toggle, grouping or sort goes back to page 1 (`backToFirstPage`). The running balance is the server's and is never summed on the client. The four figures of the period (opening, Nợ, Có, closing; for the tax statement invoices, taxable, tax, total) are ONE strip under the parameter row, from the server's `summary`/`totals`, the same on every page; a table repeats none of them (a group's head carries its own Nợ, Có and closing). While the next page is read the old one stays, dimmed (`ReportState showing`), so tabs and page buttons never blink out. The strip is one row of four from 640px and two rows of two under it (a four-in-a-row strip at 390 cut its figures).
- **Report head** (`ReportPage`): the 40px compact `PageHeader` (name, "Xuất Excel" as a secondary icon button on a phone), then the parameter row, then the strip. The description is no longer under the name.
- Table or cards is `DataTable`'s own choice (`renderCard`, from the width of its place, never the window, because the same screen sits beside a drawer); the report supplies a card per row and the table's fixed lines supply their card too. Heads are sticky through `DataTable` ("A long list keeps its toolbar and column heads in view").
- A line opens its voucher as a child route of the report (a drawer), keeping the search; closing returns to the report with the same filters. Without view permission on the voucher type the click shows a toast instead.
- Export posts to `accounting/reports/export` through `useReportExport` (operation key, progress dialog, auto-download); the Excel history names the report from the file name prefix (`typeTitle` in `client/pages/excel/hooks.ts`).
- The filter area is `ReportToolbar` (`#components/accounting-report/report-toolbar`, "The report toolbar" below); `ReportFilterBar` is gone (job C of "Làm lại 3" moved the reconciliation page to `ReportToolbar`); `filter-bar.tsx` keeps only the `ReportFilter` type and the `FilterChip` re-export.
- Test it from `tests/client/accounting-reports.test.tsx`; flows in `tests/playwright/accounting-reports-flows.test.ts`.

### Ageing, tax statement and the module home (U10, 2026-11-28, `docs/design/accounting-ui.md` 8.3, 8.5 and 9)

- **Age tabs** (`#components/accounting-report/age-bar`, `AgeTabs`): "Tất cả", "Chưa đến hạn" and each range of days as tabs (`role=tab`, `aria-selected`, 44px on touch, one row that scrolls inside itself), each with its amount and how many rows hold something in it. The figures are those of the WHOLE report (`sliceTotals`), so they do not move when one is chosen. A tab writes `slice=<index|notDue>` and the SERVER cuts the rows (`slice` param, before paging); the old client-side cut and the age bar's colours are gone. Under a party grouping the server never cuts a party across pages: an oversized party repeats its head with "(tiếp)".
- Summary to Detail on a party writes `parties`, `via=summary` and `was`, keeps the report date and the ranges, and the filter bar shows "Về tổng hợp" while `via=summary`. Ranges are typed as "30, 60, 90, 120" and sent in the order written (ERPNext keeps the digits of the text and checks no order, `accounts_receivable.py:65`); an entry that is not a whole number is an inline error, not a request.
- Ageing tables always carry the "Chưa đến hạn" column, otherwise a row's buckets do not add to its "Còn nợ".
- Tax statement: the total line of a rate group is drawn only when every row of the group is in; the grand total only when every row is in. An invoice with two rates stands under both groups; a return shows negative numbers and the mark "Trả hàng".
- **Trial balance nets by default** (`showNetValues` on, as ERPNext's "Show net values in opening and closing columns"); the URL carries `showNetValues=false` only when it is turned off, on client and server alike.
- The Kế toán home (`client/pages/accounting/home/`) is a separate component from the catalog homes: a card, a StatStrip tile or a whole area shows only if `useRoutePaths` finds the target route registered and not denied (`useRouteAccess`). No `accounting.reports` means no StatStrip and no Reports area; an empty book means no StatStrip. A tile opens its report already filtered.
- The customer and supplier drawers carry "Sổ chi tiết công nợ" and "Công nợ phải thu" or "Công nợ phải trả" in their "…" menu, filtered to that party, only when the viewer may open those reports.
- **Owner rule (2026-11-28, from the review of U9):** a report table, and any read-only table in a document view, is a business table and must be a `DataTable` (sort by heading, resize, reorder, "Cấu hình cột", sticky columns, measured headings), not a hand-written `Table`. The only exception is the line editor (`LinesEditor` while editing). The six reports are on `DataTable` since 2026-11-28 ("Report tables on DataTable" below).

## Report tables on `DataTable` (2026-11-28, `docs/design/table.md` "Bảng báo cáo")

The six accounting reports (general ledger, party ledger, trial balance, receivable and payable ageing each in Chi tiết and Tổng hợp, tax statement) are `DataTable`s with a fixed `tableId` (`accounting.reports.generalLedger`, `...partyLedger`, `...trialBalance`, `...agingReceivableDetail`/`Summary` and the payable pair, `...taxStatementSales`/`Purchase`), so a person's columns, widths and order are saved per table. Every column declares `autoHide`, `fitWidth` and `minWidth`; a heading that is a word group ("91–120 ngày", "Chưa đến hạn") gets a `fitWidth` from its own length, never a fixed 110.

**What `DataTable` learned for them, once for every table** (`client/components/data-table/report-lines.ts`, `data-table.tsx`):

- `topLines` and `bottomLines` (`DataTableLine`): fixed lines above the rows and in a `<tfoot>` under them. A line has a `key`, a `tone` (`plain`, `group`, `total`, `grand`), a `label` that spans the leading columns up to the first column that has a figure (`labelSpan`), `cells` keyed by column id, an optional `card` for the phone, and `data` that becomes `data-*` on the row (`data-line="total"`, used by tests). A line is never sorted, never selected, and a card list draws it as its own card.
- `groups` (`DataTableGroups`): rows are cut into runs by `by(row)`; each run gets `head` lines before it and `foot` lines after it (a group's subtotal). A group's foot is drawn only when the run is whole (a report read a page at a time says so by returning no foot).
- Two-tier heads: a column def with `columns` makes a group heading over its leaves (the trial balance's "Dư đầu kỳ / Phát sinh / Dư cuối kỳ" over Nợ and Có). Leaves with no group span both rows (`rowSpan`); measuring, sorting and the settings dialog read `th[data-leaf]` only; the second row sticks 30px under the first (`[data-head-row='1']` in `styles.css`).
- `rowClickable(row)` makes only some rows clickable (a voucher the viewer may not open is not).
- Tree mode: "Mở hết / Gập hết" in the tree props make a toolbar by themselves; the rows read the tree's open state from the `tree` prop of the same render (a screen memoises that prop on what it opens), never from a ref filled after render, which left the toggled row one step behind.
- A cell of long text (`meta.wrap`) must say how it wraps itself: `line-clamp-2 min-w-0 break-words whitespace-normal` on its own element, as the catalog tables do. `break-words` alone does nothing inside a `whitespace-nowrap` cell and the text runs under the next column.
- A link in a cell of a clickable row stops the row's own click (`onClick={(e) => e.stopPropagation()}`); otherwise one press navigates twice.

**How the ledgers sort with a running balance.** Both ledgers sort on the server by keyset: the cursor holds the sort value and the ledger key, and the next page is `value > v OR (value = v AND key > k)`. The default order (date, voucher, line) is the order the running balance is true in. Under any other sort the balance column is hidden and `BalanceNote` says so with a "Về thứ tự theo ngày" button, because a balance after a line is only right when the lines before it are the ones above it. The opening and closing balance lines and the group subtotals stay, since they do not depend on the order. The sort is `sortBy` and `sortDir` on the URL next to the filters; "Xoá bộ lọc" keeps it. Ageing and tax statement sort inside the page the server cut; the trial balance sorts on the client (the whole tree is in, no paging); the trial balance sorts inside each level, a parent always above its children (`sortTrialRows`).

**Ageing columns (accounting-ui.md 8.3).** Chi tiết: Ngày, Đối tượng, Loại chứng từ, Số chứng từ, Hạn, Số tiền hoá đơn, Đã trả, Giảm trừ, Còn nợ, Chưa đến hạn, the ranges, Tuổi (ngày), Trung tâm chi phí. Tổng hợp: Đối tượng, Trả trước, Số tiền hoá đơn, Đã trả, Giảm trừ, Còn nợ, Chưa đến hạn, the ranges, then (receivable only) Hạn mức, Nhóm, Khu vực as real columns. "Chưa đến hạn" comes before the first range in both modes, so a row's slices add up to its "Còn nợ".

**Route names on the Kế toán home.** The "Công nợ đầu kỳ" card points at the route `accountingOpeningInvoices` (also in `.agents/rules/accounting.md`).

## The report toolbar (R2-B, 2026-11-29)

`ReportToolbar` replaces the parameter row of every report and of the reconciliation tool. Before the figures there is ONE row of controls: the day or period, "Lọc" (a popover; a bottom sheet under 768), "Báo cáo đã lưu" (ERPNext's Save and Related Reports, see `accounting.md`), and at the right the presentation options and at most two yes/no toggle chips (`ROW_TOGGLES` in `report-toolbar.tsx`; the rest are switches of the panel and, while on, chips of the applied line, as on a phone). A report with five toggles (the receivable aging) took three rows of controls at 1440 until this limit (2026-12-01, found by `accounting-reports-filters.test.ts`: wide at most 2 rows, 390 one). Under 640 the row is the day, "Lọc" and "⋯" (reset and saved reports) and nothing else: conditions, options and toggles live in the panel, so a phone reaches the figures with one row of controls above them.

- What is applied shows as chips in a second line that exists only then (a `ScrollRow`: sideways scroll, no scrollbar, a fade at the edge that has more), ending with "Về mặc định" and "Lưu bộ lọc". With nothing applied there is no second line and no reset; a lone condition-less change (a toggle) shows "Về mặc định" at the end of row one.
- The panel has no "Xong" and no count on "Lọc": every change applies at once, Esc closes it. A press on a chip opens the panel; its × lets go of that filter.
- A filter with `toggle: { label, set, value }` is a chip of the row when wide, a switch in the panel when narrow (and a chip of the applied line while on). Saved filters are the URL's filter keys without `page`, `pageSize`, `sortBy`, `sortDir`, kept per person under the table id `accounting.reports.<report>.views`.
- Buttons follow four tiers across the reports: primary (one per screen), secondary (Lọc, Xuất Excel, Mở hết, the state alerts' retry), ghost or link, icon. Nothing is blue-outlined; filter chips are not buttons.
- Long text in a ledger cell is `CutText` (`#components/cut-text`): one line, "…", and the whole text in a tooltip only while it is really cut: on hover with a mouse, on a 450 ms press with a finger (moving more than 8px is a scroll and cancels it; the phone's own menu is suppressed). A `title` is not enough: it never shows under a finger.
- A column the person sized is never auto-hidden (`autoHide` is left off while `widths[id]` is set) and a drag really widens it. The ledger draws eight one-line columns only when its place is 1200px or more; a 1440 window with the side bar open gives 1094px, so it gets the two-line layout (the description is the second line of the Chứng từ column and widens with it). Measured on Sổ cái at 1440, 50 rows: cut cells 84 of 337 (25 %) in the eight-column layout, 44 of 300 (15 %) now.
- A report page is numbered: `1 2 … N` with `‹‹ ‹ › ››`, 44px targets under touch, `aria-current` on the page; one page draws no pager. When the count stopped at its cap the last page is not drawn and a "…" says there are more (`pageSlots`, `DataTable numberedPages`).
- Sổ cái and Sổ chi tiết hide "Số dư đầu kỳ" and "Số dư cuối kỳ" when no account is chosen (they mean nothing then): the strip is two cells.
- The controls of the main line keep their widths: a select never shrinks until its value is cut ("Năm tài chính 20", "Tiền tệ của công ty" cut to "công t", 2026-12-02). A group that must stay whole takes `sm:shrink-0` and the row that holds the groups takes `sm:flex-wrap`, so a narrow window moves a control to a second line (`analysis-shared.tsx`, `dimension-balance-page.tsx`, `profitability-page.tsx`); a select is as wide as its longest label plus the chevron (`financial-toolbar.tsx`: `sm:w-52`). A cut value is found by `scrollWidth > clientWidth` in a screenshot pass at 768 and 1024, not by the page scrolling sideways (the page does not scroll: the toolbar clips).
- Tests: `tests/client/accounting-report-toolbar.test.tsx`, `tests/playwright/accounting-reports-filters.test.ts` (control rows, chips, back to default, a saved filter that is let go at the end) and `-flows.test.ts`.

## The report filter frame: one main line, a panel, chips (owner, 2026-11-28)

(Historical; the component was removed with job C, read `ReportToolbar` above.) `ReportFilterBar` (`#components/accounting-report/filter-bar`) was the filter area of every report. The first version let every filter stand on the line while the page was wide: boxes without borders pressed into one strip, a cost-centre picker on two lines, a bare "30, 60, 90, 120" with no name, two long switches wrapping beside the boxes (owner screenshot of Tuổi nợ phải thu at 1440). The rule now:

1. **The line holds only the two or three filters the report is read by**, all one height and one kind of box (the day or days, the party or the accounts, "Tính tuổi nợ theo"), then "Lọc" with the number of secondary filters that are on. A phone stacks them full width; `SelectField` is 44px under a finger.
2. **Everything else is in the panel** opened from "Lọc": a popover on a tablet and a desktop, a bottom sheet at phone width. One filter to a row, its plain name over its control ("Khoảng tuổi nợ (ngày)", "Nhóm khách hàng", "Khu vực"), the control boxed like any form field (`fill`, `className='sm:w-full'`), a line of help under a name when the control alone is unclear (the age ranges). Switches go in their own block under a rule, with a short label ("Diễn giải") and the long sentence as help text. The footer ("Xoá bộ lọc", "Xong") sticks at the panel's bottom. The panel mounts only while open.
3. **A secondary filter that is on shows on the line as a chip**: "Nhóm: Đại lý cấp 1 ×", "Khoảng tuổi: 15, 45, 75, 105 ×", a switch as its short label. A press on the chip's text opens the panel again; its × lets go of that filter alone. Chips come after "Lọc" and wrap to the next line as whole chips.
4. A report writes its filters as a list of `ReportFilter` (`key`, `label`, `hint`, `control`, `kind: 'switch'`, `on`, `chips`) and gives `main`, `filtered` and `onClearSecondary`; it never lays out its own panel. A switch whose first value is "on" (the trial balance's "Số ròng") is "on" for the chip when it is OFF.

**A chip never shrinks under its own text** (owner, 2026-11-28: a chip "112 Tiền gửi không kỳ hạn" squeezed to one letter wide, the text running down it, the bar 450px high). A chip is `shrink-0 max-w-80 h-8` (`pointer-coarse:h-11`), one line, text `truncate` with the full text as `title` and as the accessible name; when the row has no room the whole chip goes to the next line. `ChipPicker` on the line is `display: contents`, so its chips and its picker are items of the line itself; the picker's group (`role='group'`) stays only as the accessible name. In the panel (`fill`) the chips are on their own lines above a full-width picker. Test: `tests/client/accounting-report-toolbar.test.tsx` (chips, panel, ×; the older `accounting-report-filter-bar.test.tsx` went with the component) and `tests/playwright/accounting-reports-filters.test.ts` (measures: every chip at most 46px high, wider than its ×, inside the viewport; the bar under 260px with three chips; control heights on the line within 4px; no table heading cut with "…").

**"Cách đọc báo cáo này"** no longer exists: `ReportPage` takes no `description` or `readings` (remove-7 F114).

**States to open for the report filters:** the panel open with secondary filters on and their chips on the line; one account and three accounts of the longest real name (`112`, `131`, `511`), panel closed and open; Tuổi nợ phải thu with the age ranges typed and "Diễn giải" on; at 1440, 1024, 768 (touch) and 390 (touch), light and dark; a chip's text pressed, its × pressed.

### A chart whose axis labels are long (2026-12-01)

`StatementChart` (`client/pages/accounting/financial/statement-chart.tsx`) draws a grouped statement ("<cost centre> - <period>" for each value of the dimension). Labels wider than their slot (estimated at 6.2px a character against 0.9 of the slot) run into the next one at any width, and at 390 a box of many values showed an empty plot with a few labels (owner-visible defect found 2026-12-01). The rule: when a label does not fit, EVERY label is tilted 40 degrees, cut at 18 characters with "…" and the whole text as its `<title>`, and none is skipped (skipping is only for labels that fit). A grouped statement lists every record of the dimension as ERPNext does, so the chart leaves out a value that has nothing in any series (`skipEmpty`; the table keeps it) and never thins a time axis. Under 520px the bars are 12px, not 18, so more columns stand in view before the box scrolls sideways. **States to open:** Lãi lỗ with `groupByDimension=costCenter` at 1440, 1024, 768 and 390, light and dark; a balance sheet by month (labels that fit stay level).

## A two-table matching tool (reconciliation, U7, 2026-11-28, `docs/design/accounting-ui.md` 7.3)

`client/pages/accounting/reconciliation/page.tsx` is the first tool page that matches the rows of one table against the rows of another. Reuse its shape for the next one (stock reconciliation, bank matching):

- **One row of parameters, two tables, one dock; never a wizard** (job C of "Làm lại 3", 2026-11-29). The row (`params-row.tsx`) is a switch for the kind of party (`Segmented`, never two boxes "Loại đối tượng" and "Đối tượng"), the party in one box (one line, cut with `…`, whole in the tooltip), its account, then `ReportToolbar` ("Lọc", "Bộ lọc đã lưu", "Về mặc định"). The days, the amounts (digits grouped as typed, ₫ at the end of the box: `AmountFilter`), the cost centre, the money account, the two numbers and the two limits are conditions behind "Lọc" and chips; they live on the URL (`filters-model.ts`) so the saved filters keep them. **Choosing the party (or the account, or a condition) reads both tables by itself after 300ms**: there is no "Lấy chứng từ" button, because reading changes nothing in the books. Rows carry `data-slot=invoice-row|payment-row|pair-row`. A button the viewer may not use is not drawn (`useRouteCan` on the settings permission), it is not disabled.
- **The dock (`dock.tsx`, `data-slot=recon-dock`, sticky at the bottom) holds the two buttons and the counts, in ERPNext's order** (`payment_reconciliation.js` refresh, F44 of the 11-30 audit). Nothing ticked: a line that says what to tick ("Allocate" takes every row when nothing is ticked). Both tables have rows: ONE button "Ghép" (`data-action=pair`), the primary one until there is an allocation. Allocation made: the pairs above the figures (the amount, the cost centre and the note day are editable; a row cannot be dropped, `cannot_delete_rows`; re-allocating is the same "Ghép" button, now secondary, on a phone too) and "Đối trừ" (`data-action=apply`, no amount in its label). No hint line, no "Cách dùng" button, no `Ctrl Enter`. The heads of the two tables only name the list. A button never greys: a pair above what is left of its payment and what its invoice owes, or a credit/debit note dated into a closed period, is said in words beside that pair (`aria-invalid`, `problemOf`) and nothing is sent. The party is read by itself (job C of "Làm lại 3"): ERPNext's "Get Unreconciled Entries" button is the one step this screen does not have, an owner decision of 11-29 kept until the owner says otherwise.
- **Both tables are read afresh after every write**, also after a refusal. The server may have applied part of the pairs; the refusal then carries `metadata { applied, notes }` (read at `payload.error.metadata`) and the dock says how many went through and why the rest did not, after reloading. Never show "failed" when part succeeded.
- **The write is one POST with an `Idempotency-Key` through `useSubmission`**, its body built from the pair rows as they stand (amounts as typed), so a retry after a lost answer does not apply twice.
- **A return invoice that is the payment side makes a credit or debit note with a day of its own** (`debitOrCreditNotePostingDate`, "noteDate" of A1): the pair row shows "Ghi giấy báo có ngày" or "Ghi giấy báo nợ ngày", today by default, and `FrozenDateNote` says when it falls in a closed period; the dock refuses to send it unless the viewer holds the role for closed periods.
- **The fields that matter less are columns a person turns on** (invoice day, invoice total, cost centre of both, the payment's remarks: `defaultHidden`), so every field of the ERPNext child tables has a place without a wide row. A row shows the number and, under it, what dates it (the invoice's due day; the payment's day, kind and the "trả trước" tag).
- **At 390 the three blocks (invoices, payments, pairs) are `QuickTabs`** and the dock is one row: "Đã chọn <invoices> và <payments>" at the left, ONE button (44px) at the right. The two tables stay mounted (hidden by `hidden`) so a tab switch keeps what is ticked.
- A "tag" beside a name (an advance) is a small bordered span with its own word, never text after a `·`.

### Rows a person adds by another way than the "Add" button

`LinesSpec.noAdd` turns off "Thêm dòng", the insert and duplicate menu items and Enter-on-the-last-row; the payment entry's allocation rows come from the box "Lấy chứng từ còn nợ" and the person only changes or removes them. A row made by the screen (not the editor) gets a key starting `new-line-`: the phone card keeps such a row open (its inputs are in the card) while a saved row collapses behind "Mở đủ ô". A screen that builds rows for the person (allocation, deduction, write-off) must use that prefix or the amount cell is not on screen at 390 and a test or a person cannot type it.

### "Gỡ đối trừ" box (`#components/accounting-document/unreconcile-dialog`)

One dialog for a payment, a journal entry or an invoice: it lists the linked rows, the person ticks them, and a warning (`data-slot=unreconcile-warning`) says before anything is sent that the document it makes cannot be cancelled. Opened from an invoice it reads the approved payments of the party and lists only the rows that name the invoice. The body mounts only while the dialog is open, so each opening reads afresh and starts with nothing ticked.

## Pasting rows into a line table, and notes under a form field (U8, 2026-11-28, `docs/design/accounting-ui.md` 7.5 and 7.7)

The Opening balances screen (`client/pages/accounting/opening/`) is a line table with no document behind it: the lines are the whole form. Reuse its parts for the next bulk-entry screen:

- **`LinesEditor` with no parent document**: pass `LinesSpec` plus `ROW_RULES` (`depends` and `mandatory` with a `parent` condition read the head, here the invoice type and the "create the party" toggle), so a column appears or becomes required when the head changes. `LinesSpec.source` and `pickQuery` give a linked cell its own option list (customers or suppliers by the type), the same as `CatalogFields.pickQuery` does for a head field.
- **Pasting rows is a dialog, not a hidden Ctrl+V on the table**: "Dán từ Excel" opens `paste-dialog.tsx`, which names the columns left to right, reads the text with `parsePaste` (tab, else `;`, else `,`; a first line whose amount is no number is a heading), says how many rows it read and which cells it could not read, and only then adds the rows to the table, where the person checks them before anything is made. A cell that cannot be read is left empty, never guessed. A party named in the first column is looked up once per distinct name; one not found stays empty on its row.
- **No template file when the import framework does not fit**: the import template belongs to the document types; a tool with no document has none, so the dialog offers "Sao chép dòng tiêu đề" (the column names, tab separated, to paste into cell A1) and says so in a line. Do not fake a download.
- **Results keep the refused rows**: a row the server made leaves the table and joins the "Đã tạo" list (each a link that opens the invoice in a drawer); a refused row stays with its reason on the cell it names and in a list by row number. The next press makes only what is left, so rows already made are not made twice.
- **Changing the head with rows in the table asks first** (`FormDialog`, `role=alertdialog`; "Giữ nguyên" keeps the table, the other button clears it), because the rows mean something different under the other type. Leaving with rows not made is blocked with `usePageLeave`.
- **A note under a field** is `CatalogFields.notes` (`{ [field]: ReactNode }`): shown under the control, in the hint's place, in `role=status`. The closing-date note under every accounting posting date is made once, by `frozenNotes(...)` in `#components/accounting-document/frozen-notes`, and used by the invoice, payment and journal forms; never write the note in a form.
- On a phone a line is a card and the less used cells are in the line's sheet ("Mở chi tiết dòng" button, 2026-12-05); a test or a person looks there for them (the supplier invoice date, the cost centre).

## Read-only line tables in a record's view (2026-11-28)

Every read-only table of an accounting record is the shared `DataTable`, never a hand-written `Table` or a `<table data-column-lines>`: the lines of an invoice, a payment entry, a journal entry and the catalogs' own line tables when the record is viewed (the drawer), and the "Bút toán" tab of every document (`accounting-document/ledger-tab.tsx`). The line editor is the only exception, and only while it is editing.

- **Lines of a record:** `LinesEditor` without `onChange` draws `LinesReadingTable` (`catalogs/lines-reading-table.tsx`) from the spec's `view.cells`, or from the cells that have a `width`. A cell's `drop` becomes `autoHide`, its `need` the column's `fitWidth`, a flexible `width` (`minmax`) makes the column `wrap`. The foot row is the table's `bottomLines` (`data-line="total"`). The table code is `<module>.<catalog>.view.<line key>` (`accounting.salesInvoice.view.items`), so each person's columns are saved under it. A row carries `data-line-slot` (the spec's `rowSlot`) and `data-line-key` for tests: `data-slot` stays the table's own.
- **Sorting is on the screen only:** the saved order of the lines is never touched; a sort is only how they are drawn.
- **A click on a row** (2026-12-05, [line-details.md](line-details.md); full edition and accounting screens, a short form has every cell as a column): the cells that are not columns of the table are the line's details. One to three with a value are a sub-line under the first column (`DocSubline`, no click target); four or more open the read-only panel (a popup from 640px of screen, a bottom sheet under it) and the row is framed (`data-selected`, `styles.css`). The row is a tab stop (`rowKeyboard`), Enter or Space does the same. No block under the table.
- **A picker table** (the two lists of the debt reconciliation) is a `DataTable` with `bulkActions={() => []}` for its checkboxes and `onSelectionChange` to hand the ticked records to the page, which counts them in its dock (not in the table's head). Its pair table keeps hand-written rows: it is being edited (an amount to type, a pair to drop) and the pairs are not a stored line, so `LinesEditor` does not fit; this is the editing exception.
- **A ledger whose lines say whose they are:** the account column of a general ledger and the party column of a party ledger do not leave by width unless the filter names exactly one (`reports/ledger-ranks.ts`); the remarks shrink and leave first.
- **A phone sheet of filters** ends in a foot of its own (`data-slot="report-filter-foot"`: full width, its own background, a line on top, "Xoá bộ lọc" and "Xong"), outside the part that scrolls.

> **2026-12-05:** the look of a record's head, body and right column is now ruled by [record-layout.md](record-layout.md) (owner's reference screens). Where a rule below draws a totals card, a green "Cân" block, side-column cards, an input grid in a read view or repeats a figure, record-layout.md wins. Neither rules the short forms: [short-form.md](short-form.md).

## The accounting document frame (`client/components/document-form/`, job A of "Làm lại 2", 2026-11-29; `docs/design/accounting-ui.md` "Làm lại 2")

The shared frame of every accounting document screen: the invoices, the payment entries and the journal entry build their form and their view on it, with the same pieces. Import from `#components/document-form`. **Use it** for a document with lines, totals and a lifecycle. **Do not use it** for a catalog record, a user, a role or a setting: those stay on `CatalogFields`, `LinesEditor` and `RecordPage` as they are; nothing in the frame changes them, and the frame does not edit `button.tsx`, `compact.css` or `default.css`.

**Scope: the full edition and the accounting screens.** A short form is not built on this frame. It has the facts in a left column instead of `DocGrid` over the tabs, no right column, one totals strip instead of `DocTotals`, a table that scrolls inside its own frame, and a foot that is there from the moment the form opens ([short-form.md](short-form.md)). It shares `DocLines` (with `short`), `DocBar`, `DocErrorStrip` and `DocDialog`; what is said below of the right column, of scrolling, of locked and empty boxes, of the ▸ panel and of where the total stands (rules 4, 5, 6, 9, 11, 15, 21 and 22) is not for it.

- `DocumentFrame` is the pane (`@container/doc`): slots `strip`, `top`, `lines`, `totals`, `after`, `bar`. Every width rule inside is the pane's width (container queries), never the screen's. From 64rem the totals stand in a right column (20rem); narrower they sit under the lines, right-aligned, 24rem at most. They are drawn once. This holds for `afterAside` too: narrow, the order is lines, totals, then `after`, never the totals above the table being filled in (owner 2026-12-22).
- **Two columns scroll on their own (owner, 2026-12-05: "2 vùng này … trượt lên xuống độc lập").** From 64rem of pane the frame is as tall as the room under the page's sticky head and tabs (`RecordPage` bounds its body to `--record-viewport-height` minus `--record-sticky-height`, and the tab that holds the frame takes what the strips leave, `:has([data-slot=document-frame])`): the left area (`document-main`: `top`, `lines`, `after`) and the right column (`document-totals-slot`: totals and the line panel) are each a scroll area (`overflow-y-auto overscroll-contain`, named `role=region`), the `bar` stays under both. The wheel over one never moves the page or the other; a scroll position survives typing, a changed total and a fold opened in the other column. Narrower than 64rem, and on a landscape screen under 35rem tall, nothing is bounded: one scroll, the bar sticks to the scroller's foot, as before. The old `sticky top-4` of the totals is gone (a right column taller than the room was cut; now it scrolls). The DOM keeps the left area whole before the right column (Tab order); narrow, `order` puts the totals between the lines and the folds. Choosing a line scrolls the right column to the panel's head only on the panel's arrival and only if the head is out of view (`useRevealDetail`); moving to another line keeps the scroll. A save error's `focusDocField` uses `scrollIntoView`, which scrolls only the column holding the field. Every new accounting document that uses `DocumentFrame` inside `RecordPage frame='document'` has this for free; never give a block inside the frame its own `sticky top-N` or `max-h` scroller (it would nest a third scroll). Tests: `tests/client/two-column-scroll.test.tsx`.
- **Nothing inside a scrolling column of this frame has a scroll area of its own (owner, 2026-12-06: "con trỏ chuột vào vùng đỏ là không lướt lên được").** A nested `overflow-y-auto overscroll-contain` inside a column swallows the wheel when it has nothing left to scroll, so the column stops. A line's details are a popup or a bottom sheet over the record, which scrolls its own body, and an error block has no `max-h`. A long text or a list inside a column grows the column; if it must scroll, it never carries `overscroll-contain`. Held by `tests/client/two-column-scroll.test.tsx`.
- **A tab of a document that does not hold the frame takes the page's padding** (`p-4`, `@xl` `p-6`, `RecordPage`), the same edge as the head and the tab strip; a table pressed against the drawer's left edge is a defect. **A `DataTable` shares its container's inner width, not the wrapper's** (`placeOf` in `data-table.tsx`): the 1px frame made the table 2px too wide and showed a sideways scrollbar and ‹ › on a table that fits. Held by `tests/client/ledger-tab-layout.test.ts`.
- `DocGrid` and `DocField`: the head's fields, four parts a row from 40rem, two below; a field says its `span`. A required field has a small red star (tooltip "Bắt buộc", sr-only text); an optional field says nothing, so there is no "không bắt buộc". A switch is a `DocSwitchField` in a cell, a kind (Bán, Trả hàng, Điều chỉnh tăng) is a `DocKindPicker`, a locked day is `LockedDate` (a `DatePicker` with `lockable`: dashed frame, normal text, a padlock at the end; unlocked it is a plain picker with the time beside it). `DatePicker` without `lockable` is unchanged.
- `DocSection`: one title line with its count and one action, no lead sentence, no rule above.
- `DocLines`: one CSS grid for every row, so a figure column is as wide as its widest figure and never cuts a digit; hairline column rules; an empty table is its header and one 40px add row (`addBlockedReason` says why it cannot add). A row's details are declared per cell with `renderDetails` (`DocDetail`, `doc-line-details.tsx`) and shown as a sub-line under the name, the one panel of the framed line as a popup over the record (`DocDetailsHost`; a bottom sheet under 640px; owner 2026-12-07, no slot in the right column any more); **the old `--muted` strip under the row, its ⌄ button and "Thu gọn" were removed 2026-12-05** ([line-details.md](line-details.md)). Tab in the last field of the last row adds a row and puts the cursor in it; Enter in a `data-doc-next` cell goes to the next such cell; Ctrl D copies; Alt Delete removes. Below 48rem of pane (read: 40rem) each row is a card. Row buttons are 28px, 44px under a finger.
- `DocTotals`: the one place the total appears, `--accent` on top (24px figure), the lines that differ below, in a view the progress and "Còn nợ", the words last. No "Tổng" row repeating the figure. `tone='danger'` turns the whole top red when a voucher does not balance.
- `DocBar`: sticky at the foot; untouched it shows `summary`, edited "Đã sửa N ô, chưa lưu", with errors "N chỗ cần sửa trước khi lưu" (a click goes to the next); under 64rem the total is in it. The main button is split: the first action and an arrow with the others. Ctrl S and Ctrl Shift S are bound; Esc is written in "Bỏ thay đổi" but left to the drawer's own leave guard.
- `DocFold`: a closed group shows one line of what it holds at the right; open when it has a value or an error. In view (`view`) there is no fold: an empty group is not drawn, a full one is open without a button.
- `DocMeta` / `DocView`: a view's meta, a four-column `dl` that leaves out every field with no value (no "Chưa đặt", no "–", no "Không"); `DocView` also holds the cancelled note and a slot under the meta for what a type adds (`afterApproval`).
- `DocDialog` (on `FormDialog`): sizes `sm` 24rem, `md` 32rem, `lg` 44rem, never a width of its own; a bottom sheet under 640px. Head: small kind line, then a verb as the title. Foot: one row, a note at the left, "Huỷ" (Esc written in it; a drawer's foot says "Bỏ thay đổi" instead) then the main button (Enter written in it) at the right; Enter presses the main button except in a textarea (Ctrl Enter). A document dialog never opens another dialog; a pick list is a popover on its field.
- `DocErrorStrip` and `focusDocField`: after a refused save, a strip framed on all four sides, "Chưa lưu được, N chỗ cần sửa", and each error a link that scrolls to its `data-doc-field` (or row) and focuses it; a fold or a line's panel that hides the field opens first through the error's `reveal` (a line error opens that line's panel and the refused field there takes the cursor). A business error (`ACCOUNTING_*`) stays in a dialog.
- Options added by job C: `DocLineColumn.cardHidden` (a column the card layout leaves out because the name cell says it), `renderCell(row, column, index, layout)` (the fourth argument is `'table'` or `'card'`), `DocBar shortcuts={false}` (the page saves with its own Ctrl S), `data-total=<key>` on each `DocTotals` line. A card's name cell takes the whole row (`data-doc-name`) and the figure cells wrap under it, money at least 11.5rem; a table's name track is at least 13rem and a column header wraps instead of overlapping its neighbour. `RecordPageContextValue` carries `save` and `saving`, and `RecordPage` takes `dirtyCount` for the leave question.
- `RecordPage frame='document'`: no side column and no "Tóm tắt" fold, however wide the page; the body takes no padding of its own (the frame pads itself); Bình luận and Nhật ký are tabs, never blocks at the foot of the page. The default (`record`) is unchanged. The totals are not a prop of `RecordPage`: they are the tab's `DocumentFrame` totals slot, because they must sit under the lines on a narrow pane.
- `/dev/document-frame` (`client/pages/dev/document-frame.tsx`) draws the frame on made-up invoice data, development only: `client/routes.ts` registers it behind `import.meta.env.DEV` (and not under Vitest), so a production build neither bundles nor registers it. Parameters: `screen=form|view`, `state=empty|editing|error`, `expand=1`, `unlocked=1`, `dialog=sm|md|lg`. Remove it once the invoice screens use the frame.

Rules this frame carries out (the coordinator confirmed them, "Làm lại 2", "Luật đề xuất"):

1. **Each fact once on a screen.** A value derived equal to another is not shown; an empty value is not shown in a view; a lead sentence does not repeat the title. `DocMeta`, `DocFold view`, `DocTotals` are built so.
2. **Four button tiers**, one look each: the one main button of a place (`default`; split in the bar), supporting buttons `secondary` (no border), quiet buttons `ghost` or `link`, icon buttons `ghost` square with a tooltip and an `aria-label`, 44px under a finger. Filter chips and status labels are not buttons. Neither `button.tsx` nor `compact.css` was changed: the frame uses the variants that exist.
3. **One dialog standard** (`DocDialog`): three sizes, kind line and verb title, one foot row, Esc and Enter, no dialog on a dialog.
4. **A line is edited in place**, never in a dialog. Replaced 2026-12-05: the strip under the row is gone; a line's details are a sub-line, the side panel or a sheet ([line-details.md](line-details.md)).
5. **Required is a star; "không bắt buộc" is never written; a switch lives in a grid cell; a locked field is not grey** (full edition): dashed frame, normal text, a padlock.
6. **The total is always in sight**: the right column from 64rem, the bar under it; in a short form the totals strip under the table.
7. **A state that is wrong or failed colours the whole block** (`DocTotals tone`, `DocErrorStrip`), not one word; the journal's balance block (`DocBalance`, rule 21) is built on the same tone.
8. **One status label on a page** (job B, 2026-11-29). When the type's own badge already says the status (an approved invoice says "Chưa trả", "Đã trả"), `RecordPage singleStatus` leaves the step path out; two labels for one fact were the owner's complaint.
9. **A line table beside a right column measures its own column, not the pane.** `DocLines` measures the whole pane, so a form with the 20rem totals column passes `layout` from a measure of the left column (`useColumnWidth` in `invoices/form.tsx`; item rows need about 740px). A quantity cell that carries a unit uses `role: 'rate'`: the `quantity` role has a 5.5rem card basis that squeezes number and unit.
10. **A value a catalog has not named is not printed.** In a view, a catalog reference whose name has not been read is left out, never shown as its raw id.
11. **A total is drawn once: the save bar shows a figure only where no right column does** (R1-C2, 2026-11-29; in a short form from 640px of pane the totals strip carries it and the foot does not). `DocBar` has `summary` (any quiet line: a count of rows) and `figures` (a money figure the totals card also holds, such as "Chưa phân bổ"). From 64rem of pane the right column carries the figures, so `figures` is hidden there (`@min-[64rem]/doc:hidden`) and so is the bar's own `total` button; under 64rem the bar carries them. A document never passes a total as `summary`: pass it as `figures` (or `total`), and test in `tests/client/accounting-payment-r1c2.test.tsx`.
12. **A document number never wraps, and the kind of document is not a column.** The number is `whitespace-nowrap` (`data-slot='document-number'`) with the kind as a small muted line under it in a table, and in front of the due date in a card; a table that has a right column gives the number track at least 9.5rem. A long column name is shortened and the full words go in `DocLineColumn.hint` (the header's tooltip: "Nợ lúc lập", hint "Còn nợ lúc lập phiếu"); a header never wraps (`whitespace-nowrap`).
13. **A colour follows the meaning, never the sign.** Amounts typed in a line table's cell hide the "VND" suffix (the column says it) so 12 digits fit the cell.
14. **A placeholder is a short instruction that fits its box, not the field's label**: a date cell says "Chọn ngày", never its own label; the head grid gives a picker two parts of the four, not one.
15. **A total line shows only when it differs from the total** (R1-B2, 2026-11-29). The goods line ("Tổng tiền hàng") is left out when it equals the figure in the card's head, "Còn nợ" when it equals the total (nothing paid: the status label says "Chưa trả") or is 0 (the label says "Đã trả"), and the progress bar only between 0 % and 100 %, always with "Đã trả X%". Pure in `invoices/totals.ts`, tested in `accounting-invoice-places.test.ts`.
16. **A payment schedule of one term is not a table.** One row repeats the due date the head already says, the total and what is owed: show the template's name only. From two terms the table appears, and a column no row fills (the term name) is left out (`invoices/view.tsx`).
17. **No raw code, ever, in a form or a view.** A catalog link whose name has not been read is left out; where the form holds only the id (a new invoice's territory and group), `useNamedLinks` (`invoices/form.tsx`) reads the name from the record and the cell waits for it. Test: "the form never draws a raw code".
18. **An approved voucher edits its `allow_on_submit` fields in place** (Frappe's submitted form): `AllowOnSubmitProvider` holds the typed values, `allowMeta` turns the head meta items into inputs, `allowCellDetails` gives a row's editable columns as `afterSubmit` details (the panel's "Sửa được sau khi duyệt" group; as text, `info`, when `canUpdate` is false, i.e. the role lacks `permissions.update`) ([line-details.md](line-details.md)), and `AllowUpdateBar` (a `DocBar`) shows "Cập nhật" once something changed. No card, no "Sửa sau khi duyệt" button. The project and the five accounting dimensions of both invoices (head, item rows, tax rows) are in the list too (`EXTRA_CELLS`, kind `extra`, drawn with `ExtraCell`): ERPNext marks `project` `allow_on_submit` in both invoices and their tables, and a dimension's field when the voucher type is in the Repost Accounting Ledger Settings (`accounting_dimension.py:157`); the provider leaves out the dimensions the company does not use (the project always shows, as in ERPNext), and the read-only `DimensionsRead` / `LineDimensionsRead` are not drawn beside them. `AllowUpdateBar` is wrapped in a `contents` element: without it the sticky bar had no room and sat below the viewport. Fields erp2 has no cell for stay out (`sales_team`, `valuation_rate`, `landed_cost_voucher_amount`, the loyalty and change-amount accounts, the print fields `letter_head`, `group_same_items`, `page_break`, which belong to the print work).
19. **A form that is new says nothing is edited until the person types.** What the form works out (figures, due date) or brings in (a customer's territory, an item's price) moves the baseline, so "Đã sửa N ô" counts only what was typed and the leave question never asks about defaults (`rebase` in `invoices/edited.ts`, `InvoiceEngine.onChange(next, { before })`).
20. **There is no "Lưu và duyệt"**: the form saves the draft and its own page then shows the Submit button (Frappe: Save, then Submit). `SubmitGate` has `before` and `onError` only.

21. **`DocBalance` is the balance of a double-entry document** (job D, 2026-11-29; `document-form/doc-balance.tsx`, one element in the frame's `totals` slot). From 64rem of pane it is a `DocTotals` card of the right column, below it a one-row strip under the lines (`id='doc-totals'`, so `DocBar` leaves its own figure out while it is in view). Balanced it is green and says "Cân" with the one figure both sides hold; unbalanced the **whole block** turns red and says the figures, the gap and the side ("Nợ nhiều hơn Có"), and with `onBalance` it offers "Thêm dòng cân {số}", a secondary button that adds the line carrying exactly the difference on the short side. A view passes no `onBalance`. The sub-lines (Tổng Nợ, Tổng Có) show only while they differ. The server's refusal (`error`) is printed inside the block, beside the figures it is about.
22. **`DocumentFrame totalsWide`**: under 64rem the totals sit under the lines across the whole width instead of right-aligned at 24rem. A 24rem card beside an empty half row read as lopsided in a 48rem pane (invoice view at 1024); the invoice view and the journal pass it. `DocTotals` is itself a `@container/totals`: from 36rem of its own width its lines run in two columns.
23. **A control the header can lose becomes an icon** where the header has one that is not a document-wide rule: under 60rem of the record pane (`@max-[60rem]/record`) the words are `sr-only` and a tooltip carries them, so the document number and the status label keep their row. The record header's title column is `minmax(13rem,1fr)` for the same reason.
24. **A cell that holds a name may take three lines; a unit never wraps.** `CatalogPicker clamp={3}` for an item name (the tooltip has the whole text), `clamp={1}` and a `narrow` cell for a unit ("Cái", "Hộp", "Thùng" are never cut at 390). A figure a label already signs is shown without the sign (`shownValue`: "Đã thanh toán 2.000.000", never "-2.000.000"; the model keeps its sign). A server's plain log line (`1/1: 37470000 x 10 = 3747000`) is never printed: it is parsed and written as a sentence (`charges-text.ts`).
25. **A line's party is asked only when the account needs one** (journal, `journal/form.tsx`): a receivable or payable account opens the party picker by itself after the account has been read; any other account says "Không áp dụng" in a muted word. The line's other cells (cost centre, reference, remark) are in its detail panel ([line-details.md](line-details.md)).
26. **A view never prints a raw `true` or `false`** (R2-D step 0, 2026-11-29). A switch that is off carries no information, so its row is left out; one that is on reads "Có" (`dataTable.filter.yes`) or its status word. `readValue` (`accounting/payments/read-value.ts`) is the one reader of a field's value in a document view and returns `''` for `false` and "Có" for `true`, whatever the field's type says; a journal's `readMeta` drops the empty ones. No other raw value either (a UUID, a key like `journalEntry`, `null`): a view reads a link by its name, a choice by its label. `tests/client/accounting-journal-form.test.tsx` ("never prints a raw true or false") and `accounting-r2d-step0.test.tsx` hold it; a new view needs the same assertion on its text.
27. **A card puts a pair of figures on one row; a cell with nothing leaves no label** (R2-D step 0). `DocLineColumn.card` is `'pair'` (Nợ and Có: `basis-[9rem]`, both grow, side by side from 330px of card) or `'full'` (a party: its own row); a cell that renders `null` (a party on a cash line) leaves neither its label nor the footer's amount slot behind. A four-line entry is about one screen and a half at 390, not three. A saved entry's table drops the Đối tượng column when no line names a party, and an account reads as its number in bold then its name, as the form does.
28. **A segmented control wider than the pane is a select there** (R2-D step 0). The journal's kind picker is `DocKindPicker` from 40rem of pane (`@min-[40rem]/doc`) and a select of all eighteen kinds below it (as ERPNext's `voucher_type`): 514px of segments in a 364px pane scrolled sideways. Both are in the DOM and the container query chooses; do not measure the pane in script for it.
29. **"Lấy chứng từ còn nợ" and the allocation follow ERPNext's "Get Outstanding Invoices"** (R1-C2, 2026-11-29; `payment_entry.js`, `allocate_amount_to_references`). The dialog filters: posting date from/to (from today minus 30 days, to today), due date from/to, outstanding greater than / less than, cost centre; "Tự chia số tiền" on by default. A cost centre asked there becomes the payment's own. `allocateOldestFirst` takes what is paid less the deductions over the documents owed, oldest due first, never more than each owes, and takes a return only as far as it makes room (net of taken and given back = paid). Not covered: the "Pay to a customer / receive from a supplier" branch of ERPNext (refunds against returns only).

## The list toolbar (`client/components/list-toolbar/`, job A of "Làm lại 3", 2026-11-29; `docs/design/accounting-ui.md` "Làm lại 3")

One model of filtering for every list: the search, "Lọc", quick tabs, toggle chips, condition chips, "Về mặc định", saved filters, all on the URL. `DataTable` draws it; a list only declares what it wants, and **every option is off until declared**, so a list that declares nothing looks as it did. Import from `#components/list-toolbar` (the package has an `imports` entry); `DocumentListPage` wires it for the accounting lists.

- **Three languages, never mixed.** A **quick tab** (`QuickTabs`) is words with a 2px line under the chosen one: no border, no ground, one value of one field, **no count on it** ("không ghi N mục"). A **toggle chip** (`ToggleChip`, `aria-pressed`) is a light ground (`--muted`), an eye struck through while off, `--accent` and an open eye while on; it has no verb. A **condition chip** is the one `DataTable` already draws (`ConditionChips` = `DataTableFilterChips`): the field in muted words, the value in bold, a ×. **Never use `Button` for a chip** and never a chip for an action. "Lọc" is `secondary` (not the blue `outline`); "Bộ lọc đã lưu", "Về mặc định" and "Lưu bộ lọc" are `ghost`; "Xuất Excel" is the list's own `secondary` button.
- **A condition shows in the one place that holds it.** A tab holds its own conditions (`conditions` of the tab) and the toggle chip a setting, so neither also appears as a condition chip; the applied row lists only the conditions no other control holds. "Lọc" carries no count.
- **Declaring it** (`DocumentListView` or the `listToolbar` prop of `DocumentListPage`): `quickTabs` (`label`, `tabs[{ value, label, title?, conditions? }]`, the first the default, `param` the URL key, `tab`), `hideByDefault: 'cancelled'` (adds the "Đã huỷ" chip, URL key `cancelled=1`; sends `includeCancelled=true` only while it is on), `common` (the field names "Lọc" lists first, in reading order), `suggestions` (up to three one-click conditions), `savedViews: true`. A tab's condition on a choice field with `in` needs the field's options (`filterFields` of the view); a plain string field uses `eq`.
- **Turning the quick tabs off** (the owner once said "bỏ cái lọc nhanh đi nhìn xấu lắm", 2026-11-22): delete the `quickTabs` declaration of that list (the marked block in `invoices/list-page.tsx`, `payments/list-page.tsx`, `journal/list-page.tsx`). Nothing else changes: the chip, "Lọc", saved filters and the server stay. `tests/client/list-toolbar.test.tsx` has the case ("turns the tabs off by leaving out the declaration").
- **On the URL**: `?tab=unpaid&cancelled=1&filter=…&q=…&sort=…&page=2` (the conditions stay under the key `filter` the app already uses, not `f`, and the chip's key is `cancelled`, not `huy`). Any change of tab, toggle or condition goes back to page 1. `useToolbarUrlState` is the one reader and writer.
- **Saved filters** (`savedViews`): a name for a query string of the URL (tab, toggles, conditions; never the search or the sort). The person's own, at most 20, kept in the same record as the column settings (`me/tableSettings/<tableId>`, key `views`); every write of columns keeps the views and the other way round (`saveKeepingViews` in `DataTable`). The tick is on the view whose query equals the URL's now: change one piece and it is gone; there is no hidden "editing view X".
- **"Về mặc định"** (the end of the applied row, shown only when something is away from the default) clears the tab, the toggles and the conditions in one history entry and leaves the search, the sort and the columns. **"Lưu bộ lọc"** shows beside it while that state is no saved view.
- **Cancelled documents are hidden by default** at the server: `GET /api/documents/:type/records` takes `includeCancelled` (`true` or `false`, default `false`; a catalog has no cancelled status and ignores it), the view scope applies the same. A list that does not hide them (the generic list, a search) sends `includeCancelled=true` itself, so what it lists is unchanged. The Excel export of the list adds `status ≠ cancelled` while the chip is off. Server callers of `DocumentsService.list` that leave it out still get every document.
- **"Lọc"** (`AddConditionList`): when a field is `common` or the list has suggestions it lists "Gợi ý", "Hay dùng" (each field with a small note of its kind of data) and "Thêm N trường"; typing searches every field. Other lists keep the plain `FieldList`. Under 768px it is a bottom sheet (`ToolbarOverlay`), same content; the menu of saved filters and the box that names one use the same overlay: a popover from a tablet up, one at a time, `Esc` closes and the focus goes back to the button.
- **The column gear has no column of its own** in any `DataTable` without a row-actions column: it is drawn over the right end of the last head cell, which keeps 28px free for it (`data-slot="data-table-settings-overlay"`), and the filler cell stands last. A table with row actions keeps the gear in that column as before.
- **No cancelled/empty sentence of the page's own**: a list with the toolbar says what it is filtered by and offers "Bỏ điều kiện X" (the last one), "Hiện chứng từ đã huỷ" (only when a search matches nothing and the chip is off) and "Về mặc định".
- `PageHeader compact` is the 40px head of a list or a report (32px tile, 20px name, no description, a `help` slot for a "?" button). `DocumentListPage` uses it for a list that declares `quickTabs`.

## Catalog form shared parts (job 1 of "Làm lại 4", 2026-11-29; `docs/design/accounting-ui.md` "Làm lại 4")

The coordinator confirmed the six rules below ("Luật đề xuất", 2026-11-29); job 1 built what is marked **built**. Job 2 (record drawer: view and edit modes, create form) and job 3 (list, tree, module home, sidebar) are not built yet.

- **Rules applied.** (1) A catalog's create or edit form is at most 1.0 screen at 1440 and 1.4 at 390 while every fold is closed; past that, rarely used boxes go into a fold, never out of the form (**built**, `CatalogFields`). (2) Short boxes sit side by side in a four-part row; a configuration never pairs boxes by hand, the component derives the width from the kind of box (**built**, `field-layout.ts`). (3) One mark for a required box, a red star after the label; "không bắt buộc" is not written, except where an optional box is the rare exception (`markOptional`, below) (**built**). (4) An empty box is not drawn in a view and editing is an action (job 2). (5) A long child table on a phone: one 52px row per line, no label repeated per line, paged by 10, a search box, no `Dialog` per line, in-place expansion (**built**, `LinesSpec.compact`). (6) A child table with no line is one sentence and a button, at most 72px: no `EmptyState` (**built**, every `LinesEditor`).
- **`FormField`** (`#components/overlay`): `required` draws the star (`doc.required` is its tooltip and screen-reader text); `optional` still writes "không bắt buộc" while `markOptional` is on, which it is by default, so the identity dialogs of Users and Roles, the invite and bulk dialogs and the role dialogs read exactly as before. A catalog form passes `markOptional={false}` and `required`. `span` (1 to 4) is the box's share of a `FIELD_GRID` row (`grid-cols-2`, four from 36rem of the form's own `@container/overlay`; a one-part box takes half a narrow row, every other takes the whole row), `fieldName` writes `data-field`. A new form of another module uses `FIELD_GRID` and `FIELD_SPAN` instead of building its own grid.
- **Width by kind** (`client/pages/catalogs/field-layout.ts`, tested in `catalog-form-layout.test.ts`): name 3 beside a code, else 4; code, account or cost-centre number, unit and territory links, dates, percents, days, plain numbers, switches, tax number: 1; sums of money, other record links, choices, short text, phone (override in `config.span`): 2; paragraphs (`text`, description, note, address): 4. `readingOrder` puts the name before the code (the code is "Tự sinh"). `CatalogConfig.form[].rows` is only the order of reading; keep a pair `[a, b]` only for order.
- **Folds** (`CatalogFormGroup.fold` with a `title`, `LinesSpec.fold`): a closed group with its title and, at the right, one line of what it holds ("Doanh thu 511, Chi phí 6417, +2", "Chưa có"). It opens at the start only while a required box in it is empty or it has an error, and **stays as the person left it** (`CatalogFold` keeps the start value; `DocFold` alone would close under the hands of someone who has just filled the required box). Read-only, a fold is not a fold: the title and an open grid when it has content, nothing when it has none. Nothing of a fold is removed: `tests/client/catalog-form-layout.test.ts` holds the fields of every catalog form and the cells of every line table by count and name.
- **A switch is a grid cell**: its label inside a bordered box as tall as a text box, the switch at the right, no "Có" or "Không" (`data-slot="switch-cell"`). Detected by `isSwitch` (a `boolean`, a yes/no choice or a name in `config.switches`).
- **What an empty box will take** (rule 7 of the design, **built**): the box says "Mặc định công ty" (`catalogForm.inheritedShort`), one line at the head of the fold says "Ô để trống thì dùng mặc định của công ty.", and the real value ("635 Chi phí tài chính") is written once, under the box the cursor is in.
- **`LinesEditor compact`** (`LinesSpec.compact`, set for the price lines): under `tableFrom` a line is 52px: its first cell as text on the left (two lines at most), its second as a box on the right (8rem), the labels once above; a tap on the name opens the line's sheet (the item, and the cells after the second) and the ⋮ menu is always on the line; a new line opens its sheet. No block under the line. The lines are paged by 12 (10 under 640px) with a numbered pager (`pageSlots`); the search box is there from the first line; Enter in the price box goes to the next line, across pages. A `LinesSpec` that does not set `compact` is unchanged.
- **A date box says how a day is written** ("dd/mm/yyyy", from `Intl`), never its label again (`DatePicker` no longer falls back to `label`).
- **An item's picture is a box of the item's own form** (`ItemImage`, `ItemPhoto`): one picture an item, chosen, dropped or pasted there by whoever may edit the item, never taken from a comment's file. A reader of an item without a picture sees no block; a line of a short form then shows the default picture of the item's kind ([short-form.md](short-form.md), "Tables").
- **Touch size without a bigger look** (R4 step 0): the picker's × is a 44px button whose visible chip stays 28px; the record header's list link and status button are 44px tall under a finger by padding paid back with a negative margin, so the header does not grow. Measure the rectangle, not a pseudo-element.
- **Payments name a return as a return** (`documentKindKey`): an invoice with `is_return` is "Hoá đơn bán trả hàng" / "Hoá đơn mua trả hàng" in the allocation table, the unreconcile box and "Lấy chứng từ còn nợ"; its negative amount owed stays negative. A payment's totals card hides "Tổng đã phân bổ" when it equals the amount and "Chênh lệch" when it is 0 (`totalsShown`).

## Catalog record drawer: view, edit, delete (job 2 of "Làm lại 4", 2026-11-29)

**Scope:** the reading view, "Sửa" and the create drawer below are the full edition's. A project of short forms has no "Sửa" button: people who may edit type at once and the bar "Đã sửa N ô, chưa lưu" appears after the first change, the others read words, and a record is added in a centred box ([short-form.md](short-form.md), "Catalogs and centred boxes"). The ⋯ menu, the delete dialog and quick create hold in both.

- **A record opens to a reading view, not a form.** `client/pages/catalogs/record-drawer.tsx`: the "Thông tin" tab is a `dl` strip (`CatalogFields` without `onChange`); a field with no value is not drawn (no "–", no "Chưa đặt"), a switch that is off says nothing, a fold with nothing is left out and a fold with content is open without a button. One faint line says how many empty boxes took the default (`catalogForm.view.defaults`). The code is not a box: it sits in the small head line after the type (`RecordPage code`), and a record that exists never shows a code input.
- **Editing is in place** (full edition). The head "Sửa" button (36rem and up) or the key `E` turns the same page into the form (`data-mode="edit"` on `[data-slot="catalog-record"]`), the first box is focused and the data and scroll stay. Under 36rem a sticky bottom bar (`data-slot="catalog-edit-bar"`) carries a full-width "Sửa". Edit mode has a `DocBar` (changes count, errors, "Lưu" Ctrl S, "Bỏ thay đổi" Esc), `RecordPage saveInHeader={false}` so the head has no second Save. Esc with changes asks "Bỏ N thay đổi chưa lưu?" (Stay / Discard); Save returns to the view. No dialog opens for a reading table either; a line opened from it follows [line-details.md](line-details.md) (the panel under the table, `lines-line-panel`, is replaced 2026-12-05).
- **The ⋯ menu is grouped**: print and party reports, a separator (`RecordMenuItem.separatorBefore`), then "Ngừng dùng" and "Xoá". A person without delete permission does not see "Xoá".
- **The delete dialog follows use** (`delete-dialog.tsx`, `GET /api/documents/:type/records/:id/usage`, same rule as the server's `RECORD_IN_USE`): in use, no "Xoá" button at all, the sentence says where it is used and the one primary button is "Ngừng dùng" (toast with "Hoàn tác" for 8 seconds, `UNDO_MS`); not in use, a destructive "Xoá" and a link "Ngừng dùng thay vì xoá". A refusal from the server on DELETE flips the dialog to the in-use form.
- **Create** (`create.tsx`, full edition): a right drawer at 1440 and a bottom sheet at 390 for `createAs: 'drawer'` types (item, item group among them), the name first, the code faint ("Tự động") while the numbering gives it, a `DocBar` with the create button and "Tạo và thêm tiếp" in its menu; after creating the record opens in the reading view. A dialog-form create keeps its "Thêm tiếp" switch.
- **Quick create from a picker** (`catalog-picker.tsx`): the "Tạo …" row only appears once something is typed, and the new form opens with that text in the name; the count footer is gone.
- **Reading-view links are 44px under a finger** (`pointer-coarse:min-h-11` on the `RecordLink` in a value), fold summaries wrap to two lines instead of being cut (`DocFold`), and `CatalogFields` rows are `gap-y-3` with a one-line address box so a customer's edit stays under 0.92 screen at 1440.

## Catalog lists, the account tree and module homes (job 3 of "Làm lại 4", 2026-11-29)

- **A catalog list is `ListToolbar`'s, with nothing permanent besides the search.** No `SortChoice`, no `quickFilters` boxes:
  sorting is the column heads, and ERPNext's "in_standard_filter" fields (`CATALOG_LIST_OPTIONS[..].common` plus the old
  `quickFilters`, in `list-options.ts`) are listed first under "Hay dùng" in the Filter popover. The one field a catalog is
  read by is a quick tab (item goods/service, customer and supplier company/individual, bank account company's/partner's);
  a tab is not a condition, so it never makes a chip. A catalog with no such field has no tab row.
- **"Ngừng dùng" is a toggle chip** (`hideByDefault: 'inactive'` of `DocumentListPage`, URL param `inactive=1`), off by
  default; the status column and the state words appear only while it is on, because a column of "Đang dùng" says nothing.
  `activeConditions(conditions, inactiveShown)` in `list-model.ts` is the one place that turns it into the `active` condition.
- **Select several is on demand on phones and tablets** (`DataTable selectOnDemand`): the cards carry no checkbox until
  "Chọn nhiều" (menu ⋯ or the inline button) is pressed; "Xong" leaves the mode and clears the selection. Tables keep their
  checkbox column. The checkbox element is 44px under a finger with a 20px drawn box (`SELECT_BOX_CLASS`).
- **The account tree** keeps a search box that narrows the tree on a desktop: the matches and the nodes above them show, those
  branches open, the rest hidden, the hit marked in the number and name (`RowFilter.match`, `Marked`); a phone keeps the pick
  list. The type of account has its own column; the status column follows the "Ngừng dùng" chip. Test:
  `tests/client/catalog-tree-page.test.tsx`.
- **Module homes** share `client/pages/catalogs/module-home.tsx`: `ModuleQuickActions` (the create buttons of documents the
  viewer may create) and `ModuleAttention` ("Cần chú ý", one link per figure to the list on the tab that holds those
  records). The figures come from one request, `GET /api/accounting/homeSummary`; a figure the caller may not view is not in
  the answer and so has no row, a zero figure is not listed, and nothing needing attention gives no block. Tests:
  `tests/server/accounting-home.test.ts`, `tests/client/module-home.test.tsx`.

## Round R4-4: what the coordinator saw left after jobs 2 and 3 (2026-11-29, `docs/design/accounting-ui.md` "Làm lại 4")

Each rule is an owner-rejected defect. **States to open** after a change to it: the screen at 1440, 1024, 768 and 390, light and dark.

1. **A catalog list fits its place, and a saved arrangement is the only thing that scrolls it.** With no saved columns the
   width rule (`columnsLeftOut`, `fitColumns`, measured naturals) fits every catalog list at 1440 with the sidebar open
   (1094px), 1024 (903px) and 768 (647px): no sideways scroll, no cut heading, no cut cell, and the name column is the one that
   gives way (it wraps in two lines). Columns leave in the order of `autoHide` (last first, "Cập nhật" before all). The list
   that "scrolled with Người… cut and Tên 357px wide" was read with a _saved_ arrangement (`me/tableSettings/catalogs.item`
   held `hidden` and four dragged `widths`); a saved `hidden` switches the rule off for that table by design ("Cấu hình cột" →
   "Đặt lại" puts it back). Never judge a list's fit on an account that has saved columns: read it with the settings answered
   "none" (`tests/playwright/catalog-list-fit.test.ts` does it for twenty lists at three widths). States to open: the same list
   with saved columns, to see that "Đặt lại" restores the fit.
2. **A figure stands once on a screen.** The Kế toán strip holds Phải thu, Phải trả and Tiền và ngân hàng; "Hoá đơn bán quá hạn"
   is only a row of "Cần chú ý" (a link to the list on its tab). A new strip tile must not be a count that "Cần chú ý" can
   say; Bán hàng and Mua hàng were checked and had no repeat ("Phải trả đến hạn" is an amount, the row is a count of drafts).
3. **A module home on a phone.** The quick buttons are one equal-width column under 30rem (`ModuleQuickActions`), never 2+1
   by the width of their words. The lists of cards are `grid-cols-1` (a grid whose only column is `auto` grows to the
   longest `nowrap` text and pushes a description past the edge); a card's description wraps in two lines (`line-clamp-2`),
   it is not cut with "…". The figure of a "Cần chú ý" row is left-aligned, flush with the heading above it
   (`text-right` in a 32px box made it look indented).
4. **A toggle chip with no tabs is on the toolbar's row** (`ToggleChips inline`, after "Lọc"), never alone on a row above it
   (the account tree's "Ngừng dùng"). With tabs it stays at the end of the tab row.
5. **The sidebar group says "6 mục" at the label's size** (`text-sm`, same line height) so its centre is the label's, and **a
   group the person opened or closed stays so after a reload**: `erp2.navigation.groups` in `localStorage`, by the group's route
   key, every read and write inside `try/catch`; a group holding the selected page opens anyway.
6. **The tick of a phone card is in the code's row** (`card.select` placed inside the first row of the card) so its centre is the
   code's; the 44px hit area grows outward from the 16px box (`SELECT_BOX_CLASS`).
7. **Placeholders and labels carry no ellipsis** ("Tìm theo mã hoặc tên", "Chọn", "Thêm khách hàng", "Gán vai trò"). This
   replaces the old line "an ellipsis means a dialog opens". Only a message of work in progress ("Đang lưu…") and a sentence that
   has one inside keep it. `tests/project/locale-no-ellipsis.test.ts` reads the three locales for it.
8. **A catalog form is at most 1.4 screens at 390 with every fold closed.** The phone's "Tóm tắt" fold is not drawn while the
   page is a form (`RecordPage summaryFold`), the boxes already say it. The customer's phone, contact person, email and address
   are the fold "Liên hệ và địa chỉ" (ERPNext keeps them in its own collapsible "Address and Contact" section); its closed line reads
   the values. Measured at 390: customer 1.55 → 1.13, item 1.45 → 1.35, price list 1.47 → 1.38.
9. **A price list is read with its count once, a figure per line, and in pages.** No "Số dòng giá" summary (the section heading
   carries the count); a price line says "10.793.000", never "10.793.000 VND" (the column heading says VND:
   `LineCell.noSuffix`); from 10 lines the search box is there, from 13 lines (more than a page of 12) the reading table is paged.
10. **A place that names a record is a link.** In the delete dialog each place ("3 hoá đơn bán") is a row link, 44px under a
    finger, to that type's list filtered to this record (`filter=[{field,op:'in',value:[id]}]`, a line field as `line.field`);
    a place whose list the viewer may not open is words. ERPNext lists the documents of `LinkExistsError` the same way.
11. **A table of people or invitations wraps its text columns before it cuts them.** Invitations: the address and the deadline
    are `wrap` columns with a floor (`minWidth`), "Người mời" and "Ngày mời" leave first (`autoHide`).

## Một kiểu ngày ở mọi bề rộng (U11-B11 bước 0)

Ngày hiển thị luôn qua `dayText()` (`client/lib/day-text.ts`): `dd/MM/yyyy` ở mọi bề rộng, không có bản ngắn riêng cho điện thoại và không in chuỗi ISO thô (`2026-11-29`) ra màn hình. Cột ngày hẹp thì cho cột rộng hơn, không đổi kiểu ngày.

## Đầu ngăn bản ghi, khung chứng từ và các bước (U11-B12 bước 0)

Áp cho bản đủ và màn kế toán. Đầu ngăn, bố cục điện thoại và dải tiến trình của bản ngắn theo [short-form.md](short-form.md). Riêng luật 44px ở dòng cuối áp cho cả hai bản.

- Đầu ngăn bản ghi (`record-page.tsx`) là lưới 3 cột ở điện thoại: nút mở rộng, tiêu đề, nút đóng ở hàng một; các nút hành động xuống hàng hai, không bao giờ lẻ hàng. Từ `@xl/record` thành một hàng.
- Khung chứng từ (`DocumentFrame`) có `flex-1` để thanh đáy dính đáy khi form ngắn.
- Các bước vòng đời lấy từ loại: `process.submitLabel === 'confirm'` bỏ "Chờ duyệt", `process.hasExecution === false` bỏ "Đang thực hiện" và "Hoàn thành" (`statusSteps(..., road)`); bước chứng từ đã đi qua vẫn hiện.
- Mục menu "Chọn nhiều" và các mục trong menu "⋯" của bảng cao tối thiểu 44px khi chạm (`pointer-coarse:min-h-11`).

## Màn chỉ xem: năm luật chủ app đã chốt (U11-P1, 2026-11-29)

Ba đợt liền, các màn kế toán vẫn để lọt: ngày ISO thô, UUID thô, ô "—", dấu `*`, chữ hướng dẫn nhập ở chế độ xem. Mỗi luật nay nằm ở **một component gốc**, màn mới không phải nhớ.

1. **Ngày luôn qua `dayText()`** (`#lib/day-text`), kể cả trong bảng, thẻ điện thoại, ngăn và xem trước Excel (`valueText` của `components/excel/model.ts` dùng `dayText`, không dùng `dateStyle: 'short'` vì ra "1/11/26"). Hàm chuẩn hoá về dạng lưu `yyyy-mm-dd` đặt tên `isoDay` (`bank/model.ts`), không bao giờ tên `dayText`, để không ai tưởng nó là hàm hiển thị. Ngày kèm giờ ghi `dd/mm/yyyy hh:mm`.
2. **Dấu `*` không hiện ở chế độ xem.** `DocField` có prop `view`: khi bật, không vẽ `*` và không vẽ hint, bất kể màn truyền gì. `useScreenCells.head` truyền `view={!onChange}`. Một bản ghi chỉ xem thì không còn gì để bắt buộc.
3. **Chữ hướng dẫn nhập không hiện ở chế độ xem** ("Lãi suất % một năm, tính theo…"). Cùng chỗ: `DocField view` bỏ `hint`. Hint chỉ dành cho ô đang nhập.
4. **Ô trống bị ẩn ở chế độ xem** (bản đủ và màn kế toán; khối thông tin của bản ngắn giữ dòng đó và ghi chữ mờ nói ô sẽ theo gì, "Theo địa chỉ của khách", không vẽ dấu gạch). `cells.head` trả `null` khi xem mà ô không có giá trị (đừng vẽ nhãn trên một dấu "—"); `cells.headSwitch` bỏ công tắc đang tắt. Ô mà chính nó là đáp án (một tổng) truyền `keepEmpty`. Mỗi thông tin một lần: khi thẻ tổng đã hiện số tiền thì ô nhập số tiền không hiện lại ở chế độ xem; một dòng trạng thái không nhắc lại con số của thẻ tổng; thanh tiến độ chỉ hiện khi đã trả một phần.
5. **Liên kết tới chứng từ khác hiện số, không bao giờ hiện id.** Dùng `RecordRefLink` (`#components/record-ref-link`): `number` là `undefined` thì giữ chỗ bằng thanh mờ (id không nháy lên), `''` (không đọc được) thì ghi loại chứng từ ("Hoá đơn bán"), còn lại là số. `useInvoiceNumbers` trả `''` khi lỗi, không trả id.
6. **Thẻ số không báo "khớp" khi thiếu dữ liệu.** Ô số dư theo sao kê chưa từng nhập thì để trống (không điền "0"), thẻ "Chênh lệch" ghi "Nhập số dư theo sao kê" và không có số, màu trung tính; chỉ có số mới báo xanh "đã khớp nhau" hay vàng. Như `number_card.js` của ERPNext chỉ tính khi có số.
7. **Một dãy chấm không có chú thích không phải thông tin.** Chứng từ gợi ý khi đối chiếu ngân hàng nêu lý do bằng chữ ("Khớp số tham chiếu", "Khớp số tiền", "Khớp đối tượng"), tính bằng đúng phép so sánh của máy chủ (`MatchReasons`); không khớp gì thì không vẽ gì.
8. **Ô chọn tệp là của app**, không phải ô gốc của trình duyệt (chữ tiếng Anh "Choose File / No file chosen"): `FileDrop` (`#components/file-drop`), vùng nét đứt kiêm nút, hiện tên và cỡ tệp, `input` thật nằm `sr-only`. Màn nhập tệp không hỏi thứ máy chủ chưa làm được (mật khẩu tệp).
9. **Danh sách chọn đi kèm nhãn của người đọc.** `SelectValue` của Base UI in giá trị thô (`date`, `separateColumns`) nếu không có hàm con: luôn truyền `{(value) => nhãn}`.
10. **Dòng thanh dưới ngăn không lặp số đã có ở trên.** Ngăn đối chiếu chưa chọn gì thì không có dòng "Đã chọn 0 chứng từ 0"; số còn lại chưa phân bổ đã ở khối tóm tắt.

**Kiểm tự động:** `tests/client/read-only-screens.test.tsx` giữ từng luật ở component gốc; `tests/fixtures/view-scan.ts` (`scanView`, `viewProblems`) quét một cây DOM tìm UUID, ngày `yyyy-mm-dd`, `*`, ô chỉ có "—" và dùng chung được cho jsdom và Playwright; `tests/playwright/accounting-read-screens.test.ts` quét các màn thật.

**Trạng thái cần mở trước khi báo xong một màn chỉ xem:** bản ghi đã duyệt ở 1440/1024/768/390 sáng và tối; chạy `scanView` trên ngăn; một bản ghi có đủ ô và một bản ghi gần như trống (chỉ có các ô bắt buộc); liên kết sang chứng từ khi chứng từ kia không đọc được; bảng và ngăn đối chiếu ngân hàng với tài khoản mới chưa lưu số dư sao kê; màn nhập sao kê với một tệp tiêu đề tiếng Việt (nhận cột ngay) và một tệp không nhận ra cột (mở bước chọn dòng tiêu đề và cột).

### Thêm sau vòng thao tác thật (U11-P1, 2026-11-29)

11. **Ô trong dòng của bảng gọi tên bằng tiêu đề cột của người đọc, kèm số dòng ("Thuế suất 1"), còn chỗ giữ chữ chỉ dùng tên không kèm số ("Chọn Phòng ban").** `kit.cell(..., { label })` của hoá đơn nhận tên ô khi tên trường của máy chủ khác tiêu đề cột (cột `rate` của bảng thuế là "Thuế suất", trường là "Đơn giá"); `ExtraCell`/`DimensionPicker` có prop `noun` riêng cho chỗ giữ chữ, vì nhãn truy cập "Dự án 1" không được lọt thành "Chọn dự án 1". Ô tài khoản của dòng thuế không có nút xoá, để tên tài khoản có chỗ.
12. **Lỗi của máy chủ rơi đúng dòng đúng ô.** `AccountingError.field` là `lines.<bảng>.<hàng - 1>.<ô>` ([documents.md](documents.md), "A rule's refusal names its reason and its cell"). Bộ kiểm chiều (`validateDimensionsOf`) đặt nó cho phiếu kế toán, nơi một dòng sổ cái là đúng một hàng của bảng (`sourceLine`); các chứng từ khác dựng dòng sổ cái từ mặt hàng, thuế và đối tượng nên lỗi vẫn ở cấp chứng từ cho tới khi bộ dựng của chúng giữ được ánh xạ hàng. Thấy toast chung "chưa ghi sổ được" mà không có dòng/ô nào bị đánh dấu là lỗi, không phải kiểu hiển thị.
13. **Mỗi danh mục có đủ sáu chữ ba ngôn ngữ** (`title`, `description`, `new`, `newTitle`, `emptyTitle`, `emptyText` dưới `catalogs.<key>`), và mọi nhãn menu, tên quyền trang đều dịch được: `tests/client/menu-labels-translated.test.ts`. Danh mục mới của một đợt kế toán ghi chữ vào `client/locales/catalog-words/` rồi trải vào `catalogs` của ba file ngôn ngữ; thiếu thì menu hiện khoá thô `catalogs.dunningType.title`.
14. **Ngăn kéo menu của máy tính bảng vẽ nhóm như nhóm gập**, không như popup của chế độ biểu tượng (`ExpandedNavigation`, xem [shell.md](shell.md)); nếu không, trạng thái gập của nhóm không nhớ được.

**Trạng thái cần mở thêm trước khi báo xong:** mở rộng một dòng bảng và xem chỗ giữ chữ của từng ô; lập chứng từ thiếu điều kiện máy chủ đòi (chiều bắt buộc, tài khoản bị khoá) rồi xem lỗi nằm ở dòng nào; bật rồi tắt công tắc cài đặt mà màn đọc, và xem màn có thật sự đổi.

## Báo cáo kế toán: sáu luật chủ app đã chốt (U11-P2, 2026-11-30)

Mỗi luật nằm ở một component gốc; màn báo cáo mới không phải nhớ.

1. **Mọi báo cáo dài đọc từng trang theo SỐ, kể cả Sổ nhật ký.** Không "Tải thêm", không `IntersectionObserver`: `usePagedReport` (trang và cỡ trang nằm trên URL, `useReportPaging` và `backToFirstPage` khi đổi bộ lọc). Báo cáo trả cả bảng một lần (Số dư theo chiều) thì không có bộ chọn trang; báo cáo máy chủ cắt (Tổng hợp công nợ, Sổ nhật ký) đếm tổng của cả bộ lọc để vẽ số trang.
2. **Bảng phẳng của báo cáo là `DataTable`, không dựng bảng tay.** `ReportGrid` đã gỡ; dùng `ReportTable` (`#components/accounting-report/report-table`): cột khai bằng `ReportColumn` (`header` là chuỗi, `align`, `cell`, `total`, `sort`, `hideRank`), dòng tổng thành `bottomLines` tông `grand`, thẻ điện thoại dựng sẵn. Bảng này có đường kẻ cột, đầu dính, kéo giãn và ẩn cột như mọi bảng khác.
3. **Cột không có gì để nói thì không vẽ.** Cột rỗng ở mọi dòng của trang (Đối tượng, Diễn giải, Thuyết minh, Mã số của R16) bị bỏ, để chỗ cho cột có chữ. Cột chi tiết khai `hideRank` để tự rút khi chật; cột đáp án (số dư cuối, tổng) không bao giờ rút. Cùng luật ở thẻ điện thoại: ô trống không vẽ nhãn.
4. **Mỗi dòng một hành động, một lý do.** Dòng tờ khai có hai số (giá trị và thuế) chỉ có MỘT nút "Chỉnh", hộp thoại có một ô cho mỗi số và MỘT lý do. Không đặt hai nút giống nhau cạnh nhau trong một dòng.
5. **Hai ô chọn cạnh nhau cùng hình thì phải có nhãn.** Ô chọn của thanh lọc báo cáo truyền `named` (`SelectField`): nhãn hiện như tiền tố mờ trong ô ("Năm: 2026"), vì hai ô "2026" không phân biệt được. Dải số liệu (`StatStrip`) dùng 2 hoặc 4 thẻ, không 3 (hai cột dưới 56rem, thẻ lẻ cuối chiếm cả hàng).
6. **Nút bật tắt trong thanh công cụ cao 44px trên màn cảm ứng** (`ToggleChip`: `pointer-coarse:h-11`), không dùng vùng bấm ẩn bằng `::after`, vì ô cao 28px hiện ra vẫn là ô nhỏ. Ô "Dự án" ở dòng chứng từ chỉ hiện khi công ty bật chiều kế toán (hoặc dòng đã có dự án), ở mọi màn nhập: tắt cài đặt thì ô biến mất cùng các chiều khác.

**Trạng thái cần mở trước khi báo xong một báo cáo:** Sổ nhật ký trang 1, trang 2, đổi cỡ trang, đổi bộ lọc (về trang 1) ở 1440/1024/768/390; một trang mà Đối tượng và Diễn giải đều trống; Lãi gộp và lãi ròng, Tổng hợp công nợ, Số dư theo chiều ở bốn bề rộng, sáng và tối (không cuộn ngang ở 768); tờ khai GTGT: bấm "Chỉnh" ở một dòng hai số và ở một dòng một số, lưu với lý do rỗng (bị chặn) rồi có lý do; thanh bên ở 1440 và ngăn kéo 768 (nhóm báo cáo gập đúng, tối đa hai tầng); thanh công cụ báo cáo trên màn cảm ứng đo cao nút bật tắt bằng script.

## In theo mẫu, lượt 2: xem PDF, tên mẫu, bảng thẻ (2026-11-30)

1. **Không nhúng trình xem PDF của trình duyệt vào `iframe` để xem trước.** Chromium headless không có trình xem PDF, Chrome Android không vẽ, Safari iOS chỉ hiện trang đầu. Xem trước PDF là `PdfPages` (`#components/print/pdf-pages`): `pdfjs-dist` vẽ từng trang lên một `canvas`, cuộn dọc, vừa bề rộng khung và vẽ lại khi khung đổi rộng. Có ba trạng thái: đang vẽ, lỗi kèm lý do, nút "Thử lại". Test và Playwright tìm `[data-slot="print-pdf-page"][data-drawn="true"]`, không tìm `iframe`.
2. **Nút "In" mở PDF ở tab mới** (`window.open` ngay trong lượt bấm); trình duyệt chặn tab thì tải tệp về. Không in qua iframe ẩn: điện thoại không in được PDF nằm trong khung.
3. **Tên một thứ người dùng phải đọc đủ (tên mẫu in) không bị cắt "...".** Ô tên dùng `CellStack wrap='full'` (xuống dòng hết cỡ, cả dòng mô tả); `wrap` thường chỉ chặn ở hai dòng, `truncate` chỉ cho ô phụ.
4. **Cột mã/thẻ chữ đơn cách (`font-mono`) có chiều rộng tối thiểu (`min-w-56`) và ngắt ở dấu chấm, không ngắt từng ký tự** (`break-words`, không `break-all`): ở 390 bảng cuộn ngang thay vì bẻ `{d.company.name}` thành cột chữ đứng.

**Trạng thái cần mở:** màn In của một chứng từ và của một lô (6 chứng từ) ở 1440/1024/768/390 sáng và tối, thấy chữ trên trang PDF; quản trị Mẫu in: danh sách (tên dài xuống dòng), ngăn chi tiết, hộp tải lên, ba tab Thẻ dữ liệu, Tiêu đề, Nhật ký.

## Ngoại tệ: bốn lỗi giao diện chủ app không nhận (U-B17, 2026-11-30)

1. Một `DocField` có `span` 4 đặt thẳng trong khung `grid` (không có `DocGrid` bao) làm lưới có bốn cột ngầm: các nhóm gập và lưới đứng cạnh nhau thay vì xếp dọc. Mọi ô của một nhóm phải nằm trong `DocGrid`; ô chiếm nửa hàng dùng `col-span-2`.
2. Tên nội bộ của bản ghi (khoá ghép như `2026-11-20-USD-VND-Selling-Buying`, mã, uuid) không bao giờ làm tiêu đề ngăn kéo. Danh mục khai `recordTitle` (khoá dịch có các trường của bản ghi) và tiêu đề đọc được bằng lời.
3. Cột tỷ giá của một danh mục căn phải, có nhóm nghìn và cùng độ rộng vừa chữ như cột số tiền (khai trong `rates`); tỷ giá căn trái hoặc dính liền chữ số là lỗi.
4. Ô tỷ giá chỉ hiện khi tài khoản hoặc tiền tệ của nó đã chọn và khác tiền tệ công ty. Hai điều kiện cùng phải đúng thì đặt trong một `allOf`: danh sách điều kiện là HOẶC. Ô tỷ giá trống kèm gợi ý "1 = ? VND" khi chưa chọn gì là lỗi.

## Ngân sách: ba lỗi giao diện (U-B18, 2026-11-30)

1. Số cột bên trong một thẻ nhỏ (hai ô chọn trong thẻ nhóm hành động rộng 370px) do bề rộng của thẻ quyết định, không phải bề rộng của trang: dùng `@min-[..]/doc:grid-cols-2` ở trong thẻ làm hai ô chồng lên nhau và nhãn dài xuống dòng lệch. Ô trong thẻ hẹp xếp một cột.
2. Tab thêm vào drawer chứng từ (`extraTabs`) tự đặt lề ngang `px-6` như tab Thông tin; bảng và ghi chú của tab sát mép drawer là lỗi.
3. Tiêu đề cột lấy từ nhãn của máy chủ (`againstLabel`: "Cost Center") là lỗi lộ tiếng Anh; cột đầu của báo cáo dùng nhãn đã dịch của chính lựa chọn bộ lọc.

**Trạng thái cần mở:** màn Ngân sách (thêm, nháp, đã duyệt, đã huỷ), tab Kỳ phân bổ chia đều và sửa tay, dải cảnh báo và dải lỗi vượt ngân sách trên phiếu kế toán, báo cáo có và không có dữ liệu, ở 1440/1024/768/390 sáng và tối.

## Vá giao diện kế toán lặt vặt (P3, 2026-11-30)

1. Một lỗi máy chủ từ chối một bộ lọc (R13: hơn 12 giá trị chiều) nói bằng câu tiếng Việt NGAY DƯỚI thanh bộ lọc, qua `error` của `ReportFilter`; không dựng một khung lỗi riêng trong thân báo cáo (một thông tin một lần, và người đọc đang nhìn bộ lọc).
2. Báo cáo có nhiều ô chọn ở thanh trên cùng giữ MỘT ô chính trên dòng; các ô còn lại là `options` của `ReportToolbar`: bề rộng đủ thì nằm trên dòng, dưới 640px gom vào "Lọc" và hiện chip khi lệch mặc định. Bốn ô chọn xếp dọc ở 390 (báo cáo Ngân sách và thực tế) là lỗi.
3. Nhãn của một ô chỉ tiếng Việt: "Bộ phận", không "Bộ phận (cost center)". Chú giải tiếng Anh trong ngoặc chỉ nằm trong tài liệu thiết kế, không nằm trong nhãn, tiêu đề cột hay chip.
4. Ô liên kết ở chế độ xem đọc "số tên" như bộ chọn viết ("6427 Chi phí dịch vụ mua ngoài"), cách một khoảng trắng; chỉ hiện tên là lỗi. Danh mục có `number` (tài khoản, bộ phận) đều theo luật này trong `useScreenCells`.
5. Một danh sách bản ghi trả `{ data: { items } }`, không phải mảng. Đọc `data` như mảng làm `.filter` ném lỗi, `catch` nuốt, và màn nói "chưa đọc được" dù máy chủ trả đủ (hộp "Lấy khoản quá hạn", bộ lọc sổ tài chính): mọi chỗ gọi `documents/<loại>/records` đọc `data.items` và có test chạm đúng luồng.
6. Màn xem PDF có phóng to: nút + và −, "Vừa bề rộng", chụm hai ngón; vẽ lại canvas theo độ phóng để chữ nét, vùng chạm ≥ 44px. Ở dưới 640px màn In chiếm toàn màn hình.

**Trạng thái cần mở:** hộp 413 của báo cáo tài chính (hộp tự mở hộp xác nhận "Chạy báo cáo nền?"), R13 với 13 giá trị, phiếu nhắc nợ ở 390 bằng chạm, màn In có PDF ở 390 ở 100%, 200% và 300%, báo cáo Ngân sách và thực tế ở 1440/768/390. 5. Một khung đọc không thể là mảng khi API trả `{ data: { items } }`: mock test của danh sách chứng từ phải đúng dạng thật, nếu không test xanh mà màn thật trống (khối lãi lỗ tỷ giá và các liên kết phiếu đánh giá lại từng bị vậy). 6. Phiếu do máy chủ lập bằng tiền công ty (lãi lỗ tỷ giá) có số ở `debit` / `credit` còn số theo tiền tệ tài khoản bằng 0: màn xem và ô tổng phải đọc số tiền công ty, không để bảng dòng trống. 7. Tên của một bản ghi chọn từ danh mục (sổ tài chính trong ô lọc, chip) không bao giờ hiện bằng id trong lúc danh mục chưa tải xong: ô đọc rỗng cho tới khi có tên.

## U-B19: ba loại lỗi giao diện đã gặp (2026-11-30)

1. **"Hôm nay" ở client là ngày của công ty, không phải ngày UTC.** Mọi chỗ cần hôm nay (ngày ghi sổ mặc định, bộ lọc kỳ, đầu tháng, đầu năm) dùng `companyToday()` hoặc `companyDate()` của `client/lib/company-day.ts` (múi giờ `Asia/Ho_Chi_Minh`), không bao giờ `new Date().toISOString().slice(0, 10)` và không `getFullYear/getMonth/getDate` của giờ máy: từ 00:00 đến 07:00 giờ Việt Nam ngày UTC vẫn là hôm qua. Cần ngày của một thời điểm khác thì truyền `now` vào. `tests/client/company-day.test.ts` thử hai phía nửa đêm và quét `client/` tìm mẫu cấm.
2. **Vùng chạm 44px đặt trên chính phần tử, không chỉ trên `::after`.** Mã thẻ, liên kết ghi chú và ô tìm kiếm trong thẻ (`data-slot='record-link'`, `'note-link'`) phải cao ≥ 44px ở màn cảm ứng: đặt `min-height` trên phần tử (khối `@media (pointer: coarse)` của `client/styles.css`); một ô nhập nằm trong khung cao thì `h-full`, không để nó cao 20px bên trong khung 44px.
3. **Gợi ý tìm kiếm phải vừa ô, tính cả tiền tố, không dùng "…".** `searchHint(fields, prefix)` của danh sách chứng từ cắt theo số chữ còn chỗ sau khi đã tính "Tìm theo "; bớt tên trường chứ không cắt giữa chữ.
4. **Không đặt state trong thân effect đồng bộ.** Hook đọc dữ liệu tách `read` và `reload`, đặt state trong `.then` của lời gọi với cờ `live` (`use-journals-by-remark.ts`), không `setState` thẳng trong `useEffect`.
5. **Nội dung một ngăn của trang bản ghi mang lề của chính nó.** Ngăn thêm vào (`Lịch phân bổ`) bọc nội dung trong `px-3 pb-4 @xl/record:px-6` như khối thông tin của `record-page.tsx`; bảng đặt trần thì dính sát mép ngăn kéo.
6. **Ô có/không của một dòng là công tắc có nhãn, ô danh mục của dòng nháp hiện tên, không bao giờ "true" hay id.** `stripCell` / `detail` của hoá đơn dùng `DocSwitchField` cho trường boolean; `kit.info` (`CatalogText`) đọc tên bản ghi chưa có trên trang bằng `useRecordTexts` và để ô trống tới khi đọc xong.
7. **Ô chữ trong bảng chỉ đọc (`ReadTable`) tự xuống dòng, và cột không có dữ liệu nào thì không vẽ.** Ô bảng thừa `white-space: nowrap`, nên chữ dài đè sang cột bên cạnh; ô chữ dùng `whitespace-normal break-words` (số tiền vẫn `whitespace-nowrap`). Cột chỉ rỗng (dòng chưa ghi của nhật ký phân bổ) làm các cột còn lại bị co, nên chỉ vẽ khi có dòng nào dùng đến.

## U-B20-1: bốn loại lỗi giao diện đã gặp ở thẻ tài sản và điều chuyển (2026-11-30)

1. **Ô liên kết trong danh sách và thẻ điện thoại hiện tên bản ghi, không bao giờ hiện id.** Danh sách chung (`document-list.tsx`) đọc `refs.catalogs[<catalog>][<id>]` cho mọi trường kiểu `catalog` (số tài khoản đứng trước tên); thẻ điện thoại (`cardText`) cũng vậy. Màn mới có trường liên kết thì không tự vẽ ô nó mà dùng lại nhánh này; thiếu tên thì để trống, không in UUID.
2. **Trạng thái riêng của bản ghi chỉ hiện khi nó nói thêm điều đầu trang chưa nói.** Thẻ tài sản có trạng thái chứng từ (đầu ngăn kéo) và `assetStatus`; Nháp, Đã duyệt, Đã huỷ đã nằm ở đầu, nên dải trong thân chỉ vẽ nhãn khấu hao một phần, hết khấu hao, thanh lý… Mỗi sự thật một lần.
3. **Ô trống trong bảng dòng ở chế độ xem nói bằng chữ khi dấu "–" đọc như bị thiếu.** `LinesSpec.emptyText` (khoá dịch theo tên trường): ô "Sổ tài chính" để trống là "Sổ mặc định", không phải "–".
4. **Ô giờ bên cạnh ô ngày rộng đủ chữ AM/PM** (`w-36`, không co lại): `type='time'` của trình duyệt kèm đồng hồ cần ≥ 9rem, hẹp hơn thì "AM" bị cắt.

## U-B20-2: ba loại lỗi giao diện đã gặp ở lịch khấu hao, thao tác thẻ và dòng tài sản của hoá đơn (2026-11-30)

1. **Chữ lý do dài trong một cột của bảng không được đè sang cột bên.** Cột "Lý do" của "Lần chạy khấu hao" cho `min-w-0 break-words` và co theo bề rộng còn lại (`fit` nhỏ, `autoHide` ở màn hẹp, thẻ điện thoại cho nó nguyên một dòng), không `whitespace-nowrap`. Cột cần số hay ngày thì giữ `whitespace-nowrap` và có `fit`; cột chữ tự do thì không bao giờ nowrap. Kiểm bằng một lý do dài thật ở 1024 và 768, không bằng chữ ngắn của dữ liệu thử.
2. **Chữ tiếng Anh của máy chủ không bao giờ hiện ra màn.** Một lỗi chạy nền (cột `error` của một sổ việc nền) có thể là mã `ACCOUNTING_*` hoặc một câu Anh tự do. Màn đọc mã qua `docs.errors.<mã>`; không có khoá dịch thì hiện câu chung tiếng Việt, không hiện `error.message`. (Ví dụ cũ là màn "Lần chạy khấu hao", đã gỡ 2026-11-30.) Test: một lỗi không có khoá dịch thì màn không chứa câu của máy chủ.
3. **Ô của một dòng hoá đơn chỉ hiện khi dòng đó cần nó, và ô id không bao giờ hiện id.** Ô "Vị trí tài sản", "Nhóm tài sản" của dòng mua và "Thẻ tài sản" của dòng bán chỉ hiện khi dòng là mặt hàng tài sản (`isFixedAsset`, `depends_on` của ERPNext); hai số giá trị của thẻ trên dòng bán chỉ vẽ khi đã có số. Thẻ lưu bằng id ở chuỗi 64 ký tự: chế độ xem và ô chọn đọc số thẻ qua `AssetLink` / `useRecordTexts`, chưa đọc xong thì để trống.

**Trạng thái cần mở:** tab Lịch khấu hao (thẻ nháp xem trước, đã duyệt chưa ghi, đã ghi một kỳ, lịch thủ công đang sửa), menu Thao tác của thẻ ở bốn trạng thái (đã duyệt, đã huỷ bỏ, đã bán, nháp), hộp Huỷ bỏ / Khôi phục / Tách thẻ / Bán, danh sách Lần chạy khấu hao có và không có lần lỗi, màn Phân ca trước và sau lần lưu đầu, dòng hoá đơn mua và bán của mặt hàng tài sản và của mặt hàng thường, hoá đơn mua đã duyệt có và không có thẻ chưa tạo ("Tạo thẻ"), "Liên quan" của thẻ đã bán và đã huỷ bỏ; ở 1440/1024/768/390 sáng và tối.

## P4: ba loại lỗi giao diện đã gặp ở màn phân bổ và cài đặt (2026-11-30)

1. **Một khối đặt cạnh khung chứng từ bên trong `<fieldset>` flex làm khung mất chiều cao.** Màn tạo (`doc-screen/create-screen.tsx`, `journal/create`, `closing/create`, `allocation/create`) từng đặt thông báo lỗi của lần lưu làm anh em của `document-frame` trong `<fieldset className='flex flex-1 flex-col'>`: lưu bị từ chối thì cả form biến mất (`document-frame` cao 0, ô vẫn còn trong DOM, chỉ thấy dải lỗi). Dải lỗi đặt NGOÀI `<fieldset>`, ngay trên nó, trong thẻ `div` ngoài (thẻ này mang `@container/overlay` để lề 12px/24px khớp khung); `<fieldset>` luôn là con linh hoạt duy nhất. Màn tạo mới có dải lỗi thì làm đúng vậy, và phải mở thử một lần lưu bị từ chối để thấy form vẫn còn.
2. **Cột trống ở mọi dòng thì không vẽ.** Cột "Phiếu kế toán" của tab Lịch phân bổ và của "Các kỳ đã ghi" chỉ có giá trị khi kỳ đi qua phiếu kế toán; ghi thẳng sổ cái thì trống cả cột, nên cột bị bỏ khi không dòng nào có giá trị (cùng cách đã bỏ cột lỗi trống ở U-B19). Bảng đọc mới có cột phụ thuộc một chế độ thì lọc cột theo dữ liệu thật.
3. **Mục chỉ mục nhóm cài đặt cuối trang phải sáng khi trang đã cuộn hết.** `GroupIndex` chọn nhóm theo dải 10% đến 40% từ đỉnh, nên hai nhóm cuối không bao giờ chạm dải và chỉ mục cứ chỉ nhóm phía trên. Khi thẻ của nhóm cuối kết thúc trong cửa sổ thì nhóm cuối là nhóm đang xem (`document` nghe `scroll` ở pha capture, vì trang cuộn trong một khung con).

**Trạng thái cần mở:** Cài đặt công ty và Thiết lập kế toán ở các nhóm "Phân bổ nhiều kỳ" và "Tài sản cố định" (1440, 768, 390, sáng và tối; đường dẫn đúng là `/settings/accounting/company` và `/settings/accounting/settings`, không có `/accounting/company`), tab Lịch phân bổ của hoá đơn đã ghi một kỳ, màn Chạy phân bổ đã duyệt và nháp, và lần lưu Chạy phân bổ bị từ chối khi tự ghi đang bật (form phải còn).

### A report page that opens a drawer must render `<Outlet />` (B20-R, 2026-11-30)

A report whose figures open a record in a drawer declares the drawer as a child route (`assets/:id`, `journal-entries/:id`). The page itself must render `<Outlet />` inside its frame, as the ledger, aging and tax reports do; without it the address changes and nothing opens, with no error in the console. Check by clicking a number in the browser, not only by the test that the route exists.

## U-B20-3: hai loại lỗi giao diện đã gặp ở các màn đánh giá lại, sửa chữa và vốn hoá (2026-11-30)

1. **Ô vừa gõ tự trống khi rời ô.** `after` của ô trong khung màn chạy ngay sau khi ô ghi giá trị, lúc bản nháp "mới nhất" (`useLatest`) vẫn là của lần vẽ trước. Một `apply({ ... })` dựa trên bản đó mà không chứa chính giá trị vừa gõ sẽ ghi đè mất nó: ô "Giá trị mới" của phiếu đánh giá lại hiện 58.000.000 khi đang gõ rồi trống khi Tab. Patch của `after` luôn mang theo giá trị vừa gõ. Kiểm: gõ, Tab, giá trị phải còn và ô phụ thuộc phải tính xong.
2. **Ô chọn trong sheet điện thoại không tự lấy focus.** Ở 390 và 768 bằng chạm, chạm ô chọn tài khoản mở sheet có ô "Gõ mã hoặc tên" chưa được focus; gõ phím ngay sau khi chạm không vào đâu. Test chạm phải điền thẳng vào ô tìm (`getByPlaceholder`) rồi chạm dòng kết quả, đừng dùng `keyboard.type`.

**Trạng thái cần mở:** ba màn mới (`/accounting/asset-value-adjustments`, `asset-repairs`, `asset-capitalizations`, mỗi màn có `new` và bản ghi) và thẻ có nhãn "Đang hỏng", "Đã vốn hoá", ở 1440, 1024, 768, 390, sáng và tối; thẻ gộp nháp có câu nhắc vốn hoá.

## A section's head wraps; a wide action never widens its column (owner defect, 2026-11-30)

At 390 the journal entry's "Các dòng bút toán" head (title, count, a 14rem template picker and the "Nhập nhanh" button) was one non-wrapping flex row. Its minimum width (about 460px) made the section's implicit grid column wider than the phone, so the title broke into four lines, the picker and button were cut, and every line card under it (account, "Có", delete) ran past the right edge. The cause was in the head, not in the cards.

- A head row that holds an action is `flex-wrap`, and its action group is `min-w-0 max-w-full flex-wrap`; the action drops under the title when it does not fit. `DocSection` does this for every section.
- A grid that holds children of unknown width uses `grid-cols-[minmax(0,1fr)]`, not the implicit auto column (whose minimum is the widest child's min-content). `min-w-0` on the grid itself does not help.
- A posting date is locked only where ERPNext has `set_posting_time` (invoices, payment entries). The journal entry's `posting_date` is an ordinary editable date.

**States to open:** the new entry form, the form filled from a template and the reversal form at 1440, 1024, 768 and 390 (touch), light and dark; `tests/playwright/accounting-fix-small-flows.test.ts` checks that nothing inside the drawer is wider than the drawer.

## A group of three small boxes beside a wide one lines up on one row (letter head form, 2026-12-01)

An image field, its alignment (segmented, 2 parts) and its width and height (1 part each) came in the order alignment, image, width, height, so the 4-part row broke after the alignment and image and left width and height alone on the next one, out of line with the alignment above them. Put the wide field first and give it the whole row (`span` 4), then the boxes that belong together fill the next row exactly (2 + 1 + 1). Add up the parts of a group's fields before ordering them.

## One "⋯" per page, a checkbox square that stays clear in dark, tabs that say more follow (sotcuoi, 2026-12-01)

Three defects the audit of 2026-12-01 found in the pictures at 390:

1. **A page has one "⋯" named "Thêm thao tác".** A report at 390 had its own menu in the head and a second one on the toolbar row, both with the same name. A narrow `ReportToolbar` has no menu of its own: it hands "Về mặc định" and "Báo cáo đã lưu" to the report's menu (`useReportExport`) through `client/components/accounting-report/toolbar-actions.ts`, and does not draw the reset button on the applied line (three chips and the row stay under 200px). A screen that stands on the toolbar without a report menu (the reconciliation parameters) keeps the toolbar's own "⋯" (`useMenuHost`). Never put two menus with one name on one screen; the second one's items belong in the first.
2. **A `pointer-coarse:` override of a primitive needs its `dark:` twin.** The checkbox of a card list widens its hit square to 44px and makes the square clear with `pointer-coarse:bg-transparent`, but the primitive's `dark:bg-input/30` and `dark:data-checked:bg-primary` outrank it, so every card showed a dark patch behind its checkbox. When a `pointer-coarse:` (or any state) class resets a colour the primitive sets with `dark:`, add `dark:pointer-coarse:` as well (`SELECT_BOX_CLASS`, `data-table.tsx`).
3. **A strip of tabs that can overflow is a `ScrollTabs`.** The tabs of a settings module (`settings-module-page.tsx`) were a plain scrolling box and read "Kh" at the edge with no sign. `ScrollTabs` draws the › on the side that has more.

**States to open:** every report at 390 with one and with three conditions (one "⋯", the head not wider than the page); a card list in dark at 390 with and without a selected card; Cài đặt kế toán at 768 and 390 (the strip ends in › or fits).

## Smooth interaction budget (owner, 2026-12-02: "mượt nhất có thể")

A click, key, hover or open answers within 100 ms (next frame painted); over 200 ms is a defect. Measure with `scripts/perf/` (run under `flock /tmp/erp2-heavy.lock`, one browser at a time; CPU x4 is the weak-machine case).

1. **A row hover changes only `background`.** Never switch `border-radius`, `box-shadow`, borders or layout on `:hover` of something repeated 50-100 times, and no `transition` on table rows or cells. The audit list (50 rows, CPU x4) lagged because the hover rounded the first and last cell and faded the row for 150 ms: every row the pointer crossed repainted for several frames. Rounded ends are now always on the scrolling cells (transparent until the row takes a background); paint per sweep fell from 1.4-2.2 s to 0.35-0.42 s. Measure with `node scripts/perf/hover-table.mjs` (`PATH_=/settings/audit/events`, `CPU=1,4`, `INJECT_CSS=...` for an A/B of a rule).
2. A selector of the form `body:has(...)` or `:has()` on a hot path is rechecked on every DOM change; keep it to rare, small subtrees.
3. **A box that feeds a heavy form keeps its own text and tells the form once typing pauses.** An amount or quantity inside a form of many lines (the voucher, an invoice, any `DocLines` host) must not call the form's `onChange` on every key: the form redraws every line (20 lines: 120 ms a key on the build, 320 ms on dev, 470 ms on a build at CPU x4). `MoneyInput` and `NumberCell` use `useBufferedCommit` (`client/hooks/use-buffered-commit.ts`): the box shows what is typed from its own state; the form hears the last value 120 ms after the last key, on blur, and (drawn at once, `flushSync`) before Ctrl S. Never defer the form's change with `startTransition` instead: a handler that builds the next draft from the draft of its render loses a change made in another box while the transition is pending (a second click on "Thêm dòng", Tab and type into the next amount). Never read a draft in a timer from the render that set it; the hook calls the newest handler. A new text or amount control inside a line table follows the same pattern. Result on the voucher, 20 lines, build: key 120 -> 16 ms (CPU x1), 472 -> 56 ms (CPU x4); block per 7 keys 1540 -> 203 ms (x4). Test: `tests/client/money-input-buffer.test.tsx`; a test that types and then asserts the form must `await waitFor(...)` or leave the box.
4. **Rows that name the same record share one lookup.** `useOptionNames` joins an identical lookup already on its way (the general ledger asked for one project once per row, 4 requests in 50 ms). A new per-row lookup does the same or reads a list once above the rows.
5. **How to find a slow interaction.** `node scripts/perf/measure-interactions.mjs` (env: `BASE`, `CPU`, `SCENARIOS=list,journal,invoice,report`, `PROFILE=<part of the step label>` writes a CPU profile for `cpu-profile-top.mjs`, `TRACE=<part of the label>` splits Style/Layout/Paint/Script) prints the longest Event Timing entry (click/key; hover events apart), the longest long task and the total blocking per step. Run it on the build (`pnpm build`, then `dist/server/standalone.js` on a copy of the database, own port and Redis namespace) and on dev: dev is 2 to 3 times slower per interaction and loads 660 to 700 modules per page, so a number from dev is only for comparing before and after. Page loads: `scripts/perf/measure-load.mjs` (cold and warm cache, LCP, requests, duplicates), `scripts/perf/measure-pages-all.sh` for the list of main pages.

6. **A new set of more than 40 rows draws in two steps** (perf-client5, `data-table.tsx`, `STAGED_ROWS`): 30 rows in the first task, the rest in the next frame, only once the columns are measured and never for a tree, groups, cards or a selection. A host or test that reads the table must wait for the second step (`toHaveCount`); anything that reads the DOM of every row (a cut-cell check, the measure) depends on `staged` and runs again when it ends. The first draw of a table still measures on every row. A cut body cell no wider than its column's `naturals` entry does not start another measure (it is the place squeezing it, not a wrong measurement).
7. **A table cell never calls a hook that the page already holds.** Nhật ký passes its `labels` to `ActionNameWith` / `ObjectNameWith`; `ActionName` / `ObjectName` (own hooks) stay for single uses. `known()` in `useAuditLabels` caches per `t` and namespace.
8. **No `transition` anywhere under a list (`data-table`) or a lines grid (`doc-lines`)** (perf-client7): primitives carry `transition-colors`, so selecting 100 rows or adding a line started hundreds of fades. `styles.css` turns them off with one unlayered rule; a new primitive used inside a list needs nothing more. Guard: `tests/client/list-no-transitions.test.ts`.

## Rows, custom properties and `:has` on hot paths (perf-client3, 2026-12-02)

1. A multi-line form passes `cellDeps` and `rowDep` to `DocLines`; unchanged rows do not redraw. Every value a cell reads must be in `cellDeps` as a stable reference (memoise `columns`, `refs`, dimension lists; a fresh `{}` or `[]` each render defeats it). A skipped row keeps its old handlers, so a handler writes through the newest draft (`useLatest`, `engine.latest`), never through the draft of its closure. Tests in `tests/client/*row-memo.test.tsx` count cell draws.
2. A CSS custom property set on a container restyles the whole subtree, because it is inherited. Per-frame values (scroll shift) are set on the smallest element that reads them.
3. No `mix-blend-mode` on a repeated element: each one is painted as its own group. `styles.css` overrides the avatar ring to `normal`.
4. No `:has()` in `ui/table.tsx`, any per-cell class, or `styles.css` (`tests/client/dom-markers.test.tsx` fails on one). The 15 rules cost about 2x on drawer, filter and page-size changes (only removing all of them helped), so each condition is a `data-*` marker set from code: `body[data-save-bar]`, `body[data-bottom-overlay]`, `label[data-focus-visible]`, `[data-slot='input-group'][data-control-focus]` (`client/lib/dom-markers.ts`); `data-has-description` and `data-tone` on toasts (`client/components/app-toaster.tsx`, which repeats `ui/toast.tsx`'s list; keep it in line after a CLI update); `data-has-record-link` on the cell (`RecordLink`); `data-next-selected` on a row (`DataTable`); `data-has-badge` on a navigation item; `data-with-action` on an `Alert` that has an `AlertAction`, `data-with-media` on an `AlertDialogHeader` that has an `AlertDialogMedia`. A new condition of this kind gets a marker too. Check a change with `scripts/perf/has-ab.mjs` (rewrites the marker rules back to a `:has()` form in the same page and compares screenshots).
   5c. A question dialog opened from a heavy page (record drawer, long form) keeps its open state and what it loads in its own component; the page holds a ref and calls `ask()` (`PostingConfirm`). State in the page draws the whole page on each step of opening (the drawer drew three times per Duyệt). `useSyncExternalStore` snapshots run on every render: never call `getComputedStyle` or read layout in one without caching (`dockedSnapshot`).
   5b. A cell of a plain table must not read the row's selection: body cells are memoised and only the selection column's cell is given `selected` (`DataTableBodyCell`); a cell that needs it would not update on select-all.
5. Readers that start together (`useListData`) share one in-flight request; a write announces `announceDataChange`, which starts a new epoch so nobody reads stale data.

## Inbox rows and chips (2026-12-03, `.agents/rules/inbox.md`)

- A list row whose rows can be picked keeps its checkbox column drawn at rest in the roomy desktop and drawer layouts,
  with the unread dot slot beside it; an empty left column reads as a missing control. **Exception, the dense two-column
  list (Inbox from 1024 px, owner 2026-12-04 "ổn rồi đó làm đi")**: the box takes the place of the row's icon tile on
  hover, on a checked row and while any row is checked (as Gmail does), so no empty column stays; the key X still picks.
- A filter chip that stands for a kind of thing is a coloured icon tile plus the label plus its count (the same
  `chipCounts` that feeds the rows, so chip and list never disagree). A chip row that can overflow scrolls sideways with
  the last chip ("Quá hạn") still reachable.
- A long list (200 rows and more) draws blocks near the screen only (`WindowedBlock`); the open row's block stays drawn.
- A text box that filters a long list lives in its own component and hands the page its text only after the typing
  pauses; a keystroke redraws the box, not the list.
- A drawer repeats nothing its header says: one title, one subtitle line, then blocks; a block with nothing to show is
  not drawn.
- Never pin a group title inside a list (owner defect 2026-12-04, Inbox on iPhone: a sticky day header hid the only row
  of its day). Group titles scroll with their rows. On a phone the fixed top of a list page is at most one thin row (48 px);
  the page title, filters and chips scroll away with the list. A row whose tap goes to its page gets a 44 px button to read
  its message. States to open: a list with several groups of one row each, scrolled at 360, 390 and 430.

## Dense list rows: no permanent buttons, repeated notices merged, the open row always shown (Inbox v3, owner 2026-12-04)

Defects the owner named on the Inbox shot ("ui/ux thấy khó chịu ghê ta"), now rules for any dense list:

- **A dense list row (about 56 px, two lines of text) carries no permanent button.** Its actions are small icon buttons
  with a name and a tooltip, drawn in the time's place only on hover, on the selected row and while a button has the
  keyboard (`group-hover:visible`, `group-data-[selected=true]:visible`, `group-focus-within:visible`; never `:has()`).
  A "Tải tệp" or "Mở" on every row made rows 120 px tall and showed six rows per screen.
- **Notices that repeat merge.** The same kind, the same title and the same source on the same day are one row with an
  "N lần" label and the newest time; reading or deleting acts on all of them and the reading pane lists each one. Seven
  "Đã xuất xong: Sổ cái chi tiết" rows in a column is a defect.
- **The open item is always drawn open and in view.** The list and the pane never disagree: the open row is highlighted
  (also when it is a merged row), scrolls into view when opened by address, J/K or Back from a record, and a filter,
  tab or unloaded page that hides it steps aside (`inbox.md` rule 23). States to open: `?item=` of an old message of a
  merged row, of a message several pages down, and of one the current tab hides.
- **A reading pane is never nearly empty.** It has the kind and time, the large title, who it is from, one row of
  buttons whose first says where it leads ("Mở PDN-2026-00042", "Tải tệp"; never "Mở nơi thông báo nhắc tới"), then the
  real content as cards; a card with nothing to say is not drawn.
- **The head of a list column is thin**: tabs with small counts and the icon buttons on one line, the search, then small
  chips that wrap onto the next line (never cut). No title (the app bar has it), no sentence repeating a tab's count, and
  no permanent strip of keyboard shortcuts at the bottom (they live behind "…" and the `?` key).

## Owner's review of 2026-12-05: line tables while editing

The owner opened a draft sales invoice (HDB-2026-01030, 1780px, drawer expanded) and said "rất nhiều chỗ như này, ui/ux làm kiểu gì mà tởm lợm thế". Every rule below is held by `tests/client/doc-lines-edit-rows.test.tsx` where code can hold it, and by the in-page audit in `storage/ui-workflow/line-edit-sweep/` (the script that found them: a list of the states below, the checks it runs on every table of every screen).

A table of a short form follows [short-form.md](short-form.md), "Tables", where it differs: a line there has no ▸ and no panel, a cell has no box of its own, the last column holds copy and bin, and an item's name is one line, whole on hover, with its description under it. What is said below of dragging a column's edge, the settings box and its button holds in both.

- **An editing row carries no sub-line** (full edition). Small text under an input ("Nhóm mặt hàng: [smoke] Nhóm" under the item picker) made that row taller than its neighbours and lifted the picker off the other inputs; `planDetails(details, { editing: true })` sends every read-only text to the panel's "Thông tin", so the sub-line exists only on a table that is read (`DocLines mode='view'`, `LinesReadingTable`).
- **The actions column is as wide as the buttons it holds, worked out and never typed.** `actionsTrack(count)` is `count * var(--doc-action)` plus gap, cell padding and the column line, and `--doc-action` follows the pointer (28px, 44px under a finger). Since the owner's third review (2026-12-06) the column holds **the bin only**: the arrow that opens a line's panel is a small ▸ **before the line's name**, in the name cell (24px with a mouse, 44px under a finger, its slot reserved even for a line with no panel, so names align). The bin is drawn faint (`opacity-40`) and full on row hover or focus, always full under a finger (`pointer-coarse`).
- **The name column has priority; nothing crosses a column line.** The quantity column is `minmax(9rem,max-content)` and the cap sits in the unit's own box (`max-w-[8.5rem]`, so about 14rem for the column): a usual unit (up to 16 characters, "[smoke] Cái") is on one line and the row is one line high; only a longer unit wraps (two lines) inside its box and cannot squeeze the item's name (13rem at least, `minmax(13rem,1fr)`); the unit's arrow stays inside its box. A cap in the column's track instead of the box made short units wrap while the name column had 500px to spare (owner 2026-12-06). The guards are `tests/client/doc-lines-edit-rows.test.tsx` (no `max-content` on a column that holds a picker) and `tests/playwright/line-table-cells.test.ts` (no control extends past its cell, measured with `getBoundingClientRect`).
- **A line whose item is chosen shows its name as text; the picker box is for a new line.** A bare `CatalogPicker` with a value has no frame and no arrow until hover or focus (faint under a finger); an empty one shows the framed picker (record-layout.md rule 23).
- **Line tables can be arranged by the person** (ERPNext's grid does: `save_column_width`, `GridView` settings; owner 2026-12-06): an edge on every header cell drags the column's width (mouse, touch strip of 24px, Left/Right arrow keys on the focused edge, Shift for a bigger step; `ColumnResizer`), and the button at the header's RIGHT corner (same `Settings2` icon, size and style as a list's, in the actions column's head or over the last column's head) opens the same `ColumnSettingsDialog` as a list (show/hide, order, width, "Dính", "Về mặc định"). Kept per person under `/api/me/tableSettings/:tableId` (the table's `tableId`, else `lines.<column keys>`). The name column and any column marked `required` cannot be hidden; in the full edition a hidden column's cell stays reachable in the line's panel (group "Cột bị ẩn"), so a required or wrong value is never lost; a short form has no panel, so the column is shown again from the settings. Under 768px (cards) there is no resizing and every column shows. Held by `tests/client/doc-lines-columns.test.tsx`.
- **A chosen value is never cut by a box the column did not measure.** A unit box fixed at 4.25rem showed "[sm…" for "[smoke] Cái"; the unit's box takes the room its column leaves and wraps (clamp 2) with the tooltip for the rest.
- **Every input of a row has one height and one centre line.** The picker used `py-1.5`, which made one line 34px beside inputs of 32px (44px under a finger: 46 beside 44); a one-line picker is now exactly the minimum (`py-1` / `py-2.5`), and a cell never adds a line of its own that the others do not have.
- **A text column that holds a picker or a select is never under 11rem** (`TEXT_COLUMN_MIN_REM`, `trackOf`). An account in a 9rem column wrapped to eleven lines of one word ("Phải / thu / nội / …") and a select showed "Trên số tiền chi ra" as "Trên số tiền chi r…": the cell's box needs the account number, a few letters and the arrow before any word of the name fits.
- **One column-settings box, and its button sticks to the table's end (owner 2026-12-06).** `DataTable`, `DocLines` and `LinesEditor` open the same `ColumnSettingsDialog`, with the "Dính" (pin) box on every column and the same footer sentence; a line table has no sentence of its own. A pinned column of a line table sticks at the sum of the pinned widths before it (the row number column goes with them); settings are kept per person with the widths. The `Settings2` button is in a last column of its own in `DocLines` (`position: sticky; right: 0`, head background, left rule), and in `DataTable` it is moved back to the visible edge by `--gear-shift` (set on the scroll container). `LinesEditor` never scrolls sideways, so a pin there is kept but has nothing to stick to. The box never opens with an error: a width measured under 64 shows 64 and stays unsaved unless changed (`tests/client/data-table-widths.test.tsx`).
- **The tick column is 40px (44px under a finger) and the box stands in the middle of it (owner 2026-12-06).** The column was measured as its cell (26px: 16px box + 10px padding), so the column line ran over the box and the next column's text was 10px from it. `selectColumnWidth()` in `data-table.tsx` fixes the width whatever the cell measured, `styles.css` ("Selection column") centres the box on both axes and removes the cell's padding, so 12px of cell stand on each side and the head's box is in line with the rows'. Only `DataTable` draws a tick column (the other `Checkbox` uses are lists, not tables). `tests/playwright/select-column.test.ts` measures box and text against the line.
- **A heading and a text cell are never cut with "…" (rule 22).** The journal list showed "Ngày hạch to…" and "Phiếu thanh lý tài …": a sortable heading's text is now `line-clamp-3 whitespace-normal` (the column is still measured by the whole heading, so it wraps only when squeezed), and the document list's text, catalog and choice cells are `line-clamp-3 break-words` instead of `truncate`.
- **A usual unit stays on one line (owner 2026-12-06).** The invoice's quantity cell is a 3rem number box and an 8rem unit box (`w-32`, shrinks, never spills); a line-clamped button measures narrower in the column's `max-content` pass than it draws, so its width is fixed rather than measured. `tests/playwright/line-table-cells.test.ts` measures at 1440 and 1780 that nothing crosses its cell and the quantity cell is one line.
- **A note cell of a line table is one line high and grows with what is typed**, like the inputs beside it; a 56px textarea beside 32px inputs made one row of unequal boxes.
- **A card shows no label over nothing and no strip with only a bin.** A figure not worked out yet returns `null` (no cell at all); a card with no amount has no bottom bar, its bin stands beside the number and the arrow; a picker in a card wraps its whole value (`in-data-[layout=card]:line-clamp-none`), the clamp and its tooltip are for the table.
- **Nothing under an input but its error.** Help, group names and "from the head" texts go in the label or the panel; a row's height is the same whatever the line holds.
- **A button, an icon or a value is never half drawn.** A control wider than its cell, or hidden by the cell's `overflow`, is a defect found by the audit (`control clipped`, `control spills out of its cell`), not by eye.

**States to open for line tables while editing** (every table of `DocLines` and `LinesEditor`, new record, one line added, every picker filled with the longest real name, `[smoke]` and `[e2e]` data): 1780 (drawer expanded), 1440, 1280, 1024, 768 and 390 by touch, and dark at 1440 and 390; close-up of the table at each width, then the in-page audit (text cut, control clipped, inputs of one row not one height or centre line, a sub-line in an editing table, touch targets under 44px, header, actions column and add row on the columns, sideways scroll). Run `node` over `storage/ui-workflow/line-edit-sweep/` the way its README line says.

## Owner's review of 2026-12-11: an overview is not a second menu

**Tổng quan không liệt kê lại trang của phân hệ.** The owner found the overviews "nhồi mọi thứ": below the diagram,
reports, figures and attention list came the documents, tools and every catalog with descriptions, then "Mọi lối vào"
with every page of the column again, about 4,000 px at 1440. Then the owner had the figure tiles (Phải thu, Phải trả,
Tiền và ngân hàng; catalog counts) taken off, and then the three quick-create buttons and the reports column, asking for
the page to be redesigned. An overview holds the process diagram, "Cần chú ý" and "Mới cập nhật". Do not add a block
that lists a module's pages, reports, catalogs or settings, a strip of figure tiles, or a row of create buttons.

**Sơ đồ phải thẳng hàng.** The first diagram was rejected as messy: boxes of different widths and heights, names on two
and three lines at 1440, a step drawn twice. The approved form (direction B, after MISA's "Quy trình" screen): one card
per flow, a large icon with the name under it, equal grid cells, icons of a row on one line, right-angle arrows, every
name on one line from 1024 up and at most two on a phone.

**States to open**: all five overviews at 1440, 1024, 768 and 390, light and dark; a step hovered and focused with the
keyboard; "Cần chú ý" and "Mới cập nhật" loading, failed and empty.

## Owner's review of 2026-12-11: a menu column shows group rows, and a group shows a panel

**Cột cấp 2 chỉ hiện dòng nhóm; rê chuột vào nhóm thì hiện bảng như bảng con trên thanh.** The owner rejected two
columns: rows like "Ngân hàng 13 mục ›" that had to be clicked open, and then every page of every group listed (66 rows).

- No folding group with a count, and no column that lists every page of every group.
- A long group is one row (icon, name, ›). Under a mouse, resting on it opens the flyout's panel for that group: reuse
  `ModuleFlyout`, never a new panel style. A click or Enter opens it too.
- Where nothing hovers (tablet drawer, phone sheet) a tap slides to the group's list with "‹ <module>" on top; nothing
  unfolds in place.
- The row holding the page on screen is marked, and so is the page inside the panel or list.

Rules and files: [shell.md, "A group is one row with a panel"](shell.md#a-group-is-one-row-with-a-panel-owner-2026-12-11).

**States to open**: Kế toán's column at 1440 with the pointer on every group; a page deep in a group (Sổ tài chính) loaded
directly, at 1440, 1024, 768 and 390 (the group's list), light and dark; System settings' "Kỹ thuật" near the bottom of
the window.

## Owner's review of 2026-12-12: settings modules and their drawers looked sloppy ("nham nhở")

The owner circled Quy trình duyệt, Đánh số chứng từ, In ấn, AI and Tình trạng hệ thống, and showed the "Thêm bước
duyệt" drawer as the example. Each session had built its own drawer frame, choice cards and error boxes, and review only
checked folds, overflow and errors. Full defect list: [docs/design/soat-nham-nho.md](../../docs/design/soat-nham-nho.md).

- **Smart and short, not more words** (owner, same day: "thông minh hơn, tiện dụng hơn, dễ hiểu và dễ dùng, chứ không
  phải nhồi nhét một đống chữ"). No explanation paragraphs and no help line under fields: when a field needs explaining,
  change the field (clearer label, ready-made choices, an example inside it). Fill the usual value, put rare options
  behind a switch, pick instead of type, preview the result instead of describing it.
- **Lively with meaningful icons and colour** (owner, same day: "thêm icon… phối màu sắc cho sinh động"): an icon
  replaces words where a picture carries the meaning (approver kind, Word/Excel file, status, number pieces, status
  rows), and each group or kind keeps its own tinted icon tile. Icons differ by meaning; one identical icon on every row
  is still noise. Colours only through semantic and chart tokens, readable in dark mode.
- **A condition reads as a sentence, not a query builder** (owner, same day, on "Thêm trường hợp" at 390: "không được
  thông minh và ui/ux nó kì vãi"): "Tổng thanh toán [trên] [500 triệu ₫]", operators in words by field kind, values
  picked from real lists, the main money field and "trên" preselected with one-tap amount suggestions and "500tr"
  shorthand. One compact row per condition with its delete at the row's end, no box around it, "+ và điều kiện khác" as a
  small link; on a phone the sentence wraps, never three full-width selects stacked.
- **One drawer frame.** Head row: title (one line, ellipsis), then expand and close buttons on the same row, aligned with
  the body's edge. Foot: "Huỷ" plus the primary button, on the same side at every width; the body keeps room so the foot
  never hides its last line. A create or edit started from a module page opens in this drawer, never a separate page
  that loses the module's tabs and breadcrumb.
- **Choice cards are radios**: a visible radio mark, equal heights across a row, a clear selected border and fill.
- **Errors sit under their field** and appear after the field is left or on save, never as a separate red box the moment
  an option is picked.
- **A read-back sentence** is a muted summary block just above the foot, not a bordered box styled like an input.
- **Small numbers use a narrow number input** with steppers, never a full-width text box.
- **Nothing repeats on every row**: the same icon, sub-line, badge or pair of badges on all rows of a list is removed;
  show a badge only when the row differs (Ngừng dùng, Mẫu riêng).
- **At most two border layers**: page card, then dividers inside it; no card in card in card.
- **The shared page tab strip on top, no page header block under it** in the five settings modules (Quy trình duyệt,
  Đánh số, In ấn, AI, Tình trạng hệ thống; superseded the same day by docs/design/lam-lai-5-module.md): the breadcrumb and
  tab already name the page, so no icon tile, title and description sentence; the primary action sits at the right of
  the content's toolbar. A filter on a list is a control in the list's toolbar, never a second tab strip. Content keeps
  standard space below a tab strip.
- **Users read examples, not codes**: a pattern like `{YYYY}-{#####}` shows as `PT-2026-00001` with how it is read.
  Words a user does not use (phiên bản 1, Cách quyết, Bỏ qua nhóm, Việc kéo theo lỗi) are rewritten in plain words.
  Read-back sentences must be grammatical for every choice ("Dùng khi luôn luôn" was not).
- **Status words only when true**: "Đã lưu hết" does not show on a new form with nothing saved.
- **Phone top bar title is one line** with an ellipsis.

**States to open**: every drawer and dialog of these modules empty, filled, with an error and saving, at 1440, 1024, 768
and 390, light and dark; every list with many rows and with none. Look at each screenshot yourself before reporting.

### Drawer frame and square segments (docs/design/lam-lai-5-module.md, "Phần chung", 2026-12-12)

- **The head is one row**: expand button, title (one line, ellipsis) and close button on one centre line, the title's left edge on the body's (`route-overlay.tsx`; only the identity dialog and a bare drawer without a record head keep corner buttons). A drawer title is a short noun ("Bước duyệt"), never a sentence or a name the person typed; a name the person may change is a field inside the form.
- **The foot is `DrawerActions`** (`#components/overlay`): "Huỷ" then the primary button on the same side at every width, a muted summary sentence above it, an error alert above that. Errors under fields show after the person leaves the field or presses save, never while its list is open (`ChoiceSelect` holds `aria-invalid` back while open). Toasts stand above the foot (`AppToaster`), never over it. `FormDrawer` is the state-driven version for a form that is not a route.
- **`SegmentedButtons`** is for two to four short choices: sized by its words, joined buttons whose outer corners take `--radius-control` (8px) and whose joins are straight, the chosen one a tinted fill with a primary border, never a solid block or a pill. Never square outer corners: "không viên thuốc" means not round-ended, not sharp (owner defect 2026-12-12, "nhọn hoắt"; it broke [Control shape](#control-shape-and-touch-size-owner-order-2026-11-21)). States to open: any page with a segmented choice, look at both outer ends. The boundary nodes of the flow diagram are rounded rectangles too.

## Words help, they are not cut (owner order 2026-12-12)

The "ít chữ" principle of the settings redo (no description under a title, no hint under a field) is withdrawn: the owner found the screens harder to use with each cut ("bạn loại bỏ nguyên tắc ít chữ đi, chứ càng điều chỉnh nó càng khó dùng quá"). A short line saying what a page or tab is for, a hint under a field saying what to enter, an example or what a choice causes, full labels without abbreviations, buttons with words, and an empty state that says the next step are all welcome. Avoid only long paragraphs that repeat what is already visible. The same day the owner also rejected the opposite excess ("sao bạn nhét quá nhiều thứ vào vậy bỏ bớt đi", on a 3-line paragraph under a tab and stat tiles repeating the rows below): a tab's description is at most one short line, each fact appears once per screen, at most four stat tiles with one short sub-line each, a field hint only where a field is easily misread (principle 16 of `docs/design/vong-3-day-dan.md`). A screen is also never left bare: fill its space with useful information (principles 9-15 of `docs/design/vong-3-day-dan.md`).

## Conditions are sentences (shared editor)

Every "when" in the application (approval flows, numbering series' "Áp dụng khi") uses `client/components/condition-sentences.tsx`: a row reads "Tổng thanh toán [trên] [500 triệu]", tests are worded by the field's kind, delete sits at the end of the same row, a second one comes from "+ và điều kiện khác". A page describes its fields (`SentenceField`: family, ref, options, optionsSource, money), narrows the tests with `opsFor`, and passes its own person picker through `renderPeople` (components never import pages). Never build a Trường/là/Giá trị row by hand. Process adapter: `client/pages/settings/process/condition-rows.tsx`; numbering adapter: `ConditionsEditor` in `client/pages/settings/numbering/series-drawer.tsx` (no "Luôn": a non-default series needs a condition).

A catalog page under a common tab strip (`CatalogPlace.headless`, set in `client/pages/catalogs/modules.ts`) draws no head block; its "Thêm…" button stands at the right end of the toolbar row (icon only below 1024px).

## One vertical scroll per screen; nothing sticky covers content (owner, 2026-12-13)

Owner, on the Quyền tab of a role: "cách sắp xếp các layout nó cứ chồng chéo tệ lắm luôn ấy". A table sat in a short scroll
box of its own (horizontal bar, a sticky head over a half-cut row) with a second list under it, so two things scrolled
inside one page.

- A screen has one vertical flow of scroll: the page (or the one pane that is the page). No short box holding the main
  table or list inside it. A table grows with its rows; only a table wider than the screen scrolls sideways.
  **Exception, the short frame from 900px of pane** (owner 2026-12-22): the drawer does not scroll, the line table takes
  all the height left and scrolls inside its frame, the totals strip and the foot are always in view, and a wheel over a
  table that has reached its end is never stuck. Under 900px the whole screen scrolls as one.
- A sticky head sticks only while the page scrolls and never covers text: it has an opaque background and the row under it
  starts below it.
- Blocks of one kind use one presentation: all subsystems are cards, or all are rows, never a table for some and a card
  for another.
- A side panel that opens beside content makes the content reflow (columns drop, cards re-wrap) or overlays it; it never
  squeezes a table until the head overlaps text or a scrollbar appears.
- A hint strip is one line and a button; it does not take a band as tall as the content it comments on.

## Fields line up on the grid: half-row boxes under half-row boxes, switches on the box line (owner, 2026-12-15)

The owner saw this in many modules. In the bank account form, the "Là tài khoản của công ty" switch (one quarter) sat beside "Loại tài khoản" (half). Two things went wrong:

- The half-row select spanned parts two and three, so its box stood out of line with "Ngân hàng" and "Số tài khoản" above it.
- The switch box sat on the label line of its neighbour, not on its box line.

The rules for every form built on `FIELD_GRID`:

1. **A half-row field (2 of 4 parts) starts on part one or part three.** After a lone quarter cell, it moves to part three and the second part stays empty.
2. **A bare switch drops one label line when it shares a row with labelled fields.** A bare switch is one whose words sit inside its box, with no label above. The drop is the 13px/20px label plus the 6px gap, so its box lines up with their boxes. A row of switches only does not drop.
3. **Both rules hold at both widths.** In the four-part grid, and in the two-part grid under 36rem of the form's own width.
4. **A switch in a titled group fills its row (owner, 2026-12-20).** On the item form, Biến thể, Phân bổ nhiều kỳ and Tài sản cố định each showed a title and a quarter-wide switch with the rest of the row empty, and the labels wrapped ("Phân bổ / doanh thu"). In `CatalogFields` a bare switch under a group title takes the whole row (label left, switch right, like the record's side column); the fields that depend on it (months, asset category) show under it when it is on. A form must never leave a row mostly empty beside a lone switch.
5. **An empty catalog box in a form says only "Chọn" (owner, 2026-12-20).** The label above it names the field; "Chọn đơn vị tính" was cut in a half-row box. A bare cell of a table already did this; a catalog form passes `placeholder` for the same.
6. **An amount is an amount everywhere (owner, 2026-12-20).** "Đơn giá dự phòng" of an item showed `125000`: a money field uses `MoneyInput` (grouped by thousands read and typed), never a bare `Input`.
7. **A group of one field named like the group has no title (owner, 2026-12-20).** "Ghi chú" over "Ghi chú" says the word twice; `CatalogFields` leaves the group title out and the field's label stays.

Do not pair fields by hand in a configuration to fix a row. The placement is computed:

- The catalog form (`client/pages/catalogs/fields.tsx`) packs its cells with `placeCells` (`client/pages/catalogs/field-layout.ts`) and applies the classes from `placementClass`.
- Any other form that puts switches or mixed spans on `FIELD_GRID` must use the same helper.

**States to open before calling a form done:**

- a form with a quarter switch followed by a half-row field;
- a form with a half-row field followed by two quarter switches;
- each one at 1440 and at 390 (two-part grid).
- a titled group made only of switches (item: Biến thể, Phân bổ nhiều kỳ, Tài sản cố định) at 1440, 1140 and 390: no empty stretch of row, no wrapped label;
- the item form at 1165: no empty box with a cut placeholder, every money figure with its dots, no group title repeated by its only field;
- a record with a side column at 1140 and 1165 (the column appears from 64rem of the record's own width): no value flush to the right edge, no cut text, whether the scrollbar is classic or overlay.

On each, check that the left and right edges of every box line up down the form.

## Mua hàng chạy thử công ty mới, Kế toán tắt (owner order 2026-12-18; `storage/ui-workflow/mua-hang/thu-cong-ty-moi/phat-hien.md`)

- **A catalog shared by several modules is listed under a module that is on** (the home's "Phân hệ của bạn", `home/welcome.tsx`
  `sharedUnderOpenModule`): with Kế toán and Bán hàng off, Bảng giá, Chứng từ thanh toán and Tài khoản ngân hàng are Mua hàng's, never a
  group named after a part the person cannot open. A line with no page to open is left out: every line shown can be pressed.
- **The "Cần xử lý" cards are drawn only when they hold work the greeting strip does not.** The card "làm trước" counts in `total`
  but is not in `groups`: a heading "1 việc" with a full bar over a line that says there is none is a defect (`home/todo.tsx`).
- **When a draft shows its bar.** Full edition: after the first change (order, receipt, request, quotation, payment, purchase invoice); a
  refusal with something to show (`page.errors`) and, on a phone, the send step the head no longer holds keep it, and a new document keeps
  its bar. Short edition: a document form has its foot from the moment it opens, a saved draft included; a screen that is only read has none.
- **After a step of a record (Xác nhận, Huỷ, …) the list behind the drawer reads again**: `RecordPage.runStep` announces
  `documents/<type>`; a drawer never leaves "Nháp" on a row whose record moved on.
- **One word for the purchase chain: "Xác nhận"** on the button, in the question and in the notice, for the order, the receipt and the
  invoice (`accountingDocument.confirmPurchase`, `PostingConfirm` `wording='purchase'`). "Duyệt" stays the books' word.
- **Items without Bán hàng say nothing of selling** (`catalogs.item.descriptionBuying[Plain]`, `emptyTextBuying`).

**States to open before calling such a screen done:** Kế toán and Bán hàng off, a new company with no data; each draft of the chain
opened with no edit (full edition: no bar; short: the foot), then after one edit (bar); the list behind a drawer after "Xác nhận".

**Thanh tiến độ và số trong khối tóm tắt không đổi màu theo ngưỡng** (duyệt ảnh Bán hàng đợt 1, 19/12/2026). Thanh tiến độ, thanh "Đang dùng / Hạn mức" và con số bên cạnh dùng màu chữ thường và `--primary` dù đã đầy hay vượt; chuyện vượt ngưỡng do hộp đỏ phía trên nói, không do thanh hay con số. Chữ "trễ", "đủ" trong thẻ dòng là chỗ duy nhất tô màu trạng thái. **Ngoại lệ, màn xem của bản ngắn:** thanh nhỏ của dải tiến trình và trong ô bảng tô theo nghĩa: xanh là đủ, cam là còn thiếu, xám là chưa có; đỏ chỉ khi bị chặn, quá hạn hoặc tồn bằng hay dưới mức tối thiểu. Thanh hạn mức nợ và thanh tổng hợp vẫn là `--primary`.

## Tự soát trước khi báo xong (điều phối 20/12/2026, sau các lỗi chủ dự án bắt lại nhiều lần)

Mỗi đợt giao diện chạy danh sách này ở 1440, 1140, 1024, 768 và 390 trước khi báo xong. Ghi kết quả từng dòng vào báo cáo; dòng nào không áp thì ghi lý do.

1. Không chữ nào bị cắt: tên, số, nhãn, chữ gợi ý trong ô chọn (luật 22). Bảng cuộn ngang, không cắt. Bản ngắn: tên mặt hàng và giá trị ở cột trái được cắt gọn một dòng khi rê chuột xem đủ.
2. Số lượng và ĐVT là hai cột; cột ĐVT rộng theo nội dung (luật 22b). Ô số chỉ chứa số, không chữ "Không có".
3. Số màu thường; chỉ chữ trạng thái có màu; thanh tiến độ dùng `--primary`, trừ thanh nhỏ ở màn xem bản ngắn (ngoại lệ ngay trên). Ô tiền có dấu phân cách nghìn cả lúc xem và lúc gõ.
4. Mọi bảng có nút "Cấu hình cột" ở cuối. Làm lại màn không bỏ cột nào đã có (record-layout §10b).
5. Thẻ điện thoại: dòng 1 tên đậm và số chính kèm đơn vị; sau đó nhãn trái giá trị phải; bỏ dòng rỗng; không số thứ tự trôi nổi. Bản ngắn: thẻ gọn, chạm mới mở đủ ô.
6. Không mảng trống trong form: công tắc lẻ trong nhóm chiếm trọn hàng; không tiêu đề nhóm trùng nhãn ô duy nhất.
7. Ngăn bản ghi ở 1140 và 1165 có thanh cuộn thật: cột thông tin (bên phải ở bản đủ, bên trái ở bản ngắn) không tràn, không bị cắt.
8. Ô tiền nằm trong nhóm thông tin "Giá và chi phí" khi chứng từ thuộc kho hoặc sản xuất; chụp thêm một lượt với người không có nhóm.
9. Thứ tự khối ở 390 theo đúng mẫu đã duyệt.
10. Bảng đối chiếu mẫu và bản dựng theo từng trạng thái, mỗi dòng có cặp ảnh. Chỉ ghi "Khớp" khi đã đặt hai ảnh cạnh nhau.
11. ui-audit 0 lỗi; màn bản ngắn (`data-short-form`) đo theo số của [short-form.md](short-form.md), phép đo đòi số cũ thì sửa phép đo. Chụp màn phải chặn `/api/features` trong trình duyệt, không bật tắt công tắc thật trên dev.

## Thẻ dòng ở chế độ xem trên điện thoại: nhãn bên trái, giá trị bên phải cùng một dòng (chủ dự án, 20/12/2026)

Chủ dự án bắt lỗi ở thẻ dòng 390 của tab Lệnh sản xuất: số thứ tự lơ lửng, nhãn và giá trị xếp lưới hai cột lệch nhau, ĐVT tách khỏi số lượng, nhãn của ô trống vẫn hiện. Cách xếp mặc định của `DocLines` (`cardRow`, `client/components/document-form/doc-lines.tsx`) nay theo mẫu đã duyệt, nên bảng nào không khai thẻ riêng cũng đúng.

Cách xếp này áp cho bản đủ và màn kế toán. Bản ngắn, nhập và xem, dùng thẻ gọn mỗi dòng hàng, chạm mới mở đủ mọi ô ([short-form.md](short-form.md), "Widths and the phone"); ĐVT không gộp như mục 3: thẻ chưa mở ghi ĐVT thành chữ nhỏ mờ cạnh số, thẻ mở ra thì Số lượng và ĐVT là hai ô.

1. **Hàng 1 là tên và số chính** (chủ dự án, 20/12/2026, sửa lại sau khi xem phiếu kho ở 390). Số dòng "1." chữ nhỏ, tên in đậm (`font-semibold`), cùng hàng bên phải là số chính, in đậm, canh phải, `data-card-main`. Số chính là Thành tiền (cột `amount` CUỐI của thẻ, vì trang có thể đặt một cột tiền khác như giá đơn đặt trước nó) khi dòng có tiền và người xem thấy tiền; nếu không (ô tiền trống) thì Số lượng kèm ĐVT. Số đã lên hàng 1 thì không lặp ở dưới; thẻ xem không còn thanh dưới có đường kẻ. Khoảng trên tên là 12px của `p-3`, không thêm đệm. Thẻ có `cardBody` của trang giữ cách xếp riêng. Test: `tests/client/doc-lines-card-main.test.tsx`.
2. **Mỗi thông tin phụ là một dòng "nhãn bên trái, giá trị bên phải".** Không lưới nhãn trên giá trị dưới. Giá trị canh phải, chữ số `tabular-nums`.
3. **ĐVT gộp vào số lượng** ("2.000 Cái"): cột chữ có khoá `uom`, `unit` hoặc `stockUom` đi cùng cột số lượng đầu tiên, không có dòng riêng. Luật 22b về hai cột chỉ áp cho bảng.
4. **Ô trống không vẽ nhãn.** Giá trị `null`, `false` hoặc chuỗi rỗng/"-" thì bỏ cả dòng.
5. **Ô của trang vẽ bằng chiều cao ô nhập** (`min-h-8`, `justify-start` trong thẻ) bị ép về một dòng chữ ở thẻ xem: đó là việc của `cardRow`, trang không phải lo.
6. Chế độ nhập (thẻ đang sửa) giữ hàng gói của từng ô nhập. Màn cần thẻ khác hẳn khai `cardBody` hoặc `renderCard` theo mẫu của màn đó.
7. **Đầu bản ghi ở 390: nút "⋯" không được ở một hàng riêng bỏ trống bên trái.** Có nút còn nằm trong cây nhưng bị CSS ẩn ở độ rộng này (nút "In phiếu" của phiếu kho là `max-lg:hidden`), nên `rowHasMore` đếm sai. `record-page.tsx` đo hàng thao tác sau khi vẽ (`moreAlone`): chỉ còn "⋯" hiện thì nó đứng cùng hàng với nút đóng. Mở phiếu kho đã duyệt ở 390 để kiểm.

8. **Thẻ đang sửa: ô không có điều khiển là dòng dữ kiện.** Ô nhập giữ nhãn trên ô; ô chỉ hiện số hoặc chữ (tồn sổ, chênh lệch, ĐVT) vẽ nhãn bên trái, giá trị bên phải như thẻ xem, và ô rỗng tự ẩn, không để lại nhãn trơ (`EditCardCell` trong `doc-lines.tsx`; thẻ kiểm kê nháp ở 390 để kiểm).
9. **Đầu bản ghi ở khoảng 36 đến 48rem: nút thao tác xuống hàng dưới tiêu đề khi chúng làm số hiệu và chip rớt dòng.** `record-page.tsx` đo (`stacked`): nút xếp thành hai dòng, hoặc chip trạng thái nằm dưới số hiệu, thì cả hàng nút chiếm hàng thứ hai; rộng hơn 10rem so với lúc xếp thì về lại cạnh tiêu đề. Mở đơn mua, hỏi giá, báo giá nhà cung cấp ở 768 để kiểm (luật 36).

**States to open cho thẻ dòng ở chế độ xem:** phiếu kho, phiếu nhận hàng (có dòng không đạt), hoá đơn mua, kiểm kê, bút toán, ở 390: dòng 1 có tên đậm và số chính ở cuối, số chính không xuống dòng, khoảng cách chữ tên tới số ít nhất 12px (thử tên dài), nhãn trái và giá trị phải cùng một dòng, số không có màu (chỉ chữ trạng thái bên cạnh có màu), nút "⋯" ở đầu bản ghi cùng hàng với nút đóng. Kiểm bằng `cardFacts` của ui-audit.

**Các màn cần mở trước khi báo xong:** một phiếu kế toán, một đơn mua, một phiếu kho đã duyệt và tab dòng của một chứng từ sản xuất, mỗi màn ở 390: không số thứ tự lơ lửng, mỗi giá trị cùng dòng với nhãn của nó, số lượng liền đơn vị, không nhãn nào thiếu giá trị. Máy chấm ui-audit đo hai điều này ở thẻ (`cardFacts` trong `scripts/ui-audit/measure.mjs`).

### Máy chấm ui-audit tự bắt các lỗi hay lặp lại (20/12/2026)

Năm phép đo mới ở `scripts/ui-audit/checks/repeat.ts`, cộng `cardFacts` (`space.ts`) và các phép có từ trước, bắt dòng 1 đến 7 của danh sách trên bằng máy. Mỗi lỗi ghi đường dẫn phần tử và độ rộng đo. Ở màn bản ngắn, thanh nhỏ có màu và chữ cắt gọn có `title` không phải lỗi.

- `placeholderCut`: chữ gợi ý trong ô chọn bị cắt, kể cả khi có tooltip (dòng 1).
- `paneOverflow`: phần tử vượt mép phải của ngăn bản ghi hoặc ô chọn (dòng 7).
- `numberColour`: số trong bảng hoặc thẻ có màu khác màu số thường của màn (dòng 3).
- `numberText`: ô số lượng, đơn giá, phần trăm, thành tiền chứa chữ (dòng 2).
- `switchGap`: nhóm toàn công tắc có hàng trống hoặc nhãn bị bẻ dòng (dòng 6).
- `cardFacts` và `keepList`: thẻ có nhãn không giá trị hoặc nhãn nằm trên giá trị; bảng thiếu nút "Cấu hình cột" (dòng 4, 5).

Tự kiểm bộ đo: `node scripts/ui-audit/self-check.mjs`. Mỗi phép có một trang sai (`tests/playwright/ui-audit/fixture-repeat-bad.html`) phải bắt được và một trang đúng (`fixture-repeat-clean.html`) không được báo nhầm. Thêm phép mới thì thêm cả hai trang và một dòng `REPEAT` trong `self-check.mjs`.

## On a real iPhone: no zoom on focus, nothing wider than the drawer (owner, 2026-12-20)

The owner opened "Phiếu giao mới" on an iPhone and the drawer came up half off the screen. There were two causes:

1. Safari zooms the page in when a field under 16px takes focus. The theme's body text is 14px. `client/styles.css` (end of the file) now gives every field 16px on Safari's touch devices only. Never set a field's font size under that rule, and never add `maximum-scale` to the viewport (it would stop pinch zoom on Android).
2. A row of buttons in a card did not wrap. In `doc-lines.tsx`, "Thêm dòng" with "Lấy dòng từ đơn bán" beside it pushed the drawer wider than the phone. Any row of actions on a phone wraps (`flex-wrap`) or stacks.

Chromium screenshots miss both: the zoom happens only in Safari, and the empty form (opened without a source record) was never shot. Every new form is shot empty at 390 and 375, scrolled down to its last action row, and checked for `document.documentElement.scrollWidth` equal to the window width.

## A head field is drawn once: in the facts line or in a group, never both (owner, 2026-12-21)

The owner saw a buying list (Bảng kê thu mua) show the seller's address, identity number, phone and buying place twice in the facts line under the title. In `client/pages/accounting/invoices/view.tsx` the four fields were put into the facts line by hand and then came again from the type's places (`metaOf(places.head)`), because they were not in the `taken` set that the places skip. Whenever a screen lifts a field into the facts line, a summary card or any other fixed spot, add it to the skip set of the generic place loop in the same change. Check it by reading the head of the record: every label appears once.

## Danh sách chọn (chủ dự án, 24/12/2026)

- Không dùng danh sách gốc của trình duyệt (`<select>`): dùng `#components/ui/select` (hoặc ô tìm chọn của app). Ngón tay chạm: mỗi mục cao 44px. Trang cần nhẹ (đăng nhập) thì nạp danh sách khi trỏ hay bấm (`client/pages/auth/language-list.tsx`).
- Mục trong danh sách đọc được trọn chữ: danh sách rộng theo chữ (`w-max`, tối đa bằng màn hình), tên dài xuống dòng hoặc tách dòng phụ, không cắt, không đè lên ô chọn (`alignItemWithTrigger={false}`).
- Ô không có tác dụng với thứ đang mở thì không hiện (một mẫu in duy nhất; ngôn ngữ in của mẫu chỉ có tiếng Việt).

## Chủ dự án duyệt giao diện tối 24/12/2026

Mỗi điều dưới đây từ một chỗ chủ dự án đã chê. Đọc trước khi vẽ hay dựng màn mới.

1. **Nền sáng và nền tối ngang nhau.** Màn nào cũng vẽ mẫu và chụp nghiệm thu đủ hai nền, cả ảnh minh hoạ (Trang chủ có ảnh ban ngày và ban đêm).
2. **Màn cùng loại dùng cùng khuôn.** Mọi màn danh sách theo màn Mặt hàng: `PageHeader`, hàng tab gạch chân, ô tìm có phím "/", nút Lọc, Xuất Excel, bảng cùng đầu bảng và chiều cao dòng. Không dựng cụm nút viền hay thanh công cụ riêng. Màn sửa thẳng trên bảng (Bảng giá): số nằm phẳng như bảng thường, rê chuột mới hiện khung, bấm là gõ; không đóng khung mọi ô. Trên điện thoại vẫn để khung vì phải chạm.
3. **Bảng nổi, bảng tóm tắt cao theo nội dung,** không kéo hết màn, không có khối "nổi bật" số tiền to. Việc là các dòng đều nhau, khoảng 50px trên máy tính, 60px trên điện thoại. Số đo: `storage/ui-workflow/qt-bo-o/mau-trang-chu/ve-5b.mjs`.
4. **Hiện theo quyền tới từng module, không chỉ tới phân hệ.** Số đếm, việc, nút tạo và nhãn của một phân hệ chỉ gồm thứ người đó làm được trong phân hệ đó. Người có một module thấy đúng một module; không có việc thì vẫn có lối vào, không kèm số. Thử bằng tài khoản chỉ có một module.
5. **Sơ đồ cây:** có một gốc ở trên, mọi nhánh nối về gốc; thẻ trắng đều nhau, màu chỉ ở biểu tượng; tên không cắt; mở ra thấy trọn sơ đồ hoặc tự thu vừa khung; gập được nhánh, phóng được. Điện thoại là cây dọc, không kéo ngang.
6. **Quyền chỉ đặt ở Vai trò.** Trang thiết lập không có ô chọn vai trò. Mỗi phân hệ một trang thiết lập, ít mục, có sẵn mặc định hợp lý; không có trang thiết lập chung.
7. **Nghiệm thu từng chế độ xem.** Mỗi tab, mỗi kiểu xem (Danh sách, Sơ đồ, Nhật ký…) và mỗi trạng thái đặt cạnh mẫu, không chỉ màn chính. Sơ đồ Tổ chức lên bản thật xấu vì chỉ nhìn kỹ phần Danh sách.
8. **Bị chê hai lần thì đổi ý tưởng,** không chỉnh tiếp trên khung cũ. Mỗi lần chỉ đưa một mẫu.
9. **Không có việc thì hiện lối vào bằng ô có biểu tượng màu,** tối đa 6 ô; không liệt kê chữ trơn chép lại menu bên trái, không nhắc tới nút người đó không có. Trạng thái hiếm cũng phải xem ảnh như trạng thái chính.
10. **Hộp gửi cho khách:** bên trái là đúng tệp khách nhận, bên phải là thư sửa được ngay; lời thư trang trọng, đủ số, ngày, tổng tiền, hạn, người ký. Thiếu điều kiện gửi thì nói lý do kèm chỗ sửa ngay tại hộp ("Đổi hạn"). Số đo: `mau-gui-bao-gia/ve.mjs`.

**Chuyển người phụ trách (24/12/2026, mẫu `storage/ui-workflow/qt-bo-o/mau-chuyen-nguoi/`).** Một bộ dùng chung cho mọi danh mục, ở `client/components/owner-transfer/`; không dựng bộ thứ hai.
- Khung nhỏ dưới tên (`OwnerPopover`, 330px; điện thoại là tấm dưới) và hộp chọn nhiều (`OwnerTransferDialog`, 900x584) dùng chung danh sách người `PeopleList`, cùng một phía máy chủ: `ownerCandidates`, `ownerCounts`, `ownerRecords`, `ownerImpact`, `PUT owner`, `PUT ownerRestore`.
- Ô tên bấm được (`pages/catalogs/owner-cell.tsx`) chỉ có ở Khách hàng; danh mục khác đổi qua thanh chọn. Bấm ô không được mở bản ghi: bọc `stopPropagation`, vì cổng React vẫn nổi lên dòng.
- Bấm một người là chuyển ngay, không hỏi. Xong có thông báo "Hoàn tác" 10 giây; Hoàn tác là một lệnh riêng, khoá thao tác riêng (`useSubmission`), không dùng UUID trơn.
- Hộp "Chuyển cả … đang mở" chỉ hiện khi có báo giá hoặc đơn bán đang mở; chữ theo đúng số đếm. Việc nào là của danh mục nào nằm ở `server/documents/owner-transfer.ts` (`LINKED_TYPES`), không rải trong giao diện.
- Nút chính đọc đúng "Chuyển 3 khách cho …": dùng từ ngắn `ownerTransfer.held.<loại>`, không dùng tên đầy đủ.
- Chữ thêm vào cả vi, en, zh trong `client/locales/owner-transfer/`; mỗi lần chuyển chỉ một thông báo Hộp thư cho người nhận, chuyển cho chính mình thì không có.

## Nút lập phiếu khoá tới khi xong (lỗi #143, 25/12/2026)

Form tạo phiếu gửi qua `useOneRun` (`client/hooks/use-one-run.ts`), `busy` gồm cả `once.running`: tạo, xác nhận, mở phiếu là một
việc, giữa chừng nút không được sáng lại. Ô thuế ở dải tổng ghi mức các dòng đang chịu (`appliedTaxName`), không ghi mức chọn
đầu phiếu khi dòng khác.

## Sửa lỗi 25/12/2026

- A figure that opens a popover inside a line cell is a word, not a box (#207): give it `height: auto`, else the cell's box
  rule stretches it and pushes the bar under it onto the row's border. A column of buttons no row has is not drawn.
- Quyết định duyệt, trả lại báo một chỗ (`#components/approval/decided`): duyệt cấp 1 không đổi trạng thái phiếu, không báo thì dải bước đứng yên.
- Nhật ký và dải "sửa và gửi lại" bỏ trường khai `derived` (`server/documents/shown-changes.ts`); `'shortEntry'` là trường gõ tay được ở form đầy đủ.
- Báo cáo trên điện thoại: ô đầu, "Lọc", nút sắp xếp một hàng (`PhoneReportFilters`, `SortSlotContext`).
- Hộp chỉ có "Đóng": nút viền, không nhãn phím. Thẻ dòng trên điện thoại mở bằng nút chữ "Chi tiết".
- A moment under a minute old reads "vừa xong" (`justNow`), never "bây giờ": after a verb it reads as an order (#175).
- A module name wider than the rail gets a short caption in that locale (`<title>Rail`), never a cut word (#174).
- A module overview table keeps the item's name readable on a tablet (#203): below 1000px of board the unit moves behind the
  quantity and the note under the item; a group row has one cell per column, never a `colSpan` over folded ones.
- A list of papers opens the paper wherever the row is pressed (#204): `DocumentListPage` does it itself, a hand-made
  `DataTable` uses `#hooks/use-row-open`.
- Overview tables (#203): a column no row has a value for is not drawn; the unit keeps its own column; a cell has at least
  8px above and below; a button is one line (a narrow table takes a shorter word, "Nhập kho"); a step's name in the flow
  wraps to two lines, never cut.
- Ảnh sản phẩm ở đầu màn xem tối đa 84px; khi cột trái xếp lên trên, ảnh không giãn theo bề rộng. Điện thoại: ảnh 44px cạnh tên.
- Hộp có bảng nhiều cột chọn cách xếp của điện thoại theo bề rộng hộp còn đủ cột hay không (dưới 900px), không chỉ theo `useIsMobile`.
- Màn chạm: mọi nút và ô nhập cao 44px, kể cả nút thả xuống ở đầu ngăn. Chụp kiểm phải bật giả lập chạm (`co()` của `xem.sh`).
- Mỗi màn một nút đặc: đầu trang đã có nút chính thì nút cùng loại trong thẻ là nút viền (`HeaderStepContext`).
- Tên cột dài trong bảng được xuống dòng (`wrapHeader`), không cắt; cột số đủ rộng cho "số, còn N".
- Màu nhãn nhóm hàng cố định theo nhóm ở mọi chỗ (`from-order/group-tone.ts`): Khuôn tím, Nhựa và Khay xanh ngọc, Sơn cam.
- Dòng mới hiện đơn vị tính ngay khi chọn mã; mã không làm chung được thì báo ngay lúc chọn, trên bảng, không đợi lúc lưu và không nhét vào ô (ô cắt mất chữ).
- Thẻ trên sơ đồ công đoạn cao theo nội dung: không có nút thì không chừa chỗ cho nút.
- Khối nằm trong thân hộp cuộn được phải `shrink-0`, nếu không nó co lại và nút bên dưới đè lên dòng cuối.
- Ô số sửa được trong bảng phải có khung ô nhập, không để trơ như chữ; số, đơn vị và tên căn giữa cùng một dòng (bảng `mode="view"` canh theo baseline nên phải canh lại).
- Điện thoại: con số bấm được nằm trong câu thì viết liền trong dòng phụ, nới vùng bấm bằng `after:` chứ không đặt `min-h-11` làm nó rớt dòng.
- Bảng dòng hàng: mọi ô trong một dòng cao bằng nhau (nền, vạch kẻ chạy hết chiều cao, kể cả ô số thứ tự và ô xoá), chữ và số nằm giữa dòng. Trên máy tính, Lô là một cột riêng, không chèn dưới tên hàng; điện thoại mới để trong thẻ. Thanh tiến độ bằng 0 thì để trống, không tô nhạt cả thanh (chủ dự án, 26/12/2026).

## Tách, gộp, chọn là việc người dùng quyết (25/12/2026)

Màn lập chứng từ từ nhiều dòng không tự tích, tự gộp, tự chia hay tự trừ tồn: người dùng tích và chọn, phần mềm chỉ nói số đã có và báo khi chọn không được (`from-order/make-box.tsx`).

## Trang "Báo cáo" (25/12/2026, `client/pages/reports/`, `server/reports/`)

- Mỗi phân hệ một mục menu "Báo cáo", mỗi thẻ một đường dẫn và một quyền (`server/reports/tabs.ts`). Chỉ bảng, không biểu đồ, không thẻ số.
- Thẻ mới = một `TabSpec` trong `specs.ts` (cột, cách gộp, cách cộng) cộng một hàm máy chủ trả các dòng gốc. Bảng, ngăn chứng từ, in và Excel đọc chung các dòng đó, không viết số riêng cho từng nơi.
- Bảng là `DataTable` bọc trong `ReportTable` (`table.tsx`); đừng viết bảng thứ hai.
- Cột chữ có `width` là trần: tên dài bị cắt, rê chuột đọc đủ. Cột nút đặt id `actions` để ghim bên phải. Số 0 để trống, trừ cột đặt `zero`.
- Người không có quyền tiền: máy chủ trả `null` và `can.money = false`, cột tiền không được dựng.
- Liên kết trong phần mềm trỏ tới thẻ đầu phải kèm truy vấn (như `?period=month`), nếu không người đọc bị đưa về thẻ họ xem lần trước.

## A bar is never replaced under the pointer (2026-12-27)

A click leaves the box being typed in, which commits the value and may redraw the screen between press and release. A button that is removed or replaced in that gap never gets its click: the draft's foot bar therefore waits for the click before the form's bar takes over (`useFootPress`, `client/components/document-form/draft-foot.ts`). Try every new main button right after typing, without pausing.
