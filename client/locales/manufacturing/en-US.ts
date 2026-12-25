import { mergeLocale, withDocsErrors } from './merge.js';
import { screensLocale } from './screens.js';
/** Manufacturing, dot 0 (docs/design/san-xuat-fields/dot-0-nen.md): the switch, two catalogs, the settings, permissions and document names. */
const core = {
  features: {
    parts: {
      manufacturing:
        'Operations, Workstations, Manufacturing settings; later BOMs, Work orders, Job cards, Material issues, Finished goods entries',
    },
  },
  docs: {
    subsystems: { manufacturing: 'Manufacturing' },
  },
  catalogs: {
    modules: {
      manufacturing: {
        title: 'Manufacturing',
        titleRail: 'Factory',
        description: 'Work orders, operations, materials and finished goods.',
      },
    },
    groups: {
      manufacturingDocuments: 'Documents',
      manufacturingSetup: 'Catalogs',
    },
    types: {
      operation: 'Operation',
      routing: 'Routing',
      workstation: 'Workstation',
    },
    operation: {
      title: 'Operations',
      description:
        'The steps that make a product, each with a default workstation.',
      new: 'New operation',
      newTitle: 'New operation',
      emptyTitle: 'No operations yet',
      emptyText:
        'Add operations such as Printing, Laminating, Die cutting for the BOMs.',
    },
    routing: {
      title: 'Routing',
      description:
        'A named sequence of operations and stations; a BOM picks one to take its operations.',
      new: 'New routing',
      newTitle: 'New routing',
      emptyTitle: 'No routing yet',
      emptyText:
        'Add routings such as Printing, Laminating, Die cutting, Gluing for BOMs to reuse.',
      operationsTab: 'Operations',
    },
    workstation: {
      title: 'Workstations',
      description:
        'The machine or team that does an operation, with its cost per hour.',
      new: 'New workstation',
      newTitle: 'New workstation',
      emptyTitle: 'No workstations yet',
      emptyText:
        'Add workstations such as the press or the laminator to attach them to operations.',
    },
    fields: {
      operationCount: 'Operations',
      defaultWorkstationId: 'Default workstation',
      hourRate: 'Hour rate',
      hourRateLabour: 'Labour',
      hourRateElectricity: 'Electricity',
      hourRateRent: 'Machine depreciation',
      hourRateConsumable: 'Consumables',
      normalCapacityHours: 'Normal capacity (hours a month)',
      operatingComponentAccountId: 'Operating cost account of the station',
      warehouseId: 'Workshop warehouse',
    },
    hints: {
      workstationHourRate:
        'The cost of an hour of running. Fill in the parts below and the hour rate becomes their sum.',
      workstationCapacity:
        'Used to spread the fixed production overhead in the period costing (TT99, account 154, principle d).',
      workstationAccount:
        'Left empty, the default operating cost account of the Manufacturing settings is used.',
    },
  },
  catalogForm: {
    groups: {
      workstationCost: 'Hour rate',
      workstationBooks: 'Accounting',
    },
  },
  accounting: {
    errors: {
      ACCOUNTING_MFG_COST_NEGATIVE: 'A cost of an hour is not below zero.',
      ACCOUNTING_MFG_CAPACITY_INVALID:
        'The normal capacity is hours of a month, above 0 and at most 744.',
      ACCOUNTING_MFG_WORKSTATION_OFF:
        'This default workstation is switched off.',
      ACCOUNTING_MFG_WAREHOUSE_GROUP:
        'A group warehouse holds no goods; choose a warehouse that is not a group.',
      ACCOUNTING_MFG_ACCOUNT_GROUP: 'Choose a ledger account, not a group.',
      ACCOUNTING_MFG_BOM_ITEM_NOT_STOCK:
        'The finished item must be a stock item.',
      ACCOUNTING_MFG_BOM_QTY: 'The quantity must be above 0.',
      ACCOUNTING_MFG_BOM_NO_ITEMS: 'A BOM needs at least one material row.',
      ACCOUNTING_MFG_BOM_ITEM_FIXED_ASSET: 'A fixed asset is not a material.',
      ACCOUNTING_MFG_BOM_LOSS_RANGE:
        'Process loss must be between 0 and 100 %.',
      ACCOUNTING_MFG_BOM_LOSS_FRACTION:
        'The unit of the item is counted in whole numbers, so the loss cannot be fractional.',
      ACCOUNTING_MFG_BOM_NO_OPERATIONS:
        'A BOM with operations needs at least one operation before approval.',
      ACCOUNTING_MFG_BOM_ROW_OPERATION: 'The operation row has no operation.',
      ACCOUNTING_MFG_BOM_ROW_WORKSTATION:
        'The operation row has no workstation.',
      ACCOUNTING_MFG_OPERATION_CYCLE:
        'The operations form a loop: {{operation}} and {{other}} wait for each other.',
      ACCOUNTING_MFG_OPERATION_UNKNOWN:
        '{{operation}} comes after an operation that is not there.',
      ACCOUNTING_MFG_OPERATION_SELF: '{{operation}} cannot come after itself.',
      ACCOUNTING_MFG_OPERATION_TWICE:
        '{{operation}} is joined twice with {{other}}.',
      ACCOUNTING_MFG_BOM_ROW_TIME:
        'The time of an operation must be above 0 minutes.',
      ACCOUNTING_MFG_BOM_ITEM_OPERATION:
        'This material is tied to an operation that is not in the BOM.',
      ACCOUNTING_MFG_BOM_ROW_WAREHOUSE_GROUP:
        'A group warehouse holds no stock; choose a specific one.',
      ACCOUNTING_MFG_BOM_NOT_FOUND: 'The BOM was not found.',
      ACCOUNTING_MFG_BOM_OPERATIONS_OFF:
        'Cannot turn on "With operations": "Enable operations" is off in Manufacturing Settings.',
      ACCOUNTING_MFG_BOM_ROUTING_OFF: 'This routing is disabled.',
      ACCOUNTING_MFG_ROUTING_SEQUENCE:
        "A row's sequence cannot be less than the previous row's.",
      ACCOUNTING_MFG_WO_BOM:
        "No BOM could be chosen for this order. Pick the item's BOM in use.",
      ACCOUNTING_MFG_WO_BOM_NOT_USABLE:
        'This BOM is not approved or has been stopped, so it cannot make an order.',
      ACCOUNTING_MFG_WO_BOM_ITEM: 'This BOM makes another item.',
      ACCOUNTING_MFG_WO_QTY: 'The quantity to make must be above 0.',
      ACCOUNTING_MFG_WO_QTY_FRACTION:
        "The item's unit counts whole numbers, so the quantity cannot have a fraction.",
      ACCOUNTING_MFG_WO_WAREHOUSE:
        'The order needs a work-in-progress warehouse to move the materials to.',
      ACCOUNTING_MFG_WO_WAREHOUSE_GROUP:
        'A group warehouse holds no stock; pick a specific warehouse.',
      ACCOUNTING_MFG_WO_SO_STATE:
        'This sales order is not confirmed, is closed or has no delivery, so it cannot make an order.',
      ACCOUNTING_MFG_WO_SO_ITEM:
        "The sales order line is not on this order or is not the order's item.",
      ACCOUNTING_MFG_WO_HAS_ENTRIES:
        'The order has issued materials or received goods, so it cannot be cancelled. Cancel those papers first.',
      ACCOUNTING_MFG_WO_PICK_NOTHING: 'No line is chosen.',
      ACCOUNTING_MFG_PAPER_WO_MISSING:
        'The work order of this paper does not exist.',
      ACCOUNTING_MFG_PAPER_WO_STATE:
        'Material is issued or consumed only for a work order that is not started or in progress.',
      ACCOUNTING_MFG_PAPER_RETURN_STATE:
        'Material is returned only after the work order is completed or closed.',
      ACCOUNTING_MFG_PAPER_NO_ROWS: 'The paper has no rows.',
      ACCOUNTING_MFG_PAPER_QTY: 'The quantity of each row must be above zero.',
      ACCOUNTING_MFG_PAPER_ITEM:
        'The item of this row is not a material of the work order.',
      ACCOUNTING_MFG_PAPER_WAREHOUSE: 'Each row needs a warehouse.',
      ACCOUNTING_MFG_PAPER_TRANSFER_EXCESS:
        'Cannot issue or use {{qty}} of {{item}}: the order allows at most {{pending}} more (its need plus the extra percentage, less what was issued). To issue more, raise "Extra issue (%) beyond the need of the order" in Manufacturing settings.',
      ACCOUNTING_MFG_PAPER_ADDITIONAL_EXCESS:
        'The extra issue is more than the extra-material percentage in Manufacturing settings allows.',
      ACCOUNTING_MFG_PAPER_RETURN_EXCESS:
        'The quantity returned is more than is left in the workshop.',
      ACCOUNTING_MFG_PAPER_PRODUCED_EXCESS:
        'The finished goods entered are more than the work order asks for, with its allowance.',
      ACCOUNTING_MFG_PAPER_ENTRY_DUPLICATE:
        'The entries already made cover the quantity of this work order.',
      ACCOUNTING_MFG_PAPER_OPERATIONS_NOT_DONE:
        'An operation of the work order is not done for this quantity.',
      ACCOUNTING_MFG_PAPER_LOSS: 'The loss must be below the quantity made.',
      ACCOUNTING_MFG_ENTRY_OPERATING_ACCOUNT:
        "The operating cost of this entry has no account to be booked to. Choose the default operating cost account in Manufacturing settings (or the workstation's account), then confirm again.",
      ACCOUNTING_MFG_PAPER_CONSUMPTION_OFF:
        'Consumption papers are made only while "Material consumption" is on.',
      ACCOUNTING_MFG_JOB_CARD_WO_MISSING:
        'The job card or its work order does not exist.',
      ACCOUNTING_MFG_JOB_CARD_OPERATION:
        'The operation row of the work order this card is for no longer exists.',
      ACCOUNTING_MFG_JOB_CARD_WO_CLOSED:
        'The work order is closed or stopped, so its job cards cannot be changed.',
      ACCOUNTING_MFG_JOB_CARD_TIME: 'The start must be before the end.',
      ACCOUNTING_MFG_JOB_CARD_OVERLAP:
        'A person works twice at the same time on this card.',
      ACCOUNTING_MFG_JOB_CARD_PENDING:
        'The pending quantity is more than what is left after what was made.',
      ACCOUNTING_MFG_JOB_CARD_QTY:
        'The cards of this operation add up to more than the work order asks for. Lower the quantity, or set the over-production allowance in Manufacturing settings.',
      ACCOUNTING_MFG_JOB_CARD_NO_TIME_LOGS:
        'The card needs at least one time log.',
      ACCOUNTING_MFG_JOB_CARD_PAUSED:
        'The card is paused: resume it and finish the work before approving.',
      ACCOUNTING_MFG_JOB_CARD_NOT_ADDING_UP:
        'The completed quantity, the loss and the pending quantity must add up to the quantity to make.',
      ACCOUNTING_MFG_JOB_CARD_PREVIOUS_NOT_DONE:
        'An operation waits for the one before it: complete that one first.',
      ACCOUNTING_MFG_JOB_CARD_MORE_THAN_PREVIOUS:
        'The completed quantity of this operation cannot be more than the operation before it.',
      ACCOUNTING_MFG_JOB_CARD_LATER_OPERATIONS:
        'A later operation already made or lost more than this. Cancel the cards of the later operation first.',
      ACCOUNTING_MFG_JOB_CARD_OVERPRODUCTION:
        'The completed quantity cannot be more than the quantity the work order asks for.',
      ACCOUNTING_MFG_JOB_CARD_HAS_ENTRIES:
        'This card values finished goods already entered. Cancel the finished goods entries of the work order first.',
      ACCOUNTING_MFG_COSTING_PERIOD:
        'The period needs a first and a last day, the last not before the first.',
      ACCOUNTING_MFG_COSTING_ENDING:
        'The percentage finished of the work in progress is from 0 to 100.',
      ACCOUNTING_MFG_COSTING_OVERLAP:
        'An approved costing already covers a day of this period; the cost would be taken twice.',
      ACCOUNTING_MFG_COSTING_NO_LINES:
        'No work order had cost or finished goods in this period.',
      ACCOUNTING_MFG_COSTING_NO_BASIS:
        'There is cost to share, and neither job-card hours nor finished goods to share it by.',
      ACCOUNTING_MFG_COSTING_ACCOUNT:
        'The chart of accounts has no account 154, 632, (TT99) 621 or (TT133, periodic stock count) 631.',
      ACCOUNTING_MFG_COSTING_NOT_DRAFT: 'Only a draft costing is run again.',
      ACCOUNTING_MFG_COSTING_PERIOD_COSTED:
        'This paper is in a period an approved costing covers: cancel the costing first, then the paper.',
    },
  },
  generalSettings: {
    manufacturing: {
      tab: 'Manufacturing',
      title: 'Manufacturing settings',
      description:
        'Material issue, finished goods entry and the default warehouses of an order.',
      sections: {
        issue: 'Material issue',
        receive: 'Finished goods entry',
        warehouses: 'Default warehouses for a new order',
        books: 'Accounting',
      },
      enableOperationsAndJobCards: {
        label: 'Enable operations',
        hint: 'Allows operations in a BOM. Work orders make job cards for these operations. A BOM that already has operations keeps them when this is turned off.',
      },
      transferExtraMaterialsPercentage: {
        label: 'Extra issue (%) beyond the need of the order',
        hint: 'For when the workshop uses more than the BOM says. 0 locks Additional issue on the order.',
      },
      backflushRawMaterialsBasedOn: {
        label: 'On a finished goods entry, materials used are filled from',
        hint: 'From what was issued: the last entry of an order takes everything left in the workshop warehouse.',
        options: {
          bom: { label: 'BOM' },
          transferred: { label: 'Issued' },
        },
      },
      materialConsumption: {
        label: 'Separate consumption entry',
        hint: 'Record the use of materials on an entry of its own while working, not at the finished goods entry.',
      },
      validateComponentsQuantitiesPerBom: {
        label: 'Do not allow using less than the BOM',
        hint: 'Blocks a finished goods entry with a material row below the BOM.',
      },
      overproductionPercentageForWorkOrder: {
        label: 'Allow making more than the order',
        hint: 'For example an order of 20,000 pieces, {{percent}} % allows entries up to {{limit}}.',
      },
      defaultWipWarehouseId: {
        label: 'Workshop warehouse',
        noun: 'workshop warehouse',
        hint: 'Where the materials issued for an order are kept.',
        hintBooks:
          'Where the materials issued for an order are kept. It shares the stock account of the materials warehouse, so moving goods posts nothing.',
      },
      defaultFgWarehouseId: {
        label: 'Finished goods warehouse',
        noun: 'finished goods warehouse',
      },
      defaultOperatingCostAccountId: {
        label: 'Default operating cost account',
        noun: 'account',
        hint: 'Used when the station names no account by cost part.',
      },
    },
  },
  manufacturing: {
    routing: { lines: { operations: 'Operations' } },
    bom: {
      fields: {
        itemId: 'Finished item',
        itemName: 'Item name',
        quantity: 'For quantity',
        uomId: 'Unit',
        isActive: 'In use',
        isDefault: 'Default',
        withOperations: 'With operations',
        processLossPercentage: 'Process loss (%)',
        processLossQty: 'Process loss',
        currency: 'Currency',
        rawMaterialCost: 'Materials',
        operatingCost: 'Processing',
        totalCost: 'BOM cost',
        operationCount: 'Operations',
        materialSummary: 'Materials',
        description: 'Note',
        routingId: 'Routing',
        qty: 'Quantity',
        rate: 'Rate',
        amount: 'Amount',
        sourceWarehouseId: 'Source warehouse',
        sequence: 'Sequence',
        operationId: 'Operation',
        workstationId: 'Workstation',
        timeInMins: 'Time (min)',
        hourRate: 'Hour rate',
        conversionFactor: 'Conversion factor',
        stockUomId: 'Stock unit',
        stockQty: 'Quantity in stock unit',
        includeItemInManufacturing: 'Use in manufacturing',
        postingDate: 'Date',
        remarks: 'Note',
      },
      lines: { items: 'Materials', operations: 'Operations' },
    },
    workOrder: {
      fields: {
        postingDate: 'Date',
        itemId: 'Item',
        itemName: 'Item name',
        bomId: 'BOM',
        qty: 'Quantity to make',
        uomId: 'Unit',
        producedQty: 'Received in stock',
        processLossQty: 'Process loss',
        materialTransferredForManufacturing: 'Materials issued',
        additionalTransferredQty: 'Additional materials issued',
        wipWarehouseId: 'Work-in-progress warehouse',
        fgWarehouseId: 'Receive goods into',
        sourceWarehouseId: 'Take materials from',
        skipTransfer: 'Skip the work-in-progress warehouse',
        transferMaterialAgainst: 'Issue materials against',
        withOperations: 'With operations',
        plannedStartDate: 'Planned start',
        expectedEndDate: 'Expected end',
        plannedOperatingCost: 'Planned processing',
        actualOperatingCost: 'Actual processing',
        additionalOperatingCost: 'Additional cost',
        totalOperatingCost: 'Total processing cost',
        salesOrderId: 'Sales order',
        salesOrderLineId: 'Sales order line',
        operationCount: 'Operations',
        remarks: 'Remarks',
        requiredQty: 'Required',
        conversionFactor: 'Conversion factor',
        stockUomId: 'Stock unit',
        requiredStockQty: 'Required in stock unit',
        transferredQty: 'Issued',
        consumedQty: 'Used',
        returnedQty: 'Returned',
        operationId: 'Operation',
        includeItemInManufacturing: 'Used in manufacturing',
        rate: 'Rate',
        sequence: 'Order',
        workstationId: 'Workstation',
        timeInMins: 'Time (minutes)',
        hourRate: 'Hour rate',
        completedQty: 'Completed',
        status: 'Status',
      },
      lines: { items: 'Materials', operations: 'Operations' },
      options: {
        transferAgainst: { workOrder: 'Work order', jobCard: 'Job card' },
        operationStatus: {
          pending: 'Not started',
          inProgress: 'In progress',
          completed: 'Completed',
        },
      },
      parts: { produced: 'Received in stock' },
    },
    groups: { price: 'Prices and costs' },
    permissions: {
      section: 'Manufacturing',
      settings: 'Manufacturing settings',
      fixedOverheads: 'Fixed overhead',
      actions: { read: 'View', update: 'Edit' },
    },
    docs: {
      bom: { title: 'BOM' },
      workOrder: { title: 'Work order' },
      jobCard: { title: 'Job card' },
      manufactureTransfer: { title: 'Material issue' },
      manufactureEntry: { title: 'Finished goods entry' },
      manufactureConsumption: { title: 'Consumption entry' },
      productionCosting: { title: 'Period costing' },
    },
  },
  manufacturingScreens: {
    operations: {
      operation: 'Operation',
      workstation: 'Workstation',
      time: 'Time (min)',
      hourRate: 'Hour rate',
      cost: 'Cost',
      timeFor: 'Time for {{per}}',
      hours: '{{count}} h',
      minutes: '{{count}} min',
      total: 'Total',
      add: 'Add operation',
      pickOperation: 'Choose an operation',
      pickWorkstation: 'Choose a workstation',
      rowLabel: 'Row {{number}}',
    },
    bom: {
      title: 'Bill of materials (BOM)',
      menu: 'BOM',
      kind: 'Bill of materials',
      new: 'New BOM',
      newTitle: 'New BOM',
      tabs: {
        active: 'In use',
        draft: 'Draft',
        stopped: 'Stopped',
        all: 'All',
      },
      stages: {
        draft: 'Draft',
        review: 'In review',
        returned: 'Returned',
        cancelled: 'Cancelled',
        active: 'In use',
        stopped: 'Stopped',
      },
      default: 'Default',
      list: {
        number: 'No.',
        item: 'Finished item',
        status: 'Status',
        quantity: 'For',
        uom: 'Unit',
        operations: 'Operations',
        none: 'None',
        search: 'BOM number, finished item',
        cost: 'BOM cost',
      },
      empty: {
        title: 'No BOM yet',
        description:
          'A BOM says which materials and operations a finished item needs.',
      },
      parts: {
        materials: 'Materials',
        operations: 'Operations',
        workOrders: 'Work orders',
      },
      head: {
        item: 'Finished item',
        quantity: 'For quantity',
        loss: 'Process loss',
        lossLine: '{{percent}} %, {{good}} {{uom}} good',
        pickItem: 'Choose the finished item',
      },
      noOperationsNote:
        "A BOM without operations: the work order has no job cards and the finished goods are received right after the materials are issued. The processing cost is only the work order's additional cost.",
      operationsOffNote:
        'To turn on "With operations", turn on "Enable operations" in Settings, Manufacturing.',
      withOperations: 'With operations',
      withOperationsHint:
        'Turn on when the item goes through operations and workstations, to cost the processing.',
      isDefault: 'Default BOM of the item',
      columns: {
        material: 'Material',
        qty: 'Quantity',
        uom: 'Unit',
        warehouse: 'Source warehouse',
        rate: 'Rate',
        amount: 'Amount',
        number: '#',
        operation: 'Operation',
        workstation: 'Workstation',
        time: 'Time (min)',
        hourRate: 'Hour rate',
        cost: 'Cost',
        total: 'Total',
      },
      addMaterial: 'Add material',
      addOperation: 'Add operation',
      pickRouting: 'Choose a routing',
      pickMaterial: 'Choose a material',
      pickOperation: 'Choose an operation',
      pickWorkstation: 'Choose a workstation',
      rowLabel: 'Row {{number}}',
      rowError: 'Row {{row}}, {{field}}: {{message}}',
      lineCount: '{{count}} rows',
      saveDraft: 'Save draft',
      cost: {
        title: 'BOM cost',
        materials: 'Materials',
        processing: 'Processing',
        perUnit: 'One {{uom}} good',
        note: 'Material prices are the stock averages and the hour rates of the workstations when the BOM was saved or its cost last updated. Divided by {{good}} {{uom}} good after process loss.',
      },
      used: {
        title: 'Use',
        approved: 'Approved',
        open: 'Open orders',
        doneMonth: 'Orders done this month',
      },
      other: 'Other',
      remarksHint: 'A note for whoever uses this BOM',
      stop: 'Stop using',
      resume: 'Use again',
      updateCost: 'Update cost',
      costUpdated: 'The BOM cost was updated.',
      makeDefault: 'Make default',
      stopped: 'The BOM is no longer in use.',
      resumed: 'The BOM is in use again.',
      madeDefault: 'Made the default BOM.',
      changeFailed: 'Could not change it. Try again.',
      createFailed: 'Could not create the BOM.',
      saveFirstFailed:
        'The draft could not be saved, so it was not sent for approval.',
      makeOrder: 'Create order',
      workOrdersEmpty: 'No work order has been made from this BOM yet.',
    },
    workOrder: {
      title: 'Work orders',
      menu: 'Work orders',
      kind: 'Work order',
      new: 'Create order',
      newTitle: 'New work order',
      confirm: 'Confirm',
      saveDraft: 'Save draft',
      draftNote: 'Saving a draft makes no job cards yet',
      saveFirstFailed: 'The draft could not be saved, so it was not confirmed.',
      yes: 'Yes',
      no: 'No',
      rowLabel: 'Row {{number}}',
      lateBy: '{{date}}, {{days}} days late',
      noOperationsNote: 'This order has no operations.',
      materialsNote:
        'Taken from BOM {{bom}}, for {{qty}} {{uom}}. To change the materials, edit the BOM.',
      status: {
        draft: 'Draft',
        review: 'In approval',
        returned: 'Returned',
        approved: 'Not started',
        active: 'In progress',
        paused: 'Stopped',
        completed: 'Completed',
        closed: 'Closed',
        cancelled: 'Cancelled',
      },
      tabs: {
        all: 'All',
        active: 'In progress',
        late: 'Late',
        draft: 'Draft',
      },
      list: {
        number: 'Number',
        item: 'Item',
        status: 'Status',
        qty: 'To make',
        produced: 'Received in stock',
        uom: 'Unit',
        expectedEnd: 'Expected end',
        plannedStart: 'Start',
        search: 'Order number, item',
      },
      empty: {
        title: 'No work orders yet',
        description:
          'Create an order from a BOM in use to see which materials to issue.',
      },
      parts: { materials: 'Materials', operations: 'Operations' },
      head: {
        item: 'Item',
        bom: 'BOM',
        qty: 'Quantity to make',
        pickBom: 'Choose a BOM',
        fromBom: 'By BOM {{bom}}, for {{qty}} {{uom}}.',
      },
      progress: {
        done: 'Received {{made}} of {{qty}} {{uom}}',
        left: '{{left}} {{uom}} left',
      },
      groups: {
        plan: 'Plan',
        warehouse: 'Warehouses',
        setup: 'BOM',
        cost: 'Costs',
      },
      columns: {
        material: 'Material',
        forOperation: 'operation {{operation}}',
        required: 'Required',
        uom: 'Unit',
        transferred: 'Issued',
        consumed: 'Used',
        returned: 'Returned',
        value: 'Value used',
        onHand: 'In stock',
        surplus: 'surplus {{qty}}',
        surplusHead: 'Surplus',
        shortHead: 'Short',
        short: 'short {{qty}}',
        total: 'Total',
        operation: 'Operation, workstation',
        completed: 'Completed',
        loss: 'Loss',
        time: 'Planned time',
        hours: 'Hours',
        state: 'Status',
        hourRate: 'Hour rate',
        cost: 'Cost',
      },
      duration: { hours: '{{count}} h', minutes: '{{count}} min' },
    },
    fromOrder: {
      kind: 'Sales order',
      workOrder: {
        title: 'Work orders',
        hint: "Pick the lines to make. Each line becomes a draft work order from the item's default BOM.",
        line: 'BOM {{bom}}, ordered {{ordered}} {{uom}}, already ordered to make {{made}}',
        qty: 'To make',
        make: 'Create draft orders',
        done: '{{count}} draft work order(s) created.',
        empty:
          'No line needs an order: a line needs a default BOM and a quantity not yet ordered to make.',
        failed: 'The orders could not be made. Try again.',
      },
      rawMaterial: {
        title: 'Raw material request',
        hint: 'Pick the lines to buy materials for. Stock on hand is taken off; only what is short goes into the request.',
        line: 'BOM {{bom}}, ordered {{ordered}} {{uom}}',
        make: 'Create draft request',
        done: 'Request {{number}} created.',
        enough: 'No request made: the stock already covers the materials.',
        empty: 'No line to work out materials for: a line needs a default BOM.',
        failed: 'The request could not be made. Try again.',
      },
    },
  },
};

/** The core words, with the screens of dots 3 to 6 (`./screens.ts`) merged in. */
export const manufacturingEn = withDocsErrors(
  mergeLocale(core, screensLocale('en')),
);
