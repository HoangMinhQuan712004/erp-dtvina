/**
 * What a change of a confirmed sales order does to the work orders made from it (`de-bai-noi-phan-he.md` mục C2, mocks
 * `noi-7`, `noi-10`): fewer pieces lower the work order (never below what was made), more pieces make a new one, a cancelled
 * or closed order stops them or lets them run without the order. Everything runs in the transaction that changes the order.
 */
import type { DatabaseConnection } from '@nocobase/db';

import { numberOf, roundTo } from '../accounting/posting-math.js';
import { dateText, text } from '../accounting/records.js';
import type { DocumentCaller } from '../documents/service.js';
import { DocumentError } from '../documents/values.js';
import { explodeBom } from '../manufacturing/bom-explode.js';
import { makeWorkOrders } from '../manufacturing/work-order-sales.js';
import { PRODUCTS } from '../manufacturing/work-order-products.js';
import { refreshSalesOrderLine } from '../manufacturing/work-order-steps.js';
import { docKey } from '../documents/registry.js';
import {
  asSourceChange,
  asSystemWrite,
  sourceChange,
} from '../documents/system-write.js';
import { lockEntries } from '../process/progress.js';
import { MATERIAL_REQUEST } from '../purchasing/request-types.js';
import {
  updateOrderItems,
  type CommandDeps,
  type OrderLineInput,
} from './commands.js';
import type { SalesRights } from './build.js';
import { SALES_ORDER } from './documents.js';
import {
  linkedRows,
  lowerLink,
  operationIds,
  settleProducts,
  sizeOf,
  unlink,
} from './order-work-products.js';
import type { Row } from './shared.js';
import type { OrderStep, OrderWorkNotice } from './work-notify.js';

const WORK_ORDER = 'workOrder';
const JOB_CARD = 'jobCard';
const LIVE = ['draft', 'returned', 'review', 'approved', 'active', 'paused'];
const UNCONFIRMED = ['draft', 'returned'];
const EPSILON = 1e-9;

export type LineAction = 'reduce' | 'keep' | 'stop' | 'add' | 'later';

export interface WorkChoice {
  readonly lines?: readonly {
    readonly lineId: string;
    readonly action: LineAction;
  }[];
  /** Draft material requests of the order to lower along. */
  readonly requests?: readonly string[];
}

export interface WorkOrderImpact {
  readonly id: string;
  readonly number: string | null;
  readonly owner: { readonly id: string; readonly name: string } | null;
  readonly status: string;
  readonly qty: number;
  readonly made: number;
  readonly wip?: { readonly qty: number; readonly step: number };
  readonly issued: boolean;
  /** The least the order can be lowered to: what is made or already reported on a job card. */
  readonly floor: number;
  /** The change may be made to it: whoever may change the order may stop or lower it (#271). */
  readonly allowed: boolean;
  /** It makes other goods too, so "stop" takes only this good off it. */
  readonly shared: boolean;
}

export interface LineImpact {
  readonly lineId: string;
  readonly itemName: string;
  readonly from: number;
  readonly to: number;
  readonly workOrders: readonly WorkOrderImpact[];
}

export interface RequestImpact {
  readonly id: string;
  readonly number: string | null;
  /** Only a draft is lowered here; a confirmed one is only named. */
  readonly draft: boolean;
  /** A draft the caller may not change or delete: named, not touched. */
  readonly locked?: boolean;
  readonly rows: readonly {
    readonly itemName: string;
    readonly uom: string;
    readonly from: number;
    readonly to: number;
  }[];
}

export interface OrderImpact {
  readonly lines: readonly LineImpact[];
  readonly requests: readonly RequestImpact[];
}

interface Change {
  readonly lineId: string;
  readonly itemName: string;
  readonly from: number;
  readonly to: number;
}

/** A work order of one item names its line on the head; one of several items comes once for each line it serves. */
async function liveOrders(
  tx: DatabaseConnection,
  lineIds: readonly string[],
): Promise<Row[]> {
  if (!lineIds.length) return [];
  const own = await tx.query
    .selectFrom('workOrders')
    .selectAll()
    .where('salesOrderLineId', 'in', [...lineIds])
    .where('status', 'in', LIVE)
    .orderBy('number')
    .execute<Row>();
  return [...own, ...(await linkedRows(tx, lineIds, LIVE))].sort((a, b) =>
    String(a.number).localeCompare(String(b.number)),
  );
}

/**
 * What is made, and what the operations and confirmed job cards already report, cannot be taken back. For a line of an order of
 * several items: the part of that floor the good's other lines do not cover.
 */
