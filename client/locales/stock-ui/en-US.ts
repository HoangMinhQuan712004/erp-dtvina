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
    autoReorder: {
      label: 'Make requests automatically',
      hint: 'Once a day, by the reorder levels of each item.',
    },
    reorderTime: {
      label: 'Run time',
      hint: "The company's time, 24-hour clock.",
    },
    reorderNotifyRole: {
      label: 'Role to tell',
      hint: 'People with this role are told when requests are made.',
    },
    autoCreateBatch: {
      label: 'Make a new batch on receipt',
      hint: 'A receipt line of an item kept by batch with no batch takes the next number of the series.',
    },
    pickBatchBy: {
      label: 'Suggest the batch to issue by',
      hint: 'You still confirm before it is used. Not applied to goods priced by identification.',
      options: {
        expiry: { label: 'Earliest expiry first', description: 'The batch that expires first is suggested first.' },
        fifo: { label: 'First in, first out', description: 'The batch that came in first is suggested first.' },
      },
    },
    batchExpiryAlertDays: {
      label: 'Warn of batches expiring within',
      hint: 'The default of the Batches expiring report.',
      unit: 'days',
      shown: '{{count}} days',
    },
    actionIfQualityInspectionIsNotSubmitted: {
      label: 'When the inspection is not approved',
      hint: 'A row that needs an inspection whose inspection is a draft or missing.',
      options: {
        Stop: { label: 'Stop', description: 'The voucher cannot be approved.' },
        Warn: { label: 'Warn', description: 'It can be approved; the screen points at the rows.' },
      },
    },
    actionIfQualityInspectionIsRejected: {
      label: 'When the inspection failed',
      hint: 'A row whose inspection result is Rejected.',
      options: {
        Stop: { label: 'Stop', description: 'The voucher cannot be approved.' },
        Warn: { label: 'Warn', description: 'It can be approved; the screen points at the rows.' },
      },
    },
    allowToMakeQualityInspectionAfterPurchaseOrDelivery: {
      label: 'Allow an inspection after receipt or delivery',
      hint: 'An approved receipt or purchase invoice can still get an inspection and is not blocked.',
    },
    pickSerialBy: {
      label: 'Suggest serial numbers to issue by',
      hint: 'An issue line that names no serial takes them this way.',
      options: {
        fifo: { label: 'First in, first out', description: 'Takes the serials that came into the warehouse first.' },
        none: { label: 'No suggestion', description: 'The issue line must name each serial.' },
      },
    },
    next: { batch: 'Next batch: {{number}}', serialNo: 'Next serial: {{number}}', change: 'Change the pattern in Document numbering' },
    offNote: {
      before: 'The groups Batches and expiry, Serial numbers show only when the matching feature is on in',
      beforeBatch: 'The group Batches and expiry shows only when the matching feature is on in',
      link: 'Modules and features',
      after: '.',
    },
    groups: {
      lots: {
        title: 'Batches',
        description: 'How batch numbers are made when goods kept by batch come in.',
      },
      expiry: {
        title: 'Batches and expiry',
        tag: 'With the Expiry feature',
        description: 'Which batch is suggested on an issue and when to warn of expiry.',
      },
      quality: {
        title: 'Quality inspection',
        tag: 'With the Quality inspection feature',
        description: 'Whether a voucher with a missing or failed inspection is stopped or only warned about on approval.',
      },
      serials: {
        title: 'Serial numbers',
        tag: 'With the Serial numbers feature',
        description: 'Which serials an issue takes when its line names none, and the shared series.',
      },
      reorder: {
        title: 'Reordering',
        description:
          'When an item falls to its reorder level, a material request is made automatically.',
      },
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
      hint: 'Chosen once at setup; it can be changed until the first stock entry.',
    },
    valuationPeriodKind: {
      label: 'Period of the average price',
      hint:
        'During the period issues post a provisional price; when it ends you close it to re-price. Choose once: after the first close it cannot change.',
      hintLocked:
        'During the period issues post a provisional price; when it ends you close it to re-price.',
      freezeKindNote: 'Closing the price of a period also freezes that period.',
      info: 'This row is here because {{items}} items are on period-average cost.',
      infoRows: 'No period closed yet: {{rows}} issue rows since {{since}} carry a provisional price.',
      facts: {
        monthEnded: '{{list}} ended, <strong>can be closed now</strong>. 12 closes a year.',
        monthGoing: '{{period}} is running and can be closed from {{day}}. 12 closes a year.',
        quarter: '{{period}} can be closed from {{day}}. Months {{months}} carry a provisional price until then.',
        year: '{{period}} can be closed from {{day}}. Every report in the year carries a provisional price.',
      },
      month: {
        label: 'Month',
        line: 'The price is closed each month once it has ended; prices are provisional within the month only.',
      },
      quarter: {
        label: 'Quarter',
        line: 'The price is closed each quarter of the fiscal year; the months in a quarter carry provisional prices until then.',
      },
      year: {
        label: 'Year',
        line: 'The price is closed each fiscal year; every report in the year carries provisional prices until then.',
      },
      locked: 'A period has been closed, so this cannot be changed.',
    },
    valuationMethod: {
      label: 'Default valuation method',
    },
    allowNegativeStock: {
      label: 'Allow negative stock',
      hint: 'Issue even when stock is short; the last known price is used.',
    },
    enableItemWiseInventoryAccount: {
      label: 'Stock account per item group',
    },
    defaultInventoryAccount: {
      label: 'Default stock account',
      hint: 'Used when the warehouse and the item have no account of their own.',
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
    },
    roleAllowedToCreateEditBackDatedTransactions: {
      label: 'Role allowed to back-date',
      hint: 'Empty: anyone who can post stock vouchers may back-date.',
    },
    validateMaterialTransferWarehouses: {
      label: 'Check warehouses on material transfers',
      hint: 'Source and target must differ.',
    },
    defaultInTransitWarehouse: {
      label: 'Default in-transit warehouse',
      hint: 'Two-step transfers pass through this warehouse.',
    },
    defaultWarehouse: {
      label: 'Default warehouse for items',
    },
    warehouseNoun: 'warehouse',
  },
  lockedOnce: 'Stock figures exist, so this cannot be changed.',
  closing: {
    card: 'Stock count and carry-over',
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
      openingValue: 'Opening stock of the {{unit}}',
      receiptValue: 'Receipts in the {{unit}}',
      closingValue: 'Closing stock of the {{unit}} by count',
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
    make: 'Carry over {{period}}',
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
    chipNone: '{{periodCap}} not carried over',
    periodLine: '{{period}}, from {{from}} to {{to}}. The period follows Stock settings and is not chosen here.',
    step1: 'Stock count',
    counted:
      '{{counted}} of {{total}} warehouses have a count dated {{day}}, covering {{pairs}} pairs of warehouse and item.',
    countedItems: '{{count}} items have a count on {{day}}.',
    viewCounts: 'View {{count}} counts',
    viewItems: 'View {{count}} items',
    columnCounted: 'Warehouses counted',
    countedOf: '{{counted}}/{{total}} warehouses',
    step2: 'Work out the issue value by item',
    step3: 'Split the issue value by use',
    editSplits: 'Edit the split',
    columnIssue: 'Issue value',
    columnBy: 'Carried over by',
    notWorked: 'Not worked out',
    carryFrom: 'Can be carried over from {{day}}',
    previewFailed: 'This period cannot be previewed.',
    failed: 'It could not be done.',
  },
  period: {
    kindChip: 'Average price period: {{kind}}',
    kinds: { month: 'Month', quarter: 'Quarter', year: 'Year' },
    lists: { month: 'Months', quarter: 'Quarters', year: 'Years' },
    units: { month: 'month', quarter: 'quarter', year: 'year' },
    columnsKind: { month: 'Month', quarter: 'Quarter', year: 'Year' },
    goingChip: '{{periodCap}} is open',
    closableLabel: 'Can be closed from',
    since: 'since {{from}}',
    goingNote:
      'Stock reports, the stock ledger and the cost of goods of {{period}} carry provisional prices; financial reports made before the close say "cost of goods at provisional prices".',
    names: {
      month: 'month {{n}}',
      quarter: 'quarter {{n}}',
      year: 'year {{n}}',
    },
    periodicKind: 'Issues during the {{unit}} post their quantity to the stock ledger; the value comes after the carry-over.',
    blockers: {
      repost:
        'Stock is being valued again for {{count}} edited voucher ({{voucher}}, dated {{day}}). It can be closed when that is done, usually within a minute.',
      repostPlain:
        'Stock is being valued again for {{count}} edited voucher. It can be closed when that is done, usually within a minute.',
      previous: 'Close {{period}} first: periods are closed one after the other.',
      notOver: 'This period is not over; it can be closed from {{day}}.',
    },
    modeKind:
      'Issues during the period post a provisional price; closing the period rewrites the price of every issue of the whole {{unit}}.',
    rangeLine: 'from {{from}} to {{to}}',
    locksNoteKind: 'Once closed, the whole {{period}} is frozen.',
    sub: {
      quarter: {
        title: 'By month',
        note: 'every month changes because entries are dated on the voucher',
        rowsTitle: 'Provisional issue rows by month',
      },
      year: {
        title: 'By quarter',
        note: 'every quarter changes because entries are dated on the voucher',
        rowsTitle: 'Provisional issue rows by quarter',
      },
      rows: 'Issue rows',
      change: 'Change',
      untilNow: '{{name}} so far',
    },
    daysLeft: '{{count}} days left',
    orderKindAcc:
      'Close one {{unit}} after another. The close rewrites the entry of each issue on its own date and counter account, changing only the amount. Reopening opens the whole {{unit}}, {{rule}}.',
    orderKindPlain:
      'Close one {{unit}} after another. The close re-prices each issue, changing only the amount. Reopening opens the whole {{unit}}, {{rule}}.',
    reopenRule: {
      month: 'only the latest closed month',
      quarter: 'only the latest closed quarter',
      year: 'only while the next year is not closed',
    },
    reopenOf: 'Reopen {{period}}',
    reopenAsk: 'Reopen {{period}}?',
    reopenIntro: 'Reopens the whole {{unit}}, from {{from}} to {{to}}. A single {{sub}} cannot be opened alone.',
    reopenRows: 'Issue rows back to provisional',
    reopenEntries: 'Rewritten entries removed',
    reopenLock: 'Stock lock date moves back to',
    reopenNote: 'Fix the vouchers, then close {{period}} again before closing {{next}}.',
    failedTitle: 'Could not close {{period}}: {{count}} item could not be priced.',
    failedTail:
      'Fix the receipts or issues of this item and close again; the other items have not been rewritten.',
    viewItemLedger: 'Open the item stock ledger',
    closeAgain: 'Close {{period}} again',
    emptyTitle: 'No period to close yet',
    emptyText:
      'The first period is the {{unit}} of the first stock voucher, and closes when it ends. The period is the {{unit}}, chosen in Stock settings; once the first one is closed it cannot change.',
    emptyEntry: 'Create a stock receipt',
    emptySettings: 'Stock settings',
    runningLock: 'While closing, stock vouchers dated from {{from}} to {{to}} cannot be created, edited or cancelled.',
    namesYear: {
      month: 'month {{n}}/{{year}}',
      quarter: 'quarter {{n}}/{{year}}',
      year: 'year {{n}}',
    },
    namesCap: {
      month: 'Month {{n}}',
      quarter: 'Quarter {{n}}',
      year: 'Year {{n}}',
    },
    title: 'Month-end close',
    description:
      'What to do when a period ends so that costs and stock are right.',
    perpetualNote:
      'Every voucher posts to the stock ledger and the GL at once; at month end the items priced by the period are closed.',
    perpetualNotePlain:
      'Each voucher posts to the stock ledger at once; at month end, close the items priced by period.',
    periodicNote:
      'Issues in the month post quantities to the stock ledger; the value follows the carry-over.',
    periodicNext: 'The period-end carry-over comes in the next step.',
    card: 'Period price close',
    cardPending: '{{periodCap}} not closed',
    cardRunning: 'Closing {{period}}',
    cardFailed: 'Closing {{period}} failed',
    items: 'Items to re-price',
    rows: 'Issue rows at a provisional price',
    expectedChange: 'Expected change in issue value',
    close: 'Close {{period}}',
    viewRows: 'View {{count}} rows',
    progress:
      'Priced {{done}} of {{total}} items. Runs in the background; you may leave the page and the Inbox tells you when it is done.',
    locksNote: 'Once closed, {{period}} is frozen.',
    draftsNote: '{{count}} draft stock vouchers are dated in {{period}}.',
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
    monthName: '{{periodCap}}',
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
    reopenTitle: 'Reopen {{period}}',
    reopenBody:
      "The month's issues go back to the provisional price and the month is unfrozen; closing again re-prices from the start.",
    reopenFailed: 'Could not reopen.',
    closeFailed: 'Could not close.',
    orderPlain:
      'Months are closed one after another. Closing works out the issue rate of each issue again and changes only amounts.',
    order:
      "Months close one after another. The close rewrites the entry of each issue with that voucher's own counter account and changes only the amount.",
    dialog: {
      title: 'Close prices for {{period}}',
      range: 'from {{from}} to {{to}}',
      items: 'Items re-priced',
      itemsSub: '{{count}} items on period-average cost',
      rows: 'Issue rows re-priced',
      rowsSub: 'posted on the day of each issue',
      provisional: 'Issue value posted provisionally',
      final: 'Issue value after the close',
      byMonth: 'By month',
      byMonthNote: 'entries are rewritten on the day of each voucher',
      monthCol: 'Month',
      rowsCol: 'Issue rows',
      provCol: 'Provisional issue value',
      afterCol: 'After the close',
      changeCol: 'Change',
      sumRow: 'Total {{period}}',
      monthName: 'Month {{n}}/{{year}}',
      entries: 'Entries rewritten',
      debit: 'Debit',
      credit: 'Credit',
      amount: 'Amount',
      from: 'From issue rows',
      rowsFrom: '{{count}} issue rows',
      total: 'Total',
      pair: 'Dr {{debit}}, Cr {{credit}}',
      keeps:
        'Each issue keeps its own date and counter account; the close rewrites only the amount.',
      top: 'Period average, changing most',
      topOf: '{{shown}} of {{total}} items',
      item: 'Item',
      provisionalRate: 'Provisional average rate',
      finalRate: 'Rate for the {{unit}}',
      change: 'Issue value change',
      rateMove: '{{from}} to {{to}}',
      factors: 'Difference factors',
      factorItems: '{{count}} book-rate items, worked out for the whole {{unit}}',
      bookValue: 'Book value, opening + receipts of the {{unit}}',
      actualValue: 'Actual value, opening + receipts of the {{unit}}',
      factor: 'Factor',
      factorMove: 'Book {{book}}, actual {{actual}}',
      itemLine: 'Stock {{account}}',
      locks: 'Once closed, the whole {{period}} is frozen, from {{from}} to {{to}}.',
      affects:
        'Stock ledger, reports and cost of sales for {{what}} change to the {{unit}} price; prints made before need printing again.',
      monthsOf: 'months {{list}}',
      yearOf: 'the whole of {{year}}',
      drafts:
        '{{count}} draft stock vouchers dated in {{period}} can no longer be submitted.',
      viewDrafts: 'View {{count}} vouchers',
    },
  },
  margins: {
    title: 'Retail margin rates',
    description: 'For the {{count}} items issued at the retail price.',
    formula: 'Issue price = price without tax × (1 − rate).',
    rule: 'The law sets no way to find the rate. The row for the warehouse and item group is taken, else the one of the parent warehouse.',
    search: 'Search warehouse, item group',
    rulePlain:
      'The law sets no way to find the rate. The row for the warehouse is taken, else the one of the parent warehouse.',
    searchPlain: 'Search warehouse',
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
