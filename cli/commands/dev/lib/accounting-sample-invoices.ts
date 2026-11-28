import { CUSTOMERS, ITEMS, SUPPLIERS } from './accounting-sample-data.js';

/**
 * Sample sales and purchase invoices for the development database (B6b). The key that finds one again is its `remarks`, so a
 * second run adds nothing. Dates are fixed days of 2026 (the sample fiscal year), chosen so that against the sample date the
 * statuses differ: partly paid (paid on a day, so due later than the sample date), unpaid, overdue, paid at once (purchase), a return, and drafts left unapproved. They are written through the
 * document service, which fills the accounts, the payment schedule and the taxes and posts on approval.
 */

export interface InvoiceSeed {
  readonly kind: 'salesInvoice' | 'purchaseInvoice';
  readonly remark: string;
  /** Index into CUSTOMERS or SUPPLIERS. */
  readonly party: number;
  readonly postingDate: string;
  readonly billDate?: string;
  readonly items: readonly {
    readonly item: number;
    readonly qty: number;
    readonly rate?: number;
  }[];
  /** The invoice has the sample VAT 10% template. */
  readonly vat?: boolean;
  readonly additionalDiscountPercentage?: number;
  /** Not approved: it stays a draft. */
  readonly draft?: boolean;
  /** Paid at once from cash (purchase). */
  readonly paidNow?: boolean;
  /** A return of the invoice with this remark; quantities are written negative. */
  readonly returnOf?: string;
}

export const INVOICES: readonly InvoiceSeed[] = [
  {
    kind: 'salesInvoice',
    remark: 'Hoá đơn bán mẫu 01: hai mặt hàng',
    party: 0,
    postingDate: '2026-10-05',
    vat: true,
    items: [
      { item: 0, qty: 2 },
      { item: 6, qty: 4 },
    ],
  },
  {
    kind: 'salesInvoice',
    remark: 'Hoá đơn bán mẫu 02: chưa thu',
    party: 1,
    postingDate: '2026-11-20',
    vat: true,
    items: [{ item: 1, qty: 3 }],
  },
  {
    kind: 'salesInvoice',
    remark: 'Hoá đơn bán mẫu 03: thu một phần',
    party: 2,
    postingDate: '2026-11-25',
    vat: true,
    items: [
      { item: 3, qty: 1 },
      { item: 7, qty: 5 },
    ],
  },
  {
    kind: 'salesInvoice',
    remark: 'Hoá đơn bán mẫu 04: quá hạn',
    party: 3,
    postingDate: '2026-06-01',
    items: [{ item: 4, qty: 10 }],
  },
  {
    kind: 'salesInvoice',
    remark: 'Hoá đơn bán mẫu 05: chiết khấu thêm 5%',
    party: 0,
    postingDate: '2026-11-02',
    vat: true,
    additionalDiscountPercentage: 5,
    items: [
      { item: 2, qty: 6 },
      { item: 8, qty: 2 },
    ],
  },
  {
    kind: 'salesInvoice',
    remark: 'Hoá đơn bán mẫu 06: nháp',
    party: 1,
    postingDate: '2026-11-27',
    vat: true,
    draft: true,
    items: [{ item: 5, qty: 12 }],
  },
  {
    kind: 'salesInvoice',
    remark: 'Hoá đơn trả hàng mẫu 01: trả một phần hoá đơn bán 02',
    party: 1,
    postingDate: '2026-11-25',
    vat: true,
    returnOf: 'Hoá đơn bán mẫu 02: chưa thu',
    items: [{ item: 1, qty: 1 }],
  },
  {
    kind: 'purchaseInvoice',
    remark: 'Hoá đơn mua mẫu 01: chưa trả',
    party: 0,
    postingDate: '2026-11-15',
    billDate: '2026-11-14',
    vat: true,
    items: [{ item: 0, qty: 5 }],
  },
  {
    kind: 'purchaseInvoice',
    remark: 'Hoá đơn mua mẫu 02: trả ngay bằng tiền mặt',
    party: 1,
    postingDate: '2026-11-10',
    billDate: '2026-11-10',
    paidNow: true,
    items: [{ item: 6, qty: 8 }],
  },
  {
    kind: 'purchaseInvoice',
    remark: 'Hoá đơn mua mẫu 03: quá hạn',
    party: 2,
    postingDate: '2026-05-20',
    billDate: '2026-05-19',
    vat: true,
    items: [{ item: 3, qty: 3 }],
  },
  {
    kind: 'purchaseInvoice',
    remark: 'Hoá đơn mua mẫu 04: nháp',
    party: 0,
    postingDate: '2026-11-26',
    billDate: '2026-11-26',
    draft: true,
    items: [{ item: 2, qty: 4 }],
  },
];

