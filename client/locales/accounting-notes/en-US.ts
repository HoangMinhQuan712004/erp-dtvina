/** English copy of the notes to the financial statements (B09): the catalog, and the screen to write and read them. */

export const catalogTypes = {
  financialNote: 'Notes to the financial statements',
};

export const catalogFields = {
  fiscalYear: 'Fiscal year',
  noteForm: 'Notes form',
  noteState: 'Status',
  finalizedAt: 'Finalized at',
  finalizedById: 'Finalized by',
  noteVersion: 'Revision',
};

export const catalogOptions = {
  noteForm: {
    b09dnn: 'B09-DNN',
    b09dnnklt: 'B09-DNNKLT',
    b09dnsn: 'B09-DNSN',
    b09dn: 'B09-DN',
    b09dnklt: 'B09-DNKLT',
    b09aq1: 'B09a-DN interim, quarter I',
    b09aq2: 'B09a-DN interim, quarter II',
    b09aq3: 'B09a-DN interim, quarter III',
    b09aq4: 'B09a-DN interim, quarter IV',
  },
  noteState: { draft: 'Draft', final: 'Final' },
};

export const catalogScreens = {
  financialNote: {
    title: 'Notes to the financial statements',
    description:
      "The notes (B09) of each fiscal year, on the form of that year's statement basis. Figures come from the ledger; the text, and the figures the ledger does not hold, are typed by the person who writes the notes.",
    new: 'Write notes',
    newTitle: 'Write notes',
    emptyTitle: 'No notes yet',
    emptyText: 'Pick a fiscal year to write the first notes.',
  },
};

export const screen = {
  hints: {
    noLender:
      'Typed by hand because a line on the loan account names no lender. Set the loan account type to "Payable" and choose the lender on each entry, and the figure is read from the ledger.',
  },
  exportExcel: 'Export to Excel',
  tab: 'Notes',
  state: { draft: 'Draft', final: 'Final' },
  finalize: 'Finalize notes',
  reopen: 'Reopen',
  finalizeAsk: 'Finalize these notes?',
  finalizeText:
    'The figures are kept and can no longer be changed. The final notes of this year give the "Opening" and "Prior year" columns of next year\'s notes.',
  reopenAsk: 'Reopen these notes?',
  reopenText:
    'The notes go back to "Draft" and can be edited. Next year\'s notes that already used them need a second look.',
  eyebrow: 'Notes',
  keep: 'Keep as is',
  cancel: 'Close',
  unit: 'Unit: dong',
  fromLedger: 'The "Opening" and "Prior year" columns come from the ledger.',
  fromPriorNote:
    'The "Opening" and "Prior year" columns come from the final notes of the year before.',
  typed: 'Typed',
  typedName: 'Line name',
  textPlaceholder: 'Type the text',
  amountPlaceholder: 'Type a figure',
  saving: 'Saving',
  saved: 'Saved',
  finalized: 'Notes finalized.',
  reopened: 'Notes reopened.',
  checkTitle: 'Figures of the notes that do not agree with the statements',
  checkLine: '{{label}} ({{column}}): notes {{note}}, statement {{statement}}',
  loadFailed: 'The notes could not be loaded.',
  failed: 'Not saved. Try again.',
  stale:
    'Someone else changed these notes. They were reloaded: type your last change again.',
  empty: 'This form has no content.',
  noName: '(no name yet)',
};
