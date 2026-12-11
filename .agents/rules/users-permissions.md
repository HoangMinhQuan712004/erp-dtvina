# Users and permissions administration

What the Users and Phân quyền pages call beyond the plugins' own routes. Why each rule exists is in
[build-decisions.md](../../docs/design/build-decisions.md), "Sửa sau rà soát UX trang quản trị (2026-11-21): phần server".

## Accounts

- Accounts belong to the Users and Authentication plugins. The application adds `server/users/admin.ts` (deletion,
  bulk actions, guards), `server/users/directory.ts` (accent-insensitive search index) and
  `server/users/account-guard.ts` (the guards in front of the plugin's own `/api/users/:userId/*` routes). Never edit
  the plugins' packages.
- **Deletion policy.** An account never used is deleted for real (soft delete through the Authentication plugin, so
  old references still read its name); a used one can only be disabled. "Used": `SIGNED_IN` (a sign-in on the trail or
  a session), `HAS_ACTIVITY` (any trail row with the person as actor), `HAS_DOCUMENTS` (creator or owner in
  `docRegistry`), `HAS_API_KEYS`. Deleting first removes the person's direct roles and places in the organisation, each
  on the trail. The plugin's own `DELETE /api/users/:userId` stays "not configured" (409).
- **Guards**, on every account action from any route: `SELF_DISABLE_NOT_ALLOWED`, `SELF_DELETE_NOT_ALLOWED`,
  `LAST_ADMINISTRATOR` (the last enabled person holding an unrestricted role directly), `PROTECTED_ACCOUNT` (only a
  system administrator changes a system administrator's account; 403). Others are 400 FAILED_PRECONDITION.
- Search ignores accents and case everywhere people are searched: `/erp/users?q=`, `/erp/permissions/users?search=`,
  `/erp/permissions/userOptions`, `/org/userOptions`. Use `userDirectoryToken`; never add a `LIKE` search of your own.
- **The directory's stamp** is the `users` row of `erpCacheStamps`, read once per request by primary key; triggers on
  the plugin's `user` table raise it as part of the writing transaction (migration `202611231200_create_cache_stamps`,
  PostgreSQL and SQLite; other dialects keep the older aggregate stamp). Write users only through the plugins or SQL
  that the triggers see; never disable them.
  - On PostgreSQL the raise is a deferred constraint trigger: it runs at COMMIT, once per transaction, so the counter
    row is locked only while a transaction commits (no queue of user writes behind a long transaction, no deadlock
    between two transactions writing people in opposite orders). It compares the watched columns through
    `to_jsonb(OLD/NEW)` and declares no column, so a plugin migration may retype or drop one. Keep it transactional:
    a SEQUENCE or any value that changes before COMMIT would let a reader cache the old rows under the new stamp.
  - On SQLite three row triggers with `UPDATE OF` raise it in each statement (one writer, so no waiting). A plugin
    migration that rebuilds the `user` table (SQLite rebuilds a table to drop or retype a column) drops them silently.
  - After a Users or Authentication upgrade run `tests/server/user-search.test.ts`, which boots every migration and
    fails when an insert no longer reaches the directory, and `tests/database/cache-stamps-migration.test.ts` on both
    databases; recreate the triggers in a new migration if they are gone.
- Not supported by the Authentication plugin, so not built: forcing a password change at next sign-in. The password
  generator belongs in the client.

## Invitations (2026-11-21)

- Sending, resending, a new link and revoking are the Users plugin's own routes (`POST /api/users/invitations`,
  `POST /api/users/invitations/:id/resend?sendEmail=`, `DELETE /api/users/invitations/:id`) through `UsersClient`; the
  public accept page `/invite/:token` is the plugin's. Never rebuild them. Permission: the plugin's `invite` action on
  `user:*` ("Mời" in the matrix), plus `assign-role` when the invitation carries roles; the Mời button and the
  invitation page follow `invite`, not `create`.
- Email goes out through `mailers.system` (Gmail SMTP in `config.yml`; the plugin picks `mailers.default`). The
  `notification.channels.systemEmail` channel uses the same mailer. Links use `app.publicOrigin` plus the base path.
- The only application route is `GET /api/erp/users/invitations` (`server/users/invitations.ts`): the plugin's open
  list plus rows accepted or revoked in the last 90 days (at most 200), read from the plugin's `userInvitations`
  table, with `delivery` (`sent`/`failed`/`notSent`), `acceptedUser`, `closedAt`, `external` and never a token. The
  plugin's own list drops closed rows. Read-only: never write that table; recheck its columns on a plugin upgrade.
