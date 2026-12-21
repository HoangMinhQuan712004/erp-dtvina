/**
 * Where every stage-1 field of the two invoices stands on the screen, as `docs/design/accounting-ui.md` ("Làm lại 2", "Ô của từng
 * loại chứng từ", tables 1.1 to 1.9) lists them, group by group. A cell is `[name, surface]`: `f` a field the person types or
 * picks, `r` read-only and always shown, `d` read-only and shown only when it has a value or differs from its source, `s` written
 * by the system (a column of the table, no cell on the screen). The counts of every group are the design's own and
 * `tests/client/accounting-invoice-places.test.ts` holds them, and holds the union to the server's field list, so a field
 * added on the server cannot be left without a place. The form and the view draw from these lists; they are the single
 * source of "what is where", `kinds.ts` the one of "what shows when".
 */
export type Surface = 'f' | 'r' | 'd' | 's';
export type Cell = readonly [name: string, surface: Surface];

export type HeadGroup =
  | 'head'
  | 'paid'
  | 'more'
  | 'print'
  | 'accounting'
  | 'hold'
  | 'lines'
  | 'totals'
  | 'taxes'
  | 'writeOff'
  | 'terms'
  | 'einvoice'
  | 'status';

export const SALES_PLACES: Readonly<
  Partial<Record<HeadGroup, readonly Cell[]>>
> = {
  head: [
    ['customer', 'f'],
    ['customerName', 'r'],
    ['taxId', 'r'],
    ['isReturn', 'f'],
    ['postingDate', 'f'],
    ['postingTime', 'f'],
    ['setPostingTime', 'f'],
    ['dueDate', 'f'],
    ['currency', 'f'],
    ['conversionRate', 'f'],
    ['returnAgainst', 'f'],
    ['addressDisplay', 'r'],
    ['isDebitNote', 'f'],
    ['updateOutstandingForSelf', 'f'],
    // Bán hàng dot 3: the invoice that takes the goods out itself, and how tax is written (the company's, not the person's).
    ['updateStock', 'f'],
    ['setWarehouse', 'f'],
    ['taxMode', 'r'],
    // Bán hàng dot 6: the place the sale is made from; empty takes the head office.
    ['businessLocation', 'f'],
  ],
  // Bán hàng dot 3, "Thu tiền luôn": drawn by `sales/invoice/pay-now.tsx` in the "Thanh toán" group of the form, not by the places; the view says
  // what was paid in its own figures ("Đã thu").
  paid: [
    ['isPos', 's'],
    ['paymentSource', 's'],
    ['modeOfPayment', 's'],
    ['cashBankAccount', 's'],
    ['paidAmount', 's'],
  ],
  // Bán hàng dot 0 and 3: the electronic invoice boxes, in the side column; the number and the rest are typed after the invoice is approved.
  einvoice: [
    ['einvoiceStatus', 'r'],
    ['einvoiceKind', 'f'],
    ['einvoiceTemplateCode', 'f'],
    ['einvoiceSeries', 'f'],
    ['einvoiceNumber', 'f'],
    ['einvoiceTaxCode', 'f'],
    ['einvoiceIssuedAt', 'f'],
    ['einvoiceSignedAt', 'f'],
    ['einvoiceProvider', 'd'],
  ],
  more: [
    ['company', 'd'],
    ['poNo', 'f'],
    ['poDate', 'f'],
    ['contactDisplay', 'd'],
    ['contactMobile', 'd'],
    ['contactEmail', 'd'],
    ['territory', 'd'],
    ['companyAddressDisplay', 'd'],
    ['sellingPriceList', 'f'],
    ['customerGroup', 'd'],
    ['companyTaxId', 'd'],
  ],
  print: [
    ['letterHead', 'f'],
    ['selectPrintHeading', 'f'],
    ['language', 'd'],
    ['groupSameItems', 'f'],
    ['tcName', 'f'],
    ['terms', 'f'],
  ],
  accounting: [
    ['costCenter', 'f'],
    ['debitTo', 'f'],
    ['isOpening', 'f'],
    ['remarks', 'f'],
    ['againstIncomeAccount', 'd'],
    ['useCompanyRoundoffCostCenter', 'f'],
  ],
  lines: [
    ['items', 'f'],
    ['totalQty', 'r'],
  ],
  totals: [
    ['total', 'r'],
    ['netTotal', 'd'],
    ['totalTaxesAndCharges', 'd'],
    ['applyDiscountOn', 'f'],
    ['additionalDiscountPercentage', 'f'],
    ['discountAmount', 'f'],
    ['grandTotal', 'r'],
    ['roundingAdjustment', 'd'],
    ['roundedTotal', 'd'],
    ['inWords', 'r'],
    ['totalAdvance', 'd'],
    ['outstandingAmount', 'r'],
    ['disableRoundedTotal', 'f'],
    ['additionalDiscountAccount', 'f'],
    ['isCashOrNonTradeDiscount', 'f'],
  ],
  taxes: [
    ['taxCategory', 'f'],
    ['taxesAndCharges', 'f'],
    ['taxes', 'f'],
    ['otherChargesCalculation', 'd'],
    ['itemWiseTaxDetails', 'd'],
  ],
  terms: [
    ['allocateAdvancesAutomatically', 'f'],
    ['advances', 'f'],
    ['paymentTermsTemplate', 'f'],
    ['paymentSchedule', 'f'],
    ['ignoreDefaultPaymentTermsTemplate', 'f'],
    ['onlyIncludeAllocatedPayments', 'f'],
  ],
  status: [['status', 'r']],
};

