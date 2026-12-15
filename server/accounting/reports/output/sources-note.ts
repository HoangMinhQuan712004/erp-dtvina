import type { NoteView } from '../../notes/note-service.js';
import type { OutColumn, OutForm, OutRow, OutSource } from './model.js';
import { dayText } from './model.js';
import type { Translate } from './sources-books.js';

/** A line of the sheet: the name, then one cell for each column of its table. */
const cellsOf = (
  name: string,
  values: readonly (string | number | null)[],
): Record<string, string | number | null> => {
  const cells: Record<string, string | number | null> = { name };
  values.forEach((value, at) => {
    cells[`c${at}`] = value;
  });
  return cells;
};

/**
 * The Excel (and CSV, PDF) of a Thuyết minh Báo cáo tài chính (B09): one table of the whole note, in the order of the form. A
 * heading is a bold line, a table is its title, a line of column names (as the circular names them) and its lines with the
 * figures as numbers; a part the person wrote is a line of its text under its heading.
 *
 * The note is read with `NoteService.view`, so the figures are the screen's and the print's, never recomputed here.
 */
export function noteSource(
  view: NoteView,
  title: string,
  t: Translate,
  /** The form of the circular (Mẫu số, issuing line, signatures); the common frame when none. */
  form?: OutForm,
): OutSource {
  const width = Math.max(
    1,
    ...view.tables.map((table) => table.columns.length),
  );
  const columns: OutColumn[] = [
    {
      key: 'name',
      label: t('accountingReports.rows.noteItem'),
      type: 'text',
      width: 60,
      tree: true,
    },
    ...Array.from({ length: width }, (_, at): OutColumn => ({
      key: `c${at}`,
      label: String(at + 1),
      type: 'money',
    })),
  ];
  const tables = new Map(view.tables.map((table) => [table.id, table]));

  /** The headings over groups of columns, each at the first column of its group. */
  const groupLine = (
    table: NoteView['tables'][number],
  ): readonly (string | null)[] =>
    table.columns.map(
      (_, at) =>
        table.columnGroups?.find((group) => group.columns[0] === at)?.label ??
        null,
    );

  async function* rows(): AsyncIterable<OutRow> {
    let headed = '';
    for (const item of view.rows) {
      const { row } = item;
      switch (row.type) {
        case 'section':
        case 'tableTitle':
        case 'tableGroup':
          yield {
            cells: { name: item.name ?? row.name ?? '' },
            kind: 'group',
            indent: row.type === 'section' ? 0 : 1,
          };
          break;
        // A part or a line of text: its words in the circular, then what the person wrote under it.
        case 'part':
        case 'text':
        case 'tableLabel': {
          const written = view.texts[String(row.order)];
          yield {
            cells: { name: row.name ?? row.number ?? '' },
            kind: row.type === 'text' ? 'row' : 'group',
            indent: 1,
          };
          if (written)
            yield { cells: { name: written }, kind: 'row', indent: 2 };
          break;
        }
        case 'tableRow':
        case 'tableTotal': {
          const table = row.table ? tables.get(row.table) : undefined;
          // The names of the columns come once, above the first line of the table.
          if (table && headed !== table.id) {
            headed = table.id;
            if (table.columnGroups)
              yield {
                cells: cellsOf('', groupLine(table)),
                kind: 'group',
                indent: 1,
              };
            yield {
              cells: cellsOf(table.firstColumn ?? '', table.columns),
              kind: 'group',
              indent: 1,
            };
          }
          yield {
            cells: cellsOf(
              item.name ?? row.name ?? '',
              item.cells.map((cell) => cell.text ?? cell.value),
            ),
            kind: row.type === 'tableTotal' ? 'total' : 'row',
            indent: 2,
          };
          break;
        }
      }
    }
  }

  return {
    title,
    tree: true,
    ...(form ? { form } : {}),
    columns,
    rows,
    period: `${dayText(view.note.start)} - ${dayText(view.note.end)}`,
  };
}
