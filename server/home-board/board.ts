/**
 * The overview of a subsystem on the short screens (storage/ui-workflow/qt-bo-o/de-bai-tong-quan.md, lượt 1 gọn).
 * Every step is one list of one document type with one filter; the count of a step is the `total` of exactly that list,
 * so "Mở danh sách" always shows as many records as the step says. Permissions and hidden fields are the list's and the
 * record's own: a step the person may not see is left out, a money field they may not read never leaves the server.
 */
import type { DatabaseConnection } from '@nocobase/db';

import type { DocumentRegistry } from '../documents/registry.js';
import type { DocumentCaller, DocumentService } from '../documents/service.js';
import { DocumentError } from '../documents/values.js';

export interface Condition {
  readonly field: string;
  readonly op: 'eq' | 'in' | 'lt' | 'lte' | 'gt' | 'gte';
  readonly value: string | number | boolean | readonly string[];
}

export interface StepDef {
  readonly key: string;
  readonly type: string;
  /**
   * The other kinds of document the module does this step's work with (the one its button writes); the step is drawn only
   * for a person who may view all of them, so a keeper who may count stock is not told of the deliveries they do not make.
   */
  readonly uses?: readonly string[];
  /** Features that close the step, checked by the caller of {@link buildBoard}. */
  readonly features: readonly string[];
  readonly filter: readonly Condition[];
  /** The day the step is late by; steps without one are never late. */
  readonly due?: string;
  /** The day shown when there is no due day. */
  readonly date: string;
  readonly party: 'supplier' | 'customer';
  readonly amount?: string;
  /** Lines: the item of the first line still to do, and how much of it. */
  readonly done?: string;
  /** How much of a line still waits, where it is not `qty` less `done`. */
  readonly pending?: (line: Record<string, unknown>) => number;
  /** The button of a row: its words' key and the address of the form it opens (`{id}` is the record). */
  /**
   * `needs`: what the person must be allowed for the button to be offered, a type (to create one) or `type:action`
   * (`salesInvoice:submit`). Left out: the button only opens the record.
   */
  readonly action: {
    readonly key: string;
    readonly to: string;
    readonly needs?: string;
  };
  readonly record: string;
  /** Where "open the list" goes, when not the module's list under the step's filter. */
  readonly list?: string;
  /** Columns only this step has, read from the record and its line. */
  readonly more?: (
    record: Record<string, unknown>,
    line: Record<string, unknown> | undefined,
  ) => Partial<
    Pick<StepRow, 'total' | 'paid' | 'received' | 'note' | 'warehouse'>
  >;
  readonly counted: boolean;
}

export interface StepRow {
  readonly step: string;
  readonly id: string;
  readonly number: string;
  readonly date: string | null;
  readonly late: number;
  readonly party: string | null;
  readonly item: {
    readonly id: string;
    readonly name: string;
    readonly imageFileId: string | null;
    readonly more: number;
  } | null;
  readonly qty: number | null;
  readonly uom: string | null;
  /** Stock units in one `uom` of the row's line. */
  readonly factor?: number;
  readonly amount?: number;
  readonly total?: number;
  readonly paid?: number;
  readonly received?: { readonly done: number; readonly of: number };
  readonly note?: string;
  readonly warehouse?: string;
  /** What the store has of the row's item, in the row's unit. */
  readonly have?: number;
  /** What is already asked for or on its way against the row's quantity, with the papers that say so. */
  readonly supply?: readonly {
    readonly kind: 'asked' | 'coming' | 'draft';
    readonly qty: number;
    /** `to` is absent for a paper the reader may not open. */
    readonly papers: readonly {
      readonly number: string;
      readonly to?: string;
    }[];
  }[];
  /** The rows of a step that say which part of it they are in, under a line each. */
  readonly group?: string;
  /** Who the row's work is assigned to, when it is not the reader. */
  readonly holder?: string;
  readonly to: string;
  /** `needs` as in {@link StepDef}: {@link buildBoard} checks it and takes it off. */
  readonly action: {
    readonly key: string;
    readonly to: string;
    readonly needs?: string;
  } | null;
}

