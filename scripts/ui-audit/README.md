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

Options: `--preset compact|default` (the density preset the page opens with; without it the server's `defaultTheme`; the touch sizes of the compact preset were broken once, so run both), `--drawer-width <px>` (drag a record's drawer to this width before measuring, for example 480 or 768; the drawer's narrowest is 30rem), `--screens id,id` (ids as in `--list-screens`), `--widths 1440,390`, `--modes view,edit`, `--themes light,dark`, `--budget <minutes>`, `--date YYYY-MM-DD`, `--base <url>`.

Defaults: widths 1780 (drawer expanded), 1440, 1024 and 768, 390 by touch, view and edit, the main tab at every width and the other tabs at 1440 and 390 only. The 31 catalogs share one frame: four with the most fields run at every width, the rest at 1440 and 390. The dark theme runs the main tab at 1440 and 390 for a chosen set of screens (`dark: true` in `screens.ts`).

## Files

- `screens.ts`: the list of screens. Lists come from `screens.generated.json` (the live navigation, same paths as `client/routes.ts` and the settings routes); records from the API: the newest draft (opened being edited) and the newest approved one (opened being read), preferring long `[e2e]`/`[smoke]` names; a catalog is read and then opened with its "Sửa" button. `NOT_MEASURED` lists the rules no measure can judge.
- `checks/*.ts`: one function per measure, `(h, ctx) => Finding[]`, run inside the page. `h` are the helpers of `checks/helpers.ts`; `ctx` says the screen kind, mode, tab, width, touch, theme. A repeat on every row of a table is merged into one finding with a count (`h.collapse`).
- `scroll.ts`: the two-column wheel check (needs the real mouse); applies only when the two columns stand side by side. `tallbody.ts` is rule 38 (a tall body), `columns.ts` the sideways scroll and the column settings.
- `shortform.ts`: what a short frame has instead of `scroll.ts` and `tallbody.ts` (see [the short frame](#the-short-frame-data-short-form)); `checks/short.ts` measures its columns, facts, choice cards, totals strip, foot and table.
- `measure.mjs`, `run.mjs`, `report.ts`, `api.mjs`, `discover.mjs`: the runner.
- `self-check.mjs` with `tests/playwright/ui-audit/fixture-bad.html` (every known defect) and `fixture-clean.html` (the same screen done right, must report nothing). The short frame has its own pair, `fixture-short-bad.html` and `fixture-short-clean.html` with `fixture-short.css`; each shows the entry form, and the view of a record with `?view` in the address.

## Add a measure

1. Write `export function myCheck(h: H, ctx: CheckContext): Finding[]` in a file of `checks/`. It is serialised with `toString()`, so it may use only `h`, `ctx` and the page's globals: no imports, no module constants (put them inside the function). Build findings with `h.make(rule, checkId, message, element, { suspect })`; `suspect: true` shows as "nghi" in the report.
2. Add it to `CHECKS` in `checks/index.ts` with the rules it measures.
3. Add the defect to `fixture-bad.html`, its expected message to `EXPECT` in `self-check.mjs`, and make sure `fixture-clean.html` still reports nothing. A defect of the short frame goes to `fixture-short-bad.html` and the `SHORT` list. Run `self-check.mjs`.
4. When the owner rejects a new measurable defect, add its measure here in the same change that fixes it.

`tsc -p scripts/ui-audit` type-checks the `.ts` files.

## Only some routes, no screen list

`--paths id=/route,id2=/route2` audits exactly those routes and does not build the list of every screen (the heavy part: it reads staging). With `--mode edit` or `--mode view` the routes are records opened that way (a `/new` route is `--mode edit`); without it they are lists and settings pages. `--fixture runs` answers the run endpoints (`process/runs`, counts, one run, locked approvers, the replacement preview) from `fixtures/runs.mjs`, for the dev database has no waiting or stuck run:

```sh
set -a; . /root/.config/erp2-e2e.env; set +a
flock /tmp/erp2-heavy.lock node scripts/ui-audit/run.mjs --base http://127.0.0.1:13100/main --date 2026-12-14-luot-chay --fresh \
  --fixture runs --widths 1440,1024,768,390 --themes light \
  --paths luot-chay=/settings/process/runs,luot-chay-ket=/settings/process/runs?view=stuck,mot-luot=/settings/process/runs/run-1,mot-luot-ket=/settings/process/runs/run-4,uy-quyen=/settings/process/delegations,thay-han=/settings/process/delegations/replace?from=u5
```

## Fixed data of the machine

The records named `[e2e] audit …` (one draft for each type that has no record on staging, 18 of them, listed in `report.md`) are fixed data of the machine: the edit-mode runs open them. Do not clean them with `scripts/deploy/clean-test-data.mjs`; if they are gone, `run.mjs --rebuild-screens` creates them again (never confirmed, never approved).

## Re-running one measure

`--checks fontSizes,columns,cellPadding,…` measures only these checks and merges the rows into the saved units (a unit the same re-run already went through is skipped, so a chunk that ran out of `--budget` is resumed by the same command). The measures that interact with the page (`columns`: scroll a table to both ends and open the column-settings dialog, close it with Esc) belong to this list too. `--themes light --widths 1440,390` limits the passes.

## Staging that is not ready

Before each screen the machine asks `/` of the application (must answer 200); on 502 or 503 it waits and retries up to three times, signing in waits too. A screen that still fails is recorded as "staging không sẵn sàng" (its own table in `report.md`, not an error of the screen) and is measured again by the next run.

## Images in git

The images stay on disk under `storage/ui-workflow/ui-audit/<date>/shots/`. `report.md` marks each image "(có trong git)" or "(chỉ trên đĩa)"; the ones in git (top ten screens by errors, one image per font-size group) are listed in `committed-images.txt` and added with `git add -f`.

## Rule 22: head and row sizes (`rowSizes`, set down 2026-12-06)

These are the numbers of every table outside a short frame. Inside one the head is 40px and the row 62px, exactly (next section).

- Head row: 30px for a one-line heading; two lines (46px) are allowed; three lines are an error.
- Body row: 32px (44px by touch). A taller lowest row passes only when text in it really wraps (a name, a description).
  A cell whose text is shorter than **24 characters** and still wraps counts as a squeezed column and is an error: the table
  scrolls sideways instead. The 24-character limit was chosen by the audit's author and accepted by the coordinator.

## The short frame (`data-short-form`)

The rules are in [short-form.md](../../.agents/rules/short-form.md). The machine takes a frame for a short one only by its mark, never by the edition: a screen without the mark is measured with the full numbers, and nothing outside the marked element is let off.

| Measure                                | Full edition                      | Inside `data-short-form`                                                                                                                                                                  |
| -------------------------------------- | --------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `rowSizes`                             | head 30, row 32 (44 by touch)     | head 40, row 62, by touch too, no taller row                                                                                                                                              |
| `controlHeights` (mouse)               | 32, 28, 24                        | also 40; a control inside a fact or a table cell is not measured, its row is                                                                                                              |
| `shortLayout`                          |                                   | left column 372 (300 when the pane is 900 to 1179), side padding 22 and 24, blocks 16 apart, fact 46, choice card 62, totals strip 84, foot on the drawer's bottom                        |
| `shortTable`                           |                                   | `#`, item and the last column stand still with no shadow, one ground for cells typed in, grey for read ones, no box or padlock in a cell, item picture 42, sub-line only in the item cell |
| `clip`                                 | cut only in the places of rule 22 | also a name, value or description that ends in "…" and is whole on hover; never money, a code or a date                                                                                   |
| rule 37, rule 38, the two-column wheel | measured                          | `shortForm` instead: at 1440x900 and 768x1024 the drawer stands still, strip and foot are in view, the wheel is never stuck                                                               |
| `shortColumns`                         |                                   | columns of one title are equally wide at 1440 on every form of the run: give several forms in one `--paths`                                                                               |

The column settings are measured in both: a table with no gear, or whose gear opens no dialog, is an error.

**The view of a record carries `data-short-form="view"`** on its outermost element, the one that holds the head (`data-slot="record-header"`), the left and the right column. Without it the view is measured with the full numbers. It uses the marks of the entry frame: `data-short-columns`, `data-short-left`, `data-short-right`, `data-short-party`, `data-short-facts` with `data-short-fact` and `data-short-fact-value`, `data-short-table`, `data-short-totals`. Three marks are its own business:

- The progress strip carries `data-short-progress`: its amounts may repeat the totals strip.
- The head has one status (`data-slot="badge"` with `data-dot`); "Được giao" (`data-slot="record-assignments"`) stands inside `data-short-left`.
- No `data-slot="doc-bar"` until something is edited; the table then has no grey cells and no shadow.

A height that is not on the approved list is reported, whatever the stylesheet says. Take it to the owner or change the stylesheet; do not add it to the check.

Two runs of the same form differ when the table is empty: the wheel is tried only on a table or a column that scrolls. `short.probes` in the unit file says how many wheel steps ran; 0 means the wheel was not tried.

### On the shared trial app

`http://127.0.0.1:13620/main` runs the short edition. Give its own account in `E2E_EMAIL` and `E2E_PASSWORD` from the file that holds it, never on the command line or in the output. Do not restart the app and do not run `--rebuild-screens` there (it creates drafts).

```sh
flock /tmp/erp2-heavy.lock node scripts/ui-audit/run.mjs --base http://127.0.0.1:13620/main --date 2026-12-23-ban-ngan --fresh \
  --mode edit --widths 1440,1024,768,390 --themes light --budget 9 \
  --paths bao-gia=/sales/quotations/new,don-mua=/purchasing/purchase-orders/new
```

## Tabs of a record (`filesAndComments`)

In both editions a record has no tab and no block "Tệp đính kèm": a file goes with a comment. "Bình luận" stands right before "Nhật ký", which is last. The counts on the tabs are checked for the others.

## Running on the dev app (http://127.0.0.1:13100/main)

```sh
set -a; . /root/.config/erp2-e2e.env; set +a        # the test account; the password is never printed
flock /tmp/erp2-heavy.lock node scripts/ui-audit/self-check.mjs
flock /tmp/erp2-heavy.lock node scripts/ui-audit/run.mjs --screens list:settings-numbering,list:settings-print-tags \
  --widths 1440,1024,768,390 --base http://127.0.0.1:13100/main --date 2026-12-12-sau --budget 25
node scripts/ui-audit/run.mjs --list-screens --rebuild-screens --base http://127.0.0.1:13100/main   # ids; after a screen was added
```

- The dev server answers over plain http, and its session cookie is named `__Secure-…`. `api.mjs` therefore hands Playwright that cookie
  with `secure: true` and a `domain` (Chrome sends it to `127.0.0.1`, a trustworthy origin); without it `addCookies` fails with "Invalid cookie fields".
- A run keeps a screen list in `<out>/screens.json`, built once. After adding a screen to `screens.ts` run with `--rebuild-screens`
  (it only rebuilds the list; saved units stay). Use one `--date` for "before" and another for "after" and compare them with
  `node storage/ui-workflow/vong-3/soat-luat/summ.mjs storage/ui-workflow/ui-audit/<date> [screen,screen] [q]` (errors per screen, widths merged).
- The dev database has few records, so the record screens of types without a record are skipped there; lists and settings screens are fine.
- `screens.ts` adds by hand the settings screens that the navigation walk does not reach (technical screens, print tags and log, the
  process tabs, Tình trạng hệ thống, the four AI pages). Add a new one to the `extra` list there and rebuild the screen list.
- `discover.mjs` MERGES into `screens.generated.json` (2026-12-12). It used to write only what its walk found; on the dev server (menus draw late,
  nearly empty database, so most types have no record to follow) that left a fraction of the 216 entries and lost the record routes. It now
  keeps every old list, takes the shorter title, and keeps the old route of a type that has no record now. `--replace` writes exactly what the walk found.
- Rule 30 is "centred on the row's height" (owner 2026-12-12): `rowAlign` flags a cell whose text block is more than 4px off the middle of its cell.
  It no longer asks for the first line to match.
