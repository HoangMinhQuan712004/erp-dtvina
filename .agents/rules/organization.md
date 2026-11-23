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
INVALID_ARGUMENT), `TRANSFER_TARGET_INVALID` (400, field `targetId`), `PARENT_CYCLE`, `HEAD_IS_DEPUTY`, `UNIT_IN_USE`
(400 FAILED_PRECONDITION). Refusals tied to a field carry `fieldViolations[].field`.

| Method and path                                  | Perm                           | Input                                                                               | Answer                                                                                                                                                                                                                                       |
| ------------------------------------------------ | ------------------------------ | ----------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `GET /org/units`                                 | R                              |                                                                                     | every unit with head, deputies, `active`, `effective`, `memberCount`, `subtreeMemberCount` (people in the unit and below, each once), `tone`                                                                                                 |
| `GET /org/summary`                               | R                              |                                                                                     | `{people, memberships}` over units in effect: people once, memberships each                                                                                                                                                                  |
| `POST /org/units`                                | U                              | `{id, title, parentId?, headId?, deputyIds?, sortOrder?, tone?}`                    | 201; bad code: 400 `INVALID_UNIT_CODE`, `fieldViolations[0].reason` = `EMPTY`/`TOO_LONG`/`BAD_START`/`BAD_CHARACTERS`, `metadata.characters`                                                                                                 |
| `PATCH /org/units/:unitId`                       | U                              | `{title?, parentId?, headId?, deputyIds?, sortOrder?, tone?}`                       | 204                                                                                                                                                                                                                                          |
| `PUT /org/units/:unitId/active`                  | U                              | `{active}`                                                                          | 204 (archive or restore)                                                                                                                                                                                                                     |
| `POST /org/units/:unitId/move`                   | U                              | `{targetId: string\|null, position: 'into'\|'before'\|'after'}`                     | 204; siblings renumbered 10, 20, …                                                                                                                                                                                                           |
| `POST /org/units/deletionCheck`                  | U                              | `{unitIds}` (≤200)                                                                  | `[{id, title, deletable, reasons[], archivable}]`; reasons `HAS_CHILDREN` `HAS_PEOPLE` `HAD_PEOPLE` `HAS_ROLE_ASSIGNMENTS` `HAS_DOCUMENTS` `HAS_NUMBER_COUNTERS` `UNIT_NOT_FOUND`                                                            |
| `POST /org/units/delete`                         | U                              | `{unitIds}`                                                                         | same rows plus `deleted`; one transaction, children first, `org.unitDelete` per unit                                                                                                                                                         |
| `DELETE /org/units/:unitId`                      | U                              |                                                                                     | 204; used: 400 `UNIT_IN_USE`, `metadata.reasons`                                                                                                                                                                                             |
| `GET /org/units/:unitId/members`                 | R                              | `scope`, `limit`, `offset`, `q`, `position`, `counts`                               | page mode or the old list: see "The reworked page" below                                                                                                                                                                                     |
| `POST /org/units/:unitId/members`                | U                              | `{userIds, primary?, title?}`                                                       | 200 `{replacedPrimary}`                                                                                                                                                                                                                      |
| `POST /org/units/:unitId/members/remove`         | U                              | `{userIds}`                                                                         | 204                                                                                                                                                                                                                                          |
| `PATCH /org/units/:unitId/members/:userId`       | U                              | `{title: string\|null}`                                                             | 204                                                                                                                                                                                                                                          |
| `DELETE /org/units/:unitId/members/:userId`      | U                              |                                                                                     | 204                                                                                                                                                                                                                                          |
| `PUT /org/units/:unitId/members/:userId/primary` | U                              |                                                                                     | 200 `{replacedPrimary}`                                                                                                                                                                                                                      |
| `PUT /org/users/:userId/units`                   | U                              | `{units: [{unitId, primary?, title?}]}`                                             | 200 `{replacedPrimary}`; replaces the person's memberships                                                                                                                                                                                   |
| `GET /org/users/:userId`                         | R or user read                 |                                                                                     | `{position, primaryUnitId, units[{id, title, isPrimary, effective, jobTitle}], headOf, deputyOf, dispatcherOf}`; the last three `[{id, title}]`, effective units only; `dispatcherOf` = named in `orgUnitDispatchers`, not head/deputy seats |
| `GET /org/primaryUnits?userIds=a,b`              | R                              | ≤200 ids                                                                            | `[{userId, unitId, title}]`                                                                                                                                                                                                                  |
| `GET /org/userOptions`                           | U                              | `search, page, unitId+purpose (head\|deputy\|member), includeDisabled, exclude=a,b` | 20 per page; accent-insensitive; purpose leaves out deputies/head/members                                                                                                                                                                    |
| `GET /org/unitOptions`                           | R                              | `search, page, includeArchived, excludeSubtreeOf`                                   | 50 per page in tree order with `path`; accent-insensitive over code, title and path; archived hidden by default                                                                                                                              |
| `GET /erp/codes/suggest?kind=unit\|role&name=`   | U (unit) / Roles create (role) |                                                                                     | `{code, rule}`, lower case, `-2` when taken                                                                                                                                                                                                  |
| `GET /erp/codes/check?kind=&code=`               | same                           |                                                                                     | `{valid, problem, characters, taken, rule}`                                                                                                                                                                                                  |

