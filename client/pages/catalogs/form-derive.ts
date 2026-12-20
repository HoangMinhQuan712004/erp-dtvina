import type { CatalogConfig } from './config.js';
import type { CatalogDraft } from './form-model.js';

/**
 * What one field's change does to the rest of the form beyond the rules of `config.ts`: ERPNext's client scripts of the
 * catalogs that have them (`accounting_dimension.js`, `accounting_dimension_filter.js`). A pure function of the new draft.
 */
export function afterSet(
  config: CatalogConfig,
  draft: CatalogDraft,
  name: string,
  context: {
    /** A new record (a saved one keeps its name). */
    readonly creating: boolean;
    /** The chosen catalog's name, when the field is a source field. */
    readonly title?: string;
  },
): CatalogDraft {
  // `document_type` of an accounting dimension: the dimension is called after the catalog until the person names it
  // otherwise (`frm.set_value("label", frm.doc.document_type)`).
  if (
    config.key === 'accountingDimension' &&
    name === 'documentType' &&
    context.creating &&
    context.title
  )
    return { ...draft, values: { ...draft.values, name: context.title } };
  // The hour rate of a workstation is the sum of its parts while it has one (workstation.py `set_hour_rate`).
  if (
    config.key === 'workstation' &&
    [
      'hourRateLabour',
      'hourRateElectricity',
      'hourRateRent',
      'hourRateConsumable',
    ].includes(name)
  ) {
    const sum = [
      'hourRateLabour',
      'hourRateElectricity',
      'hourRateRent',
      'hourRateConsumable',
    ].reduce((total, key) => total + (Number(draft.values[key]) || 0), 0);
    if (sum > 0)
      return { ...draft, values: { ...draft.values, hourRate: String(sum) } };
  }
  if (config.key === 'accountingDimensionFilter') {
    // Another dimension: the values of the old one mean nothing (`accounting_dimension` clears the table).
    if (name === 'accountingDimension')
      return { ...draft, lines: { ...draft.lines, dimensions: [] } };
    // No restriction on values: "restrict" with no value, so nothing is restricted (`apply_restriction_on_values`).
    if (name === 'applyRestrictionOnValues' && draft.values[name] !== 'true')
      return {
        ...draft,
        values: { ...draft.values, allowOrRestrict: 'restrict' },
        lines: { ...draft.lines, dimensions: [] },
      };
  }
  return draft;
}
