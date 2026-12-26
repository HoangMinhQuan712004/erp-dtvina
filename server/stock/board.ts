/**
 * The overview of Kho on the short screens (de-bai-tong-quan.md, "Kho"): goods in on the left, goods out on the right,
 * the store in the middle with what runs short or expires, moves and counts under it. Steps that are one list of one
 * type reuse the step of Mua hàng or Bán hàng; the rest are worked out here from the records the person may see.
 */
import type { DatabaseConnection } from '@nocobase/db';

import { companyToday } from '../accounting/company-today.js';
import { numberOf, roundTo } from '../accounting/posting-math.js';
import { dateText, text } from '../accounting/records.js';
import type { DocumentCaller } from '../documents/service.js';
import { DocumentError } from '../documents/values.js';
import {
  viewable,
  canUse,
  type BoardDeps,
  type ExtraStep,
  type StepDef,
  type StepRow,
} from '../home-board/board.js';
import { manufacturingExtras } from '../manufacturing/board.js';
import { purchasingSteps } from '../purchasing/board.js';
import { projectedParts } from '../purchasing/projected.js';
import { reorderGroups } from '../purchasing/reorder.js';
import { salesSteps } from '../sales/board.js';
import type { Reach } from './reports-shared.js';
import { expiryAlertDays, expiryReport } from './traceability.js';

type Row = Record<string, unknown>;

const ROWS = 5;
/** ponytail: the moves and counts read at most this many records; a store with more open ones needs its own query. */
const READ = 100;
const DAY = 86_400_000;

const denied = (error: unknown): boolean =>
  error instanceof DocumentError &&
  (error.reason === 'ACTION_DENIED' || error.reason === 'FIELD_NOT_ALLOWED');

/** The steps that are one list under one filter, as Mua hàng and Bán hàng count them. */
export function stockSteps(today: string): StepDef[] {
  const bought = (key: string): StepDef =>
    purchasingSteps(today).find((def) => def.key === key)!;
  const sold = salesSteps(today);
  const returns = sold.find(
    (def) => def.key === 'returns' && def.type === 'deliveryNote',
  )!;
  return [
    { ...bought('orders'), key: 'receive', uses: ['purchaseReceipt'] },
    {
      ...returns,
      key: 'customerReturn',
      action: { ...returns.action, key: 'restock' },
    },
    {
      ...sold.find((def) => def.key === 'orders')!,
      key: 'deliver',
      uses: ['deliveryNote'],
    },
    { ...bought('rejects'), key: 'supplierReturn' },
  ];
}

async function named(
  connection: DatabaseConnection,
  table: 'items' | 'uoms' | 'warehouses',
  ids: readonly unknown[],
): Promise<Map<string, Row>> {
  const wanted = [...new Set(ids.map((id) => text(id)).filter(Boolean))];
  if (!wanted.length) return new Map();
  const rows = await connection.query
    .selectFrom(table)
    .select(table === 'items' ? ['id', 'name', 'imageFileId'] : ['id', 'name'])
    .where('id', 'in', wanted as string[])
    .execute<Row>();
  return new Map(rows.map((row) => [String(row.id), row]));
}

/** The names of the people the rows name, from the accounts service of the caller. */
export type NamesOf = (
  ids: readonly string[],
) => Promise<ReadonlyMap<string, string>>;

const namesOfRecords = (
  namesOf: NamesOf,
  records: readonly Row[],
): Promise<ReadonlyMap<string, string>> =>
  namesOf([
    ...new Set(
      records.flatMap((record) => {
        const id = text(record.ownerId);
        return id ? [id] : [];
      }),
    ),
  ]);

const itemOf = (item: Row | undefined, more: number): StepRow['item'] =>
  item
    ? {
        id: String(item.id),
        name: String(item.name),
        imageFileId: text(item.imageFileId),
        more,
      }
    : null;

