import type { FeatureKey } from './manifest.js';

/**
 * What belongs to THIS repository (DT Vina: a precision machining workshop) and to no other
 * project built from the core. The only file of its kind: the core files that need it import it and nothing else of the
 * project lives in them. `.agents/rules/project.md` explains the whole edition.
 *
 * Pure data, apart from `underTest`: no import of services, so `manifest.ts` and `config/features.ts` can read it.
 */

/**
 * The ceiling: this installation does not have these at all, and an administrator cannot switch them back on
 * (`features.disabled`, docs/design/tat-phan-he.md). The ledger keeps posting underneath; only the screens close.
 */
export const PROJECT_CEILING: readonly FeatureKey[] = [
  'accounting',
  'salesPos',
  'salesTaxLocations',
  'foreignCurrency',
  'quotations',
  'landedCosts',
  'buyingLists',
  'serialNumbers',
  'traceability',
  'batchExpiry',
  'qualityInspection',
  'periodValuation',
  'purchaseReturns',
  // The boxes, catalogs and settings a workshop never fills (owner, 2026-12-22: remove them, do not hide them behind a button).
  'fullEntry',
  // The papers the goods slips stand in for, and the pages this workshop does not use (`server/project/feature-items.ts`).
  'dtvPapers',
];

/**
 * Keys that start off in the core (`startsOff`) and start ON here. An administrator can still switch them off on screen.
 * `manufacturing` is among them because Sản xuất is part of this edition and it is `startsOff` in the core.
 */
export const PROJECT_SWITCHED_ON: readonly FeatureKey[] = [
  'itemBarcodes',
  'manufacturing',
  // A machine received from a supplier gets its card (owner, 2026-12-23).
  'assetStock',
];

/** The industry the first setup selects in advance (the person still sees step 1 and can change it). */
export const PROJECT_INDUSTRIES = ['manufacturing'] as const;

/** Parts of the first setup that start ticked although the core leaves them to the person (Tài sản is part of this edition). */
export const PROJECT_SETUP_PARTS: Readonly<Record<string, boolean>> = {
  fixedAssets: true,
};

/** The item groups of the workshop (`server/project/masters.ts`); the core already makes "Bán thành phẩm". */
export const PROJECT_ITEM_GROUPS: readonly string[] = [
  'Phôi kim loại',
  'Dao cụ, tiêu hao',
  'Bao gói',
  'Linh kiện máy',
  'Công cụ dụng cụ',
  'Bán thành phẩm',
  'Thành phẩm',
];

/** The place a machine stands until somebody says otherwise (`server/project/masters.ts`). */
export const PROJECT_LOCATION = 'Xưởng';

/**
 * The core's own tests (hundreds of them) assume a core installation: accounting on, nothing pre-selected. They run with this
 * project's data switched off, so a merge from the core stays green. The tests of this project (`tests/server/project-*.test.ts`)
 * read the constants above and pass them in on purpose.
 */
// The client imports this file too, and a browser has no `process`.
export const underTest: boolean =
  typeof process !== 'undefined' && process.env?.VITEST !== undefined;

export const activeCeiling = (): readonly FeatureKey[] =>
  underTest ? [] : PROJECT_CEILING;
export const activeSwitchedOn = (): readonly FeatureKey[] =>
  underTest ? [] : PROJECT_SWITCHED_ON;
export const activeSetupParts = (): Readonly<Record<string, boolean>> =>
  underTest ? {} : PROJECT_SETUP_PARTS;
export const activeIndustries = (): readonly string[] =>
  underTest ? [] : PROJECT_INDUSTRIES;
