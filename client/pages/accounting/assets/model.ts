/** The fixed asset card (asset.json) and the asset movement (asset_movement.json), the screens of U-B20-1. */
export const ASSET_KEY = 'asset';
export const ASSET_BOOKS = 'financeBooks';
export const ASSET_PATH = '/assets';
export const MOVEMENT_KEY = 'assetMovement';
export const MOVEMENT_LINES = 'assets';
export const MOVEMENT_PATH = '/asset-movements';

/** The cells a person writes on a card; the rest (status, cost, current value, the books' own figures) are the server's. */
export const ASSET_WRITTEN = [
  'assetName',
  'itemCode',
  'assetType',
  'location',
  'custodian',
  'department',
  'costCenter',
  'purchaseDate',
  'availableForUseDate',
  'calculateDepreciation',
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
};
/** The document colour a card's own state shares with the document (a card that is only saved, approved or cancelled). */
export const ASSET_DOCUMENT_TONES: Readonly<Record<string, 'draft' | 'approved' | 'cancelled'>> = {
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
