import type { DatabaseConnection } from '@nocobase/db';

import { numberOf, roundTo } from '../accounting/posting-math.js';
import { flag, text } from '../accounting/records.js';
import { docKey } from '../documents/registry.js';
import type { ProcessCause, ProcessEngine } from '../process/engine.js';
import { lockEntries } from '../process/progress.js';
import { readSettingsGroup } from '../settings/erp-settings.js';
import { MATERIAL_REQUEST } from './request-types.js';
import { refuse, type Row } from './shared.js';

/**
 * What the documents made from a request have done of it (dot-3, mục 1.4 and 1.5). The figures are always read again
 * from the approved documents, under the request's lock, so approving and cancelling are the same work and two processes
 * never lose one another's quantity. The lock comes before anything is read.
 */

/** The states of an order whose quantity counts against its request; a closed order keeps it, as ERPNext does. */
export const ORDERED_STATES = [
  'approved',
  'active',
  'paused',
  'completed',
  'closed',
];
/** Written and not confirmed: shown as "đang nháp", taken off what a new document may take. */
export const PENDING_STATES = ['draft', 'returned', 'review'];
/** A request in one of these takes documents. */
export const OPEN_REQUEST_STATES = ['approved', 'active', 'completed'];

const EPSILON = 1e-9;

const unique = (values: readonly (string | null)[]): string[] => [
  ...new Set(values.filter((value): value is string => !!value)),
];

const chunks = <T>(list: readonly T[], size = 400): T[][] => {
  const out: T[][] = [];
  for (let at = 0; at < list.length; at += size)
    out.push(list.slice(at, at + size));
  return out;
};

/** One document line that takes from a request line, with its document. Quantities are in stock units. */
export interface Taking {
  readonly type: 'purchaseOrder' | 'stockEntry';
  readonly documentId: string;
  readonly number: string | null;
  readonly status: string;
  readonly requestItem: string;
  readonly qty: number;
  readonly received: number;
  /** A transfer sent by way of the in-transit warehouse: it arrives later than it leaves. */
  readonly viaTransit?: boolean;
}

/**
 * Every order line and stock entry line that names a line of the requests `ids`. A receipt of a transfer in transit is
 * not one: what it brought is the `transferredQty` of the entry that sent it.
 */
export async function takingsOf(
  tx: DatabaseConnection,
  ids: readonly string[],
): Promise<Taking[]> {
  if (!ids.length) return [];
  const orders = await tx.query
    .selectFrom('purchaseOrderItems')
    .innerJoin(
      'purchaseOrders',
      'purchaseOrders.id',
      'purchaseOrderItems.documentId',
    )
    .select([
      'purchaseOrderItems.materialRequestItem as requestItem',
      'purchaseOrderItems.stockQty as stockQty',
      'purchaseOrderItems.receivedQty as receivedQty',
      'purchaseOrderItems.conversionFactor as conversionFactor',
      'purchaseOrders.id as documentId',
      'purchaseOrders.number as number',
      'purchaseOrders.status as status',
    ])
    .where('purchaseOrderItems.materialRequest', 'in', [...ids])
    .where('purchaseOrders.status', '!=', 'cancelled')
    .execute<Row>();

  const entries = await tx.query
    .selectFrom('stockEntryItems')
    .innerJoin('stockEntries', 'stockEntries.id', 'stockEntryItems.documentId')
    .select([
      'stockEntryItems.materialRequestItem as requestItem',
      'stockEntryItems.qty as qty',
      'stockEntryItems.transferQty as transferQty',
      'stockEntryItems.transferredQty as transferredQty',
      'stockEntryItems.conversionFactor as conversionFactor',
      'stockEntries.id as documentId',
      'stockEntries.number as number',
      'stockEntries.status as status',
      'stockEntries.addToTransit as addToTransit',
    ])
    .where('stockEntryItems.materialRequest', 'in', [...ids])
    .where('stockEntries.status', '!=', 'cancelled')
    .where('stockEntries.outgoingStockEntry', 'is', null)
    .execute<Row>();

  const base = (
    type: Taking['type'],
    row: Row,
    qty: number,
    received: number,
  ): Taking => ({
    type,
    documentId: String(row.documentId),
    number: text(row.number),
    status: String(row.status),
    requestItem: String(row.requestItem),
    qty: roundTo(qty, 9),
    received: roundTo(received, 9),
  });
  return [
    ...orders.map((row) =>
      base(
        'purchaseOrder',
        row,
        numberOf(row.stockQty),
        numberOf(row.receivedQty) * (numberOf(row.conversionFactor) || 1),
      ),
    ),
    ...entries.map((row) => {
      const qty = numberOf(row.transferQty) || numberOf(row.qty);
      const viaTransit = flag(row.addToTransit);
      return {
        ...base(
          'stockEntry',
          row,
          qty,
          viaTransit
            ? numberOf(row.transferredQty) *
                (numberOf(row.conversionFactor) || 1)
            : qty,
        ),
        viaTransit,
      };
    }),
  ];
}

