# This repository: erp-qt-mold

One company that makes three kinds of goods: moulds (made to order), paint (mixed by the batch, in kg or litres, a whole drum issued and the rest weighed back, with lot and expiry, colour variants) and plastic parts (injection moulding, on the company's own moulds). The owner wants the CORE only, easy to use and run: Kế toán is hidden on screen (it still posts underneath) and every part below that this company does not use is closed.

It is a copy of the core (`erp2`, remote `core` = `thonglv111/erp-core`) and follows it one way: `git fetch core && git merge core/main`. Never push to `core`. A fix that every project needs is NOT made here: write it down (the review file below, or the report to the owner) and make it in erp2, then merge it back.

## What is off, what is on

- **Ceiling** (off for good; an administrator cannot switch it back on): `accounting`, `salesPos`, `salesTaxLocations`, `foreignCurrency`, `quotations` (the purchase request for quotation, not the sales quotation), `landedCosts`, `buyingLists`, `serialNumbers`, `traceability`, `qualityInspection`, `periodValuation`, `assetMaintenance`, `assetStock`, `fullEntry` (the short forms: the boxes a workshop never fills are gone; `.agents/rules/features.md`, "Ô nhập đầy đủ"). It is `PROJECT_CEILING` in `server/features/project.ts`, and `server/config/features.ts` takes it as the default of `features.disabled`. A `config.yml` or `FEATURES_DISABLED` may add keys but never drop one of these: the application refuses to start (`validate`).
- **Starts on** (`startsOff` in the core, on here; an administrator may still switch them off): `itemBarcodes`, `itemVariants`, `batchExpiry`, and `manufacturing`. The owner named the first three; `manufacturing` is `startsOff` in the core too, so Sản xuất needs it to be on from the first day. `PROJECT_SWITCHED_ON` takes them out of `STARTS_OFF` (`manifest.ts`).
- **Kept**: Bán hàng (customers, báo giá `salesQuotes`, đơn bán, phiếu giao, hoá đơn, phiếu thu, trả hàng, công nợ), Mua hàng (suppliers, yêu cầu vật tư, đơn mua, nhận hàng, hoá đơn mua, chi trả, trả hàng, công nợ), Kho, Sản xuất, Tài sản (cards, locations, holders, movements).
- **Setup**: step 1 of the first setup has the industry Sản xuất selected in advance (`PROJECT_INDUSTRIES`, read by `emptyDraft`); the person still sees the step and can change it. The old "Who keeps the books? starts on elsewhere" workaround is gone (2026-12-22): after the core merge the setup no longer asks that question and runs through with the core default, with no "You may not create fiscalYear" error.
- **Default masters** (`server/project/masters.ts`, migration `202612310100_qt_mold_default_masters`): item groups Khuôn, Sơn, Nhựa under "Tất cả nhóm hàng", and the unit Phuy. Bộ, kg, lít (named "L") and Thùng are already among the core's default units, so they are not made again. The function runs at the end of the core's `installCommonMasters` (a new installation, when the company is declared); the migration does the same for a company already declared.

## Files that belong to this repository

New files (no merge conflict possible): `server/features/project.ts` (all the data above), `server/project/masters.ts`, `database/main/migrations/202612310100_qt_mold_default_masters.ts`, `tests/server/project-edition.test.ts`, this file, and `storage/ui-workflow/qt-mold/` (the screen review).

Core files changed, each by a few lines, and each marked "Project edition" in a comment. Look here first when a merge conflicts:

- `server/features/manifest.ts`: `STARTS_OFF` is `startsOffWithout(activeSwitchedOn())`.
- `server/config/features.ts`: the default and the `validate` rule of `features.disabled`.
- `server/catalogs/default-masters/install.ts`: one call at the end of `installCommonMasters`.
- `client/pages/company-type/setup/model.ts`: `emptyDraft` starts with `activeIndustries()` and the part Tài sản (`fixedAssets`) ticked: the setup switches off every part it was not told to switch on, so without the tick it closed Tài sản.
- `AGENTS.md`: the row of this file in the Index (the padding of three rows was cut to stay within 32 KB).

## The core's own tests

The core suite assumes a core installation (accounting on, nothing pre-selected, hundreds of tests rely on it). `underTest` (`process.env.VITEST`) makes `activeCeiling()`, `activeSwitchedOn()` and `activeIndustries()` empty and skips the masters call, so a merge from the core stays green. Only `tests/server/project-edition.test.ts` reads the project's data, and it sets `features.disabled` itself. The cost: nothing in the suite exercises the ceiling on the routes of the other parts; the screen review does.

## Working here

- Do not fix a general defect here, and do not fix a leak of accounting or of a closed part on a screen here: list it in `storage/ui-workflow/qt-mold/ra-soat.md` (what, where, a screenshot) and make the fix in erp2, where every project gets it.
- A new feature key in the core that this company does not use goes into `PROJECT_CEILING` (and its line here); a new `startsOff` key that it does use goes into `PROJECT_SWITCHED_ON`. Say so in the merge commit.
- A migration of this repository is named after the date it is made, never edited once merged (core rule); keep it self-contained.
- Never give permissions to `authenticated:*` or widen the `member` role to make a screen work.
