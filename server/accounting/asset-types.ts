import { ASSET_ACCOUNTING } from './asset-posting.js';
import { catalog, field, treeOf } from '../catalogs/types.js';
import type {
  DocumentFieldDefinition,
  DocumentType,
  DocumentTypeDefinition,
} from '../documents/registry.js';
import { defineDocumentType } from '../documents/registry.js';
import { ACCOUNTING_SUBSYSTEM } from './types.js';

/**
 * Fixed assets, the catalogs and the card (B20-1, docs/design/accounting-fields/gd3-tai-san.md 1, 2, 3.1, 5; ERPNext
 * assets/doctype/{asset_category,asset_category_account,asset_finance_book,location,asset_shift_factor,asset,asset_movement,
 * asset_movement_item}). Names and declarations only: the rules are `asset-rules.ts`, `asset-category-rules.ts`,
 * `asset-movement-rules.ts`. The tables are `database/main/migrations/202611301000_accounting_assets.ts`; a change here needs a
 * new migration.
 *
 * Not columns, as everywhere in the books: `company` (one company), `naming_series` (the numbering), `amended_from` (a wrong
 * document is cancelled and made again). ERPNext's `status` is `assetStatus` here, because a document's own `status` is its
 * lifecycle. The people of the asset (`custodian`, `from_employee`, `to_employee`) are users of the application (decision 9 of the
 * specification); the card's `department` is an organisation unit.
 *
 * Not made in B20-1 (their own parts): the schedule and the depreciation entries (B20-2), the purchase invoice of the card and the
 * sale and scrap (B20-3), the value adjustment, the repair and the capitalisation (B20-4).
 */

export const ASSET_CATEGORY = 'assetCategory';
export const ASSET_CATEGORY_COLLECTION = 'assetCategories';
export const ASSET_CATEGORY_FINANCE_BOOKS = 'financeBooks';
export const ASSET_CATEGORY_FINANCE_BOOKS_COLLECTION = 'assetCategoryFinanceBooks';
export const ASSET_CATEGORY_ACCOUNTS = 'accounts';
export const ASSET_CATEGORY_ACCOUNTS_COLLECTION = 'assetCategoryAccounts';
export const LOCATION = 'location';
export const LOCATION_COLLECTION = 'locations';
export const ASSET_SHIFT_FACTOR = 'assetShiftFactor';
export const ASSET_SHIFT_FACTOR_COLLECTION = 'assetShiftFactors';
/** The picture of a card is a small image kept in the row, as the company's logo is (about 100 KB as an image). */
export const ASSET_IMAGE_MAX_CHARS = 150_000;
export const ASSET = 'asset';
export const ASSET_COLLECTION = 'assets';
export const ASSET_FINANCE_BOOKS = 'financeBooks';
export const ASSET_FINANCE_BOOKS_COLLECTION = 'assetFinanceBooks';
export const ASSET_MOVEMENT = 'assetMovement';
export const ASSET_MOVEMENT_COLLECTION = 'assetMovements';
export const ASSET_MOVEMENT_ITEMS = 'assets';
export const ASSET_MOVEMENT_ITEMS_COLLECTION = 'assetMovementItems';
export const ASSET_SHIFT_ALLOCATION = 'assetShiftAllocation';
export const ASSET_SHIFT_ALLOCATION_COLLECTION = 'assetShiftAllocations';
export const ASSET_SHIFT_ALLOCATION_ROWS = 'depreciationSchedule';
export const ASSET_SHIFT_ALLOCATION_ROWS_COLLECTION = 'assetShiftAllocationRows';

/** asset_finance_book.json `depreciation_method`. */
export const DEPRECIATION_METHODS = [
  'straightLine',
  'doubleDecliningBalance',
  'writtenDownValue',
  'manual',
] as const;
export type DepreciationMethod = (typeof DEPRECIATION_METHODS)[number];

/** asset.json `asset_type` (an empty value is an asset bought new). */
export const ASSET_TYPES = [
  'existingAsset',
  'compositeAsset',
  'compositeComponent',
] as const;
export type AssetType = (typeof ASSET_TYPES)[number];

