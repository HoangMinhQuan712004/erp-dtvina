import type { ServerCondition } from '#components/data-table';

export const ACTIVE = 'active';

/**
 * A list shows records in use until the person filters on "Trạng thái": that condition's choices ("true", "false") are
 * turned into the yes/no the endpoint takes, and choosing both asks for everything.
 */
export function activeConditions(
  conditions: readonly ServerCondition[],
): ServerCondition[] {
  const others = conditions.filter((condition) => condition.field !== ACTIVE);
  const chosen = conditions.filter((condition) => condition.field === ACTIVE);
  if (!chosen.length)
    return [...others, { field: ACTIVE, op: 'eq', value: true }];
  const values = new Set(
    chosen.flatMap((condition) =>
      typeof condition.value === 'object' ? [...condition.value] : [],
    ),
  );
  if (values.size !== 1) return others;
  return [...others, { field: ACTIVE, op: 'eq', value: values.has('true') }];
}
