# Organisation chart and the unit tabs Overview, Sub-units, Intake, Log

The design is [docs/design/organization-ui.md](../../docs/design/organization-ui.md), mục 5, 6, 7 and 10; the shared
tree and its server rules are in [organization.md](organization.md). This file covers what session T-C2 built under
`client/pages/settings/organization/`: `chart/`, `overview/` and `unit-intake.tsx`. The page shell (unit tree, header,
tabs) imports them only through `chart/index.ts` and `overview/index.ts`.

## The whole-tree chart (`chart/`)

- `OrgChart` stands in for the detail pane while the URL says `v=chart`. It reads `q` (search) and `hl` (`noHead` |
  `empty`) from `params` and writes them through `go`, both in **one** `go` call: two URL writes in one event lose the
  first. A search, a highlight and ↑ ↓ only outline the result and move the view to it (`reveal`); they never select
  it, so the unit picked before stays selected and "back to the selected unit" returns to it. Only tapping a box or
  Enter in the search box selects (`goTo`, then `onSelect`); Enter pressed before the debounce ran selects the first
  match of what is typed.
- The chart searches what was typed at once and keeps a local copy of `q`/`hl`; a value arriving through the URL (the
  tree's search, a link) replaces it. Keep that, or the first result waits for a router navigation.
- Pure rules live in `chart/model.ts` (marks, search index without accents, targets, path) and `chart/layout.ts` (box
  positions, open levels). Test them without React (`tests/client/org-chart-layout.test.ts`).
- React Flow draws only the boxes in view (`onlyRenderVisibleElements`). That works only because every node carries
  `measured` and `handles` (`BOX_SIZE`, `NO_HANDLES` in `chart-canvas.tsx`): without them React Flow 12 takes a
  forced first render and mounts all 436 boxes, the difference between 74 ms and 400 ms to open everything. Keep both
  when changing a node.
- Folding a branch and "Mở hết" hold the box in view still (`keepStill`) instead of sliding the view to it: sliding
  across a wide-open chart mounts every box it passes.
- Box data objects are shared while nothing a box shows changed (`useSharedMap` in `use-shared.ts`), so React Flow
  redraws only the boxes that did. Add a new box field to `sameBox` too.
- The minimap is drawn by the chart itself, not React Flow's. On a phone the chart opens as `DrillList`, the tree read
  level by level, with a switch to the drawing.

## Sub-units tab (`overview/unit-children.tsx`)

- One URL key `f` holds the one chip on (`noHead`, `empty`, `arch`, `noDisp`, `noRecv`, `archSteps`); `all=1` lists
  every level. The rows come from the page's `GET /api/org/units`, in tree order (`branchRows` in
  `overview/children-model.ts`).
- `noHead`, `empty` and `arch` are counted from those rows. `noDisp`, `noRecv` and `archSteps` are counted from
  `GET /api/org/units?issues=true` (each unit's `issues`, organization.md "The reworked page"), which the tab reads
  itself so the page and its other tabs never pay for the steps read. The path is the same for every unit, so moving
  between units reads nothing more; the tab reads it again when the page's list changes (a new `units` array). Until
  the flags arrive the server chips are hidden, except one already on through `f`, shown without a figure.
- The "Cách nhận việc" column comes from each row's `intake` (always sent since that change). `FlaggedUnit` in
  `children-model.ts` names `intake` and `issues` until the page's `OrgUnitRow` does.
- The table's `columns` are memoised: TanStack renders each cell function as a component, so new functions on every
  render remount every cell and lose a click landing during a re-render.
- Pass `listState` to `DataTable`: it treats only its own column filters as filtering, so without it a chip that leaves
  nothing shows the "all archived" empty state.

## Overview tab (`overview/unit-overview.tsx`)

- Laid out by components.md, owner's review rule 11 (mockup v3 in `storage/ui-workflow/fixes-1124/org-overview-v3/`):
  a strip of figures, then a main column (Cần xử lý, the direct sub-units or for a unit with nothing below its
  members, Thay đổi gần đây) and a 17rem side column (Người phụ trách, Nhận việc, Thành viên trực tiếp as faces),
  sections divided by hairlines, every list line one `Line`. Below 680px of the tab's content one column: figures,
  lead, issues, structure, intake, recent, people.
- Two calls: `GET /api/org/units/:unitId/overview`, and `GET /api/org/units/:unitId/members?limit=8&offset=0` for the
  member lines and faces (rows of another unit are dropped). `issues` always lists every issue, zeros included; the
  tab hides the zeros. "No head" counts the unit itself, root included.
- Where each issue line leads is `issueTarget` in `overview/model.ts`. A unit with nothing below opens Members filtered
  to the people in charge rather than an empty Sub-units tab.
- `tone` is an optional prop; without it the bars use `unitToneOf(unitId)`. The page shell should pass
  `unitTone(tree, unit.id)` so the bars match the unit's block colour.
- Each heading's link opens a tab without filters through `onGo({ open })` (`members`, `children`, `work`, `log`); the
  page clears the tabs' own keys with it. "Mở Nhật ký" opens the unit's Nhật ký tab, never the shared audit page.
- The figures are plain numbers in one strip: people in the branch, direct members (how many also belong elsewhere),
  units below (levels deep, and archived ones when there are some) and the steps sending work here; a unit with
  nothing below shows Thành viên, Kiêm nhiệm and the steps.
- Thay đổi gần đây (rules 2 and 3): an icon of the kind of change (`CHANGE_ICONS`), then "Thêm Bùi Thanh Sơn vào Tổ dự
  án", "Bỏ … khỏi …", "Sửa tên và trưởng đơn vị: …", "Đổi cách nhận việc: …" (`ChangeWords`, keys `orgChart.overview.change.*`
  and `field.*`), clamped to two rows, then a muted "actor, 3 giờ trước" whose `<time title>` holds the exact time. A
  move of members or its Hoàn tác reads "Bùi Thanh Sơn: Tổ bán lẻ → Tổ dự án" from `recent[].move`, each unit a button
  that selects it (`MoveWords`), the undo led by a "Hoàn tác" badge. A field key with no `field.*` label is left out of
  "Sửa …"; at most two fields are named and the rest counted ("Sửa tên, trực thuộc và 2 trường khác: …",
  `LINE_FIELDS`, `change.fieldsMore`); the head and deputies read "trưởng đơn vị", "phó đơn vị", never a bare "trưởng"
  that reads like "trường". A line with no names or fields falls back to "action: object".
