/**
 * Where each stage-1 field of the payment entry stands on the new document screen (docs/design/accounting-ui.md, "Làm lại 2",
 * "3.1 Chứng từ thanh toán, đầu" to "3.4 dòng thuế"): the lists are those of the design's table, in the camelCase the server
 * uses. `tests/client/accounting-payment-doc.test.tsx` counts them against the design's numbers and against `HEAD_SURFACE`, so a
 * field added to the server and left off the screen fails there.
 *
 * `system` fields are columns the server writes (the amounts in the company's currency, the account types, the words in
 * the base currency): the screen has no cell for them and carries them unchanged. `company` of the design is no column here
 * (one company), which is why the design's 48 are 47 here.
 */
export const HEAD_PLACES = {
  /** "Đầu": the kind, who, when, how. `partyName` is the picker's own text, read only. */
  head: [
    'paymentType',
    'postingDate',
    'modeOfPayment',
    'partyType',
    'party',
    'partyName',
  ],
  /** "Tiền": the accounts, the amounts, the bank's own paper. */
  money: [
    'costCenter',
    'paidFrom',
    'paidFromBankAccount',
    'paidTo',
    'paidToBankAccount',
    'paidAmount',
    'receivedAmount',
    'chequeNo',
    'chequeDate',
    'expectedDeliveryDate',
    'bankAccount',
    'partyBankAccount',
    'partyCurrency',
  ],
  system: [
    'basePaidAmount',
    'baseReceivedAmount',
    'baseTotalAllocatedAmount',
    'title',
    'baseTotalTaxesAndCharges',
    'basePaidAmountAfterTax',
    'baseReceivedAmountAfterTax',
    'paidFromAccountType',
    'paidToAccountType',
    'baseInWords',
    'paymentTermDiscountsCalculated',
  ],
  /** "Phân bổ": the table and its three figures. */
  allocation: [
    'references',
    'totalAllocatedAmount',
    'unallocatedAmount',
    'differenceAmount',
  ],
  deductions: ['deductions'],
  /** "Diễn giải" (fold). */
  remarks: ['remarks', 'customRemarks', 'inWords'],
  /** "Kế toán" (fold). */
  accounting: [
    'bank',
    'bankAccountNo',
    'bookAdvancePaymentsInSeparatePartyAccount',
    'reconcileOnAdvancePaymentDate',
    'isOpening',
  ],
  /** "Thuế trên chứng từ" (fold). */
  taxes: [
    'purchaseTaxesAndChargesTemplate',
    'salesTaxesAndChargesTemplate',
    'taxes',
    'totalTaxesAndCharges',
    'paidAmountAfterTax',
    'receivedAmountAfterTax',
  ],
} as const;

/** The design's count of each group (3.1), `company` left out (see above). */
export const HEAD_PLACE_COUNTS = {
  head: 6,
  money: 13,
  system: 11,
  allocation: 4,
  deductions: 1,
  remarks: 3,
  accounting: 5,
  taxes: 6,
} as const;

/** 3.2: the allocation table. */
export const REFERENCE_PLACES = {
  columns: [
    'referenceDoctype',
    'referenceName',
    'dueDate',
    'totalAmount',
    'outstandingAmount',
    'allocatedAmount',
  ],
  /** Under the row (read only, shown when different from nothing); `paymentTerm` is typed. */
  expansion: [
    'billNo',
    'account',
    'paymentTermOutstanding',
    'paymentTermDiscount',
    'paymentTerm',
  ],
  system: [
    'accountType',
    'paymentType',
    'reconcileEffectOn',
    'advanceVoucherType',
    'advanceVoucherNo',
  ],
} as const;

/** 3.3 */
export const DEDUCTION_PLACES = {
  columns: ['account', 'costCenter', 'amount', 'description'],
} as const;

/** 3.4 */
export const TAX_PLACES = {
  columns: ['chargeType', 'accountHead', 'rate', 'taxAmount', 'addDeductTax'],
  expansion: [
    'rowId',
    'description',
    'costCenter',
    'includedInPaidAmount',
    'total',
    'netAmount',
  ],
  system: ['baseTaxAmount', 'baseTotal', 'baseNetAmount'],
} as const;

/**
 * Server fields the design's table does not list: the currency of each account and the exchange rates and gains of a
 * foreign-currency payment. The screen is single-currency in this phase, so it has no cell for them and carries them
 * unchanged (the drafts keep every value they were given).
 */
export const CARRIED_HEAD = [
  'paidFromAccountCurrency',
  'paidToAccountCurrency',
  'sourceExchangeRate',
  'targetExchangeRate',
  // B14: the repeat schedule that made the entry; the server sets it, no screen types it.
  'autoRepeat',
  // Trả tiền nhà cung cấp (Mua hàng): where the money comes from, the discount taken, the cash warning and who received
  // it; the buying voucher sets them.
  'paymentSource',
  'purchaseDiscount',
  'cashWarning',
  'payeeName',
] as const;
export const CARRIED_REFERENCE = [
  'exchangeRate',
  'exchangeGainLoss',
  'isExchangeGainLoss',
  // B14: the payment request a row settles, and what was still due on it; set by "Tạo phiếu" from a request.
  'paymentRequest',
  'paymentRequestOutstanding',
] as const;

/** B13: the dunning whose interest or fee a deduction row collects; set when the entry is made from a dunning. */
export const CARRIED_DEDUCTION = ['dunning'] as const;

/** A tax row's currency, carried the same way. */
export const CARRIED_TAX = ['currency'] as const;

const all = (groups: Readonly<Record<string, readonly string[]>>): string[] =>
  Object.values(groups).flat();

/** Every head field the screen places, in one list. */
export const PLACED_HEAD_FIELDS = all(HEAD_PLACES);
