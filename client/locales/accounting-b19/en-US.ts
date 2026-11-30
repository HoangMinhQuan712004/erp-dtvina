/** B19 words (server part): deferred revenue and expense, the deferral run and its errors; see `vi-VN.ts`. */

export const errors = {
  ACCOUNTING_DEFERRED_ACCOUNT_REQUIRED: 'Choose the deferred revenue or expense account of the row, or set the default one on the item or the company.',
  ACCOUNTING_DEFERRED_ACCOUNT_INVALID: 'The deferred account must be a ledger account in use.',
  ACCOUNTING_DEFERRED_DATES_REQUIRED: 'Enter the service start and end dates of a deferred row.',
  ACCOUNTING_DEFERRED_START_AFTER_END: 'The service start date cannot be after the service end date.',
  ACCOUNTING_DEFERRED_END_BEFORE_POSTING: 'The service end date cannot be before the posting date of the invoice.',
  ACCOUNTING_DEFERRED_STOP_BEFORE_START: 'The service stop date cannot be before the service start date.',
  ACCOUNTING_DEFERRED_STOP_AFTER_END: 'The service stop date cannot be after the service end date.',
  ACCOUNTING_DEFERRED_STOP_CHANGED: 'The service stop date cannot be changed once it is set.',
  ACCOUNTING_DEFERRED_REPOST_BLOCKED: 'An invoice with deferred revenue or expense cannot be posted again.',
  ACCOUNTING_DEFERRED_PROCESS_DATES: 'The end date cannot be before the start date.',
  ACCOUNTING_DEFERRED_PROCESS_MANUAL: 'A deferral run cannot be made by hand while automatic booking is on. Turn off “Book due periods on their own” in the accounting setup and try again.',
  ACCOUNTING_DEFERRED_PROCESS_FAILED: 'The deferral run could not book some rows; see the list of errors of the run.',
  ACCOUNTING_DEFERRED_CALLER: 'There is no person to make the deferral run for.',
  ACCOUNTING_DEFERRED_SCHEDULE_TYPE: 'The invoice has no deferred rows.',
  ACCOUNTING_SETTINGS_DEFERRED_BASIS: 'Book deferred entries based on must be days or months.',
};

/** The deferred cells of an invoice row (`accounting.invoice.fields`). */
export const invoiceFields = {
  enableDeferredRevenue: 'Defer revenue',
  deferredRevenueAccount: 'Deferred revenue account',
  enableDeferredExpense: 'Defer expense',
  deferredExpenseAccount: 'Deferred expense account',
  serviceStartDate: 'Service start date',
  serviceEndDate: 'Service end date',
  serviceStopDate: 'Service stop date',
};

export const processDeferred = {
  title: 'Deferral run',
  fields: {
    type: 'Type',
    startDate: 'Start date',
    endDate: 'End date',
    postingDate: 'Posting date',
    account: 'Deferred account',
  },
  options: {
    type: {
      income: 'Deferred revenue',
      expense: 'Deferred expense',
    },
  },
};

/** The notice of a run that left rows unbooked; merged into `accounting.notices` by the locale index. */
export const notices = {
  deferredFailed: {
    name: 'Deferred accounting run failed',
    trigger: 'A deferral run could not book some invoice rows',
    recipients: 'The person who made the run (the person of the company for the hourly job)',
    rule: 'Inbox, and email when the person has an address. The rows that failed are tried again by the next run.',
    title: 'Deferral run {{number}} could not book every row',
    body: 'The deferral {{type}} run {{number}} up to {{endDate}} left {{count}} rows unbooked:\n{{errors}}',
  },
  variables: {
    endDate: 'End date of the run',
    count: 'Rows that failed',
    errors: 'The rows that failed and why',
  },
};
