/** English copy of the journal entry on the shared document frame (docs/design/accounting-ui.md, "Làm lại 2", job D). */

export const messages = {
  save: 'Save draft',
  saveApprove: 'Save and approve',
  kindsOther: 'Other',
  kindsOtherLabel: 'Other entry type',
  kinds: {
    journalEntry: 'Journal entry',
    bankEntry: 'Bank',
    cashEntry: 'Cash',
    openingEntry: 'Opening balance',
    writeOffEntry: 'Write off',
  },
  linesTitle: 'Entry lines',
  columns: {
    account: 'Account',
    party: 'Party',
    debit: 'Debit',
    credit: 'Credit',
  },
  rowLabel: 'Line {{number}}',
  addLine: 'Add line',
  partyNone: 'Not applicable',
  partyFor: {
    customer: 'Choose a customer',
    supplier: 'Choose a supplier',
  },
  reference: {
    noun: 'voucher',
    needAccount: 'Choose the account of the line first',
    needType: 'Choose the voucher type first',
  },
  needAccount: 'Choose an account first',
  moreTitle: 'More information',
  moreSummary: {
    bill: 'Bill {{no}}',
    opening: 'Opening',
    reversal: 'Reversal',
    custom: 'Own remark',
    none: 'None yet',
  },
  chequeTitle: 'Bank document',
  view: {
    cancelled: 'Entry cancelled',
    yes: 'Yes',
    bankRef: '{{no}}, dated {{date}}',
    paidTo: 'Paid to or received from',
    lineCount: '{{count}} lines',
  },
  balanceGone: 'The entry has no lines yet.',
  errors: {
    rows: 'Line {{row}}, {{field}}: {{message}}',
  },
  createFailed: 'The journal entry could not be saved.',
};
