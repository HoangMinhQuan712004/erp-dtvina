import {
  runTemplate,
  type RunFilters,
  type TemplateRecord,
} from '../financial/engine.js';
import type { SourceRegistry } from '../financial/sources.js';
import type { TemplateRowSeed } from '../financial/template-types.js';
import { rowsOf, str, type ReportContext } from '../reports/shared.js';
import type { Cell, Layout, RowBody, RowSource } from './note-dsl.js';
import type { NoteForm, NoteRow } from './note-types.js';

/**
 * The figures of a Thuyết minh (B09) that the ledger gives (docs/design/accounting-fields/bctc-bo-sung.md 2.2): every auto cell of a form is
 * a hidden row of one of two report templates built here in memory, one of balances (`asAt`: the end of the year and its opening) and one
 * of movements (`period`: the year and the year before), run once each, so the number of statements does not grow with the lines of the
 * note. The totals and the typed figures are put together by {@link assemble}.
 */
export interface NoteYear {
  readonly id: string;
  readonly start: string;
  readonly end: string;
}

export interface AutoFigures {
  /** A figure for each cell of each line, by the key of the line (`order`, or `order/account number` of a line made for an account). */
  readonly values: ReadonlyMap<string, readonly (number | null)[]>;
  /** The lines made for accounts, by the `order` of the line that asked for them. */
  readonly dynamic: ReadonlyMap<
    number,
    readonly {
      readonly key: string;
      readonly number: string;
      readonly name: string;
    }[]
  >;
}

interface Slot {
  readonly key: string;
  readonly index: number;
  readonly layout: Layout;
  readonly column: 0 | 1;
  readonly ref: string;
}

const seed = (referenceCode: string, body: RowBody): TemplateRowSeed => ({
  referenceCode,
  displayName: '',
  indentationLevel: 0,
  dataSource: body.dataSource,
  ...(body.balanceType ? { balanceType: body.balanceType } : {}),
  boldText: false,
  italicText: false,
  hiddenCalculation: true,
  hideWhenEmpty: false,
  reverseSign: body.reverseSign,
  ...(body.calculationFormula
    ? { calculationFormula: body.calculationFormula }
    : {}),
});

export async function autoFigures(
  deps: {
    readonly ctx: ReportContext;
    readonly registry: SourceRegistry;
  },
  sources: Readonly<Record<number, RowSource>>,
  year: NoteYear,
): Promise<AutoFigures> {
  const rows: Record<Layout, TemplateRowSeed[]> = { asAt: [], period: [] };
  const made = new Map<string, string>();
  const slots: Slot[] = [];
  const dynamic = new Map<
    number,
    { key: string; number: string; name: string }[]
  >();
  const place = (key: string, cells: readonly Cell[]): void => {
    cells.forEach((cell, index) => {
      if (cell.kind !== 'auto') return;
      const signature = JSON.stringify([cell.layout, cell.body, cell.helpers]);
      let ref = made.get(signature);
      if (!ref) {
        ref = `c${made.size}`;
        made.set(signature, ref);
        const names = Object.keys(cell.helpers ?? {});
        for (const name of names)
          rows[cell.layout].push(seed(`${ref}_${name}`, cell.helpers![name]));
        const formula = cell.body.calculationFormula;
        rows[cell.layout].push(
          seed(ref, {
            ...cell.body,
            ...(cell.body.dataSource === 'calculatedAmount' && formula
              ? {
                  calculationFormula: names.reduce(
                    (text, name) =>
                      text.replace(
                        new RegExp(`\\b${name}\\b`, 'gu'),
                        `${ref}_${name}`,
                      ),
                    formula,
                  ),
                }
              : {}),
          }),
        );
      }
      slots.push({ key, index, layout: cell.layout, column: cell.column, ref });
    });
  };
  const accounts = (
    await rowsOf(
      deps.ctx.knex('accounts').select('account_number', 'name', 'is_group'),
    )
  ).map((row) => ({
    number: row.account_number ? str(row.account_number) : null,
    name: str(row.name),
    isGroup:
      row.is_group === true || row.is_group === 1 || row.is_group === '1',
  }));
  for (const [orderText, source] of Object.entries(sources)) {
    const order = Number(orderText);
    place(String(order), source.cells);
    const perAccount = source.perAccount;
    if (!perAccount) continue;
    const list: { key: string; number: string; name: string }[] = [];
    for (const account of accounts
      .filter(
        (a) =>
          a.number !== null &&
          !a.isGroup &&
          perAccount.accounts.some((n) => a.number!.startsWith(n)),
      )
      .sort((a, b) => a.number!.localeCompare(b.number!))) {
      const number = account.number!;
      const key = `${order}/${number}`;
      place(key, perAccount.cells(number));
      list.push({ key, number, name: account.name });
    }
    dynamic.set(order, list);
  }
  const results = new Map<Layout, Record<string, Record<string, number>>>();
  const columnKeys = new Map<Layout, string[]>();
  for (const layout of ['asAt', 'period'] as const) {
    if (!rows[layout].length) continue;
    const template: TemplateRecord = {
      id: `note:${layout}`,
      name: `Note ${layout}`,
      reportType: 'customFinancialStatement',
      columnLayout: layout,
      compareDefault: layout === 'asAt' ? 'openingOfYear' : 'priorYear',
      negativeStyle: 'minus',
      active: true,
      rows: rows[layout],
    };
    const filters: RunFilters =
      layout === 'asAt'
        ? { asAt: year.end, compareWith: 'openingOfYear' }
        : {
            filterBasedOn: 'fiscalYear',
            fromFiscalYear: year.id,
            toFiscalYear: year.id,
            periodicity: 'yearly',
            compareWith: 'priorYear',
          };
    const result = await runTemplate(deps.ctx, deps.registry, template, {
      ...filters,
      includeHidden: true,
    });
    results.set(layout, result.hidden ?? {});
    columnKeys.set(
      layout,
      result.columns.map((column) => column.key),
    );
  }
  const values = new Map<string, (number | null)[]>();
  const cellsOf = (key: string, count: number): (number | null)[] => {
    let list = values.get(key);
    if (!list) {
      list = Array.from({ length: count }, () => null);
      values.set(key, list);
    }
    return list;
  };
  const counts = new Map<string, number>();
  for (const slot of slots)
    counts.set(slot.key, Math.max(counts.get(slot.key) ?? 0, slot.index + 1));
  for (const slot of slots) {
    const column = columnKeys.get(slot.layout)?.[slot.column];
    const value = column
      ? results.get(slot.layout)?.[slot.ref]?.[column]
      : undefined;
    cellsOf(slot.key, counts.get(slot.key)!)[slot.index] = value ?? 0;
  }
  // A line made for an account is kept when one of its figures is not nil.
  for (const [order, list] of dynamic)
    dynamic.set(
      order,
      list.filter((line) =>
        (values.get(line.key) ?? []).some((v) => v !== null && v !== 0),
      ),
    );
  return { values, dynamic };
}

