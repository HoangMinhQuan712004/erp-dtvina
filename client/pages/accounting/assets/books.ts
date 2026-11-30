import { CalendarClock, Wallet } from 'lucide-react';

import type { LinesSpec } from '../../catalogs/lines-editor.js';

const COLUMNS = [
  { fields: ['financeBook'], width: 'minmax(0,1fr)', need: 11, main: true },
  {
    fields: ['depreciationMethod'],
    width: '13rem',
    need: 13,
    main: true,
  },
  {
    fields: ['totalNumberOfDepreciations'],
    width: '7rem',
    need: 7,
    drop: 6,
    heading: 'accounting.assetUi.cols.count',
  },
  {
    fields: ['frequencyOfDepreciation'],
    width: '8rem',
    need: 8,
    drop: 5,
    heading: 'accounting.assetUi.cols.frequency',
    unit: () => 'months' as const,
  },
  {
    fields: ['depreciationStartDate'],
    width: '10.5rem',
    need: 10.5,
    drop: 4,
    heading: 'accounting.assetUi.cols.start',
  },
] as const;

const DETAILS = [
  {
    fields: ['rateOfDepreciation'],
    unit: () => 'percent' as const,
  },
  { fields: ['salvageValuePercentage'], unit: () => 'percent' as const },
  { fields: ['dailyProrataBased'] },
  { fields: ['shiftBased'] },
] as const;

/** The category's table: what a new card takes. */
export const CATEGORY_BOOKS_SPEC: LinesSpec = {
  tableFrom: 880,
  collapse: true,
  emptyText: { financeBook: 'accounting.assetUi.defaultBook' },
  newLine: { depreciationMethod: 'straightLine' },
  emptyIcon: CalendarClock,
  cells: [...COLUMNS, ...DETAILS],
  summary: (values, t) =>
    values.totalNumberOfDepreciations && values.frequencyOfDepreciation
      ? t('accounting.assetUi.bookSummary', {
          count: Number(values.totalNumberOfDepreciations),
          months: Number(values.frequencyOfDepreciation),
        })
      : undefined,
};

/** The card's table: the figures of this asset; the money cells are in the company's currency. */
export const CARD_BOOKS_SPEC: LinesSpec = {
  tableFrom: 880,
  collapse: true,
  emptyText: { financeBook: 'accounting.assetUi.defaultBook' },
  newLine: { depreciationMethod: 'straightLine' },
  emptyIcon: CalendarClock,
  cells: [
    ...COLUMNS,
    {
      fields: ['expectedValueAfterUsefulLife'],
      unit: () => 'money' as const,
    },
    ...DETAILS,
    { fields: ['valueAfterDepreciation'], unit: () => 'money' as const },
    { fields: ['valueAdjustmentAmount'], unit: () => 'money' as const },
    { fields: ['totalNumberOfBookedDepreciations'] },
    { fields: ['increaseInAssetLife'] },
  ],
  summary: CATEGORY_BOOKS_SPEC.summary,
};

/** asset_category_account.json: one company, so one row of four ordinary fields (the first is required). */
export const CATEGORY_ACCOUNTS_SPEC: LinesSpec = {
  tableFrom: 0,
  single: true,
  emptyIcon: Wallet,
  cells: [
    { fields: ['fixedAssetAccount'] },
    { fields: ['accumulatedDepreciationAccount'] },
    { fields: ['depreciationExpenseAccount'] },
    { fields: ['capitalWorkInProgressAccount'] },
  ],
};
