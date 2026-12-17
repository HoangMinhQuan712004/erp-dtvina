# Mua hàng without Kế toán

Design: `docs/design/mua-hang.md`, `docs/design/mua-hang-fields/`. The switching itself: [features.md](features.md).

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

- One field frame per type (`order/fields.tsx`, `receipt/fields.tsx`) for add, draft and read, inside `DocumentFrame`.
  `noSide` drops the 20rem column when a draft receipt shows no money.
- A line on a phone is the name in the card head and the rest in `DocLines` `cardBody`. A field few orders fill is an
  `OptionalRow` (`optional-row.tsx`): label left, dashed hint until pressed.
- `RecordPage` `stateActionsLast`, `headerPrintLabel` and `fillActionsOnPhone` are off by default; only these screens use them.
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
- Switch: item `materialRequests` (under Mua hàng). Off: routes, type, job and the link and reorder fields go; orders,
  receipts and entries work, and an approval is no longer checked against a request. Kho off: purpose purchase only,
  nothing is reordered.
- The reorder messages are written by the server: their words (`purchasingDocs.reorderNotices`, `reorderTemplates`)
  are read into `server/locales` from the client's `purchasing-documents` files, or they arrive as keys.
- The key ends with the first item of the request. A request takes only items no machine request of that day, purpose
  and warehouse asks yet (read under a lock on the stock settings), so a run that died is finished the same day.
- Tests: `tests/server/purchasing-requests*.test.ts`, `purchasing-reorder.test.ts` (waits for the real job, ~90 s),
  `purchasing-reorder-postgres.test.ts` (two processes, 5 000 items; does nothing on SQLite).
