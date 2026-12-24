/** From B20-1 (server part): fixed assets, with the asset category, location, shift factor, asset card, its depreciation books and the movement. */

export const errors = {
  ACCOUNTING_ITEM_ASSET_STOCK: 'A fixed asset item cannot be kept in stock.',
  ACCOUNTING_ITEM_ASSET_CATEGORY_REQUIRED:
    'A fixed asset item needs an asset category.',
  ACCOUNTING_ITEM_ASSET_EXISTS:
    '"Is Fixed Asset" cannot be unchecked, as an asset record exists against the item.',
  ACCOUNTING_ASSET_CATEGORY_NON_DEPRECIABLE:
    'The category cannot be marked non-depreciable, since it has assets being depreciated.',
  ACCOUNTING_ASSET_CATEGORY_BOOK_COUNT:
    'Total number of depreciations of the book row must be at least 1.',
  ACCOUNTING_ASSET_CATEGORY_BOOK_FREQUENCY:
    'Months between two depreciations of the book row must be at least 1.',
  ACCOUNTING_ASSET_CATEGORY_BOOK_SALVAGE:
    'The salvage value percentage must be between 0 and 100.',
  ACCOUNTING_ASSET_CATEGORY_BOOK_RATE:
    'The rate of depreciation cannot be negative.',
  ACCOUNTING_ASSET_CATEGORY_ACCOUNTS_REQUIRED:
    'The asset category needs an accounts row.',
  ACCOUNTING_ASSET_CATEGORY_ACCOUNT_DUPLICATE:
    'The asset category has one accounts row only.',
  ACCOUNTING_ASSET_CATEGORY_ACCOUNT_INVALID:
    'The account must be an active ledger account.',
  ACCOUNTING_ASSET_CATEGORY_ACCOUNT_TYPE:
    'The type of this account does not fit the field. Change the account type or pick another account.',
  ACCOUNTING_ASSET_CATEGORY_ACCOUNT_CURRENCY:
    "The account's currency must be the company's currency.",
  ACCOUNTING_ASSET_CATEGORY_CWIP_ACCOUNT:
    'To account for construction in progress, pick the account in the accounts row or on Default accounts.',
  ACCOUNTING_ASSET_CATEGORY_DEPRECIATION_ACCOUNTS:
    'The category has active depreciable assets, so the accumulated depreciation and depreciation expense accounts are required (in the row or on Default accounts).',
  ACCOUNTING_ASSET_CATEGORY_ACCOUNT_IN_USE:
    'The accounts of the category cannot be changed while it has active assets.',
  ACCOUNTING_ASSET_CATEGORY_FIXED_ACCOUNT_MISSING:
    'Set the fixed asset account in the asset category.',
  ACCOUNTING_ASSET_DEPRECIATION_ACCOUNTS_MISSING:
    'Pick the accumulated depreciation and depreciation expense accounts in the asset category or on Default accounts.',
  ACCOUNTING_ASSET_SHIFT_FACTOR_VALUE:
    'The shift factor must be greater than zero.',
  ACCOUNTING_ASSET_SHIFT_FACTOR_DEFAULT:
    'Another shift factor is the default. Remove its default mark first.',
  ACCOUNTING_ASSET_ITEM_MISSING: 'The item no longer exists.',
  ACCOUNTING_ASSET_ITEM_DISABLED: 'The item has been disabled.',
  ACCOUNTING_ASSET_ITEM_NOT_FIXED:
    'The item of an asset card must be a fixed asset item.',
  ACCOUNTING_ASSET_ITEM_STOCK:
    'The item of an asset card must be a non-stock item.',
  ACCOUNTING_ASSET_CATEGORY_MISSING: 'The item has no asset category.',
  ACCOUNTING_ASSET_NON_DEPRECIABLE:
    'This asset category is non-depreciable. Turn off depreciation or choose another category.',
  ACCOUNTING_ASSET_NET_AMOUNT_REQUIRED: 'Enter the net purchase amount.',
  ACCOUNTING_ASSET_NET_AMOUNT_PURCHASE:
    'The net purchase amount must equal the purchase amount of one single asset.',
  ACCOUNTING_ASSET_PURCHASE_DOCUMENT_REQUIRED:
    'This category books capital work in progress, so the card must come from a purchase receipt or purchase invoice.',
  ACCOUNTING_ASSET_AVAILABLE_DATE_REQUIRED: 'Enter the available-for-use date.',
  ACCOUNTING_ASSET_AVAILABLE_BEFORE_PURCHASE:
    'The available-for-use date cannot be before the purchase date.',
  ACCOUNTING_ASSET_FINANCE_BOOKS_REQUIRED: 'Enter the depreciation details.',
  ACCOUNTING_ASSET_FULLY_DEPRECIATED_CALC:
    'Depreciation cannot be calculated for a fully depreciated asset.',
  ACCOUNTING_ASSET_OPENING_DEPRECIATION:
    'The opening accumulated depreciation cannot exceed the net purchase amount.',
  ACCOUNTING_ASSET_OPENING_COUNT_REQUIRED:
    'Enter the opening number of booked depreciations.',
  ACCOUNTING_ASSET_COST_CENTER_GROUP:
    'The cost centre is a group and cannot be used in transactions.',
  ACCOUNTING_ASSET_COST_CENTER_MISSING:
    'Pick a cost center for the asset, or a depreciation cost center on Default accounts.',
  ACCOUNTING_ASSET_FINANCE_BOOK_DUPLICATE:
    'Each finance book has one row. Pick another one.',
  ACCOUNTING_ASSET_FINANCE_BOOK_EMPTY:
    'With several book rows, every row needs a finance book.',
  ACCOUNTING_ASSET_BOOK_SALVAGE_NEGATIVE:
    'The expected value after useful life cannot be negative.',
  ACCOUNTING_ASSET_BOOK_SALVAGE_TOO_HIGH:
    'The expected value after useful life must be less than the net purchase amount.',
  ACCOUNTING_ASSET_BOOK_START_BEFORE_PURCHASE:
    'The next depreciation date cannot be before the purchase date.',
  ACCOUNTING_ASSET_BOOK_START_BEFORE_AVAILABLE:
    'The depreciation start date cannot be before the available-for-use date.',
  ACCOUNTING_ASSET_BOOK_COUNT:
    'The total number of depreciations must be greater than zero.',
  ACCOUNTING_ASSET_BOOK_FREQUENCY:
    'The months between two depreciations must be greater than zero.',
  ACCOUNTING_ASSET_BOOK_WDV_RATE:
    'The written down value method needs a rate of depreciation or an expected value after useful life.',
  ACCOUNTING_ASSET_BOOK_OPENING:
    'The opening accumulated depreciation cannot exceed the depreciable amount.',
  ACCOUNTING_ASSET_BOOK_OPENING_COUNT:
    'The total number of depreciations must be greater than the opening number of booked depreciations.',
  ACCOUNTING_ASSET_CAPITALIZE_FIRST:
    'A composite asset must be capitalized before it is approved.',
  ACCOUNTING_ASSET_CANCEL_MAINTENANCE:
    'The asset is out of order or in maintenance. Finish the repairs and the maintenance before cancelling the card.',
  ACCOUNTING_ASSET_CANCEL_STATUS:
    'The asset card cannot be cancelled in its present status.',
  ACCOUNTING_ASSET_CANCEL_LINKED:
    'The asset card cannot be cancelled: a submitted document is linked to it. Cancel that document first.',
  ACCOUNTING_ASSET_MOVEMENT_ASSET_STATE:
    'The asset is not approved, is sold, scrapped or capitalized, or is picked twice, so it cannot be moved.',
  ACCOUNTING_ASSET_MOVEMENT_TARGET_LOCATION: 'Pick the target location.',
  ACCOUNTING_ASSET_MOVEMENT_SOURCE_LOCATION_WRONG:
    'The asset is not at the source location picked.',
  ACCOUNTING_ASSET_MOVEMENT_FROM_EMPLOYEE:
    'Pick the person who holds the asset.',
  ACCOUNTING_ASSET_MOVEMENT_FROM_EMPLOYEE_WRONG:
    'This person does not hold the asset.',
  ACCOUNTING_ASSET_MOVEMENT_TO_EMPLOYEE:
    'Pick the person who receives the asset.',
  ACCOUNTING_ASSET_MOVEMENT_SAME_LOCATION:
    'The source and target locations cannot be the same.',
  ACCOUNTING_ASSET_MOVEMENT_DATE_BEFORE:
    'The movement date cannot be earlier than the previous movement.',
  ACCOUNTING_ASSET_MOVEMENT_LINES_REQUIRED: 'Add the assets to move.',
  ACCOUNTING_ASSET_SCHEDULE_START_TOO_EARLY:
    'The asset already has opening booked depreciations; the depreciation start date must be at least that many periods after the available for use date. Correct the dates.',
  ACCOUNTING_ASSET_SCHEDULE_LOW_VALUE:
    'The net purchase amount is too small to depreciate over the number of cycles: the first period comes out as zero or less.',
  ACCOUNTING_ASSET_SCHEDULE_NO_DEFAULT_SHIFT:
    'Set a default asset shift factor to use shift based depreciation.',
  ACCOUNTING_ASSET_SCHEDULE_NOT_FOUND:
    'No depreciation schedule found for this asset and finance book.',
  ACCOUNTING_ASSET_SCHEDULE_NOT_CALCULATED:
    'This asset is not set to calculate depreciation.',
  ACCOUNTING_ASSET_SCHEDULE_ASSET_NOT_APPROVED:
    'The asset is not approved; approve it first.',
  ACCOUNTING_ASSET_SCHEDULE_NOT_DRAFT:
    'Only the schedule of an asset that is not approved yet can be edited.',
  ACCOUNTING_ASSET_SCHEDULE_NOT_MANUAL:
    'Only the schedule of a Manual depreciation book can be edited by hand.',
  ACCOUNTING_ASSET_SCHEDULE_ROW_BOOKED:
    'This period already has a depreciation entry and cannot be changed.',
  ACCOUNTING_ASSET_SCHEDULE_MANUAL_AMOUNT:
    'The depreciation amount of each period must be greater than zero.',
  ACCOUNTING_ASSET_SCHEDULE_MANUAL_DATE:
    'The schedule date cannot be before the available for use date.',
  ACCOUNTING_ASSET_SCHEDULE_MANUAL_TOTAL:
    'The depreciation amounts of the periods not booked must add up to the depreciable value (value after depreciation less the salvage value).',
  ACCOUNTING_ASSET_EXPECTED_VALUE:
    'The expected value after useful life cannot be less than the value left after the whole schedule.',
  ACCOUNTING_ASSET_DEPR_ENTRY_TYPE:
    'An entry with a depreciation account must be of the type Depreciation Entry.',
  ACCOUNTING_ASSET_DEPR_ENTRY_EXPENSE:
    'The depreciation expense account must be an expense account.',
  ACCOUNTING_ASSET_DEPR_ACCOUNT_ROOT:
    'The depreciation expense account must be an income or an expense account.',
  ACCOUNTING_ASSET_DEPR_ROW_BOOKED:
    'This depreciation period already has an entry.',
  ACCOUNTING_ASSET_DEPR_STATUS:
    'The asset is not in a state that books depreciation (it must be approved or partially depreciated, and calculate depreciation).',
  ACCOUNTING_ASSET_SHIFT_ALLOCATION_NO_SCHEDULE:
    'No active depreciation schedule found for this asset and finance book.',
  ACCOUNTING_ASSET_SHIFT_ALLOCATION_NOT_SHIFT_BASED:
    'The depreciation schedule of this asset and finance book is not shift based.',
  ACCOUNTING_ASSET_SHIFT_ALLOCATION_BOOKED:
    'The shift of a period that is already depreciated cannot be changed.',
  ACCOUNTING_ASSET_SHIFT_ALLOCATION_UNBALANCED:
    'The increase in shifts cannot be balanced by reducing the shifts of the rows after the changed rows.',
  ACCOUNTING_ASSET_SHIFT_ALLOCATION_NO_MATCH:
    'No shift matches the difference of the factors.',
  ACCOUNTING_ASSET_SHIFT_ALLOCATION_RESTORE:
    'Cannot cancel: the depreciation schedule has changed or depreciation has been posted after this allocation was approved.',
  ACCOUNTING_ASSET_SHIFT_ALLOCATION_BOOK_REQUIRED:
    'The asset has several depreciation books: choose the finance book.',
  ACCOUNTING_ASSET_CWIP_ACCOUNT_MISSING:
    'Pick the construction in progress account in the asset category or on Default accounts.',
  ACCOUNTING_ASSET_AUTO_NAMING_SERIES_REQUIRED:
    'An item that creates assets automatically needs an asset naming series.',
  ACCOUNTING_ASSET_AUTO_LOCATION_REQUIRED:
    'A row that creates assets automatically needs an asset location.',
  ACCOUNTING_ASSET_PURCHASE_CANCEL_LINKED:
    'Cannot cancel the invoice: a submitted asset is linked to it. Cancel the asset first.',
  ACCOUNTING_ASSET_PURCHASE_RETURN_LINKED:
    'Cannot return: a submitted asset is linked to the original invoice. Cancel the asset first.',
  ACCOUNTING_ASSET_PURCHASE_DOCUMENT_DRAFT:
    'The purchase invoice of the asset must be submitted.',
  ACCOUNTING_ASSET_PURCHASE_DOCUMENT_QTY:
    'More assets than the quantity of the purchase invoice.',
  ACCOUNTING_ASSET_PURCHASE_EXISTING:
    'An existing asset cannot be linked to a purchase invoice.',
  ACCOUNTING_ASSET_SALE_ASSET_REQUIRED:
    'A row selling an asset item must name the asset.',
  ACCOUNTING_ASSET_SALE_RETURN_AGAINST_REQUIRED:
    'A return of an asset sale must name the original invoice.',
  ACCOUNTING_ASSET_SALE_NOT_APPROVED: 'The asset sold must be submitted.',
  ACCOUNTING_ASSET_SALE_STATUS:
    'The asset cannot be sold in its current status.',
  ACCOUNTING_ASSET_SALE_ALREADY_SOLD: 'This asset is already sold.',
  ACCOUNTING_ASSET_SALE_BEFORE_DEPRECIATION:
    'The sale date cannot be before the last depreciation entry.',
  ACCOUNTING_ASSET_SALE_QTY:
    'The sell quantity exceeds the quantity of the asset.',
  ACCOUNTING_ASSET_SALE_NOT_PREPARED:
    'The asset still has depreciation to book or a part to split before the sale: approve the invoice straight from the draft, or book the depreciation up to the sale date first.',
  ACCOUNTING_ASSET_DISPOSAL_ACCOUNTS_MISSING:
    'Pick the disposal income account, the disposal expense account and the depreciation cost center on Default accounts.',
  ACCOUNTING_ASSET_DISPOSAL_DATE_BEFORE_AVAILABLE:
    'The disposal date cannot be before the available-for-use date.',
  ACCOUNTING_ASSET_SCRAP_STATUS:
    'The asset must be submitted and not sold, scrapped or capitalized.',
  ACCOUNTING_ASSET_SCRAP_FUTURE:
    'An asset cannot be scrapped on a future date.',
  ACCOUNTING_ASSET_SCRAP_BEFORE_PURCHASE:
    'The scrap date cannot be before the purchase date.',
  ACCOUNTING_ASSET_SCRAP_BEFORE_DEPRECIATION:
    'The scrap date cannot be before the last depreciation entry.',
  ACCOUNTING_ASSET_RESTORE_NOT_SCRAPPED:
    'The asset is not scrapped, so it cannot be restored.',
  ACCOUNTING_ASSET_SPLIT_STATUS:
    'The asset cannot be split in its current status.',
  ACCOUNTING_ASSET_SPLIT_QTY:
    'The split quantity must be above 0 and below the quantity of the asset.',
  ACCOUNTING_ASSET_NOT_FOUND: 'The asset does not exist.',
  ACCOUNTING_ASSET_ADJUST_NOT_APPROVED:
    'The asset must be submitted before its value is adjusted.',
  ACCOUNTING_ASSET_ADJUST_DISPOSED:
    'The asset is sold, scrapped or capitalized, so its value cannot be adjusted.',
  ACCOUNTING_ASSET_ADJUST_BEFORE_PURCHASE:
    'The adjustment date cannot be before the purchase date of the asset.',
  ACCOUNTING_ASSET_ADJUST_BEFORE_DEPRECIATION:
    'The adjustment date cannot be before the last depreciation entry.',
  ACCOUNTING_ASSET_ADJUST_NEGATIVE: 'The new asset value cannot be negative.',
  ACCOUNTING_ASSET_ADJUST_BOOK_NOT_ON_ASSET:
    'The finance book is not set on the asset.',
  ACCOUNTING_ASSET_ADJUST_BOOK_REQUIRED:
    'Select a finance book, as the asset has named finance books.',
  ACCOUNTING_ASSET_ADJUST_NO_DIFFERENCE:
    'The new asset value is the same as the current asset value.',
  ACCOUNTING_ASSET_ADJUST_ACCOUNT:
    'The difference account must be an existing ledger account.',
  ACCOUNTING_ASSET_ADJUST_SPLIT_AFTER:
    'The asset was split after this adjustment, so it cannot be cancelled. Adjust the value of each asset instead.',
  ACCOUNTING_ASSET_STOCK_ITEM:
    'Material must be an item kept in stock that is not itself a fixed asset and is in use.',
  ACCOUNTING_ASSET_STOCK_WAREHOUSE:
    'Choose the warehouse the material is taken from.',
  ACCOUNTING_ASSET_STOCK_QTY:
    'The quantity must be above zero, and a row with serial numbers needs as many as its quantity.',
  ACCOUNTING_ASSET_STOCK_ACCOUNT:
    'Choose the account the value of the material goes to (an account that takes entries).',
  ACCOUNTING_ASSET_STOCK_PERIODIC_CAPITALIZE:
    'A company that counts stock at the end of the period makes no entry when material is used, so its value cannot be added to the cost of an asset.',
  ACCOUNTING_ASSET_CAPITALIZATION_NO_SOURCE:
    'Name consumed assets, services or material.',
  ACCOUNTING_ASSET_RECEIPT_LOCATION:
    'An asset item that makes its own cards needs a location on the line.',
  ACCOUNTING_ASSET_RECEIPT_QTY:
    'An asset item makes one card for each unit, so the quantity must be a whole number.',
  ACCOUNTING_ASSET_RECEIPT_NAMING_SERIES:
    'The item makes its cards by itself but has no naming series.',
  ACCOUNTING_ASSET_RECEIPT_RETURN_LINKED:
    'The receipt has approved assets linked to it. Cancel the assets before returning it.',
  ACCOUNTING_ASSET_RECEIPT_CANCEL_LINKED:
    'This receipt is linked to an approved asset. Cancel the asset first.',
  ACCOUNTING_ASSET_RECEIPT_PRICE_DEPRECIATING:
    'The asset made from the receipt already depreciates, so the price of the invoice cannot change its cost here.',
  ACCOUNTING_ASSET_REPAIR_STATUS:
    'The asset is sold, scrapped or capitalized, so it cannot be repaired.',
  ACCOUNTING_ASSET_REPAIR_COMPLETION_REQUIRED:
    'Completion date is mandatory for a completed asset repair.',
  ACCOUNTING_ASSET_REPAIR_DATES:
    'The completion date cannot be before the failure date.',
  ACCOUNTING_ASSET_REPAIR_BEFORE_AVAILABLE:
    'The failure date cannot be before the available-for-use date of the asset.',
  ACCOUNTING_ASSET_REPAIR_DUPLICATE:
    'The same purchase invoice and expense account appear in more than one row.',
  ACCOUNTING_ASSET_REPAIR_INVOICE_NOT_APPROVED:
    'The purchase invoice must be submitted.',
  ACCOUNTING_ASSET_REPAIR_EXPENSE_ACCOUNT:
    'The expense account is not an expense account of a non-stock row of the purchase invoice.',
  ACCOUNTING_ASSET_REPAIR_EXCEEDS:
    'The repair cost exceeds the amount of the purchase invoice that no other repair has taken.',
  ACCOUNTING_ASSET_REPAIR_NOT_COMPLETED:
    'Only an asset repair with repair status Completed can be submitted.',
  ACCOUNTING_ASSET_CAP_TARGET_TYPE:
    'The target asset must be a composite asset.',
  ACCOUNTING_ASSET_CAP_TARGET_STATE:
    'The target asset must be a draft that is not sold, scrapped or capitalized.',
  ACCOUNTING_ASSET_CAP_CONSUMED_STATE:
    'A consumed asset must be submitted and not sold, scrapped or capitalized.',
  ACCOUNTING_ASSET_CAP_CONSUMED_TARGET:
    'A consumed asset cannot be the target asset.',
  ACCOUNTING_ASSET_CAP_CONSUMED_DUPLICATE:
    'A consumed asset is added more than once.',
  ACCOUNTING_ASSET_CAP_CONSUMED_BEFORE_DEPRECIATION:
    'A consumed asset cannot be capitalized before its last depreciation entry.',
  ACCOUNTING_ASSET_CAP_SERVICE_ITEM:
    'A service row needs a service item that is neither kept in stock nor a fixed asset.',
  ACCOUNTING_ASSET_CAP_SERVICE_AMOUNT:
    'The quantity and the rate of a service row must be above zero.',
  ACCOUNTING_ASSET_CAP_SOURCE_REQUIRED:
    'Consumed asset items or service items are mandatory for a capitalization.',
  ACCOUNTING_ASSET_CAP_TARGET_ACTIVE:
    'The target asset already has an approved capitalization that is not cancelled.',
};

