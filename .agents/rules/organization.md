# Organisation: units, heads, deputies, members

The design is [docs/design/organization.md](../../docs/design/organization.md); what was built and why it differs is
in [build-decisions.md](../../docs/design/build-decisions.md), phase 5.

## Reading the tree

- Use `organizationServiceToken` and `snapshot()`. It reads one version row per request (memoised per request) and
  reloads the tree only after a write raised the version. Never query `orgUnits`, `orgMemberships` or
  `orgUnitDeputies` directly from a feature: a second reader bypasses the cache and the effective-unit rules.
  The one exception is a database-side filter or sort over people: `server/users/list-columns.ts` (the Users list's
  "in a unit" / "no unit" filters and its primary-unit sort) and `PermissionService.userPartitions` in
  `server/permissions/service.ts` (sorting `GET /api/erp/permissions/users`) put `orgMemberships`, `orgUnits` and
  `orgUnitDeputies` in SQL subqueries, always narrowed to the snapshot's `effective` units. Such a subquery reads no
  rows into the feature; anything that needs units in memory still goes through the snapshot.
- Inside a transaction that only reads the tree (a step that makes work, a check passed a transaction), use
  `snapshotFor(transaction)`: it reads the version through the transaction and answers the snapshot this process holds
  when the versions match (one query instead of six), otherwise loads through the transaction without keeping the
  result (perf-database.md, 3a). Inside an organisation write, which must see its own rows before it raises the
  version, use `snapshotIn(transaction)`; it is never cached. Never read the tree through the root connection inside
  a transaction: on SQLite the transaction holds the only connection.
- Every rule over the tree is a pure function in `server/organization/tree.ts`: effective units, superiors at level
  N (`headAtLevel`, `deputiesAtLevel`, `headChain`, `ofUnit`), the "Same unit" scope (`scopeUnits`), position and
  primary unit. Approval, assignment and data-scope code calls these; do not re-implement walking the tree.
- A unit counts only while it and every unit above it are active (`snapshot.effective`). A disabled subtree keeps its
  rows unchanged.

## Writing

- Write only through `OrganizationService`. Each write runs in one transaction that raises the version, records the
  audit trail (`org.*` actions, plus `permission.orgChange` per person whose roles may change) and notifies the
  affected users' clients after commit. A new write method must do all three.