- A link comes back only to the original inviter, only for an invitation without plugin `data` (`external`), right
  after sending or from resend. Resend and "Tạo link mới" both mint a new token: the old link stops working and the
  7-day validity restarts. Accepting applies only the roles stored on the invitation (no scope default), so the dialog
  starts from the scope's `defaultValue`.

## Endpoints (all under `/api`, session required; permissions are the Users plugin's `user:*` actions)

| Method and path                                         | Needs                              | Input                                                                                                                                                          | Answer                                                                                                                                                                                                  |
| ------------------------------------------------------- | ---------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `GET /erp/users`                                        | read                               | `q, status, roleScope+role, unit=none, signIn=never, sort (name, email, username, status, roles, createdAt, primaryUnit, lastSignInAt), order, page, pageSize` | the plugin's records plus `primaryUnit`, `unitCount`, `jobTitle`, `position`, `lastSignInAt` (`server/users/list-columns.ts`); `q` accent-insensitive; empty values sort last                           |
| `GET /erp/users/summary`                                | read                               | `weekStart?`                                                                                                                                                   | `{total, enabled, disabled, withoutUnit, neverSignedIn, createdThisWeek, weekStart}`                                                                                                                    |
| `GET /erp/users/:userId/sessions`                       | read                               |                                                                                                                                                                | unexpired sessions `{id, createdAt, updatedAt, expiresAt, ipAddress, userAgent}`, never the token                                                                                                       |
| `GET /erp/users/passwordPolicy`                         | create, update or reset-password   |                                                                                                                                                                | `{minLength, maxLength}`                                                                                                                                                                                |
| `GET /erp/users/availability`                           | create or update                   | `email?, username?, excludeUserId?`                                                                                                                            | per field `{available, deleted?, holder?}`; holder only with read                                                                                                                                       |
| `POST /erp/users`                                       | create (+ assign-role with roles)  | plugin's create body                                                                                                                                           | 201; taken email/username: 409 `USER_EMAIL_CONFLICT`/`USER_USERNAME_CONFLICT`, `fieldViolations[].field`, `metadata.holders`; password: 400 `PASSWORD_TOO_SHORT`/`PASSWORD_TOO_LONG`, `metadata.policy` |
| `PATCH /erp/users/:userId`                              | update (+ assign-role for roles)   | plugin's update body                                                                                                                                           | 200 record; same errors; guards                                                                                                                                                                         |
| `POST /erp/users/deletionCheck`                         | delete                             | `{userIds}` (≤100)                                                                                                                                             | `[{id, name, deletable, reasons[], archivable}]`                                                                                                                                                        |
| `POST /erp/users/delete`                                | delete                             | `{userIds}`                                                                                                                                                    | same rows plus `deleted`                                                                                                                                                                                |
| `DELETE /erp/users/:userId`                             | delete                             |                                                                                                                                                                | 204; used: 400 `USER_IN_USE`, `metadata.reasons`; guards                                                                                                                                                |
| `POST /erp/users/disable`, `/enable`, `/revokeSessions` | disable / enable / revoke-sessions | `{userIds}`                                                                                                                                                    | `[{id, ok, reason?}]`, one refusal does not stop the rest                                                                                                                                               |
| `GET /erp/users/invitations`                            | invite                             |                                                                                                                                                                | open invitations then those closed in 90 days (≤200); see Invitations above                                                                                                                             |
| plugin `POST /api/users/:userId/disable` etc.           | as the plugin                      |                                                                                                                                                                | the guards answer before the plugin when they refuse                                                                                                                                                    |

## Roles (`settings:authorization.permission-sets`)

