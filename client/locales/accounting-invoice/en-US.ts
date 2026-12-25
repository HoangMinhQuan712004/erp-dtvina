/** English words of the sales and purchase invoice screens (docs/design/accounting-ui.md section 5). */
import { doc } from './doc-en-US.js';

export const messages = {
  doc,
  sales: {
    title: 'Sales invoices',
    description: 'Make, approve (post) and follow what customers still owe.',
    new: 'New sales invoice',
    newTitle: {
      regular: 'New sales invoice',
      return: 'New sales return',
    },
    partyColumn: 'Customer',
    searchPlaceholder: 'Search by invoice number or customer',
    emptyTitle: 'No sales invoices yet',
    emptyText:
      'Make the first sales invoice: pick a customer, add item rows, save the draft, then approve it to post.',
    save: 'Save invoice',
    created: 'Invoice {{number}} created',
    createFailed: 'The invoice could not be saved. Try again.',
    saveFirstFailed:
      'The changes could not be saved, so the invoice was not approved. Fix what is marked and try again.',
    itemsHint:
      'The goods or services sold. Picking an item fills the unit, the price and the income account.',
    paymentHint:
      'When and how much the customer pays. A payment terms template splits the schedule; each row can be edited.',
    advancesHint:
      'Money the customer paid ahead (advance) for this invoice. Allocating it here lowers what is owed.',
  },
  purchase: {
    title: 'Purchase invoices',
    description:
      'Enter supplier invoices, approve (post) them and follow what is still to pay.',
    new: 'New purchase invoice',
    newTitle: {
      regular: 'New purchase invoice',
      return: 'New purchase return',
    },
    partyColumn: 'Supplier',
    searchPlaceholder: 'Search by invoice number or supplier',
    emptyTitle: 'No purchase invoices yet',
    emptyText:
      'Enter the first purchase invoice: pick a supplier, add item rows, save the draft, then approve it to post.',
    emptyTextNoBooks:
      'Enter the first purchase invoice: pick a supplier, add item rows, save the draft, then approve it.',
    save: 'Save invoice',
    created: 'Invoice {{number}} created',
    createFailed: 'The invoice could not be saved. Try again.',
    saveFirstFailed:
      'The changes could not be saved, so the invoice was not approved. Fix what is marked and try again.',
    itemsHint:
      'The goods or services bought. Picking an item fills the unit, the price and the expense account.',
    paymentHint:
      'When and how much we pay the supplier. An invoice paid at once has no schedule.',
    advancesHint:
      'Money we paid the supplier ahead (advance). Allocating it here lowers what is still to pay.',
  },
  // The sale's own words (a customer pays us, a supplier is paid): the same keys as below, read first by a sales invoice.
  sale: {
    advancesTitle: 'Customer advances',
    takeAdvances: 'Take customer advances',
    takeAdvancesSaveFirst: 'Save the invoice as a draft first, then take the customer advances.',
    paymentStatus: {
      unpaid: 'Not collected',
      partlyPaid: 'Partly collected',
      paid: 'Collected',
      return: 'Return invoice',
      creditNoteIssued: 'Returned, nothing owed',
      debitNoteIssued: 'Debit note issued',
    },
    recordPayment: 'Collect payment',
    paidTitle: 'Collected',
    tabs: {
      payments: 'Collections',
      unpaid: 'Not collected',
      unpaidTitle: 'Not collected, partly collected and overdue',
      paid: 'Collected',
    },
    totals: { settled: 'Collected', paid: 'Collected at once' },
  },
  paymentStatus: {
    unpaid: 'Unpaid',
    partlyPaid: 'Partly paid',
    paid: 'Paid',
    return: 'Return',
    creditNoteIssued: 'Credit note issued',
    debitNoteIssued: 'Returned, nothing owed',
  },
  overdue: 'Overdue',
  holdMark: 'On hold',
  recordPayment: 'Record payment',
  refund: 'Refund',
  noCreate: 'You may not make invoices. Ask an administrator for access.',
  owedOn: 'Owed {{amount}}, due {{date}}',
  returnAgainst: 'Return against invoice',
  debitAgainst: 'Debit note against invoice',
  partyTaxId: 'Tax ID {{taxId}}',
  tabs: {
    items: 'Item lines',
    payments: 'Payments',
    details: 'Details',
    all: 'All',
    draft: 'Draft',
    unpaid: 'Unpaid',
    unpaidTitle: 'Unpaid, partly paid and overdue',
    overdue: 'Overdue',
    paid: 'Paid',
    onHold: 'On hold',
  },
  suggest: {
    thisMonth: 'Posted this month',
    thisMonthPlain: 'Invoices this month',
    owedFrom: 'Owing 10,000,000 ₫ or more',
  },
  columns: {
    unit: 'Unit',
    schedulePaid: 'Paid (VND)',
    taxRate: 'Tax rate',
    postingDate: 'Posting date',
    // Without Accounting the invoice's day is just its date.
    postingDatePlain: 'Invoice date',
    dueDate: 'Due date',
    billNo: 'Supplier bill no.',
    grandTotal: 'Grand total',
    outstandingAmount: 'Outstanding',
    rate: 'Rate (VND)',
    discountPercentage: 'Discount',
    amount: 'Amount (VND)',
    portion: 'Portion',
    scheduleAmount: 'Amount (VND)',
    outstanding: 'Outstanding (VND)',
    advanceVoucher: 'Advance voucher',
    advanceAmount: 'Advance (VND)',
    allocatedAmount: 'Allocated (VND)',
    taxAmount: 'Tax (VND)',
  },
  viewTotal: 'Total',
  itemsTitle: 'Item rows',
  discountTitle: 'Discount on the whole invoice',
  discountHint:
    'An extra discount on the invoice after the rows are added up. Leave empty for none.',
  taxesTitle: 'Taxes and charges',
  taxesHint:
    'Pick a tax template and the tax rows fill in; edit or add rows if needed.',
  itemWiseTitle: 'Tax by item row',
  itemWiseHint:
    'Read only: the tax that falls on each item row when an item has its own tax template.',
  writeOffTitle: 'Write off a small balance',
  writeOffHint:
    'Let a small remainder go instead of leaving it owed; it is posted to the write-off account.',
  paymentTitle: 'Payment',
  paidTitle: 'Payments recorded',
  allowPickHint: 'Choose {{name}}',
  allowPickShort: 'Choose from the list',
  allowDateHint: 'Pick a date',
  allowTypeHint: 'Type a value',
  allowSwitchHint: 'Turn on {{name}}',
  lockedApproved: 'approved',
  overdueDays: '{{count}} days overdue',
  scheduleTitle: 'Payment schedule',
  groupMoney: 'Money',
  groupPaid: 'Payment',
  groupOther: 'Other',
  groupContact: 'Contact',
  groupTerms: 'Terms',
  advancesTitle: 'Advances',
  accountingTitle: 'Accounting',
  accountingHint:
    'The receivable or payable account and the cost centre. Usually left as filled in.',
  moreTitle: 'More information',
  moreHint:
    'Order number, price list, territory and what was copied from the customer or supplier.',
  noScheduleReturn: 'A return has no payment schedule.',
  noSchedulePaid: 'An invoice paid at once has no payment schedule.',
  takeAdvances: 'Get advances',
  takeAdvancesHint:
    'Takes what was received or paid ahead for the same party, oldest first, until the amount owed is covered.',
  takeAdvancesSaveFirst: 'Save the draft first, then advances can be taken.',
  advanceNote: {
    none: 'This party has no advance with something left.',
    allTaken: 'Every advance with something left is already in the table.',
    failed: 'The advances could not be read. Try again.',
  },
  notice: {
    templateDropped:
      'The terms template was dropped because the due date was edited by hand; the schedule now has one row.',
  },
  against: {
    return:
      'Return against invoice {{number}}. Quantities are negative; edit the rows that are only partly returned.',
  },
  totals: {
    total: 'Total',
    discount: 'Extra discount',
    netTotal: 'Net total',
    taxes: 'Taxes and charges',
    taxesNet: 'Taxes and charges (net)',
    rounding: 'Rounding adjustment',
    grandTotal: 'Grand total',
    advance: 'Advances allocated',
    writeOff: 'Write-off',
    paid: 'Paid at once',
    waiting: 'Awaiting adjustment',
    settled: 'Paid so far',
    outstanding: 'Outstanding',
  },
  errors: {
    many: '{{count}} places to fix',
    next: 'Go to the next one',
  },
  calcRefusal: {
    default:
      'The figures could not be worked out: check the item rows, the taxes and the schedule.',
    ADVANCE_EXCEEDS_TOTAL: 'The advances allocated exceed the grand total.',
    DISCOUNT_EXCEEDS_TOTAL: 'The discount is from 0 to the goods total.',
    CONVERSION_RATE_REQUIRED: 'The conversion rate is missing.',
    INCLUSIVE_TAX_ACTUAL:
      'Tax row {{row}}: type “Actual” cannot be included in the rate.',
    INCLUSIVE_TAX_PREVIOUS_ROW:
      'Tax row {{row}}: tax included in the rate cannot be based on a previous row.',
    INCLUSIVE_TAX_VALUATION:
      'Tax row {{row}}: tax included in the rate cannot be used for “Valuation”.',
    ITEM_WISE_TAX_MISMATCH:
      'The tax by item row does not match the total tax. Check the items’ own tax templates.',
    TAX_ROW_REFERENCE_FIRST_ROW:
      'Tax row {{row}}: the first row cannot be based on another row.',
    TAX_ROW_REFERENCE_FORWARD:
      'Tax row {{row}}: it can only be based on a row above it.',
    TAX_ROW_REFERENCE_MISSING: 'Tax row {{row}}: pick the row it is based on.',
    TAX_ROW_REFERENCE_NOT_ALLOWED:
      'Tax row {{row}}: this type is not based on another row.',
    PAYMENT_SCHEDULE_TOTAL:
      'The rows of the payment schedule must add up to the grand total.',
    PAYMENT_SCHEDULE_DUPLICATE_DUE_DATE:
      'Two rows of the payment schedule have the same due date.',
    PAYMENT_SCHEDULE_DISCOUNT_DATE:
      'Row {{row}}: the discount date must be before the due date.',
    PAYMENT_TERMS_PORTION_TOTAL:
      'The terms of the template must add up to 100 %.',
  },
  credit: {
    title: 'Credit limit',
    refusedTitle: 'Not approved because of the credit limit',
    ACCOUNTING_CREDIT_LIMIT_EXCEEDED_manager:
      'The customer would owe {{outstanding}}, {{excess}} over the limit of {{limit}}. Someone with the Manage level in Sales has to confirm, or raise the limit.',
    ACCOUNTING_CREDIT_LIMIT_EXCEEDED:
      'The customer would owe {{outstanding}}, over the limit of {{limit}} by {{excess}}. Ask the credit controller to approve it, or raise the limit.',
    ACCOUNTING_OVERDUE_LIMIT_EXCEEDED:
      'The customer has overdue invoices above the allowed amount. Collect those first, or ask someone who may approve it.',
  },
  hold: {
    eyebrow: 'Hold payment',
    title: 'Hold payment of {{number}}?',
    text: 'The invoice will not be picked when paying the supplier until the release date below (or until someone releases it).',
    action: 'Hold',
    releaseDate: 'Release on',
    releaseDateHint:
      'Leave empty to hold until someone releases it. The date must be after today.',
    comment: 'Reason',
    releaseTitle: 'Release {{number}}?',
    releaseText: 'The invoice can be picked again when paying the supplier.',
    release: 'Release',
    heldUntil: 'Payment is on hold until {{date}}',
    heldOpen: 'Payment is on hold until someone releases it',
    done: 'The invoice is on hold.',
    released: 'The invoice was released.',
    failed: 'The hold could not be changed. Try again.',
    changeTitle: 'Set a new release date for {{number}}',
    changeText: 'The invoice stays on hold until the new date.',
    changeAction: 'Save',
    changed: 'The release date was changed.',
  },
  menu: {
    return: 'Return',
    hold: 'Hold payment',
    release: 'Release payment',
    changeRelease: 'Change release date',
  },
  shown: {
    addressDisplay: 'Address',
    contactDisplay: 'Contact',
    contactMobile: 'Contact phone',
    contactEmail: 'Contact email',
    companyAddressDisplay: 'Company address',
    billingAddressDisplay: 'Billing address',
    companyTaxId: 'Company tax ID',
  },
  itemsEditor: {
    add: 'Add item row',
    emptyTitle: 'No item rows yet',
    emptyText: 'Add goods or services to work out the amount.',
  },
  taxesEditor: {
    add: 'Add tax row',
    emptyTitle: 'No tax rows',
    emptyText: 'Pick a tax template above, or add rows one by one.',
  },
  scheduleEditor: {
    add: 'Add payment row',
    emptyTitle: 'No payment schedule',
    emptyText: 'Pick a payment terms template, or enter a due date at the top.',
  },
  advancesEditor: {
    emptyTitle: 'No advances allocated',
    emptyText: 'Press “Get advances” to pick what the party has left.',
  },
  itemWiseEditor: {
    emptyTitle: 'No tax by row',
    emptyText: 'No item has its own tax template.',
  },
};
