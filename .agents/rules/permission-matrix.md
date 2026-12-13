# Permission matrix

The Quyền tab of a role and the "Theo module" view on System settings → Vai trò
([roles-page-ui.md](../../docs/design/roles-page-ui.md), mục 6 and 7). The page shell, Người nhận and Lịch sử are in
`client/pages/settings/permissions/` around it; the matrix is `client/pages/settings/permissions/matrix/`. The
permission model is the one in [users-permissions.md](users-permissions.md): one matrix per role, saved whole with its
revision. The matrix only shows and edits it.

## Seams

- `RolePermissions` (role-permissions.tsx) takes the role, catalog, admin items, `canEdit`, the page controls (`params`,
  `go`, `safeGo`, `onDirty`, `registerDiscard`), `onLayoutChange` and `onSaved`. The page keys it by
  `role.key:revision` and passes `canEdit = canUpdate && role.editable && !role.unrestricted`. An unrestricted role has
  no Quyền tab.
- `ModuleAccess` (module-access.tsx) is the "Theo module" view (`tab=byModule&module=<key>`). It takes the catalog,
  admin items, `canEdit` and the page controls, plus `onOpenRole(role, module)`, which opens the role's Quyền tab on
  that module (`m`).
- `PermissionOverview` (permission-overview.tsx) is the read-only list of what a set of roles grants, with the module
  DetailDrawer and the roles each grant comes from.
- `ModulePanel` (module-panel.tsx) is the body of the module DetailDrawer, the same in view and edit mode. The drawer
  itself is `DetailDrawer` from `#components/list-detail`, the last child of the tab's flex row.

## Address and device state

- Quyền: `m` is the open module (`doc:<type>` or `admin:<type>:<id>`), `q` the search (written 300ms after typing; the
  list follows at once), `granted=1` for Đã cấp and `granted=0` for Tất cả, `risk=1` for Rủi ro. Without `granted` the
  tab opens on Đã cấp when the saved role holds anything and on Tất cả when it holds nothing, so a new role shows its
  modules at Chưa có instead of an empty page.
  There is no `edit=1`: the matrix has no edit mode (see "No edit mode" below). The page's `clearSubParams()` clears them all when the
  role or view changes.
- Lưới or Tổng quan is per device: `localStorage['erp2.roles.permissionLayout']` (use-layout.ts). It reads as Tổng quan
  the first time, below 768px always, and when storage is blocked. The tab root carries `data-permission-layout`, and
  the page hides the role list while it is `grid`.
- Theo module keeps its search and its With access / All roles filter in local state, not the address.

## Editing

- One draft per tab, kept as history (use-history.ts): every change is one step of Hoàn tác/Làm lại, Ctrl/⌘+Z and
  Ctrl+Shift+Z or Ctrl+Y outside text fields. The save sends `expectedRevision` and the whole matrix (`matrixOf` keeps
  what the matrix does not show). On a 409 `ROLE_CONFLICT` the draft stays and "Tải lại" drops it for the new version.
- The saved base is adopted during render, never in an effect: a new role version replaces the base only while
  nothing is dirty, or after a conflict. ModuleAccess does the same for its rows.
- A handler that must report what it did (column, scope, subsystem presets) computes the result from `draftRef`
  (updated in a layout effect) and then applies it, since `useReducer` updates are applied lazily.
- Dependencies between actions (Duplicate needs Create, groups need View) are in modules.ts `lockOf`. Admin items are
  independent checkboxes. An action a role holds that the item does not list (another plugin's) is never dropped:
  `setAction` and `addFrom` keep it, `matrixOf` adds it back on the Quyền tab, and Theo module sends `listed`.
- `GET /api/erp/permissions/moduleAccess?type=<key>` or `?resourceType=&resourceId=` lists every visible role on one
  module. `PUT` takes `{ type | resource, changes: [{ role, expectedRevision, access }] }` and saves all of them or
  none. For an administration item `access` is `{ actions, listed? }`. With `listed`, only those actions are replaced and
  every other action held on the resource stays, so always send it. A stale revision answers `ROLE_CONFLICT` with
  `error.metadata.roles`. This includes a save that slips in between the check and the write. Both methods require the
  `authorization.permission-sets` right: read for GET, update for PUT (server/routes/permission-modules.ts,
  `PermissionAdminService.moduleAccess`).

## Look

- Five levels, each a theme token: `--permission-none`, `view`, `entry`, `risk`, `full`
  (`client/theme/themes/*.css`). `levelOf` in modules.ts decides the level. There are 11 standard columns in three
  groups (Đọc, Nhập liệu, Rủi ro); everything else is "Thao tác riêng". A column that no module has is not shown.
- Cells are 40px on touch (`pointer-coarse:`). The name column (224px, 208px on touch) and the header
  stay sticky. A phone shows Tổng quan only, and editing there uses the DetailDrawer.
- Column headers are never truncated: each standard column is as wide as its short label, and the ⚠ of the risk
  columns is on the RỦI RO group header once. The column menu's title gives the full action name.
- The toolbar's end is "Chú giải" (`LegendButton`, a popover with the levels, scopes and marks; its label hides below
  768px), then "Sửa quyền" while viewing, then the layout switch, which never moves. Editing actions are in the SaveBar
  (`MatrixSaveBar`, components.md rule 10), a floating card lined up with the toolbar: the title "Đang sửa quyền" (the
  header names the role) over the count, which is the button that opens `ReviewDialog`; ghost tools Hoàn tác, Làm lại,
  then after a rule "Sao chép từ…" and "Bật/tắt theo cột…" (`BulkDialog`, on the modules shown), which show only their
  icon below 54rem of tab width (container query on the tab root); then Thoát or Bỏ thay đổi (secondary) and Lưu, the
  one primary button. Theo module uses the same bar without the two extras.