export const PURCHASE_PLACES: Readonly<
  Partial<Record<HeadGroup, readonly Cell[]>>
> = {
  head: [
    ['supplier', 'f'],
    ['supplierName', 'r'],
    ['taxId', 'r'],
    ['dueDate', 'f'],
    ['isReturn', 'f'],
    ['isImport', 'f'],
    ['customsDeclarationNo', 'f'],
    ['customsDeclarationDate', 'f'],
    ['customsExchangeRate', 'f'],
    ['importVatPaidDate', 'f'],
    ['importTaxReceiptNo', 'f'],
    ['postingDate', 'f'],
    ['postingTime', 'f'],
    ['setPostingTime', 'f'],
    ['billNo', 'f'],
    ['billDate', 'f'],
    ['currency', 'f'],
    ['conversionRate', 'f'],
    // The buying list (`purchasing-buying-list.md`): its kind, the seller of the day, the place and the two signers.
    ['purchaseKind', 'f'],
    ['sellerName', 'f'],
    ['sellerAddress', 'f'],
    ['sellerIdNumber', 'f'],
    ['sellerPhone', 'f'],
    ['buyingPlace', 'f'],
    ['buyerName', 'f'],
    ['signerName', 'f'],
    ['returnAgainst', 'f'],
    ['billingAddressDisplay', 'r'],
    ['updateOutstandingForSelf', 'f'],
  ],
  paid: [
    ['isPaid', 'f'],
    ['paymentSource', 'f'],
    ['updateStock', 'f'],
    ['setWarehouse', 'f'],
    ['modeOfPayment', 'f'],
    ['cashBankAccount', 'f'],
    ['clearanceDate', 'f'],
    ['paidAmount', 'f'],
  ],
  more: [
    ['company', 'd'],
    ['addressDisplay', 'd'],
    ['contactDisplay', 'd'],
    ['contactMobile', 'd'],
    ['contactEmail', 'd'],
    ['buyingPriceList', 'f'],
    ['supplierGroup', 'd'],
  ],
  print: [
    ['letterHead', 'f'],
    ['selectPrintHeading', 'f'],
    ['language', 'd'],
    ['groupSameItems', 'f'],
    ['tcName', 'f'],
    ['terms', 'f'],
  ],
  accounting: [
    ['costCenter', 'f'],
    ['creditTo', 'f'],
    ['isOpening', 'f'],
    ['againstExpenseAccount', 'd'],
    ['remarks', 'f'],
    ['useCompanyRoundoffCostCenter', 'f'],
  ],
  hold: [
    ['onHold', 'f'],
    ['releaseDate', 'f'],
    ['holdComment', 'f'],
  ],
  lines: [
    ['items', 'f'],
    ['totalQty', 'r'],
  ],
  totals: [
    ['total', 'r'],
    ['netTotal', 'd'],
    ['taxesAndChargesAdded', 'd'],
    ['taxesAndChargesDeducted', 'd'],
    ['totalTaxesAndCharges', 'd'],
    ['applyDiscountOn', 'f'],
    ['additionalDiscountPercentage', 'f'],
    ['discountAmount', 'f'],
    ['grandTotal', 'r'],
    ['roundingAdjustment', 'd'],
    ['roundedTotal', 'd'],
    ['inWords', 'r'],
    ['totalAdvance', 'd'],
    ['outstandingAmount', 'r'],
    ['disableRoundedTotal', 'f'],
  ],
  taxes: [
    ['taxCategory', 'f'],
    ['taxesAndCharges', 'f'],
    ['taxes', 'f'],
    ['otherChargesCalculation', 'd'],
    ['itemWiseTaxDetails', 'd'],
  ],
  writeOff: [
    ['writeOffAmount', 'f'],
    ['writeOffAccount', 'f'],
    ['writeOffCostCenter', 'f'],
  ],
  terms: [
    ['allocateAdvancesAutomatically', 'f'],
    ['advances', 'f'],
    ['paymentTermsTemplate', 'f'],
    ['paymentSchedule', 'f'],
    ['ignoreDefaultPaymentTermsTemplate', 'f'],
    ['onlyIncludeAllocatedPayments', 'f'],
  ],
  status: [['status', 'r']],
};

