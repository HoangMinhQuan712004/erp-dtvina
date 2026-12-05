/** English words of the shared accounting document frame (docs/design/accounting-ui.md, "Làm lại 2"). */

export const messages = {
  required: 'Required',
  scrollMain: 'Document details',
  scrollSide: 'Totals and line details',
  shortcuts: {
    title: 'Shortcuts',
    tab: 'Tab next cell, Shift Tab previous cell',
    addRow: 'Tab in the last cell adds a row',
    enter: 'Enter in a number cell goes to the next cell',
    expand:
      'Ctrl Enter opens or closes the details of a row; ↑ ↓ on the row number move between rows',
    duplicate: 'Ctrl D copies the row',
    remove: 'Alt Delete removes the row',
    save: 'Ctrl S saves',
  },
  leave: {
    title: '{{count}} unsaved changes on this document',
    saveAndClose: 'Save draft and close',
    discard: 'Discard changes',
    stay: 'Stay',
  },
  lines: {
    hiddenColumns: 'Hidden columns',
    columns: {
      description: 'Drag to reorder, choose which columns show and their width.',
      open: 'Column settings',
      resize: 'Drag to resize column',
    },
    add: 'Add row',
    addHint: 'Tab in the last cell also adds a row',
    expand: 'Open row details',
    duplicate: 'Copy row',
    remove: 'Remove row',
    removed: 'Row removed',
    undo: 'Undo',
    index: '#',
    count: '{{count}} rows',
  },
  details: {
    region: 'Row details',
    position: 'Row {{number}} of {{total}}',
    prev: 'Previous row',
    next: 'Next row',
    close: 'Close',
    done: 'Done',
    editable: 'Editable',
    afterSubmit: 'Editable after approval',
    failure: 'Failure',
    seeAll: 'See all',
    info: 'Information',
    changedChip: 'Edited',
    locked: 'The document is approved, you cannot edit it',
    empty: 'Nothing more on this row',
    discardTitle: 'Discard the edits?',
    discardText: 'This row has edited cells that are not saved yet.',
    keep: 'Keep editing',
    discard: 'Discard edits',
  },
  balance: {
    debit: 'Total debit',
    credit: 'Total credit',
    difference: 'Difference',
    balanced: 'Balanced',
    both: 'Debit and credit',
    debitOver: 'Debit is more than credit.',
    creditOver: 'Credit is more than debit.',
    mustBalance: 'It has to balance before it can be posted.',
    add: 'Add balancing line {{amount}}',
  },
  totals: {
    discount: 'Extra discount',
    words: 'In words: {{words}}',
  },
  bar: {
    edited_one: '{{count}} cell changed, not saved',
    edited_other: '{{count}} cells changed, not saved',
    errors_one: '{{count}} thing to fix before saving',
    errors_other: '{{count}} things to fix before saving',
    discard: 'Discard changes',
    saving: 'Saving…',
    more: 'More ways to save',
    goToTotal: 'Go to the total',
  },
  errors: {
    title_one: 'Not saved, {{count}} thing to fix',
    title_other: 'Not saved, {{count}} things to fix',
  },
  fold: {
    open: 'Open {{title}}',
    close: 'Close {{title}}',
  },
  view: {
    cancelledTitle: 'Cancelled',
  },
  lock: {
    edit: 'Edit posting date and time',
    relock: 'Back to today',
    time: 'Posting time',
  },
  dialog: {
    cancel: 'Cancel',
    close: 'Close',
  },
};

/** The same words in other languages are `Record`-shaped copies of this one (tests/client/app-locale-coverage). */
export type DocMessages = typeof messages;
