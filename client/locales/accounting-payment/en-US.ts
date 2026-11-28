/** English words of the payment entry screens and the reconciliation tool (docs/design/accounting-ui.md 6, 7.3, 7.4). */

const kindLabels = (receive: string, pay: string, transfer: string) => ({
  receive,
  pay,
  internalTransfer: transfer,
});

export const messages = {
  title: 'Payment entries',
  description:
    'Receive money from customers, pay suppliers and move money between accounts. Approving posts to the books.',
  new: 'New payment entry',
  newTitle: 'New payment entry',
  newFrom: {
    receive: 'Record a receipt',
    pay: 'Record a payment',
  },
  searchPlaceholder: 'Search number, party, reference',
  emptyTitle: 'No payment entries yet',
  emptyText:
    'Make a receipt when a customer pays, a payment when you pay a supplier.',
  noCreate: 'You may not make payment entries.',
  save: 'Save draft',
  saveFirstFailed:
    'The latest edits could not be saved, so nothing was approved.',
  created: 'Payment entry {{number}} made',
  createFailed: 'The payment entry could not be made.',
  prefillFailed:
    'The invoice could not be read to fill the form. You can type it in.',
  fromNote:
    'Made from invoice {{number}}. After approval you return to the invoice.',
  unallocatedOn: '{{amount}} not allocated to an invoice',
  kinds: kindLabels('Receipt', 'Payment', 'Internal transfer'),
  tabs: {
    details: 'Details',
    all: 'All',
    unallocated: 'Not fully allocated',
    unallocatedTitle: 'Approved vouchers with money still unallocated',
  },
  suggest: { thisMonth: 'Posted this month' },
  afterApproval: {
    title: 'Edit after approval',
    hint: 'An approved voucher can change only these fields. A cost centre or an account writes the ledger again; the others change the voucher only.',
    none: 'None',
    save: 'Save changes',
    reset: 'Discard changes',
    close: 'Close',
    saved: 'Saved. The ledger was updated where needed.',
    failed: 'Could not save',
  },
  columns: {
    kind: 'Kind',
    postingDate: 'Posting date',
    party: 'Party',
    amount: 'Amount',
    unallocated: 'Unallocated',
    chequeNo: 'Bank reference',
    document: 'Document',
    due: 'Due',
    outstanding: 'Outstanding',
    outstandingAtEntry: 'Owed when the entry was made',
    allocated: 'Allocated',
    total: 'Total',
    deductionAmount: 'Amount',
    rate: 'Rate',
    taxAmount: 'Tax',
  },
  labels: {
    paidFrom: kindLabels(
      "Customer's receivable account",
      'Money goes out of account',
      'Transfer from account',
    ),
    paidTo: kindLabels(
      'Money comes into account',
      "Supplier's payable account",
      'Transfer to account',
    ),
    paidAmount: kindLabels('Amount received', 'Amount paid', 'Amount sent'),
    receivedAmount: kindLabels(
      'Amount received',
      'Amount paid',
      'Amount received',
    ),
    chequeNo: kindLabels(
      'Bank reference no.',
      'Bank reference no.',
      'Bank reference no.',
    ),
    chequeDate: kindLabels(
      'Bank reference date',
      'Bank reference date',
      'Bank reference date',
    ),
  },
  partyTitle: { receive: 'Received from', pay: 'Paid to' },
  partyHint: {
    receive: "Pick the customer. The customer's receivable account fills in.",
    pay: "Pick the supplier. The supplier's payable account fills in.",
    internalTransfer: '',
  },
  moneyTitle: {
    receive: 'Where the money goes and how much',
    pay: 'Where the money comes from and how much',
    internalTransfer: 'From where to where',
  },
  moneyHint: {
    receive:
      "Pick the mode of payment or the company's bank account that receives.",
    pay: "Pick the mode of payment or the company's bank account that pays.",
    internalTransfer:
      'The amount sent and the amount received may differ (transfer fee).',
  },
  bankNote: "A bank account needs the bank's reference number and date.",
  shown: { bank: 'Bank', bankAccountNo: 'Bank account number' },
  allocationTitle: 'Allocation to invoices',
  allocationHint: {
    receive:
      'Which invoices this receipt pays. What is left is the customer’s advance.',
    pay: 'Which invoices this payment pays. What is left is an advance to the supplier.',
    internalTransfer: '',
  },
  take: 'Get outstanding documents',
  takeNeedsParty: 'Pick the party first to get its outstanding documents.',
  noAllocation:
    'Nothing is allocated. You may leave it: the whole amount is an advance, to reconcile later in “Reconciliation”.',
  summary: {
    paid: 'Amount',
    allocated: 'Total allocated',
    unallocated: 'Unallocated',
    difference: 'Difference',
    advanceCustomer: '{{amount}} left is booked as the customer’s advance.',
    advanceSupplier: '{{amount}} left is booked as an advance to the supplier.',
    differenceNote:
      '{{amount}} off. The difference must be 0 to approve: write it off as a deduction, or change the amount.',
    writeOff: 'Write off the difference',
    writeOffText: 'Write-off of the difference',
    noWriteOffAccount: 'The company has no write-off account yet.',
    openSettings: 'Open accounting settings',
  },
  deductionsTitle: 'Deductions',
  deductionsHint: {
    party:
      'Bank fees, discounts, rounding: what is taken off the amount so the figures agree.',
    transfer: 'Fees and the difference of the transfer.',
  },
  taxesTitle: 'Taxes on the entry',
  taxesHint: 'Only when tax is worked out on this receipt or payment itself.',
  remarksTitle: 'Remarks',
  remarksHint: 'The amount in words follows the amount.',
  inWords: 'In words: {{words}}',
  dateSwitch: 'Allow editing the posting date',
  dateSwitchHint: 'It is today by default. Turn on to pick another day.',
  calcRefusal: {
    default: 'The tax rows could not be worked out. Check them.',
    TAX_ROW_REFERENCE_FIRST_ROW:
      'The first tax row cannot be worked out on a row before it.',
    TAX_ROW_REFERENCE_FORWARD: 'Tax row {{row}} refers to a row after it.',
    TAX_INCLUDED_ACTUAL:
      'Tax row {{row}} is a fixed amount and cannot be included in the amount.',
  },
  referencesEditor: {
    emptyTitle: 'Nothing allocated to an invoice',
    emptyText: 'Press “Get outstanding documents” to pick the invoices to pay.',
  },
  deductionsEditor: {
    add: 'Add a deduction',
    emptyTitle: 'No deductions',
    emptyText: 'Add a bank fee or a discount if there is one.',
  },
  taxesEditor: {
    add: 'Add a tax row',
    emptyTitle: 'No tax rows',
    emptyText: 'Pick a tax template above, or add rows one by one.',
  },
  viewTotal: 'Total',
  menu: { unreconcile: 'Unreconcile' },
  cancel: {
    ledger: 'Cancelling reverses the entries that were posted.',
    invoices: 'The invoices this entry paid will owe that part again.',
  },
  outstanding: {
    eyebrow: 'Outstanding documents',
    title: 'Outstanding documents of {{party}}',
    text: {
      customer:
        'Approved sales invoices the customer still owes, oldest due first.',
      supplier:
        'Approved purchase invoices still owed to the supplier, oldest due first.',
    },
    postingFrom: 'Posted from',
    postingTo: 'Posted to',
    dueFrom: 'Due from',
    dueTo: 'Due to',
    above: 'Outstanding above',
    below: 'Outstanding below',
    search: 'Filter',
    rangeHint:
      'The last 30 days by default. Widen the range if something is missing.',
    failed: 'The list could not be read. Try again.',
    empty: 'Nothing is outstanding for {{party}} in this range.',
    all: 'Select all',
    dueOn: 'Due {{date}}',
    returnNote: 'A return: money to give back',
    pickedNone: 'Nothing selected',
    picked: '{{count}} selected, {{amount}} outstanding',
    take: 'Take {{count}} documents',
    spread: 'Spread the amount, oldest due first',
    spreadHint:
      'The amount typed ({{kind}}) is spread over the invoices in turn, none above what it owes. You can edit afterwards.',
    spreadNoAmount:
      'No amount typed yet: the amount becomes what the selected documents owe, each paid in full.',
  },
  unreconcile: {
    eyebrow: 'Unreconcile',
    title: 'Unreconcile {{number}}',
    text: 'Tick the allocations to let go of. What is let go becomes an advance again and the invoices owe it back.',
    warnTitle: 'The unreconcile document cannot be cancelled',
    warnText:
      'To link them again you must reconcile again in “Reconciliation”. Check the ticked rows before you confirm.',
    pickedNone: 'Nothing selected',
    picked: 'Let go of {{count}}, total {{amount}}',
    confirm: 'Unreconcile selected',
    empty: 'Nothing is reconciled, so there is nothing to unreconcile.',
    loadFailed: 'The reconciled rows could not be read.',
    failed: 'Could not unreconcile. Reload and try again.',
    done: 'Unreconciled {{number}}',
    paidBy: 'Paid by {{number}}',
    types: {
      salesInvoice: 'Sales invoice',
      purchaseInvoice: 'Purchase invoice',
      journalEntry: 'Journal entry',
    },
  },
};

