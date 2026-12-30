/**
 * The sheet "Ghi sản lượng" of a work order: what each operation has done and still has to, what may be written there now, and
 * when. The server counts it all again (`server/project/dtvina/output/write.ts`).
 */
import { textOf } from '../../../pages/catalogs/form-model.js';
import { stepsOfRows } from '../../../pages/manufacturing/flow/model.js';
import { progressOf } from '../../../pages/manufacturing/job-card/progress.js';
import { numberOf } from '../../../pages/purchasing/model.js';

export type Row = Readonly<Record<string, unknown>>;

export interface Operation {
  readonly id: string;
  readonly operationId: string;
  readonly workstationId: string;
  /** The finished good, of an order of several. */
  readonly product: string;
  readonly uomId: string;
  readonly done: number;
  /** Lost there: it was handled, and is not handed on. */
  readonly lost: number;
  readonly total: number;
  readonly left: number;
  /** Standard minutes of one piece. */
  readonly minutes: number;
  /** The operations right before, by their row. */
  readonly previous: readonly string[];
}

const linesOf = (record: Row, key: string): readonly Row[] =>
  (record.lines as Readonly<Record<string, readonly Row[]>> | undefined)?.[
    key
  ] ?? [];

const round = (value: number): number =>
  Math.max(0, Math.round(value * 1e6) / 1e6);

/** The operations in the order they are done; those of an order of several goods one good after the other. */
export function operationsOf(record: Row): Operation[] {
  const all = linesOf(record, 'operations');
  const products = linesOf(record, 'products');
  const goods: readonly (Row | undefined)[] = products.length
    ? products
    : [undefined];
  return goods.flatMap((product) => {
    const rows = product
      ? all.filter((row) => row.workOrderProductId === product.id)
      : all;
    const byId = new Map(rows.map((row) => [textOf(row.id), row]));
    const qty = numberOf((product ?? record).qty);
    return stepsOfRows(
      rows.map((row) => ({
        key: textOf(row.id),
        values: {
          sequence: textOf(row.sequence),
          previousSteps: textOf(row.previousSteps),
        },
      })),
    ).map(({ key, previous }) => {
      const row = byId.get(key);
      const progress = progressOf(
        previous.map((before) => byId.get(before)),
        row,
        qty,
      );
      return {
        id: key,
        operationId: textOf(row?.operationId),
        workstationId: textOf(row?.workstationId),
        product: textOf(product?.itemName),
        uomId: textOf((product ?? record).uomId),
        done: progress.done,
        lost: progress.lost,
        total: progress.total,
        left: progress.remaining,
        minutes: qty ? numberOf(row?.timeInMins) / qty : 0,
        previous,
      };
    });
  });
}

/** Whether something is still to be written on the order. */
export const hasOutputLeft = (record: Row): boolean =>
  ['approved', 'active'].includes(textOf(record.status)) &&
  operationsOf(record).some(({ left }) => left > 0);

/** What a person typed over what the sheet proposes; a moment is `yyyy-mm-ddThh:mm` on the company's clock. */
export interface Typed {
  readonly qty?: string;
  readonly who?: string;
  readonly from?: string;
  readonly to?: string;
}
export type TypedRows = Readonly<Record<string, Typed>>;

export interface SheetRow extends Operation {
  readonly qty: number;
  readonly who: string;
  readonly from: string;
  readonly to: string;
  readonly problem?:
    | { readonly key: 'left'; readonly left: number }
    | { readonly key: 'before'; readonly left: number; readonly before: string }
    | { readonly key: 'time' };
}

const MINUTE = 60_000;
/** Vietnam has no summer time, so the company's clock is always seven hours ahead. */
const AHEAD = 7 * 60 * MINUTE;
export const clockOf = (at: number): string =>
  new Date(at + AHEAD).toISOString().slice(0, 16);
export const momentOf = (clock: string): string =>
  new Date(Date.parse(`${clock}:00Z`) - AHEAD).toISOString();