## The reworked page (organization-ui.md, section 10, "Phiên T-S", 2026-11-24)

Reads are pure functions in `server/organization/queries.ts` over the snapshot and the Users directory
(`server/users/directory.ts`: id, name, username, email, disabled, in memory, its stamp read once per request), so they
query nothing of their own and two processes answer the same. Search arrives as a predicate the route builds with the
documents' accent-insensitive helpers, since this module may not import documents. The one write,
`OrganizationService.transferMembers`, sits in the block at the end of `service.ts`.

**Email (decision 4).** Only a caller holding `settings:org.units` update receives an address: `email: null` in the
page rows, `/org/people`, and `""` in the old members list; `/org/people` then also leaves the address out of what it
matches, so a reader cannot ask "is X's address …". The route checks `can(update)`; the client never hides it alone.

| Method and path                            | Perm | Input                                                                                                                           | Answer                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| ------------------------------------------ | ---- | ------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `GET /org/units/:unitId/members` (page)    | R    | any of `limit` (1-100, default 50), `offset` (default 0), `q` (≤100), `position`, `counts=true\|false`; `scope=direct\|subtree` | `{data: Row[], meta: {limit, offset, hasMore, counts?}}`. Row `{id, name, username, email\|null, disabled, unitId, unitTitle, isMember, isPrimary, title, positions: ('head'\|'deputy'\|'dispatcher')[], primaryUnit: {id, title}\|null}`: members and the people holding a seat without being members (`isMember` false, `title` null). Order: head, deputy, dispatcher (first seat), then name, unit. `q` matches name, username, job title. `position`: `head` `deputy` `dispatcher` `lead` (any seat) `secondary` (member, primary unit elsewhere) `nonMember` `disabled`. `counts` `{all, head, deputy, dispatcher, lead, secondary, nonMember, disabled}` over the rows `q` keeps, before `position`; sent when `offset` is 0 unless `counts=false`. `subtree`: one row per person and unit, archived units below included. 404 `UNIT_NOT_FOUND` |
| `GET /org/units/:unitId/members` (old)     | R    | none of those five, `scope?`                                                                                                    | the old array `[{id, name, email, isPrimary, title, disabled, unitId, unitTitle}]`, members only, now capped at 1 000 rows; kept until T-C1's page replaces `unit-members.tsx`, then remove it                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| `GET /org/people`                          | R    | `q` (≤100), `noUnit=true`, `limit` (1-50, default 20), `offset`                                                                 | `{data: Person[], meta: {limit, offset, hasMore}}`, by name. Person `{id, name, username, email\|null, disabled, primaryUnit, units: [{id, title, isPrimary, effective, jobTitle}], positions: [{unitId, unitTitle, position, effective}]}`. `q` matches name and username (and email for editors); `noUnit` keeps enabled people in no unit ("Người chưa có đơn vị"); without `q` everyone by name                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| `POST /org/units/:unitId/members/transfer` | U    | `{userIds (1-200), targetId}`                                                                                                   | 200 `{moved: string[], replacedPrimary}`. One transaction; job title kept (a title already set in the target stays); target becomes primary where the source was. Already moved (not in source, in target) is skipped, `moved` omits them; in neither: 404 `MEMBER_NOT_FOUND`, nothing moves. Target unknown, off or the same unit: 400 `TRANSFER_TARGET_INVALID`. Seats are not moved                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| `POST /org/members/resolve`                | U    | `{lines (1-200, each ≤320), unitId?}`                                                                                           | `{matched, alreadyMember, disabled, duplicate: [{line, id, name, username, email}], unknown: string[]}`. Lines trimmed, empty ignored, username or email without case; each person once, under the first line; `disabled` cannot be added; unknown `unitId`: 400 `UNIT_NOT_FOUND` (field `unitId`). Writes nothing                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| `GET /org/units/:unitId/archiveImpact`     | U    |                                                                                                                                 | `{unitId, archived, units, people, roleLosses: {people, roles: [{key, people}]}, steps: {count, units}, roleUnitLimits: {assignments, people, roles}}`. `units`: units below now in effect that stop; `people`: in the branch now; `roleLosses` compares each role's holders before and after (direct, unit, head, deputy; a role given to every signed-in person is skipped), so someone keeping it another way is not counted; `steps`: fixed-receiver steps to the branch's live units; `roleUnitLimits`: roles held "tại đơn vị" naming the branch                                                                                                                                                                                                                                                                                                 |
| `GET /org/units/:unitId/overview`          | R    |                                                                                                                                 | see below                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |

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
  in no unit. `noHead` counts every unit of the branch, the unit itself included.
