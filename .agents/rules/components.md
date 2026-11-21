# Components and styling

Read this before adding or changing a component, a shadcn primitive, a UI Library item, or the application's visual design.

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

`PageContainer`, `PageHeader`, `RouteDialog`, `RouteDrawer`, `RouteChildPage` and `useRouteOverlay` in `client/components/` come from the NocoBase UI Library, as do the authentication blocks in `client/extensions/nocobase-auth-forms/`, `nocobase-auth-methods/`, `nocobase-auth-split-layout/` and `nocobase-device-approval/` that `client/pages/auth/` composes, and the inbox block in `client/extensions/nocobase-inbox/` that `client/pages/inbox.tsx` renders on `/inbox`; like the rest of the source, they belong to the application. `yes n | pnpm exec shadcn add @nocobase/<item>` adds another item from the library: a single component lands in `client/components/`, a complete feature in `client/extensions/nocobase-<item>/`. A date field and a list's `DataTable` are the application's own components: compose `DatePicker` in `client/components/date-picker.tsx` from the `calendar` and `popover` primitives, following shadcn's Date Picker guide, and reuse the template's standard `DataTable` and companions from `#components/data-table` (`client/components/data-table/`). They use the template's declared TanStack Table v8 dependency; do not generate a separate table engine or substitute a hand-written HTML table for a business list. Server pagination uses the same component's controlled `manualPagination`/`rowCount` and sorting props. Verify the installed version and the `useReactTable`/`getCoreRowModel` exports before reporting incompatibility; repair an incompatible dependency to the supported v8 range instead of recording a custom implementation as an accepted deviation. The CLI adds the packages an item or primitive needs to `dependencies`: move the new ones, such as `react-day-picker` for `calendar`, to `devDependencies`, as [where to declare a dependency](../skills/nocobase-app-development/references/dependencies.md) explains for everything client code imports, but leave `@nocobase/i18n` in `dependencies`, where the server needs it, and put back the `^` of its range, which the CLI pins.

## Styling and visual consistency

`DESIGN.md` at the application root is this application's visual design source. Its "Application Theme Mapping" section records how each value reaches the theme presets and which departures are deliberate; change the presets and that section together.

Style with the semantic Tailwind tokens — `bg-background`, `text-foreground`, `text-muted-foreground`, `border-border`, `bg-primary` — so pages follow the light and dark themes. Do not hard-code colors like `bg-white` or `text-gray-900`; they break the moment someone switches theme.

**Visual consistency is a whole-application property.** Match the surrounding code's spacing, typography, and component choices. If a change genuinely calls for a different look, change the application's design tokens in `client/theme/themes/*.css` so every page moves together. Never restyle only the part you are working on — a page that looks different from the rest is a defect, not a customization.

The default brand palette and density live in `client/theme/themes/*.css`; shared hover/cursor and Badge geometry live in `client/styles.css`, outside generated shadcn primitives. For semantic status labels, use `StatusBadge` from `client/components/status-badge.tsx` with `neutral`, `info`, `warning`, `success` or `danger`; choose the tone by meaning and keep the visible status text. A document's status (draft, in review, returned, approved, in progress, paused, completed, closed, cancelled) takes `status=` instead of a tone: each has its own bright colour from the `--status-<name>` tokens, listed in `#components/document-status`; `tests/client/status-palette.test.ts` holds every one at 6:1 contrast. An approval's or an assignment's own state takes a grey tone, not a document colour. A badge beside a title or on a dense card is the small one, `size='sm'` on `StatusBadge` or `data-size='sm'` on `Badge`. Reuse these shared components and tokens in new pages so template upgrades can carry the design consistently.

Dialog and AlertDialog footer actions use the shared semantic-slot sizing rule in `client/styles.css`, including linked Buttons and RouteOverlay's composed DialogFooter. Keep route links and pending guards; avoid page height/padding patches. The [footer contract](../skills/nocobase-app-development/references/frontend/references/overlay.md#footer-ownership) explains precedence, wrapping and the source upgrade path for existing applications.