/** A step no document list answers, such as the returns a supplier still owes for. */
export interface ExtraStep {
  readonly key: string;
  readonly counted: boolean;
  readonly count: number;
  /** Records of the step past their day; left out: the step is never late. */
  readonly late?: number;
  /** A second figure of the step, such as the lots that expire. */
  readonly extra?: number;
  readonly list: string;
  /** The list of the second figure, when the first has its own. */
  readonly extraList?: string;
  readonly rows: readonly StepRow[];
}

export interface Board {
  readonly today: string;
  readonly total: number;
  readonly late: number;
  readonly steps: readonly {
    readonly key: string;
    readonly count: number;
    readonly late: number;
    readonly counted: boolean;
    readonly filter: readonly Condition[];
    readonly list?: string;
    readonly extra?: number;
    readonly extraList?: string;
  }[];
  readonly open: string;
  readonly rows: readonly StepRow[];
}

const ROWS = 5;

type Row = Record<string, unknown>;

/** A stored id, number or name; anything else reads as empty. */
const text = (value: unknown): string =>
  typeof value === 'string' || typeof value === 'number' ? String(value) : '';

const day = (value: unknown): string | null =>
  value instanceof Date
    ? value.toISOString().slice(0, 10)
    : text(value).slice(0, 10) || null;

const daysBetween = (from: string, to: string): number =>
  Math.round((Date.parse(to) - Date.parse(from)) / 86_400_000);

export interface BoardOptions {
  /**
   * How many rows of the opened step come back (the boards of the modules show five; the home page's late list reads more
   * of each module and puts them together, `server/home-board/home-work.ts`).
   */
  readonly rows?: number;
  /** Nothing is late: no rows are read at all (the home page only wants the late ones and the counts). */
  readonly lateOnly?: boolean;
}

export interface BoardDeps {
  readonly documents: DocumentService;
  readonly registry: DocumentRegistry;
  readonly connection: DatabaseConnection;
}

interface Read {
  readonly def: StepDef;
  readonly count: number;
  readonly late: number;
  readonly oldest: string | null;
}

const lateFilter = (def: StepDef, today: string): Condition[] => [
  ...def.filter,
  { field: def.due!, op: 'lt', value: today },
];

/** A list read by someone who may not view its type answers empty, so a board asks first: such a step is not drawn. */
export async function viewable(
  deps: Pick<BoardDeps, 'documents' | 'registry'>,
  caller: DocumentCaller,
  type: string,
): Promise<boolean> {
  const target = deps.registry.get(type);
  return (
    !!target &&
    (await deps.documents.roleScope(caller, target, 'view')) !== false
  );
}

/**
 * Whether the person may view every one of these kinds of document. A kind this installation does not have places no
 * limit: its step is closed by its feature, not by the person's rights.
 */
export async function canUse(
  deps: Pick<BoardDeps, 'documents' | 'registry'>,
  caller: DocumentCaller,
  types: readonly string[] | undefined,
): Promise<boolean> {
  for (const type of types ?? []) {
    const target = deps.registry.get(type);
    if (
      target &&
      (await deps.documents.roleScope(caller, target, 'view')) === false
    )
      return false;
  }
  return true;
}

async function readStep(
  deps: BoardDeps,
  caller: DocumentCaller,
  def: StepDef,
  today: string,
): Promise<Read | null> {
  if (!(await viewable(deps, caller, def.type))) return null;
  if (!(await canUse(deps, caller, def.uses))) return null;
  try {
    const counted = async (filter: Condition[]) =>
      (
        await deps.documents.list(
          caller,
          def.type,
          { filter },
          { countOnly: true },
        )
      ).total ?? 0;
    const count = await counted([...def.filter]);
    // The late ones are among the counted ones, and only a late step has an oldest day to read.
    const late = def.due && count ? await counted(lateFilter(def, today)) : 0;
    if (!late) return { def, count, late, oldest: null };
    const [first] = (
      await deps.documents.list(caller, def.type, {
        filter: lateFilter(def, today),
        sort: [def.due!],
        limit: 1,
      })
    ).items as Row[];
    return { def, count, late, oldest: day(first?.[def.due!]) };
  } catch (error) {
    // A step the person may not see is not drawn and not added up.
    if (
      error instanceof DocumentError &&
      (error.reason === 'ACTION_DENIED' || error.reason === 'FIELD_NOT_ALLOWED')
    )
      return null;
    throw error;
  }
}