- `recent` holds at most three lines (`RECENT_ROWS`). The words are `ChangeWords` in `overview/change-words.tsx`, their
  pieces (`CHANGE_ICONS`, `SLOT`, `fillSlots`) in `overview/change-slots.ts`, both shared with the Log tab.
- `recent` comes from `recentLines` (`server/organization/recent.ts`): it reads 30 trail rows, names the people a row
  is about (`people`, first three of `peopleCount`), lists the changed `fields`, and makes the same change by one actor
  on one unit within a minute (or one request) one line with `count`, except moves. Test it without a database in
  `tests/server/org-recent-lines.test.ts`.

## Log tab (`overview/unit-log.tsx`)

- The unit's Nhật ký (components.md, "A record's change log is its own Nhật ký tab"), last of the tabs, for every
  reader of Tổ chức (owner decision B). `GET /api/org/units/:unitId/log` (organization.md) pages 30 lines by cursor;
  the next page loads when the full-width "Tải thêm" scrolls into view.
- One toolbar row, the shared `FoldingFilterBar` (components.md, review rule 2): Khoảng thời gian, Loại (`all`,
  `members`, `transfers`, `units`, `intake`; `LOG_KINDS` in `overview/model.ts` mirrors the server's), Người làm, and
  for a unit with units below the "Gồm các cấp dưới" switch, on by default. Below 66rem of bar (`unfoldAt='lg'`: the five
  Loại labels need it even without the switch) Loại and Người làm fold behind "Lọc"; the switch stays beside it while the line has 32rem and otherwise goes into
  the sheet or popover, so at 390 the first line sits right under one filter row. The address keys
  are `LOG_PARAMS` (`from`, `to`, `logKind`, `logActor`, `logActorName`, `logOwn=1` for the unit alone); selecting
  another unit clears them.
- Table from md (Thời gian, Người làm, Loại, Thay đổi, and Đơn vị while the branch is shown), cards on a phone. The
  change words leave the unit out (`withUnit={false}`); a line about more than three people opens in place to name up
  to 50.
- With `settings:audit.events` read the time is a link to `log/:eventId` and a click on the line follows it: the
  audit trail's "Chi tiết thao tác" drawer, a child route of the page (`settingsOrganizationAuditEvent`, its own
  `authz` on the audit grant), whose "Cùng phiên" and "Cùng đối tượng" lead to the trail. Without the grant the lines
  are text. Buttons inside a line (a unit) never open it.

## Intake tab (`unit-intake.tsx`)

- Reads `GET /api/work/units/:id/intake` and `.../steps`; the change dialog PUTs the intake keeping `dispatcherIds`
  (those are set on the Members tab).
- The dialog follows owner's review rule 9 (components.md): the four modes as a two-by-two grid of small cards (icon,
  name, `orgChart.intake.short.*`), the chosen mode's full sentence under it, "Kiểu chia" as a `SegmentedFilter` only
  for Chia tự động, the body scrolling between a fixed header and footer, a bottom sheet on a phone. "Người nhận" is on
  screen without scrolling at 1024×768; check it again when adding anything above the list.
- The dialog is a plain `Dialog`, not a route overlay, so it asks before discarding changes with its own `AlertDialog`
  (the system `routeOverlay.discard*` strings). A plain dialog does not ask by itself.

## Strings

All copy is in `client/locales/org-chart/{en-US,zh-CN,vi-VN}.ts`, spread into the main locale files as `orgChart`.

## Checking it

- Client tests: `org-chart-layout.test.ts`, `org-chart.test.tsx`, `org-children.test.tsx`, `org-overview.test.tsx`,
  `org-unit-log.test.tsx`, and `assignment-ui.test.tsx` for the intake tab. Server: `organization-log.test.ts` (who may
  read a unit's log and what it never returns) and `org-recent-lines.test.ts`.
- Browser fixture: `tests/fixtures/org-chart.html` (signed in, under the dev server) mounts the real shell plus
  `/fixture/org-chart`. `?data=big` (default) answers the unit list, overview, a unit's members (`fixtureMembers`), intake and steps in the browser with the
  generated 436-unit tree from `tests/fixtures/org-chart-units.ts`; `?data=real` reads the server. `tab=overview`,
  `tab=children` or `tab=work` shows that tab of unit `u` instead of the chart; `ro=1` is a read-only viewer. Nothing
  is written.
- Measure against a production build, never the dev server (React's development build is several times slower):
  `APP_BASE_PATH=/main pnpm exec vite build --config tests/fixtures/org-chart.vite.mts`, then copy the
  `<script id="nocobase-runtime-config">` element from the page the dev server serves for the fixture into
  `storage/ui-workflow/org-chart/dist/tests/fixtures/org-chart.html`, serve it with `vite preview` on the same config,
  and run `tests/playwright/org-chart.test.ts` with `APP_URL` pointing there. Its last test measures open everything,
  fold, unfold, search and reaching a result at CPU ×1 and ×4.
