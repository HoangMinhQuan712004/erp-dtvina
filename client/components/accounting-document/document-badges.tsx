import type { ReactElement, ReactNode } from 'react';

import { InvoiceStatusBadge } from './payment-status';
import { useLedgerEntries } from './ledger';
import { PostingStatusBadge } from './posting-status';

const textOf = (value: unknown): string =>
  typeof value === 'string' ? value : '';

/**
 * The chips in the head of an accounting document's drawer, one rule for every accounting document
 * (`.agents/rules/components.md`, "Chips ở đầu phiếu kế toán"):
 *
 * - the document's own status is the page's status control, never drawn again here;
 * - the payment status (`payment`) shows only once the document is approved, and says nothing more than "Chưa trả / Trả một
 *   phần / Đã trả …";
 * - posting shows only while it is waiting for the background job or has failed: a posting that went through is the normal
 *   state and gets no chip (the Bút toán tab holds the entries).
 *
 * `children` are the document's own extra chips (a journal entry's "Phiếu đảo").
 */
export function AccountingDocumentBadges({
  type,
  recordId,
  record,
  payment = false,
  children,
}: {
  /** The document type the ledger is read for (`salesInvoice`, `journalEntry`…). */
  readonly type: string;
  readonly recordId: string;
  readonly record: Readonly<Record<string, unknown>>;
  /** The document has a payment status (an invoice). */
  readonly payment?: boolean;
  readonly children?: ReactNode;
}): ReactElement {
  const status = textOf(record.status);
  const read = useLedgerEntries(type, recordId, {
    active: status !== 'draft' && status !== 'returned',
    version: Date.parse(textOf(record.updatedAt)) || 0,
  });
  return (
    <>
      {payment && status === 'approved' ? (
        <InvoiceStatusBadge record={record} size='sm' />
      ) : null}
      {children}
      <PostingStatusBadge status={read.data?.data.postingStatus ?? undefined} />
    </>
  );
}