- Tổng quan lays its cards out in CSS columns. A role with one subsystem gets one full-width card (`column-span: all`)
  whose lines flow in columns of their own, so half the width is never left blank.
- A role with nothing on a chosen Đã cấp shows `EmptyState` with "Hiện tất cả module". While the catalog has no
  document types or catalogs, the last line of the "Chú giải" popover says so; nothing sits between the matrix and the
  SaveBar.

## Performance

Measure on a production build, never only on the dev server (React's development build spends most of a render on
debug elements). The build is the whole client, and the Playwright test swaps in the 50-module catalog in the browser:

1. `APP_BASE_PATH=/main pnpm exec vite build --config tests/fixtures/permission-matrix.vite.mts`, which builds into
   `storage/ui-workflow/permission-matrix/dist`, not committed.
2. Copy the `<script id="nocobase-runtime-config">` element of the page the running server serves (`/main/`) into that
   `dist/index.html`, before `</head>`.
3. Serve it, proxied to the server: `APP_BASE_PATH=/main PROXY_TARGET_URL=http://127.0.0.1:13100/main pnpm exec vite
preview --config tests/fixtures/permission-matrix.vite.mts --port 5193 --strictPort --host 127.0.0.1`.
4. Run `tests/playwright/permission-matrix.test.ts` with `APP_URL=http://127.0.0.1:5193/main PERF_BUILD=production`.
   Its last test asserts, at CPU x4, a search median below 1 s and a layout switch median below 0.6 s.
5. Stop the preview and the browser afterwards. Run builds and the test under `flock /tmp/erp2-heavy.lock`.

50 modules × 11 columns (422 cells), production build, from the action to the second frame after it, medians
(max in brackets), 2026-11-24. Runs differ by about 20% with the box's load:

| CPU | build  | tick         | search         | open a module | layout switch |
| --- | ------ | ------------ | -------------- | ------------- | ------------- |
| x1  | before | 50 (99) ms   | 146 (232) ms   | 76 (83) ms    | 170 (245) ms  |
| x1  | after  | 34 (69) ms   | 110 (137) ms   | 67 (84) ms    | 92–119 ms     |
| x4  | before | 155 (358) ms | 1312 (2960) ms | 195 (221) ms  | 618 (962) ms  |
| x4  | after  | 150–228 ms   | 375–428 ms     | 224–240 ms    | 339–405 ms    |

On the development build at x1 a tick takes about 70 ms; the test asserts it below 100 ms there.
`tests/client/permission-matrix-renders.test.tsx` counts row renders when the address changes (38 with an unstable
`go`, a handful now). Keep these rules:

- **Rows are hidden, never unmounted, by a filter.** The grid renders every module of the catalog. The search, Đã cấp,
  Rủi ro and a collapsed subsystem set `hidden` on rows (`filteredSections` keeps every section with its `visible`
  modules). `ModuleRow` is a thin `<tr>` around the memoized `ModuleCells`, so hiding or showing a row renders the
  `<tr>` alone. Row numbers (`data-cell`) follow the full list; the arrow keys skip hidden rows.
- **The search filters at once**, not through `useDeferredValue`. With rows only hidden, the synchronous render is
  cheap, and React's time slicing of a deferred render on a slow CPU took 1.1 s at x4 against 0.4 s at once.
- **Both layouts stay mounted** where the switch exists (`role-permissions.tsx`, `pane`). One never shown is built in
  the background in a hidden `Activity`. Once shown, the hidden one gets `content-visibility: hidden` in the same
  absolute box, plus `inert` and `aria-hidden`, so the browser keeps its style and layout. `display: none` made every
  switch recompute both for ~5000 elements. While hidden it skips updates (`KeepWhileHidden`) and catches up once
  when shown. A phone never builds the grid.
