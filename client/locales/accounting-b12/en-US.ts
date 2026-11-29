/** English words of B12 (server part): the tax category and rule, the repost tools and the ledger merge; see `vi-VN.ts`. */

export const errors = {
  ACCOUNTING_TAX_CATEGORY_NAME_TAKEN: 'A tax category with this name exists.',
  ACCOUNTING_TAX_RULE_TEMPLATE_REQUIRED:
    'Choose the taxes and charges template this rule picks.',
  ACCOUNTING_TAX_RULE_DATES: 'The end date cannot be before the start date.',
  ACCOUNTING_TAX_RULE_CONFLICT:
    'Another tax rule has the same conditions and the same priority. Change the priority or a condition.',
  ACCOUNTING_TAX_TEMPLATE_CATEGORY_USED:
    'Another template of this kind already serves this tax category. Only one template is allowed for each tax category.',
  ACCOUNTING_TAX_PARTY_NOT_FOUND: 'The customer or supplier does not exist.',
  ACCOUNTING_REPOST_NO_VOUCHERS: 'Add at least one voucher to repost.',
  ACCOUNTING_REPOST_TOO_MANY: 'A repost takes at most 50 vouchers.',
  ACCOUNTING_REPOST_TYPE_NOT_ALLOWED:
    'This type of voucher is not allowed for reposting. Add it to the allowed types in the Accounts Settings.',
  ACCOUNTING_REPOST_DUPLICATE: 'A voucher is listed twice.',
  ACCOUNTING_REPOST_VOUCHER_NOT_FOUND: 'The voucher does not exist.',
  ACCOUNTING_REPOST_VOUCHER_NOT_APPROVED:
    'Only an approved voucher can be reposted.',
  ACCOUNTING_REPOST_PERIOD_CLOSED:
    'A voucher is dated in a fiscal year that is already closed.',
  ACCOUNTING_REPOST_IN_PROGRESS:
    'The repost is running. Wait until it ends.',
  ACCOUNTING_REPOST_FINISHED:
    'The repost is already completed or cancelled and cannot be started again.',
  ACCOUNTING_REPOST_NOT_APPROVED: 'Approve the repost before starting it.',
  ACCOUNTING_REPOST_PAYMENT_TYPE:
    'Only a sales invoice, purchase invoice, journal entry or payment entry has payment ledger rows, and every voucher must be of the chosen type.',
  ACCOUNTING_MERGE_ACCOUNT_LOCKED:
    'The account to merge into cannot be changed after the record is saved.',
  ACCOUNTING_MERGE_BALANCE:
    'After the merge the balance would be on the wrong side for this account (its “Balance must be” setting).',
  ACCOUNTING_MERGE_CLOSING_RUNNING:
    'A period closing voucher is being processed. Wait for it to end before merging accounts.',
  ACCOUNTING_MERGE_IN_PROGRESS:
    'The merge is running or already finished. Wait, or there is nothing left to merge.',
  ACCOUNTING_MERGE_NOT_IDLE:
    'The system is in use: entries were written in the last 5 minutes. Try again later.',
  ACCOUNTING_MERGE_ROW_DUPLICATE: 'An account is listed twice.',
  ACCOUNTING_MERGE_ROW_TARGET:
    'Only an account with the same group flag, root type and, for a ledger account, account type can be merged.',
  ACCOUNTING_MERGE_SAME_ACCOUNT: 'An account cannot be merged into itself.',
};

export const catalogTypes = {
  taxCategory: 'Tax category',
  taxRule: 'Tax rule',
  ledgerMerge: 'Ledger merge',
};

export const catalogFields = {
  salesTaxTemplate: 'Sales taxes and charges template',
  purchaseTaxTemplate: 'Purchase taxes and charges template',
  taxCategory: 'Tax category',
  customer: 'Customer',
  supplier: 'Supplier',
  fromDate: 'From date',
  toDate: 'To date',
  priority: 'Priority',
  accountName: 'Account name',
  merged: 'Merged',
  error: 'Error',
  mergeStartedAt: 'Started at',
  ledgerMergeStatus: 'Status',
};

export const catalogLines = {
  mergeAccounts: 'Accounts to merge',
};

export const catalogOptions = {
  taxType: { sales: 'Sales', purchase: 'Purchase' },
  ledgerMergeStatus: {
    pending: 'Pending',
    success: 'Success',
    partialSuccess: 'Partial success',
    error: 'Error',
  },
};

const rowFields = {
  voucherType: 'Voucher type',
  voucherNo: 'Voucher',
  voucherNumber: 'Voucher number',
  status: 'Status',
  traceback: 'Error',
};
const rowOptions = {
  pending: 'Pending',
  running: 'Running',
  reposted: 'Reposted',
  skipped: 'Skipped',
  failed: 'Failed',
};

export const repostAccountingLedger = {
  title: 'Repost accounting ledger',
  lines: { vouchers: 'Vouchers' },
  fields: {
    deleteCancelledEntries: 'Delete cancelled entries',
    repostStatus: 'Status',
    errorLog: 'Error log',
    ...rowFields,
  },
  options: {
    repostStatus: {
      queued: 'Queued',
      inProgress: 'In progress',
      partiallyReposted: 'Partially reposted',
      completed: 'Completed',
      failed: 'Failed',
      cancelled: 'Cancelled',
    },
    status: rowOptions,
  },
  followUps: { runRepost: 'Repost the vouchers' },
};

export const repostPaymentLedger = {
  title: 'Repost payment ledger',
  lines: { repostVouchers: 'Vouchers' },
  fields: {
    postingDate: 'Posting date',
    voucherType: 'Voucher type',
    addManually: 'Add vouchers manually',
    repostStatus: 'Status',
    repostErrorLog: 'Error log',
    voucherNo: 'Voucher',
    voucherNumber: 'Voucher number',
    status: 'Status',
    traceback: 'Error',
  },
  options: {
    voucherType: {
      salesInvoice: 'Sales invoice',
      purchaseInvoice: 'Purchase invoice',
      journalEntry: 'Journal entry',
      paymentEntry: 'Payment entry',
    },
    repostStatus: {
      queued: 'Queued',
      completed: 'Completed',
      failed: 'Failed',
    },
    status: rowOptions,
  },
  followUps: { runRepost: 'Repost the payment ledger' },
};