- `lead {head: {id, name, disabled, isMember, jobTitle}|null, deputies: [{id, name, disabled, isMember}], dispatchers:
[{id, name, disabled}], intake: {mode, assignee|null, autoMode}, steps}`; `dispatchers` are the named ones only.
- `children {total, items}`: the first 12 direct sub-units in effect (all when the unit is off), each `{id, title, tone,
active, effective, head, subtreeMemberCount, childCount}`.
- `recent`: the last 6 `org.*` trail rows on the branch's units or linking them (a transfer is on the person, linked to
  both units), each `{id, occurredAt, actorId, actorName, action, objectType, objectId, objectLabel}`; read through
  `AuditQuery.objectIds` in chunks of 500 units (audit.md). Not a URL filter of the audit page: "Xem nhật ký" links
  with `module=organization` today.
- Step counts come from `AssignmentService.stepCountsTo(unitIds)` (one read of the steps), the same rule as `stepsTo`.

Notes for the client sessions:

- Trail action `org.memberTransfer` (objectType `user`, `changes.fields.unitId {from, to}`, `details {fromTitle,
toTitle, jobTitle, primary}`, links to both units) needs its label in the audit page's action list and locales.
- Submission keys: `transfer` is naturally idempotent (a retry finds the people moved and skips them) and `resolve`
  writes nothing, so neither takes an operation key, like the rest of `/org`.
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

## Client pages (access-redesign.md, 2026-11-23)

- `client/pages/settings/organization/`: tabs of a unit are `overview`, `members`, `work` (`DETAIL_TABS`); there is no
  Roles tab. The unit form (`unit-form.tsx`) has Tên, Mã, Trực thuộc, Màu only: heads and deputies are set in Thành viên.
- Thành viên (`unit-members.tsx`) is the one place that answers who is here and in which position: a Vị trí column
  (Trưởng, Phó, Điều phối, Thành viên), rows for a head, deputy or dispatcher who is not a member (marked "không là
  thành viên"), and a row menu Đặt làm trưởng (asks when it replaces a head), Thêm làm phó, Thêm làm người điều phối,
  Bỏ vị trí. Head and deputies are written with `PATCH /api/org/units/:id {headId, deputyIds}`; dispatchers with
  `GET` then `PUT /api/work/units/:id/intake`, keeping the mode and its people. Each change saves at once and its toast
  offers Hoàn tác, which writes back the previous head/deputies or dispatchers.
- Membership (add, primary unit, job title, leave) goes through `useMembershipEditor` in `membership.tsx`, shared with
  the profile's Đơn vị tab (`user-admin/units-tab.tsx`), which shows head and deputy as labels with "Sửa ở Tổ chức".
  Undo after leaving puts back the primary unit and the job title.
- Tổng quan (`unit-overview.tsx`): added dispatchers, the roles the unit gives and the intake mode, all read-only with
  links to where they change. Nhận việc (`unit-intake.tsx`) lists dispatchers read-only ("Sửa ở Thành viên") and the
  steps that send work to the unit (`StepsHere`), linked to Quy trình when the viewer may read processes.
- Undo toasts use `useUndoableChange` (`client/pages/settings/permissions/undo-change.ts`).

## Tests

`tests/server/organization-tree.test.ts` (the Phòng 1–5 example), `tests/server/organization.test.ts` (routes,
inheritance, cache read counts), `tests/database/organization-migration.test.ts`,
`tests/client/organization-page.test.tsx` (positions, undo, read-only dispatchers, steps, no Roles tab),
`tests/server/admin-review-org.test.ts` (codes, head ≠ deputy, move, units of a person,
deletion policy), `tests/database/admin-review-migration.test.ts`, `tests/server/organization-tone-counts.test.ts` (tone,
people counted once, a branch's members), `tests/database/org-unit-tone-migration.test.ts`.
