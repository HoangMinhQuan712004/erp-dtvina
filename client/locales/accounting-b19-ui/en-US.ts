/** U-B19 screen words: deferred revenue and expense; the server's field, error and notice words are in `accounting-b19`. See `vi-VN.ts`. */

/** `accounting.deferred`. */
export const deferred = {
  schedule: {
    period: 'Period',
    amount: 'Amount',
    journal: 'Journal entry',
  },
  process: {
    new: 'Add deferral run',
    newTitle: 'New deferral run',
    created: 'Deferral run created',
    createFailed: 'The deferral run could not be created',
    infoTab: 'Details',
    cancelNote: 'Cancelling a deferral run reverses the periods it booked; they are booked again by a later run.',
    save: 'Save draft',
    saveApprove: 'Save and approve',
  },
  run: {
    failed: 'The result of the run could not be read. Open it again.',
    invoice: 'Invoice',
    item: 'Item',
    bookingsTitle: 'Periods booked',
    emptyTitle: 'No period booked',
    emptyText: 'This run has not booked any period.',
  },
};
