/** One field an approved voucher may still be edited in. */
export interface AllowOnSubmitField {
  readonly key: string;
  readonly kind: 'text' | 'date' | 'costCenter' | 'account' | 'switch';
}

export interface AllowOnSubmitSpec {
  /** The fields of the head. */
  readonly head: readonly AllowOnSubmitField[];
  /** The columns of a line table, by the server's line key. */
  readonly lines: Readonly<Record<string, readonly AllowOnSubmitField[]>>;
}

const costCenter = { key: 'costCenter', kind: 'costCenter' } as const;

/**
 * The fields ERPNext marks `allow_on_submit` in each doctype's JSON (`accounts/doctype/*.json`), the ones erp2 has a cell for.
 * They are the ones the server's `afterApproval` accepts on an approved voucher (server/accounting/after-approval.ts);
 * tests/client/allow-on-submit.test.tsx holds the two lists together. Frappe shows them as ordinary inputs on the submitted
 * form and the toolbar's primary button reads "Update"; the voucher views here do the same.
 */
export const ALLOW_ON_SUBMIT_FIELDS: Readonly<
  Record<string, AllowOnSubmitSpec>
> = {
  salesInvoice: {
    head: [
      { key: 'title', kind: 'text' },
      costCenter,
      { key: 'poNo', kind: 'text' },
      { key: 'poDate', kind: 'date' },
      { key: 'writeOffAccount', kind: 'account' },
      { key: 'additionalDiscountAccount', kind: 'account' },
    ],
    lines: {
      items: [
        { key: 'incomeAccount', kind: 'account' },
        costCenter,
        { key: 'discountAccount', kind: 'account' },
        { key: 'serviceStopDate', kind: 'date' },
      ],
      taxes: [{ key: 'accountHead', kind: 'account' }, costCenter],
    },
  },
  purchaseInvoice: {
    head: [
      { key: 'title', kind: 'text' },
      costCenter,
      { key: 'cashBankAccount', kind: 'account' },
      { key: 'writeOffAccount', kind: 'account' },
      { key: 'isOpening', kind: 'switch' },
    ],
    lines: {
      items: [
        { key: 'expenseAccount', kind: 'account' },
        costCenter,
        { key: 'serviceStopDate', kind: 'date' },
      ],
      taxes: [{ key: 'accountHead', kind: 'account' }, costCenter],
    },
  },
  paymentEntry: {
    head: [costCenter, { key: 'partyName', kind: 'text' }],
    lines: { deductions: [costCenter] },
  },
  journalEntry: {
    head: [
      { key: 'title', kind: 'text' },
      { key: 'payToRecdFrom', kind: 'text' },
    ],
    lines: { accounts: [costCenter] },
  },
};
