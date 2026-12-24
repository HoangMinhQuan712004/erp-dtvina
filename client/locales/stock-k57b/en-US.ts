/** K57b: serial numbers, batches with expiry and tracing (docs/design/kho-ui-k57.md, mục 3 đến 5). */

export const errors = {
  ACCOUNTING_STOCK_SERIAL_COUNT:
    'This line needs {{qty}} serial numbers, it has {{serials}}.',
  ACCOUNTING_STOCK_SERIAL_REQUIRED:
    'This item is tracked by serial number: enter every serial on the line.',
  ACCOUNTING_STOCK_SERIAL_DUPLICATE:
    'Serial number {{serialNo}} is entered twice.',
  ACCOUNTING_STOCK_SERIAL_IN_STOCK:
    'Serial number {{serialNo}} is already in stock.',
  ACCOUNTING_STOCK_SERIAL_UNKNOWN:
    'Serial number {{serialNo}} was never received.',
  ACCOUNTING_STOCK_SERIAL_NOT_AVAILABLE:
    'Serial number {{serialNo}} is not in stock, so it cannot be issued.',
  ACCOUNTING_STOCK_SERIAL_WAREHOUSE:
    'Serial number {{serialNo}} is in another warehouse.',
  ACCOUNTING_STOCK_SERIAL_LATER:
    'Serial number {{serialNo}} has a later voucher; cancel that one first.',
  ACCOUNTING_STOCK_SERIAL_SERIES:
    'The numbering page gives no serial number; enter the numbers.',
  ACCOUNTING_STOCK_SERIAL_BATCH:
    'Serial number {{serialNo}} belongs to another batch.',
  ACCOUNTING_STOCK_SERIAL_MANAGED:
    'Serial numbers are made by stock vouchers and cannot be edited by hand.',
  ACCOUNTING_STOCK_BATCH_EXPIRED:
    'Batch {{batchNo}} expired on {{date}}; this voucher type cannot use it.',
  ACCOUNTING_STOCK_BATCH_DISABLED: 'Batch {{batchNo}} is disabled.',
  ACCOUNTING_STOCK_BATCH_EXPIRY_REQUIRED:
    'This item has an expiry date: a new batch needs one.',
  ACCOUNTING_STOCK_BATCH_DATES:
    'The expiry date must come after the manufacturing date.',
  ACCOUNTING_STOCK_SHELF_LIFE:
    'An item with an expiry date needs a shelf life above 0 days.',
  ACCOUNTING_STOCK_BATCH_NOT_TRACKED:
    'Expiry applies only to items tracked by batch.',
};

export const types = {
  serialNo: 'Serial number',
};

export const common = {
  serialNo: 'Serial number',
};

export const catalogs = {
  serialNo: {
    title: 'Serial numbers',
    description:
      'Each piece with its own number, made and moved by stock vouchers; read only here.',
    new: 'Add',
    newTitle: 'Serial number',
    emptyTitle: 'No serial numbers yet',
    emptyText:
      'Serial numbers are made when an item tracked by serial is received.',
  },
};

export const fields = {
  hasSerialNo: 'Track by serial number',
  warrantyPeriod: 'Warranty (days)',
  createNewBatch: 'Create new batch automatically',
  hasExpiryDate: 'Has expiry date',
  shelfLifeInDays: 'Shelf life (days)',
  manufacturingDate: 'Manufacturing date',
  expiryDate: 'Expiry date',
  batchNo: 'Batch',
  purchaseRate: 'Purchase rate',
  postingDate: 'Received on',
  warrantyExpiryDate: 'Warranty ends',
  serialNo: 'Serial numbers',
  isDisposal: 'Disposal voucher',
};

export const options = {
  status: {
    Active: 'In stock',
    Inactive: 'Inactive',
    Consumed: 'Consumed',
    Delivered: 'Delivered',
  },
};

export const formGroups = {
  serials: 'Serial numbers and batches',
};