**Follow the UI guidelines.** [The UI guidelines](../skills/nocobase-app-development/references/frontend/ui-guidelines.md) set the conventions every page follows, among them the page header and the single placement of the primary action, empty states, row actions behind one "⋮" menu, dates picked from a `Calendar` in a `Popover` rather than a native date input, and medium-width drawers; the frontend workflow says how much of it to read for a change.

## Standard process management

The template includes `FlowDiagram`, `LifecycleDiagram` and `client/extensions/nocobase-workflow-management/` source. Reuse them when business workflows are introduced; preinstallation does not register a settings route or sample process. `LifecycleDiagram.configuration` automatically offers configuration for authorized native parameter bindings, using the application’s real parameter editor and API. Read [Lifecycle UI](../skills/nocobase-app-development/references/lifecycle-ui.md) before wiring the workflow directory, definition and execution pages. The existing `LifecycleDiagram` supports `presentation="process"` for compact approval/work cards and start/outcome pills, with `stateKind` supplied by the application; omitting it keeps the classic presentation. Preserve configuration and recorded-history behavior when selecting a presentation. UI Library names are shadcn registry items, not npm package names; an npm 404 is not evidence that a component is unavailable.

Use `RowActions` from `#components/row-actions` for every table row's actions: one icon-only "⋮" menu at the end of the row, the same on every page and in every record state, destructive items last after a separator, and nothing when the viewer has no action. A single action stays in the menu too. Show an action beside the menu (`exposed`) only when the user or a confirmed page design asks for it, never because it is frequent; the actions column shows no header text (`sr-only`) and, with the "Column settings" gear that `DataTable` puts in its header cell, stays pinned to the right (owner decision 2026-11-20, as in ERPNext). `DataTable` hands the same cell to the phone card.

Use `RecordLink` from `#components/record-link` for clickable record names and identifiers in lists and tables. It uses foreground text with medium weight, an underline on hover, and an underline plus focus outline for keyboard navigation. Preserve the native link semantics and route query context. Do not give record fields a permanent underline, primary-blue text, or a button-shaped surface. Keep action buttons and menu items on their own components; do not globally restyle every link in the application.

## Data table (built 2026-11-21 after docs/design/table.md)

`DataTable` follows ERPNext's list: no frame, a 30px header bar on `--muted`, 40px rows on thin rules closed by a rule
under the last row, the first visible data column bold as the record's name (`meta: { plain: true }` keeps a first
column that is not a name, such as a log's time, in the cell weight), `meta: { align: 'end' }` for a number column.
Its look lives in the `[data-slot='table-*']` and `[data-slot='data-table']` rules of `client/styles.css`; change it
there, never per page. It stands on the white working canvas (UI redesign 2026-11-21, "Surfaces" below), so do not
wrap a list in a card.

- The pagination foot: on the left the number of rows across every page (`dataTable.totalRows`, from `rowCount` with
  manual pagination), or "N of M selected" while rows are selected; on the right rows per page, "Page N of M" and the
  four buttons. A table that passes `summary` shows its count there instead, not twice; a page does not print its own
  total line under the table.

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
- `bulkActions` turns on row checkboxes (Shift-click selects a range on the page), and while rows are selected the
  header row reads "N selected" with the "Actions" menu; return only the actions the viewer may run, destructive ones
  with `destructive` so they come last and ask first. A table without bulk actions has no checkboxes. A new page or a
  new query clears the selection.
- Do not mount a dnd-kit `DndContext` around a table: it adds a live region (`role=status`) to every list and breaks
  the list's own loading announcements. The dialog uses dnd-kit only while it is open.
- Phones keep the cards; none of the column interactions apply there.

Advanced filter and search (phase 6i, docs/design/table.md "Lọc nâng cao" and "Tìm trong danh sách"):