- `Grid` and `Overview` are memoized and their props stable (`noMatch` is a memo too), so a page render alone (the
  address written, the role list reloaded) does not reach them.
- Menus in rows and headers (`SectionMenu`, the column menu) use `LazyMenu`: a plain button until first used. Never
  mount a Base UI Menu, Select, Tooltip or Popover root per row or column.
- `safeGo` (`permissions/index.tsx`) calls the leave guard's `allow()` and then `go`. Changes sent before the page reads the previous one back are merged (`unreadRef`), because react-router builds each one from the last rendered search. Two safe changes in a row used to ask "Bỏ các thay đổi?" over an unsaved draft. The patched navigation guard ([shell.md](shell.md), "Navigation guard patch") fixed that. The performance test asserts the question never shows while it searches and opens modules.
- The page's `go` (`permissions/index.tsx`) reads `setParams` through a ref and never changes: react-router makes a new
  `setSearchParams` on each search change, and `go` → `safeGo` → `open` → `handlers` would change with it each time
  `q`, `m` or a filter is written.
- `ModuleRow` and `ModuleCells` are memoized. Every prop they get must be stable across a tick: `handlers` is one memo, `firstOfGroup` and
  `groups` are memoized in `Grid`, and its access is `draft[key]`, so only the changed module's row gets a new object.
- `GroupRow` (subsystem, Mọi chứng từ, Mọi danh mục) and `ColumnHeader` compare a draft-derived `signature` and the
  module lists by item (`sameList`), not `draft`. Anything new that a group row shows from the draft goes into
  `groupSignature`.
- `ScopeSelect` renders a plain trigger until it is first used and only then mounts the Base UI Select. Never put a
  Select, Tooltip or Popover root in every row.
- The search text is folded once, when the model is built (`haystack`). `isVisible` only compares words.

## Tests

- `tests/fixtures/permission-catalog.ts`: `BIG_CATALOG` (37 types in 6 subsystems and 13 admin items, 50 modules),
  `bigMatrix()`, `EMPTY_CATALOG`, and `FIXTURE_TEXTS` for the strict translation harness.
- `tests/client/permission-matrix.test.tsx` (Quyền), `tests/client/permission-module-access.test.tsx` (Theo module),
  `tests/server/permission-module-access.test.ts` (the route), and `tests/playwright/permission-matrix.test.ts` at
  1440, 1024, 768 (touch) and 390, plus the performance test. In the grid it asserts that no column header is cut
  (`cutHeaders`). The Playwright file is `.test.ts` because of the config's
  `testMatch`. The performance test swaps the catalog and the role in the browser only and aborts every write.

## No edit mode (owner's decision, 2026-12-13)

Owner, on seeing a role's Quyền tab: "đừng có nhấn vào sửa quyền thì mới sửa quyền được chứ". This replaces every earlier
paragraph below that speaks of "Sửa quyền", `edit=1`, `editFromHead`, `registerEditStart` or an edit mode.

- Whoever may update the role (`canEdit`) has every cell clickable at once: the grid, Tổng quan (the lines open the drawer,
  the section menu sets a level), the drawer's chips and Phạm vi, and Theo module with its switches on a phone.
  Whoever may only read sees the same screens with nothing to press and no hint to edit. There is no head button,
  no `edit=1`, no "Bấm Sửa quyền để đổi".
- The SaveBar (`MatrixSaveBar`) shows only while there is a change: "N thay đổi", Hoàn tác, Làm lại, Bỏ thay đổi, Lưu. Undone
  to nothing it hides. Save sends the revision the role was loaded at. Leaving with changes asks as before.