async function names(
  connection: DatabaseConnection,
  table: 'suppliers' | 'customers' | 'items' | 'uoms' | 'warehouses',
  ids: readonly string[],
): Promise<Map<string, Row>> {
  if (!ids.length) return new Map();
  const rows = await connection.query
    .selectFrom(table)
    .select(table === 'items' ? ['id', 'name', 'imageFileId'] : ['id', 'name'])
    .where('id', 'in', [...ids])
    .execute<Row>();
  return new Map(rows.map((row) => [String(row.id), row]));
}

async function rowsOf(
  deps: BoardDeps,
  caller: DocumentCaller,
  def: StepDef,
  filter: readonly Condition[],
  today: string,
  limit: number,
): Promise<StepRow[]> {
  const sort = def.due ?? def.date;
  const page = await deps.documents.list(caller, def.type, {
    filter: [...filter],
    sort: [sort],
    limit,
  });
  // Each record as the person reads it: lines, and only the fields they may see. Read together, not one by one.
  const records = (await deps.documents.getMany(
    caller,
    def.type,
    page.items.map((item) => String(item.id)),
  )) as (Row & {
    lines?: Record<string, { items?: Row[] }> | { items?: Row[] };
  })[];
  const found = records.map((record) => {
    const lines =
      ((record.lines as { items?: Row[] } | undefined)?.items as Row[]) ?? [];
    const open = lines.filter((line) =>
      def.pending
        ? def.pending(line) > 0.000001
        : !def.done ||
          Number(line.qty ?? 0) - Number(line[def.done] ?? 0) > 0.000001,
    );
    const line = open[0] ?? lines[0];
    return { record, line, more: Math.max((open.length || 1) - 1, 0) };
  });
  const ids = (values: unknown[]) => [
    ...new Set(values.filter(Boolean).map(String)),
  ];
  const places = await names(
    deps.connection,
    'warehouses',
    ids(
      found.map(({ record, line }) => line?.warehouse ?? record.setWarehouse),
    ),
  );
  const [parties, items, uoms] = await Promise.all([
    names(
      deps.connection,
      def.party === 'supplier' ? 'suppliers' : 'customers',
      ids(
        found.map(({ record, line }) => record[def.party] ?? line?.[def.party]),
      ),
    ),
    names(
      deps.connection,
      'items',
      ids(found.map(({ line }) => line?.itemCode)),
    ),
    names(deps.connection, 'uoms', ids(found.map(({ line }) => line?.uom))),
  ]);
  return found.map(({ record, line, more }) => {
    const id = String(record.id);
    const date = day(record[sort]);
    const item = line ? items.get(String(line.itemCode)) : undefined;
    const amount = def.amount ? record[def.amount] : undefined;
    const fill = (path: string) => path.replace('{id}', id);
    const place = places.get(String(line?.warehouse ?? record.setWarehouse));
    return {
      step: def.key,
      id,
      number: text(record.number ?? record.name),
      date,
      late: def.due && date && date < today ? daysBetween(date, today) : 0,
      party:
        (parties.get(String(record[def.party] ?? line?.[def.party]))?.name as
          string | undefined) ?? null,
      item: item
        ? {
            id: String(item.id),
            name: String(item.name),
            imageFileId: text(item.imageFileId) || null,
            more,
          }
        : null,
      // A return stores its quantities below zero; the row's words already say it is goods coming back.
      qty: line
        ? Math.abs(
            def.pending?.(line) ??
              Number(line.qty ?? 0) -
                (def.done ? Number(line[def.done] ?? 0) : 0),
          )
        : null,
      uom: line
        ? ((uoms.get(String(line.uom))?.name as string | undefined) ?? null)
        : null,
      ...(Number(line?.conversionFactor) > 0
        ? { factor: Number(line?.conversionFactor) }
        : {}),
      ...(amount === undefined || amount === null
        ? {}
        : { amount: Number(amount) }),
      ...(place ? { warehouse: String(place.name) } : {}),
      ...def.more?.(record, line),
      to: fill(def.record),
      action: { ...def.action, to: fill(def.action.to) },
    };
  });
}