- `conditions={{ fields, value, onChange, mainGroup }}` on `DataTable` adds the fields marked `quick` to the toolbar and
  a "Filter" button (count, joined ×) whose popover lists every condition; quick filters are the first row of their
  field, so both stay in step (`use-condition-controller.ts`). A row applies when complete; typed values wait 300ms;
  unfinished rows are never sent. On a phone the rows are a draft in the filter sheet, sent with "Apply". Fixed
  `filters` keep writing the URL at once and can sit beside `conditions`.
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
- `leadingFilter` puts a control before the search box on the desktop and first in the phone's filter sheet (the
  audit trail's "Subsystem / module" picker). `DataTableSheetOnly` renders its children only inside that sheet.
- `pageBounds` drives the shared foot from a cursor endpoint: `hasPrevious`/`hasNext` decide the arrows; with
  `countCapped` the foot shows "Page N" without a total, turns "Last page" off and explains why with `lastPageHint`;
  `rowCountLabel` replaces the row count ("More than 1,000 rows").
- `meta.defaultHidden` hides a column until a person shows it in "Column settings"; the saved settings store `hidden`
  only when it differs from the code's default. A host may also drop a column between renders (the audit trail drops
  Module once a module is chosen); the closed "Column settings" dialog follows the current columns.
- `#components/ui/toggle` (shadcn, added with the CLI) is the on/off shortcut; a pressed one takes the colour of what it
  finds, never the primary.

Owner's changes of 2026-11-21 (docs/design/table.md items 1, 2 and 4):