/**
 * asset.json `status` without the two ERPNext never sets (`Issue`, `Receipt`: gd3-tai-san.md 2.1), with `cancelled` for a cancelled
 * card. `inMaintenance` is set while a maintenance log of the card is due (`get_maintenance_status`, asset.py:855). The status is worked out on every save (`get_status`, asset.py:880), never typed.
 */
export const ASSET_STATUSES = [
  'draft',
  'submitted',
  'cancelled',
  'partiallyDepreciated',
  'fullyDepreciated',
  'sold',
  'scrapped',
  'outOfOrder',
  'inMaintenance',
  'capitalized',
  'workInProgress',
] as const;
export type AssetStatus = (typeof ASSET_STATUSES)[number];

/** The statuses of a card that has been disposed of (asset_category.py `DISPOSED_ASSET_STATUSES`). */
export const DISPOSED_ASSET_STATUSES: readonly string[] = [
  'sold',
  'scrapped',
  'capitalized',
];
/** The statuses of a card that is being depreciated (asset_category.py `DEPRECIATING_ASSET_STATUSES`). */
export const DEPRECIATING_ASSET_STATUSES: readonly string[] = [
  'submitted',
  'partiallyDepreciated',
  'inMaintenance',
  'outOfOrder',
];

/** asset.json `depr_entry_posting_status`. */
export const DEPR_POSTING_STATUSES = ['successful', 'failed'] as const;

/** asset_movement.json `purpose`. */
export const MOVEMENT_PURPOSES = [
  'issue',
  'receipt',
  'transfer',
  'transferAndIssue',
] as const;
export type MovementPurpose = (typeof MOVEMENT_PURPOSES)[number];

const MONEY: readonly [number, number] = [21, 9];

const make = (
  scope: string,
  name: string,
  definition: Omit<DocumentFieldDefinition, 'title'>,
): DocumentFieldDefinition => ({
  ...definition,
  title: `${scope}.fields.${name}`,
});
const money = (
  scope: string,
  name: string,
  extra: Partial<DocumentFieldDefinition> = {},
): DocumentFieldDefinition =>
  make(scope, name, { type: 'decimal', digits: MONEY, ...extra });
const choice = (
  scope: string,
  name: string,
  values: readonly string[],
  extra: Partial<DocumentFieldDefinition> = {},
): DocumentFieldDefinition =>
  make(scope, name, {
    type: 'choice',
    options: values.map((value) => ({
      value,
      title: `${scope}.options.${name}.${value}`,
    })),
    ...extra,
  });
const link = (
  scope: string,
  name: string,
  target: string,
  extra: Partial<DocumentFieldDefinition> = {},
): DocumentFieldDefinition =>
  make(scope, name, { type: 'catalog', catalog: target, filterable: true, ...extra });

// ------------------------------------------------------------------------------------------------------------- finance book row

const FB = 'accounting.assetFinanceBook';

/**
 * asset_finance_book.json, one child table at two places: the rows of a card (the real declaration) and the rows of a category (what a
 * new card takes). The same fifteen fields; `valueAfterDepreciation`, `valueAdjustmentAmount`, `isRateOfDepreciationEntered`,
 * `totalNumberOfBookedDepreciations` and `increaseInAssetLife` are the books' own (read-only in ERPNext), set by the rules.
 */
