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
  list follows at once through a deferred value), `granted=0` for Tất cả (the default is Đã cấp), `risk=1` for Rủi ro.
  `edit=1` opens edit mode once and is dropped from the address. The page's `clearSubParams()` clears them all when the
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
- In edit mode, cells are 40px on touch (`pointer-coarse:`). The name column and the header stay sticky. A phone shows
  Tổng quan only, and editing there uses the DetailDrawer.

## Performance

50 modules × 11 columns (422 cells), development build on the real site, from the click to the second frame after it
(`tests/playwright/permission-matrix.test.ts`, the last test, 2026-11-24; runs differ by about 20% with the box's load):

| CPU | tick median / max | search median / max | open a module median / max | layout switch median / max |
| --- | ----------------- | ------------------- | -------------------------- | -------------------------- |
| x1  | 77 / 205 ms       | 383 / 467 ms        | 101 / 145 ms               | 283 / 422 ms               |
| x4  | 312 / 878 ms      | 3767 / 5550 ms      | 142 / 368 ms               | 1350 / 1689 ms             |

Before the memo work, a tick took 230 ms at x1. A profile of a search puts most of its time in `jsxDEV` (debug
element creation, development build only) for the rows it mounts. The test asserts the x1 tick median below 100 ms, and
`tests/client/permission-matrix-renders.test.tsx` counts row renders when the address changes (38 with an unstable `go`,
at most 4 now). Keep these rules, or every row renders again:

- The page's `go` (`permissions/index.tsx`) reads `setParams` through a ref and never changes: react-router makes a new
  `setSearchParams` on each search change, and `go` → `safeGo` → `open` → `handlers` would change with it each time
  `q`, `m` or a filter is written.
- `ModuleRow` is memoized. Every prop it gets must be stable across a tick: `handlers` is one memo, `firstOfGroup` and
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
  1440, 1024, 768 (touch) and 390, plus the performance test. The Playwright file is `.test.ts` because of the config's
  `testMatch`. The performance test swaps the catalog and the role in the browser only and aborts every write.