/** The records of one list the person may see, each as they read it; `null`: the list is not theirs. */
async function listed(
  deps: BoardDeps,
  caller: DocumentCaller,
  type: string,
  filter: readonly object[],
): Promise<{ total: number; records: Row[] } | null> {
  if (!(await viewable(deps, caller, type))) return null;
  try {
    const page = await deps.documents.list(caller, type, {
      filter: [...filter] as never,
      sort: ['postingDate'],
      limit: READ,
      count: true,
    });
    const records: Row[] = await deps.documents.getMany(
      caller,
      type,
      page.items.slice(0, ROWS).map((item) => String(item.id)),
    );
    return { total: page.total ?? page.items.length, records };
  } catch (error) {
    if (denied(error)) return null;
    throw error;
  }
}

const linesOf = (record: Row): Row[] =>
  (record.lines as { items?: Row[] } | undefined)?.items ?? [];

const status = (values: readonly string[]) => ({
  field: 'status',
  op: 'in',
  value: values,
});
const listTo = (path: string, filter: readonly object[]): string =>
  `${path}?${new URLSearchParams({ filter: JSON.stringify(filter) }).toString()}`;

/** Stock on the way between two stores; with none on the way, the moves typed and not confirmed. */
async function transferStep(
  deps: BoardDeps,
  caller: DocumentCaller,
  namesOf: NamesOf,
): Promise<ExtraStep | null> {
  const transit = [
    status(['approved']),
    {
      field: 'transitStatus',
      op: 'in',
      value: ['inTransit', 'partlyReceived'],
    },
  ];
  const typed = [
    status(['draft', 'returned']),
    { field: 'purpose', op: 'in', value: ['materialTransfer'] },
  ];
  const onWay = await listed(deps, caller, 'stockEntry', transit);
  if (!onWay) return null;
  const moving = onWay.total > 0;
  const found = moving
    ? onWay
    : await listed(deps, caller, 'stockEntry', typed);
  if (!found) return null;
  const lines = found.records.map((record) => linesOf(record));
  const items = await named(
    deps.connection,
    'items',
    lines.map((rows) => rows[0]?.itemCode),
  );
  const uoms = await named(
    deps.connection,
    'uoms',
    lines.map((rows) => rows[0]?.uom),
  );
  const places = await named(
    deps.connection,
    'warehouses',
    found.records.flatMap((record, index) => [
      record.fromWarehouse ?? lines[index][0]?.sWarehouse,
      record.toWarehouse ?? lines[index][0]?.tWarehouse,
    ]),
  );
  const owners = await namesOfRecords(namesOf, found.records);
  const place = (id: unknown): string =>
    text(places.get(String(id))?.name) ?? '';
  return {
    key: 'transfer',
    counted: true,
    count: found.total,
    list: listTo('/stock/entries', moving ? transit : typed),
    rows: found.records.map((record, index) => {
      const id = String(record.id);
      const line = lines[index][0];
      return {
        step: 'transfer',
        id,
        number: text(record.number) ?? '',
        date: dateText(record.postingDate),
        late: 0,
        party: [
          place(record.fromWarehouse ?? line?.sWarehouse),
          place(record.toWarehouse ?? line?.tWarehouse),
        ]
          .filter(Boolean)
          .join(' → '),
        item: itemOf(
          items.get(String(line?.itemCode)),
          lines[index].length - 1,
        ),
        qty: line ? numberOf(line.qty) : null,
        uom: text(uoms.get(String(line?.uom))?.name),
        factor: numberOf(line?.conversionFactor) || 1,
        note: owners.get(String(record.ownerId)) ?? '',
        to: `/stock/entries/${id}`,
        action: moving
          ? {
              key: 'receive',
              to: `/stock/entries/new?receive=${id}`,
              needs: 'stockEntry',
            }
          : {
              key: 'confirm',
              to: `/stock/entries/${id}`,
              needs: 'stockEntry:submit',
            },
      };
    }),
  };
}

