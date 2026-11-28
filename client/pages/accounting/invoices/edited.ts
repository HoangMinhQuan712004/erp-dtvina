import type { CatalogDraft, LineDraft } from '../../catalogs/form-model.js';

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

/**
 * What a work step of the form brought in (a customer's territory, an item's price) is not something the person typed: the
 * cells it moved from `before` to `after` move the same way in the baseline the edited count is made against. A new form
 * says "Chưa lưu" until the person types, never "Đã sửa 11 ô" for the party's own details.
 */
export function rebase(
  base: CatalogDraft,
  before: CatalogDraft,
  after: CatalogDraft,
): CatalogDraft {
  const values: Record<string, string> = { ...base.values };
  for (const name of new Set([
    ...Object.keys(before.values),
    ...Object.keys(after.values),
  ]))
    if ((before.values[name] ?? '') !== (after.values[name] ?? ''))
      values[name] = after.values[name] ?? '';
  const lines: Record<string, readonly LineDraft[]> = { ...base.lines };
  for (const key of new Set([
    ...Object.keys(before.lines),
    ...Object.keys(after.lines),
  ])) {
    const was = new Map((before.lines[key] ?? []).map((r) => [r.key, r]));
    const now = new Map((after.lines[key] ?? []).map((r) => [r.key, r]));
    let rows = [...(base.lines[key] ?? [])];
    // A row the step dropped leaves the baseline too.
    rows = rows.filter((r) => !(was.has(r.key) && !now.has(r.key)));
    for (const [rowKey, row] of now) {
      const old = was.get(rowKey);
      if (old && JSON.stringify(old.values) === JSON.stringify(row.values))
        continue;
      const at = rows.findIndex((r) => r.key === rowKey);
      // A row the person added stays theirs (it is not in the baseline); one the step made joins it.
      if (at < 0) {
        if (!old) rows.push(row);
      } else {
        const merged: Record<string, string> = { ...rows[at].values };
        for (const name of Object.keys(row.values))
          if ((old?.values[name] ?? '') !== (row.values[name] ?? ''))
            merged[name] = row.values[name];
        rows[at] = { ...rows[at], values: merged };
      }
    }
    lines[key] = rows;
  }
  return { ...base, values, lines };
}

/**
 * Where the add form goes once it saved: the new invoice's page, over the same list view. "Lưu và duyệt" adds `approve=1`,
 * which the page reads once to start the approval through its usual questions (credit, posting).
 */
export function landingOf(
  listPath: string,
  id: string,
  search: string,
  approve: boolean,
): { readonly pathname: string; readonly search: string } {
  return {
    pathname: `${listPath}/${encodeURIComponent(id)}`,
    search: approve ? `${search ? `${search}&` : '?'}approve=1` : search,
  };
}
