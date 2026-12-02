# Internal workspace packages

The application stays at the workspace root: keep `client/`, `server/`, `cli/`, `database/`, configuration and storage here. New projects declare `packages/*` in their root `pnpm-workspace.yaml`; an existing project adds that pattern while preserving its other workspace and install settings. Run one `pnpm install` at the application root and commit its shared lockfile. Do not create another workspace or lockfile inside a child package.

Use ordinary packages for shared types, utilities or UI. Application-specific pages, routes and migrations still belong in the application. A package boundary does not require publishing or plugin registration. Read [workspace package contracts](../skills/nocobase-app-development/references/dependencies.md#internal-workspace-packages) before adding one, and use the [runnable example](../skills/nocobase-app-development/references/internal-package-example.md) for configuration, application imports and declaration watching.

`pnpm dev`, `pnpm build` and `pnpm build --tar` still run from this directory. `pnpm check` first runs each internal package's `check` script, then checks the application; a missing or empty package `check` script fails before any package checks run. An application with no internal packages succeeds. Root ESLint and Prettier exclude `packages/`, because every package owns its TypeScript, lint and formatting configuration. Run a package's `fix` with `pnpm --filter <package-name> fix`.

Keep internal package directories, workspace patterns and `workspace:` dependencies when merging a newer template. Template upgrades evolve the root application; they do not recreate its internal packages.

## Heavy commands and test environment on this machine

The development machine has about 8 GB of RAM shared by several sessions: run every vitest, tsc, broad eslint, Playwright or performance run inside `flock /tmp/erp2-heavy.lock`, one at a time, with vitest `--maxWorkers=1`, and close browsers afterwards.

In-process test applications read the application root's `.env.local`, which holds the real sender's `MAILERS_SYSTEM_PASSWORD` while the rest of `mailers.system` is in `config.yml` (not read by tests). `vitest.config.ts` therefore sets a complete, disabled fake `MAILERS_SYSTEM_*` sender for both projects; keep it, so tests start and never send through the real mailbox. A test that needs a mailer passes its own configuration explicitly. Adding `MAILERS_DEFAULT` to `.env.local` would point tests at the disabled sender and fail validation; set the default in `config.yml` instead.

## Playwright tests against the dev application (2026-12-02)

Found when every test outside Accounting was run against the dev server and 6 groups were red for reasons that were not the Vietnamese words.

- **Sign in the one way**: `POST /api/auth/sign-in/username` with `{ username, password }`, the values of `E2E_EMAIL` and `E2E_PASSWORD` read from `/root/.config/erp2-e2e.env`. The test account has a username, not an email, so `sign-in/email` fails. The variable is still called `E2E_EMAIL`. Never print either value.
- **A test makes its own `[e2e]` data and finds it by name.** A catalog record of the dev data (an item such as "Laptop Dell") is gone the day another session cleans up. Delete what the test made, in the reverse order, in `finally` or `afterAll`.
- **Item Naming By is Item Code** (`DEFAULT_NAMING`, `server/documents/naming.ts`): creating an item through `POST /api/documents/item/records` needs a typed `code` beside `values` (not in it), or the answer is 400 "The code is required.".
- **Say the button's name as it is drawn.** On a keyboard the primary button of a form carries its shortcut in its name ("Thêm bảng giá Ctrl Enter"; touch shows none): match `^Thêm bảng giá( Ctrl Enter)?$`. A link or button named by a pattern that also matches another one on the page ("Lời mời" and "Người dùng mới" are links under `/settings/users/`) opens the wrong thing: exclude them or take the one in the table.
- **A grid hides rows with `display: none`** when a filter takes them out (the permission matrix): measure `[data-cell]:visible`, not the first `[data-cell]`.
- **A page that edits on a phone has not the desktop's tools**: "Sao chép từ" and "Bật/tắt theo cột" of the matrix are `max-md:hidden`, so a scenario that presses them runs from 768px (`minWidth` in `identity-dialogs.test.ts`).
- **A record's page reads its lines in a read-only table** (a list on a phone), not in the form's rows: after a reload look for the row or list item by text.
- **Give the first assertion after `page.reload()` or `goto` a long wait** (60 s) on the dev server and set `actionTimeout` (30 s), so a button that never becomes clickable fails with its name and not at the end of the whole test.
- **A table of two or three short columns cannot fill 1850px**: its spare width is its filler by design, so the filler limit of `table-wide-headings.test.ts` applies from four columns.
- The dev server restarts or reloads the page when another session saves a file: a test that fails with a splash screen, `ECONNRESET` or a page that stays on the "NocoBase" progress bar once is rerun once before it is read as a defect.
