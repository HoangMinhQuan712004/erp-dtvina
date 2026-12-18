/**
 * What the payment entry (Chứng từ thanh toán; docs/design/accounting-fields/so-va-thanh-toan.md, 3.1 to 3.4) is made of: its
 * type key, its tables, the closed lists of its fields, and the shapes the pure calculation and the rules pass around.
 */

export const PAYMENT_TYPE = 'paymentEntry';
export const PAYMENT_COLLECTION = 'paymentEntries';
export const PAYMENT_LINE_TABLES = {
  references: 'paymentEntryReferences',
  deductions: 'paymentEntryDeductions',
  taxes: 'advanceTaxesAndCharges',
} as const;
export type PaymentLineKey = keyof typeof PAYMENT_LINE_TABLES;
export const PAYMENT_LINE_KEYS = ['references', 'deductions', 'taxes'] as const;

/** `payment_type`: Thu tiền, Chi tiền, Chuyển tiền nội bộ. */
export const PAYMENT_KINDS = ['receive', 'pay', 'internalTransfer'] as const;
export type PaymentKind = (typeof PAYMENT_KINDS)[number];

/** The party types a payment may name (ERPNext's Employee and Shareholder are not made). */
export const PAYMENT_PARTY_TYPES = ['customer', 'supplier'] as const;
export type PaymentPartyType = (typeof PAYMENT_PARTY_TYPES)[number];

/**
 * `reference_doctype` of a reference row: an invoice or a journal entry that is owed, or an order that takes a prepayment.
 * ERPNext also lists Dunning and Payment Entry; the first is not made and a payment is not paid against another payment here.
 */
export const PAYMENT_REFERENCE_TYPES = [
  'salesInvoice',
  'purchaseInvoice',
  'journalEntry',
  'salesOrder',
  'purchaseOrder',
  // Buying costs still owed (dot-4): on a receipt, or on a buying cost voucher.
  'buyingCharge',
  'landedCostVoucher',
] as const;
export type PaymentReferenceType = (typeof PAYMENT_REFERENCE_TYPES)[number];

/** What the party may be allocated against, by party type (`get_valid_reference_doctypes`). */
export const REFERENCE_TYPES_OF_PARTY: Readonly<
  Record<PaymentPartyType, readonly PaymentReferenceType[]>
> = {
  customer: ['salesOrder', 'salesInvoice', 'journalEntry'],
  supplier: [
    'purchaseOrder',
    'purchaseInvoice',
    'journalEntry',
    'buyingCharge',
    'landedCostVoucher',
  ],
};

export const CHARGE_DEBT_TYPES = ['buyingCharge', 'landedCostVoucher'] as const;
export type ChargeDebtType = (typeof CHARGE_DEBT_TYPES)[number];
export const isChargeDebtType = (type: string): type is ChargeDebtType =>
  (CHARGE_DEBT_TYPES as readonly string[]).includes(type);

/** `charge_type` of the taxes of a payment (ERPNext's Advance Taxes and Charges list). */
export const PAYMENT_CHARGE_TYPES = [
  'actual',
  'onPaidAmount',
  'onPreviousRowAmount',
  'onPreviousRowTotal',
] as const;

export type Row = Record<string, unknown>;

export const isInvoiceType = (type: string): boolean =>
  type === 'salesInvoice' || type === 'purchaseInvoice';
export const isOrderType = (type: string): boolean =>
  type === 'salesOrder' || type === 'purchaseOrder';
