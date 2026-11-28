import { amountOf } from './calc.js';
import type { Outstanding } from './calc.js';
import type { CatalogDraft, LineDraft } from '../../catalogs/form-model.js';
import { HEAD_PLACES } from './placement.js';

/** A row's allocation over what its document owed: the limit, or `undefined` when it is fine (a return takes what it owes). */
export function overAllocated(row: LineDraft): number | undefined {
  const owed = amountOf(row.values.outstandingAmount);
  const taken = amountOf(row.values.allocatedAmount);
  return owed > 0 && taken > owed ? owed : undefined;
}

/** How long the filter waits after the last key before it reads again. */
export const FILTER_DELAY_MS = 300;

/**
 * Which documents are ticked when a list arrives: with an amount typed and "Tự chia" on, the oldest due first until they
 * owe at least that much (so the amount can be spread over exactly those); otherwise none.
 */
export function preselected(
  documents: readonly Outstanding[],
  amount: number,
  spread: boolean,
): ReadonlySet<string> {
  if (!spread || amount <= 0) return new Set();
  const order = [...documents].sort((a, b) =>
    (a.dueDate ?? '9999').localeCompare(b.dueDate ?? '9999'),
  );
  const chosen = new Set<string>();
  let covered = 0;
  for (const document of order) {
    if (covered >= amount) break;
    chosen.add(document.id);
    if (document.outstanding > 0) covered += document.outstanding;
  }
  return chosen;
}

/** What the engine or the server works out: never counted as a cell the person edited. */
const DERIVED = new Set<string>([
  ...HEAD_PLACES.system,
  'partyName',
  'paidFromAccountType',
  'paidToAccountType',
  'totalAllocatedAmount',
  'unallocatedAmount',
  'differenceAmount',
  'totalTaxesAndCharges',
  'paidAmountAfterTax',
  'receivedAmountAfterTax',
  'inWords',
  'bank',
  'bankAccountNo',
]);

/** How many cells differ between two drafts: a changed value is one, a changed line table is one per row that moved. */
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
      if (!was) count += 1;
      else if (JSON.stringify(was.values) !== JSON.stringify(row.values))
        count += 1;
    }
    count += before.filter(
      (row) => !after.some((item) => item.key === row.key),
    ).length;
  }
  return count;
}
