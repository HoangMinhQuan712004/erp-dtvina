# This repository: DT Vina ERP

DT Vina is a precision machining workshop that works to order: enquiry, quotation, contract, order, production, buying material, delivery, money in. The design is `docs/superpowers/specs/2026-12-28-dtvina-design.md`; the two surveys beside it describe the demo the owner approved and the core.

It started as a copy of `erp-qt-mold` at `688576ff` (which is itself a copy of the core, `erp2`), with its history kept so that a newer core can still be merged. Remotes: `origin` is this project's private repository. `qtmold` is **read only**: fetch from it, never push (its push address is set to `DISABLED`; keep it so). Nothing made here goes back to `erp-qt-mold` or `erp-core`.

## What is off, what is on

All of it is data in `server/features/project.ts`.

- **Ceiling** (`PROJECT_CEILING`; off for good, an administrator cannot switch it back on): `accounting`, `salesPos`, `salesTaxLocations`, `foreignCurrency`, `quotations` (the purchase request for quotation, not the sales quotation), `landedCosts`, `buyingLists`, `serialNumbers`, `traceability`, `batchExpiry`, `qualityInspection`, `periodValuation`, `purchaseReturns`, `fullEntry` (the short forms: `.agents/rules/features.md`, "Ô nhập đầy đủ"). The ledger still posts underneath. `server/config/features.ts` takes the ceiling as the default of `features.disabled`; a `config.yml` or `FEATURES_DISABLED` may add keys but never drop one of these: the application refuses to start (`validate`).
- **Starts on** (`PROJECT_SWITCHED_ON`; `startsOff` in the core, on here, an administrator may still switch them off): `itemBarcodes`, `manufacturing`, `assetStock`. Only a key that is `startsOff` in the core belongs here. `itemVariants` stays off until someone switches it on.
- **`assetMaintenance` is open.** It is not `startsOff` in the core, so being out of the ceiling is enough; it is not in `PROJECT_SWITCHED_ON`.
- **Setup**: step 1 of the first setup has the industry Sản xuất selected in advance (`PROJECT_INDUSTRIES`) and the part Tài sản ticked (`PROJECT_SETUP_PARTS`): the setup switches off every part it was not told to switch on, so without the tick it would close Tài sản and the maintenance that needs it.
- **Default masters** (`server/project/masters.ts`): the item groups Phôi kim loại; Dao cụ, tiêu hao; Bao gói; Linh kiện máy; Công cụ dụng cụ; Bán thành phẩm; Thành phẩm, under "Tất cả nhóm hàng". "Bán thành phẩm" is already one of the core's groups and is not made twice. No unit is added. They are made at the end of the core's `installCommonMasters`, when the company is declared.
- **The old migration** `202612310100_qt_mold_default_masters` (groups Khuôn, Sơn, Nhựa and the unit Phuy) is history of `erp-qt-mold`: never edit or delete it. It does nothing while no company is declared, which is so for every installation of DT Vina.

## Name and mark

