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
- Not supported by the Authentication plugin, so not built: forcing a password change at next sign-in, and email
  invitations (no mailer is configured; the plugin's link invitations work). The password generator belongs in the
  client.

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
| plugin `POST /api/users/:userId/disable` etc.           | as the plugin                      |                                                                                                                                                                | the guards answer before the plugin when they refuse                                                                                                                                                    |

## Roles (`settings:authorization.permission-sets`)

| Method and path                                             | Needs                  | Notes                                                                                                                                                                    |
| ----------------------------------------------------------- | ---------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `POST /erp/permissions/roles`                               | create                 | key follows the shared code rule (`server/shared/codes.ts`): 400 `INVALID_ROLE_KEY` with `metadata.characters`; 409 `ROLE_EXISTS` ignoring case                          |
| `DELETE /erp/permissions/roles/:key?removeAssignments=true` | delete + assign        | revokes every assignment (trail row each) and deletes, one transaction; without the flag a held role answers 400 `ROLE_IN_USE`                                           |
| `GET /erp/permissions/roles/:key/assignments`               | read                   | people, units, positions and recipients                                                                                                                                  |
| `POST /erp/permissions/roles/:key/users`                    | assign                 | `{add?, remove?}` (≤500 each): one role to or from many people; units and positions stay                                                                                 |
| `GET /erp/permissions/compare?keys=a,b`                     | read                   | 2 to 4 keys; without `keys` every visible role                                                                                                                           |
| `GET /erp/permissions/catalog`                              | read                   | adds `userAccounts: {resource: {type:'user', id:'*'}, actions:[{name, highRisk}]}` for the matrix's "Người dùng" section (F18); saved as an ordinary `admin` matrix item |
| `GET /erp/permissions/log?role=`                            | log read or Roles read | includes direct assignments to people (linked through `auditLinks`)                                                                                                      |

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

## Client pages (redo 2026-11-21)

- One profile per person: `client/pages/settings/user-admin/profile.tsx`, routed at `settings/users/:userId` and
  `settings/permissions/users/:userId` (route ids unchanged). Its tabs are `?userTab=account|units|access|sessions|history`;
  the Permissions users tab opens `access`. The edit form at `:userId/edit` is a small dialog; there is no drawer.
- `user-admin/` holds the parts: `model.ts` (types, reason keys, password generator), `hooks.ts` (role catalog, unit
  tone, password policy, field messages, `runBulk`, `useSelfId`), `parts.tsx` (person cell, chips, state badge),
  `bulk.tsx` (unit, role, delete and result dialogs), `password.tsx`, and one file per profile tab.
- Users list `tableId` is `settings.users.people`; the older `settings.users` widths no longer apply. Both the Users list
  and the Permissions users tab show cards below `xl` (`DataTable` `cardsBelow='xl'`).
- Dialogs are bottom sheets on phones: add `PHONE_SHEET` from `#lib/phone-sheet`. A tab strip that can overflow uses
  `#components/scroll-tabs`.
- The person's own row hides disable and delete; the server guards remain the authority.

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
`tests/server/authorization-assignment-safety.test.ts`.
