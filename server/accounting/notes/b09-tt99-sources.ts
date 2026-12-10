import { manualRow, type RowSource } from './note-dsl.js';
import type { NoteFormKey } from './note-types.js';
import { TT99_NOTE_FORMS } from './tt99-note-forms.js';

/**
 * Where each figure of B09-DN and B09-DNKLT (Circular 99, Phụ lục IV) comes from. The key is the `order` of the row on the form
 * (`tt99-note-forms.ts`); a Cộng is the sum of its table, never listed here. A line with no entry in `read` is typed.
 */
const TYPED =
  'Chưa đọc từ sổ: the person who writes the note types the figure.';

/** A line the circular leaves to the company to name ("- ...", "…"). */
const unnamed = (name: string): boolean => /^[-+\s.…]*$/u.test(name);
/** A "Trong đó" line is part of the line above it, so it stays out of the Cộng. */
const partOfAbove = (name: string): boolean => /^[-+\s]*Trong đó/iu.test(name);

function sourcesOf(
  key: NoteFormKey,
  read: Readonly<Record<number, RowSource>>,
): Readonly<Record<number, RowSource>> {
  const form = TT99_NOTE_FORMS.find((item) => item.key === key)!;
  return Object.fromEntries(
    form.rows
      .filter((row) => row.type === 'tableRow')
      .map((row) => {
        const name = row.name ?? '';
        return [
          row.order,
          read[row.order] ??
            manualRow(TYPED, row.cols, {
              ...(unnamed(name) ? { typedName: true } : {}),
              ...(partOfAbove(name) ? { outOfTotal: true } : {}),
            }),
        ];
      }),
  );
}

export const B09_DN_SOURCES = sourcesOf('b09dn', {});
export const B09_DNKLT_SOURCES = sourcesOf('b09dnklt', {});
