import type { CatalogDraft } from '../../catalogs/form-model.js';

const MAX_SAMPLES = 10;


/** What the server works out and the person does not type: it never counts as an edit. */
const DERIVED_HEAD = new Set(['referenceNumber', 'itemName', 'description']);
const DERIVED_LINE = new Set(['specification', 'parameterGroup', 'numeric', 'formulaBasedCriteria', 'minValue', 'maxValue', 'acceptanceFormula', 'value']);

/** The cells a person changed since the form was read: the head's own and each reading box that differs. */
export function editedCells(base: CatalogDraft, draft: CatalogDraft): number {
  let count = 0;
  for (const name of new Set([...Object.keys(base.values), ...Object.keys(draft.values)]))
    if (!DERIVED_HEAD.has(name) && (base.values[name] ?? '') !== (draft.values[name] ?? ''))
      count += 1;
  const before = new Map((base.lines.readings ?? []).map((row) => [row.key, row] as const));
  for (const row of draft.lines.readings ?? []) {
    const was = before.get(row.key);
    for (const name of new Set([...Object.keys(row.values), ...Object.keys(was?.values ?? {})]))
      if (!DERIVED_LINE.has(name) && (row.values[name] ?? '') !== (was?.values[name] ?? '')) count += 1;
  }
  return count;
}

export const numberOf = (value: string | undefined): number | null => {
  if (value === undefined || value.trim() === '') return null;
  const parsed = Number(value.replace(',', '.'));
  return Number.isFinite(parsed) ? parsed : null;
};

/** How many reading boxes a row shows: the sample size, one at least and ten at most (the table has ten columns of readings). */
export const sampleColumns = (sampleSize: string | undefined): number =>
  Math.min(MAX_SAMPLES, Math.max(1, Math.ceil(numberOf(sampleSize) ?? 1)));

/** The standard of a parameter as one short text: a range, a word or the formula. */
export function standardText(
  values: Readonly<Record<string, string>>,
  t: (key: string, options?: Record<string, unknown>) => string,
): string {
  if (values.manualInspection === 'true') return t('stockQuality.reading.byHand');
  if (values.formulaBasedCriteria === 'true')
    return values.acceptanceFormula ?? '';
  if (values.numeric === 'false') return values.value ?? '';
  const min = values.minValue ?? '';
  const max = values.maxValue ?? '';
  if (min !== '' && max !== '') return `${min} - ${max}`;
  if (min !== '') return t('stockQuality.reading.atLeast', { value: min });
  if (max !== '') return t('stockQuality.reading.atMost', { value: max });
  return '';
}

/** A typed number outside its range is shown red before the server judges it; a formula or a word is left to the server. */
export const outOfRange = (
  values: Readonly<Record<string, string>>,
  reading: string,
): boolean => {
  if (values.numeric === 'false' || values.formulaBasedCriteria === 'true')
    return false;
  const typed = numberOf(reading);
  if (typed === null) return false;
  const min = numberOf(values.minValue);
  const max = numberOf(values.maxValue);
  return (min !== null && typed < min) || (max !== null && typed > max);
};

