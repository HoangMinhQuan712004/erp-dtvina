import type { CatalogDraft, LineDraft } from '../../catalogs/form-model.js';
import { DERIVED_HEAD, DERIVED_LINE } from './placement.js';

/**
 * "Đã sửa N ô" of a journal entry: the cells a person typed. What the screen works out (the totals, the title, the remark made
 * up for the entry, what an account gives its line) is not an edit, and a saved line holds the unused side as 0 where a new line
 * holds it empty, so the two sides are compared as figures.
 */
const plainOf = (values: Readonly<Record<string, string>>): string =>
  JSON.stringify(
    Object.entries(values)
      .filter(([name]) => !DERIVED_LINE.has(name))
      .map(([name, value]) =>
        name === 'debitInAccountCurrency' || name === 'creditInAccountCurrency'
          ? ([
              name,
              Number(value || 0) === 0 ? '' : String(Number(value)),
            ] as const)
          : ([name, value] as const),
      )
      .filter(([, value]) => value !== '')
      .sort(([a], [b]) => a.localeCompare(b)),
  );

export function editedCells(base: CatalogDraft, draft: CatalogDraft): number {
  let count = 0;
  for (const name of new Set([
    ...Object.keys(base.values),
    ...Object.keys(draft.values),
  ]))
    if (
      !DERIVED_HEAD.has(name) &&
      (base.values[name] ?? '') !== (draft.values[name] ?? '')
    )
      count += 1;
  const before: readonly LineDraft[] = base.lines.accounts ?? [];
  const after: readonly LineDraft[] = draft.lines.accounts ?? [];
  const kept = new Map(before.map((row) => [row.key, row] as const));
  for (const row of after) {
    const was = kept.get(row.key);
    if (!was || plainOf(was.values) !== plainOf(row.values)) count += 1;
  }
  count += before.filter(
    (row) => !after.some((item) => item.key === row.key),
  ).length;
  return count;
}