async function countStep(
  deps: BoardDeps,
  caller: DocumentCaller,
  namesOf: NamesOf,
): Promise<ExtraStep | null> {
  const filter = [
    status(['draft', 'returned']),
    { field: 'purpose', op: 'in', value: ['stockReconciliation'] },
  ];
  const found = await listed(deps, caller, 'stockReconciliation', filter);
  if (!found) return null;
  const places = await named(
    deps.connection,
    'warehouses',
    found.records.map(
      (record) => record.setWarehouse ?? linesOf(record)[0]?.warehouse,
    ),
  );
  const owners = await namesOfRecords(namesOf, found.records);
  return {
    key: 'count',
    counted: true,
    count: found.total,
    list: listTo('/stock/counts', filter),
    rows: found.records.map((record) => {
      const id = String(record.id);
      const lines = linesOf(record);
      const done = lines.filter(
        (line) => line.qty !== null && line.qty !== undefined,
      ).length;
      return {
        step: 'count',
        id,
        number: text(record.number) ?? '',
        date: dateText(record.postingDate),
        late: 0,
        party: owners.get(String(record.ownerId)) ?? null,
        item: null,
        qty: null,
        uom: null,
        warehouse:
          text(
            places.get(String(record.setWarehouse ?? lines[0]?.warehouse))
              ?.name,
          ) ?? '',
        received: { done, of: lines.length },
        to: `/stock/counts/${id}`,
        action: {
          key: 'countOn',
          to: `/stock/counts/${id}`,
          needs: 'stockReconciliation:update',
        },
      };
    }),
  };
}

export interface StoreClosed {
  readonly has: (
    key:
      | 'materialRequests'
      | 'batchExpiry'
      | 'sales'
      | 'salesOrdering'
      | 'purchasing'
      | 'fullEntry'
      | 'manufacturing',
  ) => boolean;
}