export const k57b = {
  suggest: {
    head: 'Suggested lots for line {{line}}, {{by}}:',
    byExpiry: 'the one that expires first',
    byReceived: 'first in, first out',
    take: '{{batch}} takes {{qty}}',
    pickDays: 'expires {{date}}, {{count}} days left',
    joiner: ' and ',
    split:
      'Line {{line}} is split into {{count}} lines, one lot each; you can still edit them.',
    one: 'Line {{line}} takes this lot; you can still edit it.',
    note: 'How lots are suggested follows Stock settings: {{by}}.',
    title: 'Batches to use first',
    expires: 'expires {{date}}',
    short: 'Line {{line}} is {{qty}} short of the lots in stock',
    use: 'Use the suggestion',
    own: 'Pick the batches myself',
    fetchExpired: 'Get expired batches',
    noneExpired: 'This warehouse holds no expired batch.',
    added: '{{count}} lines added.',
    failed: 'The expired batches could not be read.',
    pickWarehouse: 'Pick the issuing warehouse first.',
  },
  serialHistory: {
    at: 'Time',
    voucher: 'Document',
    from: 'From warehouse',
    to: 'To warehouse',
    note: 'Note',
    types: {
      stockEntry: 'Stock entry',
      purchaseReceipt: 'Purchase receipt',
      purchaseInvoice: 'Purchase invoice',
      salesInvoice: 'Sales invoice',
      stockReconciliation: 'Stock count',
    },
    tab: 'History',
    empty: 'This serial number has no receipt or issue yet.',
  },
  unitColumn: 'UoM',
  serialCell: {
    header: 'Serial numbers',
    auto: 'Number automatically',
    count: '{{have}} of {{whole}}',
    title: 'Serial numbers of the line',
    save: 'Done',
    chosen: 'Picked {{have}} of {{whole}}',
    placeholder: 'One serial number per line; paste or scan here',
    autoNote:
      "Leave it empty and the system numbers the pieces by the item's series when the voucher is posted.",
    pickWarehouse:
      'Pick the issuing warehouse first to see the serial numbers in it.',
    search: 'Find a serial number',
    failed: 'The serial numbers could not be read.',
    none: 'This warehouse holds no serial number of the item.',
    more: 'Showing {{shown}} of {{total}}; type to narrow.',
  },
  lots: {
    dates: 'Manufacturing and expiry',
    tab: 'Batches',
    batch: 'Batch',
    warehouse: 'Warehouse',
    qty: 'On hand',
    left: 'Left',
    receipt: 'Received by',
    title: 'Lots in stock',
    openReport: 'Open the batch-wise balance report',
    manufacturing: 'Manufactured',
    expiry: 'Expires',
    cost: 'Batch cost',
    state: 'State',
    disabled: 'Disabled',
    empty: 'This item has no batches yet.',
    expiredBox:
      'Lot {{batch}} expired on {{date}}, {{qty}} left at {{warehouse}}. An expired lot cannot be sold or used; take it out only with a disposal entry.',
    makeDisposal: 'Make a disposal voucher',
    soonBox:
      'Lot {{batch}} has {{count}} days left, {{qty}} at {{warehouse}}. About {{perDay}} a day went out in the last 30 days, so it needs about {{cover}} days to run out: move some to a place that sells or issue this lot first.',
    soonBoxIdle:
      'Lot {{batch}} has {{count}} days left, {{qty}} at {{warehouse}}. Nothing went out in the last 30 days: move some to a place that sells or issue this lot first.',
  },
  serialsTab: {
    tab: 'Serial numbers',
    next: 'Next number of the series: {{next}}',
    open: 'Open the serial number list',
    ledger: 'Open the serial ledger',
  },
  item: {
    lotsGroup: 'Batches and expiry',
    nextBatch: 'Next batch: {{batch}}',
    nextSerial: 'Next serial: {{serial}}',
    changePattern: 'Change the pattern in Document numbering',
    hasExpiryDate: 'Has expiry date',
    shelfLifeInDays: 'Shelf life from manufacturing (days)',
    expiryHint:
      'A new batch needs an expiry date; an expired batch cannot be used for internal-use issues, deliveries or purchase returns.',
    hasSerialNo: 'Track by serial number',
    serialHint:
      'One number per piece; leave it empty on a receipt and the system numbers it by the series. Locked once the item has vouchers.',
  },
  expiry: {
    title: 'Batches near expiry',
    item: 'Item',
    allItems: 'All items',
    batch: 'Batch',
    qty: 'Left',
    expiry: 'Expires',
    left: 'Time left',
    cover: 'Lasts',
    todo: 'To do',
    expiredDays: 'Expired {{count}} days ago',
    leftDays: '{{count}} days left',
    days: '{{count}} days',
    noMovement: 'No issues yet',
    empty: 'No batch with stock in this range.',
    upTo: 'Expiring by {{date}}',
    footnote: 'The speed is the quantity issued in the last 30 days.',
    bands: {
      all: 'All',
      expired: 'Expired',
      within30: 'Within 30 days',
      within90: '31 to 90 days',
    },
    todos: {
      dispose: 'Make a disposal voucher',
      move: 'Move or sell early',
      ok: 'Fine',
      idle: 'No issue speed yet',
    },
  },
  balance: {
    title: 'Batch-wise balance',
    item: 'Item',
    allItems: 'All items',
    warehouse: 'Warehouse',
    allWarehouses: 'All warehouses',
    batch: 'Batch',
    expiry: 'Expires',
    left: 'Left',
    footnote:
      "The expiry and days-left columns show only when a lot has an expiry date. Quantities are in the item's unit.",
    expired: 'Expired',
    opening: 'Opening',
    in: 'In',
    out: 'Out',
    closing: 'Closing',
    hideEmpty: 'Hide empty batches',
    empty: 'No batch has figures yet.',
    capped: 'Only the first rows are shown; filter by item.',
  },
  serialLedger: {
    title: 'Serial number ledger',
    item: 'Item',
    pickItem: 'Pick an item',
    warehouse: 'Warehouse',
    allWarehouses: 'All warehouses',
    search: 'Find a serial number',
    date: 'Date',
    serial: 'Serial number',
    direction: 'Direction',
    in: 'In',
    out: 'Out',
    batch: 'Batch',
    voucher: 'Voucher',
    supplier: 'Supplier',
    rate: 'Rate',
    choose: 'Pick an item to see its serial ledger.',
    empty: 'This item has no serial numbers yet.',
    summary:
      '{{total}} serial numbers: {{active}} in stock, {{delivered}} issued.',
    capped: 'Only the latest 2000 rows are shown.',
  },
  trace: {
    title: 'Traceability',
    item: 'Item',
    pickItem: 'Pick an item',
    batch: 'Batch number',
    serial: 'Serial number',
    choose: 'Pick an item, then type the batch or serial number to trace.',
    notFound: 'This batch or serial number was not found.',
    expiry: 'Expires',
    date: 'Date',
    step: 'Step',
    voucher: 'Voucher',
    warehouse: 'Warehouse',
    supplier: 'Supplier',
    qty: 'Quantity',
    remaining: 'Left',
    summary:
      'Received {{received}} {{unit}}, issued {{issued}} {{unit}}, {{remaining}} {{unit}} left.',
    tooMany:
      'This batch has over 500 moves. Pick a batch that still holds stock:',
    salesHook: 'The sale to a customer joins when Sales has its delivery note.',
    directions: {
      both: 'Both ways',
      back: 'Where from',
      forward: 'Where to',
    },
    steps: {
      in: 'In',
      out: 'Out',
      transfer: 'Transfer',
      disposal: 'Disposal',
    },
  },
};