export type RowGroup = 'table' | 'strip' | 'stripDiff' | 'system' | 'importTax';
export type RowPlaces = Readonly<Partial<Record<RowGroup, readonly Cell[]>>>;

/** The rows of every line table: the table's own columns, the strip under a row (typed, then read when different), the system's. */
export const ROW_PLACES: Readonly<{
  salesItems: RowPlaces;
  purchaseItems: RowPlaces;
  salesTaxes: RowPlaces;
  purchaseTaxes: RowPlaces;
  advances: RowPlaces;
  schedule: RowPlaces;
  itemWise: RowPlaces;
}> = {
  salesItems: {
    table: [
      ['itemCode', 'f'],
      ['itemName', 'r'],
      ['qty', 'f'],
      ['uom', 'f'],
      ['discountPercentage', 'f'],
      ['rate', 'f'],
      ['amount', 'r'],
    ],
    strip: [
      ['description', 'f'],
      ['conversionFactor', 'f'],
      ['marginType', 'f'],
      ['marginRateOrAmount', 'f'],
      ['discountAmount', 'f'],
      ['incomeAccount', 'f'],
      ['itemTaxTemplate', 'f'],
      ['costCenter', 'f'],
      ['discountAccount', 'f'],
      // Bán hàng dot 6: the group the row is taxed by, only while the invoice states its tax plainly (taxMode = plain).
      ['taxIndustryGroup', 'f'],
      // B19 (sales_invoice_item.json "Deferred Revenue", collapsed): the switch, then what it needs.
      ['enableDeferredRevenue', 'f'],
      ['deferredRevenueAccount', 'f'],
      ['serviceStartDate', 'f'],
      ['serviceEndDate', 'f'],
      ['serviceStopDate', 'f'],
      // B20-3 (sales_invoice_item.json `asset`): the card this row sells, for a row of a fixed-asset item.
      ['asset', 'f'],
      // Bán hàng dot 3 (an invoice that takes the goods out): where from, which batch and serials, and the cost account of the row.
      ['warehouse', 'f'],
      ['batchNo', 'f'],
      ['serialNo', 'f'],
      ['expenseAccount', 'f'],
    ],
    stripDiff: [
      ['stockUom', 'd'],
      ['stockQty', 'd'],
      ['priceListRate', 'd'],
      ['rateWithMargin', 'd'],
      ['netRate', 'd'],
      ['netAmount', 'd'],
      ['itemGroup', 'd'],
      ['stockUomRate', 'd'],
      ['distributedDiscountAmount', 'd'],
      // What the card was worth when it was sold (`asset_gross_value`, `asset_value_after_depreciation`: hidden read-only in ERPNext).
      ['assetGrossValue', 'd'],
      ['assetValueAfterDepreciation', 'd'],
    ],
    system: [
      ['itemTaxRate', 's'],
      ['salesInvoiceItem', 's'],
      // The card's book; the card itself keeps its books, so the row never draws it.
      ['financeBook', 's'],
      // Hidden and read-only in ERPNext: the item's flag, which the server also sets.
      ['isFixedAsset', 's'],
    ],
  },
  purchaseItems: {
    table: [
      ['itemCode', 'f'],
      ['itemName', 'r'],
      ['qty', 'f'],
      ['uom', 'f'],
      ['discountPercentage', 'f'],
      ['rate', 'f'],
      ['amount', 'r'],
    ],
    strip: [
      ['description', 'f'],
      ['conversionFactor', 'f'],
      ['warehouse', 'f'],
      ['batchNo', 'f'],
      ['serialNo', 'f'],
      ['manufacturingDate', 'f'],
      ['expiryDate', 'f'],
      ['discountAmount', 'f'],
      ['expenseAccount', 'f'],
      ['itemTaxTemplate', 'f'],
      ['costCenter', 'f'],
      ['marginType', 'f'],
      ['marginRateOrAmount', 'f'],
      // B19 (purchase_invoice_item.json "Deferred Expense", collapsed).
      ['enableDeferredExpense', 'f'],
      ['deferredExpenseAccount', 'f'],
      ['serviceStartDate', 'f'],
      ['serviceEndDate', 'f'],
      ['serviceStopDate', 'f'],
      // B20-3 (purchase_invoice_item.json): where the card made from the row will stand, and the category it takes from the item.
      ['assetLocation', 'f'],
      ['assetCategory', 'f'],
      // P5 (purchase_invoice_item.json `wip_composite_asset`): the composite card (draft) the row gathers cost for.
      ['wipCompositeAsset', 'f'],
    ],
    stripDiff: [
      ['stockUom', 'd'],
      ['stockQty', 'd'],
      ['priceListRate', 'd'],
      ['netRate', 'd'],
      ['netAmount', 'd'],
      ['itemGroup', 'd'],
      ['stockUomRate', 'd'],
      ['rateWithMargin', 'd'],
      ['distributedDiscountAmount', 'd'],
    ],
    // Imported goods: their own table under the item table, and its line popup.
    importTax: [
      ['customsValue', 'f'],
      ['importDutyRate', 'f'],
      ['importDutyAmount', 'f'],
      ['importVatRate', 'f'],
      ['importVatAmount', 'f'],
      ['exciseRate', 'f'],
      ['exciseAmount', 'f'],
      ['environmentTaxAmount', 'f'],
      ['importVatDeductible', 'f'],
    ],
    system: [
      ['itemTaxRate', 's'],
      ['purchaseInvoiceItem', 's'],
      // As on the sales row.
      ['financeBook', 's'],
      ['isFixedAsset', 's'],
    ],
  },
  salesTaxes: {
    table: [
      ['chargeType', 'f'],
      ['accountHead', 'f'],
      ['rate', 'f'],
      ['taxAmount', 'r'],
      ['netAmount', 'r'],
    ],
    strip: [
      ['rowId', 'f'],
      ['costCenter', 'f'],
      ['description', 'f'],
      ['includedInPrintRate', 'f'],
      ['dontRecomputeTax', 'f'],
    ],
    stripDiff: [
      ['total', 'd'],
      ['taxAmountAfterDiscountAmount', 'd'],
      ['setByItemTaxTemplate', 'd'],
    ],
  },
  purchaseTaxes: {
    strip: [
      ['category', 'f'],
      ['rowId', 'f'],
      ['includedInPrintRate', 'f'],
      ['costCenter', 'f'],
      ['description', 'f'],
      ['dontRecomputeTax', 'f'],
    ],
    table: [
      ['addDeductTax', 'f'],
      ['vatDeductible', 'f'],
      ['chargeType', 'f'],
      ['accountHead', 'f'],
      ['rate', 'f'],
      ['taxAmount', 'r'],
      ['netAmount', 'r'],
    ],
    stripDiff: [
      ['taxAmountAfterDiscountAmount', 'd'],
      ['total', 'd'],
      ['setByItemTaxTemplate', 'd'],
    ],
  },
  advances: {
    table: [
      ['referenceType', 'r'],
      ['referenceName', 'r'],
      ['advanceAmount', 'r'],
      ['allocatedAmount', 'f'],
    ],
    strip: [
      ['remarks', 'd'],
      ['referenceRow', 'd'],
    ],
  },
  schedule: {
    table: [
      ['paymentTerm', 'f'],
      ['dueDate', 'f'],
      ['invoicePortion', 'f'],
      ['paymentAmount', 'f'],
    ],
    strip: [
      ['modeOfPayment', 'f'],
      ['description', 'f'],
      ['discountDate', 'f'],
      ['discountType', 'f'],
      ['discount', 'f'],
      ['dueDateBasedOn', 'f'],
      ['creditDays', 'f'],
      ['creditMonths', 'f'],
      ['discountValidityBasedOn', 'f'],
      ['discountValidity', 'f'],
    ],
    stripDiff: [
      ['paidAmount', 'd'],
      ['outstanding', 'd'],
      ['discountedAmount', 'd'],
    ],
  },
  itemWise: {
    table: [
      ['itemRow', 'd'],
      ['taxRow', 'd'],
      ['rate', 'd'],
      ['amount', 'd'],
      ['taxableAmount', 'd'],
    ],
  },
};

