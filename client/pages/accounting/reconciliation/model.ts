/**
 * What the reconciliation tool reads and keeps (docs/design/accounting-fields/so-va-thanh-toan.md, 5.2 to 5.4): the rows of
 * the two tables, a pair of them, and the small helpers the screen and its parts share.
 */

export type PartyType = 'customer' | 'supplier';

export interface PaymentRow {
  readonly referenceType: string;
  readonly referenceName: string;
  readonly referenceNumber: string | null;
  readonly referenceRow: string | null;
  readonly postingDate: string | null;
  readonly isAdvance: boolean;
  readonly amount: number;
  readonly costCenter: string | null;
  readonly remarks: string | null;
}

export interface InvoiceRow {
  readonly invoiceType: string;
  readonly invoiceNumber: string;
  readonly invoiceLabel: string | null;
  readonly invoiceDate: string | null;
  readonly dueDate: string | null;
  readonly amount: number;
  readonly outstandingAmount: number;
  readonly costCenter: string | null;
}

export interface Pair {
  readonly referenceType: string;
  readonly referenceName: string;
  readonly referenceRow?: string | null;
  readonly invoiceType: string;
  readonly invoiceNumber: string;
  readonly allocatedAmount: number;
  readonly unreconciledAmount?: number | null;
  readonly costCenter?: string | null;
  /** Only for a payment that is a return invoice: the day its credit or debit note is posted. */
  readonly debitOrCreditNotePostingDate?: string | null;
}

/** How many matched a side, counted up to 1 000, and what it was cut to. */
export interface SidePage {
  readonly total: number;
  readonly totalCapped: boolean;
  readonly limit: number;
}

export interface Entries {
  readonly payments: readonly PaymentRow[];
  readonly invoices: readonly InvoiceRow[];
  readonly paymentsPage: SidePage;
  readonly invoicesPage: SidePage;
}

/** A return invoice given as a payment makes a credit or debit note, which has a day of its own. */
export const isReturnSource = (type: string): boolean =>
  type === 'salesInvoice' || type === 'purchaseInvoice';

/** Today in the company's calendar, as `YYYY-MM-DD` (the server's default for the note's day). */
export const todayText = (): string =>
  new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Ho_Chi_Minh' }).format(
    new Date(),
  );

export const paymentKey = (row: PaymentRow | Pair): string =>
  `${row.referenceType}:${row.referenceName}:${row.referenceRow ?? ''}`;
export const invoiceKey = (row: InvoiceRow | Pair): string =>
  `${'invoiceType' in row ? row.invoiceType : ''}:${'invoiceNumber' in row ? row.invoiceNumber : ''}`;

export const PARTY_SOURCE: Record<PartyType, string> = {
  customer: 'documents/salesInvoice/options/customer',
  supplier: 'documents/purchaseInvoice/options/supplier',
};

export const dateOf = (value: string | null, language: string): string => {
  const match = /^(\d{4})-(\d{2})-(\d{2})/u.exec(value ?? '');
  if (!match) return '';
  return new Intl.DateTimeFormat(language, {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  }).format(new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3])));
};

/** A message the server sent with its refusal, if any. */
export function reasonOf(error: unknown): {
  readonly reason?: string;
  readonly metadata?: { applied?: number; notes?: unknown[] };
} {
  const reason = (error as { reason?: string } | null)?.reason;
  const metadata = (
    error as {
      payload?: {
        error?: { metadata?: { applied?: number; notes?: unknown[] } };
      };
    } | null
  )?.payload?.error?.metadata;
  return { reason, metadata };
}

/** The most a pair can carry: what is left of the payment and what the invoice still owes. */
export const capOf = (
  payment: PaymentRow | undefined,
  invoice: InvoiceRow | undefined,
): number =>
  Math.min(
    payment?.amount ?? Infinity,
    Math.abs(invoice?.outstandingAmount ?? Infinity),
  );
