import { numberFormatDecimals, rounded } from '@erp2/accounting-calc';

/**
 * Money arithmetic of the posting path. Stage 1 has one currency, the company's, so the number of decimals is that of the
 * currency (ERPNext reads it from the currency's number format: `#.###` for VND, which is none).
 */

/** The decimals of a currency's smallest unit; the ones the application knows by name, until the catalog is loaded. */
const PRECISION: Readonly<Record<string, number>> = { VND: 0, JPY: 0, KRW: 0 };

/**
 * System Settings of Frappe that decide the digits of an amount (`frappe/model/meta.py` `get_field_precision`): `currency_precision`
 * first when it is set; else the number format, the currency's own when `use_number_format_from_currency` is on and the currency has
 * one, the system's otherwise. `floatPrecision` is the digits of a number that is not money (3 when empty).
 */
export interface SystemPrecision {
  readonly currencyPrecision: number | null;
  readonly numberFormat: string;
  readonly useNumberFormatFromCurrency: boolean;
  readonly floatPrecision: number;
}
let SYSTEM: SystemPrecision = {
  currencyPrecision: null,
  numberFormat: 'commaDot2',
  useNumberFormatFromCurrency: true,
  floatPrecision: 3,
};
export function setSystemPrecision(value: SystemPrecision): void {
  SYSTEM = value;
}
export const floatPrecision = (): number => SYSTEM.floatPrecision;

/**
 * The digits of the number format of each currency of the catalog (`currencies.numberFormat`), set when the application starts and
 * when a currency is saved (`loadCurrencyPrecisions`, fx.ts). `null` is a currency with no format of its own, which takes the system's.
 */
const CATALOG_PRECISION = new Map<string, number | null>();
export function setCurrencyPrecisions(
  rows: readonly (readonly [string, number | null])[],
): void {
  CATALOG_PRECISION.clear();
  for (const [code, precision] of rows)
    if (precision === null || (Number.isInteger(precision) && precision >= 0 && precision <= 9))
      CATALOG_PRECISION.set(code.toUpperCase(), precision);
}

/** One currency of the catalog, when it is saved. */
export function setCurrencyPrecision(code: string, precision: number | null): void {
  if (precision === null || (Number.isInteger(precision) && precision >= 0 && precision <= 9))
    CATALOG_PRECISION.set(code.toUpperCase(), precision);
}

export const precisionOf = (currency: string | null | undefined): number => {
  if (SYSTEM.currencyPrecision !== null) return SYSTEM.currencyPrecision;
  const system = numberFormatDecimals(SYSTEM.numberFormat);
  if (!SYSTEM.useNumberFormatFromCurrency) return system;
  const code = (currency ?? '').toUpperCase();
  const own = CATALOG_PRECISION.has(code)
    ? CATALOG_PRECISION.get(code)
    : PRECISION[code];
  return own ?? system;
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