- Risk actions stay one click; the SaveBar marks them. No confirmation per cell.
- "Bỏ quyền này" (the risk hint and the drawer's "Ai dùng gần đây") sets the change off at once; the bar appears.
- "Sửa nhanh" (copy from a role, turn a column on or off) is a toolbar menu on Quyền, since the bar is not there before a
  change.
- Tổng quan is one card per subsystem with a line per module, for everyone: the table "Module / Mức / Được làm / Phạm vi"
  and its row-opens-a-card-below were removed (a table above and blocks below was two styles in one page, with a short
  scroll box of its own). `role-table.tsx` and `role-table-rows.ts` are gone.
- The starter hint ("Máy gợi ý") is one line and a button.

## Historical notes (older, partly replaced above)

### Đợt 5 (cai-dat-5-man-v2, 04 Vai trò)

- **"Sửa quyền" is in the page head** (`RoleView`, `actions`), not the toolbar: it writes `edit=1`, and `RolePermissions`
  (`editFromHead`) turns edit mode on from that key at any time, then drops it. `onEditingChange` tells the head to hide
  the button while editing. A matrix mounted alone (the tests) keeps the toolbar button.
- **"Sửa nhanh" is one menu** in the SaveBar: "Sao chép từ vai trò khác" and "Bật hoặc tắt cả một cột".
- **A 409 keeps the draft and offers "Tải bản mới rồi áp lại N mô-đun"** (`reapply`): the changed modules wait in the
  module-level `REAPPLY` map (a minute at most), the tab remounts on the new revision and lays them over it. "Tải lại,
  bỏ thay đổi" drops them as before. The server does not say who saved, so the text does not name anyone.
- **M5 hint** ("Việc nên làm trước", `risk-hint.tsx`, `risk-suggestion.ts`): `GET /api/erp/settingsFigures/roleUsage`
  (30 days). Only `delete` and `cancel` of document types are suggested, since only `record.delete` and
  `record.cancel` of `doc.<type key>` are traced one to one; export and import leave other traces, so a missing row
  proves nothing. No hint when nobody holds the role or the usage was truncated. "Bỏ quyền này" opens edit mode with
  that action off (nothing saved until Lưu); "Giữ lại" is kept in `localStorage['erp2.roles.keepRisk:…']`.
- **The role list** has the "Theo vai trò / Theo module" switch on top (`below`) and one foot link "Mọi thay đổi quyền ở
  Nhật ký" (the general history view); the old foot rows are gone.

### Đợt 6 (cai-dat-5-man-v2, 04 Vai trò: Tổng quan, Theo module, hộp thoại)

- **Tổng quan, reading, is a table** (`role-table.tsx`, `role-table-rows.ts`): `DataTable` "Module / Mức / Được làm / Phạm vi", one
  row per subsystem (`rowsOf`: level = the strongest module's, plain chips in the columns' order, risk chips apart in the
  rose tone, the scopes held). A row (or its name) opens that subsystem's per-module card below the table (`Overview`, one
  section), whose lines still open the module drawer. Editing keeps the cards (cells matter there). The old `RoleCan`
  sentences block is gone. The "Chú giải" button now shows on Tổng quan too.
- **"Sửa quyền" in the head** no longer writes `edit=1`: `RolePermissions` hands its `startEditing` to the head through
  `registerEditStart` (a click is an event, so no set-state in an effect). `edit=1` still opens a mounted-fresh tab in edit
  mode (a new role) and is dropped.
- **Head line** "N người, Sửa <date> bởi <name>": `GET roles/:key` returns `lastEdit { at, byId, byName }`, the newest
  `permission.roleCreate` or `permission.roleUpdate` row of the trail for the role (`PermissionAdminService.lastEdit`);
  null when the trail has none.
- **Role list ⚠**: `RoleSummary.riskyActions` (count) is a document type's own high-risk flags plus an administration
  item's `delete`, `cancel`, `export`, `import` actions by name. It says "any", the matrix draws the exact figure.
- **Theo module** has the left list of modules by subsystem with "N vai trò" (`ModuleRows` in `role-nav.tsx`), from
  `GET /api/erp/permissions/moduleAccess/holders` (`moduleHolders`: role keys and people per module key, roles that skip
  every check left out). The per-module table on the right and its picker are unchanged (the picker is the phone's way).
- **Create-role dialog** "Bắt đầu từ…": blank or another role; the line under it (`role-start-summary.tsx`) counts the
  chosen role's actions and the risky ones among them (`actionCounts`). The request sends `copyFrom`.
- **Delete-role dialog**: `GET roles/:key/deleteImpact` (`deleteImpact`) says how many people receive the role and which of
  them hold no other role. "Thành viên" (`MEMBER_ROLE = 'member'`, given to every account) and a role given to everyone do
  not count as another role. Names are capped at 200; the dialog names 20.
- **Module drawer** "Ai trong vai trò này dùng gần đây" (M5): for `delete` and `cancel` the role holds on a document
  type, the uses in 30 days from `roleUsage`; "chưa dùng lần nào" only when the usage is complete (`moduleUse`), with
  "Bỏ quyền này". The M5 data has no per-person count, so the text never names a person.
- **A role with nothing** shows `StarterHint` ("Máy gợi ý", Tạo vai trò) while at most 3 roles exist; the empty block's
  text no longer repeats "Sửa quyền".
- Tests: `permission-matrix.test.tsx` and `permissions-page.test.tsx` open a row before a module; `role-table-rows`,
  `role-start-summary`; `tests/server/permissions.test.ts` covers `lastEdit`, `riskyActions`, `deleteImpact` and `holders`
  (200, 401, 403; 404 for an unknown role).