The product is "DT Vina ERP" and the mark is a dark rounded square with a white DT, drawn in code. Where both live is in [shell.md](shell.md#logo). `client/locales/rebrand.ts` keeps replacing the platform's name with it.

## Goods slips

`dtvGoodsReceipt` (Phiếu nhập kho, `server/project/dtvina/goods/`) is the paper a person writes. Confirming it makes the server write and approve a core voucher in the same transaction (`hidden.ts`): a purchase invoice with `updateStock` when there is a supplier, a stock entry when there is none. Stock, the progress of the order and the debt are that voucher's; the slip keeps no figure of its own. The right asked for is the one on the slip. A hidden voucher is read with a query, never through `DocumentService`, which does not read a type that is switched off. The server acts with every right, so its calls run with a request memory of their own (`asServer`).

## Files that belong to this repository

- `server/features/project.ts`, `server/project/**`, `client/project/**`, this file.
- Migrations named `YYYYMMDDHHMM_dtv_<what>`, later than `202612310100`, each with a `down`. They create `dtv*` tables only: never add a column to a core table.
- `tests/**/project-*.test.*`.
- `scripts/make-dtv-logo.mjs`, `public/assets/*`.

Every new key, table, route and string of this layer starts with `dtv`.

## Seams in core files

One to five lines per file, with a comment `Project edition` (new ones: `Project edition: dtvina`), sixteen files at most. Look here first when a merge conflicts, and add a row with every new seam.

| Core file                                                                    | What it takes from the project                                                                                                                                                                                     |
| ---------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `server/features/manifest.ts`                                                | `STARTS_OFF` is `startsOffWithout(activeSwitchedOn())`; `FEATURE_KEYS` and `FEATURES` end with the keys of `server/project/feature-items.ts`                                                                       |
| `server/config/features.ts`                                                  | the default and the `validate` rule of `features.disabled`                                                                                                                                                         |
| `server/catalogs/default-masters/install.ts`                                 | one call at the end of `installCommonMasters`                                                                                                                                                                      |
| `client/pages/company-type/setup/model.ts`                                   | `emptyDraft` starts with `activeIndustries()` and `activeSetupParts()`                                                                                                                                             |
| `database/main/migrations/202612302300_manufacturing_work_order_products.ts` | a repair, two lines: a unique constraint is dropped as one (`dropConstraint`), or nothing installs on PostgreSQL. Allowed because no DT Vina database had run it; take the core's version once it carries the same |
| `server/providers/index.ts`                                                  | `DtvinaProvider` (`server/project/dtvina/providers.ts`), after the orders and the invoices                                                                                                                         |
| `client/pages/settings/features/model.ts`                                    | the project's own key has no row on the screen                                                                                                                                                                     |
| `client/locales/{vi-VN,en-US,zh-CN}.ts`                                      | the words of `client/project/dtvina/locales/` are merged in on the last line                                                                                                                                       |

The name and the mark also change words or drawing in core files, without a seam: `client/config/app.ts`, `client/service-provider.ts`, `client/locales/{rebrand,vi-VN,en-US,zh-CN}.ts`, `client/layouts/components/{app-brand,sidebar-footer,module-rail}.tsx`, `client/pages/auth/brand-mark.tsx`, `client/components/{brand-bolt-geometry.ts,brand-loading-mark.tsx,brand-logo.tsx}`, `index.html`, `server/plugins.ts`, `server/config/auth.ts`, `server/agents/report-guide.ts`, `config.example.yml`, `deploy/config.example.yml`, `scripts/i18n/english-words.mjs`. In a merge keep this repository's name and drawing and take the rest from the core.

## The core's own tests

The core suite assumes a core installation (accounting on, nothing pre-selected). `underTest` (`process.env.VITEST`) makes `activeCeiling()`, `activeSwitchedOn()`, `activeSetupParts()` and `activeIndustries()` empty and skips the masters call, so a merge from the core stays green. Only `tests/**/project-*` read the project's data, and they set `features.disabled` themselves.

## The CI

`.github/workflows/dtv.yml` runs the type check, the lint and the tests on SQLite and PostgreSQL when a `dtv/**` branch is pushed. It is green when we broke nothing, although the core brought lint findings and red tests with it:

- **Lint** reads only the files that differ from `DTV_BASE` (the core commit we stand on), each one whole.
- **Tests**: `tests/dtv-known-failures.json` lists the tests that were red in the core, each with its message and the reason. `scripts/dtv-known-failures.mjs` fails the job for any other failure, for a listed test that fails with another message (a new defect inside it), and for one that no longer fails. Never add a test we broke to the list. When a message changes because we changed what the test counts on purpose, such as a page added to the pinned list, check the difference is only that, then update the message.
- After merging a newer core, move `DTV_BASE` to it and bring the list up to date.
- A new test runs there when it is named `project-*`; a server test of ours named `project-dtv-*` runs on PostgreSQL too.

## Working here

- A comment in core code that names `qt-mold` is history: leave it, so a merge stays clean.
- A new feature key in the core that DT Vina does not use goes into `PROJECT_CEILING` (and its line here); a new `startsOff` key that it does use goes into `PROJECT_SWITCHED_ON`. Say so in the merge commit.
- A general defect of the core: write it in the report to the owner. Do not repair it here, unless it stops DT Vina, because the repair would conflict with the next merge.
- Never give permissions to `authenticated:*` or widen the `member` role to make a screen work.
