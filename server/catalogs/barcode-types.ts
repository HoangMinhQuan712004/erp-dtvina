/**
 * The barcode types of `Item Barcode` (item_barcode.json `barcode_type`) and the check ERPNext makes of a code that names one
 * (item.py `validate_barcode` through the `barcode` library: `EAN` is EAN-8 or EAN-13 by its length, `UPC-A` is `UPC`). A code with no
 * type is not checked. Pure: no database, so the screen reuses it to say which digit would be right.
 */
export const BARCODE_TYPES = [
  'ean',
  'upcA',
  'code39',
  'ean13',
  'ean8',
  'gs1',
  'gtin',
  'gtin14',
  'isbn',
  'isbn10',
  'isbn13',
  'issn',
  'jan',
  'pzn',
  'upc',
] as const;

export type BarcodeType = (typeof BARCODE_TYPES)[number];

/** How a type is written on the screen (the label of the option). */
export const BARCODE_TYPE_LABELS: Readonly<Record<BarcodeType, string>> = {
  ean: 'EAN',
  upcA: 'UPC-A',
  code39: 'CODE-39',
  ean13: 'EAN-13',
  ean8: 'EAN-8',
  gs1: 'GS1',
  gtin: 'GTIN',
  gtin14: 'GTIN-14',
  isbn: 'ISBN',
  isbn10: 'ISBN-10',
  isbn13: 'ISBN-13',
  issn: 'ISSN',
  jan: 'JAN',
  pzn: 'PZN',
  upc: 'UPC',
};

export const isBarcodeType = (value: string): value is BarcodeType =>
  (BARCODE_TYPES as readonly string[]).includes(value);

export type BarcodeProblem =
  /** The check digit is wrong; `expected` is the digit that would be right. */
  | { readonly kind: 'checkDigit'; readonly expected: string }
  /** The code is not the length or the characters the type allows. */
  | { readonly kind: 'shape' };

/** The GS1 check digit of the digits before it (EAN-8, UPC-A, EAN-13, GTIN-14): weights 3 and 1 from the right. */
export function gs1CheckDigit(body: string): string {
  let sum = 0;
  for (let at = 0; at < body.length; at += 1) {
    const digit = Number(body[body.length - 1 - at]);
    sum += digit * (at % 2 === 0 ? 3 : 1);
  }
  return String((10 - (sum % 10)) % 10);
}

const DIGITS = /^\d+$/;

/** Mod-10 types: the length they take and whether a shorter or longer code is wrong. */
const MOD10_LENGTHS: Readonly<Partial<Record<BarcodeType, readonly number[]>>> = {
  ean: [8, 13],
  ean8: [8],
  ean13: [13],
  isbn13: [13],
  jan: [8, 13],
  upc: [12],
  upcA: [12],
  gtin: [8, 12, 13, 14],
  gtin14: [14],
};

/**
 * What is wrong with `code` for its `type`, or `null` when it is right (or when the type has no rule). `gs1` has no check: a GS1
 * code is a string of application identifiers the library does not verify either.
 */
export function barcodeProblem(
  type: BarcodeType,
  code: string,
): BarcodeProblem | null {
  const lengths = MOD10_LENGTHS[type];
  if (lengths) {
    if (!DIGITS.test(code) || !lengths.includes(code.length))
      return { kind: 'shape' };
    const expected = gs1CheckDigit(code.slice(0, -1));
    return code.endsWith(expected) ? null : { kind: 'checkDigit', expected };
  }
  switch (type) {
    case 'code39':
      return /^[0-9A-Z\-. $/+%]+$/.test(code) ? null : { kind: 'shape' };
    case 'isbn':
    case 'isbn10': {
      if (!/^\d{9}[\dX]$/.test(code)) return { kind: 'shape' };
      let sum = 0;
      for (let at = 0; at < 9; at += 1) sum += Number(code[at]) * (10 - at);
      const rest = (11 - (sum % 11)) % 11;
      const expected = rest === 10 ? 'X' : String(rest);
      return code.endsWith(expected) ? null : { kind: 'checkDigit', expected };
    }
    case 'issn': {
      if (!/^\d{7}[\dX]$/.test(code)) return { kind: 'shape' };
      let sum = 0;
      for (let at = 0; at < 7; at += 1) sum += Number(code[at]) * (8 - at);
      const rest = (11 - (sum % 11)) % 11;
      const expected = rest === 10 ? 'X' : String(rest);
      return code.endsWith(expected) ? null : { kind: 'checkDigit', expected };
    }
    case 'pzn': {
      if (!/^\d{7,8}$/.test(code)) return { kind: 'shape' };
      const body = code.slice(0, -1);
      let sum = 0;
      for (let at = 0; at < body.length; at += 1)
        sum += Number(body[at]) * (at + 1);
      const rest = sum % 11;
      if (rest === 10) return { kind: 'shape' };
      return code.endsWith(String(rest))
        ? null
        : { kind: 'checkDigit', expected: String(rest) };
    }
    default:
      return null;
  }
}
