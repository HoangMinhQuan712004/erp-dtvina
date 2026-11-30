/** UI words of U-B20-3: value adjustment, repair and capitalisation of assets, and the buttons on the card; the Vietnamese file is the reference. */

export const assetAdjust = {
  assetTypeNone: 'Newly bought asset',
  valueDetails: 'Value',
  valueFailed: "The card's current value could not be read.",
  dimensions: 'Accounting dimensions',
};

export const assetAdjustScreen = {
  save: 'Save',
  saveApprove: 'Save and approve',
};

export const assetValueAdjustmentScreen = {
  new: 'Add value adjustment',
  newTitle: 'New value adjustment',
  created: 'Value adjustment created',
  createFailed: 'The value adjustment could not be created',
  infoTab: 'Information',
  cancelNote:
    "Cancelling puts the card's value and depreciation schedule back as they were before the adjustment.",
};

export const assetRepairScreen = {
  new: 'Add asset repair',
  newTitle: 'New asset repair',
  created: 'Asset repair created',
  createFailed: 'The asset repair could not be created',
  infoTab: 'Information',
  cancelNote:
    'Cancelling takes back the cost added to the asset cost and recalculates the depreciation schedule.',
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
  infoTab: 'Information',
  cancelNote:
    'Cancelling gives the consumed cards back and takes their value out of the composite asset.',
  addAsset: 'Add asset',
  addService: 'Add service',
  assetRow: 'Asset {{index}}',
  serviceRow: 'Service {{index}}',
  valueFailed: "This card's value could not be read.",
};

/** The "Actions" menu of the card and the notice of a draft composite asset. */
export const assetAdjustActions = {
  adjust: 'Revalue',
  repair: 'Repair',
  capitalize: 'Capitalize asset',
  capitalizeFirst: 'Capitalize this asset before approving it.',
};