async function floorOf(tx: DatabaseConnection, head: Row): Promise<number> {
  const id = String(head.id);
  const productId = text(head.productId);
  const product = productId
    ? await tx.query
        .selectFrom(PRODUCTS)
        .select(['producedQty', 'processLossQty'])
        .where('id', '=', productId)
        .executeTakeFirst<Row>()
    : head;
  let floor =
    numberOf(product?.producedQty) + numberOf(product?.processLossQty);
  let query = tx.query
    .selectFrom('workOrderOperations')
    .select(['id', 'completedQty', 'processLossQty'])
    .where('documentId', '=', id);
  if (productId) query = query.where('workOrderProductId', '=', productId);
  const operations = await query.execute<Row>();
  const cards = await tx.query
    .selectFrom('jobCards')
    .select(['workOrderOperationId', 'forQuantity', 'pendingQty', 'status'])
    .where('workOrderId', '=', id)
    .where('status', 'not in', [...UNCONFIRMED, 'cancelled'])
    .execute<Row>();
  for (const operation of operations) {
    const carded = cards
      .filter(
        (card) => String(card.workOrderOperationId) === String(operation.id),
      )
      .reduce(
        (sum, card) =>
          sum + numberOf(card.forQuantity) - numberOf(card.pendingQty),
        0,
      );
    floor = Math.max(
      floor,
      numberOf(operation.completedQty) + numberOf(operation.processLossQty),
      carded,
    );
  }
  if (productId)
    floor = Math.max(
      floor - (numberOf(head.productQty) - numberOf(head.qty)),
      0,
    );
  return roundTo(floor, 9);
}

/**
 * What the dialog of a change says of a work order (#284). `made`: the pieces already in the finished goods warehouse.
 * `wip`: pieces an operation passed that are not received yet, at the furthest such operation. `issued`: materials are on the
 * shop floor. For a line of an order of several items, no more than that line asks.
 */
async function progressOf(
  tx: DatabaseConnection,
  head: Row,
): Promise<Pick<WorkOrderImpact, 'made' | 'wip' | 'issued'>> {
  const productId = text(head.productId);
  const asked = productId ? numberOf(head.qty) : Infinity;
  const made = Math.min(numberOf(head.producedQty), asked);
  let query = tx.query
    .selectFrom('workOrderOperations')
    .select(['completedQty'])
    .where('documentId', '=', String(head.id))
    .orderBy('sort')
    .orderBy('sequence');
  if (productId) query = query.where('workOrderProductId', '=', productId);
  const operations = await query.execute<Row>();
  let wip: WorkOrderImpact['wip'];
  operations.forEach((row, index) => {
    const qty = roundTo(
      Math.min(numberOf(row.completedQty), asked) - made,
      9,
    );
    if (qty > 0) wip = { qty, step: index + 1 };
  });
  const issued = await tx.query
    .selectFrom('workOrderItems')
    .select(['id'])
    .where('documentId', '=', String(head.id))
    .where('transferredQty', '>', 0)
    .executeTakeFirst<Row>();
  return { made, wip, issued: Boolean(issued) };
}

/**
 * The lines of a confirmed order that still wait on a work order not yet approved, and those short of stock: what the
 * "Đã sản xuất" column says instead of "Không cần làm".
 */
export async function linesWaiting(
  tx: DatabaseConnection,
  orderId: string,
): Promise<{
  readonly waiting: Record<string, { number: string; status: string }[]>;
  readonly short: string[];
}> {
  const lines = await tx.query
    .selectFrom('salesOrderItems')
    .select([
      'id',
      'itemCode',
      'warehouse',
      'stockQty',
      'deliveredQty',
      'conversionFactor',
    ])
    .where('documentId', '=', orderId)
    .execute<Row>();
  const waiting: Record<string, { number: string; status: string }[]> = {};
  for (const order of await liveOrders(
    tx,
    lines.map((line) => String(line.id)),
  )) {
    const status = String(order.status);
    if (![...UNCONFIRMED, 'review'].includes(status)) continue;
    (waiting[String(order.salesOrderLineId)] ??= []).push({
      number: text(order.number) ?? '',
      status,
    });
  }
  const short: string[] = [];
  for (const line of lines) {
    const owed =
      numberOf(line.stockQty) -
      numberOf(line.deliveredQty) * (numberOf(line.conversionFactor) || 1);
    const item = await tx.query
      .selectFrom('items')
      .select(['isStockItem'])
      .where('id', '=', String(line.itemCode))
      .executeTakeFirst<Row>();
    if (!(owed > EPSILON) || !item?.isStockItem) continue;
    let bins = tx.query
      .selectFrom('stockBins')
      .select(['actualQty'])
      .where('itemCode', '=', String(line.itemCode));
    const warehouse = text(line.warehouse);
    if (warehouse) bins = bins.where('warehouse', '=', warehouse);
    const there = (await bins.execute<Row>()).reduce(
      (sum, bin) => sum + numberOf(bin.actualQty),
      0,
    );
    if (there < owed - EPSILON) short.push(String(line.id));
  }
  return { waiting, short };
}

