/** One field an approved voucher may still be edited in. */
export interface AllowOnSubmitField {
  readonly key: string;
  /** `extra`: the project or an accounting dimension (its `fieldname`), picked from their own lists. */
  readonly kind: 'text' | 'date' | 'costCenter' | 'account' | 'switch' | 'extra';
}

export interface AllowOnSubmitSpec {
  /** The fields of the head. */
  readonly head: readonly AllowOnSubmitField[];
  /** The columns of a line table, by the server's line key. */
  readonly lines: Readonly<Record<string, readonly AllowOnSubmitField[]>>;
}

const costCenter = { key: 'costCenter', kind: 'costCenter' } as const;

/**
 * The project and the accounting dimensions of an invoice, its lines and its taxes. ERPNext marks `project` `allow_on_submit` in both
 * invoices and their item and tax tables; a dimension's field is `allow_on_submit` when the voucher type is one the Repost Accounting
 * Ledger Settings allow (`accounting_dimension.py:157`). The provider adds one cell after the project for each dimension the company has on (`allow-on-submit.tsx`).
 */
export const EXTRA_CELLS: readonly AllowOnSubmitField[] = [
  { key: 'project', kind: 'extra' },
];

/**
 * The fields ERPNext marks `allow_on_submit` in each doctype's JSON (`accounts/doctype/*.json`), the ones erp2 has a cell for.
 * They are the ones the server's `afterApproval` accepts on an approved voucher (server/accounting/after-approval.ts);
 * tests/client/allow-on-submit.test.tsx holds the two lists together. Frappe shows them as ordinary inputs on the submitted
 * form and the toolbar's primary button reads "Update"; the voucher views here do the same.
 */
export const ALLOW_ON_SUBMIT_FIELDS: Readonly<
  Record<string, AllowOnSubmitSpec>
> = {
  // `title` is no cell of an erp2 invoice (ERPNext's title is the party's name, made by the form) and a sales invoice has no
  // `write_off_account` (it belongs to the POS write-off): both are left out, as a field with no cell is.
  salesInvoice: {
    head: [
      costCenter,
      { key: 'poNo', kind: 'text' },
      { key: 'poDate', kind: 'date' },
      { key: 'additionalDiscountAccount', kind: 'account' },
      ...EXTRA_CELLS,
    ],
    lines: {
      items: [
        { key: 'incomeAccount', kind: 'account' },
        costCenter,
        { key: 'discountAccount', kind: 'account' },
        { key: 'serviceStopDate', kind: 'date' },
        ...EXTRA_CELLS,
      ],
      taxes: [{ key: 'accountHead', kind: 'account' }, costCenter, ...EXTRA_CELLS],
    },
  },
  purchaseInvoice: {
    head: [
      costCenter,
      { key: 'cashBankAccount', kind: 'account' },
      { key: 'writeOffAccount', kind: 'account' },
      { key: 'isOpening', kind: 'switch' },
      // Imported goods: when the VAT was paid and by which slip, known after approval (drawn only on an import invoice).
      { key: 'importVatPaidDate', kind: 'date' },
      { key: 'importTaxReceiptNo', kind: 'text' },
      ...EXTRA_CELLS,
    ],
    lines: {
      items: [
        { key: 'expenseAccount', kind: 'account' },
        costCenter,
        { key: 'serviceStopDate', kind: 'date' },
        ...EXTRA_CELLS,
      ],
      taxes: [{ key: 'accountHead', kind: 'account' }, costCenter, ...EXTRA_CELLS],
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
