Line tables (owner's reviews of 2026-12-05 and 2026-12-06). Images taken on staging 6a4a1abd, draft HDB-2026-01030.
- owner-hdb-01030-1780-after4.png: before the unit-box width fix; hdb-1780-final.png: final at 1780.
- hdb-1440-edit.png / hdb-1440-columns-dialog.png: the column settings dialog opened from the head's # cell.
- ledger-1024-gear.png: DataTable's gear in the head's corner at 1024.
Guard: tests/playwright/line-table-cells.test.ts (cells, arrow in name cell, drag + keep + reset), run at 1440, 1024, 768, 390.

Contact sheet: index.html (one block per table; each column a width, dark ones marked; before above, after below; red text is what the in-page audit found). "after" is the sweep on image 08d56562; the name-column floor (13rem) of the next commit is checked by tests/client/doc-lines-edit-rows.test.tsx and by cat-*/ledger-tab-* images.
scripts/: the sweep (`runall.sh <tag> <widths…>`, `sweep.cjs`, `audit-fn.js`, `screens.cjs`), `gen-sheet.py <dir>` and the one-off shots; they read the test account from /root/.config/erp2-e2e.env and never print it.
