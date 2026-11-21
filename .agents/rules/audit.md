# The audit trail

How this application writes and reads `auditEvents` (docs/design/audit.md; build-plan.md phases 3 and 6j). The
service is `server/audit/service.ts`; routes are `server/routes/audit.ts`; refusals and the plugins' own writes come
from `server/audit/http-middleware.ts`.

## Writing a row

- Call `audit.record(tx, input)` with the connection of your own transaction, or `recordStandalone(input)` after it
  ends (refusals, failed sign-ins). Never read the organisation, the session or the permissions inside `record`:
  inside a transaction on SQLite a read through the root connection waits forever.
- Every row gets its subsystem and module from `classifyAudit` (`server/audit/modules.ts`): document types register
  `subsystem` and `module: doc.<key>` through `registerObjectType` (`server/providers/documents.ts`); administration
  goes to `settings` › one of `SETTINGS_MODULES`; `auth.*` to `settings` › `accounts`. A new kind of administration
  action needs a rule there, a module key in `SETTINGS_MODULES` and its title `audit.modules.<key>` in the locales.
  Rules changed after rows were written need a new migration to re-file those rows.
- The account (`username`, else email) comes from the session (`RequestCaller.account`); pass `actor.account` when you
  name another actor.
- The units are the person's at that moment, from `OrganizationService.peek()` — the snapshot already in memory, never
  a read. `recordStandalone` warms it first. A row written before any snapshot was loaded in the process has no units.
- A request with an API key records `apiKeyId` (the key is the session) and `apiKeyName`, read once per five minutes
  per key from the API Keys plugin's `apikey` table through the writing connection — the one read `record` may do.
- `searchText` is `|name|account|key|object label|ip|` through `normalizeAuditSearch` (no accents, `%`, `_` and `|`
  as spaces, so search words never need a LIKE escape).

## Reading

- `GET /api/audit/events` pages by keyset. A sort is one of `AUDIT_SORTS`; rows are ordered by (column, time, id) in
  the chosen direction, and rows without a value come last, newest first, in both directions. Every sortable column has
  a (column, occurredAt, id) index; a new sortable column needs one in a new migration.
- A cursor carries its sort, order and a fingerprint of the filter; one used under another sort or filter is 400
  `AUDIT_CURSOR_MISMATCH`, and the page goes back to the first. `direction=prev` reads backwards from `prevCursor`,
  `direction=last` reads the end without a cursor. `total` counts to 1 000 (`totalCapped`).
- Lists (`categories`, `actorIds`, `actions`, `unitIds`) are comma-separated, at most 100 values; units include their
  sub-units from the organisation snapshot unless `unitDescendants=false`.
- `GET /api/audit/modules` lists the declared modules that have rows, one index probe each, kept for a minute.

## The page (phase 6k, client/pages/settings/audit/)

- The action filter lists the codes of `AUDIT_ACTIONS` in `model.ts`, grouped by module, because no endpoint lists
  them. A new action code written by the server must go there and get a name in `audit.actions` of the three locale
  files; `tests/client/app-locale-coverage.test.ts` reads the server's source and fails otherwise. A literal with an
  action's namespace that is not an action (an object type, a permission id) goes in that test's `notActions`.
- Each action type (`category`) has its own hue, `--audit-<category>` and `--audit-<category>-foreground` in
  `client/theme/themes/*.css`, which name identity tones (`--tone-*`, docs/design/visual-language.md). They draw the
  tile behind an action's icon (`ActionMark` in `parts.tsx`) and the type's pill in the drawer. A new category takes a
  tone of its own.
- The list's URL: `module` or `subsystem`, `preset`, the advanced filter's `filter` and `q`, `sort`/`order`, and the
  position `page`, `cursor`, `direction` (a cursor means nothing without its page; any change of filter or sort drops
  the position).

## Migrations on this table

The table grows to millions of rows. A migration that adds columns and fills them runs with `transaction: false`
(adding a column locks the table until commit), fills rows 1 000 at a time by primary key, and is safe to run again:
see `database/main/migrations/202611211500_audit_v2.ts`. On PostgreSQL name `gin_trgm_ops` with the schema of the
`pg_trgm` extension, which need not be on the connection's search path.
