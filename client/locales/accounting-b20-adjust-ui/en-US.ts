/** UI words of U-B20-3: value adjustment, repair and capitalisation of assets, and the buttons on the card; the Vietnamese file is the reference. */

export const assetAdjust = {
  assetTypeNone: 'Newly bought asset',
  valueDetails: 'Value',
  valueFailed: "The card's current value could not be read.",
  dimensions: 'Accounting dimensions',
};

export const assetAdjustScreen = {
  save: 'Save',
};

export const assetValueAdjustmentScreen = {
  new: 'Add value adjustment',
  newTitle: 'New value adjustment',
  created: 'Value adjustment created',
  createFailed: 'The value adjustment could not be created',
  infoTab: 'Information',
};

export const assetRepairScreen = {
  new: 'Add asset repair',
  newTitle: 'New asset repair',
  created: 'Asset repair created',
  createFailed: 'The asset repair could not be created',
  infoTab: 'Repair invoices',
  time: 'Time',
  hours: '{{hours}} hours',
  what: 'Fault and work done',
  capitalize: 'Add to the asset cost',
  addInvoice: 'Add purchase invoice',
  row: 'Invoice {{index}}',
  pickInvoice: 'Choose a purchase invoice',
  searchInvoice: 'Search purchase invoices',
  noInvoice: 'No approved purchase invoice',
};

export const assetCapitalizationScreen = {
  new: 'Add capitalization',
  newTitle: 'New capitalization',
  created: 'Capitalization created',
  createFailed: 'The capitalization could not be created',
  infoTab: 'Assets and services',
  addAsset: 'Add asset',
  addService: 'Add service',
  assetRow: 'Asset {{index}}',
  serviceRow: 'Service {{index}}',
  valueFailed: "This card's value could not be read.",
};

/** The stock material table on a repair and a capitalization (K57d). */
export const assetStockLines = {
  repairTitle: 'Material used (taken from stock)',
  capitalizationTitle: 'Material taken from stock',
  item: 'Item',
  warehouse: 'Warehouse',
  qty: 'Quantity',
  uom: 'Unit',
  rate: 'Stock issue rate',
  amount: 'Value',
  total: 'Total',
  add: 'Add material',
  row: 'Material {{index}}',
  pickItem: 'Choose an item',
  rateHint: 'Estimated at the standard rate; the real rate is worked out by the stock ledger when the voucher is approved.',
  stockTotal: 'Material value',
  invoiceTotal: 'Invoice cost',
  repairTotal: 'Total repair cost',
  account: 'Expense account',
  costCenter: 'Cost centre',
  batch: 'Batch',
  serial: 'Serial numbers',
  group: 'Accounting and tracing',
  times: '×',
  receiptCards: '{{count}} draft card(s) made:',
  assetChip: 'Fixed asset',
  notStocked: 'not taken into stock',
  assetGroup: 'Asset',
};

/** The "Actions" menu of the card and the notice of a draft composite asset. */
export const assetAdjustActions = {
  adjust: 'Revalue',
  repair: 'Repair',
  capitalize: 'Capitalize asset',
  capitalizeFirst: 'Capitalize this asset before approving it.',
};
