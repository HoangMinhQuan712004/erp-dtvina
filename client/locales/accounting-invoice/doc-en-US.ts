/** The invoice form, view and payment dialog on the document frame (docs/design/accounting-ui.md, "Làm lại 2"). */

export const doc = {
  chargesLine:
    'Item {{item}}, tax row {{tax}}: {{taxable}} × {{rate}}% = {{amount}}',
  notDeductible: 'No',
  datePlaceholder: 'Pick a date',
  dueBeyond:
    'The due date is {{days}} day(s) past the payment terms, which allow up to {{date}}. Saving a draft works; only the credit controller may keep this date.',
  kinds: {
    label: 'Invoice type',
    sales: 'Sale',
    purchase: 'Purchase',
    return: 'Return',
    debitNote: 'Debit note',
  },
  items: {
    title: 'Items',
    add: 'Add item',
    row: 'Row {{row}}',
  },
  columns: {
    item: 'Item',
    qty: 'Qty',
    uom: 'UoM',
    rate: 'Rate',
    percent: 'Disc. %',
    amount: 'Amount',
    addDeduct: 'Add or deduct',
    vatDeductible: 'Deductible',
    chargeType: 'Charge type',
    account: 'Account',
    taxAmount: 'Tax',
    netAmount: 'Net',
    itemRow: 'Item row',
    taxRow: 'Tax row',
    taxable: 'Taxable amount',
    term: 'Term',
    scheduleAmount: 'Amount',
    mode: 'Mode',
    left: 'Left',
    paid: 'Paid',
    advanceAmount: 'Advance',
    allocated: 'Allocated here',
  },
  discount: {
    title: 'Invoice discount',
    percent: 'Discount %',
    amount: 'Discount (amount)',
  },
  row: 'Row',
  rowOf: {
    items: 'Item row {{row}}',
    taxes: 'Tax row {{row}}',
    paymentSchedule: 'Instalment {{row}}',
    advances: 'Advance {{row}}',
  },
  referenceRow: 'Row {{row}} of the source document',
  rowGroups: {
    accountsTax: 'Accounts and tax',
    lots: 'Batches and serials',
    asset: 'Asset',
    deferredRevenue: 'Deferred revenue',
    deferredExpense: 'Deferred expense',
    dimensions: 'Departments and projects',
  },
  bar: {
    dueShort: 'due {{date}}',
    summary: '{{count}} items',
  },
  terms: {
    title: 'Terms and advances',
  },
  progressPaid: 'Paid {{percent}}%',
  save: 'Save invoice',
  yes: 'Yes',
  cancelledNoBooks:
    'This invoice is cancelled: it no longer counts as money owed. Duplicate it to start again.',
  cancelled:
    'This invoice is cancelled and no longer posted. Duplicate it to make it again.',
  afterApproval: {
    costCenter: 'Cost centre',
  },
  totalHead: {
    payable: 'To pay',
    grandTotal: 'Grand total',
    returned: 'Refunded',
  },
};