/** Names of catalog types (`catalogs.types`). */
export const catalogTypes = {
  location: 'Location',
  assetShiftFactor: 'Shift factor',
  assetCategory: 'Asset category',
};

/** The columns of the item and of the asset catalogs (`catalogs.fields`). */
export const catalogFields = {
  isFixedAsset: 'Is fixed asset',
  assetCategory: 'Asset category',
  assetNamingSeries: 'Asset naming series',
  autoCreateAssets: 'Create asset cards on purchase',
  isGroupedAsset: 'Group into one card',
  parentLocation: 'Parent location',
};

export const assetCategory = {
  fields: {
    enableCwipAccounting: 'Capital work in progress accounting',
    nonDepreciableCategory: 'Non-depreciable category',
    fixedAssetAccount: 'Fixed asset account',
    accumulatedDepreciationAccount: 'Accumulated depreciation account',
    depreciationExpenseAccount: 'Depreciation expense account',
    capitalWorkInProgressAccount: 'Capital work in progress account',
  },
  lines: {
    financeBooks: 'Depreciation books',
    accounts: 'Accounts',
  },
};

export const assetShiftFactor = {
  fields: {
    shiftFactor: 'Shift factor',
    isDefault: 'Default',
  },
};

export const assetFinanceBook = {
  fields: {
    financeBook: 'Finance book',
    depreciationMethod: 'Depreciation method',
    totalNumberOfDepreciations: 'Total number of depreciations',
    frequencyOfDepreciation: 'Months between two depreciations',
    depreciationStartDate: 'Depreciation start date',
    expectedValueAfterUsefulLife: 'Expected value after useful life',
    valueAfterDepreciation: 'Value after depreciation',
    valueAdjustmentAmount: 'Value adjustment amount',
    rateOfDepreciation: 'Rate of depreciation',
    isRateOfDepreciationEntered: 'Rate of depreciation entered by hand',
    salvageValuePercentage: 'Salvage value percentage',
    dailyProrataBased: 'Daily pro-rata',
    shiftBased: 'Shift based',
    totalNumberOfBookedDepreciations: 'Number of booked depreciations',
    increaseInAssetLife: 'Months added to the asset life',
  },
  options: {
    depreciationMethod: {
      straightLine: 'Straight line',
      doubleDecliningBalance: 'Double declining balance',
      writtenDownValue: 'Written down value',
      manual: 'Manual',
    },
  },
};