export const financeBookFields = (): Record<string, DocumentFieldDefinition> => ({
  financeBook: link(FB, 'financeBook', 'financeBook'),
  depreciationMethod: choice(FB, 'depreciationMethod', DEPRECIATION_METHODS, {
    required: true,
  }),
  totalNumberOfDepreciations: make(FB, 'totalNumberOfDepreciations', {
    type: 'integer',
    required: true,
  }),
  frequencyOfDepreciation: make(FB, 'frequencyOfDepreciation', {
    type: 'integer',
    required: true,
  }),
  depreciationStartDate: make(FB, 'depreciationStartDate', { type: 'date' }),
  expectedValueAfterUsefulLife: money(FB, 'expectedValueAfterUsefulLife'),
  valueAfterDepreciation: money(FB, 'valueAfterDepreciation'),
  valueAdjustmentAmount: money(FB, 'valueAdjustmentAmount'),
  rateOfDepreciation: make(FB, 'rateOfDepreciation', {
    type: 'decimal',
    digits: [21, 9],
  }),
  isRateOfDepreciationEntered: make(FB, 'isRateOfDepreciationEntered', {
    type: 'boolean',
    default: false,
  }),
  salvageValuePercentage: make(FB, 'salvageValuePercentage', {
    type: 'decimal',
    digits: [21, 9],
  }),
  dailyProrataBased: make(FB, 'dailyProrataBased', {
    type: 'boolean',
    default: false,
  }),
  shiftBased: make(FB, 'shiftBased', { type: 'boolean', default: false }),
  totalNumberOfBookedDepreciations: make(FB, 'totalNumberOfBookedDepreciations', {
    type: 'integer',
  }),
  increaseInAssetLife: make(FB, 'increaseInAssetLife', { type: 'integer' }),
});

// ----------------------------------------------------------------------------------------------------------------- the catalogs

const C = 'accounting.assetCategory';

const accountLink = (
  name: string,
  accountType: string,
): DocumentFieldDefinition =>
  link(C, name, 'account', {
    pickWhere: { isGroup: false, accountType },
  });

/** asset_category.json, with asset_category_account.json and asset_finance_book.json as its two tables. */
const assetCategory = catalog(
  ASSET_CATEGORY,
  ASSET_CATEGORY_COLLECTION,
  ACCOUNTING_SUBSYSTEM,
  null,
  {
    enableCwipAccounting: make(C, 'enableCwipAccounting', {
      type: 'boolean',
      default: false,
      filterable: true,
    }),
    nonDepreciableCategory: make(C, 'nonDepreciableCategory', {
      type: 'boolean',
      default: false,
      filterable: true,
    }),
  },
  [
    {
      key: ASSET_CATEGORY_FINANCE_BOOKS,
      collection: ASSET_CATEGORY_FINANCE_BOOKS_COLLECTION,
      title: `${C}.lines.financeBooks`,
      fields: financeBookFields(),
    },
    {
      key: ASSET_CATEGORY_ACCOUNTS,
      collection: ASSET_CATEGORY_ACCOUNTS_COLLECTION,
      title: `${C}.lines.accounts`,
      fields: {
        fixedAssetAccount: accountLink('fixedAssetAccount', 'fixedAsset'),
        accumulatedDepreciationAccount: accountLink(
          'accumulatedDepreciationAccount',
          'accumulatedDepreciation',
        ),
        depreciationExpenseAccount: accountLink(
          'depreciationExpenseAccount',
          'depreciation',
        ),
        capitalWorkInProgressAccount: accountLink(
          'capitalWorkInProgressAccount',
          'capitalWorkInProgress',
        ),
      },
    },
  ],
);

/** location.json: the name is `location_name`; the tree is the catalogs' (one root, `lft`/`rgt` the framework's). */
const location = catalog(
  LOCATION,
  LOCATION_COLLECTION,
  ACCOUNTING_SUBSYSTEM,
  null,
  {
    // location.json `is_container`, `latitude`, `longitude` (location.py `validate_coordinates`: within 90 and 180). The drawn map and
    // the `area` it gives are not kept: the app has no map part.
    isContainer: field('isContainer', { type: 'boolean', default: false }),
    latitude: field('latitude', {
      type: 'decimal',
      digits: [10, 7],
      min: -90,
      max: 90,
    }),
    longitude: field('longitude', {
      type: 'decimal',
      digits: [10, 7],
      min: -180,
      max: 180,
    }),
  },
  undefined,
  treeOf(LOCATION),
);

const S = 'accounting.assetShiftFactor';

/** asset_shift_factor.json: the name is `shift_name`; `default` is `isDefault` here (`default` is a reserved word of SQL). */
const assetShiftFactor = catalog(
  ASSET_SHIFT_FACTOR,
  ASSET_SHIFT_FACTOR_COLLECTION,
  ACCOUNTING_SUBSYSTEM,
  null,
  {
    shiftFactor: money(S, 'shiftFactor', { required: true }),
    isDefault: make(S, 'isDefault', {
      type: 'boolean',
      default: false,
      filterable: true,
    }),
  },
);

