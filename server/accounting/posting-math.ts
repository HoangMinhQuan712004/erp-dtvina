/**
 * Money arithmetic of the posting path. Stage 1 has one currency, the company's, so the number of decimals is that of the
 * currency (ERPNext reads it from the currency's number format: `#.###` for VND, which is none).
 */

/** The decimals of a currency's smallest unit; the ones the app knows by name, two for the rest. */
const PRECISION: Readonly<Record<string, number>> = { VND: 0, JPY: 0, KRW: 0 };

export const precisionOf = (currency: string | null | undefined): number =>
  PRECISION[(currency ?? '').toUpperCase()] ?? 2;

/** `flt(value, precision)`: half away from zero, as Frappe rounds. */
export function roundTo(value: number, precision: number): number {
  if (!Number.isFinite(value)) return 0;
  const factor = 10 ** precision;
  // 15 significant digits drop the binary noise of 1.005 * 100 = 100.49999999999999 without moving a real half.
  const scaled = Number((Math.abs(value) * factor).toPrecision(15));
  const rounded = Math.round(scaled) / factor;
  return value < 0 && rounded !== 0 ? -rounded : rounded;
}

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