- Unit codes are permanent: role assignments store them. A unit never used can be deleted (`deleteUnits`); a used one
  is only turned off. "Used" is defined in `unitDeletions` and in build-decisions.md ("Sửa sau rà soát UX trang quản
  trị (2026-11-21): phần server"): sub-units not deleted with it, members/head/deputies now, members on the trail,
  a role assignment (to the unit, or a unit a person's role is held at: `erpRoleUnitLimits`), a document's unit or a
  number counter.
- New codes follow the shared rule in `server/shared/codes.ts` (also role keys): letters a-z/A-Z without accents,
  digits, `.` `-` `_`, starting with a letter or digit, at most 64, unique ignoring case. The server never rewrites a
  code; it refuses it and names the characters (`metadata.characters`).
- At most one primary unit per person is kept by the service inside the transaction, not by a database constraint.
  Every write that makes a unit primary returns `replacedPrimary` (per person, the unit it replaced or null).
- The head of a unit is never one of its deputies (`HEAD_IS_DEPUTY`, field `deputyIds`), checked on create and on
  any update that names `headId` or `deputyIds`.
- `orgMemberships.title` is a person's job title in one unit, display only; the rules never read it.
- `orgUnits.tone` (migration 202611212000) is a unit's identity tone, one of the ten identity tone names or null to
  hash it from the code; display only, and only a top-level unit's tone is shown (its sub-units take it). Roles have
  one too: `erpRoleProfiles.tone` (migration 202611212100), see [users-permissions.md](users-permissions.md).

## Endpoints (all under `/api`, session required; `R` = `settings:org.units` read, `U` = update)

Errors are the standard body; `reason` is one of `UNIT_NOT_FOUND` (404), `MEMBER_NOT_FOUND` (404), `UNIT_EXISTS` (409),
`INVALID_UNIT_CODE`, `PARENT_NOT_FOUND`, `USER_NOT_FOUND`, `MOVE_TARGET_INVALID`, `PRIMARY_NOT_UNIQUE` (400
INVALID_ARGUMENT), `TRANSFER_TARGET_INVALID` (400, field `targetId`), `TRANSFER_UNDO_STALE` (400 FAILED_PRECONDITION, field `userIds`), `PARENT_CYCLE`, `HEAD_IS_DEPUTY`, `UNIT_IN_USE`
(400 FAILED_PRECONDITION). Refusals tied to a field carry `fieldViolations[].field`.

| Method and path                                  | Perm                           | Input                                                                               | Answer                                                                                                                                                                                                                                                                         |
| ------------------------------------------------ | ------------------------------ | ----------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `GET /org/units`                                 | R                              |                                                                                     | every unit with head, deputies, `active`, `effective`, `memberCount`, `subtreeMemberCount` (people in the unit and below, each once, by `branchReach`), `tone`, `intake {mode, assigneeId, autoMode}`; `issues=true` adds per-unit `issues`: see "The reworked page"           |
| `GET /org/summary`                               | R                              |                                                                                     | `{people, memberships}` over units in effect: people once, memberships each                                                                                                                                                                                                    |
| `POST /org/units`                                | U                              | `{id, title, parentId?, headId?, deputyIds?, sortOrder?, tone?}`                    | 201; bad code: 400 `INVALID_UNIT_CODE`, `fieldViolations[0].reason` = `EMPTY`/`TOO_LONG`/`BAD_START`/`BAD_CHARACTERS`, `metadata.characters`                                                                                                                                   |
| `PATCH /org/units/:unitId`                       | U                              | `{title?, parentId?, headId?, deputyIds?, sortOrder?, tone?}`                       | 204                                                                                                                                                                                                                                                                            |
| `PUT /org/units/:unitId/active`                  | U                              | `{active}`                                                                          | 204 (archive or restore)                                                                                                                                                                                                                                                       |
| `POST /org/units/:unitId/move`                   | U                              | `{targetId: string\|null, position: 'into'\|'before'\|'after'}`                     | 204; siblings renumbered 10, 20, …                                                                                                                                                                                                                                             |
| `POST /org/units/deletionCheck`                  | U                              | `{unitIds}` (≤200)                                                                  | `[{id, title, deletable, reasons[], archivable}]`; reasons `HAS_CHILDREN` `HAS_PEOPLE` `HAD_PEOPLE` `HAS_ROLE_ASSIGNMENTS` `HAS_DOCUMENTS` `HAS_NUMBER_COUNTERS` `UNIT_NOT_FOUND`                                                                                              |
| `POST /org/units/delete`                         | U                              | `{unitIds}`                                                                         | same rows plus `deleted`; one transaction, children first, `org.unitDelete` per unit                                                                                                                                                                                           |
| `DELETE /org/units/:unitId`                      | U                              |                                                                                     | 204; used: 400 `UNIT_IN_USE`, `metadata.reasons`                                                                                                                                                                                                                               |
| `GET /org/units/:unitId/members`                 | R                              | `scope`, `limit`, `offset`, `q`, `position`, `counts`                               | a page: see "The reworked page" below                                                                                                                                                                                                                                          |
| `POST /org/units/:unitId/members`                | U                              | `{userIds, primary?, title?}`                                                       | 200 `{replacedPrimary}`                                                                                                                                                                                                                                                        |
| `POST /org/units/:unitId/members/remove`         | U                              | `{userIds}`                                                                         | 204                                                                                                                                                                                                                                                                            |
| `PATCH /org/units/:unitId/members/:userId`       | U                              | `{title: string\|null}`                                                             | 204                                                                                                                                                                                                                                                                            |
| `DELETE /org/units/:unitId/members/:userId`      | U                              |                                                                                     | 204                                                                                                                                                                                                                                                                            |
| `PUT /org/units/:unitId/members/:userId/primary` | U                              |                                                                                     | 200 `{replacedPrimary}`                                                                                                                                                                                                                                                        |
| `PUT /org/users/:userId/units`                   | U                              | `{units: [{unitId, primary?, title?}]}`                                             | 200 `{replacedPrimary}`; replaces the person's memberships                                                                                                                                                                                                                     |
| `GET /org/users/:userId`                         | R or user read                 |                                                                                     | `{position, primaryUnitId, units[{id, title, isPrimary, effective, jobTitle}]` (primary first, then by join date), headOf, deputyOf, dispatcherOf}`; the last three `[{id, title}]`, effective units only; `dispatcherOf`= named in`orgUnitDispatchers`, not head/deputy seats |
| `GET /org/primaryUnits?userIds=a,b`              | R                              | ≤200 ids                                                                            | `[{userId, unitId, title}]`                                                                                                                                                                                                                                                    |
| `GET /org/userOptions`                           | U                              | `search, page, unitId+purpose (head\|deputy\|member), includeDisabled, exclude=a,b` | 20 per page; accent-insensitive; purpose leaves out deputies/head/members                                                                                                                                                                                                      |
| `GET /org/unitOptions`                           | R                              | `search, page, includeArchived, excludeSubtreeOf`                                   | 50 per page in tree order with `path`; accent-insensitive over code, title and path; archived hidden by default                                                                                                                                                                |
| `GET /erp/codes/suggest?kind=unit\|role&name=`   | U (unit) / Roles create (role) |                                                                                     | `{code, rule}`, lower case, `-2` when taken                                                                                                                                                                                                                                    |
| `GET /erp/codes/check?kind=&code=`               | same                           |                                                                                     | `{valid, problem, characters, taken, rule}`                                                                                                                                                                                                                                    |

## The reworked page (organization-ui.md, section 10, "Phiên T-S", 2026-11-24)

Reads are pure functions in `server/organization/queries.ts` over the snapshot and the Users directory
(`server/users/directory.ts`: id, name, username, email, disabled, in memory, its stamp read once per request), so they
query nothing of their own and two processes answer the same. Search arrives as a predicate the route builds with the
documents' accent-insensitive helpers, since this module may not import documents. The one write,
`OrganizationService.transferMembers`, sits in the block at the end of `service.ts`.

**Email (decision 4).** Only a caller holding `settings:org.units` update receives an address: `email: null` in the
members rows and `/org/people`; `/org/people` then also leaves the address out of what it
matches, so a reader cannot ask "is X's address …". The route checks `can(update)`; the client never hides it alone.

| Method and path                                 | Perm | Input                                                                                                                    | Answer                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| ----------------------------------------------- | ---- | ------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `GET /org/units/:unitId/members`                | R    | `limit` (1-100, default 50), `offset` (default 0), `q` (≤100), `position`, `counts=true\|false`; `scope=direct\|subtree` | `{data: Row[], meta: {limit, offset, hasMore, counts?}}`. Row `{id, name, username, email\|null, disabled, unitId, unitTitle, isMember, isPrimary, title, positions: ('head'\|'deputy'\|'dispatcher')[], primaryUnit: {id, title}\|null}`: members and the people holding a seat without being members (`isMember` false, `title` null). Order: head, deputy, dispatcher (first seat), then name, unit. `q` matches name, username, job title. `position`: `head` `deputy` `dispatcher` `lead` (any seat) `secondary` (member, primary unit elsewhere) `nonMember` `disabled`. `counts` `{all, head, deputy, dispatcher, lead, secondary, nonMember, disabled}` over the rows `q` keeps, before `position`; sent when `offset` is 0 unless `counts=false`. `subtree`: one row per person and unit, archived units below included. 404 `UNIT_NOT_FOUND` |
| `GET /org/people`                               | R    | `q` (≤100), `noUnit=true`, `limit` (1-50, default 20), `offset`                                                          | `{data: Person[], meta: {limit, offset, hasMore}}`, by name. Person `{id, name, username, email\|null, disabled, primaryUnit, units: [{id, title, isPrimary, effective, jobTitle}], positions: [{unitId, unitTitle, position, effective}]}`. `q` matches name and username (and email for editors); `noUnit` keeps enabled people in no unit in effect ("Người chưa có đơn vị", `inNoUnit`); with `noUnit=true` each person also has `createdAt` (read with the user directory) and `roles: [{key, title}]` (given directly, hidden roles left out; `title` a name or a translation key), from two reads for the page, never one per person; without `q` everyone by name                                                                                                                                                                                                                                                                                                                                                                                                                              |
| `POST /org/units/:unitId/members/transfer`      | U    | `{userIds (1-200), targetId, position?, title?, primary?}`                                                               | 200 `{moved: string[], replacedPrimary}`. One transaction; job title kept (a title already set in the target stays); target becomes primary where the source was. Already moved (not in source, in target) is skipped, `moved` omits them; in neither: 404 `MEMBER_NOT_FOUND`, nothing moves. Target unknown, off or the same unit: 400 `TRANSFER_TARGET_INVALID`. Seats in the source are not moved. "Xếp vào đơn vị" (2026-12-13): `position` `member` (default) \| `head` (one person; replaces the head, a deputy there stops being one; several: 400 `TRANSFER_SEAT_INVALID`, field `position`) \| `deputy` (naming the target's head: 400 `HEAD_IS_DEPUTY`) \| `dispatcher`; `title` sets the job title in the target (null clears, left out keeps); `primary: true` makes the target their primary unit (the unit the flag came from is kept in `details.before.primaryCleared`). The undo gives back all three (`details.before.seat`); a seat changed since: 400 `TRANSFER_UNDO_STALE` |
| `POST /org/units/:unitId/members/transfer/undo` | U    | `{userIds (1-200), targetId}`, the same as the move, on the source                                                       | 200 `{restored: string[]}`. Hoàn tác of a move: puts back what the move changed, read from its trail row (`details.before`): the source membership with its title, primary flag and join date, and the target one removed or returned to its title and primary flag. A person whose latest move is not this one, or whose memberships changed since: 400 `TRANSFER_UNDO_STALE` (field `userIds`), nothing put back. Already put back: skipped. Recorded as `org.memberTransferUndo` (from the target back to the source) with `details.undoOf`. The Chia tự động place the move took is put back (see assignment.md)                                                                                                                                                                                                                                   |
| `POST /org/members/resolve`                     | U    | `{lines (1-200, each ≤320), unitId?}`                                                                                    | `{matched, alreadyMember, disabled, duplicate: [{line, id, name, username, email}], unknown: string[]}`. Lines trimmed, empty ignored, username or email without case; each person once, under the first line; `disabled` cannot be added; unknown `unitId`: 400 `UNIT_NOT_FOUND` (field `unitId`). Writes nothing                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| `GET /org/units/:unitId/archiveImpact`          | U    |                                                                                                                          | `{unitId, archived, units, people, roleLosses: {people, roles: [{key, people}]}, steps: {count, units}, roleUnitLimits: {assignments, people, roles}}`. `units`: units below now in effect that stop; `people`: in the branch now; `roleLosses` compares each role's holders before and after (direct, unit, head, deputy; a role given to every signed-in person is skipped), so someone keeping it another way is not counted; `steps`: fixed-receiver steps to the branch's live units, `{count, units, items: [{id, title, typeTitle}] (first 5, translation keys), more}`; `roleUnitLimits`: roles held "tại đơn vị" naming the branch                                                                                                                                                                                                                                                                                                 |
| `GET /org/units/:unitId/overview`               | R    |                                                                                                                          | see below                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| `GET /org/units/:unitId/log`                    | R    |                                                                                                                          | see below                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |

`GET /org/units/:unitId/overview` answers `{unitId, counts, issues, lead, children, recent}` over the branch: the unit
and every unit below it in effect, or every unit below it when the unit itself is off.

- `counts {people, direct, secondary, units, depth, archived}`: people of the branch each once; members of the unit;
  of those, primary unit elsewhere; units below in effect; levels below; units below turned off themselves.
- `issues`: always `noHead`, `empty`, `noDispatcher`, `noReceiver`, `archivedSteps`, `disabledMembers` in this order, and
  `noUnit` last for a top-level unit only; each `{key, count, samples}` with `count` 0 included (the page hides 0) and
  three samples, `{id, title}` units in tree order or `{userId, name}` people by name. `empty` = nobody in the unit or
  below (as `subtreeMemberCount` 0). `noDispatcher` = intake `dispatch` (also the default) with no enabled head, deputy
  or named dispatcher. `noReceiver` = a fixed step sends work there and nobody enabled can take it, as
  `AssignmentService.route` decides (`unitReceives` in queries.ts). `archivedSteps` = a unit of the branch not in effect
  still receives a step. `disabledMembers` = people of the branch with a disabled account. `noUnit` = enabled people
  in no unit in effect. `noHead` counts every unit of the branch, the unit itself included.
- `lead {head: {id, name, disabled, isMember, jobTitle}|null, deputies: [{id, name, disabled, isMember}], dispatchers:
[{id, name, disabled}], intake: {mode, assignee|null, autoMode}, steps}`; `dispatchers` are the named ones only.
- `children {total, items}`: the first 12 direct sub-units in effect (all when the unit is off), each `{id, title, tone,
active, effective, head, subtreeMemberCount, childCount}`.
- `recent`: the last 3 changes from the `org.*` trail rows on the branch's units or linking them (a transfer is on the
  person, linked to both units), each `{id, occurredAt, actorId, actorName, action, objectType, objectId, objectLabel,
move, people, peopleCount, fields, count}`, `move` `{from: {id, title}, to: {id, title}}` for `org.memberTransfer` and
  `org.memberTransferUndo` (null otherwise); read through `AuditQuery.objectIds` in chunks of 500 units (audit.md), 30
  rows, shaped by `recentLines` (`server/organization/recent.ts`; org-chart.md says how): `people` names the first
  three of `peopleCount` people a line is about, `fields` what part of the unit changed, and the same change by one
  actor on one unit within a minute is one line with `count`. Each line also carries `unit` `{id, title}` (its trail
  object when that is a unit, else null). Tổng quan's "Mở Nhật ký" opens the unit's Log tab.
- Step counts come from `AssignmentService.stepCountsTo(unitIds)` (one read of the steps), the same rule as `stepsTo`.

`GET /org/units/:unitId/log?subtree&kind&actorId&from&to&cursor` is a unit's Nhật ký (components.md, "A record's change
log is its own Nhật ký tab"): the `org.*` trail rows on the unit or linking it, with `subtree=true` also on every unit
below it (the first 500 units, `AUDIT_MAX_OBJECT_IDS`; `meta.partial` says when the branch was cut), never another
branch's and never another module's. `kind` is `members`, `transfers`, `units` or `intake` (`LOG_KINDS` in
`server/organization/recent.ts`). 30 rows a page by cursor, `{data, meta: {nextCursor, partial}}`, the lines shaped as
`recent` with `people` naming up to 50 (`LOG_PEOPLE`) and grouping within the page; a bad cursor is 400
`INVALID_CURSOR`, an unknown unit 404. It needs `settings:org.units` read and no audit grant (owner decision B,
2026-11-24): Tổng quan already shows those rows to the same readers. Opening one row's detail
(`GET /audit/events/:id`) still needs the audit grant. Tests: `organization-log.test.ts` (signed out 401, no grant
403, a reader without the audit grant reading only the unit's own `org.*` rows, never a sibling branch's).

One counting rule, `branchReach` in queries.ts, for `subtreeMemberCount` of `GET /org/units`, the tree's "Không có
người", the overview's `counts.people`, `empty` and its children: below a unit in effect only the units in effect count
(people of a turned-off unit no longer count above it); a unit not in effect counts everything below it, so an archived
branch still shows who is in it. Until 2026-11-24 `GET /org/units` also counted turned-off units below.

"Người chưa có đơn vị" (`/org/people?noUnit=true`, the overview's `noUnit`) is `inNoUnit`: enabled and in no unit in
effect, the Users page's `unit=none` rule; someone left only in turned-off units is in none. Service accounts are never
listed (the directory holds `kind = 'person'` only); a system administrator counts like anyone, as on the Users page.

`GET /org/units` carries each unit's `intake {mode, assigneeId, autoMode}` (`intakeOf`, the default `dispatch` when
none is set) and, with `?issues=true`, `issues: ('noDisp'|'noRecv'|'archSteps')[]` per unit, by the overview's rules
for that unit alone (`unitFlags` in queries.ts, sharing `lacksDispatcher`, `lacksReceiver`, `archivedWithSteps` with
`unitOverview`): `noDisp` = `noDispatcher`, `noRecv` = `noReceiver`, both for a unit in effect; `archSteps` =
`archivedSteps`, for a unit not in effect. Without the parameter the field is absent and the steps are not read; with
it, one read of the steps (`stepCountsTo` over every unit) is added. Names come from the user directory index, so the
query count does not grow with units, heads or deputies (test on a 401-unit tree). The page's client is not changed
here: the Đơn vị con tab (`overview/children-model.ts`, `SERVER_FILTERS`) reads `?issues=true` when it takes this up.

Notes for the client sessions:

- Trail actions `org.memberTransfer` and `org.memberTransferUndo` (objectType `user`, `changes.fields.unitId {from,
to}`, `details {fromTitle, toTitle, jobTitle, primary, before, after}`, or `{…, undoOf}` for the undo, links to both
  units) have their labels in the audit page's action list and the locales (`audit.actions.org.*`). "Thay đổi gần đây"
  reads `recent[].move` to say where from and where to (T-C2).
- Submission keys: `transfer` and `transfer/undo` are naturally idempotent (a retry finds the people moved or put back
  and skips them) and `resolve` writes nothing, so none takes an operation key, like the rest of `/org`.
- Hoàn tác of a move calls `transfer/undo` (`unit-members.tsx`, `transfer`), never a move back: a move back would make
  a new source membership dated now, which changes the join date and the order of `GET /org/users/:userId`.
- Memberships load in a fixed order, join date (`createdAt`) then unit and user codes, so a person's units and "the
  earliest remaining unit" that takes over as primary are stable on every database.
- The unpaged members list (2026-11-24, T-S) was removed once no caller used it: every GET of
  `/org/units/:unitId/members` comes with `limit`, from `unit-members.tsx` and from Tổng quan (`limit=8`, its member
  lines and faces); `membership.tsx`, `add-people-dialog.tsx`, `user-form.tsx` and `user-admin/bulk.tsx` only POST
  there, and `user-admin/units-tab.tsx` reads `GET /org/users/:id`.
- Indexes: the overview's trail read uses `ix_audit_events_object` (objectType, objectId, occurredAt) and
  `pk_audit_links`; role limits `ix_erp_role_unit_limits_unit`. No migration was needed.
- Tests: `tests/server/organization-members-page.test.ts`, `organization-people.test.ts` (no address for a reader),
  `organization-transfer.test.ts`, `organization-resolve.test.ts`, `organization-overview.test.ts` (overview and archive
  impact; a generated 401-unit, 7-level tree whose overview costs as many queries as a leaf's). Helpers in
  `tests/server/org-fixture.ts`.

## Permissions

- Settings item `org.units` (read, update) guards `/api/org/...` and the page `/settings/organization`.
- Role subjects: `org.unit` (members of the unit and of every unit below), `org.head` and `org.deputy` (fixed `*`).
  They resolve from the snapshot on each request, so an appointment takes effect from the next request.
- A unit's Tổng quan reads `GET /api/erp/permissions/units/:unitId/roles` with `R` alone
  (`{held: [{key, title, tone, everyone}], assignable}`) and shows `held` read-only, each role linked to Vai trò ›
  Người nhận where it is given; `assignable` is filled only for holders of `user:*` `assign-role`. There is no
  unit-side write: the old `PUT`/`DELETE …/units/:unitId/roles/:key` were removed with the unit Roles tab
  (2026-11-23) and now answer 404; a unit gets a role through `PUT /api/erp/permissions/roles/:key/assignments`. Tests:
  `tests/server/unit-roles-audit-lookups.test.ts`.
- Roles held "tại đơn vị" (users-permissions.md) live in `server/organization/role-units.ts` because the documents
  module reads them for "Cùng đơn vị" and may depend on organisation but not on permissions. `unitsWithin(snapshot,
ids)` (tree.ts) turns the stored units into the effective units and everything effective below them.
- The unit's "Nhận việc" tab lists the steps that send work to it: `GET /api/work/units/:unitId/steps` (assignment.md).

## Client pages (organization-ui.md, session T-C1, 2026-11-24)

**2026-12-23:** the screen people land on is the cards screen, `client/pages/settings/organization/grid/`
(`home.tsx` shows it unless the address names `u`, `v`, `q`, `f`, `unit`, `tab` or `view`). Every change but a new
unit and the ⋯ actions waits in the bar and is saved by `PUT /api/org/grid` in one transaction, "Trực thuộc"
included. A unit under the company's one top unit (or the board among several) has its own card; deeper ones sit
inside. What follows describes the tree screen, still reached from ⋯ › Mở.

- `client/pages/settings/organization/index.tsx` is a `ListDetail` (resizable tree, `storageKey: 'org.tree'`, kept per
  browser). The address holds `u` (unit), `t` (tab, kept across units), `v` (`chart` | `nounit`), `q` (tree search,
  shared with the chart), `hl` (chart highlight) and the tabs' keys `mpos`, `msub` (Thành viên), `all`, `f` (Đơn vị
  con). `upgradeParams` (model.ts) rewrites an older `unit`, `tab`, `view=chart` on arrival; the page skips it while a
  child route renders, because `units/:unitId` (`unit-drawer.tsx`, now a redirect to `?u=`, route id kept for grants)
  upgrades its own keys and the two would race. Wide and tablet open on the first top-level unit; a phone shows the
  tree and the unit as two screens (`DetailHeader` back button). The tree's filters and open branches are page state:
  until the person toggles a branch the open set is derived while rendering (level 1 plus the chain to the unit).
- The tree (`unit-tree.tsx`, rows in `tree-row.tsx`) is an ARIA tree with roving focus; search and filters go through
  `treeView` (model.ts) and list `hits` for ↑ ↓; people matching the search come from `GET /org/people` (from two
  characters); the foot "Người chưa có đơn vị" counts `noUnit=true` (50+ when more) and opens `no-unit-view.tsx`. Rows
  drag only for an editor with a fine pointer; ⋯ › Chuyển cấp trên… does the same everywhere.
- The unit header (`unit-detail.tsx`): code, clickable path, Sơ đồ (not on a phone), ⓘ (code, path, roles; units have
  no creation date, so none shows), ⋯ from `useUnitActions(...).menuFor` (`unit-actions.tsx`): Xem trên sơ đồ, Sửa thông
  tin, Thêm đơn vị con, Chuyển cấp trên…, Lên trên, Xuống dưới, Lưu trữ… (with `archiveImpact` figures) or Khôi phục,
  Xoá (checked on click). A reader gets the same list with every change item off and the note "Bạn chỉ có quyền xem".
  Tabs: `overview`, `members`, `children` (only with sub-units), `work`, `log`; the Tổng quan, Đơn vị con, Nhận việc and
  Nhật ký bodies and the chart belong to T-C2 (`overview/`, `chart/`), imported only from their `index.ts`.
- Thành viên (`unit-members.tsx`) reads the page mode of `GET /org/units/:unitId/members` (50 a page, counts kept per
  search and scope, position filter, "the units below"). Row menu: Đặt làm trưởng (asks when it replaces one), phó,
  điều phối, Bỏ vị trí, then the membership editor's items with "Chuyển sang đơn vị khác…" (`members/transfer`);
  bulk: primary unit, job titles, transfer, remove. Hoàn tác of a transfer calls `members/transfer/undo`. The old
  unpaged members list was removed (T-S, 2026-11-24).
- "Thêm người" (`add-people-dialog.tsx`): pick people or paste a list (`POST /org/members/resolve`), a seat with "Cũng
  là thành viên" ticked by default, title, primary unit (naming whose primary moves), one Hoàn tác for everything.
  `updateDispatchers` there is the one writer of named dispatchers (`PUT work/units/:id/intake`, keeping the mode);
  it sends Chia tự động's people back only while still members (else 400 `INTAKE_INVALID`) and returns who it newly
  named. Someone already in the chosen seat (head and deputies count as dispatchers) is said so, not counted, and left
  alone by Hoàn tác, which removes only the people this save named or added. Adding and seating are two requests (no
  server call does both): a refused seat removes the people just added again and says so in the box.
- A person opens as `PersonSheet` (`user-units.tsx`; right pane from 1024px, bottom sheet below) from a search
  result, a name in Thành viên, the people in no unit or Tổng quan (which hands only an id; the page fills the name from
  the tree's heads and deputies when it can). Units with a primary radio, the membership editor's row menu, "Thêm vào
  đơn vị", and "Giữ vị trí ở" for seats held without membership; "Mở hồ sơ" only for an editor who may read users.
- Membership (add, primary unit, job title, leave) goes through `useMembershipEditor` in `membership.tsx`, shared with
  the profile's Đơn vị tab (`user-admin/units-tab.tsx`). Undo toasts use `useUndoableChange`
  (`client/pages/settings/permissions/undo-change.ts`).
- Read-only (`settings:org.units` read only): the server sends no addresses; main buttons stay but are off with ⓘ, no
  row selection or row menus, nothing drags. Tests: `tests/client/organization-page.test.tsx`, `org-tree.test.tsx`,
  `org-add-people.test.tsx`, `org-read-only.test.tsx`, `settings-record-drawers.test.tsx` (the old unit address).
  In a browser, `tests/playwright/organization-page.test.ts` runs find a person, paste a list, a non-member head and
  a move to another unit, each with Hoàn tác and a before/after comparison, plus a reader's view. By default it signs
  in for real but answers `/api/org/*` and the grants from an in-memory organisation (1440, 1024, 768, 390; touch
  below 1024), so it changes no data; keep that organisation in step with the contract above. `ORG_DATA=live` runs it
  on the An Phát test data at 1440 and 390 (`E2E_EMAIL` with Nhân sự, `E2E_READER_EMAIL` with Quản lý đơn vị); the
  data comes back, but the trail keeps a row for each change and its undo.

## Tests

`tests/server/organization-tree.test.ts` (the Phòng 1–5 example), `tests/server/organization.test.ts` (routes,
inheritance, cache read counts), `tests/database/organization-migration.test.ts`,
`tests/client/organization-page.test.tsx` (positions, undo, read-only dispatchers, steps, no Roles tab),
`tests/server/admin-review-org.test.ts` (codes, head ≠ deputy, move, units of a person,
deletion policy), `tests/database/admin-review-migration.test.ts`, `tests/server/organization-tone-counts.test.ts` (tone,
people counted once, a branch's members), `tests/database/org-unit-tone-migration.test.ts`.
