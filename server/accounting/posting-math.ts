import { rounded } from '@erp2/accounting-calc';

/**
 * Money arithmetic of the posting path. Stage 1 has one currency, the company's, so the number of decimals is that of the
 * currency (ERPNext reads it from the currency's number format: `#.###` for VND, which is none).
 */

/** The decimals of a currency's smallest unit; the ones the app knows by name, two for the rest. */
const PRECISION: Readonly<Record<string, number>> = { VND: 0, JPY: 0, KRW: 0 };

/**
 * The precision of the catalog of currencies (`currencies.precision`), set when the application starts and when a currency is saved
 * (`loadCurrencyPrecisions`, fx.ts). A code the catalog does not hold keeps the built-in one above.
 */
const CATALOG_PRECISION = new Map<string, number>();
export function setCurrencyPrecisions(
  rows: readonly (readonly [string, number])[],
): void {
  CATALOG_PRECISION.clear();
  for (const [code, precision] of rows)
    if (Number.isInteger(precision) && precision >= 0 && precision <= 9)
      CATALOG_PRECISION.set(code.toUpperCase(), precision);
}

/** One currency of the catalog, when it is saved. */
export function setCurrencyPrecision(code: string, precision: number): void {
  if (Number.isInteger(precision) && precision >= 0 && precision <= 9)
    CATALOG_PRECISION.set(code.toUpperCase(), precision);
}

export const precisionOf = (currency: string | null | undefined): number => {
  const code = (currency ?? '').toUpperCase();
  return CATALOG_PRECISION.get(code) ?? PRECISION[code] ?? 2;
};

/** How the path rounds an amount: the setting `roundingMethod` of Accounts Settings (`bankers` or `commercial`). */
export type RoundMethod = 'bankers' | 'commercial';
/** A rounding of the setting's kind: what the path hands to every step that rounds. */
export type Round = (value: number, precision: number) => number;

/**
 * `flt(value, precision)`. `commercial` rounds the half away from zero, `bankers` the half to the even digit
 * (`frappe.utils.rounded`, the same code the invoice maths uses): the setting decides, `commercial` is the default of callers
 * that do not read it.
 */
export function roundTo(
  value: number,
  precision: number,
  method: RoundMethod = 'commercial',
): number {
  if (!Number.isFinite(value)) return 0;
  // 15 significant digits drop the binary noise of 1.005 * 100 = 100.49999999999999 without moving a real half.
  const clean = Number(value.toPrecision(15));
  if (method === 'bankers') {
    const banked = rounded(clean, precision, 'bankers');
    return banked === 0 ? 0 : banked;
  }
  const factor = 10 ** precision;
  const scaled = Number((Math.abs(value) * factor).toPrecision(15));
  const result = Math.round(scaled) / factor;
  return value < 0 && result !== 0 ? -result : result;
}

/** The rounding of one method, as a function of `(value, precision)`. */
export const roundWith =
  (method: RoundMethod | undefined): Round =>
  (value, precision) =>
    roundTo(value, precision, method ?? 'commercial');

/** The decimal a column returns as a number (PostgreSQL answers a string). */
export const numberOf = (value: unknown): number => {
  const number = Number(value ?? 0);
  return Number.isFinite(number) ? number : 0;
};

/**
 * `get_debit_credit_allowance` (general_ledger.py): the largest difference between Nợ and Có that is rounded away rather than
 * refused.
 */
export function balanceAllowance(
  kind: 'half' | 'fiveUnits',
  precision: number,
): number {
  return kind === 'fiveUnits' ? 5 / 10 ** precision : 0.5;
}
