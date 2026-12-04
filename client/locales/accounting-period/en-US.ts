/** English words of B10: the accounting period, the period closing voucher, the closing balances, the immutable ledger; see `vi-VN.ts`. */

export const errors = {
  ACCOUNTING_PERIOD_DATES: 'The start date cannot be after the end date.',
  ACCOUNTING_PERIOD_FUTURE:
    'An accounting period cannot end in the future. Choose an end date up to today.',
  ACCOUNTING_PERIOD_OVERLAP:
    'This period overlaps another accounting period. Change its dates.',
  ACCOUNTING_PERIOD_DOCUMENT_TYPE:
    'This is not a document type that a period can close.',
  ACCOUNTING_PERIOD_CLOSED_DOCUMENT:
    'This date is inside a closed accounting period, so this document cannot be saved. Ask someone who holds the period’s exempted role.',
  ACCOUNTING_PERIOD_CLOSED:
    'This date is inside a closed accounting period. You cannot create or cancel entries in it.',
  ACCOUNTING_PCV_DATES: 'The start date of the period is after its end date.',
  ACCOUNTING_PCV_START_DATE:
    'The period must start the day after the last closed period, or on the first day of the fiscal year.',
  ACCOUNTING_PCV_PREVIOUS_NOT_COMPLETED:
    'The previous closing voucher is still being processed. Wait until it completes.',
  ACCOUNTING_PCV_PREVIOUS_NOT_CLOSED:
    'The previous fiscal year is not closed yet. Close it first.',
  ACCOUNTING_PCV_LATER_EXISTS:
    'A later closing voucher exists. Cancel it first.',
  ACCOUNTING_PCV_CLOSING_ACCOUNT:
    'The closing account must be a liability or equity account, not a group, and not frozen.',
  ACCOUNTING_PCV_CLOSING_ACCOUNT_CURRENCY:
    'The closing account must be in the company currency.',
  ACCOUNTING_PCV_NOT_PROCESSABLE:
    'This closing voucher cannot be processed in its current state.',
  ACCOUNTING_PERIOD_CLOSING_BOOKS:
    'The books are closed by a period closing voucher up to this date. You cannot add or change entries dated on or before it.',
  ACCOUNTING_PERIOD_CLOSING_OPENING:
    'Opening entries cannot be added once a period has been closed.',
  ACCOUNTING_IMMUTABLE_DELETE:
    'With the immutable ledger on, a cancelled document cannot be deleted.',
  ACCOUNTING_VOUCHER_LINKED:
    'Another document that is not cancelled still names this one. Cancel or delete that document first.',
};

export const catalogType = 'Accounting period';
export const catalogFields = {
  startDate: 'Start date',
  endDate: 'End date',
  exemptedRole: 'Exempted role',
  documentType: 'Document type',
  closed: 'Closed',
};
export const catalogLines = { closedDocuments: 'Closed documents' };

export const periodClosingVoucher = {
  title: 'Period closing voucher',
  fields: {
    transactionDate: 'Posting date',
    fiscalYear: 'Fiscal year',
    closingAccountHead: 'Closing account',
    stockValueDifference: 'Stock value difference',
    remarks: 'Remarks',
    gleProcessingStatus: 'Processing status',
    errorMessage: 'Error',
    periodEndDate: 'Period end date',
    periodStartDate: 'Period start date',
  },
  options: {
    gleProcessingStatus: {
      inProgress: 'In progress',
      completed: 'Completed',
      failed: 'Failed',
    },
  },
  followUps: {
    runClosing: 'Write the closing entries',
    finishCancel: 'Finish the cancellation',
  },
};
