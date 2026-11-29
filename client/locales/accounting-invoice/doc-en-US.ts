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
  chooseParty: {
    sales: 'Pick the customer before adding items.',
    purchase: 'Pick the supplier before adding items.',
  },
  items: {
    title: 'Items',
    add: 'Add item',
    row: 'Row {{row}}',
  },
  columns: {
    item: 'Item',
    qty: 'Qty',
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
  bar: {
    summary: '{{count}} items',
  },
  terms: {
    title: 'Terms and advances',
  },
  saveApprove: 'Save and approve',
  progressPaid: 'Paid {{percent}}%',
  save: 'Save invoice',
  yes: 'Yes',
  cancelled:
    'This invoice is cancelled and no longer posted. Duplicate it to make it again.',
  afterApproval: {
    costCenter: 'Cost centre',
    discountAccount: 'Discount account',
  },
  totalHead: {
    payable: 'To pay',
    grandTotal: 'Grand total',
    returned: 'Refunded',
  },
};

export const payDialog = {
  title: 'Record payment',
  refund: 'Refund',
  save: 'Create payment',
  saveRefund: 'Create refund',
  amount: 'Amount',
  date: 'Date',
  account: 'Account',
  accountReceive: 'Money in to account',
  accountPay: 'Money out of account',
  accountRequired: 'Pick the money account.',
  amountRequired: 'Enter an amount above 0.',
  tooMuch: 'More than what is owed.',
  note: 'Creates a draft, not yet posted.',
  owedBack: '{{number}} is to be paid back {{amount}}.',
  owed: '{{number}} still owes {{amount}}.',
  open: 'Open payment',
};
