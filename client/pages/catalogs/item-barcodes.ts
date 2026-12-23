import {
  barcodeProblem,
  type BarcodeProblem,
  isBarcodeType,
  type BarcodeType,
} from '../../../server/catalogs/barcode-types.js';

type Values = Readonly<Record<string, string>>;

/** The types a code's own length names, when its check digit is right. */
const BY_LENGTH: Readonly<Record<number, BarcodeType>> = {
  8: 'ean8',
  12: 'upcA',
  13: 'ean13',
  14: 'gtin14',
};

/** The type a code surely is, or '' (an internal code, or digits whose check digit is wrong). */
export function typeOfCode(code: string): string {
  const typed = code.trim();
  const type = BY_LENGTH[typed.length];
  return type && /^\d+$/u.test(typed) && !barcodeProblem(type, typed)
    ? type
    : '';
}

/**
 * A code typed or scanned into a row. The type follows the code while the machine chose it (`typeAuto`, a mark the form
 * keeps and never sends); a type the person chose is never written over.
 */
export function withCode(values: Values, code: string): Values {
  if (values.barcodeType && !values.typeAuto)
    return { ...values, barcode: code };
  const type = typeOfCode(code);
  return {
    ...values,
    barcode: code,
    barcodeType: type,
    typeAuto: type ? '1' : '',
  };
}

export const withType = (values: Values, type: string): Values => ({
  ...values,
  barcodeType: type,
  typeAuto: '',
});

/** What is wrong with a row's code for the type it names; nothing while it names none. */
export function codeProblem(values: Values): BarcodeProblem | null {
  const code = (values.barcode ?? '').trim();
  const type = values.barcodeType ?? '';
  return code && isBarcodeType(type) ? barcodeProblem(type, code) : null;
}

/** Whether an earlier row of the form holds the same code. */
export const repeatsCode = (
  rows: readonly { readonly values: Values }[],
  index: number,
): boolean => {
  const code = (rows[index]?.values.barcode ?? '').trim();
  return (
    code !== '' &&
    rows
      .slice(0, index)
      .some((row) => (row.values.barcode ?? '').trim() === code)
  );
};