/**
 * Fields the server keeps but no screen draws: the price list's currency and rate (the invoice's own currency and rate are head cells from
 * B17) and the `base…` copy of every amount in the company's currency (equal to the amount, so showing both would say each figure twice). The
 * payment status is the status label, set by the server; the subscription and its period are set by the subscription that makes the invoice. `tests/client/accounting-invoice-places.test.ts` holds that nothing
 * else is missing.
 */
export const CARRIED: readonly string[] = [
  // Bán hàng dot 3: the order and the note a sales invoice came from, what it cost and what a return deducts; the server fills them and
  // `sales/invoiceSources` tells the screen the rest.
  'salesOrder',
  'soDetail',
  'deliveryNote',
  'dnDetail',
  'incomingRate',
  'deliveredQty',
  'costOfGoods',
  'updateOrderInvoiced',
  'priceListCurrency',
  'plcConversionRate',
  'partyAccountCurrency',
  'accountCurrency',
  'paymentStatus',
  // Bán hàng dot 4: the return invoice. Its kind (goods or price) and how much of the invoice came back are drawn by the return screen
  // (`sales/return/`) and its banner, not by a cell of this form; the e-invoice reference of a return (the invoice it replaces)
  // is kept for the e-invoice issuing and has no cell yet; `returnedQty` is the row's count of goods returned, drawn in the
  // note's line column and the invoice's return banner.
  'returnKind',
  'einvoiceRefNumber',
  'einvoiceRefSeries',
  'einvoiceRefDate',
  'progressReturned',
  'returnedQty',
  // Set by the subscription that makes the invoice (U11-B14) and read from the record; no cell of the form edits them.
  'subscription',
  'fromDate',
  'toDate',
  // The chain of a purchase invoice (order, receipt, what arrived, what waits): set by the server and told by
  // `purchasing/invoices/:id/goods`, which draws them as columns and questions; no cell of the form edits them.
  'cashConfirmed',
  // The cash warning of a buying list is the server's (`cashWarning`); the note of a buying-list line is stored with it, no cell edits it.
  'cashWarning',
  'lineNote',
  // K57a: the code the scan box read on a line and the mark that it was scanned; the box fills them, no cell edits them.
  'barcode',
  'hasItemScanned',
  // K57c: the quality inspection of the row; the inspection writes it, no cell edits it.
  'qualityInspection',
  'progressReceived',
  'awaitingAdjustment',
  'isSupplierAdjustment',
  'goodsCaptured',
  'vatDirect',
  'purchaseOrder',
  'purchaseOrderItem',
  'purchaseReceipt',
  'purchaseReceiptItem',
  'documentQty',
  'rejectedQty',
  'rejectedReason',
  'surplusQty',
  'surplusHandling',
  'missingHandling',
  'orderRate',
  'matchedQty',
  'provisionalAmount',
  'provisionalDocAmount',
  'missingQty',
  'waitingAmount',
  'awaitingQty',
  'taxShares',
  'stockSpread',
  // Returns to a supplier: a return of goods opens its own screen (`purchasing/return/`), which draws what a person reads of
  // these; the invoice form never does.
  'returnDocumentNo',
  'collectedBy',
  'adjustmentBy',
  'adjustmentReceivedDate',
  'offsetAmount',
  'returnBooking',
  'returnLostVat',
  'returnAgainstItem',
  'returnReason',
  'returnShares',
];

/** A `base…` copy of an amount (`baseTotal`, `baseRate`). */
export const isBaseCopy = (name: string): boolean => /^base[A-Z]/u.test(name);