/** What runs short, and the lots that expire: two groups of one step, `count` the first figure and `extra` the second. */
async function levelStep(
  deps: BoardDeps,
  reach: Reach,
  today: string,
  closed: StoreClosed,
  /** Without the stock ledger the books do not open: the links lead to the item and the lot themselves. */
  books: boolean,
): Promise<ExtraStep & { readonly extra: number }> {
  const connection = deps.connection;
  const sees = (item: unknown, warehouse: unknown): boolean =>
    (!reach.items || reach.items.has(String(item))) &&
    (!reach.warehouses || reach.warehouses.has(String(warehouse)));

  // 1. Below the level it is reordered at, what is coming already counted in. One row an item: its worst store.
  const worst = new Map<string, { line: Row; transfer: boolean }>();
  if (!closed.has('materialRequests'))
    for (const group of await reorderGroups(connection, today))
      for (const line of group.lines) {
        if (!sees(line.itemCode, line.warehouse)) continue;
        const short = (row: Row): number =>
          numberOf(row.reorderLevel) - numberOf(row.projectedQty);
        const held = worst.get(String(line.itemCode));
        if (!held || short(line) > short(held.line))
          worst.set(String(line.itemCode), {
            line,
            transfer: group.purpose === 'transfer',
          });
      }

  // 2. Lots that hold stock and expire within the days set, the expired ones too.
  let lots: Row[] = [];
  let to = '';
  if (!closed.has('batchExpiry')) {
    to = new Date(
      Date.parse(`${today}T00:00:00Z`) +
        (await expiryAlertDays(connection)) * DAY,
    )
      .toISOString()
      .slice(0, 10);
    lots = [
      ...(await expiryReport(connection, reach, { from: '1970-01-01', to }))
        .rows,
    ];
  }

  // Five rows, three of the first group and two of the second; a group that has less gives its place away.
  const low = [...worst.values()];
  const lowShown = low.slice(0, Math.max(3, ROWS - lots.length));
  const lotShown = lots.slice(0, ROWS - lowShown.length);

  const parts = lowShown.length ? await projectedParts(connection) : [];
  const onHand = (line: Row): number =>
    parts
      .filter(
        (part) =>
          part.kind === 'onHand' &&
          part.item === String(line.itemCode) &&
          part.warehouse === String(line.warehouse),
      )
      .reduce((sum, part) => sum + part.qty, 0);
  const batches = lotShown.length
    ? await connection.query
        .selectFrom('batches')
        .select(['id', 'itemCode', 'name'])
        .where(
          'name',
          'in',
          lotShown.map((lot) => String(lot.batchNo)),
        )
        .execute<Row>()
    : [];
  const items = await named(connection, 'items', [
    ...lowShown.map(({ line }) => line.itemCode),
    ...lotShown.map((lot) => lot.itemCode),
  ]);
  const uoms = await named(
    connection,
    'uoms',
    lowShown.map(({ line }) => line.uom),
  );
  const places = await named(
    connection,
    'warehouses',
    lowShown.map(({ line }) => line.warehouse),
  );

  const rows: StepRow[] = [
    ...lowShown.map(({ line, transfer }): StepRow => {
      const itemId = String(line.itemCode);
      const factor = numberOf(line.conversionFactor) || 1;
      const have = roundTo(onHand(line), 3);
      // Bought or on the move only: what the projected figure also holds of requests is not coming (#312).
      const coming = roundTo(
        parts
          .filter(
            (part) =>
              ['purchase', 'billed', 'transit', 'making'].includes(part.kind) &&
              part.item === String(line.itemCode) &&
              part.warehouse === String(line.warehouse),
          )
          .reduce((sum, part) => sum + part.qty, 0),
        3,
      );
      return {
        step: 'stockLevel',
        id: `low:${itemId}`,
        number: '',
        date: null,
        late: 0,
        party: null,
        item: itemOf(items.get(itemId), 0),
        qty: roundTo(have / factor, 3),
        uom: text(uoms.get(String(line.uom))?.name),
        warehouse: text(places.get(String(line.warehouse))?.name) ?? '',
        total: numberOf(line.qty),
        note: `low:${numberOf(line.reorderLevel)}:${have}:${Math.max(coming, 0)}`,
        to: books
          ? `/stock/balance?${new URLSearchParams({
              search: text(items.get(itemId)?.name) ?? '',
            }).toString()}`
          : `/stock/items/${itemId}`,
        action: transfer
          ? {
              key: 'move',
              needs: 'stockEntry',
              to: `/stock/entries/new?${new URLSearchParams({
                item: itemId,
                qty: String(numberOf(line.qty)),
                warehouse: String(line.warehouse),
              }).toString()}`,
            }
          : {
              key: 'request',
              needs: 'materialRequest',
              to: `/purchasing/material-requests/new?${new URLSearchParams({
                item: itemId,
                qty: String(numberOf(line.qty)),
                warehouse: String(line.warehouse),
              }).toString()}`,
            },
      };
    }),
    ...lotShown.map((lot): StepRow => {
      const found = batches.find(
        (batch) =>
          String(batch.name) === String(lot.batchNo) &&
          String(batch.itemCode) === String(lot.itemCode),
      );
      const to = found
        ? `/stock/batches/${String(found.id)}`
        : books
          ? '/stock/batch-expiry'
          : '/stock/batches';
      return {
        step: 'stockLevel',
        id: `lot:${String(lot.itemCode)}:${String(lot.batchNo)}`,
        number: String(lot.batchNo),
        date: null,
        late: Math.max(-numberOf(lot.daysLeft), 0),
        party: null,
        item: itemOf(items.get(String(lot.itemCode)), 0),
        qty: numberOf(lot.qty),
        uom: text(lot.uomName),
        note: `lot:${String(lot.expiryDate)}:${numberOf(lot.daysLeft)}`,
        to,
        action: { key: 'openLot', to },
      };
    }),
  ];
  return {
    key: 'stockLevel',
    counted: true,
    count: low.length,
    extra: lots.length,
    late: lots.filter((lot) => numberOf(lot.daysLeft) < 0).length,
    // The lists open already narrowed: to what runs short, and to the lots inside the days set.
    ...(!books
      ? { list: '/stock/items' }
      : low.length
        ? {
            list: '/stock/balance?tile=low',
            ...(lots.length
              ? { extraList: `/stock/batch-expiry?to=${to}` }
              : {}),
          }
        : {
            list: lots.length
              ? `/stock/batch-expiry?to=${to}`
              : '/stock/balance',
          }),
    rows,
  };
}

