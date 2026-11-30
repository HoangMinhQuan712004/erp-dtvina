/** UI words of U-B20-1: asset categories, locations, shift factors, the asset card and movements; the Vietnamese file is the reference. */

/** The list and add dialog of the three catalogs (`catalogs.<key>`). */
export const catalogWords = {
  assetCategory: {
    title: 'Asset categories',
    description: 'Each category holds its accounts and the depreciation books a new asset card takes.',
    new: 'Add asset category',
    newTitle: 'New asset category',
    emptyTitle: 'No asset categories yet',
    emptyText: 'Add a category so fixed asset items have accounts and a depreciation method.',
  },
  location: {
    title: 'Locations',
    description: 'Where assets are kept, as a tree: building, floor, room.',
    new: 'Add location',
    newTitle: 'New location',
    emptyTitle: 'No locations yet',
    emptyText: 'Add a location to know where each asset is.',
  },
  assetShiftFactor: {
    title: 'Shift factors',
    description: 'The factor of each working shift, used when an asset is depreciated by shift.',
    new: 'Add shift factor',
    newTitle: 'New shift factor',
    emptyTitle: 'No shift factors yet',
    emptyText: 'Add a shift factor when depreciation follows the shifts a machine runs.',
  },
};

export const catalogGroups = { accountingAssets: 'Fixed assets' };

export const assetUi = {
  defaultBook: 'Default book',
  existingAsset: 'Existing asset, already in use',
  purchase: 'Purchase and use',
  depreciation: 'Depreciation',
  more: 'More details',
  insurance: 'Insurance',
  person: 'User',
  pickPerson: 'Choose a user',
  clearPerson: 'Remove the chosen user',
  cols: {
    count: 'Times',
    frequency: 'Every',
    start: 'Starts on',
  },
  bookSummary: '{{count}} times, every {{months}} months',
};

export const assetScreen = {
  new: 'Add asset card',
  newTitle: 'New asset card',
  created: 'Asset card created',
  createFailed: 'The asset card could not be created',
  infoTab: 'Details',
  movementsTab: 'Movements',
  cancelNote: 'Cancelling the card also cancels its approved movements. The ledger is not changed.',
  save: 'Save draft',
  saveApprove: 'Save and approve',
  receiptMissing: {
    title: 'The card has no approved movement',
    text: 'The receipt movement should have been made when the card was approved, but it could not be. The place and the person now come from the card itself. Make a movement to record the history.',
    action: 'Make a movement',
  },
};

export const assetMovementScreen = {
  new: 'Add movement',
  newTitle: 'New asset movement',
  created: 'Movement created',
  createFailed: 'The movement could not be created',
  infoTab: 'Details',
  cancelNote: 'Cancelling the movement puts the place and person of the cards back to those of the approved movement before it.',
  save: 'Save draft',
  saveApprove: 'Save and approve',
  col: { number: 'Number', status: 'Status' },
  draft: 'Draft movement',
  tabEmptyTitle: 'The card has no movements',
  tabEmptyText: 'A movement records each time the card changes place or person.',
  pickAsset: 'Choose an asset card',
  searchAsset: 'Search by number or name',
  noAsset: 'No asset card matches',
  time: 'Time',
  addAsset: 'Add asset',
  row: 'Asset {{index}}',
  pickPurposeFirst: 'Choose the purpose first, then add assets.',
};
