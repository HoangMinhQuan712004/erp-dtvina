# Mua hàng without Kế toán

Design: `docs/design/mua-hang.md`, `docs/design/mua-hang-fields/`. The switching itself: [features.md](features.md).
Bảng kê thu mua and the buying reports: [purchasing-buying-list.md](purchasing-buying-list.md). The layouts of entry and
view screens in this file (head band, side column, optional rows, head print button, line cards) are the full edition's.
With `fullEntry` off those screens follow [short-form.md](short-form.md); figures, permissions, rules and commands hold
in both.

- Mua hàng needs no other part. The money types (payment entry and request, terms, mode of payment, banks, purchase and item
  tax templates, currencies) are shared with Kế toán (`MONEY_TYPES` in `server/features/manifest.ts`). A type that needs
  Kho too goes in `typesNeeding`.
- `/api/accounting/*` is closed with Kế toán off. What Mua hàng needs of it lives under `/api/purchasing/…`
  (`server/routes/purchasing.ts`, the advances and hold pair in `payments.ts`): same service, supplier only, its own check
  (`purchasing.reports`, `.reconciliation`, `.settings`, or the document type), no account or cost centre in the answer.
- A route that must write a Kế toán document for the person (unreconcile, the debit note of a return) does it inside
  `asSystemWrite` (`server/documents/system-write.ts`), after its own checks, naming only those types.
- Nobody picks an account: rules fill it (`booksSwitch`, `server/features/books.ts`). A new field that names a ledger
  account or cost centre goes in `accounting.hiddenFields`; a draft a server route builds is stripped with
  `withoutHidden` before it is written back through `DocumentService`.
- A refusal naming the books reaches the person as `PURCHASING_SETUP_INCOMPLETE` (`features/book-refusals.ts`); the real
  one is in the log (`purchasing` logger). Read it first when that reason appears.
- With Kế toán off: a payment entry is supplier money only (`PURCHASING_PAYMENT_KIND`); "Balance must be" is not checked,
  because cash and capital are never entered then.
- Client: a screen of Mua hàng never calls `accounting/ledger`, `dimensions`, `options`, `company` or `settings` while
  Kế toán is off, and offers no button that leads to an `/accounting/…` page.
- Units: an item's `purchaseUom` is hidden with Mua hàng off. A buying line picks its unit with `ItemUnitSelect` and converts
  with `server/catalogs/uom.ts`; see [stock.md](stock.md).

## Đơn mua hàng and Phiếu nhận hàng

