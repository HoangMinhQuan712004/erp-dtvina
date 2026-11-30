/** UI words of U-B20-1: asset categories, locations, shift factors, the asset card and movements; the Vietnamese file is the reference. */

/** The list and add dialog of the three catalogs (`catalogs.<key>`). */
export const catalogWords = {
  assetCategory: {
    title: 'Asset categories',
    description:
      'Each category holds its accounts and the depreciation books a new asset card takes.',
    new: 'Add asset category',
    newTitle: 'New asset category',
    emptyTitle: 'No asset categories yet',
    emptyText:
      'Add a category so fixed asset items have accounts and a depreciation method.',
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
    description:
      'The factor of each working shift, used when an asset is depreciated by shift.',
    new: 'Add shift factor',
    newTitle: 'New shift factor',
    emptyTitle: 'No shift factors yet',
    emptyText:
      'Add a shift factor when depreciation follows the shifts a machine runs.',
  },
};

export const catalogGroups = { accountingAssets: 'Fixed assets' };

export const assetUi = {
  pager: {
    previous: 'Previous page',
    next: 'Next page',
    page: 'Page {{page}}',
  },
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
  scheduleTab: 'Depreciation schedule',
  cancelNote:
    'Cancelling the card also cancels its approved movements. The ledger is not changed.',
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
  cancelNote:
    'Cancelling the movement puts the place and person of the cards back to those of the approved movement before it.',
  save: 'Save draft',
  saveApprove: 'Save and approve',
  col: { number: 'Number', status: 'Status' },
  draft: 'Draft movement',
  tabEmptyTitle: 'The card has no movements',
  tabEmptyText:
    'A movement records each time the card changes place or person.',
  pickAsset: 'Choose an asset card',
  searchAsset: 'Search by number or name',
  noAsset: 'No asset card matches',
  time: 'Time',
  addAsset: 'Add asset',
  row: 'Asset {{index}}',
  pickPurposeFirst: 'Choose the purpose first, then add assets.',
};

export const assetActions = {
  menu: 'Actions',
  split: 'Split asset',
  move: 'Transfer asset',
  scrap: 'Scrap asset',
  sell: 'Sell asset',
  restore: 'Restore asset',
  scrapText:
    'The asset is depreciated up to the scrap date, then its remaining value is written off to the disposal expense. It can be restored later.',
  scrapDate: 'Scrap date',
  scrapDateRequired: 'Pick the scrap date.',
  scrapNote: 'Makes a depreciation entry and a scrap entry.',
  scrapConfirm: 'Scrap asset',
  scrapped: 'Asset scrapped',
  scrapFailed: 'The asset could not be scrapped.',
  restoreText:
    'Restore the scrapped asset? The scrap entry is cancelled and the depreciation schedule is worked out again as before.',
  restoreConfirm: 'Restore',
  restored: 'Asset restored',
  restoreFailed: 'The asset could not be restored.',
  splitText:
    'This card holds {{total}} units. The quantity below moves to a new card; this card keeps the rest.',
  splitQuantity: 'Quantity to split off',
  splitRange: 'Enter a whole number from 1 up to {{total}} less 1.',
  splitConfirm: 'Split',
  splitDone: 'New card {{number}} made',
  splitFailed: 'The card could not be split.',
  sellQuantity: 'Quantity to sell',
  sellRange: 'Enter a whole number from 1 to {{total}}.',
  sellConfirm: 'Sell',
  sellSplitNote:
    "The quantity sold is less than the card's quantity. When the invoice is approved, the other {{rest}} units are split into a new card. This cannot be undone.",
};