/** The lines of the order and what each would become; `to` null: the whole order is stopped. */
async function changesOf(
  tx: DatabaseConnection,
  orderId: string,
  input: readonly OrderLineInput[] | null,
): Promise<Change[]> {
  const lines = await tx.query
    .selectFrom('salesOrderItems')
    .select(['id', 'itemName', 'qty', 'stockQty', 'conversionFactor'])
    .where('documentId', '=', orderId)
    .orderBy('sort')
    .execute<Row>();
  return lines.map((line) => {
    const from = numberOf(line.stockQty);
    const next = input?.find((row) => row.id === String(line.id));
    const factor = numberOf(line.conversionFactor) || 1;
    return {
      lineId: String(line.id),
      itemName: text(line.itemName) ?? '',
      from,
      to: !next
        ? 0
        : next.qty === undefined
          ? from
          : roundTo(numberOf(next.qty) * factor, 9),
    };
  });
}

/** The lines a question is asked about: fewer than the work orders bring, or more than the order had. */
function affected(
  changes: readonly Change[],
  orders: readonly Row[],
): Change[] {
  return changes.filter((change) => {
    const mine = orders.filter(
      (order) => String(order.salesOrderLineId) === change.lineId,
    );
    if (!mine.length) return false;
    const brought = mine.reduce((sum, order) => sum + numberOf(order.qty), 0);
    return (
      (change.to < change.from - EPSILON && change.to < brought - EPSILON) ||
      (change.to > change.from + EPSILON && change.to > brought + EPSILON)
    );
  });
}

/** The materials the pieces no longer wanted would have taken, by item. */
async function materialsOf(
  tx: DatabaseConnection,
  changes: readonly Change[],
  orders: readonly Row[],
): Promise<Map<string, number>> {
  const out = new Map<string, number>();
  for (const change of changes) {
    const removed = change.from - change.to;
    const bomId = text(
      orders.find((order) => String(order.salesOrderLineId) === change.lineId)
        ?.bomId,
    );
    if (!(removed > EPSILON) || !bomId) continue;
    for (const row of (await explodeBom(tx, bomId, removed)).materials) {
      if (!row.includeItemInManufacturing) continue;
      out.set(
        row.itemId,
        roundTo((out.get(row.itemId) ?? 0) + row.stockQty, 9),
      );
    }
  }
  return out;
}

/** The requests "Yêu cầu nguyên liệu" made from this order (`makeRawMaterialRequest` names the order in the note). */
async function requestsOf(
  tx: DatabaseConnection,
  orderId: string,
  less: ReadonlyMap<string, number> | null,
): Promise<
  (RequestImpact & {
    readonly writes: { id: string; qty: number; stockQty: number }[];
  })[]
> {
  const order = await tx.query
    .selectFrom('salesOrders')
    .select(['number'])
    .where('id', '=', orderId)
    .executeTakeFirst<Row>();
  const number = text(order?.number);
  if (!number) return [];
  const heads = await tx.query
    .selectFrom('materialRequests')
    .select(['id', 'number', 'status'])
    .where('remarks', '=', `Từ đơn bán hàng ${number}`)
    .where('status', '!=', 'cancelled')
    .orderBy('number')
    .execute<Row>();
  const left = less ? new Map(less) : null;
  const out = [];
  for (const head of heads) {
    const rows = await tx.query
      .selectFrom('materialRequestItems')
      .select([
        'id',
        'itemCode',
        'itemName',
        'uom',
        'qty',
        'stockQty',
        'conversionFactor',
      ])
      .where('documentId', '=', String(head.id))
      .orderBy('sort')
      .execute<Row>();
    const draft = UNCONFIRMED.includes(String(head.status));
    const writes: { id: string; qty: number; stockQty: number }[] = [];
    const shown: { itemName: string; uom: string; from: number; to: number }[] =
      [];
    for (const row of rows) {
      const item = String(row.itemCode);
      const stock = numberOf(row.stockQty);
      const off = left ? Math.min(left.get(item) ?? 0, stock) : stock;
      if (!(off > EPSILON)) continue;
      if (left && draft)
        left.set(item, roundTo((left.get(item) ?? 0) - off, 9));
      const factor = numberOf(row.conversionFactor) || 1;
      const stockQty = roundTo(stock - off, 9);
      const qty = roundTo(stockQty / factor, 9);
      writes.push({ id: String(row.id), qty, stockQty });
      const uom = await tx.query
        .selectFrom('uoms')
        .select(['name'])
        .where('id', '=', String(row.uom))
        .executeTakeFirst<Row>();
      shown.push({
        itemName: text(row.itemName) ?? '',
        uom: text(uom?.name) ?? '',
        from: numberOf(row.qty),
        to: qty,
      });
    }
    if (shown.length)
      out.push({
        id: String(head.id),
        number: text(head.number),
        draft,
        rows: shown,
        writes,
      });
  }
  return out;
}

/**
 * Lowering or stopping the work orders of an order follows the right on the order (the route and the order's own step
 * check it): the server writes them on the person's behalf.
 */
const following = <T>(work: () => Promise<T>): Promise<T> =>
  asSystemWrite([WORK_ORDER, JOB_CARD], work);

