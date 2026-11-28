import type { CatalogDraft } from '../../catalogs/form-model.js';

/** Figures the engine works out after every edit: a change in them alone is not something the person did. */
const DERIVED = new Set([
  'total',
  'netTotal',
  'baseTotal',
  'baseNetTotal',
  'grandTotal',
  'baseGrandTotal',
  'roundedTotal',
  'baseRoundedTotal',
  'roundingAdjustment',
  'baseRoundingAdjustment',
  'outstandingAmount',
  'totalQty',
  'totalNetWeight',
  'totalTaxesAndCharges',
  'baseTotalTaxesAndCharges',
  'taxesAndChargesAdded',
  'taxesAndChargesDeducted',
  'totalAdvance',
  'inWords',
  'baseInWords',
  'discountAmountBase',
]);

const LINE_DERIVED = new Set([
  'amount',
  'baseAmount',
  'netRate',
  'netAmount',
  'baseNetAmount',
  'baseRate',
  'stockQty',
  'taxAmount',
  'total',
  'baseTaxAmount',
  'baseTotal',
  'taxAmountAfterDiscountAmount',
  'distributedDiscountAmount',
  'outstanding',
  'paymentAmount',
  'discountedAmount',
]);

const plainOf = (values: Readonly<Record<string, string>>): string =>
  JSON.stringify(
    Object.entries(values)
      .filter(([name]) => !LINE_DERIVED.has(name))
      .sort(([a], [b]) => a.localeCompare(b)),
  );

/** How many cells differ between two drafts: a changed value is one, a changed line is one per row that moved. */
export function editedCells(base: CatalogDraft, draft: CatalogDraft): number {
  let count = 0;
  for (const name of new Set([
    ...Object.keys(base.values),
    ...Object.keys(draft.values),
  ]))
    if (
      !DERIVED.has(name) &&
      (base.values[name] ?? '') !== (draft.values[name] ?? '')
    )
      count += 1;
  for (const key of new Set([
    ...Object.keys(base.lines),
    ...Object.keys(draft.lines),
  ])) {
    const before = base.lines[key] ?? [];
    const after = draft.lines[key] ?? [];
    const kept = new Map(before.map((row) => [row.key, row] as const));
    for (const row of after) {
      const was = kept.get(row.key);
      if (!was || plainOf(was.values) !== plainOf(row.values)) count += 1;
    }
    count += before.filter(
      (row) => !after.some((item) => item.key === row.key),
    ).length;
  }
  return count;
}