export const assetSchedule = {
  notCalculated:
    'This asset does not calculate depreciation, so it has no schedule.',
  failed: 'The depreciation schedule could not be read. Open the card again.',
  emptyTitle: 'No depreciation schedule yet',
  emptyText:
    'The schedule appears once the card has an available-for-use date and a valid depreciation book row.',
  state: {
    booked: 'Booked',
    due: 'Due',
    coming: 'Not yet due',
  },
  booked: 'Depreciation booked for {{date}}',
  nothingBooked:
    'This period is already booked, or another process is booking it.',
  bookFailed: 'The depreciation could not be booked.',
  book: 'Book depreciation',
  no: 'No.',
  date: 'Date',
  amount: 'Depreciation',
  accumulated: 'Accumulated',
  accumulatedShort: 'Accumulated {{value}}',
  left: 'Value left',
  leftShort: 'Left {{value}}',
  shift: 'Shift',
  stateHeader: 'State',
  journal: 'Depreciation entry',
  edit: 'Edit the periods',
  preview:
    'This is a trial schedule worked out from what the card holds now. It is saved when you save the card.',
  total: 'To depreciate',
  bookedTotal: 'Booked',
  remaining: 'Left to book',
  pages: 'Pages of the schedule',
  addRow: 'Add a period',
  cancelEdit: 'Discard edits',
  save: 'Save schedule',
  saveFailed: 'The schedule could not be saved.',
  removeRow: 'Remove period {{row}}',
};

export const assetRuns = {
  title: 'Depreciation runs',
  description:
    'The depreciation periods the daily job and the Book depreciation button took, newest first.',
  sweep: 'Run now',
  sweepConfirm: 'Run now',
  sweepWhich:
    'Books depreciation for every period due today or earlier that has no entry, one entry for each. A period that fails or falls in a closed period is recorded here and the others go on.',
  sweepTwice: 'Running it twice books nothing twice.',
  sweepFailed: 'The run could not be done. Try again later.',
  swept_one: '{{count}} depreciation entry booked',
  swept_other: '{{count}} depreciation entries booked',
  sweptOthers:
    '{{failed}} failed, {{skipped}} skipped because the period is closed.',
  nothingDue: 'No period is due and not booked.',
  filter: 'Filter by state',
  all: 'All',
  errorGeneric:
    'This period could not be booked. Open the card to check and book it again.',
  loadFailed: 'The list could not be read. Reload the page.',
  status: {
    pending: 'Waiting',
    running: 'Running',
    done: 'Done',
    failed: 'Failed',
    skipped: 'Skipped',
  },
  source: {
    auto: 'Automatic',
    manual: 'By hand',
  },
  scheduleDate: 'Period date',
  asset: 'Asset',
  statusHeader: 'State',
  sourceHeader: 'Started by',
  attempts: 'Tries',
  entry: 'Depreciation entry',
  error: 'Reason',
  createdAt: 'Taken at',
  tries_one: '{{count}} try',
  tries_other: '{{count}} tries',
  pages: 'Pages of the list',
  emptyTitle: 'No runs yet',
  emptyText:
    'The daily job or the Book depreciation button on a card leaves rows here.',
};

export const assetShiftScreen = {
  new: 'Add shift allocation',
  newTitle: 'New shift allocation',
  created: 'Shift allocation created',
  createFailed: 'The shift allocation could not be created',
  infoTab: 'Details',
  cancelNote:
    'Cancelling brings back the earlier depreciation schedule, if nothing has changed since.',
  firstSave:
    'Pick the asset and the book, then save the draft. The schedule of the periods not yet booked appears for you to choose the shift of each.',
  save: 'Save draft',
  saveApprove: 'Save and approve',
};

/** The fixed-asset cells of an invoice row (`accounting.invoice.fields`). */
export const invoiceFields = {
  isFixedAsset: 'Fixed asset',
  assetLocation: 'Asset location',
  assetCategory: 'Asset category',
  asset: 'Asset card',
  assetGrossValue: 'Gross value of the card',
  assetValueAfterDepreciation: 'Value of the card after depreciation',
};

/** What an approved purchase invoice says of the cards it makes (the "Make cards" action). */
export const assetInvoice = {
  makeCards: 'Make asset cards',
  cardsMade_one: '{{count}} asset card made',
  cardsMade_other: '{{count}} asset cards made',
  cardsNone: 'Every row already has its asset card.',
  cardsOf: 'Asset cards made from this invoice:',
  cardsFailed: 'The asset cards could not be made.',
};
