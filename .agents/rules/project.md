# This repository: DT Vina ERP

DT Vina is a precision machining workshop that works to order: enquiry, quotation, contract, order, production, buying material, delivery, money in. The design is `docs/superpowers/specs/2026-12-28-dtvina-design.md`; the two surveys beside it describe the demo the owner approved and the core.

It started as a copy of `erp-qt-mold` at `688576ff` (which is itself a copy of the core, `erp2`), with its history kept so that a newer core can still be merged. Remotes: `origin` is this project's private repository. `qtmold` is **read only**: fetch from it, never push (its push address is set to `DISABLED`; keep it so). Nothing made here goes back to `erp-qt-mold` or `erp-core`.

## What is off, what is on

All of it is data in `server/features/project.ts`.

- **Ceiling** (`PROJECT_CEILING`; off for good, an administrator cannot switch it back on): `accounting`, `salesPos`, `salesTaxLocations`, `foreignCurrency`, `quotations` (the purchase request for quotation, not the sales quotation), `landedCosts`, `buyingLists`, `serialNumbers`, `traceability`, `batchExpiry`, `qualityInspection`, `periodValuation`, `purchaseReturns`, `fullEntry` (the short forms: `.agents/rules/features.md`, "Ô nhập đầy đủ"), `dtvPapers` ("Papers that are not shown", below). The ledger still posts underneath. `server/config/features.ts` takes the ceiling as the default of `features.disabled`; a `config.yml` or `FEATURES_DISABLED` may add keys but never drop one of these: the application refuses to start (`validate`).
- **Starts on** (`PROJECT_SWITCHED_ON`; `startsOff` in the core, on here, an administrator may still switch them off): `itemBarcodes`, `manufacturing`, `assetStock`. Only a key that is `startsOff` in the core belongs here. `itemVariants` stays off until someone switches it on.
- **`assetMaintenance` is open.** It is not `startsOff` in the core, so being out of the ceiling is enough; it is not in `PROJECT_SWITCHED_ON`.
- **Setup**: step 1 of the first setup has the industry Sản xuất selected in advance (`PROJECT_INDUSTRIES`) and the part Tài sản ticked (`PROJECT_SETUP_PARTS`): the setup switches off every part it was not told to switch on, so without the tick it would close Tài sản and the maintenance that needs it.
- **Default masters** (`server/project/masters.ts`): the item groups Phôi kim loại; Dao cụ, tiêu hao; Bao gói; Linh kiện máy; Công cụ dụng cụ; Bán thành phẩm; Thành phẩm, under "Tất cả nhóm hàng". "Bán thành phẩm" is already one of the core's groups and is not made twice. No unit is added. They are made at the end of the core's `installCommonMasters`, when the company is declared.
- **The old migration** `202612310100_qt_mold_default_masters` (groups Khuôn, Sơn, Nhựa and the unit Phuy) is history of `erp-qt-mold`: never edit or delete it. It does nothing while no company is declared, which is so for every installation of DT Vina.

## Name and mark