async function may(
  deps: CommandDeps,
  caller: DocumentCaller,
  id: string,
  status: string,
): Promise<boolean> {
  const type = deps.registry.get(WORK_ORDER);
  if (!type) return false;
  // One waiting for approval goes back to its maker and is rewritten: it takes both rights.
  const actions = UNCONFIRMED.includes(status)
    ? ['update']
    : status === 'review'
      ? ['submit', 'update']
      : ['submit'];
  for (const action of actions)
    if (!(await deps.documents().canAct(caller, type, id, action)))
      return false;
  return true;
}

/** A change written straight to a work order asks the same right as confirming it. */
async function assertMay(
  deps: CommandDeps,
  caller: DocumentCaller,
  head: Row,
): Promise<void> {
  if (!(await may(deps, caller, String(head.id), String(head.status))))
    throw new DocumentError(
      'ACTION_DENIED',
      'You may not change this work order.',
    );
}

/** What the change would touch; no lines when no work order is concerned (then the screen asks nothing). */
export async function orderImpact(
  tx: DatabaseConnection,
  deps: CommandDeps,
  caller: DocumentCaller,
  orderId: string,
  input: readonly OrderLineInput[] | null,
): Promise<OrderImpact> {
  const changes = await changesOf(tx, orderId, input);
  const orders = await liveOrders(
    tx,
    changes.map((change) => change.lineId),
  );
  const asked = input
    ? affected(changes, orders)
    : changes.filter((change) =>
        orders.some(
          (order) => String(order.salesOrderLineId) === change.lineId,
        ),
      );
  if (!asked.length) return { lines: [], requests: [] };
  const ownerIds = [
    ...new Set(orders.flatMap((order) => text(order.ownerId) ?? [])),
  ];
  const people = ownerIds.length
    ? await tx.query
        .selectFrom('user')
        .select(['id', 'name'])
        .where('id', 'in', ownerIds)
        .execute<Row>()
    : [];
  const names = new Map(
    people.map((row) => [String(row.id), text(row.name) ?? '']),
  );
  const lines: LineImpact[] = [];
  for (const change of asked) {
    const workOrders: WorkOrderImpact[] = [];
    for (const order of orders.filter(
      (row) => String(row.salesOrderLineId) === change.lineId,
    )) {
      const owner = text(order.ownerId);
      workOrders.push({
        id: String(order.id),
        number: text(order.number),
        owner: owner ? { id: owner, name: names.get(owner) ?? '' } : null,
        status: String(order.status),
        qty: numberOf(order.qty),
        ...(await progressOf(tx, order)),
        floor: await floorOf(tx, order),
        // More pieces make a new work order under the caller's own right.
        allowed:
          !input ||
          change.to < change.from ||
          (await may(deps, caller, String(order.id), String(order.status))),
        shared: (await sizeOf(tx, String(order.id))).products > 1,
      });
    }
    lines.push({ ...change, workOrders });
  }
  const requests = await requestsOf(
    tx,
    orderId,
    input ? await materialsOf(tx, asked, orders) : null,
  );
  return {
    lines,
    requests: await Promise.all(
      requests.map(async ({ writes: _writes, ...rest }) =>
        rest.draft && !(await mayRequest(deps, caller, rest.id))
          ? { ...rest, draft: false, locked: true }
          : rest,
      ),
    ),
  };
}

/** Deleting or lowering a draft material request stays the person's own right. */
async function mayRequest(
  deps: CommandDeps,
  caller: DocumentCaller,
  id: string,
): Promise<boolean> {
  const type = deps.registry.get(MATERIAL_REQUEST);
  if (!type) return false;
  return (
    (await deps.documents().canAct(caller, type, id, 'update')) &&
    (await deps.documents().canAct(caller, type, id, 'delete'))
  );
}

/**
 * The owners the screen's own comment cannot reach (the caller does not see the work order, or it was a draft now
 * removed) get a notice, one a person.
 */
async function noticesFor(
  tx: DatabaseConnection,
  deps: CommandDeps,
  caller: DocumentCaller,
  orderId: string,
  step: OrderStep,
  orders: readonly Row[],
  touched: readonly string[],
): Promise<OrderWorkNotice[]> {
  const byOwner = new Map<string, { id: string; number: string }[]>();
  for (const id of new Set(touched)) {
    const order = orders.find((row) => String(row.id) === id);
    const owner = text(order?.ownerId);
    if (!owner || owner === caller.userId) continue;
    const there = await tx.query
      .selectFrom('workOrders')
      .select(['id'])
      .where('id', '=', id)
      .executeTakeFirst<Row>();
    if (there && (await deps.documents().canView(caller, WORK_ORDER, id)))
      continue;
    const list = byOwner.get(owner) ?? [];
    list.push({ id: there ? id : '', number: text(order?.number) ?? '' });
    byOwner.set(owner, list);
  }
  if (!byOwner.size) return [];
  const head = await tx.query
    .selectFrom('salesOrders')
    .select(['number'])
    .where('id', '=', orderId)
    .executeTakeFirst<Row>();
  const actor = await tx.query
    .selectFrom('user')
    .select(['name'])
    .where('id', '=', caller.userId)
    .executeTakeFirst<Row>();
  const at = Date.now();
  return [...byOwner].map(([userId, list]) => ({
    key: `orderWork:${orderId}:${at}:${userId}`,
    userId,
    orderId,
    step,
    order: text(head?.number) ?? '',
    actor: text(actor?.name) ?? '',
    orders: list.map((one) => one.number).join(', '),
    path:
      list.length === 1 && list[0].id
        ? `/manufacturing/work-orders/${list[0].id}`
        : '/manufacturing/work-orders',
  }));
}