export const reconciliation = {
  title: 'Reconciliation',
  description:
    'Match the advances and return invoices of a party against the invoices it still owes.',
  partyType: 'Party type',
  partyTypes: { customer: 'Customer', supplier: 'Supplier' },
  party: 'Party',
  partyNoun: { customer: 'customer', supplier: 'supplier' },
  receivable: 'Receivable account',
  payable: 'Payable account',
  account: 'Receivable or payable account',
  accountNoun: 'account',
  from: 'From date',
  to: 'To date',
  above: 'Amount from',
  below: 'Amount to',
  filters: {
    costCenter: 'Cost centre',
    costCenterNoun: 'cost centre',
    anyCostCenter: 'Any cost centre',
    bankCash: 'Bank or cash account',
    bankCashNoun: 'bank or cash account',
    anyBankCash: 'Any bank or cash account',
    invoiceName: 'Invoice number',
    invoiceAbove: 'Invoices: owing from',
    invoiceBelow: 'Invoices: owing up to',
    invoiceLimit: 'Most invoices to show',
    paymentName: 'Payment number',
    paymentAbove: 'Payments: unreconciled from',
    paymentBelow: 'Payments: unreconciled up to',
    paymentLimit: 'Most payments to show',
    limitHint: 'Default 50, at most 500',
  },
  cut: {
    invoices:
      'Showing {{shown}} of {{total}} invoices. Narrow the filters or raise the limit.',
    payments:
      'Showing {{shown}} of {{total}} payments. Narrow the filters or raise the limit.',
    raise: 'Show up to 500',
  },
  noteDate: 'Note posting date',
  noteHintSales: 'This return invoice is posted as a credit note on this day.',
  noteHintPurchase: 'This return invoice is posted as a debit note on this day.',
  fetch: 'Get documents',
  needParty: 'Pick the party and the account, then press “Get documents”.',
  loadFailed: 'The documents could not be read. Try again.',
  tabsLabel: 'Tables',
  invoices: 'Outstanding invoices',
  payments: 'Unreconciled payments',
  pairs: 'Pairs',
  all: 'Select all',
  advance: 'advance',
  emptyInvoices: 'Nothing is outstanding for {{party}}.',
  emptyPayments:
    'Nothing unreconciled for {{party}}. Widen the dates if you are filtering.',
  columns: {
    document: 'Document',
    due: 'Due',
    date: 'Date',
    outstanding: 'Outstanding',
    unreconciled: 'Unreconciled',
    invoice: 'Invoice',
    payment: 'Payment',
    allocated: 'Amount',
  },
  sources: {
    paymentEntry: 'Payment entry',
    journalEntry: 'Journal entry',
    salesInvoice: 'Sales return',
    purchaseInvoice: 'Purchase return',
  },
  selected: {
    invoices: 'Selected: invoices',
    payments: 'payments',
    difference: 'difference',
  },
  pair: 'Match',
  pairFailed: 'Could not match. Try again.',
  pairsHint:
    'Edit the amount if needed, then press “Reconcile”. An amount is at most what is unreconciled and what is owed.',
  removePair: 'Remove pair',
  apply: 'Reconcile',
  applyFailed: 'Could not reconcile.',
  done: '{{count}} pairs reconciled',
  partialTitle: 'Only {{count}} pairs were reconciled; the rest was not done',
  partialText:
    '{{reason}} Both tables were read again: check, then match what is left.',
};