export const asset = {
  actions: {
    scrap: 'Scrap asset',
    restore: 'Restore asset',
  },
  title: 'Fixed asset',
  fields: {
    assetName: 'Asset name',
    itemCode: 'Item',
    itemName: 'Item name',
    assetCategory: 'Asset category',
    assetType: 'Asset type',
    location: 'Location',
    custodian: 'Custodian',
    costCenter: 'Cost centre',
    department: 'Department',
    purchaseDate: 'Purchase date',
    purchaseInvoice: 'Purchase invoice',
    purchaseInvoiceItem: 'Purchase invoice row',
    purchaseReceipt: 'Purchase receipt',
    purchaseReceiptItem: 'Purchase receipt line',
    availableForUseDate: 'Available-for-use date',
    disposalDate: 'Disposal date',
    journalEntryForScrap: 'Scrap journal entry',
    calculateDepreciation: 'Calculate depreciation',
    isFullyDepreciated: 'Fully depreciated',
    netPurchaseAmount: 'Net purchase amount',
    purchaseAmount: 'Purchase amount',
    additionalAssetCost: 'Additional cost',
    totalAssetCost: 'Total asset cost',
    valueAdjustmentAmount: 'Value adjustment amount',
    valueAfterDepreciation: 'Value after depreciation',
    openingAccumulatedDepreciation: 'Opening accumulated depreciation',
    openingNumberOfBookedDepreciations:
      'Opening number of booked depreciations',
    depreciationMethod: 'Depreciation method',
    totalNumberOfDepreciations: 'Total number of depreciations',
    frequencyOfDepreciation: 'Months between two depreciations',
    nextDepreciationDate: 'Next depreciation date',
    defaultFinanceBook: 'Default finance book',
    deprEntryPostingStatus: 'Depreciation entry result',
    assetStatus: 'Asset status',
    bookedFixedAsset: 'Fixed asset booked',
    splitFrom: 'Split from card',
    assetQuantity: 'Quantity',
    serialNumber: 'Serial number',
    manufacturer: 'Maker',
    image: 'Picture of the equipment',
    policyNumber: 'Insurance policy number',
    insurer: 'Insurer',
    insuredValue: 'Insured value',
    insuranceStartDate: 'Insurance start date',
    insuranceEndDate: 'Insurance end date',
    comprehensiveInsurance: 'Comprehensive insurance',
  },
  lines: {
    financeBooks: 'Depreciation books',
  },
  options: {
    assetType: {
      existingAsset: 'Existing asset',
      compositeAsset: 'Composite asset',
      compositeComponent: 'Component of a composite asset',
    },
    depreciationMethod: {
      straightLine: 'Straight line',
      doubleDecliningBalance: 'Double declining balance',
      writtenDownValue: 'Written down value',
      manual: 'Manual',
    },
    deprEntryPostingStatus: {
      successful: 'Successful',
      failed: 'Failed',
    },
    assetStatus: {
      draft: 'Draft',
      submitted: 'Approved',
      cancelled: 'Cancelled',
      partiallyDepreciated: 'Partially depreciated',
      fullyDepreciated: 'Fully depreciated',
      sold: 'Sold',
      scrapped: 'Scrapped',
      outOfOrder: 'Out of order',
      capitalized: 'Capitalized',
      workInProgress: 'Work in progress',
    },
  },
};