/** The draft job cards share what the confirmed ones leave; one with nothing left goes. `rows`: only those operation rows. */
async function trimCards(
  tx: DatabaseConnection,
  deps: CommandDeps,
  caller: DocumentCaller,
  orderId: string,
  target: number,
  rows?: readonly string[],
): Promise<void> {
  const cards = (
    await tx.query
      .selectFrom('jobCards')
      .select([
        'id',
        'workOrderOperationId',
        'forQuantity',
        'pendingQty',
        'status',
      ])
      .where('workOrderId', '=', orderId)
      .where('status', '!=', 'cancelled')
      .orderBy('number')
      .execute<Row>()
  ).filter((card) => !rows || rows.includes(String(card.workOrderOperationId)));
  const used = new Map<string, number>();
  const take = (card: Row, qty: number): void => {
    const key = String(card.workOrderOperationId);
    used.set(key, (used.get(key) ?? 0) + qty);
  };
  for (const card of cards)
    if (!UNCONFIRMED.includes(String(card.status)))
      take(card, numberOf(card.forQuantity) - numberOf(card.pendingQty));
  for (const card of cards) {
    if (!UNCONFIRMED.includes(String(card.status))) continue;
    const room = roundTo(
      target - (used.get(String(card.workOrderOperationId)) ?? 0),
      9,
    );
    const qty = Math.min(numberOf(card.forQuantity), room);
    if (!(qty > EPSILON)) {
      await deps.documents().remove(caller, JOB_CARD, String(card.id));
      continue;
    }
    take(card, qty);
    await tx.query
      .updateTable('jobCards')
      .set({ forQuantity: qty })
      .where('id', '=', String(card.id))
      .execute();
  }
}

/**
 * A work order waiting for approval cannot be changed under its approvers: it goes back to who sent it, who is told, and is
 * changed there; they send it again.
 */
async function sendBack(
  tx: DatabaseConnection,
  deps: CommandDeps,
  caller: DocumentCaller,
  row: Row,
): Promise<Row> {
  if (row.status !== 'review') return row;
  await assertMay(deps, caller, row);
  await deps
    .engine()
    .approvalGate()
    .sendBack?.(tx, {
      type: WORK_ORDER,
      id: String(row.id),
      actorId: caller.userId,
    });
  const head = await headOf(tx, String(row.id));
  return { ...row, status: head.status };
}

/** Lowers one line of a work order of several items; the other goods and lines are left as they are. */
async function lowerProduct(
  tx: DatabaseConnection,
  deps: CommandDeps,
  caller: DocumentCaller,
  row: Row,
  target: number,
): Promise<void> {
  const id = String(row.id);
  if (!UNCONFIRMED.includes(String(row.status)))
    await assertMay(deps, caller, row);
  const floor = await floorOf(tx, row);
  const operations = await operationIds(tx, String(row.productId));
  const left = await lowerLink(tx, row, target, floor);
  await trimCards(tx, deps, caller, id, left.qty, operations);
  await settleProducts(tx, id, left.productId, left.qty, caller.userId);
  await deps.audit()?.record(tx, {
    ...(sourceChange() ? { reason: sourceChange() } : {}),
    category: 'data',
    action: 'record.update',
    objectType: WORK_ORDER,
    objectId: id,
    objectLabel: text(row.number) ?? undefined,
    changes: {
      fields: { qty: { from: numberOf(row.productQty), to: left.qty } },
    },
  });
  await deps.engine().settle(tx, [docKey(WORK_ORDER, id)], {
    type: WORK_ORDER,
    id,
    number: text(row.number),
  });
}

/** The good's quantity as it is now: an earlier line of the same write may have lowered it. */
async function fresh(tx: DatabaseConnection, row: Row): Promise<Row> {
  const product = await tx.query
    .selectFrom(PRODUCTS)
    .select(['qty'])
    .where('id', '=', String(row.productId))
    .executeTakeFirst<Row>();
  return { ...row, productQty: numberOf(product?.qty) };
}

/** The work order's own head, without what a line's view of it replaced. */
async function headOf(tx: DatabaseConnection, id: string): Promise<Row> {
  return (await tx.query
    .selectFrom('workOrders')
    .selectAll()
    .where('id', '=', id)
    .executeTakeFirst<Row>())!;
}

