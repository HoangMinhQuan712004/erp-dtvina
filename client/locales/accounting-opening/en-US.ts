/** English of the Opening balances screen (U8) and of two notes on the documents: the closing date, the credit limit. */

export const messages = {
  title: 'Opening balances',
  description:
    'Enter what customers owe you, or what you owe suppliers, as of the day you start using the software. Each row becomes one approved invoice.',
  createFailed: 'The invoices could not be made. Check them and try again.',
  noAccount: {
    title: 'The company has no temporary opening account',
    text: 'The temporary account is where the other side of an opening debt is posted, so the books still balance before every opening balance is in. Ask an administrator to add an account of type “Temporary” in the chart of accounts, or choose an account on each row.',
  },
  existing: {
    sales:
      '{{count}} opening sales invoices already exist; customers owe {{amount}}. Rows made now add to it.',
    purchase:
      '{{count}} opening purchase invoices already exist; you owe suppliers {{amount}}. Rows made now add to it.',
  },
  head: {
    title: 'Common details',
    type: 'Invoice type',
    sales: 'Sales',
    purchase: 'Purchase',
    typeHintSales: 'Sales: customers owe you, posted to Receivable.',
    typeHintPurchase: 'Purchase: you owe suppliers, posted to Payable.',
    createMissing: 'Create the party if missing',
    createMissingHint:
      'On: each row needs only the {{party}} name; one that does not exist yet is created.',
    customerNoun: 'customer',
    supplierNoun: 'supplier',
    costCenter: 'Cost centre',
    costCenterNoun: 'cost centre',
    costCenterHint:
      'The department that carries this amount. A row left empty takes this one, then the company default.',
    supplierGroup: 'Group of new suppliers',
    supplierGroupNoun: 'supplier group',
    supplierGroupHint: 'Suppliers made here are put in this group.',
  },
  fields: {
    customer: 'Customer',
    supplier: 'Supplier',
    partyName: 'Party name',
    invoiceNumber: 'Invoice number',
    postingDate: 'Posting date',
    dueDate: 'Due date',
    outstandingAmount: 'Amount owed',
    outstandingAmountHeading: 'Amount owed (VND)',
    supplierInvoiceDate: 'Supplier invoice date',
    temporaryOpeningAccount: 'Temporary opening account',
    itemName: 'Item name',
    qty: 'Quantity',
    costCenter: 'Cost centre',
  },
  table: {
    title: 'Opening debts',
    footer: '{{count}} invoices, {{total}} owed in total',
  },
  row: {
    accountDefault: 'Company default: {{account}}',
    accountNone: 'None yet, choose a temporary account',
    costCenterDefault: 'Company default',
  },
  paste: {
    open: 'Paste from Excel',
    title: 'Paste many rows from Excel',
    intro:
      'Select the rows in Excel, copy them (Ctrl+C) and paste them below (Ctrl+V). Each Excel row becomes one invoice.',
    columns: 'The columns, left to right',
    copyHeader: 'Copy the heading row',
    copied: 'Copied',
    templateWhy:
      'Paste this row into cell A1 of Excel to start from the columns. This screen has no template file of its own.',
    label: 'Copied text',
    hint: 'Type dates as 31/12/2025 and amounts as 1,200,000. A heading row, if there is one, is skipped.',
    placeholder: 'Paste here',
    read: '{{count}} rows read.',
    headerSkipped: 'The heading row was skipped.',
    unreadable:
      '{{count}} rows have a date or an amount that could not be read; that cell is left empty for you to fill in the table.',
    add: 'Add {{count}} rows to the table',
    addNone: 'Add to the table',
    unmatched:
      '{{count}} rows have a party that was not found; choose it again in the table.',
    note: 'The rows land in the table, where you can check them before making the invoices.',
  },
  progress: {
    label: 'Making {{count}} opening invoices',
    text: 'This runs in the background, so you can leave the page open. When it is done the invoices are listed below.',
  },
  foot: {
    count: '{{count}} invoices',
    total: 'owed in total {{total}}',
    noAmount: '{{count}} rows have no amount owed',
    empty: 'No rows to make yet.',
    make: 'Make {{count}} invoices',
    makeNone: 'Make invoices',
    making: 'Making…',
  },
  change: {
    eyebrow: 'Change the invoice type',
    toPurchase: 'Switch to Purchase invoices?',
    toSales: 'Switch to Sales invoices?',
    text: 'The table has {{count}} rows. Changing the type clears them, because customers and suppliers are different lists.',
    confirm: 'Clear the table and switch',
    keep: 'Keep as is',
  },
  results: {
    title: 'Result',
    failed: '{{count}} rows could not be made',
    failedHint:
      'These rows stay in the table with the reason on the cell. The row numbers here are the ones the table shows now; press a row to go straight to its cell. Fix them and make again; rows already made are not made twice.',
    row: 'Row {{row}} of the table',
    go: 'Go to the cell with the error in row {{row}}',
    created: '{{count}} invoices made',
    announce: '{{count}} invoices made.',
  },
};

export const guards = {
  frozen: {
    blocked:
      'The books are closed up to {{date}}. You can save a draft, but it cannot be approved (posted) on this date. Choose a date after the closing date.',
    allowed:
      'The books are closed up to {{date}}. Your role may still write here; change closed figures only when you must.',
  },
  credit: {
    eyebrow: 'Approve {{number}}',
    titleLimit: '{{customer}} would go over the credit limit',
    titleOverdue: '{{customer}} owes more overdue than allowed',
    explain:
      'The credit limit is the most a customer may owe at one time. What they owe is the total still open in the books.',
    limit: 'Credit limit',
    current: 'Owed now (without this invoice)',
    after: 'Owed after this invoice',
    excess: 'Over the limit by',
    overdue:
      'The customer has {{overdue}} overdue, over the {{threshold}} allowed. Overdue means past its due date and still unpaid.',
    blockedNote:
      'You cannot approve this invoice. Ask the credit controller to approve it, or look at the ageing and collect part of what the customer owes.',
    allowedNote:
      'You are a credit controller, so you can approve it. An approved invoice cannot be edited, only cancelled and made again.',
    openAgeing: 'Open the customer’s ageing',
    approve: 'Approve anyway',
    close: 'Close',
  },
};
