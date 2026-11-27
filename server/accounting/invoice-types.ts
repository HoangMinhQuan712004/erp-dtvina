import type { InvoiceKind } from '@erp2/accounting-calc';

/**
 * What the two invoices (Hoá đơn bán, Hoá đơn mua; docs/design/accounting-fields/hoa-don.md) have in common and where they differ:
 * their names, their tables, the fields that carry the same thing under two names (`customer`/`supplier`, `debitTo`/`creditTo`).
 * Everything that is one rule for both reads from a `InvoiceSpec`, so a rule is written once.
 */

export interface InvoiceSpec {
  readonly kind: InvoiceKind;
  /** The document type key, and its collection. */
  readonly type: 'salesInvoice' | 'purchaseInvoice';
  readonly collection: 'salesInvoices' | 'purchaseInvoices';
  /** `SI` / `PI`: the middle of every reason (`ACCOUNTING_SI_QTY_ZERO`). */
  readonly prefix: 'SI' | 'PI';
  /** The party's field on the invoice, its catalog and table. */
  readonly party: 'customer' | 'supplier';
  readonly partyTable: 'customers' | 'suppliers';
  readonly partyGroupTable: 'customerGroups' | 'supplierGroups';
  readonly partyAccountsTable: 'customerAccounts' | 'supplierAccounts';
  readonly partyGroupAccountsTable:
    'customerGroupAccounts' | 'supplierGroupAccounts';
  /** The receivable / payable account of the invoice (`debit_to` / `credit_to`). */
  readonly accountField: 'debitTo' | 'creditTo';
  /** `Receivable` / `Payable`, camel-cased: the account type that account must have. */
  readonly accountType: 'receivable' | 'payable';
  readonly priceListField: 'sellingPriceList' | 'buyingPriceList';
  /** The account of each item row: income (sales), expense (purchase). */
  readonly itemAccountField: 'incomeAccount' | 'expenseAccount';
  /** The line table (collection) of each line key. */
  readonly lineTables: Readonly<Record<InvoiceLineKey, string>>;
  /** The field of an item row that names the row of the returned invoice. */
  readonly sourceItemField: 'salesInvoiceItem' | 'purchaseInvoiceItem';
  /** The outstanding credit side: sales debit the receivable, purchases credit the payable. */
  readonly sign: 1 | -1;
}

export const INVOICE_LINE_KEYS = [
  'items',
  'taxes',
  'advances',
  'paymentSchedule',
  'itemWiseTaxDetails',
] as const;
export type InvoiceLineKey = (typeof INVOICE_LINE_KEYS)[number];

export const SALES_INVOICE: InvoiceSpec = {
  kind: 'sales',
  type: 'salesInvoice',
  collection: 'salesInvoices',
  prefix: 'SI',
  party: 'customer',
  partyTable: 'customers',
  partyGroupTable: 'customerGroups',
  partyAccountsTable: 'customerAccounts',
  partyGroupAccountsTable: 'customerGroupAccounts',
  accountField: 'debitTo',
  accountType: 'receivable',
  priceListField: 'sellingPriceList',
  itemAccountField: 'incomeAccount',
  lineTables: {
    items: 'salesInvoiceItems',
    taxes: 'salesInvoiceTaxes',
    advances: 'salesInvoiceAdvances',
    paymentSchedule: 'salesInvoicePaymentSchedule',
    itemWiseTaxDetails: 'salesInvoiceItemWiseTaxDetails',
  },
  sourceItemField: 'salesInvoiceItem',
  sign: 1,
};

export const PURCHASE_INVOICE: InvoiceSpec = {
  kind: 'purchase',
  type: 'purchaseInvoice',
  collection: 'purchaseInvoices',
  prefix: 'PI',
  party: 'supplier',
  partyTable: 'suppliers',
  partyGroupTable: 'supplierGroups',
  partyAccountsTable: 'supplierAccounts',
  partyGroupAccountsTable: 'supplierGroupAccounts',
  accountField: 'creditTo',
  accountType: 'payable',
  priceListField: 'buyingPriceList',
  itemAccountField: 'expenseAccount',
  lineTables: {
    items: 'purchaseInvoiceItems',
    taxes: 'purchaseInvoiceTaxes',
    advances: 'purchaseInvoiceAdvances',
    paymentSchedule: 'purchaseInvoicePaymentSchedule',
    itemWiseTaxDetails: 'purchaseInvoiceItemWiseTaxDetails',
  },
  sourceItemField: 'purchaseInvoiceItem',
  sign: -1,
};

export const INVOICE_SPECS: readonly InvoiceSpec[] = [
  SALES_INVOICE,
  PURCHASE_INVOICE,
];
export const specOfType = (type: string): InvoiceSpec | undefined =>
  INVOICE_SPECS.find((spec) => spec.type === type);

/** The payment status of an invoice (`status` of ERPNext; the document's own `status` is the approval step). */
export const SALES_INVOICE_STATUSES = [
  'draft',
  'cancelled',
  'overdue',
  'partlyPaid',
  'unpaid',
  'creditNoteIssued',
  'return',
  'paid',
  'submitted',
] as const;
export const PURCHASE_INVOICE_STATUSES = [
  'draft',
  'cancelled',
  'overdue',
  'partlyPaid',
  'unpaid',
  'debitNoteIssued',
  'return',
  'paid',
  'submitted',
] as const;
export type InvoiceStatus =
  | (typeof SALES_INVOICE_STATUSES)[number]
  | (typeof PURCHASE_INVOICE_STATUSES)[number];

export const APPLY_DISCOUNT_ON = ['grandTotal', 'netTotal'] as const;
export const MARGIN_TYPES = ['percentage', 'amount'] as const;
export const ADVANCE_REFERENCE_TYPES = [
  'paymentEntry',
  'journalEntry',
] as const;

/** The company's own table of this invoice kind is read through the journal reference. */
export const INVOICE_REFERENCE_TYPES = ['salesInvoice', 'purchaseInvoice'];