/** Stops the whole work order; a draft removed takes its links along. */
async function stopWhole(
  tx: DatabaseConnection,
  deps: CommandDeps,
  caller: DocumentCaller,
  id: string,
  reason: string,
): Promise<void> {
  const head = await headOf(tx, id);
  const { linkIds } = await sizeOf(tx, id);
  await stop(tx, deps, caller, head, reason);
  if (UNCONFIRMED.includes(String(head.status))) await unlink(tx, id, linkIds);
}

/** Lowers a confirmed work order: the materials, operations, draft job cards and costs shrink with the quantity. */
async function lower(
  tx: DatabaseConnection,
  deps: CommandDeps,
  caller: DocumentCaller,
  head: Row,
  target: number,
): Promise<void> {
  const id = String(head.id);
  const ratio = target / numberOf(head.qty);
  const scaled = (value: unknown): number =>
    roundTo(numberOf(value) * ratio, 9);
  for (const row of await tx.query
    .selectFrom('workOrderItems')
    .select(['id', 'requiredQty', 'requiredStockQty'])
    .where('documentId', '=', id)
    .execute<Row>())
    await tx.query
      .updateTable('workOrderItems')
      .set({
        requiredQty: scaled(row.requiredQty),
        requiredStockQty: scaled(row.requiredStockQty),
      })
      .where('id', '=', String(row.id))
      .execute();
  let planned = 0;
  for (const row of await tx.query
    .selectFrom('workOrderOperations')
    .select(['id', 'timeInMins', 'plannedOperatingCost'])
    .where('documentId', '=', id)
    .execute<Row>()) {
    const cost = scaled(row.plannedOperatingCost);
    planned += cost;
    await tx.query
      .updateTable('workOrderOperations')
      .set({ timeInMins: scaled(row.timeInMins), plannedOperatingCost: cost })
      .where('id', '=', String(row.id))
      .execute();
  }
  await trimCards(tx, deps, caller, id, target);
  const total = roundTo(
    numberOf(head.additionalOperatingCost) +
      (numberOf(head.actualOperatingCost) || planned),
    9,
  );
  await tx.query
    .updateTable('workOrders')
    .set({
      qty: target,
      plannedOperatingCost: roundTo(planned, 9),
      totalOperatingCost: total,
      updatedById: caller.userId,
      updatedAt: new Date(),
    })
    .where('id', '=', id)
    .execute();
  await deps.audit()?.record(tx, {
    ...(sourceChange() ? { reason: sourceChange() } : {}),
    category: 'data',
    action: 'record.update',
    objectType: WORK_ORDER,
    objectId: id,
    objectLabel: text(head.number) ?? undefined,
    changes: { fields: { qty: { from: numberOf(head.qty), to: target } } },
  });
  await deps.engine().settle(tx, [docKey(WORK_ORDER, id)], {
    type: WORK_ORDER,
    id,
    number: text(head.number),
  });
}

/** "Dừng lệnh": a draft is deleted, a confirmed one with nothing done is cancelled, one with work done is closed. */
async function stop(
  tx: DatabaseConnection,
  deps: CommandDeps,
  caller: DocumentCaller,
  head: Row,
  reason: string,
): Promise<void> {
  const id = String(head.id);
  const documents = deps.documents();
  if (UNCONFIRMED.includes(String(head.status))) {
    await documents.remove(caller, WORK_ORDER, id);
    return;
  }
  const issued = await tx.query
    .selectFrom('workOrderItems')
    .select(['id'])
    .where('documentId', '=', id)
    .where('transferredQty', '>', 0)
    .executeTakeFirst<Row>();
  const done = Boolean(issued) || (await floorOf(tx, head)) > 0;
  await documents.transition(
    caller,
    WORK_ORDER,
    id,
    done ? 'close' : 'cancel',
    { reason },
  );
}

