import { stockError } from './errors.js';
import { evaluateFormula, FormulaError } from './quality-formula.js';

/**
 * How a reading is judged (quality_inspection.py `inspect_and_set_status`, `set_status_based_on_acceptance_values`,
 * `set_status_based_on_acceptance_formula`, `validate_reading_number_format`). Pure: no database.
 */
export type Row = Record<string, unknown>;

export const READING_COLUMNS = Array.from({ length: 10 }, (_, i) => `reading${i + 1}`);

/** A value read from a row as text: only a string, a number or a boolean counts; anything else is empty. */
export const asText = (value: unknown): string =>
  typeof value === 'string' ? value : typeof value === 'number' || typeof value === 'boolean' || typeof value === 'bigint' ? String(value) : '';

const blank = (value: unknown): boolean => asText(value).trim() === '';

/**
 * A reading as the application writes numbers: a comma is the decimal mark and a dot groups thousands (`1.250,5`). A dot with no comma
 * and not in groups of three is taken as the mark too (`7.5`), so a reading typed on a phone keyboard is not lost. `null` when it is not a number.
 */
export function parseReading(text: unknown): number | null {
  const value = asText(text).trim();
  if (value === '') return null;
  const sign = value.startsWith('-') ? -1 : 1;
  const body = value.replace(/^[+-]/u, '');
  let normal: string | undefined;
  if (/^\d+$/u.test(body)) normal = body;
  else if (/^\d{1,3}(\.\d{3})*(,\d+)?$/u.test(body) && (body.includes(',') || body.includes('.'))) normal = body.replaceAll('.', '').replace(',', '.');
  else if (/^\d+,\d+$/u.test(body)) normal = body.replace(',', '.');
  else if (/^\d+\.\d+$/u.test(body)) normal = body;
  if (normal === undefined) return null;
  const parsed = Number(normal);
  return Number.isFinite(parsed) ? sign * parsed : null;
}

const numberOf = (value: unknown): number => {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : 0;
};

const isTrue = (value: unknown): boolean => value === true || value === 1 || value === '1' || value === 'true';

/** The readings typed on a row, as numbers, in order; the empty ones are left out. */
export const typedReadings = (row: Row): number[] =>
  READING_COLUMNS.filter((name) => !blank(row[name])).map((name) => parseReading(row[name]) ?? 0);

function mean(row: Row): number {
  const values = typedReadings(row);
  return values.length ? values.reduce((sum, one) => sum + one, 0) / values.length : 0;
}

/** Every typed reading of a number row must be a number (`validate_reading_number_format`); the cell of the first that is not. */
export function assertReadingFormat(row: Row, index: number): void {
  if (!isTrue(row.numeric) || isTrue(row.manualInspection)) return;
  for (const name of READING_COLUMNS)
    if (!blank(row[name]) && parseReading(row[name]) === null)
      throw stockError(
        'ACCOUNTING_QI_READING_FORMAT',
        `Row ${index + 1}: ${String(row[name])} is not a number. Use a comma as the decimal mark.`,
        `lines.readings.${index}.${name}`,
        { row: index + 1, value: String(row[name]) },
      );
}

function minMaxPassed(row: Row): boolean {
  let any = false;
  const min = numberOf(row.minValue);
  const max = numberOf(row.maxValue);
  for (const name of READING_COLUMNS) {
    if (blank(row[name])) continue;
    any = true;
    const value = parseReading(row[name]) ?? 0;
    if (!(min <= value && value <= max)) return false;
  }
  return any;
}

function formulaPassed(row: Row, index: number): boolean {
  const formula = asText(row.acceptanceFormula).trim();
  if (!formula)
    throw stockError(
      'ACCOUNTING_QI_FORMULA_MISSING',
      `Row ${index + 1}: the acceptance formula is required.`,
      `lines.readings.${index}.acceptanceFormula`,
      { row: index + 1 },
    );
  const scope: Record<string, number | string> = {};
  if (!isTrue(row.numeric)) scope.reading_value = asText(row.readingValue);
  else {
    for (let i = 1; i <= 10; i += 1) scope[`reading_${i}`] = blank(row[`reading${i}`]) ? 0 : (parseReading(row[`reading${i}`]) ?? 0);
    scope.mean = mean(row);
  }
  try {
    return evaluateFormula(formula, scope);
  } catch (error) {
    if (!(error instanceof FormulaError)) throw error;
    throw stockError(
      'ACCOUNTING_QI_FORMULA_BAD',
      error.kind === 'name'
        ? `Row ${index + 1}: ${error.message} is not a reading name.`
        : `Row ${index + 1}: the acceptance formula is not correct.`,
      `lines.readings.${index}.acceptanceFormula`,
      { row: index + 1, name: error.kind === 'name' ? error.message : null },
    );
  }
}

/** The status of one reading row: a row judged by hand keeps its own. */
export function judgeReading(row: Row, index: number): 'Accepted' | 'Rejected' | null {
  if (isTrue(row.manualInspection)) return (row.status as 'Accepted' | 'Rejected' | null | undefined) ?? null;
  assertReadingFormat(row, index);
  let passed: boolean;
  if (isTrue(row.formulaBasedCriteria)) passed = formulaPassed(row, index);
  else if (!isTrue(row.numeric)) passed = asText(row.readingValue) === asText(row.value);
  else passed = minMaxPassed(row);
  return passed ? 'Accepted' : 'Rejected';
}

/** Judges every row in place and answers the status of the whole: `Rejected` when one row is, else `Accepted`. */
export function judgeReadings(rows: Row[]): 'Accepted' | 'Rejected' {
  let result: 'Accepted' | 'Rejected' = 'Accepted';
  rows.forEach((row, index) => {
    row.status = judgeReading(row, index);
    if (row.status === 'Rejected') result = 'Rejected';
  });
  return result;
}
