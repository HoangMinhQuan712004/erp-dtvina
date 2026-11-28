/** One field an approved voucher may still be edited in. */
export interface AfterApprovalField {
  readonly key: string;
  readonly kind: 'text' | 'date' | 'costCenter' | 'account' | 'switch';
}

/**
 * The fields ERPNext marks `allow_on_submit` (`accounts/doctype/*.json`), the ones the server's `afterApproval` accepts on
 * an approved voucher (server/accounting/after-approval.ts). tests/client/after-approval-editor.test.tsx holds the two lists
 * together. The rows of the lines (an item's cost centre, a journal line's) are edited on the server only for now.
 */
export const AFTER_APPROVAL_FIELDS: Readonly<
  Record<string, readonly AfterApprovalField[]>
> = {
  salesInvoice: [
    { key: 'costCenter', kind: 'costCenter' },
    { key: 'poNo', kind: 'text' },
    { key: 'poDate', kind: 'date' },
    { key: 'additionalDiscountAccount', kind: 'account' },
  ],
  purchaseInvoice: [
    { key: 'costCenter', kind: 'costCenter' },
    { key: 'cashBankAccount', kind: 'account' },
    { key: 'writeOffAccount', kind: 'account' },
    { key: 'isOpening', kind: 'switch' },
  ],
  paymentEntry: [
    { key: 'costCenter', kind: 'costCenter' },
    { key: 'partyName', kind: 'text' },
  ],
  journalEntry: [
    { key: 'title', kind: 'text' },
    { key: 'payToRecdFrom', kind: 'text' },
  ],
};