/** The partial receipt: cash in, the receivable of the customer out, naming one sample invoice. */
export const PARTIAL_RECEIPT = {
  remark: 'Thu tiền một phần hoá đơn bán mẫu 03',
  invoice: 'Hoá đơn bán mẫu 03: thu một phần',
  postingDate: '2026-11-27',
  amount: 5_000_000,
  party: 2,
} as const;

/**
 * The payment entries of B7a, written through the document service and found again by their remarks. `amount` of 0 pays what the
 * invoice still owes; an `invoice` of none leaves the money unallocated (an advance). Posting dates are fixed days of 2026.
 */
export interface PaymentSeed {
  readonly kind: 'receive' | 'pay';
  readonly remark: string;
  /** Index into CUSTOMERS or SUPPLIERS. */
  readonly party: number;
  readonly postingDate: string;
  readonly invoice?: string;
  readonly amount: number;
}

export const PAYMENTS: readonly PaymentSeed[] = [
  {
    kind: 'receive',
    remark: 'Phiếu thu mẫu 01: thu đủ hoá đơn bán 05',
    party: 0,
    postingDate: '2026-11-20',
    invoice: 'Hoá đơn bán mẫu 05: chiết khấu thêm 5%',
    amount: 0,
  },
  {
    kind: 'receive',
    remark: 'Phiếu thu mẫu 02: khách trả trước, chưa cấn',
    party: 3,
    postingDate: '2026-11-26',
    amount: 2_000_000,
  },
  {
    kind: 'pay',
    remark: 'Phiếu chi mẫu 01: trả một phần hoá đơn mua 03',
    party: 2,
    postingDate: '2026-11-24',
    invoice: 'Hoá đơn mua mẫu 03: quá hạn',
    amount: 1_000_000,
  },
];

/**
 * B7b: the advance receipt `PAYMENTS[1]` (customer 3 paid before any invoice) is reconciled, through the reconciliation service,
 * against the customer's overdue invoice, so the sample shows an invoice taken in part by a payment that named none. A rerun finds
 * the receipt with nothing left to allocate and does nothing.
 */
export const ADVANCE_RECONCILIATION = {
  payment: PAYMENTS[1].remark,
  invoice: 'Hoá đơn bán mẫu 04: quá hạn',
  party: PAYMENTS[1].party,
  amount: 2_000_000,
} as const;

export const partyName = (kind: InvoiceSeed['kind'], index: number): string =>
  (kind === 'salesInvoice' ? CUSTOMERS : SUPPLIERS)[index].name;
export const itemName = (index: number): string => ITEMS[index].name;

/**
 * B8: two opening invoices made through the opening invoice tool (`OpeningInvoiceService`), one sales and one purchase. The tool
 * writes the invoice number into the remarks, which is the key that finds one again, so a rerun adds nothing. They post against the
 * temporary opening account of the sample chart, on the first day of the sample fiscal year.
 */
export interface OpeningInvoiceSeed {
  readonly kind: 'sales' | 'purchase';
  /** Index into CUSTOMERS or SUPPLIERS. */
  readonly party: number;
  readonly invoiceNumber: string;
  readonly outstandingAmount: number;
  readonly postingDate: string;
  readonly dueDate?: string;
}

export const OPENING_INVOICES: readonly OpeningInvoiceSeed[] = [
  {
    kind: 'sales',
    party: 3,
    invoiceNumber: 'DK-MAU-BAN-01',
    outstandingAmount: 12_000_000,
    postingDate: '2026-01-01',
    dueDate: '2026-02-15',
  },
  {
    kind: 'purchase',
    party: 2,
    invoiceNumber: 'DK-MAU-MUA-01',
    outstandingAmount: 7_500_000,
    postingDate: '2026-01-01',
    dueDate: '2026-02-15',
  },
];