/** Runs the choices on the work orders of the changed lines. Inside the caller's transaction, joined. */
async function applyLines(
  tx: DatabaseConnection,
  deps: CommandDeps,
  caller: DocumentCaller,
  orderId: string,
  changes: readonly Change[],
  choice: WorkChoice,
  reason: string,
): Promise<string[]> {
  const orders = await liveOrders(
    tx,
    changes.map((change) => change.lineId),
  );
  const touched: string[] = [];
  for (const change of affected(changes, orders)) {
    const action = choice.lines?.find(
      (row) => row.lineId === change.lineId,
    )?.action;
    if (!action || action === 'keep' || action === 'later') continue;
    const mine = orders.filter(
      (order) => String(order.salesOrderLineId) === change.lineId,
    );
    const brought = mine.reduce((sum, order) => sum + numberOf(order.qty), 0);
    if (action === 'add') {
      if (change.to <= brought + EPSILON) continue;
      await refreshSalesOrderLine(tx, change.lineId);
      const made = await makeWorkOrders(tx, deps, caller, orderId, [
        { lineId: change.lineId, qty: roundTo(change.to - brought, 9) },
      ]);
      touched.push(...made.map((row) => row.id));
      continue;
    }
    // The newest work order gives way first.
    let excess = roundTo(brought - change.to, 9);
    await following(async () => {
      for (const found of [...mine].reverse()) {
        if (action === 'reduce' && !(excess > EPSILON)) break;
        const id = String(found.id);
        await lockEntries(tx, [docKey(WORK_ORDER, id)]);
        const order = found.productId ? await fresh(tx, found) : found;
        const qty = numberOf(order.qty);
        const floor = await floorOf(tx, order);
        const target =
          action === 'stop' ? 0 : Math.max(roundTo(qty - excess, 9), floor);
        if (target >= qty - EPSILON && action !== 'stop') continue;
        excess = roundTo(excess - (qty - target), 9);
        if (order.productId) {
          const size = await sizeOf(tx, id);
          // Nothing else on the work order: it stops as a whole, as an order of one item does.
          if (
            (action === 'stop' || !(target > EPSILON)) &&
            size.products === 1 &&
            size.linkIds.length === 1
          )
            await stopWhole(tx, deps, caller, id, reason);
          else
            await lowerProduct(
              tx,
              deps,
              caller,
              await sendBack(tx, deps, caller, order),
              action === 'stop' ? 0 : target,
            );
          touched.push(id);
          continue;
        }
        if (!(target > EPSILON)) await stop(tx, deps, caller, order, reason);
        else if (action === 'stop') await stop(tx, deps, caller, order, reason);
        else if ([...UNCONFIRMED, 'review'].includes(String(order.status))) {
          await sendBack(tx, deps, caller, order);
          await deps
            .documents()
            .update(caller, WORK_ORDER, id, { qty: target });
        } else {
          await assertMay(deps, caller, order);
          await lower(tx, deps, caller, order, target);
        }
        touched.push(id);
      }
    });
  }
  return touched;
}

async function lowerRequests(
  tx: DatabaseConnection,
  deps: CommandDeps,
  caller: DocumentCaller,
  requests: Awaited<ReturnType<typeof requestsOf>>,
  chosen: readonly string[],
): Promise<void> {
  for (const request of requests) {
    if (!request.draft || !chosen.includes(request.id)) continue;
    const total = await tx.query
      .selectFrom('materialRequestItems')
      .select(['id'])
      .where('documentId', '=', request.id)
      .execute<Row>();
    const gone = request.writes.filter((row) => !(row.stockQty > EPSILON));
    // The person's own right to delete or change the request.
    if (gone.length === total.length) {
      if (!(await mayRequest(deps, caller, request.id))) continue;
      await deps.documents().remove(caller, MATERIAL_REQUEST, request.id);
      continue;
    }
    const type = deps.registry.get(MATERIAL_REQUEST);
    if (
      !type ||
      !(await deps.documents().canAct(caller, type, request.id, 'update'))
    )
      continue;
    for (const row of request.writes)
      if (row.stockQty > EPSILON)
        await tx.query
          .updateTable('materialRequestItems')
          .set({ qty: row.qty, stockQty: row.stockQty })
          .where('id', '=', row.id)
          .execute();
      else
        await tx.query
          .deleteFrom('materialRequestItems')
          .where('id', '=', row.id)
          .execute();
  }
}

/**
 * "Sửa đơn" with its work: the lines, then the chosen actions on the work orders and draft requests, one transaction.
 * The end day of a work order that followed the delivery day follows the new one. Returns the work orders touched.
 */
export async function updateOrderWithWork(
  tx: DatabaseConnection,
  deps: CommandDeps,
  caller: DocumentCaller,
  orderId: string,
  input: readonly OrderLineInput[],
  rights: SalesRights,
  choice: WorkChoice,
  tell?: (notices: OrderWorkNotice[]) => Promise<void>,
): Promise<string[]> {
  const changes = await changesOf(tx, orderId, input);
  const orders = await liveOrders(
    tx,
    changes.map((change) => change.lineId),
  );
  const asked = affected(changes, orders);
  const requests = choice.requests?.length
    ? await requestsOf(tx, orderId, await materialsOf(tx, asked, orders))
    : [];
  const days = async () => {
    const head = await tx.query
      .selectFrom('salesOrders')
      .select(['deliveryDate'])
      .where('id', '=', orderId)
      .executeTakeFirst<Row>();
    const lines = await tx.query
      .selectFrom('salesOrderItems')
      .select(['id', 'deliveryDate'])
      .where('documentId', '=', orderId)
      .execute<Row>();
    return new Map(
      lines.map((line) => [
        String(line.id),
        dateText(line.deliveryDate) ?? dateText(head?.deliveryDate),
      ]),
    );
  };
  const before = await days();
  await updateOrderItems(tx, deps, caller, orderId, input, rights);
  const after = await days();
  for (const order of orders) {
    const lineId = String(order.salesOrderLineId);
    const was = before.get(lineId);
    const now = after.get(lineId);
    if (now && was && was !== now && dateText(order.expectedEndDate) === was)
      await tx.query
        .updateTable('workOrders')
        .set({ expectedEndDate: now })
        .where('id', '=', String(order.id))
        .execute();
  }
  const head = await tx.query
    .selectFrom('salesOrders')
    .select(['number'])
    .where('id', '=', orderId)
    .executeTakeFirst<Row>();
  const why = `Đơn bán ${text(head?.number) ?? ''} ${changes.some((change) => !(change.to > EPSILON)) ? 'bỏ mặt hàng' : 'đổi số lượng'}`;
  return deps.documents().join(tx, async () => {
    const touched = await asSourceChange(why, () =>
      // Making new work orders ("add") stays under the caller's own rights.
      applyLines(tx, deps, caller, orderId, changes, choice, why),
    );
    await tell?.(
      await noticesFor(tx, deps, caller, orderId, 'change', orders, touched),
    );
    await lowerRequests(tx, deps, caller, requests, choice.requests ?? []);
    for (const change of changes)
      await refreshSalesOrderLine(tx, change.lineId);
    return touched;
  });
}

