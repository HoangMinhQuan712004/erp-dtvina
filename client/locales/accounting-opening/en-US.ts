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
  head: {
    type: 'Invoice type',
    sales: 'Sales',
    salesText: 'Customers owe you, posted to Receivable',
    purchase: 'Purchase',
    purchaseText: 'You owe suppliers, posted to Payable',
    createMissingCustomer: 'Create the customer if missing',
    createMissingSupplier: 'Create the supplier if missing',
    customerNoun: 'customer',
    supplierNoun: 'supplier',
    costCenter: 'Cost centre',
    costCenterNoun: 'cost centre',
    supplierGroup: 'Group of new suppliers',
    supplierGroupNoun: 'supplier group',
  },
  table: {
    title: 'Opening debts',
  },
  addRow: 'Add a row',
  rowLabel: 'Row {{number}}',
  row: {
    accountDefault: 'Empty takes the company’s: {{account}}',
    accountNone: 'The company has no temporary account, choose one',
    accountNoun: 'temporary account',
    costCenterDefault: 'Empty takes the company default',
    newCustomer: 'New customer name',
    newSupplier: 'New supplier name',
  },
  foot: {
    make: 'Make {{count}} invoices',
    makeNone: 'Make invoices',
    making: 'Making…',
  },
  bar: {
    complete: '{{count}} complete rows, total',
    start: 'Choose a customer and enter the amount owed to begin',
    startPurchase: 'Choose a supplier and enter the amount owed to begin',
    rowLacks: 'Row {{row}} lacks {{what}}',
    others: '({{count}} more rows)',
    customer: 'the customer',
    supplier: 'the supplier',
    customerName: 'the customer name',
    supplierName: 'the supplier name',
    amount: 'the amount',
    and: ' and ',
    lacks: 'Lacks {{what}}',
  },
  help: {
    label: 'What the words on this screen mean',
    invoice: {
      term: 'Opening invoice',
      meaning:
        'An invoice that rebuilds a debt that existed before you started using the software. Once made it is approved and posted at once.',
    },
    sales: {
      term: 'Sales',
      meaning: 'A customer owes you. The amount is posted to Receivable.',
    },
    purchase: {
      term: 'Purchase',
      meaning: 'You owe a supplier. The amount is posted to Payable.',
    },
    temporary: {
      term: 'Temporary opening account',
      meaning:
        'Where the other side of an opening debt is posted, so the books balance before every opening balance is in. A row left empty takes the company’s temporary account.',
    },
    createMissing: {
      term: 'Create the party if missing',
      meaning:
        'On: each row needs only a name; one that is not in the list yet is created.',
    },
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
      'These rows stay in the table with the reason on the row. Press a row to go straight to the problem. Fix them and make again; rows already made are not made twice.',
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
