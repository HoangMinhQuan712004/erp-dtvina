# ui-audit: the rule-checking machine

Opens every screen of the staging application in Playwright, measures the interface rules in the page and writes a report. Design: [docs/design/record-layout.md](../../docs/design/record-layout.md) section 10c. It only reads (and, for a record type that has none, creates a draft named `[e2e] audit …`); it never saves, confirms, approves or deletes.

## Run

```sh
set -a; . /root/.config/erp2-e2e.env; set +a        # E2E_EMAIL, E2E_PASSWORD, never printed
node scripts/ui-audit/discover.mjs                  # only when a module was added: rewrites screens.generated.json
flock /tmp/erp2-heavy.lock node scripts/ui-audit/self-check.mjs        # the machine against its own fixtures (must pass first)
flock /tmp/erp2-heavy.lock node scripts/ui-audit/run.mjs               # whole audit, one chunk of at most --budget minutes (22)
```

Run the same `run.mjs` command again to continue: every unit (pass × screen) is saved in `storage/ui-workflow/ui-audit/<date>/units/` and skipped when it already exists (`--fresh` redoes them). The report (`report.json`, `report.md`, `shots/`) is rebuilt from all saved units at the end of each chunk (`--report-only` rebuilds it alone). The folder is git-ignored; commit the report and the annotated images with `git add -f`.

Options: `--drawer-width <px>` (drag a record's drawer to this width before measuring, for example 480 or 768; the drawer's narrowest is 30rem), `--screens id,id` (ids as in `--list-screens`), `--widths 1440,390`, `--modes view,edit`, `--themes light,dark`, `--budget <minutes>`, `--date YYYY-MM-DD`, `--base <url>`.

Defaults: widths 1780 (drawer expanded), 1440, 1024 and 768, 390 by touch, view and edit, the main tab at every width and the other tabs at 1440 and 390 only. The 31 catalogs share one frame: four with the most fields run at every width, the rest at 1440 and 390. The dark theme runs the main tab at 1440 and 390 for a chosen set of screens (`dark: true` in `screens.ts`).

## Files

- `screens.ts`: the list of screens. Lists come from `screens.generated.json` (the live navigation, same paths as `client/routes.ts` and the settings routes); records from the API: the newest draft (opened being edited) and the newest approved one (opened being read), preferring long `[e2e]`/`[smoke]` names; a catalog is read and then opened with its "Sửa" button. `NOT_MEASURED` lists the rules no measure can judge.
- `checks/*.ts`: one function per measure, `(h, ctx) => Finding[]`, run inside the page. `h` are the helpers of `checks/helpers.ts`; `ctx` says the screen kind, mode, tab, width, touch, theme. A repeat on every row of a table is merged into one finding with a count (`h.collapse`).
- `scroll.ts`: the two-column wheel check (needs the real mouse); applies only when the two columns stand side by side.
- `measure.mjs`, `run.mjs`, `report.ts`, `api.mjs`, `discover.mjs`: the runner.
- `self-check.mjs` with `tests/playwright/ui-audit/fixture-bad.html` (every known defect) and `fixture-clean.html` (the same screen done right, must report nothing).

## Add a measure

1. Write `export function myCheck(h: H, ctx: CheckContext): Finding[]` in a file of `checks/`. It is serialised with `toString()`, so it may use only `h`, `ctx` and the page's globals: no imports, no module constants (put them inside the function). Build findings with `h.make(rule, checkId, message, element, { suspect })`; `suspect: true` shows as "nghi" in the report.
2. Add it to `CHECKS` in `checks/index.ts` with the rules it measures.
3. Add the defect to `fixture-bad.html`, its expected message to `EXPECT` in `self-check.mjs`, and make sure `fixture-clean.html` still reports nothing. Run `self-check.mjs`.
4. When the owner rejects a new measurable defect, add its measure here in the same change that fixes it.

`tsc -p scripts/ui-audit` type-checks the `.ts` files.
