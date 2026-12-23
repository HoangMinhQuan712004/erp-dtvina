# Bảng kê thu mua and the buying reports (dot-4, mục 3 and 4; server)

Spec `docs/design/mua-hang-fields/dot-4-tra-hang-va-chi-phi.md` sections 3 and 4; law `storage/ui-workflow/mua-hang/luat-mua-hang.md`.
Brief `storage/ui-workflow/mua-hang/brief-mh4e.md`. No page, menu or settings tab yet: the next session builds the screens on the
APIs below. Linked from [purchasing.md](purchasing.md).

## The sheet is a purchase invoice

- A sheet is a `purchaseInvoice` with `purchaseKind = 'buyingList'` (default `invoice`); the kind never changes after save
  (`PURCHASING_BL_KIND`). Everything is in `server/purchasing/buying-list.ts` (`prepareBuyingList`, called by the `lines` hook of
  `server/accounting/invoice-build.ts` before `fillGoods`) and its refusals `PURCHASING_BL_*` (`errors.ts`, texts
  `docs.errors.<reason>` in three languages): `OFF` (switch `buyingLists` off), `TAX` (tax rows or a tax template), `SELLER`
  (address and identity number), `NAME`, `PLACE`, `FOREIGN` (dong only), `SOURCE` (no order, receipt, return, opening or import),
  `KIND`, `RETURN`, `DENIED`.
- Fields: `sellerName`, `sellerAddress`, `sellerIdNumber`, `sellerPhone`, `buyingPlace` (new catalog `buyingPlace`, name and
  address), `buyerName` (default: who saves), `signerName`, `cashWarning`; line `lineNote`. The seller is a supplier: a known one
  fills the snapshot; a name that matches nobody (an identity number is looked up first) creates an individual supplier in the same
  transaction (code by name with " - N", or the numbering series), and what the sheet typed is written back to the supplier
  (`idNumber`, `address`, `phone`, `buyingPlace`). Both writes go through `deps.audit` (`PurchasingDeps.audit`): a `record.create` or
  `record.update` row of object type `supplier` with `details.source = 'buyingList'`, like any catalog change; a sheet that
  corrects nothing writes none.
