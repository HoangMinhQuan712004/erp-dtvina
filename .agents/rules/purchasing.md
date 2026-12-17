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
- "Lập hoá đơn" is not offered until đợt 2; `prRequired` and `overBillingAllowance` are saved but enforced only then.
- A settings field kept in another table says `storedIn` (`server/settings/erp-settings.ts`): the duplicate supplier invoice
  check is the Accounts Settings column, shown on both pages.
