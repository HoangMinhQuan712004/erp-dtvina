/** Stock UI (K2u-b): Stock settings, Month-end close, Retail margins, the stock parts of Item and Warehouse. */
export const stockUi = {
  unset: 'Not set',
  methods: {
    specific: {
      label: 'Specific identification',
      description: 'Each issue takes the price of its own lot.',
    },
    movingAverage: {
      label: 'Moving average',
      description: 'The cost is recalculated after every receipt.',
    },
    weightedPeriod: {
      label: 'Weighted average per period',
      description:
        'One price for the month, calculated at the month-end close.',
    },
    fifo: {
      label: 'First in, first out (FIFO)',
      description:
        'The oldest stock is issued first, at the price of its receipt.',
    },
    retail: {
      label: 'Retail price less margin',
      description: 'Cost = price without tax × (1 − margin rate).',
    },
    standardCost: {
      label: 'Standard cost',
      description:
        'Issued at a provisional price; the month-end close settles the difference with a factor.',
    },
    bookRate: {
      label: 'Book rate',
      description:
        'Issued at the book rate; the month-end close adjusts it with a factor.',
    },
  },
  inventoryMethods: {
    perpetual: {
      label: 'Perpetual inventory',
      description:
        'Every voucher posts to the stock ledger and the GL at once.',
    },
    periodic: {
      label: 'Periodic inventory',
      description: 'Cost is posted only at the period-end count.',
    },
  },
  settings: {
    description: 'Costing, stock freezing, transfers and defaults for items.',
    groups: {
      cost: {
        title: 'Costing',
        description:
          'The inventory accounting method and how issues are priced.',
        descriptionPlain: 'How issue prices are calculated.',
      },
      lock: {
        title: 'Stock freeze',
        description: 'Stops editing stock vouchers of past periods.',
      },
      transfer: {
        title: 'Transfers',
        description:
          'Warehouse checks on transfers and the in-transit warehouse.',
      },
      items: { title: 'Items', description: 'Defaults for new items.' },
    },
    inventoryMethod: {
      label: 'Inventory accounting method',
      hint: 'Can only change from the first day of a fiscal year and never re-prices past periods.',
      using: 'In use since fiscal year {{year}}',
    },
    valuationMethod: {
      label: 'Default valuation method',
      hint: 'Items without their own choice use this one.',
      locked: 'The ledger has rows already.',
    },
    defaultMethod: { none: 'Not chosen' },
    averagePeriod: {
      label: 'Averaging period',
      hint: 'Weighted average is per month, one price for all warehouses.',
      month: 'Month',
    },
    allowNegativeStock: {
      label: 'Allow negative stock',
      hint: 'Issue even when stock is short; the last known price is used.',
    },
    enableItemWiseInventoryAccount: {
      label: 'Stock account per item group',
      hint: 'Each item group may post to a different stock account.',
    },
    defaultInventoryAccount: {
      label: 'Default stock account',
      hint: 'Used when the warehouse, item group and item name no account.',
    },
    stockCountShortageAccount: {
      label: 'Count shortage account',
      hint: 'Shortages awaiting a decision, 1381 by default.',
    },
    stockCountSurplusAccount: {
      label: 'Count surplus account',
      hint: 'Surpluses awaiting a decision, 3381 by default.',
    },
    stockFrozenUpto: {
      label: 'Freeze stock up to',
      hint: 'No stock voucher dated up to this day can be posted or edited.',
    },
    stockFrozenUptoDays: {
      label: 'Freeze after days',
      hint: 'Vouchers older than this many days freeze by themselves.',
      placeholder: 'No limit',
    },
    stockAuthRole: {
      label: 'Role allowed to post in a frozen period',
      hint: 'People with this role can still post into a frozen period.',
    },
    roleAllowedToCreateEditBackDatedTransactions: {
      label: 'Role allowed to back-date',
      hint: 'Only this role can create or edit back-dated stock vouchers.',
    },
    validateMaterialTransferWarehouses: {
      label: 'Check warehouses on material transfers',
      hint: 'Source and target must be in the same company and differ.',
    },
    defaultInTransitWarehouse: {
      label: 'Default in-transit warehouse',
      hint: 'Two-step transfers pass through this warehouse.',
    },
    defaultWarehouse: {
      label: 'Default warehouse for items',
      hint: 'New items take this warehouse when none is chosen.',
    },
    warehouseNoun: 'warehouse',
  },
  change: {
    schedule: 'Schedule the change',
    titleValuation: "Change the company's default valuation method",
    futureTag: 'not begun',
    noteValuation:
      'Only from the start of a fiscal year, so the periods of a year compare. The change is written to the log and can be cancelled before {{day}}.',
    pendingLine: 'Changes to {{method}} on {{day}}',
    cancelPending: 'Cancel the schedule',
    cancelFailed: 'The schedule could not be cancelled.',
    link: 'Change from {{day}}',
    titleCompany: 'Change the inventory accounting method',
    titleItem: 'Change the valuation method of the item',
    apply: 'Change valuation',
    from: 'Applies from',
    to: 'New valuation method',
    toPlaceholder: 'Choose the new method',
    dayYear: '{{day}}, start of fiscal year {{year}}',
    noDay: 'No fiscal year has begun yet',
    whenChanged: 'When changed',
    untilEnd: 'Until the end of {{day}}',
    stillUses: 'Still values by {{method}}',
    opening: 'Stock at {{day}} becomes opening stock by the new method',
    keepsValue: 'Value unchanged',
    nowStock: 'Stock now, as an estimate',
    noteCompany:
      'Only from the start of a fiscal year, so the periods of a year compare. The change is written to the log.',
    noteItem:
      'Only from the start of a fiscal year, so the periods of a year compare. The change is written to the log and can be cancelled before {{day}}.',
    failed: 'Could not change.',
  },
  closing: {
    card: 'Period-end carry-over',
    kind: 'Period kind',
    period: 'Period',
    kinds: { month: 'Month', quarter: 'Quarter', year: 'Year' },
    ruleTt133:
      'Under Circular 133, Articles 60, 61 and 62: the value issued is opening plus receipts less the counted closing stock, posted Dr 632 or the use, Cr 611.',
    ruleTt99:
      'Under Circular 99, clause 13 point b: the value issued is opening plus receipts less the counted closing stock, posted Dr the use, Cr the stock account, without 611 or 631.',
    unregulated:
      'The law does not say how to split the value issued by use; the software splits it by the expense account on the issue vouchers, the rest to 632 (goods, finished goods) or 631/632 (materials, tools). You can change the split before posting.',
    totals: {
      openingValue: 'Opening stock',
      receiptValue: 'Receipts in the period',
      closingValue: 'Closing stock',
      issueValue: 'Value issued',
    },
    missing:
      '{{count}} items have no approved count on the last day of the period, so it cannot be carried over yet.',
    splitTitle: 'Value issued split by use',
    splitHint:
      'The total of each stock account must equal the value issued from it.',
    stockAccount: 'Stock account',
    useAccount: 'Use',
    amount: 'Amount',
    make: 'Create carry-over',
    run: 'Work out the figures',
    post: 'Post the carry-over',
    saveSplits: 'Save the split',
    cancel: 'Cancel carry-over',
    cancelTitle: 'Cancel the carry-over of this period?',
    cancelBody:
      'Its entries are reversed and the period opens again to stock vouchers. Only possible while the next period has no carry-over.',
    cancelReason: 'Cancelled from the stock period-end page',
    status: {
      none: 'Not carried over',
      draft: 'Figures not worked out',
      running: 'Working out',
      ready: 'Worked out, ready to post',
      failed: 'Working out failed',
      posted: 'Carried over',
    },
    previewFailed: 'This period cannot be previewed.',
    failed: 'It could not be done.',
  },
  period: {
    title: 'Month-end close',
    description:
      'What to do when a month ends so that costs and stock are right.',
    perpetualNote:
      'Every voucher posts to the stock ledger and the GL at once; at month end the items priced by the period are closed.',
    perpetualNotePlain:
      'Each voucher posts to the stock ledger at once; at month end, close the items priced by period.',
    periodicNote:
      'Issues in the month post quantities to the stock ledger; the value follows the carry-over.',
    periodicNext: 'The period-end carry-over comes in the next step.',
    card: 'Period price close',
    cardPending: 'Month {{month}} not closed',
    cardRunning: 'Closing month {{month}}',
    cardFailed: 'Closing month {{month}} failed',
    items: 'Items to re-price',
    rows: 'Issue rows at a provisional price',
    expectedChange: 'Expected change in issue value',
    close: 'Close month {{month}}',
    viewRows: 'View {{count}} rows',
    progress:
      'Priced {{done}} of {{total}} items. Runs in the background; you may leave the page and the Inbox tells you when it is done.',
    locksNote: 'Once closed, month {{month}} is frozen.',
    draftsNote: '{{count}} draft stock vouchers are dated in month {{month}}.',
    viewDrafts: 'View {{count}} vouchers',
    loading: 'Working out the issue rows of the month…',
    noMonths: 'No stock ledger rows to close yet.',
    allClosed: 'Every past month is closed.',
    methodShort: {
      weightedPeriod: 'weighted per period',
      standardCost: 'standard cost',
      bookRate: 'book rate',
    },
    months: 'Months',
    year: 'year {{year}}',
    monthName: 'Month {{month}}',
    counts: '{{items}} items, {{rows}} issue rows',
    columns: {
      month: 'Month',
      status: 'Status',
      items: 'Items',
      rows: 'Issue rows',
      change: 'Issue value changed by the close',
      closedBy: 'Closed by',
    },
    status: {
      open: 'Open',
      pending: 'Not closed',
      running: 'Closing',
      closed: 'Closed',
      failed: 'Failed',
    },
    provisional: 'Provisional',
    expected: 'expected',
    closableFrom: 'Can close from {{day}}',
    notClosed: 'Not closed',
    failed: 'Close failed',
    reopen: 'Reopen',
    reopenTitle: 'Reopen month {{month}}',
    reopenBody:
      "The month's issues go back to the provisional price and the month is unfrozen; closing again re-prices from the start.",
    reopenFailed: 'Could not reopen.',
    closeFailed: 'Could not close.',
    orderPlain:
      'Months are closed one after another. Closing works out the issue rate of each issue again and changes only amounts.',
    order:
      "Months close one after another. The close rewrites the entry of each issue with that voucher's own counter account and changes only the amount.",
    dialog: {
      title: 'Close prices for {{month}}',
      items: 'Items re-priced',
      rows: 'Issue rows re-priced',
      provisional: 'Issue value posted provisionally',
      final: 'Issue value after the close',
      entries: 'Entries rewritten, dated {{day}}',
      debit: 'Debit',
      credit: 'Credit',
      amount: 'Amount',
      from: 'From issue rows',
      rowsFrom: '{{count}} issue rows',
      total: 'Total',
      pair: 'Dr {{debit}}, Cr {{credit}}',
      keeps:
        'Each issue keeps its own counter account; the close rewrites only the amount.',
      top: 'Period average, changing most',
      topOf: '{{shown}} of {{total}} items',
      item: 'Item',
      provisionalRate: 'Provisional rate',
      finalRate: 'Period rate',
      change: 'Issue value change',
      rateMove: '{{from}} to {{to}}',
      factors: 'Difference factors',
      factorItems: '{{count}} book-rate items',
      bookValue: 'Book value',
      actualValue: 'Actual value',
      factor: 'Factor',
      factorMove: 'Book {{book}}, actual {{actual}}',
      itemLine: '{{code}}, stock {{account}}',
      factorHint:
        'Factor = actual value (opening + receipts) divided by book value (opening + receipts). Actual issue price = book issue price × factor.',
      locks: 'Once closed, month {{month}} is frozen.',
      drafts:
        '{{count}} draft stock vouchers dated in month {{month}} can no longer be submitted; submit them or change their date first.',
      viewDrafts: 'View {{count}} vouchers',
    },
  },
  margins: {
    title: 'Retail margin rates',
    description:
      'For items issued at the retail price. Shown because the company has {{count}} items using this method.',
    formula: 'Issue price = price without tax × (1 − rate).',
    lawLead:
      'The law does not say how to find the rate; the software does this:',
    rule: 'it takes the row for the warehouse and item group of the issue; else the "All item groups" row of that warehouse; else it goes up to the parent warehouse. Among the matching rows it takes the one with the latest effective day not after the posting day. The selling price comes from the price list of the row; empty means the standard selling price of the item; with neither, the voucher cannot be posted.',
    search: 'Search warehouse, item group',
    groupWarehouse: 'group warehouse',
    allGroups: 'All item groups',
    standardPrice: 'Standard price of the item',
    pickWarehouse: 'Choose a warehouse',
    columns: {
      warehouse: 'Warehouse',
      group: 'Item group',
      percent: 'Rate',
      priceList: 'Selling price list',
      from: 'Effective from',
      note: 'Note',
    },
    fromDay: 'from {{day}}',
    add: 'Add a rate',
    range: 'Rate from 0 to under 100',
    delete: 'Delete the rate',
    fill: 'Choose a warehouse, enter the rate and the effective day.',
    failed: 'Could not save.',
    example: {
      title: 'Example from the data',
      line: '{{item}}, issued from {{warehouse}} on {{day}}',
      row: 'Row {{number}}, rate {{percent}}%',
      percent: 'Rate {{percent}}%',
      priceInList: 'Price without tax in "{{list}}"',
      priceStandard: 'Standard price of the item without tax',
      rate: 'Issue price',
    },
  },
  warehouse: {
    inTransitHint:
      'A two-step transfer into this warehouse goes through that one.',
    facts: { type: 'Type', parent: 'Parent', address: 'Address' },
    deactivateBlocked:
      'The warehouse still holds {{formatted}} items. Move them out before turning it off.',
    deleteBlocked:
      'The warehouse has {{formatted}} ledger rows and cannot be deleted.',
    childrenTab: 'Sub-warehouses',
    childrenTitle: 'Sub-warehouses',
    childrenCount: '{{count}} warehouses',
    noChildren: 'This warehouse has no sub-warehouses.',
    addChild: 'Add sub-warehouse',
    groupKind: 'Group',
    itemsCount: '{{count}} items',
    tab: 'Stock',
    itemsWithStock: 'Items in stock',
    inTransit: 'Default in-transit warehouse',
    children: 'Sub-warehouses',
    lockedGroup:
      'The warehouse already has {{count}} ledger rows, so it cannot become a group.',
    accountSource: {
      warehouse: 'From this warehouse.',
      parentWarehouse: 'From the parent warehouse.',
      company: "From the company's default stock account.",
      item: "From the company's default stock account.",
      itemGroup: "From the company's default stock account.",
    },
    accountNone:
      'No stock account: set it on the warehouse, its parent or the company.',
    noBalance: 'This warehouse holds no stock yet.',
    search: 'Find an item by name or code',
    emptyItems: '{{count}} items are out of stock and not listed',
    columns: { item: 'Item' },
    total: 'Total',
    more: '{{count}} smaller rows more, search by name to see them.',
  },
  item: {
    inUse: 'In use',
    headLine: '{{code}}, {{group}} counted in {{unit}}',
    facts: {
      group: 'Item group',
      uom: 'Unit',
      stock: 'Stock',
      stockValue: '{{qty}} in {{count}} warehouses',
    },
    tab: 'Stock',
    figures: { value: 'Stock value', none: 'None' },
    groups: {
      figures: 'Stock',
      stock: 'Inventory control',
      accounting: 'Accounting',
    },
    hasBatchNo: 'Kept by batch',
    hasBatchNoHint:
      'Each batch has its own number and price; issues, transfers and counts must pick a batch. Needed before specific identification is used; fixed once the item has stock entries.',
    isStockItem: 'Keep in stock',
    lockedStock:
      '{{formatted}} stock ledger rows exist, so this cannot be turned off.',
    valuationMethod: 'Valuation method',
    followsCompanyHint: "Left empty, the company's method applies",
    followsCompany: "The company's: {{method}}",
    lockedMethod:
      'The stock ledger has rows, so this is locked until the end of the year.',
    methodWhy:
      'Only the methods {{framework}} allows for {{kind}} are listed; the others do not fit this kind of item.',
    defaultWarehouse: 'Default warehouse',
    valuationRate: 'Fallback rate',
    valuationRateHint:
      'Used when a warehouse has no ledger row of this item yet.',
    endOfLife: 'Out of use from',
    endOfLifeNone: 'Not set',
    stockAccount: 'Stock account',
    accountSource: {
      item: 'Set on this item.',
      itemGroup:
        'From the item group, because the company keeps a stock account per kind of item.',
      warehouse: 'From the warehouse that holds the item.',
      parentWarehouse: 'From the parent of the warehouse that holds the item.',
      company: 'From the default stock account of the company.',
    },
    accountNone:
      'No stock account yet: set one on the item, item group, warehouse or company.',
    frameworks: { tt99: 'Circular 99', tt133: 'Circular 133' },
    kinds: {
      material: 'materials',
      tools: 'tools and supplies',
      finished: 'finished goods',
      goods: 'goods',
      other: 'other items',
    },
    saveFailed: 'Could not save.',
    undo: 'Discard changes',
    save: 'Save',
    noBalance: 'No stock in any warehouse yet',
    balances: 'Stock by warehouse',
    warehouses: '{{count}} warehouses',
    total: 'Total',
    atRate: 'at {{rate}}',
    columns: {
      warehouse: 'Warehouse',
      qty: 'Stock',
      value: 'Value',
      rate: 'Average rate',
      last: 'Last movement',
      layerDate: 'Received',
      voucher: 'Voucher',
      left: 'Left',
      layerRate: 'Receipt rate',
    },
    layers: 'Left in stock by receipt',
    layerFirst: 'The next issue takes this receipt first',
    layersNote:
      'Shown for the first-in first-out method only. Averages do not split by receipt.',
    rates: {
      levels: '{{count}} levels',
      from: 'Effective from',
      note: 'Note',
      pickDay: 'Pick a day',
      current: 'Used for issues of month {{month}}',
      fill: 'Pick the effective day and enter a rate above zero.',
      failed: 'Could not save.',
      rule: 'The effective day is not in the future and comes after the previous level',
      factors: 'Difference factors of closed months',
      factorsNote:
        'During the month issues post at the book rate. The close multiplies by the factor between the actual and the book price (Circular 133 Article 24 clause 1 point d).',
      book: {
        title: 'Book rate',
        rate: 'Book rate',
        placeholder: 'Rate',
        add: 'Add a book rate',
      },
      standard: {
        title: 'Standard cost',
        rate: 'Standard cost',
        placeholder: 'Cost',
        add: 'Add a standard cost',
      },
    },
  },
};