- Widths: once rows show, `DataTable` measures every visible column's width in the automatic layout, then switches to `table-fixed` with a `<colgroup>` of those widths (saved widths win) and a trailing filler cell before the row actions column (or the gear cell). Dragging one edge changes that column only; the filler takes the rest or the table scrolls. Measuring is redone only when the visible columns change, so paging does not make columns jump. A table that measures zero (hidden, jsdom) keeps the automatic layout, which is why unit tests see no filler.
- "Column settings" receives the measured widths and shows a number for every column; a measured width left unchanged is not saved.
- Sorting: a sortable header always shows a muted up-down arrow beside its name, not only on hover (owner, 2026-11-21); clicking the name cycles ascending, descending, unsorted. There is no ▾ sort menu beside the name (the owner removed it, 2026-11-21); do not add one back. A configurable header that cannot sort has the tooltip `dataTable.notSortable`. A server-sorted column needs an accessor (`accessorFn`) or TanStack reports it unsortable. Every data column sorts (owner's rule, 2026-11-21): when an endpoint cannot sort a column, add an application-owned sort path rather than disabling it — the Users list reads `GET /api/erp/users` (`server/routes/users-list.ts`) because the plugin sorts by name only: `server/users/sorted-list.ts` sorts and pages the ids in the database, reading the plugins' `user` and `authorizationPermissionSetAssignments` tables directly, and the plugin's service reads that page's records. On a Users, Authentication or Authorization plugin upgrade, run `tests/server/users-sorting.test.ts`; it fails when one of those columns changes. Only action columns and headers that are themselves controls stay unsortable.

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
- Day fields use `DatePicker` from `#components/date-picker` (shadcn's `calendar` in a `popover`): `yyyy-mm-dd` in and
  out, shown as day/month/year in the viewer's language, clearable, named by its `label`. Never a native
  `type='date'` input. `react-day-picker` and `date-fns` are client-only devDependencies.
- Phone lists give `renderCard`: Users, Organization members, the audit trail and the permission users tab do.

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
  bar stuck to the bottom of the screen (count, bulk actions, clear) after the last card. The sortable-column arrow
  always shows under touch, and the search's `/` hint only for a mouse.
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
- `tests/playwright/control-shape.test.ts` (fixture `tests/fixtures/control-shape.tsx`) checks every variant and size
  in both presets and modes, the 44px squares under touch, and that badges and avatars stay round.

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

## Three colour layers and the identity components (2026-11-21)

`docs/design/visual-language.md` adds an identity layer on purpose; DESIGN.md (top note) still governs the action
layer. Pick a colour by its layer, never invent one:

- **Action**: `--primary`/`--ring`, buttons, links, focus, the selected or pressed thing. Nothing else colours a
  button or a link.
- **Status**: `--status-*` through `StatusBadge`, always a pill with text (the section above).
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
- `PersonAvatar` and `AvatarStack` (`#components/person-avatar`): photo or Vietnamese initials (`initialsOf`: 24px the
  last word's letter, from 32px first and last word), tone hashed from the user id; `decorative` when the name is
  written beside it; a stack shows four then "+N".
- `ToneChip` and `ToneChipList` (`#components/tone-chip`): a unit, role or scope; a table cell shows the first chip and
  "+N", which opens all of them on hover, tap or Enter (`OverflowPopover`).
- `StatTile` and `StatStrip` (`#components/stat-tile`): three or four figures under the header; with
  `onPressedChange` a tile is a toggle button that filters the list to what it counts (`aria-pressed`, `--ring` frame
  on four sides, a check by the label).
- `PageHeader` gained `icon`/`tone`, `primaryAction` (an icon button of 44px named by its label on a phone) and
  `stats`; without them it is unchanged.
- `EmptyState` (`#components/empty-state`): tile, title, one sentence, one action; `variant='filtered'` names the
  filter and offers "Clear filters". Its create action must not repeat the header's (ui-guidelines L7); a page wiring
  it in step 4 decides which of the two shows it, and the default list states S2/S3 stay until that page is redone.

Step 3 of the doc is done (visual redo A1 and A2, 2026-11-21); steps 4 and 5 (the redone Users, Permissions and
Organization pages, the `tone` columns) are not. Visual redo A1 (`storage/ui-workflow/visual-redo-a1/design.md`) added:

- Module tones beside the route: wrap an application route's `navigation` in `withTone({ ..., tone })` from
  `#lib/module-tone`; a plugin route's tone goes in `PLUGIN_MODULE_TONES` by route id, a page without navigation in
  `SHELL_PAGE_TONES`. Read a tone with `declaredTone(route)` or `routeTone(route)` (slate fallback). Keep a settings
  module's tone equal to its `SETTINGS_MODULE_TONES` entry; `tests/client/module-tones.test.ts` checks both.
- `toneVariables(tone)` in `#components/tone`: the `--tone-current*` CSS variables, for a rule in `styles.css` that
  tints by data attribute (the rail's active cell) instead of a class per tone.
- System settings cards (`settings-home.tsx`): an `IconTile` of 40px in the module's tone, the description, and a live
  figure from `settings-home-figures.tsx`, which reads only endpoints the module's own page already reads. Add a figure
  there by route name or route id; a module without one shows none.
- Home (`client/pages/home/dashboard.tsx`): linked `StatTile`s (unread, to do, and users and units for a viewer who
  may read them) and recent pages and documents, read from `useCommandPalette().pages` and `.recent`.
- The inbox block (`client/extensions/nocobase-inbox/`) takes `icon` and `tone` for its header and empty states.

Visual redo A2 (2026-11-21, `storage/ui-workflow/visual-redo-a2/design.md`) added:

- `CellStack`, `PersonCell`, `TileCell` in `#components/data-table` (`cells.tsx`): a two-line cell, an avatar cell and
  an icon-tile cell. Use them for a name with a second line rather than restyling a cell per page.
- `DataTable` props `emptyState` and `noResultsState`: put an `EmptyState` (filtered variant for no results) there;
  without them the table keeps its grey line.
- `SettingsModulePage` takes its header tone from the route name in `client/pages/settings/module-tones.ts`
  (`SETTINGS_MODULE_TONES`) and its icon from the module's `navigation`; add a module there rather than passing a tone
  per page. It also accepts `icon`, `tone` and `primaryAction` overrides.
- `unitToneOf(unitId, parentOf?)` in `#components/unit-tone`: a unit's chip tone is its top-level unit's hashed tone,
  or its own when the tree cannot be read. The audit trail's `useUnitTone()` reads `org/units` only with
  `settings:org.units` read.
- `AuthPage` (`client/pages/auth/shared.tsx`) shows a mark above the heading through the new `mark` slot of
  `AuthSplitLayout`: the application's initial on primary by default, or `icon`/`tone` for a task page.