export const assetMovement = {
  title: 'Asset movement',
  fields: {
    purpose: 'Purpose',
    transactionDate: 'Movement date and time',
    referenceDoctype: 'Reference document type',
    referenceName: 'Reference document',
    asset: 'Asset',
    assetName: 'Asset name',
    sourceLocation: 'Source location',
    targetLocation: 'Target location',
    fromEmployee: 'From person',
    toEmployee: 'To person',
  },
  lines: {
    assets: 'Assets',
  },
  options: {
    purpose: {
      issue: 'Issue to a person',
      receipt: 'Receipt',
      transfer: 'Transfer',
      transferAndIssue: 'Transfer and issue',
    },
  },
};

export const assetShiftAllocation = {
  title: 'Asset shift allocation',
  fields: {
    asset: 'Asset',
    financeBook: 'Finance book',
    previousDepreciationSchedule: 'Previous schedule',
    scheduleDate: 'Depreciation date',
    depreciationAmount: 'Depreciation amount',
    accumulatedDepreciationAmount: 'Accumulated depreciation',
    journalEntry: 'Journal entry',
    shift: 'Shift',
  },
  lines: {
    depreciationSchedule: 'Shifts of the periods',
  },
};
/** B20-4: the value adjustment, the repair and the capitalization of an asset. */
export const assetValueAdjustment = {
  title: 'Asset value adjustment',
  fields: {
    asset: 'Asset',
    assetCategory: 'Asset category',
    financeBook: 'Finance book',
    date: 'Revaluation date',
    currentAssetValue: 'Current value',
    newAssetValue: 'New value',
    differenceAmount: 'Difference',
    costCenter: 'Cost center',
    differenceAccount: 'Difference account',
    journalEntry: 'Revaluation entry',
  },
};
export const assetRepair = {
  title: 'Asset repair',
  fields: {
    failureDate: 'Failure date',
    completionDate: 'Completion date',
    repairStatus: 'Repair status',
    description: 'Description',
    repairedBy: 'Repaired by',
    actionsPerformed: 'Actions performed',
    downtime: 'Downtime (hours)',
    repairCost: 'Repair cost',
    asset: 'Asset',
    assetName: 'Asset name',
    capitalizeRepairCost: 'Capitalize repair cost',
    costCenter: 'Cost center',
    project: 'Project',
    totalRepairCost: 'Total repair cost',
    increaseInAssetLife: 'Increase in asset life (months)',
    assetValueUpdated: 'Asset value updated',
    purchaseInvoice: 'Purchase invoice',
    expenseAccount: 'Expense account',
    invoiceRepairCost: 'Repair cost of the row',
    consumedItemsCost: 'Cost of the material used',
    stockItemCode: 'Item (material)',
    itemName: 'Item name',
    warehouse: 'Warehouse',
    consumedQuantity: 'Quantity used',
    valuationRate: 'Valuation rate',
    totalValue: 'Value',
    batchNo: 'Batch',
    serialNo: 'Serial numbers',
    stockExpenseAccount: 'Account the value goes to',
  },
  lines: {
    invoices: 'Purchase invoices of the repair',
    stockItems: 'Material used (taken from the stock)',
  },
  options: {
    repairStatus: {
      pending: 'Pending',
      completed: 'Completed',
      cancelled: 'Cancelled',
    },
  },
};
export const assetCapitalization = {
  title: 'Asset capitalization',
  fields: {
    title: 'Title',
    targetItemCode: 'Target item',
    targetAsset: 'Target asset (composite)',
    targetAssetName: 'Target asset name',
    postingDate: 'Posting date',
    postingTime: 'Posting time',
    setPostingTime: 'Set posting time',
    assetItemsTotal: 'Consumed assets total',
    financeBook: 'Finance book',
    serviceItemsTotal: 'Services total',
    totalValue: 'Total value',
    targetIncomingRate: 'Target incoming rate',
    costCenter: 'Cost center',
    project: 'Project',
    targetFixedAssetAccount: 'Target fixed-asset account',
    asset: 'Asset',
    assetName: 'Asset name',
    itemCode: 'Item',
    itemName: 'Item name',
    assetValue: 'Value left',
    assetGrossValue: 'Cost',
    fixedAssetAccount: 'Fixed-asset account',
    currentAssetValue: 'Current value',
    serviceItemCode: 'Service item',
    expenseAccount: 'Expense account',
    qty: 'Quantity',
    uom: 'Unit',
    rate: 'Rate',
    amount: 'Amount',
    stockItemsTotal: 'Material total',
    stockItemCode: 'Item (material)',
    warehouse: 'Warehouse',
    stockQty: 'Quantity',
    valuationRate: 'Valuation rate',
    batchNo: 'Batch',
    serialNo: 'Serial numbers',
    purchaseReceiptItem: 'Receipt line',
  },
  lines: {
    assetItems: 'Consumed assets',
    serviceItems: 'Consumed services',
    stockItems: 'Material used (taken from the stock)',
  },
};

/** The notice of a depreciation job that left rows unbooked; merged into `accounting.notices` by the locale index. */
export const notices = {
  depreciationFailed: {
    name: 'Depreciation entry failed',
    trigger:
      'The depreciation job could not book some asset rows, or they fall in a closed or frozen period',
    recipients:
      'The people who hold the role in Accounts Settings (the person of the company when none does)',
    rule: 'Inbox, and email when the person has an address. A failed row is tried again by the next run; a row in a closed period is booked once the period is open.',
    title: 'Depreciation could not be booked for {{count}} asset rows',
    body: 'The depreciation job of {{date}} left {{count}} rows unbooked on the assets {{assets}}:\n{{errors}}',
  },
  variables: {
    date: 'Day of the job',
    assets: 'The assets that failed',
  },
};