/** What a cell of the finished note is: a figure from the ledger, a typed one, or a sum. */
export interface GridCell {
  readonly value: number | null;
  readonly source: 'auto' | 'manual' | 'total';
  /** The words of a cell of a text column (`NoteTable.textColumns`). */
  readonly text?: string;
}
export interface GridRow {
  /** `order`, or `order/account number` for a line made for an account. */
  readonly key: string;
  readonly row: NoteRow;
  /** The name of a line made for an account (the account's name) or typed by the person who writes the note. */
  readonly name: string | null;
  readonly cells: readonly GridCell[];
}

/** The typed figures: `<row key>:<column index>` to the amount. */
export type Typed = ReadonlyMap<string, number>;
/**
 * The words the person typed: `<row key>` to the name of a line the circular leaves to them, `<row key>:<column index>` to the
 * content of a cell of a text column.
 */
export type TypedNames = ReadonlyMap<string, string>;

/**
 * Puts the figures of a note together in the order of the form: the lines of the ledger, the typed lines, and each Cộng as the sum of the lines of
 * its table since the Cộng before it (a line the source marks `outOfTotal` is left out), unless the Cộng has a reading of its own in `sources`.
 */
export function assemble(
  form: NoteForm,
  sources: Readonly<Record<number, RowSource>>,
  auto: AutoFigures,
  typed: Typed,
  names: TypedNames = new Map(),
): GridRow[] {
  const widths = new Map(form.tables.map((t) => [t.id, t.columns.length]));
  const worded = new Map(
    form.tables.map((t) => [t.id, new Set(t.textColumns ?? [])]),
  );
  const out: GridRow[] = [];
  const sums = new Map<string, (number | null)[]>();
  const cellsFor = (
    key: string,
    source: RowSource | undefined,
    count: number,
  ): GridCell[] => {
    const read = auto.values.get(key);
    return Array.from({ length: count }, (_, index): GridCell => {
      const cell = source?.cells[index];
      if (cell?.kind === 'auto')
        return { value: read?.[index] ?? 0, source: 'auto' };
      const value = typed.get(`${key}:${index}`);
      const text = names.get(`${key}:${index}`);
      return {
        value: value ?? null,
        source: 'manual',
        ...(text ? { text } : {}),
      };
    });
  };
  for (const row of form.rows) {
    if (row.type === 'tableRow') {
      const source = sources[row.order];
      const count = row.cols || (row.table ? widths.get(row.table)! : 0);
      const lines = source?.perAccount
        ? (auto.dynamic.get(row.order) ?? []).map((line) => ({
            key: line.key,
            name: line.name,
            cells: cellsFor(
              line.key,
              { cells: source.perAccount!.cells(line.number) },
              count,
            ),
          }))
        : [
            {
              key: String(row.order),
              name: source?.typedName
                ? (names.get(String(row.order)) ?? null)
                : null,
              cells: cellsFor(String(row.order), source, count),
            },
          ];
      for (const line of lines) {
        out.push({ key: line.key, row, name: line.name, cells: line.cells });
        if (!source?.outOfTotal && row.table) {
          const sum =
            sums.get(row.table) ??
            Array.from({ length: widths.get(row.table)! }, () => null);
          line.cells.forEach((cell, index) => {
            if (cell.value !== null)
              sum[index] = (sum[index] ?? 0) + cell.value;
          });
          sums.set(row.table, sum);
        }
      }
    } else if (row.type === 'tableTotal' && row.table) {
      const source = sources[row.order];
      const count = widths.get(row.table)!;
      // A table may have two parts, each with its own Cộng: the next one starts again.
      const sum = sums.get(row.table);
      sums.delete(row.table);
      if (source) {
        out.push({
          key: String(row.order),
          row,
          name: null,
          cells: cellsFor(String(row.order), source, count).map((cell) => ({
            ...cell,
            source: 'total',
          })),
        });
      } else {
        out.push({
          key: String(row.order),
          row,
          name: null,
          cells: Array.from({ length: count }, (_, index) => ({
            // Words are not added up.
            value: worded.get(row.table!)?.has(index)
              ? null
              : (sum?.[index] ?? 0),
            source: 'total',
          })),
        });
      }
    } else {
      out.push({ key: String(row.order), row, name: null, cells: [] });
    }
  }
  return out;
}
