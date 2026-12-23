import type { LineMarks } from '../document-form/line-marks.js';
import type { DocumentRoad } from './road-model.js';

/** A column is named after its field, except these. */
const COLUMNS: Readonly<Record<string, string>> = {
  discountPercentage: 'discount',
  itemTaxTemplate: 'tax',
};

const words = (value: unknown): string =>
  typeof value === 'string' || typeof value === 'number' ? String(value) : '';

/** The marks of the newest round: changed since it was returned while it runs, to fix while it is returned. */
export function lineMarks(
  road: DocumentRoad | undefined,
  locale: string,
): LineMarks | null {
  const round = road?.rounds[0];
  const changed = new Map<
    string,
    Map<string, { text: string | null; derived: boolean }>
  >();
  if (round?.status === 'running')
    for (const line of round.changes?.lines ?? []) {
      if (line.table !== 'items' || line.kind !== 'changed') continue;
      const cells = new Map<
        string,
        { text: string | null; derived: boolean }
      >();
      for (const { field, from } of line.fields) {
        const raw = words(from);
        // A link holds an id: it says that it changed, not what it was.
        const id = /^[0-9a-f]{8}-[0-9a-f]{4}-|^default-/u.test(raw);
        const text =
          id || raw === ''
            ? null
            : /^-?\d+(\.\d+)?$/u.test(raw)
              ? Number(raw).toLocaleString(locale)
              : raw;
        cells.set(COLUMNS[field] ?? field, {
          text,
          derived: /amount$/iu.test(field),
        });
      }
      changed.set(line.lineId, cells);
    }
  const returned = new Set(
    round?.status === 'returned' ? (round.returned?.lineIds ?? []) : [],
  );
  return changed.size || returned.size ? { changed, returned } : null;
}