| Method and path                                             | Needs                           | Notes                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| ----------------------------------------------------------- | ------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `GET /erp/permissions/roles`                                | read                            | each role: `assignments` (rows: people, units, positions, everyone) and `recipientCount` (distinct enabled people who receive it), `unitScoped`, `unrestricted`                                                                                                                                                                                                                                                                                                                                                                          |
| `POST /erp/permissions/roles`                               | create                          | key follows the shared code rule (`server/shared/codes.ts`): 400 `INVALID_ROLE_KEY` with `metadata.characters`; 409 `ROLE_EXISTS` ignoring case; `copyFrom` copies the matrix, rebound to the new key                                                                                                                                                                                                                                                                                                                                    |
| `DELETE /erp/permissions/roles/:key?removeAssignments=true` | delete + assign                 | revokes every assignment (trail row each), drops its unit limits and deletes, one transaction; without the flag a held role answers 400 `ROLE_IN_USE`                                                                                                                                                                                                                                                                                                                                                                                    |
| `GET /erp/permissions/roles/:key/assignments`               | read                            | `{users: [{id, name, disabled, units: UnitRef[]}], units, heads, deputies, everyone, recipients: RoleRecipient[] (≤200), recipientCount, unitScoped, unrestricted, revision}`                                                                                                                                                                                                                                                                                                                                                            |
| `PUT /erp/permissions/roles/:key/assignments`               | assign                          | `{users?, units?, heads?, deputies?, expectedRevision?}`: each field sent replaces that kind of holder, each left out stays as it is; see "Replacing holders" below                                                                                                                                                                                                                                                                                                                                                                      |
| `POST /erp/permissions/roles/:key/users`                    | assign, or `user:*` assign-role | `{add?, remove?}` (≤500 each); an `add` item is a user id or `{userId, units?}` (≤50 units, `[]` = every unit) for a newcomer. Someone already holding the role is left as they are (never widened by a stale list) and named in `alreadyHeld`; a holder's units change only through `PUT …/users/:userId`. Answers the assignments with `alreadyHeld`; a client's Hoàn tác removes only the others                                                                                                                                      |
| `GET /erp/permissions/roles/:key/users/:userId`             | read, or `user:*` read          | `UserRoleUnits` `{role, userId, assigned, units: UnitRef[]}`                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| `PUT /erp/permissions/roles/:key/users/:userId`             | assign, or `user:*` assign-role | `{units}` (≤50, `[]` = every unit); gives the role first when the person lacks it; answers `UserRoleUnits`                                                                                                                                                                                                                                                                                                                                                                                                                               |
| `DELETE /erp/permissions/roles/:key/users/:userId`          | assign, or `user:*` assign-role | takes the direct assignment and its units; idempotent, answers `UserRoleUnits` with `assigned: false`                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| `GET /erp/permissions/roles/:key/recipients`                | read                            | `?search&via&page&pageSize(≤200, default 50)` → `{items: [RoleRecipient & {email?}], total, page, pageSize, counts}`, by name (with `search`: the directory's match order). `via=direct\|unit\|position\|everyone` (position: head or deputy) keeps people receiving it that way; `counts: {all, direct, unit, position, everyone}` is after `search`, before `via` (a person counts once per way), `total` after both. `email` is present, and searched, only for a caller with `user:*` read; otherwise the search matches names alone |
| `GET /erp/permissions/roles/:key/everyone`                  | read                            | `{enabled, recipientCount, editable}`; `editable` only for a system administrator on a role that does not skip checks                                                                                                                                                                                                                                                                                                                                                                                                                    |
| `PUT /erp/permissions/roles/:key/everyone`                  | assign + system administrator   | `{enabled}`; anyone else, or a role that skips checks: 403 `ROLE_PROTECTED`; one trail row on the role                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| `GET /erp/permissions/units/:unitId/roles`                  | `settings:org.units` read       | `{held: [{key, title, tone, everyone}], assignable}`; `assignable` is `[]` unless the caller has `user:*` assign-role; no unit-side writes (removed 2026-11-23)                                                                                                                                                                                                                                                                                                                                                                          |
| `GET /erp/permissions/users/:userId/effective`              | read                            | each role: `via` (`direct` carries `units` when held at units) and `unitLimit: UnitRef[] \| null` (null: not limited in effect)                                                                                                                                                                                                                                                                                                                                                                                                          |
| `GET /erp/permissions/users/:userId/check?number=`          | read                            | an `erp.unit` reason adds `at: [{role, units: UnitRef[]}]` for the roles held at units                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| `GET /erp/permissions/catalog`                              | read                            | adds `userAccounts: {resource: {type:'user', id:'*'}, actions:[{name, highRisk}]}` for the matrix's "Người dùng" section (F18); saved as an ordinary `admin` matrix item                                                                                                                                                                                                                                                                                                                                                                 |
| `GET /erp/permissions/log?role=`                            | log read or Roles read          | includes direct assignments to people (linked through `auditLinks`). `kind=recipients\|roleUpdate\|roleLifecycle` narrows to `permission.assign`/`unassign`/`userRoles`, `permission.roleUpdate`, `permission.roleCreate`/`roleDelete` (`PERMISSION_LOG_KINDS` in `server/permissions/service.ts`); `permission.orgChange` shows only unfiltered                                                                                                                                                                                         |

Shapes: `UnitRef = {id, title, active}` (`active` false for a unit turned off or under one); `RoleRecipient = {userId,
name, via: AssignmentVia[]}`; `AssignmentVia` is `{kind:'direct', units?}`, `{kind:'unit', unitId, unitTitle}`,
`{kind:'head'|'deputy', units}` or `{kind:'everyone'}`, always in that order. Recipients and counts are enabled
accounts only. Errors: 400 `UNIT_NOT_FOUND`, 400 `UNITS_NOT_ALLOWED` (units on a role that skips checks), 403
`ROLE_PROTECTED` (giving or taking a role that skips checks without being a system administrator), 403
`PROTECTED_ACCOUNT` (adding, removing or changing the units of a system administrator without being one, on every route
above that changes a person: the `assign-role` account guard of `server/users/account-guard.ts`), 409
`ASSIGNMENTS_CHANGED`, 404 `USER_NOT_FOUND` / `ROLE_NOT_FOUND`. The state-setting writes are idempotent without an
`Idempotency-Key`, as the other permission routes.

### Replacing holders (`PUT …/assignments`, final contract 2026-11-23)

- Body `{users?: string[] (≤5000), units?: string[] (≤1000), heads?: boolean, deputies?: boolean, expectedRevision?:
string}`. A field sent replaces that kind of holder; a field left out keeps what the role has now. Send only what the
  screen changed: toggling "Mọi trưởng" sends `{heads}` alone and never writes back a list of people read earlier.
- `revision` of `GET …/assignments` (and of every answer that returns the assignments) is a digest of the people,
  units, head and deputy rows, whoever changed them (this page or the plugin's own routes). Sent back as
  `expectedRevision`, a change since answers 409 `ASSIGNMENTS_CHANGED`; reload and reapply. Without it the write applies
  to the holders as they are when it runs.
- People kept keep their "tại đơn vị" units, whether sent or not; a person removed loses them (the trail row names
  them); a person added holds the role at every unit (set units with `PUT …/users/:userId`). "Mọi người đã đăng nhập"
  is never touched here.
- Answer: the assignments, with the new `revision`.

## Roles held at units ("tại đơn vị", access-redesign.md Mô hình 1)

- Stored in `erpRoleUnitLimits` (migration `202611231300_create_role_unit_limits`), one row per role, person and unit,
  written only by `PermissionAdminService` through `server/organization/role-units.ts`. A row counts only while the
  direct assignment it was written for still has the same `createdAt` (`assignedAt`), so an assignment revoked through
  the plugin's own routes and given again starts without units.
- The grant carries the role: every "Cùng đơn vị" is saved as `{type:'recordAccess', key:'erp.unit', params:{role}}`
  (`unitScopeSelection`, `bindUnitScopes` in `server/permissions/matrix.ts`), so the resolver knows which role it is
  expanding. A role saved before keeps the plain `erp.unit` key and stays unlimited until it is saved again or units are
  written for it (writing units rebinds the role's grants).
- Any unlimited source of the same role (a unit the person is in, head, deputy, everyone) makes it unlimited for that
  person. Units turned off count as nothing: a limit whose units are all off gives no documents.
- Cost: `RoleUnitLimits` reads one person's limits once per request and, only when there are any, their other sources
  once more; never per role. `tests/server/role-units.test.ts` holds the count equal for 1 and 5 limited roles.
- Units written are "in use" (`HAS_ROLE_ASSIGNMENTS` blocks deleting the unit); deleting an account or a role removes
  its rows.
- Giving or taking a role that skips checks (`protection.unrestricted`, e.g. `root`) needs a system administrator, on
  every route that changes holders.
- One rule for the list, the profile and the check: limits apply to a document action only where its "Cùng đơn vị"
  names a role (`params.role`), and they are the limits of the role named. The resolver reads it from the selection;
  `check` reads the same with `unitScopeRoleOf`, and a role's `unitLimit` is shown only when every "Cùng đơn vị" of it
  names itself (`unitScopesNameRole`). Grants saved through the plugin's own `POST`/`PATCH
/api/authorization/permissionSets` (same `settings:authorization.permission-sets` permission) carry plain `erp.unit`:
  unlimited everywhere until this page saves the role or writes units for it. A rename there leaves the old key in
  `params.role` and in `erpRoleUnitLimits`; both then count as nothing (unlimited), never as another role.
- Concurrency: every change of a role's holders or units runs in one transaction that first takes the role's lock
  (`lockRole`: `SELECT … FOR UPDATE` on the plugin's Permission Set row; SQLite has one writer) and reads what it
  changes after that, so two saves of one person's units write one after the other.
- Writing the first units of a role whose grants name no role rewrites the grants (`bindRole`), a new plugin revision
  with the same matrix. `erpRoleRebinds` (migration `202611231600_create_role_rebinds`) keeps the revision it replaced,
  and `saveRole` accepts a matrix draft opened from that revision while nothing else changed since; any later save is
  a real change and conflicts as usual.

Role tone: `POST /erp/permissions/roles` and `PUT /erp/permissions/roles/:key` take `tone`, one of the ten identity
tones (`DOCUMENT_IDENTITY_TONES`) or null for the tone hashed from the key; anything else answers 400. It is stored in
`erpRoleProfiles.tone` beside the description, returned by the role list, the role and a person's effective roles,
and a change is on the role's trail as `tone: {from, to}`. In the browser read it through `roleTone(role)` or
`useRoleTone()` (`client/pages/settings/permissions/data.ts`) and pass it to `RoleChips` as `tone`; never call
`toneOf(role.key)` for a role directly.

## Trail

- A row about a person carries their name in `objectLabel` (assignments, roles, account actions, organisation changes).
- A direct assignment row stays on the person and is linked to the role (`AuditEventInput.links`, table
  `auditLinks`, migration `202611211700_admin_review_fixes`); `audit.list({objectType, objectId, includeLinked: true})`
  reads both.
- New action codes must be listed in `client/pages/settings/audit/model.ts` and named in the three locale files
  (`tests/client/app-locale-coverage.test.ts`).

## Client pages (redo 2026-11-21, access redesign 2026-11-23, roles page redesign 2026-11-24)

- The module is named Vai trò (`/settings/permissions`). Since 2026-11-24 it is the first page on the shared
  list-and-detail pattern (`#components/list-detail`, docs/design/roles-page-ui.md mục 4–5): no page title or page
  tabs. The left list (`permissions/role-nav.tsx` `RoleListPane`) has one line per role (tile, name, `recipientCount`),
  the Lọc button with the one condition Số người nhận (`holders`, in the address), "+" Vai trò mới, then "Theo module"
  (`?tab=byModule`, the matrix session's `ModuleAccess`) and "Nhật ký chung" (`?tab=log`, `permissions/log-tab.tsx`
  `GeneralHistory`, only with `erp.permissionLog: read`). A role's tabs are `?sub=permissions|assignees|log`
  (Quyền, Người nhận with its count, Nhật ký; renamed from `history`/Lịch sử on 2026-11-24, and `RoleView` rewrites an
  old `sub=history` address to `sub=log` with `replace`); a role with `unrestricted` has no Quyền (`data.ts` `subsOf`). Every key
  a tab owns (`data.ts` `SUB_PARAMS`) is dropped when the role or the tab changes. The list hides in "Theo module" and
  while the matrix reports layout `grid` through `onLayoutChange`; the role's name in the head then opens the list. So
  sánh was removed on the owner's order, 2026-11-23; an old `?tab=compare` or `?tab=roles` lands on the role view.
  Import from the matrix only through `permissions/matrix/index.ts`.
- One profile per person: `client/pages/settings/user-admin/profile.tsx` (`ProfileDrawer`), a **drawer** (owner,
  2026-11-22, chosen again on 2026-11-24 after a few hours as a child page; never turn it back into a page without
  asking): `RouteDrawer` `bare`, `expandable`, `resizeKey='userProfile'`, `DRAWER_WIDTH.userProfile` (1024px from
  1280px, 768px below). Three routes show it, each over the page it opens from and closing back to that page with its
  own keys (`closeTo` drops `userTab` and the Nhật ký filters): `settingsUser` at `settings/users/:userId` (over the
  list, with Trước and Sau), `settingsPermissionUser` at `settings/permissions/users/:userId` (over Vai trò, opens at
  Quyền, `user-admin/profile-over-roles.tsx`) and `settingsOrganizationUser` at `settings/organization/users/:userId`
  (over Tổ chức, `user-admin/profile-over-org.tsx`). Links from those pages use `user-admin/profile-link.ts`
  `useProfileLink` (the page's own path and query plus `users/:id`); never link another page to the Users list's
  drawer. Inside, the wide-list parts of `#components/list-detail` (roles-page-ui.md mục 4, "Danh sách rộng"):
  `DetailPane` fills the drawer; `DetailHeader` never scrolls (avatar, name, state badge, primary unit and job title;
  "12 / 42" with Trước and Sau in the header's `pager`, only over the Users list; account actions under ⋯ in `menu`;
  no back button, × closes) and each tab has its own `TabBody`. Tài khoản (`user-admin/account-tab.tsx`) draws its own `TabBody` and, only while a field differs, the `SaveBar` (Huỷ, Lưu, Ctrl+S); a reader sees values and no bar. Unsaved account fields (`AccountTab onDirtyChange`)
  make the drawer ask before every way of closing. Trước and Sau (`user-admin/profile-siblings.ts`) read the same page of
  `GET /api/erp/users` the list reads, built by `user-admin/list-query.ts` (`userListParams`, `userListState`, shared
  with `users.tsx`; change the list's request there, not in one place), cross a page boundary and write the new `page`
  into the profile's address. The list's keys in the profile's own address win over the recorded ancestor search, so
  closing returns to the page Trước and Sau reached. The component is keyed by `userId`, so moving to another person resets
  every dialog and draft. Its tabs, in order, are `?userTab=account|access|units|sessions|log` (Tài khoản, Quyền,
  Đơn vị, Phiên và đăng nhập, Nhật ký); only Đơn vị and Phiên carry a count. Nhật ký (`user-admin/log-tab.tsx`
  `UserLog`, only with `erp.permissionLog: read`) is the person's permission trail with the role tab's
  `HistoryToolbar` (time, Loại, Người làm in the address), ungrouped; an old `userTab=history` is rewritten to `log`.
  The latest sign-ins (`SignIns`, with `audit.events: read`) sit in Phiên và đăng nhập, never in Nhật ký. The edit form at `:userId/edit` is a small dialog. The create form has no
  role field; after creating it opens the new profile on `access`.
- Quyền tab: `permissions/person-access.tsx` `AccessPanel` renders the tab's toolbar and body through
  `user-admin/person-roles.tsx` `PersonRoles`: a `TabToolbar` whose `title` is "Vai trò đang có" and whose `end` is "Thêm vai trò" (`user-admin/add-roles-dialog.tsx`,
  many roles at once with "Tại đơn vị"; units go only to roles with a Cùng đơn vị row, a refusal part-way takes back
  the roles already given), then in one `TabBody` a `DataTable` of the roles (Vai trò, Cách nhận as `VIA_TONES` chips,
  ✕), then Quyền thực tế and Kiểm tra một chứng từ (an `erp.unit` reason adds "X chỉ tại Phòng A" from `at`). The
  table's cells read state through a context so the column definitions stay the same between renders (a new `cell`
  function is a new component type and remounts the cell under a click). The direct chip has ✎ (units, needs Roles
  view) and the row ✕; a chip of another way links to the role's Người nhận. Direct roles are added, removed and given
  units through `PUT`/`DELETE /erp/permissions/roles/:key/users/:userId`. Quyền thực tế is the matrix's read-only
  `PermissionOverview` (`permissions/matrix/index.ts`) fed by `user-admin/effective-access.ts`: `effectiveMatrix`
  merges `GET …/users/:userId/effective` into one `RoleMatrix` (widest scope per type), `effectiveSources` gives the
  roles per module key (`doc:<type>`, `admin:<type>:<id>`) for "từ vai trò …".
- Assignments save at once with a Hoàn tác toast (`permissions/undo-change.ts` `useUndoableChange`); only the role
  matrix keeps a draft and a Lưu bar. The shared parts are `permissions/role-assign.tsx` (`AssignmentList`,
  `RolePicker`) and `permissions/role-units.tsx` ("tại đơn vị": `UnitsField`, `UnitsDialog`, `HeldAt`, `UnitPicker`),
  used by the profile, a role's Người nhận and the Users list's bulk role dialog. Undo of a removal gives the role back
  at the units it was held at; the bulk dialog sets units only for the people it adds.
- Người nhận (`permissions/assignees-panel.tsx`): a toolbar (search `rq` and filter `via` in the address, the via
  buttons carry `counts`, "Mọi người" shows only when its count is above 0; "Thêm người nhận" opens
  `role-assign.tsx` `AddRecipientsDialog`, which adds many people at the chosen units in one `POST …/users {add}` and
  Hoàn tác sends `{remove}`), then "Cấp cho nhóm" (units as chips with ✕ and "+ Đơn vị", Mọi trưởng, Mọi phó, the
  "Mọi người đã đăng nhập" switch from `GET`/`PUT …/everyone`, enabled only when the answer says `editable`), then one
  table (`permissions/recipients-table.tsx`, `GET …/recipients`, searched, filtered and paged by the server) with a
  coloured chip per way the role is received (`data.ts` `VIA_TONES`). Only a direct recipient has ✎ (units) and ✕.
  Every "người nhận" count is `recipientCount`. A role that skips checks is locked for anyone but a system
  administrator, explained in an info tip beside the disabled button. A unit or position change sends only that field
  (`{units}`, `{heads}` or `{deputies}`) with the `revision` of the latest answer as `expectedRevision`, worked out
  when it runs (so Hoàn tác starts from what is stored then); every write's answer is kept as the latest. On 409
  `ASSIGNMENTS_CHANGED` the panel says so and reloads, never retrying; Recipients render without `email`, which only
  a `user:*` reader gets.
- Nhật ký quyền is one component, `PermissionHistory` in `permissions/trail.tsx`, used by a role's Nhật ký, Nhật ký
  chung (with the Vai trò column, `showRole`) and the profile's Nhật ký. Its filters (`log-tab.tsx` `HistoryToolbar`): dates,
  Loại (`logKind` → the log's `kind`), who made the change, and the role in Nhật ký chung. The permission resource
  `erp.permissionLog` keeps its id; only its title reads "Nhật ký quyền".
- `user-admin/` holds the parts: `model.ts` (types, reason keys, password generator), `hooks.ts` (role catalog, unit
  tone, password policy, field messages, `runBulk`, `useSelfId`), `parts.tsx` (person cell, chips, state badge),
  `bulk.tsx` (unit, role, delete and result dialogs), `password.tsx`, `list-query.ts` (the list's request),
  `profile-siblings.ts`, `effective-access.ts`, `add-roles-dialog.tsx`, and one file per profile tab.
- Users list `tableId` is `settings.users.people`; the older `settings.users` widths no longer apply. The Users list
  shows cards below `xl` (`DataTable` `cardsBelow='xl'`).
- Dialogs are bottom sheets on phones: add `PHONE_SHEET` from `#lib/phone-sheet`. A tab strip that can overflow uses
  `#components/scroll-tabs`.
- The person's own row hides disable and delete; the server guards remain the authority.
- Invitations: `user-admin/invite-dialog.tsx` (`InviteDialog`, `InviteLink`; it still picks roles as a draft, since the
  account does not exist yet), `user-admin/invitations.tsx` (the child page `settings/users/invitations`, route
  `settingsUserInvitations`, `tableId` `settings.users.invitations`, URL keys `invitationStatus` and `invitationQ` so the
  Users list keys stay untouched) and `user-admin/invitations-model.ts` (status colours: pending `review`, expired
  `returned`, accepted `completed`, revoked `cancelled`). The Users header shows "Lời mời" with the open count and
  "Mời" to holders of `invite`.
- `page-permissions.ts` and `permissions-model.ts` stay although access-redesign.md lists them as old code: the page
  permission titles (`page-permission-titles.ts`) and their required test import them.

## Copy

- Server reasons have keys in the app locales: `userAdmin.errors.<REASON>`, `userAdmin.deletionReasons.<REASON>` (people),
  `userAdmin.unitDeletionReasons.<REASON>` (units), `userAdmin.passwordRule` (`{{min}}`, `{{max}}` from `passwordPolicy`),
  and `codes.*` for the shared code rule (`codes.rule` is the hint and the error, so they read alike). Extend these
  groups; never declare a second `userAdmin:` or `codes:` key.
- Plugin wording is corrected through `overrides` in the app locales (`@nocobase/app-plugin-authorization`: a permission
  set reads "Vai trò", `assign` reads "Gán vai trò"; `@nocobase/app-plugin-users` `page.roles`). The vi `settings` group
  says Tắt/Bật for disable/enable. `status.deniedDescription` no longer prints the route id.

## Tests

`tests/server/admin-review-users.test.ts`, `tests/server/admin-review-org.test.ts`, `tests/server/user-search.test.ts`
(10 000 people timing), `tests/database/admin-review-migration.test.ts`, `tests/server/permission-trail-routes.test.ts`,
`tests/server/authorization-assignment-safety.test.ts`, `tests/server/user-invitations.test.ts`,
`tests/client/user-invitations.test.tsx`, `tests/server/role-units.test.ts`,
`tests/database/role-unit-limits-migration.test.ts`, `tests/database/role-rebinds-migration.test.ts`,
`tests/client/permissions-page.test.tsx` (Người nhận: units,
undo, everyone, recipients; matrix columns), `tests/client/person-roles.test.tsx`, `tests/client/user-drawer.test.tsx`
(create form without roles), `tests/client/settings-record-drawers.test.tsx` (the redirect route).

## Template 2.0.0-beta.11 plugin routes

this application keeps its own Người dùng and Vai trò pages (`client/pages/settings/routes.ts`) at the same paths and page ids as before, because stored page grants name them, and its own Hộp thư page and header bell. So `client/plugins.ts` registers `authorization({ routes: false })`, `notificationInApp({ inboxRoute: false, headerButton: false })`, `notification({ settingsPage: false })` and a Users registration without its management routes, and the template's role editor (`client/pages/settings/permission-workspace.ts`, the three-tab guide above) is not used. Its own Business category (`settingsBusiness`) holds accounting and general settings.

The Users registration drops only its System settings contribution (`usersWithoutManagementPages` in `client/plugins.ts`); its invitation page at `/invite/:token`, providers and locales stay. The Users plugin has no option to leave its pages out, so the wrapper filters the registration. Keep it until the plugin offers one.

## Settings categories (2026-12-10, menu redone 2026-12-11)

The menu and `/settings` show their own four groups
([shell.md](shell.md#system-settings-the-column-and-the-page-owner-2026-12-11)). The categories below are what a
page's `parent` names; Ctrl+K and the role editor still list pages by them. A new settings page joins one; never add
another.

| Category (`parent`) | Title                  | Holds                                                                   |
| ------------------- | ---------------------- | ----------------------------------------------------------------------- |
| `account`           | Công ty và người dùng  | Công ty, Tổ chức, Người dùng, Vai trò                                   |
| `automation`        | Dùng chung             | what every module uses: processes, schedules, numbering, print, notices |
| `settingsBusiness`  | Thiết lập theo phân hệ | each subsystem's own settings page; not in the settings menu            |
| `other`             | Kỹ thuật               | AI, sign-in, API keys, background jobs, file storage, database, plugins |

- The three built-in categories are reworded in the locale files (`overrides['@nocobase/app-client']`, Vietnamese in
  `client/locales/plugins-vi.ts`). Never file a page in `messages`, `ai`, `data` or `system`: they are not part of the
  menu and would show as a fifth group.
- Order inside a group, the short module names and the Công ty shortcut are `client/lib/settings-arrangement.ts`
  (`arrangeSettingsCatalog`, applied in `buildSettingsCatalog`). Add a new page's route name to `ORDER` there.
- Công ty is not a route: it is the `accountingCompany` tab of the Kế toán settings, listed a second time. While it is
  listed, the Kế toán shortcut opens the next tab so the two are never both marked.
- **Plugin pages** can only be moved by changing their definition's `parent`, which no plugin option does and
  `defineSettingsCategories()` cannot (it renames, orders or hides a whole category). `underTechnicalSettings` in
  `client/plugins.ts` rewrites `parent` to `other` for Authentication, API keys, File, Foundation and Agents; ids,
  paths and `authz` stay the plugin's. Scheduler's page stays in `automation` (Dùng chung). A newly registered plugin
  with settings pages needs the same decision; `tests/client/settings-navigation.test.ts` ("the four groups") fails
  until it is made.
- The module settings pages keep their addresses under `/settings` and their grants. `generalSettings`, the four-tab
  module "Cài đặt chung", is gone: `generalSystemSettings`, `generalSellingSettings`, `generalBuyingSettings` and
  `generalStockSettings` are pages of their own.