The product is "DT Vina ERP" and the mark is a dark rounded square with a white DT, drawn in code. Where both live is in [shell.md](shell.md#logo). `client/locales/rebrand.ts` keeps replacing the platform's name with it.

## Colours

`client/project/dtvina/theme.css` is the preset `dtvina`, the default here (`theme.ts` puts it first; the core's tests keep `compact`): a whole copy of `compact.css` with the colours of the demo, because the rules at its end are tied to the name of a preset. When the core adds a token or a rule to `compact.css`, add it here: `project-dtv-theme.test.ts` compares the two. The page is `#f5f5f7`; links and buttons are `#0066cc` and only the selected row of the menu is the demo's `#0071e3`, which does not read as a link on the grey page (4.31:1). The application is always light, sign-in and first paint included, whatever the device or the browser says (owner, 2026-12-30): `client/project/dtvina/light-only.ts`. The dark colours stay in the files.

## The menu

One column of 252px in the order of the demo, in place of the core's rail and column (`client/project/dtvina/shell/`). `menu.ts` is names of pages and nothing else: whether a page is there and what it asks for are read from the menu the core made for the person, so the menu, Ctrl+K and the addresses never disagree. A new page of ours, or one the core adds to its menu, needs a row in `DTV_MENU` and its words in `dtvMenu`; `project-dtv-shell.test.tsx` fails for a page of the core's menu that has none. A page of the demo that is not built is not named: no row says "coming". The rows of Hệ thống for users, roles, approval flows, numbering, print templates and the log are modules of the core's settings catalog (`buildSettingsCatalog`), because its menu folds them into one entry and its settings page hides the roles while there is one person. A first visit opens only the group of the page on screen, which opens on arriving there; what a person opens is kept on the device. No two rows of a group are drawn alike (`icon` in `DTV_MENU`). Search stands over the menu with its keys, in the place of the rail's button. The trail over a page takes the names of the groups from `SENTENCES` in `plain-words.ts`. From 1280px the column stands beside the page, below that and on a page of `WORKSPACE_PAGES` (the diagram of an approval flow) it is a sheet from the left, and on a phone it fills the core's own sheet. The core's tests draw the core's shell (`underTest`).

## The first page

`client/project/dtvina/home/` stands at the address of the core's home (`routes.ts` changes its page and nothing else): five shortcuts for what the person may do, then the core's list of what waits, drawn by the core's `WorkTabs` from the reads of its factory home. The core's first setup keeps its place between the two for whoever has steps left (`SetupGuide`, `SetupStrip`), and `CompanySetup` still comes before everything. Nobody is sent on to the overview of their only module, as the core does: the shortcuts are for them too. No chart here, and no figure that is not a count of papers: the charts are on a page of their own, Tổng quan kinh doanh (`client/project/dtvina/overview/`).

## The CRM

Phase 1 (`docs/superpowers/plans/2026-12-30-dtv-dot-1-crm.md`) is six parts, each a folder of the same name under `server/project/dtvina/` and `client/project/dtvina/`: `item-specs`, `costing`, `customer`, `activity`, `contract`, `overview`. The key is `dtvCrm`. A part writes only in its own folders:

| What                                                | Where                                                                         |
| --------------------------------------------------- | ----------------------------------------------------------------------------- |
| Document types, paths, page names, refusals         | `server/…/<part>/keys.ts` (name a type only once it is registered)            |
| Registering types and rules, routes `/api/dtv/…`    | `server/…/<part>/register.ts`                                                 |
| Pages, and the links search and related papers need | `client/…/<part>/index.ts` (read at the start: load a page behind its loader) |
| Tabs of a customer or a product                     | `client/…/<part>/tabs.ts` (may import screens)                                |
| Words in three languages                            | `client/…/<part>/locales/`                                                    |
| Tests                                               | `project-dtv-<part>*.test.*`                                                  |

What joins them (`crm.ts`, `keys.ts`, `crm/index.ts`, `catalog-parts.ts`, the menu, `dtvina/locales/`) names every part already. Migrations: `202612311000`-`202612311059` for `item-specs` and `costing`, `202612311100`-`202612311159` for the other four. The four pages are in the module Bán hàng; the row of Tổng quan kinh doanh is in the group Tổng quan.

## Goods slips

`dtvGoodsReceipt` (Phiếu nhập kho, `server/project/dtvina/goods/`) is the paper a person writes. Confirming it makes the server write and approve a core voucher in the same transaction (`hidden.ts`): a purchase invoice with `updateStock` when there is a supplier, a stock entry when there is none. Stock, the progress of the order and the debt are that voucher's; the slip keeps no figure of its own. The right asked for is the one on the slip. A hidden voucher is read with a query, never through `DocumentService`, which does not read a type that is switched off. The server acts with every right, so its calls run with a request memory of their own (`asServer`).

`dtvGoodsIssue` (Phiếu xuất kho) is the same the other way: a sales invoice with `updateStock`, so stock, the delivered quantity and the debt of the customer. It always has a customer. Money paid ahead comes off on both slips (`advances.ts`): what was paid for the order first, whatever its day, then what was paid for none; money paid for another order never does. The slip names the rows itself, because the core chooses by day alone. The core lets the money go free when the invoice is cancelled; cancelling the slip ties what was paid ahead for the order to it again (`giveBack`). Money collected after the goods moved stays free, as the core leaves it, and so does the money of an order that is closed. The credit limit and every other check by role read the person who confirms, not the server's rights. Under an approval flow set on a slip that person is the core's `system`: the core takes the last approval in that name, so the hidden voucher is written by `system`, which holds no role, and a slip over the credit limit is refused even when the approver may pass it.

Slips are numbered `PN-{YYYY}-{#####}` (in) and `PX-{YYYY}-{#####}` (out). What both share is in `slip.ts`:

- A slip of an order takes the order's price and VAT as they stand when it is confirmed; what was typed is replaced. To change a price, correct the order. A line the order no longer has is refused, on save and on confirming.
- A hidden voucher is cancelled through its slip only (`guardHidden`, a `useAfterCancel` hook of the core).
- `buildVoucher` makes the voucher and its total for a draft and for the step alike, so a draft shows what will be owed.
- Of a discount or a fixed charge of the order, a slip carries a part of what the other slips left, and the last takes the rest (`partOf`).
- The order's discount goes to the hidden invoice as what it took off the goods, or off the total when the prices hold the VAT. The other two ways the core's arithmetic leaves the invoice out of balance, and it is refused.
- A line whose item has a VAT template of its own names the template of its own rate, or the item's would win over the order's VAT.
- Each hidden invoice rounds its own amounts, so the slip that completes an order adds a "Làm tròn" row on the company's round-off account and the debt equals the order's total. A difference larger than rounding explains refuses the slip. The core refuses a negative discount, so do not try that way.

## Money in and out

Phiếu thu and Phiếu chi are the core's own pages, forms and rights (`/sales/receipts`, `/purchasing/payments`, the type `paymentEntry`, "Tiền" on the role page), so a debt, a deposit and a cancellation are the core's arithmetic. `cash` is a part as those of the CRM are, on both sides, and holds only what is ours:

- `GET /api/dtv/cash/owed` answers who owes, how much is paid and left (only with the right to the price), and the voucher to open the form on, for a slip, an order or the voucher a debt names. `use-money-step.ts` makes the button of it: the slips ask for it themselves, the two orders through the seam in `record-page.tsx`. A deposit is the core's entry "Thu đặt cọc" under "Tạo" of an order.
- `cash/forward.tsx` stands before the core's forms (`MONEY` in `routes.ts`): the core reads the customer off the invoice, which is closed, so the address is given the customer first. A receipt opened at the address of a payment is sent to its own.
- Sổ quỹ (`/sales/cash-book`, `GET /api/dtv/cash/book`) reads the lines of the ledger on the accounts of cash and bank; `gl_entries.bank_account` tells the bank accounts apart, because with Kế toán off they share one account. It needs view of every receipt and payment and both prices, since a balance tells them all.

## Papers that are not shown

`dtvPapers` (`server/project/feature-items.ts`) closes the types `deliveryNote`, `salesInvoice`, `purchaseReceipt`, `purchaseInvoice` and `manufactureConsumption`, and only the pages of job cards, of returns, of asset movements and of places (a machine's card names a place and writes a movement when it is approved, so those two types stay open; the setup makes one place, "Xưởng"). The server keeps writing the closed types behind the slips. Three places make the rest of the core speak of slips; a new screen of the core needs nothing more, so do not relabel one by hand.

- **Server, `server/project/dtvina/goods/face.ts`.** A hidden voucher is made with the number of its slip and given its owner, unit and followers, so every debt, ledger, report and export says `PN-…` or `PX-…`. On the paths of figures (`sales/`, `purchasing/`, `stock/`, `reports/`, without the boards) a closed voucher is read with the right to see its slip, and its money with the right to the money of the order; anywhere else it stays closed. A stock entry behind a slip is left out of what reads stock entries: its `referenceNo` is the mark `dtvGoodsReceipt:`, compared whole, and `documents.create`, the one place a reference number is written, refuses a person's that begins with it. The files of debts and reports (`FIGURE_FILES`) ask for the right to export the slip, and `ExcelService.run` is a path of figures by itself, because a file is written long after its request. The voucher is no related paper of the order, and a step of work whose paper is closed is not offered; the boards of the modules and the home page leave out job cards and asset movements too, which have no page (`PAGELESS`). The history and the log of the order name the slip as what moved it (`ProcessEngine.settle` is wrapped). When the owner, the unit or the chain of a slip changes, its voucher follows in the same transaction: `DocumentChain.recompute` of the document service is wrapped, which every such change ends with. `GET /api/dtv/goods/slipOf` answers the slip of a voucher.
- **Client, `client/project/dtvina/routes.ts`.** The closed pages leave the tree; at the addresses screens build by hand stand forwarders: a voucher opens its slip, a list or a create page the slips' own, and what has no page here says so (`dtvGoods.noPage`). `asked-type.ts` answers `useDocumentCan` for closed papers, because an administrator holds every right; `create-menu.ts` does the same for "Tạo" of a sales order. The drawers of opening debts say there is no slip.
- **Words, `client/project/dtvina/locales/plain-words.ts`.** "Hóa đơn", "phiếu giao" and "phiếu nhận" become the slips' names in the whole language; write a sentence out in `SENTENCES` when the rules make it clumsy, and name a place that speaks of a real invoice (a supplier's, an electronic one, the tax law) in `REAL_INVOICE`, which keeps the word. The core's tests read the core's words (`underTest`), ours call `plainWords`. The words of Excel files and of prints are in the server's code and are not changed.

## The slips on screen

`client/project/dtvina/goods/`: one form, one create page, one record page and one list for both slips, in the frame of every short form (`.agents/rules/short-form.md`); where the two differ is `kinds.ts`. `client/project/dtvina/routes.ts` puts their pages into the module Kho when it takes the closed ones out, so the core's own route tests do not see them; their rows in the menu are `menu.ts`.

- **The way in.** The core's own buttons, under the core's own conditions: `asked-type.ts` answers the right to make a purchase receipt or a delivery note with the right to make the slip, `create-menu.ts` puts the slip under the key of the delivery note, and the old address forwards to `/stock/goods-…/new` with the order in the query (`?source=<type>:<id>` or `?order=<id>`).
- A slip opened from an order starts with `POST /documents/<slip>/draft`: what each line still waits for. Its price and VAT are shown and not typed. The unit, the stock and what is left come from `POST /api/dtv/goods/lineFacts`, which answers no money.
- Who may not see the price gets a description without it, and the screen then draws no column and no total. The money of a receipt slip is the group `cost`, that of an issue slip the group `price`, as on their orders.
- **Who writes them.** The quick levels of a role (`server/permissions/levels.ts`): Bán hàng holds the issue slip, Mua hàng the receipt slip, Kho both.
- A refusal that names a cell the slip does not have (a hidden voucher's) is said at the head of the form (`splitProblems`), never swallowed.

## The output of a work order

The pages of job cards are closed (`dtvPapers`), and the core takes no finished good in before every operation is done. So a work order in work has "Ghi sản lượng" (`client/project/dtvina/output/`), the main button until its operations are done. `POST /api/dtv/workOrders/:id/output` (`server/project/dtvina/output/write.ts`) writes and approves one job card for each operation, all of them or none, as the server; the right asked for is update on the work order. The draft card the order's approval made is used first and leaves the rest as `pendingQty`; each later output has a card of its own. The limits are asked before the core is, so a refusal names the operation, or the person, the order and the hours: the core refuses one name at two places at once, on any order. The sheet therefore proposes times after `lastEnds` of whoever is on it, one operation after the other, ending now.

## Broken machines

A repair not finished (`repairStatus` pending, as the core's `hasPendingRepair`) warns the work orders that still need the machine: those confirmed and not finished with an operation left at the station the card stands at (`workstations.assetId`). Nothing is stored and nothing is refused: `server/project/dtvina/machines/facts.ts` reads it each time, so completing the repair ends the warning. Three reads, none with money: `/api/dtv/machines/due`, `/api/dtv/machines/:id/state`, `/api/dtv/workOrders/:id/machineRepairs`; who may not open the repair reads that the machine is broken and since when, no more.

The pages of machines and repairs are the core's screens with a configuration of ours (`client/project/dtvina/machines/`), put at the core's addresses by `routes.ts`, so without a seam. The core's screen of a repair draws the table of parts and leaves it out of what it saves (`REPAIR_TABLES`), so parts never left the warehouse; ours sends it, with who repaired it and the cost typed by hand, and shows its two times on the company's clock (the core shows UTC). Confirming the repair writes the parts to the stock ledger, by the core. The money of a repair is the group `cost`. The levels of Tài sản hold the repair, the maintenance and its log.

## Inspections

`dtvInspection` (Phiếu KCS, `KCS-{YYYY}-{#####}`, `server/project/dtvina/quality/` and `client/project/dtvina/quality/`, key `dtvQuality`, closed with Sản xuất) is written from "Kiểm chất lượng" on a work order or by hand, and confirmed as it is saved. The core's own quality inspection stays off: it knows neither a work order nor an operation. Migrations: `202612311230`-`202612311259`.

- **What it holds back** (`gate.ts`). The newest confirmed inspection of a work order (day of the check, then the last written) decides. When it failed, no Nhập thành phẩm of the order is confirmed, whatever the operation inspected: `ACCOUNTING_DTV_KCS_FAILED` names the slip and the two ways out. An order nobody inspected is not held. It is a `useBeforeApproval` and a `useBeforeFlowApproval` of `manufactureEntry`, which every entry passes, so a new screen needs nothing more.
- **"Cho qua"** (`POST /api/dtv/inspections/:id/waive`) asks for the right to cancel the work order, which only the level Quản lý of Sản xuất gives, and for a reason. It lets that inspection pass; a later one that fails holds the order again. The three `waive` fields are written there alone.
- `workOrderId` is a field and no link of the document chain: a link would keep the order from being cancelled.
- The pictures are files of the comments of the inspection, sent once it is saved (`photos.tsx`).
- Lỗi sản xuất lists the defect lines (`GET /api/dtv/inspections/defects`). The quantity of the kind `overdue` is days.
- Its row in the levels and on the page of a role, its pages in the column of Sản xuất and its button on the order go through the seams of `levels.ts`, `role-page/model.ts`, `module-map.ts` and `record-drawer.tsx` below.

## Files that belong to this repository

- `server/features/project.ts`, `server/project/**`, `client/project/**`, this file.
- Migrations named `YYYYMMDDHHMM_dtv_<what>`, later than `202612310100`, each with a `down`. They create `dtv*` tables only: never add a column to a core table.
- `tests/**/project-*.test.*`.
- `scripts/make-dtv-logo.mjs`, `public/assets/*`.

Every new key, table, route and string of this layer starts with `dtv`.

## Seams in core files

One to five lines per file, with a comment `Project edition` (new ones: `Project edition: dtvina`), thirty-three files at most (by the coordinator's rulings of 2026-12-30). Look here first when a merge conflicts, and add a row with every new seam.

| Core file                                                                    | What it takes from the project                                                                                                                                                                                                                                          |
| ---------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `server/features/manifest.ts`                                                | `STARTS_OFF` is `startsOffWithout(activeSwitchedOn())`; `FEATURE_KEYS` and `FEATURES` end with the keys of `server/project/feature-items.ts`                                                                                                                            |
| `server/config/features.ts`                                                  | the default and the `validate` rule of `features.disabled`                                                                                                                                                                                                              |
| `server/catalogs/default-masters/install.ts`                                 | one call at the end of `installCommonMasters`                                                                                                                                                                                                                           |
| `client/pages/company-type/setup/model.ts`                                   | `emptyDraft` starts with `activeIndustries()` and `activeSetupParts()`                                                                                                                                                                                                  |
| `database/main/migrations/202612302300_manufacturing_work_order_products.ts` | a repair, two lines: a unique constraint is dropped as one (`dropConstraint`), or nothing installs on PostgreSQL. Allowed because no DT Vina database had run it; take the core's version once it carries the same                                                      |
| `server/providers/index.ts`                                                  | `DtvinaProvider` (`server/project/dtvina/providers.ts`), after the orders and the invoices                                                                                                                                                                              |
| `client/pages/settings/features/model.ts`                                    | the project's own keys have no row on the screen                                                                                                                                                                                                                        |
| `client/locales/{vi-VN,en-US,zh-CN}.ts`                                      | the words of `client/project/dtvina/locales/` are merged in and the closed papers renamed (`activeWords`) in the last statement                                                                                                                                         |
| `server/accounting/errors.ts`                                                | `ACCOUNTING_ERRORS` ends with `DTV_ERRORS` (`server/project/error-reasons.ts`), so the refusals of the slips are typed and answered like the core's                                                                                                                     |
| `client/routing/feature-routes.ts`                                           | `openRoutes` adds the forwarders of `client/project/dtvina/routes.ts`, and the pages of the slips before what is off is known (`withEarlySlips`)                                                                                                                        |
| `client/routing/document-view-access.ts`                                     | `useDocumentCan` asks through `useAskedType`: no to closed papers                                                                                                                                                                                                       |
| `client/lib/document-links.ts`                                               | the pages of the slips and of the CRM (`SLIP_LINKS`); the record of an invoice falls back to its forwarder                                                                                                                                                              |
| `client/lib/module-map.ts`                                                   | the rows of the slips in the column of Kho (`SLIP_ROWS`) and of the CRM in that of Bán hàng (`CRM_ROWS`)                                                                                                                                                                |
| `server/permissions/levels.ts`                                               | the slips in `LEVEL_TABLE`: Bán hàng, Mua hàng and Kho; the papers of the CRM: Bán hàng; repairs and maintenance: Tài sản                                                                                                                                               |
| `server/home-board/kept-answer.ts`                                           | a repair, one line: the stamp of the home page takes when the roles were last written, not the sum of their revisions, which are random ids: PostgreSQL refuses to add text, so the home page answered 500. Take the core's version once it carries a repair of its own |
| `server/documents/service.ts`                                                | a repair, one line: approving sets the figures of a paper to nought, and a yes or no to `false`: PostgreSQL refuses the 0, so no quotation could be approved. Take the core's version once it carries a repair of its own                                               |
| `client/theme/theme-presets.ts`                                              | the preset `dtvina` first, and so the default (`withDtvTheme`)                                                                                                                                                                                                          |
| `client/layouts/app-layout.tsx`                                              | `ShellSidebar` and `ShellSidebarToggle` in the place of the core's, told when the page takes the whole width, and a column otherwise always there                                                                                                                       |
| `client/pages/settings/permissions/role-page/model.ts`                       | a row for each slip and each paper of the CRM, the repair and the maintenance in "Từng loại" of the role page, as the server gives them (`LEVEL_TABLE`)                                                                                                                 |
| `server/sales/receivables-view.ts`                                           | the customers whose orders the box "Đã đặt, chưa xuất kho" adds up (`server/project/dtvina/unbilled.ts`)                                                                                                                                                                |
| `client/theme/theme-preferences.ts`                                          | the colour mode is always light and kept under a key of its own, so a dark one kept before is never read (`LIGHT_ONLY`)                                                                                                                                                 |
| `client/theme/theme-settings.tsx`                                            | no colour mode in the account menu (`LIGHT_ONLY`)                                                                                                                                                                                                                       |
| `client/pages/me/appearance.tsx`                                             | no colour mode in the personal settings (`LIGHT_ONLY`)                                                                                                                                                                                                                  |
| `client/pages/catalogs/parts.ts`                                             | the tabs of ours on a customer and a product (`client/project/dtvina/catalog-parts.ts`)                                                                                                                                                                                 |
| `client/pages/catalogs/item-view/index.tsx`                                  | the screen of an item keeps our tab of technical data (`KEPT_TABS`, `client/project/dtvina/item-specs/tabs.ts`)                                                                                                                                                         |
| `client/pages/manufacturing/work-order/record-drawer.tsx`                    | "Ghi sản lượng", "Kiểm chất lượng", the broken machines and whatever else is ours on a work order, joined in one hook (`useWorkOrderParts`, `client/project/dtvina/work-order/`)                                                                                        |
| `client/pages/manufacturing/work-order/view.tsx`                             | a box of the diagram of operations opens no job card and begins no run while the pages of job cards are closed (`dtvPapers`)                                                                                                                                            |
| `server/accounting/asset-adjust-types.ts`                                    | the money of a repair is the information group `cost` (`REPAIR_MONEY`, `server/project/dtvina/machines/money.ts`)                                                                                                                                                       |
| `client/components/catalog-picker.tsx`                                       | the customers and suppliers a closed invoice would list are listed by the slip (`client/project/dtvina/picked-from.ts`)                                                                                                                                                 |
| `client/components/record-page/record-page.tsx`                              | "Thu tiền" and "Trả tiền" beside the main step of an order that owes (`client/project/dtvina/cash/use-money-step.ts`)                                                                                                                                                   |
| `client/pages/purchasing/view/purchase-view.tsx`                             | the step of money of a purchase order counts what was paid on its slips too (`usePaidOnOrder`, `client/project/dtvina/cash/use-money-step.ts`)                                                                                                                          |

The name and the mark also change words or drawing in core files, without a seam: `client/config/app.ts`, `client/service-provider.ts`, `client/locales/{rebrand,vi-VN,en-US,zh-CN}.ts`, `client/layouts/components/{app-brand,sidebar-footer,module-rail}.tsx`, `client/pages/auth/brand-mark.tsx`, `client/components/{brand-bolt-geometry.ts,brand-loading-mark.tsx,brand-logo.tsx}`, `index.html`, `server/plugins.ts`, `server/config/auth.ts`, `server/agents/report-guide.ts`, `config.example.yml`, `deploy/config.example.yml`, `scripts/i18n/english-words.mjs`. In a merge keep this repository's name and drawing and take the rest from the core. `client/service-provider.ts` also asks for the picture of the core's home only under test: the first page here draws none.

## The core's own tests

The core suite assumes a core installation (accounting on, nothing pre-selected). `underTest` (`process.env.VITEST`) makes `activeCeiling()`, `activeSwitchedOn()`, `activeSetupParts()` and `activeIndustries()` empty and skips the masters call, so a merge from the core stays green. Only `tests/**/project-*` read the project's data, and they set `features.disabled` themselves.

Three tests of the core are changed here, each to read the preset `dtvina` beside the others: `tests/client/{theme-contrast,status-palette,tone-palette}.test.ts`. Keep that in a merge, or the colours are no longer checked.

## The CI

`.github/workflows/dtv.yml` runs when a `dtv/**` branch is pushed. **Green does not mean that nothing of the core broke**: it runs about 170 of the 1 093 test files. The free minutes are few: a branch named `dtv/nhanh-*` runs only `typecheck` and `lint`, so push there until both are green, then once to the branch that runs everything.

| Job         | What it runs                                                                                                                                     |
| ----------- | ------------------------------------------------------------------------------------------------------------------------------------------------ |
| `typecheck` | the whole repository, without `tests/`                                                                                                           |
| `lint`      | the files that differ from `DTV_BASE` (the core commit we stand on), each one whole; `packages/**` is left out by the linter's own configuration |
| `sqlite`    | our tests (`project-*`) and the core's tests of the name, the mark, the routes and the menu                                                      |
| `core`      | the core's tests around what we touch: the patterns of `tests/dtv-affected.txt`, in four parts side by side                                      |
| `postgres`  | `project-edition`, every `tests/server/project-dtv-*.test.ts` and `documents-indexes`, on PostgreSQL 17                                          |

Not run: every other test of the core, the performance suites, Playwright, the build. The whole core suite runs once, at the end of each phase. A task that touches another part of the core adds its patterns to `tests/dtv-affected.txt`.

The core brought red tests with it: `tests/dtv-known-failures.json` lists each with its message, its whole difference and the reason. `scripts/dtv-known-failures.mjs` fails a job for any other failure, for a listed test that fails with other words or another difference, for one that no longer fails, for a test that was skipped (a test the core leaves out itself is listed with `"skipped": true` and the reason), for a hook that failed and for a file that gave no result. It only warns when the folder of the application under test could not be deleted (`ENOTEMPTY`, `EBUSY`) after a file whose every test ran and passed. Never add a test we broke to the list; prove a new entry with a run on `dtv/nen-goc`, the core without us. When a difference changes because we changed what the test counts on purpose, such as a page added to the pinned list, take the report of the red run (`report-<job>-<part>`, kept seven days), run the script with `--write`, and read the change with `git diff`: only what was meant may be in it.

- After merging a newer core, move `DTV_BASE` to it and bring the list up to date.
- A server test of ours named `project-dtv-*` runs on PostgreSQL too.
- The tests of PostgreSQL need `max_locks_per_transaction` raised, because each file drops a whole schema at its end. An installation does not.

## Working here

- A comment in core code that names `qt-mold` is history: leave it, so a merge stays clean.
- A new feature key in the core that DT Vina does not use goes into `PROJECT_CEILING` (and its line here); a new `startsOff` key that it does use goes into `PROJECT_SWITCHED_ON`. Say so in the merge commit.
- A general defect of the core: write it in the report to the owner. Do not repair it here, unless it stops DT Vina, because the repair would conflict with the next merge.
- Never give permissions to `authenticated:*` or widen the `member` role to make a screen work.