/** Whether a document of this state counts: an order stays counted when closed, an entry only while approved. */
export const counts = (taking: Taking): boolean =>
  taking.type === 'purchaseOrder'
    ? ORDERED_STATES.includes(taking.status)
    : taking.status === 'approved';

/**
 * Writes what was ordered and received on the lines of the requests `ids` and brings their percents and status up to
 * date. Call it after every change of a document that takes from them, in its transaction.
 */
export async function refreshRequests(
  tx: DatabaseConnection,
  engine: ProcessEngine,
  ids: readonly (string | null)[],
  cause?: ProcessCause,
): Promise<void> {
  const requests = unique(ids);
  if (!requests.length) return;
  const keys = requests.map((id) => docKey(MATERIAL_REQUEST, id));
  await lockEntries(tx, keys);
  const lines = await tx.query
    .selectFrom('materialRequestItems')
    .select(['id', 'orderedQty', 'receivedQty'])
    .where('documentId', 'in', requests)
    .execute<Row>();
  const ordered = new Map<string, number>();
  const received = new Map<string, number>();
  for (const taking of await takingsOf(tx, requests)) {
    if (!counts(taking)) continue;
    const key = taking.requestItem;
    ordered.set(key, (ordered.get(key) ?? 0) + taking.qty);
    received.set(key, (received.get(key) ?? 0) + taking.received);
  }
  for (const line of lines) {
    const next = {
      orderedQty: roundTo(ordered.get(String(line.id)) ?? 0, 9),
      receivedQty: roundTo(received.get(String(line.id)) ?? 0, 9),
    };
    if (
      numberOf(line.orderedQty) !== next.orderedQty ||
      numberOf(line.receivedQty) !== next.receivedQty
    )
      await tx.query
        .updateTable('materialRequestItems')
        .set(next)
        .where('id', '=', String(line.id))
        .execute();
  }
  await engine.settle(tx, keys, cause);
}

/** The requests the lines of the orders `orderIds` take from. */
export async function refreshRequestsOfOrders(
  tx: DatabaseConnection,
  engine: ProcessEngine,
  orderIds: readonly string[],
): Promise<void> {
  if (!orderIds.length) return;
  const rows = await tx.query
    .selectFrom('purchaseOrderItems')
    .select(['materialRequest'])
    .where('documentId', 'in', [...orderIds])
    .where('materialRequest', 'is not', null)
    .execute<Row>();
  await refreshRequests(
    tx,
    engine,
    rows.map((row) => text(row.materialRequest)),
  );
}

/** The requests behind the orders a goods receipt received against. */
export async function refreshRequestsOfReceipt(
  tx: DatabaseConnection,
  engine: ProcessEngine,
  receiptId: string,
): Promise<void> {
  const rows = await tx.query
    .selectFrom('purchaseReceiptItems')
    .select(['purchaseOrder'])
    .where('documentId', '=', receiptId)
    .where('purchaseOrder', 'is not', null)
    .execute<Row>();
  await refreshRequestsOfOrders(
    tx,
    engine,
    unique(rows.map((row) => text(row.purchaseOrder))),
  );
}

interface Target {
  readonly type: 'purchaseOrder' | 'stockEntry';
  readonly table: 'purchaseOrderItems' | 'stockEntryItems';
}
const ORDER: Target = {
  type: 'purchaseOrder',
  table: 'purchaseOrderItems',
};
const ENTRY: Target = { type: 'stockEntry', table: 'stockEntryItems' };

/**
 * A copy of a document keeps the line's columns and none of its links ("Nhân bản", process.md): a line may name only a
 * request the document was made from. Anything else is cleared.
 */
