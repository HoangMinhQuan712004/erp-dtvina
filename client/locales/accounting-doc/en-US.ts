/** English words of the shared accounting document frame (docs/design/accounting-ui.md, "Làm lại 2"). */

export const messages = {
  required: 'Required',
  shortcuts: {
    title: 'Shortcuts',
    tab: 'Tab next cell, Shift Tab previous cell',
    addRow: 'Tab in the last cell adds a row',
    enter: 'Enter in a number cell goes to the next cell',
    expand: 'Ctrl Enter opens or closes the row',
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
    add: 'Add row',
    addHint: 'Tab in the last cell also adds a row',
    expand: 'Open row details',
    collapse: 'Close',
    duplicate: 'Copy row',
    remove: 'Remove row',
    removed: 'Row removed',
    undo: 'Undo',
    index: '#',
    count: '{{count}} rows',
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
