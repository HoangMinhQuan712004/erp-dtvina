import type { FilterCondition, ServerCondition } from '#components/data-table';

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

/** The ways to order a catalog's list, in the order the choice lists them; the first is the server's own default. */
export const SORT_PRESETS = [
  { key: 'created', id: 'createdAt', desc: true },
  { key: 'updated', id: 'updatedAt', desc: true },
  { key: 'name', id: 'name', desc: false },
  { key: 'code', id: 'code', desc: false },
] as const;
export type SortPresetKey = (typeof SORT_PRESETS)[number]['key'];

/**
 * The preset the list's sort stands for: no sort is the server's newest first, and a sort picked from a column that is
 * none of the presets matches none ('').
 */
export function presetOf(
  sorting: readonly { readonly id: string; readonly desc: boolean }[],
): SortPresetKey | '' {
  if (!sorting.length) return SORT_PRESETS[0].key;
  if (sorting.length > 1) return '';
  const [only] = sorting;
  return (
    SORT_PRESETS.find(
      (preset) => preset.id === only.id && preset.desc === only.desc,
    )?.key ?? ''
  );
}

/** What a quick filter box stands for in the list's conditions on one field. */
export type QuickChoice =
  | { readonly kind: 'none' }
  | { readonly kind: 'one'; readonly id: string }
  /** The Filter popover made a condition the box cannot show as one record: several records, or "is none of". */
  | { readonly kind: 'other'; readonly count: number };

export function quickChoice(
  conditions: readonly FilterCondition[],
  field: string,
): QuickChoice {
  const mine = conditions.filter((condition) => condition.field === field);
  if (!mine.length) return { kind: 'none' };
  const first = mine[0];
  const values: readonly string[] = Array.isArray(first?.value)
    ? first.value
    : [];
  if (mine.length === 1 && first?.op === 'in' && values.length === 1)
    return { kind: 'one', id: values[0] ?? '' };
  return { kind: 'other', count: Math.max(values.length, mine.length) };
}

/** The conditions with the field's replaced by "is this record" (or removed for null): the box and the chips agree. */
export function withQuickChoice(
  conditions: readonly FilterCondition[],
  field: string,
  id: string | null,
): FilterCondition[] {
  const others = conditions.filter((condition) => condition.field !== field);
  return id === null ? others : [...others, { field, op: 'in', value: [id] }];
}
