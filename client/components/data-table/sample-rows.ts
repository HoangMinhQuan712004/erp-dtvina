/**
 * The rows a long table is measured on before the rest are drawn: the first ones, and for every field of the records (and
 * every column's value) the row with the widest text there, and one row of each of its few short words (a state, a
 * yes or no). Worked out from the values alone, never from the page. What this misses is found once every row is drawn:
 * a cut cell or a column that was empty asks for the widths again, on all rows.
 */

/** Past this many different words a field is free text: only its widest counts. */
const FEW_WORDS = 8;
const SHORT_WORD = 24;

let context: CanvasRenderingContext2D | null | undefined;

function widthOf(text: string): number {
  if (context === undefined) {
    context =
      typeof document === 'undefined'
        ? null
        : document.createElement('canvas').getContext('2d');
    if (context)
      context.font = `14px ${getComputedStyle(document.body).fontFamily}`;
  }
  return context ? context.measureText(text).width : text.length;
}

export function sampleRows<
  T extends { readonly original: unknown; getValue(id: string): unknown },
>(
  rows: readonly T[],
  columnIds: readonly string[],
  first: number,
): ReadonlySet<number> {
  const picked = new Set<number>();
  for (let at = 0; at < Math.min(first, rows.length); at += 1) picked.add(at);
  const widest = new Map<string, { width: number; at: number }>();
  const words = new Map<string, Map<string, number>>();
  const take = (field: string, value: unknown, at: number, depth: number) => {
    if (value === null || value === undefined || value === '') return;
    if (Array.isArray(value)) {
      // A list shows as chips side by side: the longest list and its widest entry.
      take(
        `${field}[]`,
        value
          .map((item) =>
            typeof item === 'object' ? JSON.stringify(item) : String(item),
          )
          .join(' '),
        at,
        depth,
      );
      return;
    }
    if (typeof value === 'object') {
      if (depth > 0)
        for (const [key, part] of Object.entries(value))
          take(`${field}.${key}`, part, at, depth - 1);
      return;
    }
    if (
      typeof value !== 'string' &&
      typeof value !== 'number' &&
      typeof value !== 'boolean'
    )
      return;
    const text =
      typeof value === 'number'
        ? Math.round(value).toLocaleString('vi-VN')
        : String(value);
    const width = widthOf(text);
    const best = widest.get(field);
    if (!best || width > best.width) widest.set(field, { width, at });
    if (typeof value !== 'number' && text.length <= SHORT_WORD) {
      let seen = words.get(field);
      if (!seen) words.set(field, (seen = new Map<string, number>()));
      if (seen.size <= FEW_WORDS && !seen.has(text)) seen.set(text, at);
    }
  };
  for (let at = 0; at < rows.length; at += 1) {
    const row = rows[at];
    take('', row.original, at, 3);
    for (const id of columnIds) {
      let value: unknown;
      try {
        value = row.getValue(id);
      } catch {
        value = undefined;
      }
      take(`#${id}`, value, at, 1);
    }
  }
  for (const { at } of widest.values()) picked.add(at);
  for (const seen of words.values())
    if (seen.size <= FEW_WORDS) for (const at of seen.values()) picked.add(at);
  return picked;
}