/** The catalogs of the assets, in dependency order (the category names accounts and finance books, registered before). */
export const ASSET_CATALOGS: readonly DocumentType[] = [
  location,
  assetShiftFactor,
  assetCategory,
].map((definition) => defineDocumentType(definition));

// ------------------------------------------------------------------------------------------------------------------- the card

const A = 'accounting.asset';
const am = (name: string, definition: Omit<DocumentFieldDefinition, 'title'>) =>
  make(A, name, definition);
const amoney = (name: string, extra: Partial<DocumentFieldDefinition> = {}) =>
  money(A, name, extra);

/**
 * asset.json (44 of its fields are the books', gd3-tai-san.md 2.1). The two purchase links and the schedule are the next parts: the
 * invoice that makes a card and the card it makes are B20-3, the schedule B20-2.
 */
export function createAssetType(
  onStep?: NonNullable<DocumentTypeDefinition['onStep']>,
  afterApproval?: DocumentTypeDefinition['afterApproval'],
): DocumentType {
  return defineDocumentType({
    key: ASSET,
    collection: ASSET_COLLECTION,
    kind: 'document',
    // asset.js: the buttons "Scrap Asset" and "Restore Asset" (depreciation.py scrap_asset, restore_asset).
    actions: [
      { name: 'scrap', title: `${A}.actions.scrap`, highRisk: true },
      { name: 'restore', title: `${A}.actions.restore`, highRisk: true },
    ],
    title: `${A}.title`,
    subsystem: ACCOUNTING_SUBSYSTEM,
    // naming_series ACC-ASS-.YYYY.-
    numbering: { pattern: 'TS-{YYYY}-{#####}', reset: 'year' },
    fields: {
      assetName: am('assetName', {
        type: 'string',
        maxLength: 255,
        required: true,
        searchable: true,
        filterable: true,
      }),
      // asset.js `set_query('item_code')`: only fixed-asset items (the dev server lists them, the rule refuses the rest).
      // Asked for by the rule, not here: with Kế toán off a card may name its machine itself and have no item (`assetRules`).
      itemCode: link(A, 'itemCode', 'item', {
        pickWhere: { isFixedAsset: true },
      }),
      itemName: am('itemName', { type: 'string', maxLength: 255 }),
      assetCategory: link(A, 'assetCategory', ASSET_CATEGORY),
      // Asked for by the owner (tai-san-khong-ke-toan.md, 4.2a): ERPNext's asset has neither; `image` is its Attach Image.
      serialNumber: am('serialNumber', { type: 'string', maxLength: 64, searchable: true }),
      manufacturer: am('manufacturer', { type: 'string', maxLength: 140 }),
      image: am('image', { type: 'text', maxLength: ASSET_IMAGE_MAX_CHARS }),
      assetType: choice(A, 'assetType', ASSET_TYPES, { filterable: true }),
      location: link(A, 'location', LOCATION, { required: true }),
      custodian: am('custodian', {
        type: 'string',
        maxLength: 64,
        ref: 'user',
        filterable: true,
      }),
      costCenter: link(A, 'costCenter', 'costCenter'),
      // The accounting dimensions of the card (ERPNext's custom fields): its depreciation entries carry them.
      department: am('department', {
        type: 'string',
        maxLength: 64,
        ref: 'unit',
        filterable: true,
      }),
      purchaseDate: am('purchaseDate', {
        type: 'date',
        required: true,
        filterable: true,
      }),
      availableForUseDate: am('availableForUseDate', {
        type: 'date',
        filterable: true,
      }),
      disposalDate: am('disposalDate', { type: 'date', filterable: true }),
      journalEntryForScrap: am('journalEntryForScrap', {
        type: 'string',
        maxLength: 64,
      }),
      calculateDepreciation: am('calculateDepreciation', {
        type: 'boolean',
        default: false,
        filterable: true,
      }),
      isFullyDepreciated: am('isFullyDepreciated', {
        type: 'boolean',
        default: false,
      }),
      // asset.json `maintenance_required` (`allow_on_submit`): the card has a maintenance schedule (the "Maintain Asset" action).
      maintenanceRequired: am('maintenanceRequired', {
        type: 'boolean',
        default: false,
      }),
      netPurchaseAmount: amoney('netPurchaseAmount', { filterable: true }),
      purchaseAmount: amoney('purchaseAmount'),
      additionalAssetCost: amoney('additionalAssetCost'),
      totalAssetCost: amoney('totalAssetCost', { filterable: true }),
      valueAdjustmentAmount: amoney('valueAdjustmentAmount'),
      valueAfterDepreciation: amoney('valueAfterDepreciation', {
        filterable: true,
      }),
      openingAccumulatedDepreciation: amoney('openingAccumulatedDepreciation'),
      openingNumberOfBookedDepreciations: am(
        'openingNumberOfBookedDepreciations',
        { type: 'integer' },
      ),
      // The three header fields ERPNext keeps hidden next to the rows of the books: not read by any rule.
      depreciationMethod: choice(A, 'depreciationMethod', DEPRECIATION_METHODS),
      totalNumberOfDepreciations: am('totalNumberOfDepreciations', {
        type: 'integer',
      }),
      frequencyOfDepreciation: am('frequencyOfDepreciation', {
        type: 'integer',
      }),
      nextDepreciationDate: am('nextDepreciationDate', { type: 'date' }),
      defaultFinanceBook: link(A, 'defaultFinanceBook', 'financeBook'),
      deprEntryPostingStatus: choice(
        A,
        'deprEntryPostingStatus',
        DEPR_POSTING_STATUSES,
      ),
      assetStatus: choice(A, 'assetStatus', ASSET_STATUSES, {
        default: 'draft',
        filterable: true,
      }),
      bookedFixedAsset: am('bookedFixedAsset', {
        type: 'boolean',
        default: false,
      }),
      // asset.json `purchase_invoice` and `purchase_invoice_item` (B20-3): the invoice, and its row, that bought the card.
      purchaseInvoice: am('purchaseInvoice', { type: 'string', maxLength: 64, filterable: true }),
      purchaseInvoiceItem: am('purchaseInvoiceItem', {
        type: 'string',
        maxLength: 64,
      }),
      // K57d: the goods receipt, and its line, that took the item in.
      purchaseReceipt: am('purchaseReceipt', { type: 'string', maxLength: 64, filterable: true }),
      purchaseReceiptItem: am('purchaseReceiptItem', { type: 'string', maxLength: 64 }),
      splitFrom: am('splitFrom', { type: 'string', maxLength: 64 }),
      assetQuantity: am('assetQuantity', { type: 'integer', min: 1 }),
      policyNumber: am('policyNumber', { type: 'string', maxLength: 140 }),
      insurer: am('insurer', { type: 'string', maxLength: 140 }),
      insuredValue: am('insuredValue', { type: 'string', maxLength: 140 }),
      insuranceStartDate: am('insuranceStartDate', { type: 'date' }),
      insuranceEndDate: am('insuranceEndDate', { type: 'date' }),
      comprehensiveInsurance: am('comprehensiveInsurance', {
        type: 'string',
        maxLength: 140,
      }),
    },
    lines: [
      {
        key: ASSET_FINANCE_BOOKS,
        collection: ASSET_FINANCE_BOOKS_COLLECTION,
        title: `${A}.lines.financeBooks`,
        fields: financeBookFields(),
      },
    ],
    ...(onStep ? { onStep } : {}),
    ...(afterApproval ? { afterApproval } : {}),
    // B20-3: the move of a purchase invoice's capital work in progress to the fixed-asset account.
    accounting: ASSET_ACCOUNTING,
  });
}