/** When the last output of the order ended. */
export function lastEndOf(record: Row): number {
  const ends = linesOf(record, 'operations')
    .map((row) => Date.parse(textOf(row.actualEndTime)))
    .filter((at) => !Number.isNaN(at));
  return ends.length ? Math.max(...ends) : 0;
}

/** Who is written at each operation: what was typed there, else whoever is at the one above. */
function peopleAt(
  operations: readonly Operation[],
  typed: TypedRows,
): ReadonlyMap<string, string> {
  const people = new Map<string, string>();
  let above = '';
  for (const { id, left } of operations) {
    if (left <= 0) continue;
    above = typed[id]?.who ?? above;
    people.set(id, above);
  }
  return people;
}

/** The names on the sheet, as they are sent. */
export const namesOf = (
  operations: readonly Operation[],
  typed: TypedRows,
): string[] =>
  [
    ...new Set(
      [...peopleAt(operations, typed).values()].map((name) => name.trim()),
    ),
  ]
    .filter(Boolean)
    .sort();

/**
 * The sheet as it stands. A quantity not typed is all the operation may do now, given what is written at those before it. Times
 * not typed follow one another by the standard minutes and end now. They never begin before `lastEnd`, when the order or anybody on
 * the sheet was last written, on this order or another, and are drawn closer to fit: the core refuses a name at two places at once.
 */
export function sheetOf(
  operations: readonly Operation[],
  typed: TypedRows,
  now: number,
  lastEnd: number,
): SheetRow[] {
  const people = peopleAt(operations, typed);
  const written = new Map<string, number>();
  const rows = operations.map((operation) => {
    const { id, left, lost, done, previous } = operation;
    let room = Number.POSITIVE_INFINITY;
    let slowest = '';
    for (const key of previous) {
      const before = operations.find((one) => one.id === key);
      const handed = round(
        (before?.done ?? 0) + (written.get(key) ?? 0) - done - lost,
      );
      if (handed < room) {
        room = handed;
        slowest = key;
      }
    }
    const typedQty = typed[id]?.qty;
    const qty =
      typedQty === undefined ? Math.min(left, room) : numberOf(typedQty);
    written.set(id, qty);
    const problem: SheetRow['problem'] =
      qty > left + 1e-9
        ? { key: 'left', left }
        : qty > room + 1e-9
          ? { key: 'before', left: room, before: slowest }
          : undefined;
    return { operation, qty, problem };
  });

  const end = Math.floor(now / MINUTE) * MINUTE;
  const need = rows.reduce(
    (all, { operation, qty }) => all + operation.minutes * qty * MINUTE,
    0,
  );
  const start = Math.min(
    end,
    Math.max(end - need, Math.ceil(lastEnd / MINUTE) * MINUTE),
  );
  const scale = need ? (end - start) / need : 0;
  let passed = 0;
  const at = (): string => clockOf(start + passed * scale);
  return rows.map(({ operation, qty, problem }) => {
    const own = typed[operation.id];
    const from = own?.from ?? at();
    passed += operation.minutes * qty * MINUTE;
    const to = own?.to ?? at();
    return {
      ...operation,
      qty,
      who: people.get(operation.id) ?? '',
      from,
      to,
      problem: problem ?? (qty > 0 && from > to ? { key: 'time' } : undefined),
    };
  });
}

/** Everything the operations still have to make, with the people and the times that were typed. */
export const wholeSheet = (typed: TypedRows): TypedRows =>
  Object.fromEntries(
    Object.entries(typed).map(([id, { qty: _qty, ...rest }]) => [id, rest]),
  );

export const bodyOf = (rows: readonly SheetRow[]): { rows: object[] } => ({
  rows: rows
    .filter(({ qty }) => qty > 0)
    .map(({ id, qty, who, from, to }) => ({
      operationRowId: id,
      qty,
      employeeName: who.trim() || null,
      fromTime: momentOf(from),
      toTime: momentOf(to),
    })),
});
