/** What "Lọc" holds and which rows it keeps. */
export interface WorkFilterValue {
  readonly text: string;
  readonly kinds: readonly string[];
  readonly overdue: boolean;
}

export const NO_FILTER: WorkFilterValue = {
  text: '',
  kinds: [],
  overdue: false,
};

export const isFiltered = (value: WorkFilterValue): boolean =>
  Boolean(value.text.trim()) || value.kinds.length > 0 || value.overdue;

const fold = (text: string) =>
  text
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .replace(/đ/gu, 'd')
    .toLowerCase();

export function matches(
  filter: WorkFilterValue,
  row: {
    readonly text: string;
    readonly kind: string;
    readonly late: boolean;
  },
): boolean {
  if (filter.overdue && !row.late) return false;
  if (filter.kinds.length && !filter.kinds.includes(row.kind)) return false;
  const words = fold(filter.text).split(/\s+/u).filter(Boolean);
  const text = fold(row.text);
  return words.every((word) => text.includes(word));
}