/** The rows without the buttons this person may not take: the one place a board's buttons are checked. */
async function allowedRows(
  deps: BoardDeps,
  caller: DocumentCaller,
  rows: readonly StepRow[],
): Promise<StepRow[]> {
  const answers = new Map<string, boolean>();
  const may = async (needs: string): Promise<boolean> => {
    let answer = answers.get(needs);
    if (answer === undefined) {
      const [type, action = 'create'] = needs.split(':');
      const target = deps.registry.get(type);
      answer =
        !!target &&
        (await deps.documents.roleScope(caller, target, action)) !== false;
      answers.set(needs, answer);
    }
    return answer;
  };
  const out: StepRow[] = [];
  for (const row of rows) {
    if (!row.action?.needs) out.push(row);
    else {
      const { needs, ...action } = row.action;
      out.push({ ...row, action: (await may(needs)) ? action : null });
    }
  }
  return out;
}

/** `step`: a step's key, `late`, or nothing (the server picks the one to open). `null`: the person sees no step. */
export async function buildBoard(
  deps: BoardDeps,
  caller: DocumentCaller,
  defs: readonly StepDef[],
  today: string,
  step: string | undefined,
  extras: readonly ExtraStep[] = [],
  options: BoardOptions = {},
): Promise<Board | null> {
  const limit = options.rows ?? ROWS;
  const reads: Read[] = [];
  // One after the other: SQLite takes one statement at a time.
  for (const def of defs) {
    const read = await readStep(deps, caller, def, today);
    if (read) reads.push(read);
  }
  if (!reads.length && !extras.length) return null;
  const late = [...reads, ...extras].reduce(
    (sum, one) => sum + (one.late ?? 0),
    0,
  );
  // Return notes and return invoices are one step made of two lists.
  const byKey = new Map<string, Read[]>();
  for (const read of reads)
    byKey.set(read.def.key, [...(byKey.get(read.def.key) ?? []), read]);
  const steps = [
    ...[...byKey].map(([key, group]) => ({
      key,
      count: group.reduce((sum, read) => sum + read.count, 0),
      late: group.reduce((sum, read) => sum + read.late, 0),
      counted: group[0].def.counted,
      filter: group[0].def.filter,
      ...(group[0].def.list ? { list: group[0].def.list } : {}),
    })),
    ...extras.map((one) => ({
      key: one.key,
      count: one.count,
      late: one.late ?? 0,
      counted: one.counted,
      filter: [],
      list: one.list,
      ...(one.extraList ? { extraList: one.extraList } : {}),
      ...(one.extra === undefined ? {} : { extra: one.extra }),
    })),
  ];
  // The step asked for; else the one late the longest; else the one with the most to do.
  let open: string;
  if (step === 'late' && late) open = 'late';
  else if (steps.some((one) => one.key === step)) open = step!;
  else {
    const oldest = reads
      .filter((read) => read.oldest)
      .sort((a, b) => a.oldest!.localeCompare(b.oldest!))[0];
    const busiest = [...steps].sort((a, b) => b.count - a.count)[0];
    open = oldest?.def.key ?? busiest.key;
  }
  let rows: StepRow[] = [];
  const extra = extras.find((one) => one.key === open);
  if (options.lateOnly && !late) rows = [];
  else if (extra) rows = [...extra.rows];
  else {
    const isLate = open === 'late';
    for (const read of reads.filter((one) =>
      isLate ? one.late : one.def.key === open,
    ))
      rows.push(
        ...(await rowsOf(
          deps,
          caller,
          read.def,
          isLate ? lateFilter(read.def, today) : read.def.filter,
          today,
          limit,
        )),
      );
    if (isLate)
      rows.push(
        ...extras.flatMap((one) => one.rows.filter((row) => row.late > 0)),
      );
    rows = rows
      .sort((a, b) => String(a.date).localeCompare(String(b.date)))
      .slice(0, limit);
  }
  return {
    today,
    total: steps.reduce(
      (sum, one) =>
        sum +
        (one.counted
          ? one.count + ('extra' in one ? Number(one.extra ?? 0) : 0)
          : 0),
      0,
    ),
    late,
    steps,
    open,
    rows: await allowedRows(deps, caller, rows),
  };
}
