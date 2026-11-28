import {
  DOCUMENT_STATUSES,
  type DocumentStatus,
} from '#components/document-status';

/**
 * The one status an invoice shows (docs/design/accounting-ui.md 4 and 5): while it is a draft, in review, returned or
 * cancelled, the document's own status in its own colour; once approved, the payment status the server works out, in the
 * five colours the project owner chose ("Chỗ cần chủ dự án chọn" 1). "Quá hạn" is not a status: it is a red word beside the
 * label, and the label itself says what was paid ("Chưa trả" or "Trả một phần").
 */

export type PaymentTone = 'unpaid' | 'partly' | 'paid' | 'return' | 'noted';

export interface InvoiceStatusView {
  /** The document status when the invoice is not approved (or is approved with no payment status yet). */
  readonly document?: DocumentStatus;
  /** The payment status label's key and colour, once approved. */
  readonly payment?: {
    readonly key:
      | 'unpaid'
      | 'partlyPaid'
      | 'paid'
      | 'return'
      | 'creditNoteIssued'
      | 'debitNoteIssued';
    readonly tone: PaymentTone;
  };
  readonly overdue: boolean;
}

const isDocumentStatus = (value: unknown): value is DocumentStatus =>
  DOCUMENT_STATUSES.includes(value as DocumentStatus);

const num = (value: unknown): number => {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : 0;
};

/**
 * What to draw for an invoice record. A server "overdue" replaces unpaid and partly paid, so which of the two it was is read
 * from the figures: something already paid means partly paid.
 */
export function invoiceStatusOf(
  record: Readonly<Record<string, unknown>>,
): InvoiceStatusView | undefined {
  if (!isDocumentStatus(record.status)) return undefined;
  if (record.status !== 'approved') return { document: record.status, overdue: false };
  const payment =
    typeof record.paymentStatus === 'string' ? record.paymentStatus : '';
  switch (payment) {
    case 'unpaid':
      return { payment: { key: 'unpaid', tone: 'unpaid' }, overdue: false };
    case 'partlyPaid':
      return { payment: { key: 'partlyPaid', tone: 'partly' }, overdue: false };
    case 'overdue': {
      const owed = Math.abs(num(record.outstandingAmount));
      const total = Math.abs(num(record.grandTotal));
      const partly = total > 0 && owed < total;
      return {
        payment: partly
          ? { key: 'partlyPaid', tone: 'partly' }
          : { key: 'unpaid', tone: 'unpaid' },
        overdue: true,
      };
    }
    case 'paid':
      return { payment: { key: 'paid', tone: 'paid' }, overdue: false };
    case 'return':
      return { payment: { key: 'return', tone: 'return' }, overdue: false };
    case 'creditNoteIssued':
    case 'debitNoteIssued':
      return {
        payment: { key: payment, tone: 'noted' },
        overdue: false,
      };
    default:
      return { document: 'approved', overdue: false };
  }
}