async function dropUnlinked(
  tx: DatabaseConnection,
  target: Target,
  id: string,
): Promise<Row[]> {
  const rows = await tx.query
    .selectFrom(target.table)
    .selectAll()
    .where('documentId', '=', id)
    .execute<Row>();
  const named = unique(rows.map((row) => text(row.materialRequest)));
  if (!named.length) return [];
  const links = await tx.query
    .selectFrom('docLinks')
    .select(['sourceKey'])
    .where('targetKey', '=', docKey(target.type, id))
    .execute<Row>();
  const linked = new Set(links.map((row) => String(row.sourceKey)));
  const kept: Row[] = [];
  for (const row of rows) {
    const request = text(row.materialRequest);
    if (!request) continue;
    if (linked.has(docKey(MATERIAL_REQUEST, request))) kept.push(row);
    else
      await tx.query
        .updateTable(target.table)
        .set({ materialRequest: null, materialRequestItem: null })
        .where('id', '=', String(row.id))
        .execute();
  }
  return kept;
}

export const dropUnlinkedOrder = (tx: DatabaseConnection, id: string) =>
  dropUnlinked(tx, ORDER, id);
export const dropUnlinkedEntry = (tx: DatabaseConnection, id: string) =>
  dropUnlinked(tx, ENTRY, id);

/**
 * Lines naming a request line, checked against the request: it exists, holds that item and is of the purpose the document
 * serves. `purpose` is what the document does.
 */
export async function assertLinkedLines(
  tx: DatabaseConnection,
  lines: readonly Row[],
  purpose: 'purchase' | 'transfer' | 'issue',
): Promise<void> {
  const linked = lines.filter(
    (row) => text(row.materialRequestItem) || text(row.materialRequest),
  );
  if (!linked.length) return;
  const found = new Map<string, Row>();
  for (const part of chunks(
    unique(linked.map((row) => text(row.materialRequestItem))),
  )) {
    const rows = await tx.query
      .selectFrom('materialRequestItems')
      .innerJoin(
        'materialRequests',
        'materialRequests.id',
        'materialRequestItems.documentId',
      )
      .select([
        'materialRequestItems.id as id',
        'materialRequestItems.itemCode as itemCode',
        'materialRequestItems.itemName as itemName',
        'materialRequests.id as request',
        'materialRequests.number as number',
        'materialRequests.purpose as purpose',
      ])
      .where('materialRequestItems.id', 'in', part)
      .execute<Row>();
    for (const row of rows) found.set(String(row.id), row);
  }
  for (const [index, row] of lines.entries()) {
    if (!linked.includes(row)) continue;
    const source = found.get(text(row.materialRequestItem) ?? '');
    if (
      !source ||
      String(source.request) !== text(row.materialRequest) ||
      String(source.itemCode) !== text(row.itemCode) ||
      source.purpose !== purpose
    )
      refuse(
        'PURCHASING_MR_LINK',
        `Row ${index + 1}: not a line of the request it names.`,
        `lines.items.${index}.materialRequestItem`,
        { number: text(source?.number) ?? '' },
      );
  }
}

/**
 * At approval: the request is open, and this document with the others approved takes no more than it asks
 * (orders may go past by `overOrderAllowance`, a stock entry may not).
 */