/**
 * `reach`: the items and stores the person may view; `null`: not both, so the store says nothing. It holds quantities
 * only. `books`: they also read the stock ledger.
 */
export async function stockExtras(
  deps: BoardDeps,
  caller: DocumentCaller,
  reach: Reach | null,
  closed: StoreClosed,
  today: string = companyToday(),
  namesOf: NamesOf = () => Promise.resolve(new Map()),
  books = true,
): Promise<ExtraStep[]> {
  const extras: ExtraStep[] = [];
  // What runs short and what expires is read by whoever moves stock or asks for material, not by anyone who only sees an item.
  if (
    reach &&
    ((await viewable(deps, caller, 'stockEntry')) ||
      (await viewable(deps, caller, 'materialRequest')))
  )
    extras.push(await levelStep(deps, reach, today, closed, books));
  if (!closed.has('manufacturing')) {
    const made = await manufacturingExtras(deps, caller, today, closed, true);
    const issue = made.find((step) => step.key === 'issue');
    const receive = made.find((step) => step.key === 'receive');
    // Goods out to the workshop is the paper of the workshop's transfer: a person who may not view it does not do this step.
    if (issue && (await canUse(deps, caller, ['manufactureTransfer'])))
      extras.push({
        ...issue,
        // The workshop's "running / waiting" parts say nothing to the store: every row here waits to be issued.
        rows: issue.rows.map(({ group: _group, ...row }) => ({
          ...row,
          step: 'issue',
        })),
      });
    if (receive)
      extras.push({
        ...receive,
        key: 'finished',
        rows: receive.rows.map((row) => ({ ...row, step: 'finished' })),
      });
  }
  for (const step of [
    await transferStep(deps, caller, namesOf),
    await countStep(deps, caller, namesOf),
  ])
    if (step) extras.push(step);
  return extras;
}

/** The company has typed no stock paper yet: the board says where to start. Opening stock does not count. */
export async function storeStart(
  connection: DatabaseConnection,
): Promise<boolean> {
  for (const table of [
    'stockEntries',
    'deliveryNotes',
    'purchaseReceipts',
  ] as const) {
    const row = await connection.query
      .selectFrom(table)
      .select(['id'])
      .limit(1)
      .execute<Row>();
    if (row.length) return false;
  }
  return true;
}

/**
 * A goods-out row says whether the store has it (mock `tq-cuoi-dien-thoai-kho`): what is on hand of the first item over the
 * stores the person may see, in the row's unit. A row in another unit with no factor is left without the answer.
 */
export async function withStoreHas(
  connection: DatabaseConnection,
  reach: Reach,
  rows: readonly StepRow[],
  /** The step whose rows ask: goods-out in Kho, the orders waiting in Bán hàng. */
  step = 'deliver',
): Promise<StepRow[]> {
  const wanted = rows.flatMap((row) =>
    row.step === step &&
    row.item &&
    (!reach.items || reach.items.has(row.item.id))
      ? [row.item.id]
      : [],
  );
  if (!wanted.length) return [...rows];
  const bins = await connection.query
    .selectFrom('stockBins')
    .select(['itemCode', 'warehouse', 'actualQty'])
    .where('itemCode', 'in', wanted)
    .execute<Row>();
  const items = await connection.query
    .selectFrom('items')
    .select(['id', 'uom'])
    .where('id', 'in', wanted)
    .execute<Row>();
  const uoms = await named(
    connection,
    'uoms',
    items.map((item) => item.uom),
  );
  return rows.map((row) => {
    if (row.step !== step || !row.item || !wanted.includes(row.item.id))
      return row;
    const unit = items.find((item) => String(item.id) === row.item!.id)?.uom;
    const factor =
      text(uoms.get(String(unit))?.name) === row.uom ? 1 : row.factor;
    if (!factor) return row;
    const have = bins
      .filter(
        (bin) =>
          String(bin.itemCode) === row.item!.id &&
          (!reach.warehouses || reach.warehouses.has(String(bin.warehouse))),
      )
      .reduce((sum, bin) => sum + numberOf(bin.actualQty), 0);
    return { ...row, have: roundTo(have / factor, 3) };
  });
}
