/**
 * Which materials of an issue draft this person has ticked as picked (#308). A draft keeps every line; the ticks are
 * remembered on this machine, per person and paper, as the draft of a comment is: nothing is stored on the server, so
 * somebody else opening the draft starts with nothing ticked.
 */
type Row = { readonly values: Readonly<Record<string, string>> };

/** A line by its material and lot, numbered among its likes: the ids of the lines change when the paper is saved. */
function signatures(rows: readonly Row[]): string[] {
  const seen = new Map<string, number>();
  return rows.map((row) => {
    const base = `${row.values.itemId ?? ''}|${row.values.batchNo ?? ''}`;
    const at = seen.get(base) ?? 0;
    seen.set(base, at + 1);
    return `${base}#${at}`;
  });
}

export const tickedOf = (rows: readonly Row[]): string[] => {
  const all = signatures(rows);
  return all.filter((_, index) => rows[index].values.picked === '1');
};

/** The rows with `picked` set from the ticks kept. */
export function withTicks<T extends Row>(
  rows: readonly T[],
  ticks: readonly string[],
): T[] {
  const all = signatures(rows);
  return rows.map((row, index) => ({
    ...row,
    values: {
      ...row.values,
      picked: ticks.includes(all[index]) ? '1' : '',
    },
  }));
}

const keyOf = (userId: string, paperId: string): string =>
  `erp2.paperTicks.${userId}.${paperId}`;

export function readTicks(userId: string, paperId: string): string[] {
  try {
    const found = JSON.parse(
      localStorage.getItem(keyOf(userId, paperId)) ?? '[]',
    ) as unknown;
    return Array.isArray(found) ? (found as string[]) : [];
  } catch {
    return [];
  }
}

export function writeTicks(
  userId: string,
  paperId: string,
  ticks: readonly string[],
): void {
  try {
    const key = keyOf(userId, paperId);
    if (ticks.length) localStorage.setItem(key, JSON.stringify(ticks));
    else localStorage.removeItem(key);
  } catch {
    // A full or blocked storage keeps no ticks: the person ticks again.
  }
}