/**
 * Cancels or closes the order with its work: "stop" stops the work orders, "keep" lets them run without the order. One
 * transaction with the order's own step, so a refusal of either leaves both as they were.
 */
export async function endOrderWithWork(
  tx: DatabaseConnection,
  deps: CommandDeps,
  caller: DocumentCaller,
  orderId: string,
  step: 'cancel' | 'close',
  reason: string,
  work: 'stop' | 'keep',
  chosenRequests: readonly string[],
  tell?: (notices: OrderWorkNotice[]) => Promise<void>,
): Promise<string[]> {
  await lockEntries(tx, [docKey(SALES_ORDER, orderId)]);
  const changes = await changesOf(tx, orderId, null);
  const orders = await liveOrders(
    tx,
    changes.map((change) => change.lineId),
  );
  const requests = chosenRequests.length
    ? await requestsOf(tx, orderId, null)
    : [];
  const sales = await tx.query
    .selectFrom('salesOrders')
    .select(['number'])
    .where('id', '=', orderId)
    .executeTakeFirst<Row>();
  // What the work order's log says: which order, and why.
  const why = `Đơn bán ${text(sales?.number) ?? ''} ${step === 'cancel' ? 'bị huỷ' : 'bị đóng'}: ${reason}`;
  /** A work order that lets go of its sales order says so in its log. */
  const released = async (id: string, order: Row): Promise<void> => {
    await deps.audit()?.record(tx, {
      reason: why,
      category: 'data',
      action: 'record.update',
      objectType: WORK_ORDER,
      objectId: id,
      objectLabel: text(order.number) ?? undefined,
      changes: {
        fields: { salesOrderId: { from: orderId, to: null } },
      },
    });
  };
  const end = async (): Promise<string[]> => {
    const touched: string[] = [];
    for (const [id, mine] of new Map(
      orders.map((order) => [
        String(order.id),
        orders.filter((row) => row.id === order.id),
      ]),
    )) {
      const order = mine[0];
      await lockEntries(tx, [docKey(WORK_ORDER, id)]);
      if (order.productId) {
        const size = await sizeOf(tx, id);
        if (work === 'keep') {
          await assertMay(deps, caller, order);
          await unlink(
            tx,
            id,
            mine.map((row) => String(row.linkId)),
          );
          await released(id, order);
        }
        // Everything on the work order is for this sales order: it stops as a whole. Else only this order's goods.
        else if (
          size.linkIds.length === mine.length &&
          size.products <= new Set(mine.map((row) => row.productId)).size
        )
          await stopWhole(tx, deps, caller, id, why);
        else
          for (const row of mine)
            await lowerProduct(
              tx,
              deps,
              caller,
              await sendBack(tx, deps, caller, await fresh(tx, row)),
              0,
            );
      } else if (work === 'stop') await stop(tx, deps, caller, order, why);
      else {
        // Running on for stock: the order lets go of it.
        await assertMay(deps, caller, order);
        await tx.query
          .updateTable('workOrders')
          .set({
            salesOrderId: null,
            salesOrderLineId: null,
            updatedAt: new Date(),
          })
          .where('id', '=', id)
          .execute();
        await released(id, order);
      }
      touched.push(id);
    }
    await lowerRequests(tx, deps, caller, requests, chosenRequests);
    for (const change of changes)
      await refreshSalesOrderLine(tx, change.lineId);
    return touched;
  };
  return deps.documents().join(tx, async () => {
    // Who may not take this step of the order writes nothing to its work orders.
    const type = deps.registry.get(SALES_ORDER);
    if (!type || !(await deps.documents().canAct(caller, type, orderId, step)))
      throw new DocumentError(
        'ACTION_DENIED',
        `You may not ${step} this order.`,
      );
    const touched = await asSourceChange(why, () => following(end));
    await deps
      .documents()
      .transition(caller, SALES_ORDER, orderId, step, { reason });
    await tell?.(
      await noticesFor(tx, deps, caller, orderId, step, orders, touched),
    );
    return touched;
  });
}