async function assertRoom(
  tx: DatabaseConnection,
  target: Target,
  id: string,
  rows: readonly Row[],
): Promise<void> {
  const requests = unique(rows.map((row) => text(row.materialRequest)));
  if (!requests.length) return;
  await lockEntries(
    tx,
    requests.map((request) => docKey(MATERIAL_REQUEST, request)),
  );
  const headers = await tx.query
    .selectFrom('materialRequests')
    .select(['id', 'number', 'status'])
    .where('id', 'in', requests)
    .execute<Row>();
  for (const header of headers) {
    const number = text(header.number) ?? '';
    if (header.status === 'closed')
      refuse(
        'PURCHASING_MR_CLOSED',
        `The request ${number} is closed.`,
        'lines',
        { number },
      );
    if (!OPEN_REQUEST_STATES.includes(String(header.status)))
      refuse(
        'PURCHASING_MR_NOT_APPROVED',
        `The request ${number} is not approved.`,
        'lines',
        { number },
      );
  }
  const allowance =
    target.type === 'purchaseOrder'
      ? numberOf((await readSettingsGroup(tx, 'buying')).overOrderAllowance)
      : 0;
  const lines = await tx.query
    .selectFrom('materialRequestItems')
    .select(['id', 'itemName', 'stockQty', 'conversionFactor'])
    .where('documentId', 'in', requests)
    .execute<Row>();
  const others = new Map<string, number>();
  for (const taking of await takingsOf(tx, requests))
    if (
      counts(taking) &&
      !(taking.type === target.type && taking.documentId === id)
    )
      others.set(
        taking.requestItem,
        (others.get(taking.requestItem) ?? 0) + taking.qty,
      );
  const taken = new Map<string, number>();
  for (const row of rows) {
    const key = String(row.materialRequestItem);
    const qty =
      target.type === 'purchaseOrder'
        ? numberOf(row.stockQty)
        : numberOf(row.transferQty) || numberOf(row.qty);
    taken.set(key, (taken.get(key) ?? 0) + qty);
  }
  for (const line of lines) {
    const qty = taken.get(String(line.id));
    if (qty === undefined) continue;
    const asked = numberOf(line.stockQty);
    const done = others.get(String(line.id)) ?? 0;
    if (qty <= asked * (1 + allowance / 100) - done + EPSILON) continue;
    // Said in the unit of the request line, which is what the person reads there.
    const factor = numberOf(line.conversionFactor) || 1;
    const item = text(line.itemName) ?? '';
    const values = {
      item,
      qty: roundTo(qty / factor, 6),
      remaining: roundTo(Math.max(asked - done, 0) / factor, 6),
    };
    refuse(
      target.type === 'purchaseOrder'
        ? 'PURCHASING_PO_OVER_REQUEST'
        : 'PURCHASING_MR_OVER_ISSUE',
      `${item}: ${values.qty} is more than the ${values.remaining} the request still needs.`,
      'lines',
      values,
    );
  }
}

interface Step {
  readonly id: string;
  readonly transition: string;
  readonly to: string;
}

/**
 * What a step of a purchase order does to the requests its lines name; after the order's own checks. `check` is false
 * while "Yêu cầu vật tư" is off: the figures still follow, nothing is refused over a request nobody can open.
 */
export async function orderRequestStep(
  tx: DatabaseConnection,
  engine: ProcessEngine,
  step: Step,
  check = true,
): Promise<void> {
  const approving =
    step.transition === 'submit' || step.transition === 'approve';
  if (!approving && step.transition !== 'cancel') return;
  const rows = await dropUnlinked(tx, ORDER, step.id);
  if (!rows.length) return;
  if (approving && check) await assertRoom(tx, ORDER, step.id, rows);
  if (step.to === 'approved' || step.to === 'cancelled')
    await refreshRequests(
      tx,
      engine,
      rows.map((row) => text(row.materialRequest)),
      { type: ORDER.type, id: step.id, number: null },
    );
}

/** The corrected lines of an approved order take no more than the request still needs, then the figures follow. */
export async function orderRequestCorrected(
  tx: DatabaseConnection,
  engine: ProcessEngine,
  id: string,
  before: readonly Row[],
  check = true,
): Promise<void> {
  const rows = await dropUnlinked(tx, ORDER, id);
  if (rows.length && check) await assertRoom(tx, ORDER, id, rows);
  // A removed line gives its quantity back to its request, so the requests of the old lines are read again too.
  await refreshRequests(
    tx,
    engine,
    [...before, ...rows].map((row) => text(row.materialRequest)),
  );
}

/** After a stock entry wrote the ledger or took its rows back: the requests of its lines, or of the entry it receives. */
export async function entryRequestStep(
  tx: DatabaseConnection,
  engine: ProcessEngine,
  step: { readonly id: string; readonly cancelling: boolean },
  check = true,
): Promise<void> {
  const header = await tx.query
    .selectFrom('stockEntries')
    .select(['outgoingStockEntry'])
    .where('id', '=', step.id)
    .executeTakeFirst<Row>();
  const outgoing = text(header?.outgoingStockEntry);
  const id = outgoing ?? step.id;
  const rows = outgoing
    ? await tx.query
        .selectFrom('stockEntryItems')
        .select(['materialRequest'])
        .where('documentId', '=', outgoing)
        .where('materialRequest', 'is not', null)
        .execute<Row>()
    : await dropUnlinked(tx, ENTRY, id);
  if (!rows.length) return;
  if (check && !outgoing && !step.cancelling)
    await assertRoom(tx, ENTRY, step.id, rows);
  await refreshRequests(
    tx,
    engine,
    rows.map((row) => text(row.materialRequest)),
    { type: ENTRY.type, id: step.id, number: null },
  );
}
