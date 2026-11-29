/** English words of the controls of B8: the frozen date, the credit and overdue limits, the opening invoice tool; see `vi-VN.ts`. */

export const errors = {
  ACCOUNTING_PE_ACCOUNT_MONEY_TYPE:
    'The money account must be a cash or bank account. This one is not.',
  ACCOUNTING_FROZEN_POSTING:
    'The books are frozen up to this date. You may not add or change entries dated on or before it.',
  ACCOUNTING_FROZEN_CANCEL:
    'The books are frozen up to this date. You may not cancel entries dated on or before it.',
  ACCOUNTING_FROZEN_UNRECONCILE:
    'The books are frozen up to the date of this voucher, so it cannot be unreconciled.',
  ACCOUNTING_CREDIT_LIMIT_EXCEEDED:
    'This customer would owe more than the credit limit. Ask a credit controller to approve it, or raise the limit.',
  ACCOUNTING_CREDIT_LIMIT_BELOW_OUTSTANDING:
    'The credit limit cannot be lower than what the customer already owes.',
  ACCOUNTING_OVERDUE_LIMIT_EXCEEDED:
    'This customer has overdue invoices above the allowed amount. Collect them first, or ask for approval.',
  ACCOUNTING_RECON_NOTE_FORBIDDEN:
    'You may not create and approve the journal entry that this credit or debit note needs, so nothing was reconciled.',
  ACCOUNTING_OPENING_NO_ROWS: 'Add at least one invoice.',
  ACCOUNTING_OPENING_TOO_MANY_ROWS:
    'There are too many rows in one request. Split the list.',
  ACCOUNTING_OPENING_KEY_SCOPE:
    'This request key was already used for another request.',
  ACCOUNTING_OPENING_TYPE_INVALID:
    'The invoice type must be sales or purchase.',
  ACCOUNTING_OPENING_ROW_QTY: 'The quantity must be more than zero.',
  ACCOUNTING_OPENING_ROW_PARTY_REQUIRED: 'Choose the customer or supplier.',
  ACCOUNTING_OPENING_ROW_PARTY_NOT_FOUND:
    'The customer or supplier was not found.',
  ACCOUNTING_OPENING_ROW_PARTY_AMBIGUOUS:
    'More than one customer or supplier has this name. Choose by code.',
  ACCOUNTING_OPENING_ROW_AMOUNT_REQUIRED: 'Enter the outstanding amount.',
  ACCOUNTING_OPENING_ROW_ACCOUNT_REQUIRED:
    'There is no temporary account to post the opening balance to. Create one first.',
  ACCOUNTING_OPENING_ROW_ACCOUNT_NOT_TEMPORARY:
    'The opening account must be of type Temporary.',
  ACCOUNTING_OPENING_ROW_COST_CENTER_REQUIRED: 'Choose the cost centre.',
  ACCOUNTING_OPENING_SUPPLIER_GROUP_REQUIRED:
    'To create missing suppliers, choose the supplier group they belong to.',
  ACCOUNTING_OPENING_RUN_NOT_FOUND: 'This run was not found.',
  ACCOUNTING_OPENING_ROW_FAILED: 'This row could not be made.',
  ACCOUNTING_REPORTS_FORBIDDEN: 'You may not view the accounting reports.',
  ACCOUNTING_REPORT_DATE_ORDER: 'The start date is after the end date.',
  ACCOUNTING_REPORT_ACCOUNT_NOT_FOUND:
    'An account in the filter was not found.',
  ACCOUNTING_REPORT_CURSOR_INVALID:
    'This page link is no longer valid. Open the report again.',
  ACCOUNTING_REPORT_FISCAL_YEAR_REQUIRED: 'Choose a fiscal year.',
  ACCOUNTING_REPORT_FISCAL_YEAR_NOT_FOUND: 'The fiscal year was not found.',
  ACCOUNTING_REPORT_AGEING_RANGE:
    'The ageing ranges must be days that grow, such as 30, 60, 90, 120.',
  ACCOUNTING_REPORT_TOO_LARGE:
    'The report has too many rows to show. Narrow the filters or export it to Excel.',
  ACCOUNTING_REPORT_PAGE_TOO_DEEP:
    'This page is too deep to open directly. Narrow the filters by date or account, or export it to Excel.',
};

export const permissions = {
  openingInvoices: 'Opening invoices tool',
  reports: 'Accounting reports',
  reportActions: {
    view: 'View',
    finalizeTaxReturn: 'Finalize a tax return',
  },
};