- **The identity number is an information group** (`identity`, on `purchaseInvoice.sellerIdNumber` and `supplier.idNumber`): read
  through `documents.get`, so list, record, audit, Excel and print all drop it for a person without the group. A person without
  the group cannot make a sheet either (the number is required): `GET /buyingLists/new` answers `{canCreate, reason, message}`
  (`PURCHASING_BL_IDENTITY`, texts in three languages: "Cần quyền xem số căn cước để lập bảng kê"), `/buyingLists/sellers` carries
  the same, and a save of a new sheet is refused 403 `PURCHASING_BL_IDENTITY` by `prepareBuyingList` (the level comes from
  `PurchasingDeps.identityLevel`, read in the rules' `prepare`, never inside the transaction). Editing a saved sheet is not
  blocked. Routes: `/purchasing/buyingLists` (cursor list),
  `/buyingLists/sellers` (known sellers, times bought, last day), `/buyingLists/:id` (record and `buttons`
  `{shown, enabled, reason, list}` for confirm, cancel, print; cancel is locked by a shared buying cost or a return).
  Confirm, cancel and save are the ordinary `/documents/purchaseInvoice/…` routes.
- Posting is the ordinary invoice posting: `updateStock` and "Trả tiền luôn" are one confirmation, cancel reverses all three. A
  sheet has no VAT, so it is left out of the VAT return and the tax statement (`purchase_kind <> 'buyingList'` in
  `reports/vat-return.ts`, `tax-statement.ts`). `invoice-chain.ts` `checkChain` lets it through with no order or receipt.
- **Cash reminder**: `cash-rule.ts` `sellerDays` sums approved sheets of the same day by supplier or by `seller_id_number` (and
  buying costs); at 5,000,000 or more paid in cash `cashWarning` is stored. It never blocks and never asks `confirmCash`
  (`planCash` skips sheets: there is no VAT to lose, only a reminder about corporate income tax).
- Print: seeds `purchaseInvoice.buyingList.tndn` (02/TNDN, Thông tư 20/2026), `.vt` and `.vt.tt133` (06 - VT by regime), condition
  `purchaseKind = buyingList`; merged form `buyingListMonth` (report target kind `buying`, `server/print/buying-month-data.ts`,
  filters `month` YYYY-MM and optional `place`, right `purchasing.reports` view, more than 100 sheets is a background run,
  `fromRun`). Without `place` it prints one whole form for each place of buying (by name) and, when there are two or more places, the general form of all of them
  (`tt20-2026.txt` lines 254-255; one place alone has nothing to add up, so no general form); with `place` that place's form alone. The template repeats a section: `d.rep.sections[i].*` with
  the rows nested (`...rows[i]`), the first paragraph carries `{d.rep.sections[i].form}` and starts a page, the last paragraph
  `{d.rep.sections[i+1].form}` closes the repetition and is not printed. Data `d.bl.*` (`server/print/buying-list-print.ts`). Files built by
  `scripts/print/build-buying-list-templates.ts`, which writes only its four files and their lines in `shipped-templates.ts`.
- Journal S03a3-DN (TT99) or S03a3-DNN (TT133): `GET /accounting/reports/buyingJournal?from&to&page`
  (`server/accounting/reports/buying-journal.ts`), only sheets and invoices booked on credit (`is_paid` false), pages of 25 lines
  with the totals carried in and out. It lives under `/accounting`, so it is closed with Kế toán off.

## The reports

`GET /api/purchasing/reports/:report`, `openOrders | openRequests | unbilledReceipts | itemHistory | analysis | quotationComparison`
(`server/purchasing/buying-reports.ts`, columns in `buying-report-columns.ts` with `columnsFor(report, filters)`, route
`server/routes/purchasing-buying-reports.ts`). Right `purchasing.reports` view. Answer `{columns, rows, total, capped, totals,
nextCursor}` (`columns` is the heads of the period columns of `analysis` and the six months of `itemHistory`).

- Counting stops at 10,000 (`capped`). Keyset cursor on (date, id) for the ones read straight from a table (`itemHistory` by item
  code); `unbilledReceipts` and `analysis` are folded in memory and paged by position. Never `OFFSET`.
- A record outside the person's view scope is not read (`reportAccess` in `visibility.ts`: a set of ids per type, `true` for all).
  A price column is `null` without the "Giá" group of its document; an invoice has no such group, so the level of receipts decides
  (as on the debts screen), and a total of prices is `null` with it. A line's item, group and supplier columns hold ids, not codes.
- `openOrders` (ERPNext `purchase_order_analysis`): orders `approved` or `active`; closed, cancelled and draft are out (ERPNext
  lists a closed order with nothing pending). Columns order, date, supplier, item, warehouse, required day, days late, ordered,
  received, to receive (stock items only), invoiced, to invoice, open value (money ordered less money invoiced = to-invoice quantity x unit price, as ERPNext). Filters from, to, supplier, item, itemGroup, `warehouse`,
  `onlyLate=true` (word, not a coerced flag).
- `openRequests` (ERPNext `requested_items_to_order_and_receive`, same counting): purpose `purchase` unless `purpose` says another,
  approved or active, not yet received in full, in the stock unit: to order = stock quantity - ordered, to receive = stock quantity -
  received. Filters from, to, item, itemGroup, warehouse, purpose.
- `unbilledReceipts` is built from the same open ledger entries as the payables screen (kind `unbilled`): the open amount of a
  receipt is spread over its lines not yet invoiced or returned (received, returned, invoiced, left) by value, the last line takes the
  remainder to the dong, so the total equals `isProvisional` of the debts. Filters to date, supplier, item, warehouse (applied to the
  rows after the spread).
- `itemHistory` (ERPNext `item_wise_purchase_history`, but over booked invoice lines and receipt lines not yet invoiced rather than
  over orders): one row per item with times bought, last day, last supplier, last price per stock unit (all lines of that day,
  money over stock quantity), change % against the purchase immediately before it (any age; blank when it is the only purchase), the six monthly prices (`series`,
  months in `columns`, the six ending at `to` or today) and the cheapest price another supplier gave in those months (`cheaperSupplier`,
  `cheaperRate`). `detail=true` answers the purchases of the opened item one by one. A price hidden without the price group hides the
  whole price part of a row.
- `analysis` (ERPNext `purchase_analytics` = `Analytics.run`): `docType` purchaseOrder (orders approved, active, completed, closed, by
  transaction day), purchaseReceipt or purchaseInvoice (default; opening invoices out), `measure` value (net money in the company
  currency) or qty (stock quantity; needs no price group), `by` supplier, supplierGroup, item or itemGroup, `period` month, quarter
  or year. A return takes away from what it returns (its lines carry negative amounts). Total of a row, `documents` count.
- Excel: `POST /purchasing/reports/:report/export` queues `@purchaseReports` (`excel/service.ts` `startPurchaseReportExport`,
  `purchasing/buying-reports-export.ts`), re-reading the person's scope when it runs, with the same filters and the period columns.
- Indexes: `202612220110` (status and date of orders, requests, receipts; invoices by date, supplier, kind, seller; line item).
  Migrations `202612220100` (columns, catalog), `…0110`, `…0120` (relations `buyingPlaceRecord`).

## Tests and measures

`tests/server/purchasing-buying-lists.test.ts` (both examples of 3.2 to the dong, Kế toán off, the refusals, cash reminder, VAT
return, identity group and its lock reason, supplier audit rows, print incl. a form for each place), `purchasing-buying-lists-tt133.test.ts`
(TT133 chart, periodic: Nợ 611 / Có 331, 156 untouched, cancel reverses), `purchasing-buying-lists-migrations.test.ts` (journal,
migrations down and up), `purchasing-buying-reports.test.ts` (hand-computed numbers, scope, prices, 401/403, Excel, warehouse, days late,
item history rows, every document type of the analysis, the chain of return, closed, cancelled and draft in each report),
`purchasing-buying-reports-performance.test.ts` and `purchasing-buying-analysis-performance.test.ts` (PostgreSQL only,
`REPORT_TIMINGS_OUT=<file>` keeps the table). Measured 2026-12-18 on PostgreSQL 17: 20,000 lines in each of five documents (2,000
receipts open): a page of 100 rows takes 73 to 219 ms and 9 to 10 statements, `unbilledReceipts` 666 ms and 19 statements, the item
history of one item 608 ms (all 20,000 lines are one item there); 50 suppliers x 500 items x 12 months (24,000 invoice lines): analysis
by supplier 254 ms, by item 399 ms (quarters 415 ms, quantity 410 ms), by item group or supplier group 273 to 300 ms, all 8 to 10
statements; the item history rows of 500 items 504 ms and 10 statements.

## Screens (MH4f)

- Reports: `client/pages/purchasing/reports/` (`model.ts` types, `useReportParams` keeps each person's filters in localStorage per user and report, `useBuyingReport`, `useBuyingExport`, `documentPath`; `list-page.tsx` four list reports, `history-page.tsx`, `analysis-page.tsx`, `journal-page.tsx` S03a3, printed by the server like the stock books: report targets `tt99.s03a3dn` / `tt133.s03a3dnn` (`server/print/buying-journal-data.ts`, template built by `scripts/print/build-buying-journal-templates.ts`, `journal-print.ts` keeps only types and the title), `home-page.tsx`, `routes.ts`). Names of suppliers, items, groups, warehouses come from `GET /purchasing/reports/options/:kind`. A price column is left out when the server sends `null` for every row (no price group). The supplier "Hàng mua" tab shares `ItemHistoryTable` with the price history. Strings: `client/locales/purchasing-reports/`.
- Bảng kê form: kind lives in the head of the generic invoice form (`accounting/invoices/form.tsx`, `listTop`); seller picker, facts, cash warning and lock note in `purchasing/invoice/buying-list.tsx`; hooks in `buying-list-model.ts` (`useBuyingListLock` reads `buyingLists/new` and returns `{locked, reason}`: the screen words the reason from its code with `docs.errors.<CODE>`, never the server text; `useCashWarning` reads `buyingLists/:id`, which also sends `cashDetail` (seller, day total, other sheets with number and sum, costs), the record API does not carry it). The cash warning is a strip above the lines (`CashWarning`) with the button "Trả qua ngân hàng" that sets `paymentSource` to the first bank account; the money block of a sheet (`PurchaseMoney buyingList`, and the record view) shows one figure "Trả người bán". The "Người" group (buyerName, signerName, remarks) follows Thanh toán. The strip carries `data-ui-audit-skip`: the approved mock repeats the sheet's sum in the sentence. The place catalog `buyingPlace` has its own screen (`/purchasing/buying-places`, registered in `catalogs/modules.ts`) and hides with the feature switch (`typesNeeding` in the manifest). `create.tsx` shuts its head button with the same lock. `problemsOf` skips the required supplier when a seller name is typed. The list tab uses `op: 'eq'` on `purchaseKind`. Merged 02/TNDN: `buying-month-print.tsx` (report `buyingListMonth`).
- A role sees the report pages only with the admin item `purchasing.reports` (view); a test role made without it gets "Không có quyền truy cập".
- Tests of the screens: `tests/client/purchasing-buying-list-screen.test.tsx` (cash strip names seller, day total, link, bank button; lock note by code), `purchasing-reports.test.tsx`, `tests/server/buying-journal-print.test.ts`. The item history leaves out opening invoices (`is_opening`) and rows with no item.
- Record head (MH4f, third round): a document whose process offers no send or withdraw step draws no main button, so on a phone "…" goes beside the close button instead of a row of its own (`record-page.tsx`: the process's `transitions` decide, not the mere presence of `ApprovalSubmitActions`; the invoice drawer's `stateActions` returns `null` when it has no button). In the full edition the record view of a bảng kê has ONE "Người" group (the short edition's people block: [short-form.md](short-form.md#people)): buyer and signer first ("Chưa có" when empty), then creator, last editor, owner; they come in through `peopleLead` of `RecordPage` → `lead` of `RecordPeopleGroup`, never a second group. The form keeps its own "Người" group. One figure "Trả người bán". The role editor names the `purchasing.reports` item "Báo cáo mua hàng và công nợ phải trả" (`client/locales/purchasing/*`); it is granted to no role by default.

- Last price (MH4g): `itemHistory` takes "Giá lần cuối" from the unit price of the last purchase line (invoice or not-yet-invoiced receipt line, order by creation time, then number), per stock unit with its name ("295.000 / yến"), never money divided by quantity of the day; the monthly series stays an average.
