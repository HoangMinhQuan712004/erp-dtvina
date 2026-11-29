import { numberOf, roundTo } from './posting-math.js';
import type { AssetStatus } from './asset-types.js';

/**
 * The pure part of the card (B20-1): the depreciation rate and the status. Each function names the ERPNext lines it follows
 * (assets/doctype/asset/asset.py). Nothing here reads the database.
 */

/**
 * `rate_field_precision` (asset.py:1130): the System Settings float precision, 3 on a Frappe site that never changed it, the
 * fallback 2 only when the setting is empty. erp2 has no such setting, so the default is the constant.
 */
export const RATE_PRECISION = 3;

export interface RateInput {
  readonly depreciationMethod: string | null;
  readonly expectedValueAfterUsefulLife: number;
  readonly totalNumberOfDepreciations: number;
  readonly frequencyOfDepreciation: number;
  readonly rateOfDepreciation: number;
  readonly valueAfterDepreciation: number;
  readonly totalNumberOfBookedDepreciations: number;
  readonly increaseInAssetLife: number;
}

export interface AssetFigures {
  readonly netPurchaseAmount: number;
  readonly openingAccumulatedDepreciation: number;
  readonly openingNumberOfBookedDepreciations: number;
}

/** `get_double_declining_balance_rate` (asset.py:1159): 200 divided by the life in years. */
const doubleDecliningRate = (input: RateInput): number =>
  roundTo(
    200 /
      ((roundTo(input.totalNumberOfDepreciations, 2) *
        input.frequencyOfDepreciation) /
        12),
    RATE_PRECISION,
  );

/** `get_written_down_value_rate` (asset.py:1172). */
function writtenDownValueRate(
  input: RateInput,
  figures: AssetFigures,
  onValidate: boolean,
): number {
  if (input.rateOfDepreciation && onValidate) return input.rateOfDepreciation;
  if (input.rateOfDepreciation && !input.expectedValueAfterUsefulLife)
    return input.rateOfDepreciation;
  const current = input.valueAfterDepreciation
    ? input.valueAfterDepreciation
    : figures.netPurchaseAmount - figures.openingAccumulatedDepreciation;
  const value = input.expectedValueAfterUsefulLife / current;
  const pendingNumber =
    roundTo(input.totalNumberOfDepreciations, 2) -
    figures.openingNumberOfBookedDepreciations -
    input.totalNumberOfBookedDepreciations;
  const pendingYears =
    (pendingNumber * input.frequencyOfDepreciation +
      Math.trunc(input.increaseInAssetLife)) /
    12;
  return roundTo(100 * (1 - Math.pow(value, 1 / pendingYears)), RATE_PRECISION);
}

/**
 * `get_depreciation_rate` (asset.py:1127): the rate of a row for the two declining methods, `null` for the others (the row's rate
 * is then emptied, as `d.rate_of_depreciation = None` does).
 */
export function depreciationRate(
  input: RateInput,
  figures: AssetFigures,
  onValidate = false,
): number | null {
  if (input.depreciationMethod === 'doubleDecliningBalance')
    return doubleDecliningRate(input);
  if (input.depreciationMethod === 'writtenDownValue')
    return writtenDownValueRate(input, figures, onValidate);
  return null;
}

/**
 * `is_entered_depreciation_rate` (asset.py:1137): a written-down-value rate is "entered" when it differs from the rate the salvage
 * value gives. The comparison is at the precision of the rate.
 */
export function isRateEntered(
  input: RateInput,
  figures: AssetFigures,
): boolean {
  const rate = input.rateOfDepreciation;
  if (input.depreciationMethod !== 'writtenDownValue' || !rate) return false;
  if (!input.expectedValueAfterUsefulLife) return true;
  // `get_initial_depreciation_rate`: only the method, the salvage value, the count and the frequency are passed.
  const initial = depreciationRate(
    {
      ...input,
      rateOfDepreciation: 0,
      valueAfterDepreciation: 0,
      totalNumberOfBookedDepreciations: 0,
      increaseInAssetLife: 0,
    },
    figures,
  );
  return roundTo(rate, RATE_PRECISION) !== roundTo(numberOf(initial), RATE_PRECISION);
}

export interface StatusInput {
  /** The document's state: 0 draft, 1 approved, 2 cancelled (Frappe's `docstatus`). */
  readonly docstatus: 0 | 1 | 2;
  readonly assetType: string | null;
  readonly journalEntryForScrap: string | null;
  /** `is_sold`: a sales invoice of the card is approved (B20-3 gives it; false until then). */
  readonly sold: boolean;
  readonly calculateDepreciation: boolean;
  readonly isFullyDepreciated: boolean;
  readonly netPurchaseAmount: number;
  readonly valueAfterDepreciation: number;
  /** The row of the default finance book: its salvage value and its value after depreciation. */
  readonly book: {
    readonly expectedValueAfterUsefulLife: number;
    readonly valueAfterDepreciation: number;
  } | null;
}

/** `get_status` (asset.py:880). `Out of Order` (a pending repair) is added by the repair part (B20-4). */
export function assetStatusOf(input: StatusInput): AssetStatus {
  if (input.docstatus === 0)
    return input.assetType === 'compositeAsset' ? 'workInProgress' : 'draft';
  if (input.docstatus === 2) return 'cancelled';
  if (input.journalEntryForScrap) return 'scrapped';
  if (input.sold) return 'sold';
  if (input.calculateDepreciation) {
    const book = input.book;
    const expected = book?.expectedValueAfterUsefulLife ?? 0;
    const value = book?.valueAfterDepreciation ?? 0;
    if (value <= expected) return 'fullyDepreciated';
    if (value < input.netPurchaseAmount) return 'partiallyDepreciated';
    return 'submitted';
  }
  if (input.isFullyDepreciated) return 'fullyDepreciated';
  return 'submitted';
}

/** The last day of the month of a `YYYY-MM-DD` date (`get_last_day`). */
export function lastDayOfMonth(date: string): string {
  const [year, month] = date.split('-').map(Number) as [number, number];
  const last = new Date(Date.UTC(year, month, 0)).getUTCDate();
  return `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(last).padStart(2, '0')}`;
}
