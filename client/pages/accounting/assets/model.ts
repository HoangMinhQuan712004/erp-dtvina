/** The fixed asset card (asset.json) and the asset movement (asset_movement.json), the screens of U-B20-1. */
export const ASSET_KEY = 'asset';
export const ASSET_BOOKS = 'financeBooks';
export const ASSET_PATH = '/assets';
export const MOVEMENT_KEY = 'assetMovement';
export const MOVEMENT_LINES = 'assets';
export const MOVEMENT_PATH = '/asset-movements';
/** The shift allocation (asset_shift_allocation.json): the document and its table of schedule rows. */
export const SHIFT_KEY = 'assetShiftAllocation';
export const SHIFT_LINES = 'depreciationSchedule';
export const SHIFT_PATH = '/asset-shifts';

/** The cells a person writes on a card; the rest (status, cost, current value, the books' own figures) are the server's. */
export const ASSET_WRITTEN = [
  'assetName',
  'itemCode',
  'assetType',
  'location',
  'custodian',
  'department',
  'costCenter',
  'purchaseInvoice',
  'purchaseDate',
  'availableForUseDate',
  'calculateDepreciation',
  'maintenanceRequired',
  'isFullyDepreciated',
  'netPurchaseAmount',
  'openingAccumulatedDepreciation',
  'openingNumberOfBookedDepreciations',
  'assetQuantity',
  'policyNumber',
  'insurer',
  'insuredValue',
  'insuranceStartDate',
  'insuranceEndDate',
  'comprehensiveInsurance',
  'dimension1',
  'dimension2',
  'dimension3',
  'dimension4',
  'dimension5',
] as const;

/** What a person writes on a card's depreciation book row; the figures the books keep themselves are left to the server. */
export const BOOK_WRITTEN = [
  'financeBook',
  'depreciationMethod',
  'totalNumberOfDepreciations',
  'frequencyOfDepreciation',
  'depreciationStartDate',
  'expectedValueAfterUsefulLife',
  'rateOfDepreciation',
  'salvageValuePercentage',
  'dailyProrataBased',
  'shiftBased',
] as const;

/** The cells a person writes on a movement. */
export const MOVEMENT_WRITTEN = [
  'purpose',
  'transactionDate',
  'referenceDoctype',
  'referenceName',
] as const;
export const MOVEMENT_LINE_WRITTEN = [
  'asset',
  'sourceLocation',
  'targetLocation',
  'fromEmployee',
  'toEmployee',
] as const;

/**
 * ERPNext's `set_required_fields` (asset_movement.js): by purpose, which cells of a row can be typed (`readOnly` false) and which
 * are required. "Transfer" takes the source from the asset and asks for the target; "Receipt" the target (and the receiver, free);
 * "Issue" the receiver; "Transfer and Issue" all four.
 */
export const PURPOSE_CELLS: Readonly<
  Record<
    string,
    Readonly<
      Record<
        'sourceLocation' | 'targetLocation' | 'fromEmployee' | 'toEmployee',
        { readonly editable: boolean; readonly required: boolean }
      >
    >
  >
> = {
  transfer: {
    sourceLocation: { editable: false, required: true },
    targetLocation: { editable: true, required: true },
    fromEmployee: { editable: false, required: false },
    toEmployee: { editable: false, required: false },
  },
  receipt: {
    sourceLocation: { editable: false, required: false },
    targetLocation: { editable: true, required: true },
    fromEmployee: { editable: false, required: false },
    toEmployee: { editable: true, required: false },
  },
  issue: {
    sourceLocation: { editable: false, required: false },
    targetLocation: { editable: false, required: false },
    fromEmployee: { editable: false, required: false },
    toEmployee: { editable: true, required: true },
  },
  transferAndIssue: {
    sourceLocation: { editable: true, required: true },
    targetLocation: { editable: true, required: true },
    fromEmployee: { editable: true, required: true },
    toEmployee: { editable: true, required: true },
  },
};

/** The statuses a card shows in a colour of its own (`--status-asset-*`); the others use the document colours or stay neutral. */
export const ASSET_OWN_TONES: Readonly<Record<string, string>> = {
  partiallyDepreciated: 'partly',
  fullyDepreciated: 'full',
  scrapped: 'scrapped',
  // U-B20-3: a card with a pending repair, and a card that went into a composite one.
  outOfOrder: 'broken',
  // F100: a card with maintenance due (asset_maintenance.py / asset.py `get_maintenance_status`).
  inMaintenance: 'maintenance',
  capitalized: 'capitalized',
};
/** The document colour a card's own state shares with the document (a card that is only saved, approved or cancelled). */
export const ASSET_DOCUMENT_TONES: Readonly<
  Record<string, 'draft' | 'approved' | 'cancelled'>
> = {
  draft: 'draft',
  submitted: 'approved',
  cancelled: 'cancelled',
};

/** Whether the movement of an approved card was made (the first `receipt` of `make_asset_movement`). */
export const APPROVED_STATUSES: readonly string[] = [
  'submitted',
  'partiallyDepreciated',
  'fullyDepreciated',
];

/** The cells a person writes on a shift allocation: the card and its book; the rows are the schedule's, only the shift of each is typed. */
export const SHIFT_WRITTEN = ['asset', 'financeBook'] as const;
export const SHIFT_LINE_WRITTEN = [
  'scheduleDate',
  'depreciationAmount',
  'accumulatedDepreciationAmount',
  'journalEntry',
  'shift',
] as const;

/** The query the new sales invoice reads: which card is sold and how many of it (asset.js `sell_asset`). */
export const SELL_PARAMS = { asset: 'fromAsset', quantity: 'sellQty' } as const;

/** A whole number from the text of a box, or `undefined` when it is not one (a quantity is an `Int` in ERPNext). */
export const wholeNumber = (text: string): number | undefined => {
  const value = Number(text);
  return text.trim() !== '' && Number.isInteger(value) ? value : undefined;
};
