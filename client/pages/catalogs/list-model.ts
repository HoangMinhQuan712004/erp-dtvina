import type { ServerCondition } from '#components/data-table';

export const ACTIVE = 'active';

/**
 * A list shows records in use until the "Ngừng dùng" chip is on or the person filters on "Trạng thái": that condition's
 * choices ("true", "false") are turned into the yes/no the endpoint takes, and choosing both asks for everything. With
 * the chip on and no condition on "Trạng thái", the list asks for everything too (R4 job 3).
 */
export function activeConditions(
  conditions: readonly ServerCondition[],
  inactiveShown = false,
): ServerCondition[] {
  const others = conditions.filter((condition) => condition.field !== ACTIVE);
  const chosen = conditions.filter((condition) => condition.field === ACTIVE);
  if (!chosen.length)
    return inactiveShown
      ? others
      : [...others, { field: ACTIVE, op: 'eq', value: true }];
  const values = new Set(
    chosen.flatMap((condition) =>
      typeof condition.value === 'object' ? [...condition.value] : [],
    ),
  );
  if (values.size !== 1) return others;
  return [...others, { field: ACTIVE, op: 'eq', value: values.has('true') }];
}

/**
 * What a record's "Trạng thái" says and in which colour (docs/design/catalogs.md, "Đợt 2"). The third state, a customer
 * whose transactions are locked, takes the `warning` tone; a record that is both turned off and on hold shows "inactive". These are the catalog's own states and take the semantic tones, not the bright palette of a
 * document's statuses (table.md, item 4), which would need a new colour for each.
 */
export const STATE_TONES = {
  active: 'success',
  // A customer whose transactions are locked (`onHold`); a record turned off shows "inactive" instead.
  onHold: 'warning',
  inactive: 'neutral',
} as const;
export type CatalogState = keyof typeof STATE_TONES;

export function stateOf(
  record: Readonly<Record<string, unknown>>,
): CatalogState {
  if (record.active === false) return 'inactive';
  return record.onHold === true ? 'onHold' : 'active';
}