/** What asset.json lets be changed once the card is approved (`allow_on_submit`: the name and `maintenance_required`). */
export const ASSET_AFTER_APPROVAL_FIELDS: readonly string[] = [
  'assetName',
  'maintenanceRequired',
  // asset.json: `image` is `allow_on_submit` too.
  'image',
];

// -------------------------------------------------------------------------------------------------------------------- movement

const M = 'accounting.assetMovement';
const mm = (name: string, definition: Omit<DocumentFieldDefinition, 'title'>) =>
  make(M, name, definition);

/** asset_movement.json with asset_movement_item.json. */
export function createAssetMovementType(
  onStep?: NonNullable<DocumentTypeDefinition['onStep']>,
): DocumentType {
  return defineDocumentType({
    key: ASSET_MOVEMENT,
    collection: ASSET_MOVEMENT_COLLECTION,
    kind: 'document',
    title: `${M}.title`,
    subsystem: ACCOUNTING_SUBSYSTEM,
    // naming_series ACC-ASM-.YYYY.-
    numbering: { pattern: 'DC-{YYYY}-{#####}', reset: 'year' },
    fields: {
      purpose: choice(M, 'purpose', MOVEMENT_PURPOSES, {
        required: true,
        filterable: true,
      }),
      transactionDate: mm('transactionDate', {
        type: 'datetime',
        required: true,
        filterable: true,
      }),
      referenceDoctype: mm('referenceDoctype', {
        type: 'string',
        maxLength: 64,
      }),
      referenceName: mm('referenceName', { type: 'string', maxLength: 140 }),
    },
    lines: [
      {
        key: ASSET_MOVEMENT_ITEMS,
        collection: ASSET_MOVEMENT_ITEMS_COLLECTION,
        title: `${M}.lines.assets`,
        fields: {
          asset: mm('asset', {
            type: 'string',
            maxLength: 64,
            required: true,
            filterable: true,
          }),
          assetName: mm('assetName', { type: 'string', maxLength: 255 }),
          sourceLocation: link(M, 'sourceLocation', LOCATION),
          targetLocation: link(M, 'targetLocation', LOCATION),
          fromEmployee: mm('fromEmployee', {
            type: 'string',
            maxLength: 64,
            ref: 'user',
            filterable: true,
          }),
          toEmployee: mm('toEmployee', {
            type: 'string',
            maxLength: 64,
            ref: 'user',
            filterable: true,
          }),
        },
      },
    ],
    ...(onStep ? { onStep } : {}),
  });
}