Spec `docs/design/mua-hang-fields/dot-1-don-va-nhan.md` (the coordinator's decisions at its end win). Code in
`server/purchasing/`, registered by `server/providers/purchasing-documents.ts`.

- Both are ordinary registry types: `/api/documents/purchaseOrder|purchaseReceipt/…`. A receipt from orders is a normal
  create with `sources` and, per line, `source`. Other commands are in `server/routes/purchasing-orders.ts`: `updateItems`,
  `returnToSupplier`, `returns`, `pendingReceipts`, `itemFacts`.
- "Đặt hàng trước khi nhận" is the switch `purchaseOrdering`; the order type closes through `typesNeeding`, so a receipt
  still works alone. The receipt also needs Kho.
- Rejected goods and a surplus held for the supplier never enter the stock ledger or the books (`ledgerQty`). Surplus
  `unknown` goes to 3381 and only with Kế toán on.
- "Đã nhận" and "Đã lập hoá đơn" are weighted by money (`progress.ts`); service lines are not received.
- Approving a receipt locks its orders (`lockEntries` on the order keys) before it reads what is still open. Anything new
  that changes an order's received or invoiced quantity takes the same lock first.
- The receipt's payable lines carry the supplier and, for a foreign order, the currency and rate as transaction currency.
  `rewriteStockGl` keeps them when a value is restated. A payable account in another currency is ngoai-te.md's work.
- For the invoice (đợt 2): `invoicedQty` on the order line and the receipt line, `purchaseInvoice(Item)` on the receipt line,
  `paymentLedgerEntries.isProvisional` on what a receipt owes.

### Screens (`client/pages/purchasing/`, mocks `docs/design/mockups/mua-hang/`)

- Full edition: one field frame per type (`order/fields.tsx`, `receipt/fields.tsx`) for add, draft and read, inside `DocumentFrame`.
  `noSide` drops the 20rem column when a draft receipt shows no money.
- A line on a phone is the name in the card head and the rest in `DocLines` `cardBody`. A field few orders fill is an
  `OptionalRow` (`optional-row.tsx`): label left, dashed hint until pressed.
- Full edition: `RecordPage` `stateActionsLast`, `headerPrintLabel` and `fillActionsOnPhone` are off by default; only these screens use them.
- `useDrawerHeadControls` must run in a component rendered inside `RouteDrawer` (`create-drawer.tsx`, `CreateHead`):
  calling it in the component that renders the drawer loops ("Maximum update depth exceeded").
- A quantity input in a line is `w-0 min-w-full`: its intrinsic width would widen the column and squeeze the item's name.
- Figures the screen needs beyond the record: `GET /purchasing/receipts/rules` (over-receipt allowance and role),
  `GET /purchasing/receipts/:id/ledger` (the "Sổ kho" tab). The primary step of a record is `takeStep` of `RecordPage`.
- "Lập hoá đơn" on an order or receipt opens the new purchase invoice with `?order=` or `?receipt=id,id`.
- The purchase invoice screen is the accounting invoice screen (`pages/accounting/invoices/`); what is Mua hàng's
  own is in `pages/purchasing/invoice/`: `goods-model.ts` (the `invoices/:id/goods` read and the line columns),
  `goods.tsx` (the questions above the lines), `sources.tsx` with `source-lines.ts`, `pay-now.tsx` with
  `pay-sources.ts` (`paymentSource`; "Trả tiền" opens `/purchasing/payments/new?invoice=`), `links.tsx` (the type has no source chain), `list-marks.tsx`.
- Full edition: the purchase form is one layout for new, draft and approved: head band (direct: supplier, bill number and date,
  `updateStock`, warehouse; from an order or receipt: `source-facts.tsx` then the dates), money and accounting in the
  side column (`side-groups.tsx`), every other field an `OptionalRow` of "Khác" (`side-optional.tsx`), no folds. A
  field added to the invoice needs a place in one of these. With Kế toán off no word or account of it is drawn.
- Shared pieces these screens brought: `DocumentFrame` `afterAside`, `DocLines` `addExtra`, a quick tab's `count`
  (`list-toolbar`, counts from `invoice/tab-counts.ts`), `ScreenConfig` `listOnly`/`listWithout` (Mua hàng's payment
  requests show paying out only).
- A list column whose longest badge is not in the first rows declares `wrap` with a `minWidth` that holds it.
- Source rows are taken with the engine's `commit`, never `change`: a changed item code would replace the price.
- A new purchase with no source starts with `updateStock` on (with or without a default warehouse), so stock never
  goes on the way by accident. Rows holding only what a new row starts with are dropped on create.
- Cash from 5 million on an invoice paid at once is confirmed on the draft (`cashConfirmed`, switch in the warning):
  approval refuses it otherwise, and an approver cannot set it.
- A payment request of a purchase invoice uses the accounting screens mounted again under `/purchasing/payment-requests`
  (API `purchasing/paymentRequests/*`, no `referenceDoctype`). `POST purchasing/pay` names the approved requests on the
  payment's rows (`purchasing/request-refs.ts`), which is what marks them paid.
- A settings field kept in another table says `storedIn` (`server/settings/erp-settings.ts`): the duplicate supplier invoice
  check is the Accounts Settings column, shown on both pages.

## Hoá đơn mua nối chuỗi and hàng đi đường

Spec `docs/design/mua-hang-fields/dot-2-hoa-don-va-tra-tien.md` (the coordinator's decisions at its end win). Code:
`server/purchasing/invoice-chain.ts` (save), `capture.ts` (approval), `invoice-goods.ts` (entries), `invoiced.ts`,
`transit.ts`, `arrival.ts`; hooked in by `server/providers/purchasing-documents.ts`; routes
`server/routes/purchasing-invoices.ts`.

- The general ledger and the payment ledger may differ: a `PostingLine` with `only: 'gl'` or `'subledger'`. Never balance
  a voucher or rebuild a ledger without honouring it (`glEntries.outsideSubledger`, `paymentLedgerEntries.outsideGl`).
- An invoice row that names a receipt row enters only the price difference; the receipt's debt moves to the invoice in the
  payment ledger. `updateStock` (default on for a stock item bought directly) receives with the invoice; the two never
  combine on one row.
- An invoice with no receipt and no `updateStock` posts nothing: the debt is in the payment ledger alone until the goods
  come (a receipt with `purchaseInvoiceItem`, which posts the general ledger alone) or the month ends (151).
- Every part of an amount (a receipt, a month end, what goes back) is worked out from what is **left** of the invoice row
  (`nextPart`, `arrivedSoFar`), never rounded on its own: parts rounded one by one leave a đồng on 151, 133 and 331.
  `tests/server/purchasing-invoice-parts.test.ts` holds it.
- `captureGoods` locks the orders and receipts before it reads what is left to invoice; keep new checks after the lock.
- Goods on their way are a machine record (`goodsInTransitEntries`, number `HDD-…`), not a document type: its entries sit
  on the invoice's voucher with `voucherDetailNo` `hdd:<entry>`. The job `erp2.purchasing/goodsInTransit` runs daily;
  approving an invoice or receipt of a past month enters or takes back at once. Lock the invoice (`lockEntries`) first.
- `supplierAdjusts` enters the whole tax; the adjusting invoice (`isSupplierAdjustment`) takes it back and nothing else.
- Returns of invoices that joined goods are refused (`PURCHASING_PI_RETURN_LATER`) until đợt 4.
- Company `vatMethod` `direct`: input VAT is part of the goods or the cost, 133 has no entry.
- Opening supplier debt with Kế toán off: `POST /api/purchasing/openingDebts` (`purchasing.settings` update).
- Mẫu số 03 - VT is a second template of the goods receipt (`scripts/print/build-stock-templates.ts`).
- Goods an invoice waits for (`awaitingQty`, 2026-12-19, after the trial run of a new company): an invoice made from an order
  stays allowed when the order line already received goods, as in ERPNext (`make_purchase_invoice`; the invoice row carries
  `po_detail` only, and `update_billed_amount_based_on_po` / `get_billed_amount_against_po` spread its amount over the order
  line's receipts in posting-date order). Here `spreadOverReceipts` (`server/purchasing/order-receipts.ts`, called by `fillGoods`
  in `invoice-chain.ts` when the draft is saved) splits such an order-only row FIFO over the approved receipts of the line: each
  piece gets `purchaseReceipt` and `purchaseReceiptItem` (so it is matched, not on its way), and the rest stays an order-only row
  that waits. No second receipt and no 151 for received goods. `stillWaitable` (`order-waits.ts`) caps what an approved row shows
  as on its way at what the order line has left; it feeds "Nhận hàng" (`createArrivalReceipt`).
- Goods billed before they come, then received from the order (2026-12-19; TT200/TT99 and TT133 account 151): the month end enters
  Nợ 151 / Có 331 (`createTransit`, in the invoice row's quantity: the stored `awaitingQty`, never a share). A receipt made
  straight from the order is joined to the invoice when it is saved and again before it is approved (`spreadOverInvoiceWaits`,
  `server/purchasing/order-arrivals.ts`; `joinWaitsBeforeApproval` / `joinWaitsBeforeFlowApproval`): each row of the order alone
  is split, oldest invoice first, into rows that name the invoice row for what it still waits for (rows with a rejected or surplus
  quantity are left alone). Those rows follow the receipt-from-invoice rules of `arrival.ts`: valued at the invoice's price,
  Nợ 156 / Có 151 for what was on 151 (`consumeTransit`), no second Có 331 or Stock Received But Not Billed, `awaitingQty` comes
  down by exactly the quantity. Cancelling the receipt gives the goods back to 151 and to `awaitingQty`. Returning goods that came
  this way goes through the invoice return (`givesGoodsBack` also reads the receipts that name the invoice's rows, since nothing
  waits any more). Tests: `purchasing-transit-arrival-tt99|tt133.test.ts` (cases in `purchasing-transit-cases.ts`).
- Money paid ahead (2026-12-18): `allocateAdvancesAutomatically` was applied only when the draft was saved, so a payment made
  between the draft and the approval stayed unallocated. `takeAdvancesBeforeApproval` (`server/purchasing/invoice-advances.ts`,
  `useBeforeApproval` in `purchasing-documents.ts`) re-saves the draft first, as ERPNext `validate` runs `set_advances` again on
  submit (`allocate_advances_automatically`). An invoice that goes through an approval flow gets the same at the last approval:
  `ApprovalService` calls `beforeApproved` → `DocumentService.runBeforeFlowApproval` → `takeAdvancesBeforeFlowApproval`
  (`useBeforeFlowApproval`; the status is set to `returned` for the re-save inside the same transaction and put back). A payment
  made after the invoice is approved stays an advance (shown as prepaid in the supplier debts, as in ERPNext `get_advance_entries`).

## Trả tiền, công nợ phải trả, nhà cung cấp, trang chủ (server)

- `routes/purchasing-pay.ts` (`pay/open`, `pay/preview`, `pay`, `payments`) and `routes/purchasing-debts.ts` (`payables`,
  `suppliers/:id/overview|items`, `home`). The screens compute nothing. A payment is a `paymentEntry` written and
  approved in one transaction under the caller's own rights and `Idempotency-Key`.
- `paymentSource` (`cash` or a bank account id) decides the accounts; `purchaseDiscount` is written as a deduction on
  `companies.purchaseDiscountAccount` (515). Do not use `defaultDiscountAccount` (635, discounts given).
- What was paid ahead against an order is offered to the invoice of that order (`advanceEntries` with `orders`,
  `referenceRow` = the payment's reference row); allocating it moves that row and reads `advancePaid` again.
- Payables come from the payment ledger (`purchasing/payables.ts`): `isProvisional` or a receipt is "chưa có hoá đơn",
  a negative balance is "đã trả trước". Only the vouchers `payable_open_items` marks open are summed; every writer of the
  payment ledger moves that table (`insertPle`, `releaseOpenItems` in `accounting/ledger-sql.ts`; see performance.md).
  `payables/export` is the Excel task `@payables` (two sheets), under the scope of the person when it runs.
- `payments/:id` is the screen `tra-tien.html` (`nhap` and `kt`); `ledger` is null with Kế toán off.
- A buyer reads an account's name through `GET /api/purchasing/accounts/:id`, never `documents/account/records`.
- **Cash from 5 million** (case table at the end of `docs/design/mua-hang-fields/dot-2-hoa-don-va-tra-tien.md`):
  `purchasing/cash-rule.ts` works out what is lost, `cash-loss.ts` writes and takes back the entries, `cash-hooks.ts` runs
  them after post and cancel of payments, invoices and receipts and after allocation (`useAllocationListener`). Paying asks
  `confirmCash` (`cashConfirmed` on an invoice paid at once): `PURCHASING_PAY_CASH_CONFIRM`. The VAT return takes
  `purchaseCashLosses.lostVat` off the deductible tax of the period. A receipt has no paying-at-once of its own: money paid
  ahead on the order counts when the invoice takes it.
- **Not built**: deducting again after later bank proof, the reduction at the contract's due date with nothing paid, cash
  paid by a manual journal entry.

### Screens of paying, debts, supplier and home (`client/pages/purchasing/`)

- `pay/` is the voucher (add drawer, draft, read), `payables/page.tsx`, `opening-debts.tsx` (the accounting tool's table with
  `purchasing`, parts of 49), `home.tsx` (the module home), `supplier/` (tabs, head and side of the supplier's catalog page,
  registered in `catalogs/parts.ts`). Any "Trả tiền" is a link: `/purchasing/payments/new?supplier=`, `?invoice=`, `?order=`
  (`?amend=` for Sửa đổi). "Lập đơn mua" of a supplier is `/purchasing/purchase-orders/new?supplier=`.
- A draft is written again by `POST purchasing/pay` with `id` and `draft: true`; over the cash limit, submitting saves with
  `confirmCash` first (`SubmitGate.warningLabel`).
- A new header field of `paymentEntry` also needs a place in `accounting/payments/placement.ts` and `HEAD_SURFACE`.
- With Kế toán off the server sends no entry, account or "chưa vào sổ" figure (`ledger`, `notInBooks` are null) and the
  screens draw none. A new field of the books on these reads follows the same rule.
- Opening debts is a child page of the payables (`/purchasing/payables/opening-debts`), reached from its "…"; the VAT
  method asked at set-up is changed on System settings, Công ty.
- A supplier's name in a payables column wraps to two lines before it is cut (ui-audit rule 22); columns leave by
  `autoHide` on a tablet instead of cutting a figure.

## Yêu cầu vật tư và đặt lại khi sắp hết (dot-3, mục 1, 2, 9)

- Type `materialRequest` (`server/purchasing/request-types.ts`, rules `request.ts`), registered by
  `providers/purchasing-requests.ts`, before the stock provider: `purchaseOrder` and `stockEntry` list it in `sources`.
  Order and entry lines name it in `materialRequest`, `materialRequestItem`; a line with no `docLinks` row from that
  request is unlinked after save ("Nhân bản"). `purchaseOrderItems.supplierQuotation*` are columns for MH3b.
- Figures are never added or subtracted: `request-links.ts refreshRequests` locks the requests (`lockEntries`), reads
  again what confirmed documents took and settles. Anything that changes what an order line ordered or received calls
  `refreshRequestsOfOrders` (order steps, "Sửa đơn", receipt, invoice with `updateStock`); đợt 4 returns that write
  received quantities must call it too. A stock entry step calls `entryRequestStep`.
- A purchase order's `receivedQty` holds the approved receipts and the approved invoices with `updateStock`
  (`receipt.ts writeReceived`, called by the receipt steps and by `invoiced.ts writeInvoiced`, both under the order's
  lock). Nothing else adds invoice goods on top. Such an invoice may receive no more than the order still waits for,
  with `overReceiptAllowance`; a person holding `overReceiptRole` saving it marks the excess `surplusHandling: buy`
  (`invoice-chain.ts markSurplus`), as on a receipt.
- Screens compute nothing: `request-view.ts` (`GET /api/purchasing/requests`, `/:id`) gives stage, percents, per line
  quantities in the line unit, and each button's shown/enabled/reason/count. "Đã đặt" is the average of the lines'
  ratios. Submit, close, reopen and cancel use the document routes.
- Reorder (`reorder.ts`, `projected.ts`, job `reorder` every minute): `items.itemReorders`, `items.leadTimeDays`,
  `stockSettings.autoReorder/reorderTime/reorderNotifyRole`. `materialRequests.reorderKey` unique
  `{day}|{purpose}|{warehouse}|{first item}` is what stops doubles; `stockSettings.reorderRunDay` only saves work. Projected stock is
  one union statement; keep it so (5 000 items). Machine requests are made by actor `system` and sent for approval at
  once; a refused send leaves a draft, which still counts. Messages: `reorder-notify.ts` through the notice outbox
  (source `reorder`), `reorderNotifiedAt` marks what was told.
- Max level (owner 2026-12-22, `itemReorders.maxLevel`): a row with a max asks `max − projected` when projected is at
  or under the min, rounded to units as before; a row without one keeps the old rule. One function for the job and the
  item screen: `server/purchasing/reorder-need.ts`. A set min needs a max or a `reorderQty`, max > min
  (`PURCHASING_REORDER_MAX`). The short forms save `reorderQty = max − min` on a max row (`reorder-values.ts`).
- Switch: item `materialRequests` (under Mua hàng). Off: routes, type, job and the link and reorder fields go; orders,
  receipts and entries work, and an approval is no longer checked against a request. Kho off: purpose purchase only,
  nothing is reordered.
- The reorder messages are written by the server: their words (`purchasingDocs.reorderNotices`, `reorderTemplates`)
  are read into `server/locales` from the client's `purchasing-documents` files, or they arrive as keys.
- The key ends with the first item of the request. A request takes only items no machine request of that day, purpose
  and warehouse asks yet (read under a lock on the stock settings), so a run that died is finished the same day.
- Tests: `tests/server/purchasing-requests*.test.ts`, `purchasing-reorder.test.ts` (waits for the real job, ~90 s),
  `purchasing-reorder-postgres.test.ts` (two processes, 5 000 items; does nothing on SQLite).

### Screens of requests (`client/pages/purchasing/request/`)

- List, draft form (`fields.tsx`), the view after draft (`progress.tsx`, every figure from `request-view.ts`), record
  drawer with "Lập N đơn mua" / "Lập phiếu chuyển|xuất"; the button sends only lines that have a supplier.
- "Lấy từ yêu cầu vật tư" (`take.tsx`) is on a new and on a saved draft order. A new order links by `sources`; a saved
  draft by `purchasing/request-chain.ts` in the order's `afterUpdate`, without which submit clears the lines' request.
- The reorder notice opens `/purchasing/material-requests` (`reorder-notify.ts`).
- A step of a request (confirm, stop, close) leaves `updatedAt` as it was: the drawer re-reads the view on the status
  too. Keying a re-read on `updatedAt` alone hides the new buttons until the page is opened again.
- After `features/manifest.ts` gains a key, restart the dev server before trying the switch in a browser: the client
  may keep the old list of keys.
- "Còn phải đặt" (list tab, home attention) counts purchase requests only; a transfer or issue has no order to place.
- "Hoàn thành" of a request is worded by purpose: the type's `completedBy` (`documents/registry.ts`) feeds the print
  label and `excel.completed.<type>.<value>` (server locales). The list filter calls the state "Đã đủ" for all three purposes.
- A transfer shows the bar "Đã tới kho nhận" only when its stock entry went by way of the in-transit warehouse
  (`viaTransit`). The entry the request makes is one-step; choosing the in-transit type also needs each line's
  receiving warehouse changed to the in-transit one. Changing a stock entry's head warehouse in the form moves the
  rows that still hold the old one (`carryHeadWarehouse`); a row with its own warehouse keeps it.
- A time of day is typed in `#components/time-input`, never the browser's time control (it shows AM/PM).
- The record head's phone action row fills only a main action; the "⋯" button stays a 44px square. A screen with
  several next steps gives them to `RecordPage` as `stateSteps` (least to most important, the last is the main
  button): on a phone with `fillActionsOnPhone` only the last two are drawn, the rest and the "In" button
  (`headerPrintLabel`) go into "⋯", so the head is one row (orders, returns).
- A supplier picker in a line table is `bare` once chosen (the name wraps whole, never cut); ui-audit's
  `controlHeights` leaves a `[data-bare]` picker in a table cell alone. An empty one keeps its frame.
- A card of a `collapse` table with `cardTitle: true` (`LinesSpec`) is headed by its first cell's name (a reorder
  level by its warehouse) and does not repeat that cell.
- Standard print: `materialRequest` in `scripts/print/build-document-templates.ts`. That script rewrites every standard
  template; keep only what you changed.

## Hỏi giá, Báo giá nhà cung cấp, So sánh báo giá (dot-3, mục 3 to 6)

- Code: `server/purchasing/quote-*.ts` (types, rules, links, progress, commands, view), `comparison.ts`,
  `rfq-send.ts`, `rfq-mail.ts`, `server/routes/purchasing-quotes.ts`, `server/providers/purchasing-quotes.ts`.
  Screens compute nothing: views return every figure, stage, button and lock reason.
- Yêu cầu báo giá and Báo giá are joined by the field `requestForQuotation`, not by a document chain. So a request
  stays "approved" at 100 %. Purchase order lines carry `supplierQuotation` and `supplierQuotationItem`.
- Lock order when ordering from a comparison: supplier quotations, then the request for quotation, then material
  requests. Lock first, then read: two people ordering at once get one order.
- "Hết hạn" is derived from `validThrough` at read time; nothing writes it.
- One PDF per supplier. `SENT_FIELDS` and `SENT_LINE_FIELDS` in `rfq-send.ts` are an allow list: a new field does not
  reach a supplier by itself. `d.vendor.*` tags are `RFQ_SUPPLIER_TAGS` (`server/print/tags.ts`).
- Sending takes an `Idempotency-Key`; the mail scenario `erp2.purchasing.rfq` is not a personal notification setting.
- Print template: `scripts/print/build-rfq-template.ts` writes the docx and `server/print/rfq-template.ts`.
- Feature key `quotations` (under `purchasing`). Off: orders and material requests work without the link fields.
- Lists sort by `-createdAt`: a nullable `transactionDate` sorts with `CASE WHEN ... IS NULL`, which no index serves.
- Migrations `202612190200` to `202612190220`. Tests: `tests/server/purchasing-quotes*.test.ts`; on PostgreSQL the
  database test also covers two people ordering at once and a list of 50,000 quotations (under 300 ms).

### Ordering from one quotation

`GET quotations/:id` answers `actions.createOrders` (locks `notApproved`, `expired`, `noPermission`, `noPrice`,
`nothingLeft`, and `needsWarehouse`); `POST quotations/:id/createOrders` (Idempotency-Key, body `{ warehouse? }`) makes
the draft with the comparison's order builder, also for a quotation with no request. What is left is counted per
quotation line (orders not cancelled, drafts included), as ERPNext does: goods ordered from another supplier's
quotation are not taken off.

### Screens of quotes (`client/pages/purchasing/quote/`, mock `mua-hang/so-sanh.html`)

- One menu item "Hỏi và so sánh giá" over two tabs (`PAGE_TABS` key `quotes`): `purchasingRfqs`,
  `purchasingQuotations`. So sánh is a child page of a request (`rfqs/:id/comparison`); its step in the home's process
  card opens the list of requests, the one page a lane names twice.
- The comparison adds up nothing itself: a choice is sent to `POST rfqs/:id/comparison` and the button waits for the
  answer. "Mua hết của một nhà" shows whenever a supplier quoted everything (decision 9.4, no threshold).
- Enter in a quotation's price goes to the price of the next line: `NumberCell column='rate'`.
- `record-hooks.ts` holds the draft both drawers save and confirm.
- Test: `tests/client/purchasing-comparison.test.tsx`.

## Trả hàng cho nhà cung cấp (dot-4, mục 1 and 8; server)

A return is a goods receipt or a purchase invoice with `isReturn` and `returnAgainst`. Switch `purchaseReturns` (under
`purchasing`). Code: `server/purchasing/returns.ts` (shared figures), `receipt-return.ts`, `invoice-return.ts`,
`return-cancel.ts`, `return-orders.ts`, `return-views.ts`, `server/routes/purchasing-returns.ts`.

- Quantities and money are negative. What can still be returned is read after locking the source, its orders and
  receipts. The last return takes what is left (quantities, shares, tax, and the rounding of the invoice's total and of
  another currency), so a document returned in full owes nothing.
- A line billed by an invoice is returned from the invoice. A surplus of unknown cause goes back first (3381).
- Stock leaves at the value the goods of the source line have now (invoice price changes and the tax a cash payment made
  a cost included), forced with `outgoingRate`; the gap to the price is 632. Moving Average takes no more than the value
  there is. Periodic company: only the reverse of the purchase.
- Who issues the invoice (`adjustmentBy`): `supplier` credits 1331 when the adjustment invoice is entered
  (`adjustmentReceivedDate`, the period of the VAT return); `buyer` credits 33311 and is a sale of the company in the VAT
  return and in the list by rate. This reads TT91 Điều 10 khoản 5.c.1 (no official letter says it): say so in the user
  guide and check it against the filed return.
- `returnBooking` keeps every figure of the entries: a rebuild reads it, never the source again.
- The debt comes off the source invoice first (`offsetAmount`); the rest is money the supplier owes on the return
  itself: offered as `credits` in `purchasing/pay`, or received back with `purchasing/returns/:id/refund`.
- The screens call `GET purchasing/returns/source`, `POST .../preview`, `GET .../:type/:id` (buttons with lock reasons),
  `POST .../:id/adjustment`, `.../:id/refund`. The adjustment path is not under `purchasing/invoices/:id`, which already
  drafts the supplier's adjusting invoice for goods that are short.
- Returning and cancelling what is returned at the same moment can end as a PostgreSQL deadlock of the document locks:
  `DocumentService.transition` runs that step again (`againAfterDeadlock`, twice at most), so one passes and the other reads
  its rule's refusal. A step's hooks must therefore write only through the transaction they are given.
- Every voucher stamps `postingTime` in Vietnam's hour (`timeNow` of `server/stock/voucher-common.ts`); invoices made before
  2026-12-18 hold UTC, so `returnTime` still puts a return after the rows it returns.
- Migrations `202612200100`, `202612200110`. Tests: `tests/server/purchasing-returns*.test.ts`
  (`-postgres` runs only on PostgreSQL).

### Screens of returns (`client/pages/purchasing/return/`, mock `mua-hang/tra-hang.html`)

- One list and one record page for both types: `/purchasing/returns`, `/returns/new?returnType&returnOf`,
  `/returns/:type/:id`. The receipt and invoice drawers redirect a goods return (`isGoodsReturn`) here; an accounting credit
  note (no `returnAgainstItem`) stays on the invoice screen.
- `GET purchasing/returns` (and `POST .../export`) is the list; `of=<id>` gives the returns of one receipt or invoice, or of
  goods bought on one order. A return is not a document link, so "Chứng từ" asks for it (`useReturnsOf`, links-tab.tsx) and
  adds it to the tab's count.
- A step of the approval process reads the record again but announces no data change: the return page reloads its view when
  the record's status changes.
- Line table, full edition: a `text` column is at least 11rem, which pushes the last column out of the drawer at 1440, so "Lý do" is a
  `rate` column on the form and sits under the item name on the view.
- Pay screen: `credits` (what the supplier owes on returns) are taken off the amount; the payables and supplier pages show
  the returned part of what is owed (`returned`).
- Print: four templates of the 02-VT "Phiếu xuất kho" (`purchaseReceipt.return[.tt133]`, `purchaseInvoice.return[.tt133]`,
  files `phieu-xuat-tra-hang-02-vt[-133].docx`, picked by `isReturn`=`true` and the company's regime). The text is the
  02-VT already checked line by line; only two tags differ (`vt.receiver`, `vt.receiverPlace`). Nợ/Có are blank when
  Kế toán is off. Generate only these files (`pnpm exec tsx scripts/print/build-stock-templates.ts <file names>`): with no
  names the tool rewrites every template. `seedNow` skips a seed whose file is missing, and `print-seeds.test.ts` checks
  every seed names a shipped file.
- "Nợ lại" (tab, list `?tab=owed`, home row "Người bán còn nợ lại"): a return the supplier still owes money on is read from
  the payment ledger (`owedReturns`, `debtFigures(...).amount < 0`), never from `outstanding_amount`, which is wrong for a
  return netted against its source invoice. The home row (`supplierOwes`, amber) counts suppliers, sums the base amounts and
  opens the list on that tab; hidden from someone who sees no prices.
- Phone: the create drawer's head holds only the title and close; "Lưu nháp" and "Xác nhận" (or "Gửi duyệt" when the
  type has an approval flow, `source.submitLabel`) are in the bottom bar. `DocBar` takes an optional `send` (a second main
  button, `data-slot='doc-bar-send'`) for that. The head tile of a create drawer takes the tone it is given (`IconTile`);
  `HeadTile` always uses the subsystem's tone.
- Someone who sees no prices has no "Bút toán" tab on a return, and `GET accounting/ledger/entries/:type/:id` refuses a
  purchase receipt or invoice whose total is hidden (`PERMISSION_DENIED`). No "In" either: printing needs `erp.print`.
- Ctrl+K: a search hit of a receipt or invoice flagged `isReturn` carries `supplierReturn`; the palette names it "Trả hàng
  nhà cung cấp" and opens `/purchasing/returns/:type/:id`.
- "Đóng đơn mua" announces the receipt, invoice and order scopes, so the return page drops the button at once.

## Phân bổ chi phí mua and chi phí gõ trên phiếu nhận (dot-4, mục 2 and 8; server)

- Type `landedCostVoucher` (`purchasing/landed-types.ts`), feature item `landedCosts` (needs Mua hàng and Kho). Import duty
  is never entered here: it stays on the import invoice, and `remindersOf` says which one.
- `computeLanded` (`landed-compute.ts`) is the one computation: save, preview, checks and confirmation read it. It
  returns `problems`; only `PURCHASING_LC_PAYEE` and `PURCHASING_LC_PAY_DENIED` refuse a save.
- Confirming (`posting.useStepHandler`) locks `docKey` of every source and claimed invoice, reads again, calls
  `spreadValueChange`, stores the debit side in `booking`, then posts. A rebuild reads `booking` and never spreads again.
- The split goes to the dong with the rounding on the largest basis (`landed-split.ts`). Quantity split counts in the
  first stock unit every line can be counted in, by the item's own `itemUoms` factor or the common table
  (`same-unit.ts`); only when there is none is it refused.
- A receipt's typed charges (`purchaseReceiptCharges`, `receipt-charges.ts`) enter `incomingRate`; `landedCharge` and
  `chargeShares` are price fields. The stock composer credits each charge account per receipt line, and
  `receiptChargeLines` gives the charge its own party or slip number without changing account or line sums, so a repost
  finds the same entries.
- A charge still owed is its own debt: against `buyingCharge` (receipt) or `landedCostVoucher`
  (`accounting/charge-debts.ts`). It is not the goods' provisional debt. Payment entry, pay screen, reconciliation,
  unreconcile, payables and the reports read both. It has no registry row: lock `debtKey(type, id)`, which is the
  voucher's. Cancelling the voucher lets its payments go or refuses (`charge-release.ts`,
  `unlinkPaymentOnCancellationOfInvoice`). A new list of debt types must include both (`CHARGE_DEBT_TYPES`).
- Its due date is by the payment terms an invoice of the paid supplier would take (supplier, else supplier group, else
  company; same readers as `invoice-rules.ts`), counted from the posting date, else the posting date (`charge-due.ts`;
  kept on the charge line as `dueDate`, so a repost does not move it).
- **Not supported** for these debts: payment requests and the journal entry's write-off. Both work from a fixed list of
  voucher types that have their own record page and print; taking these debts in would be a new flow, which the owner of
  the task decided not to add. Pay them with a payment entry or the pay screen.
- A paid slip posts under the voucher's id with its own number: reports name these vouchers from their tables
  (`chargeVoucherNumbers`), never `MIN(voucher_number)`.
- Records named by id (landed sources and invoice lines, `returnAgainst`, an invoice's receipt links, a receipt's invoice
  line, the order and order line of a receipt or invoice line) are checked against the person's `view` scope before the
  transaction (`reach.ts`, `DocumentService.useReach`); out of scope answers as missing. So a role that receives or
  invoices against orders needs to read them. A new field that names a buying document joins `REACH_SPECS`.
- Cash paid at once takes a payment-slip number from the `paymentEntry` series at confirmation (`payment-slips.ts`);
  slip and hand-typed payment numbers cannot meet (`NumberingService.useReserved` and `issueReserved`, one lock row).
  `PostingLine.voucherNumber` puts it in the cash book. `PrintService.renderPaymentSlip` prints 02 - TT from the line.
- 5.000.000 cash per seller per day: one sum, `sellerDays` and `cashWeightOf` (`cash-rule.ts`), for vouchers, invoices
  and payments alike.
- On a phone a draft's "Lưu nháp" and "Xác nhận" both sit in the bottom bar (the frame's `DocBar`, `bar.send`), as the mocks draw
  them: the drawer passes `submitInBarOnPhone` to `RecordPage` (head's send button hidden on a phone) and the tab gets the step from
  `useSubmitStep` (`components/approval/submit-actions.tsx`). Done for voucher, receipt, order, request and the purchase invoice.
  A receipt seen without the price group has no Bút toán tab (the books answer 403 to it).
- A return later takes the shared cost with it (`returnRate` adds `landedCostItems.total`); cancelling a voucher after such
  a return is refused. Cancelling a source receipt or invoice that carries a cost is refused (`landed-links.ts`).
- Screens: the document routes write; `purchasing/landedCosts/*` answers sources, invoiceLines, paySources, entry, preview
  (runs the stock rows and rolls back), `:id/checks` and the two slip routes, and `:id/ledger` (value-only stock rows, prices and `stockValue` null without the price right; the accounting ledger route refuses a voucher without `totalToStock`, and the record page then hides the Sổ kho and Bút toán tabs). The preview also answers `qtyBlocked` (units that cannot be added): the form locks the "Số lượng" split with that reason, whatever way it splits now.
  Client: `client/pages/purchasing/landed/` (list, create, record drawer, `form.tsx`, `result-table.tsx`, `charges.tsx`;
  `purchasingLanded*` routes under Mua hàng; locale `purchasingLanded`). The receipt shows its typed charges through
  `receipt-charges.tsx` (one button when empty, amount or quantity split only; no invoice link, no manual split there). The
  "⋯" menu of a receipt and of a purchase invoice opens a new voucher through `entry.ts`; the "Chứng từ" tab lists vouchers.
- Migrations `202612210100`, `202612210110`, `202612210120`, `202612210130`, `202612210140`, `202612210150`, `202612210160`.
  Tests: `tests/server/purchasing-landed*.test.ts` (`-postgres` runs only on PostgreSQL; `-debts` paying, scope, units, cash, slips).
- Measured 2026-12-18, PostgreSQL, 5 receipts of 40 lines: preview 0.55 s (322 statements), save 0.54 s (98), confirm
  0.86 s (385). What still grows with the lines is the stock core, five or six statements for each item revalued.
