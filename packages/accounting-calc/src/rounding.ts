/**
 * Rounding exactly as Frappe does it (`frappe/utils/data.py`: `flt`, `rounded`, `_bankers_rounding`,
 * `_bankers_rounding_legacy`, `_round_away_from_zero`, `round_based_on_smallest_currency_fraction`, `remainder`).
 *
 * Money in ERPNext is a double rounded to a field precision after every step, never a decimal type, so this package
 * does the same: the same operations in the same order give the same doubles in JavaScript and in Python. The one thing
 * JavaScript lacks is Python's `round()` on a double (round half to even on the exact binary value), written below as
 * `pyRound` from the exact decimal expansion `toFixed` gives.
 */

/** Frappe's System Settings → Rounding Method. ERPNext's own default is `bankersLegacy`. */
export type RoundingMethod = 'bankers' | 'bankersLegacy' | 'commercial';

/** Python's `round(x, ndigits)` for a double: correctly rounded on the exact value, ties to even. */
export function pyRound(x: number, digits = 0): number {
  if (!Number.isFinite(x) || x === 0) return x;
  const negative = x < 0;
  // toFixed(100) is the exact decimal expansion for every double above about 1e-17 in magnitude.
  const text = Math.abs(x).toFixed(100);
  const dot = text.indexOf('.');
  const whole = text.slice(0, dot);
  const fraction = text.slice(dot + 1);
  const kept = digits >= 0 ? fraction.slice(0, digits) : '';
  const rest = digits >= 0 ? fraction.slice(digits) : fraction;
  let integerText = whole + kept;
  if (digits < 0) {
    // Negative digits round to tens, hundreds…: not used by ERPNext, kept for completeness.
    const factor = 10 ** -digits;
    const value = Number(whole) / factor;
    return (negative ? -1 : 1) * pyRound(value, 0) * factor;
  }
  const half = '5' + '0'.repeat(Math.max(rest.length - 1, 0));
  const lastDigit = Number(integerText[integerText.length - 1] ?? '0');
  let up: boolean;
  if (rest > half) up = true;
  else if (rest < half) up = false;
  else up = lastDigit % 2 === 1;
  if (up) integerText = incrementDecimalText(integerText);
  const scaled =
    digits > 0 ? integerText.padStart(digits + 1, '0') : integerText;
  const result =
    digits > 0
      ? Number(`${scaled.slice(0, -digits)}.${scaled.slice(-digits)}`)
      : Number(scaled);
  return negative ? -result : result;
}

function incrementDecimalText(digitsText: string): string {
  const chars = digitsText.split('');
  let index = chars.length - 1;
  while (index >= 0) {
    if (chars[index] === '9') {
      chars[index] = '0';
      index -= 1;
    } else {
      chars[index] = String(Number(chars[index]) + 1);
      return chars.join('');
    }
  }
  return `1${chars.join('')}`;
}

/** `math.ulp` for a finite double. */
function ulp(x: number): number {
  const value = Math.abs(x);
  const view = new DataView(new ArrayBuffer(8));
  view.setFloat64(0, value);
  const bits = view.getBigUint64(0);
  view.setBigUint64(0, bits + 1n);
  return view.getFloat64(0) - value;
}

function bankersRoundingLegacy(num: number, precision: number): number {
  const multiplier = 10 ** precision;
  const scaled = pyRound(precision ? num * multiplier : num, 8);
  const floorNum = Math.floor(scaled);
  const decimalPart = scaled - floorNum;
  let result: number;
  if (!precision && decimalPart === 0.5) {
    result = floorNum % 2 === 0 ? floorNum : floorNum + 1;
  } else if (decimalPart === 0.5) {
    result = floorNum + 1;
  } else {
    result = pyRound(scaled, 0);
  }
  return precision ? result / multiplier : result;
}

function bankersRounding(num: number, precision: number): number {
  if (num === 0) return 0;
  const sign = num < 0 ? -1 : 1;
  const multiplier = 10 ** precision;
  const scaled = pyRound(Math.abs(num) * multiplier, 12);
  if (scaled === 0) return 0;
  const floorNum = Math.floor(scaled);
  const decimalPart = scaled - floorNum;
  const epsilon = 2.0 ** (Math.log(scaled) / Math.log(2) - 52.0);
  let result: number;
  if (epsilon < 0.5 && Math.abs(decimalPart - 0.5) < epsilon) {
    result = floorNum % 2 === 0 ? floorNum : floorNum + 1;
  } else {
    result = pyRound(scaled, 0);
  }
  return (sign * result) / multiplier;
}

function roundAwayFromZero(num: number, precision: number): number {
  if (num === 0) return 0;
  const epsilon = ulp(num);
  const step = 10 ** -precision;
  if (Number.isFinite(num) && epsilon >= step / 4) {
    return roundHalfUpExact(num, precision);
  }
  return pyRound(num + Math.sign(num) * epsilon, precision);
}

/** Decimal(num).quantize(…, ROUND_HALF_UP) on the exact value. */
function roundHalfUpExact(num: number, precision: number): number {
  const negative = num < 0;
  const text = Math.abs(num).toFixed(100);
  const dot = text.indexOf('.');
  const whole = text.slice(0, dot);
  const fraction = text.slice(dot + 1);
  let integerText = whole + fraction.slice(0, precision);
  if (Number(fraction[precision] ?? '0') >= 5) {
    integerText = incrementDecimalText(integerText);
  }
  const scaled =
    precision > 0 ? integerText.padStart(precision + 1, '0') : integerText;
  const result =
    precision > 0
      ? Number(`${scaled.slice(0, -precision)}.${scaled.slice(-precision)}`)
      : Number(scaled);
  return negative ? -result : result;
}

/** `frappe.utils.rounded`. */
export function rounded(
  num: number,
  precision = 0,
  method: RoundingMethod = 'bankers',
): number {
  const digits = Math.trunc(precision) || 0;
  switch (method) {
    case 'bankers':
      return bankersRounding(num, digits);
    case 'bankersLegacy':
      return bankersRoundingLegacy(num, digits);
    case 'commercial':
      return roundAwayFromZero(num, digits);
    default:
      throw new Error(`Unknown rounding method: ${String(method)}`);
  }
}

/** Number or numeric text, anything else is 0, like `flt(None)` and `flt("a")`. */
export function toNumber(value: unknown): number {
  if (value === null || value === undefined) return 0;
  if (typeof value === 'number') return Number.isNaN(value) ? 0 : value;
  if (typeof value === 'string') {
    const parsed = Number(value.replace(/,/g, ''));
    return Number.isNaN(parsed) ? 0 : parsed;
  }
  if (typeof value === 'boolean') return value ? 1 : 0;
  return 0;
}

/** `round_based_on_smallest_currency_fraction`: `smallest` is the currency's "smallest currency fraction value", 0 if none. */
export function roundBasedOnSmallestCurrencyFraction(
  value: number,
  smallest: number,
  precision: number,
  method: RoundingMethod,
): number {
  let result: number;
  if (smallest) {
    // `frappe.utils.remainder`. Python's % keeps the sign of the divisor; JavaScript's keeps the dividend's.
    const mod = (a: number, b: number) => ((a % b) + b) % b;
    const multiplier = 10 ** precision;
    const rest = rounded(
      precision
        ? mod(value * multiplier, smallest * multiplier) / multiplier
        : mod(value, smallest),
      precision,
      method,
    );
    result = rest > smallest / 2 ? value + (smallest - rest) : value - rest;
  } else {
    result = rounded(value, 0, method);
  }
  return rounded(result, precision, method);
}