// -------------------------------------------------------------------------------------------------------------------- shift allocation

const SA = 'accounting.assetShiftAllocation';
const sa = (name: string, definition: Omit<DocumentFieldDefinition, 'title'>) =>
  make(SA, name, definition);

/** asset_shift_allocation.json with the child table `depreciation_schedule` (the eight columns of a schedule row, only `shift` is edited). */
export function createAssetShiftAllocationType(
  onStep?: NonNullable<DocumentTypeDefinition['onStep']>,
): DocumentType {
  return defineDocumentType({
    key: ASSET_SHIFT_ALLOCATION,
    collection: ASSET_SHIFT_ALLOCATION_COLLECTION,
    kind: 'document',
    title: `${SA}.title`,
    subsystem: ACCOUNTING_SUBSYSTEM,
    // naming_series ACC-ASA-.YYYY.-
    numbering: { pattern: 'PCA-{YYYY}-{#####}', reset: 'year' },
    fields: {
      asset: sa('asset', {
        type: 'string',
        maxLength: 64,
        required: true,
        filterable: true,
      }),
      financeBook: link(SA, 'financeBook', 'financeBook'),
      previousDepreciationSchedule: sa('previousDepreciationSchedule', {
        type: 'string',
        maxLength: 64,
      }),
    },
    lines: [
      {
        key: ASSET_SHIFT_ALLOCATION_ROWS,
        collection: ASSET_SHIFT_ALLOCATION_ROWS_COLLECTION,
        title: `${SA}.lines.depreciationSchedule`,
        fields: {
          scheduleDate: sa('scheduleDate', { type: 'date', required: true }),
          depreciationAmount: money(SA, 'depreciationAmount'),
          accumulatedDepreciationAmount: money(
            SA,
            'accumulatedDepreciationAmount',
          ),
          journalEntry: sa('journalEntry', { type: 'string', maxLength: 64 }),
          shift: link(SA, 'shift', ASSET_SHIFT_FACTOR),
        },
      },
    ],
    ...(onStep ? { onStep } : {}),
  });
}
