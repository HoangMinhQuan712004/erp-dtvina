/* eslint-disable @typescript-eslint/no-unsafe-assignment, @typescript-eslint/no-unsafe-member-access -- raw knex rows, narrowed by numberOf() */

import type { DatabaseConnection } from '@nocobase/db';
import type { Knex } from 'knex';

import { AccountingError } from '../accounting/errors.js';

import { stepsOf, upstreamLoss } from './job-card.js';
import { directPredecessors, graphLoss, isGraph } from './operation-graph.js';
import { dateText, flag } from '../accounting/records.js';
import { upWhole, wholeUnitsOf } from '../catalogs/uom.js';
import { COUNTED_STATUSES } from '../process/declaration.js';
import { readStockContext } from '../stock/context.js';
import { estimatedRate } from '../stock/entry.js';
import type { StockEntryDraft, StockVoucher } from '../stock/ledger.js';
import { parseSerials } from '../stock/serials.js';
import { timeNow, timeText } from '../stock/voucher-common.js';
import {
  CONSUMPTION_COLLECTION,
  CONSUMPTION_ITEMS_COLLECTION,
} from './consumption.js';
import {
  ORDER_OPEN,
  fillUnit,
  numberOf,
  lockOrder,
  readOrder,
  roundTo,
  rowsOf,
  settlePostingMoment,
  stockQtyOf,
  text,
  transferredFor,
  type Order,
  type Row,
} from './material-common.js';
import { issuedLots, splitByLot } from './issued-lots.js';
import {
  isMulti,
  salesLinesOf,
  refreshSalesOrderLines,
  sliceFor,
} from './work-order-products.js';
import { materialError } from './material-errors.js';
import { entryCostParts } from './operating-cost.js';
import { readManufacturingSettings } from './settings.js';

/**
 * The finished goods entry (Phiếu nhập thành phẩm; docs/design/san-xuat-fields/dot-5-nhap-thanh-pham.md, ERPNext stock entry "Manufacture",
 * `S/services/manufacturing.py`): the material the workshop used goes out of the workshop's stock, the finished good comes in at what it
 * cost, the order counts what it made. The one finished good line is the head's own fields: `fgCompletedQty` what was made, `processLossQty`
 * what was lost in making it, `fgQty = fgCompletedQty - processLossQty` what reaches the warehouse (`add_finished_goods`, :148-150).
 */

export const ENTRY_COLLECTION = 'manufactureEntries';
export const ENTRY_ITEMS_COLLECTION = 'manufactureEntryItems';
export const ENTRY_COSTS_COLLECTION = 'manufactureEntryCosts';
export const MANUFACTURE_ENTRY = 'manufactureEntry';

const EPS = 1e-9;

/** What an order has still to make: its quantity less what was made and lost. */
export const remainingQty = (order: Order): number =>
  roundTo(
    numberOf(order.head.qty) -
      numberOf(order.head.producedQty) -
      numberOf(order.head.processLossQty),
    9,
  );

/**
 * The loss the operations of the order booked before its finished goods (ERPNext `mapper.get_upstream_process_loss`:514-540): per
 * sequence, the loss of its rows, each capped at what the previous sequence left less what this one completed; a sequence
 * leaves the least completed quantity of its rows.
 */
export function upstreamLossOf(order: Order): number {
  if (!order.head.withOperations) return 0;
  const steps = stepsOf(order.operations);
  if (isGraph(steps))
    return roundTo(
      graphLoss(
        directPredecessors(steps),
        order.operations.map((row) => ({
          completed: numberOf(row.completedQty),
          loss: numberOf(row.processLossQty),
        })),
      ).end,
      9,
    );
  const bySequence = new Map<number, Row[]>();
  for (const operation of order.operations) {
    const key = numberOf(operation.sequence);
    bySequence.set(key, [...(bySequence.get(key) ?? []), operation]);
  }
  let loss = 0;
  let available: number | null = null;
  for (const key of [...bySequence.keys()].sort((a, b) => a - b)) {
    const rows = bySequence.get(key)!;
    loss += Math.max(
      ...rows.map((row) =>
        available === null
          ? numberOf(row.processLossQty)
          : Math.min(
              numberOf(row.processLossQty),
              Math.max(available - numberOf(row.completedQty), 0),
            ),
      ),
    );
    available = Math.min(...rows.map((row) => numberOf(row.completedQty)));
  }
  return roundTo(loss, 9);
}

/**
 * The loss a new entry carries by default: what the operations lost and no entry has booked yet (ERPNext
 * `stock_entry.get_pending_process_loss_qty`:2290-2299). With it the entry already says "made 300, lost 10, 290 arrive".
 */
export const pendingLossQty = (order: Order): number =>
  Math.max(
    roundTo(upstreamLossOf(order) - numberOf(order.head.processLossQty), 9),
    0,
  );

/**
 * The order an entry is of: the order itself, or for one that makes several items the slice of the finished good the entry names,
 * else of the first that still has something to make.
 */
export function entryOrder(order: Order, productId: string | null): Order {
  if (!isMulti(order)) return order;
  const open = order.products!.find(
    (row) =>
      roundTo(
        numberOf(row.qty) -
          numberOf(row.producedQty) -
          numberOf(row.processLossQty),
        9,
      ) > 0,
  );
  const found = sliceFor(
    order,
    productId ?? String((open ?? order.products![0]).id),
  );
  if (!found)
    throw new AccountingError(
      'ACCOUNTING_MFG_WO_PRODUCT',
      'This finished good is not one of the work order.',
      'workOrderProductId',
    );
  return found;
}

const targetOf = (row: Row, order: Order): Row | undefined =>
  order.items.find((item) => item.id === text(row.workOrderItemId)) ??
  order.items.find((item) => item.itemId === text(row.itemId));

/** The warehouse the material is taken from: the workshop, or the order's own source when the order skips the transfer. */
const takeFrom = (item: Row | undefined, order: Order): string | null =>
  order.head.skipTransfer
    ? (text(item?.sourceWarehouseId) ?? text(order.head.sourceWarehouseId))
    : text(order.head.wipWarehouseId);

/**
 * The material rows an entry for `fgQty` of the order carries by default (`add_raw_materials_based_on_work_order` :704, and
 * `add_raw_materials_based_on_transfer` :931 for the setting "Theo số đã chuyển"): by the bill, each row's requirement scaled to the
 * quantity made; by what was transferred, what is left in the workshop of each row, all of it when this entry finishes what was
 * transferred (the last entry uses the rest) and its share otherwise. The rows are the starting point: a person lowers them to what was used.
 */
export async function defaultEntryRows(
  tx: DatabaseConnection,
  orderId: string,
  fgQty: number,
  productId: string | null = null,
): Promise<Row[]> {
  const order = entryOrder(await readOrder(tx, orderId), productId);
  const settings = await readManufacturingSettings(tx);
  const qty = numberOf(order.head.qty);
  const rows: Row[] = [];
  const written = settings.materialConsumption
    ? await onConsumptionPapers(tx, orderId)
    : new Set<string>();
  const done =
    numberOf(order.head.producedQty) + numberOf(order.head.processLossQty);
  const toMake = qty - done;
  const coveredFg = roundTo(
    transferredFor(order).transferred -
      numberOf(order.head.producedQty) -
      numberOf(order.head.processLossQty),
    9,
  );
  // A unit that takes whole numbers is filled rounded up, as ERPNext fills the entry (`must_be_whole_number`): 2,52
  // tins of a can would refuse to be confirmed.
  const units = [
    ...new Set(order.items.map((item) => String(item.stockUomId))),
  ];
  const whole = new Set(
    (units.length
      ? await tx.query
          .selectFrom('uoms')
          .select(['id', 'wholeNumber'])
          .where('id', 'in', units)
          .execute<Row>()
      : []
    )
      .filter((unit) => flag(unit.wholeNumber))
      .map((unit) => String(unit.id)),
  );
  for (const item of order.items) {
    if (item.includeItemInManufacturing === false) continue;
    let take: number;
    if (settings.backflushRawMaterialsBasedOn === 'transferred') {
      const left = roundTo(
        numberOf(item.transferredQty) -
          numberOf(item.returnedQty) -
          numberOf(item.consumedQty),
        9,
      );
      if (left <= 0) continue;
      take =
        coveredFg > 0 && fgQty < coveredFg - EPS
          ? roundTo((left * fgQty) / coveredFg, 9)
          : left;
    } else {
      take =
        qty > 0
          ? roundTo((numberOf(item.requiredStockQty) * fgQty) / qty, 9)
          : 0;
      // What a consumption paper already took is not taken again: of such a material the entry takes its share of
      // what is still unused, never more than the bill asks (`add_unconsumed_raw_materials`, manufacturing.py:674).
      // A material on no consumption paper is taken exactly as with the setting off.
      if (
        (written.has(String(item.id)) || written.has(String(item.itemId))) &&
        toMake > 0
      )
        take = Math.min(
          take,
          roundTo(
            (Math.max(
              numberOf(item.requiredStockQty) - numberOf(item.consumedQty),
              0,
            ) *
              fgQty) /
              toMake,
            9,
          ),
        );
    }
    if (take <= 0) continue;
    if (whole.has(String(item.stockUomId))) {
      // By the bill, whole units are rounded on all that was made, not paper by paper: two halves of one carton take one.
      take =
        settings.backflushRawMaterialsBasedOn === 'transferred'
          ? upWhole(take, true)
          : Math.max(
              0,
              roundTo(
                upWhole(
                  qty > 0
                    ? (numberOf(item.requiredStockQty) * (done + fgQty)) / qty
                    : 0,
                  true,
                ) - numberOf(item.consumedQty),
                9,
              ),
            );
      // Rounding up never fills more than the workshop still holds of what was issued.
      const held = roundTo(
        numberOf(item.transferredQty) -
          numberOf(item.returnedQty) -
          numberOf(item.consumedQty),
        9,
      );
      if (!order.head.skipTransfer && held > 0) take = Math.min(take, held);
      // All the whole units of the need are used already.
      if (take <= 0) continue;
    }
    rows.push({
      itemId: item.itemId,
      itemName: item.itemName,
      qty: take,
      uomId: item.stockUomId,
      workOrderItemId: item.id,
      sourceWarehouseId: takeFrom(item, order),
    });
  }
  // Of a material kept by lot, the lots the storekeeper issued to this order.
  return splitByLot(rows, await issuedLots(tx, orderId, order.items));
}

/** The rows of the order (or, for a line that names none, the items) on a confirmed consumption paper. */
async function onConsumptionPapers(
  tx: DatabaseConnection,
  orderId: string,
): Promise<Set<string>> {
  const papers = await tx.query
    .selectFrom(CONSUMPTION_COLLECTION)
    .select(['id'])
    .where('workOrderId', '=', orderId)
    .where('status', 'in', [...COUNTED_STATUSES])
    .execute<Row>();
  const out = new Set<string>();
  for (const paper of papers)
    for (const line of await rowsOf(
      tx,
      CONSUMPTION_ITEMS_COLLECTION,
      String(paper.id),
    ))
      out.add(String(line.workOrderItemId ?? line.itemId));
  return out;
}

/** The work order's operating cost this entry takes: its share by quantity, never more than is left of it (`add_additional_cost`, :1279). */
async function operatingShare(
  tx: DatabaseConnection,
  order: Order,
  entryId: string,
  fgCompletedQty: number,
): Promise<number> {
  const total = numberOf(order.head.totalOperatingCost);
  const qty = numberOf(order.head.qty);
  if (total <= 0 || qty <= 0) return 0;
  let earlier = tx.query
    .selectFrom(ENTRY_COLLECTION)
    .select(['operatingCost'])
    .where('workOrderId', '=', String(order.head.id))
    .where('status', 'in', [...COUNTED_STATUSES])
    .where('id', '!=', entryId);
  if (order.productId)
    earlier = earlier.where('workOrderProductId', '=', order.productId);
  const taken = await earlier.execute<Row>();
  const left =
    total - taken.reduce((all, row) => all + numberOf(row.operatingCost), 0);
  return roundTo(
    Math.max(0, Math.min(left, (total * fgCompletedQty) / qty)),
    9,
  );
}

/**
 * What the bill called for when this entry was written, by item, in stock units: the figure a saved entry is held against,
 * worked out as `defaultEntryRows` fills a new one (#313). A unit counted whole is rounded up on all the order had made,
 * less what was used before: two halves of one carton call for one, then for nothing.
 */
export async function entryStandard(
  tx: DatabaseConnection,
  entryId: string,
): Promise<Record<string, number>> {
  const entry = await tx.query
    .selectFrom(ENTRY_COLLECTION)
    .selectAll()
    .where('id', '=', entryId)
    .executeTakeFirst<Row>();
  if (!entry) return {};
  const productId = text(entry.workOrderProductId);
  const order = entryOrder(
    await readOrder(tx, String(entry.workOrderId)),
    productId,
  );
  const qty = numberOf(order.head.qty);
  if (qty <= 0) return {};
  let counted = tx.query
    .selectFrom(ENTRY_COLLECTION)
    .select(['id', 'fgCompletedQty', 'postingDate', 'createdAt'])
    .where('workOrderId', '=', String(order.head.id))
    .where('status', 'in', [...COUNTED_STATUSES]);
  if (order.productId)
    counted = counted.where('workOrderProductId', '=', order.productId);
  // This entry and those after it: the order's counts hold them, the figure of this one must not.
  const at = (row: Row): string =>
    `${dateText(row.postingDate) ?? ''}|${new Date(row.createdAt as string).toISOString()}`;
  const since = (await counted.execute<Row>()).filter(
    (row) => at(row) >= at(entry),
  );
  const lines = since.length
    ? await tx.query
        .selectFrom(ENTRY_ITEMS_COLLECTION)
        .select(['itemId', 'qty', 'conversionFactor'])
        .where(
          'documentId',
          'in',
          since.map((row) => String(row.id)),
        )
        .execute<Row>()
    : [];
  const done =
    numberOf(order.head.producedQty) +
    numberOf(order.head.processLossQty) -
    since.reduce((sum, row) => sum + numberOf(row.fgCompletedQty), 0);
  const made = numberOf(entry.fgCompletedQty);
  const units = [
    ...new Set(order.items.map((item) => String(item.stockUomId))),
  ];
  const whole = await wholeUnitsOf(tx, units);
  const need = new Map<
    string,
    { required: number; consumed: number; counted: boolean }
  >();
  for (const item of order.items) {
    if (item.includeItemInManufacturing === false) continue;
    const id = String(item.itemId);
    const held = need.get(id) ?? {
      required: 0,
      consumed: 0,
      counted: whole.has(String(item.stockUomId)),
    };
    held.required += numberOf(item.requiredStockQty);
    held.consumed += numberOf(item.consumedQty);
    need.set(id, held);
  }
  return Object.fromEntries(
    [...need].map(([id, held]) => {
      if (!held.counted) return [id, roundTo((held.required * made) / qty, 9)];
      const before =
        held.consumed -
        lines
          .filter((line) => String(line.itemId) === id)
          .reduce(
            (sum, line) =>
              sum + numberOf(line.qty) * (numberOf(line.conversionFactor) || 1),
            0,
          );
      const due = upWhole((held.required * (done + made)) / qty, true);
      return [id, Math.max(0, roundTo(due - before, 9))];
    }),
  );
}

/**
 * The value of consumption papers of the order the earlier entries did not take yet: it is part of the cost of what is made now.
 * For one finished good of several: of each material used, the part that is its own.
 */
async function consumptionToTake(
  tx: DatabaseConnection,
  order: Order,
  entryId: string,
): Promise<number> {
  const papers = await tx.query
    .selectFrom(CONSUMPTION_COLLECTION)
    .select(['id', 'totalAmount'])
    .where('workOrderId', '=', String(order.head.id))
    .where('status', 'in', [...COUNTED_STATUSES])
    .execute<Row>();
  let taken = tx.query
    .selectFrom(ENTRY_COLLECTION)
    .select(['consumptionValue'])
    .where('workOrderId', '=', String(order.head.id))
    .where('status', 'in', [...COUNTED_STATUSES])
    .where('id', '!=', entryId);
  if (order.productId)
    taken = taken.where('workOrderProductId', '=', order.productId);
  const used = (await taken.execute<Row>()).reduce(
    (all, row) => all + numberOf(row.consumptionValue),
    0,
  );
  let made = 0;
  if (!order.productId)
    made = papers.reduce((all, row) => all + numberOf(row.totalAmount), 0);
  else if (papers.length) {
    const lines = await tx.query
      .selectFrom(CONSUMPTION_ITEMS_COLLECTION)
      .select(['workOrderItemId', 'itemId', 'amount'])
      .where(
        'documentId',
        'in',
        papers.map((row) => String(row.id)),
      )
      .execute<Row>();
    for (const line of lines) {
      const item =
        order.items.find((row) => row.id === line.workOrderItemId) ??
        order.items.find((row) => row.itemId === line.itemId);
      if (!item) continue;
      const all = (order.shares ?? [])
        .filter((row) => row.workOrderItemId === item.id)
        .reduce((sum, row) => sum + numberOf(row.requiredStockQty), 0);
      if (all > 0)
        made += (numberOf(line.amount) * numberOf(item.requiredStockQty)) / all;
    }
  }
  return roundTo(Math.max(0, made - used), 9);
}

/**
 * What an entry must satisfy before it moves stock: the order is open, the quantity is not above the order and its allowance
 * (`status.py:268`), the order is not already covered by other entries (`check_duplicate_entry_for_work_order` :603), and an order with
 * operations has them done for the quantity (`check_if_operations_completed` :554).
 */
export async function assertEntryPostable(
  tx: DatabaseConnection,
  head: Row,
  rows: readonly Row[],
  order: Order,
): Promise<void> {
  if (!ORDER_OPEN.includes(String(order.head.status)))
    throw materialError(
      'ACCOUNTING_MFG_PAPER_WO_STATE',
      'Finished goods can be entered only for a work order that is not started or in progress.',
      'workOrderId',
    );
  const made = numberOf(head.fgCompletedQty);
  const loss = numberOf(head.processLossQty);
  if (!(made > 0))
    throw materialError(
      'ACCOUNTING_MFG_PAPER_QTY',
      'The quantity made must be above zero.',
      'fgCompletedQty',
    );
  if (loss < 0 || loss >= made)
    throw materialError(
      'ACCOUNTING_MFG_PAPER_LOSS',
      'The process loss is not below the quantity made.',
      'processLossQty',
    );
  if (!text(head.toWarehouseId))
    throw materialError(
      'ACCOUNTING_MFG_PAPER_WAREHOUSE',
      'The finished goods warehouse is needed.',
      'toWarehouseId',
    );
  if (!rows.length)
    throw materialError(
      'ACCOUNTING_MFG_PAPER_NO_ROWS',
      'The entry has no material rows.',
      'items',
    );
  rows.forEach((row, index) => {
    const field = `items.${index}`;
    if (!(stockQtyOf(row) > 0))
      throw materialError(
        'ACCOUNTING_MFG_PAPER_QTY',
        'The quantity of a row must be above zero.',
        `${field}.qty`,
      );
    if (!targetOf(row, order))
      throw materialError(
        'ACCOUNTING_MFG_PAPER_ITEM',
        'The item of this row is not a material of the work order.',
        `${field}.itemId`,
      );
    if (!text(row.sourceWarehouseId))
      throw materialError(
        'ACCOUNTING_MFG_PAPER_WAREHOUSE',
        'The warehouse of a row is needed.',
        `${field}.sourceWarehouseId`,
      );
  });
  const settings = await readManufacturingSettings(tx);
  const qty = numberOf(order.head.qty);
  const allowed = roundTo(
    qty * (1 + settings.overproductionPercentageForWorkOrder / 100),
    9,
  );
  const done =
    numberOf(order.head.producedQty) + numberOf(order.head.processLossQty);
  if (roundTo(done + made, 9) > allowed + EPS)
    throw materialError(
      'ACCOUNTING_MFG_PAPER_PRODUCED_EXCESS',
      `The quantity made (${roundTo(done + made, 9)}) is more than the work order's ${allowed}.`,
      'fgCompletedQty',
      { allowed, done },
    );
  let earlier = tx.query
    .selectFrom(ENTRY_COLLECTION)
    .select(['fgCompletedQty'])
    .where('workOrderId', '=', String(order.head.id))
    .where('status', 'in', [...COUNTED_STATUSES])
    .where('id', '!=', String(head.id));
  if (order.productId)
    earlier = earlier.where('workOrderProductId', '=', order.productId);
  const others = await earlier.execute<Row>();
  if (
    others.length &&
    others.reduce((all, row) => all + numberOf(row.fgCompletedQty), 0) + EPS >=
      allowed
  )
    throw materialError(
      'ACCOUNTING_MFG_PAPER_ENTRY_DUPLICATE',
      'The entries already made cover this work order.',
      'workOrderId',
    );
  if (order.head.withOperations)
    for (const operation of order.operations) {
      // What was lost before this operation never reached it, and still counts as handled (ERPNext
      // `check_if_operations_completed`, services/manufacturing.py:554).
      const reach =
        numberOf(operation.completedQty) +
        numberOf(operation.processLossQty) +
        upstreamLoss(order.operations, operation) +
        (settings.overproductionPercentageForWorkOrder / 100) *
          numberOf(operation.completedQty);
      if (roundTo(done + made, 9) > roundTo(reach, 9) + EPS)
        throw materialError(
          'ACCOUNTING_MFG_PAPER_OPERATIONS_NOT_DONE',
          'An operation of the work order is not done for this quantity.',
          'fgCompletedQty',
          { operationId: text(operation.operationId), done: reach },
        );
    }
}

/**
 * The rows the ledger takes for an entry: each material out of its warehouse, the finished good into the finished goods warehouse at what
 * the material, the consumption papers and the costs come to, divided by the quantity that arrives. The material's value is the bin's
 * rate now (the ledger values the issue by the method; the two agree unless the issue is back-dated, which the repost then settles).
 */
export async function entryVoucher(
  tx: DatabaseConnection,
  id: string,
): Promise<StockVoucher> {
  const head = await tx.query
    .selectFrom(ENTRY_COLLECTION)
    .selectAll()
    .where('id', '=', id)
    .executeTakeFirst<Row>();
  if (!head)
    throw materialError(
      'ACCOUNTING_MFG_PAPER_NO_ROWS',
      'The entry does not exist.',
      'id',
    );
  const rows = await rowsOf(tx, ENTRY_ITEMS_COLLECTION, id);
  const costs = await rowsOf(tx, ENTRY_COSTS_COLLECTION, id);
  await lockOrder(tx, text(head.workOrderId));
  const order = entryOrder(
    await readOrder(tx, text(head.workOrderId)),
    text(head.workOrderProductId),
  );
  await assertEntryPostable(tx, head, rows, order);
  const made = numberOf(head.fgCompletedQty);
  const fgQty = roundTo(made - numberOf(head.processLossQty), 9);
  const entries: StockEntryDraft[] = [];
  let materialValue = 0;
  for (const row of rows) {
    const qty = stockQtyOf(row);
    materialValue +=
      qty *
      (await estimatedRate(
        tx,
        String(row.itemId),
        String(row.sourceWarehouseId),
        numberOf(row.rate),
      ));
    entries.push({
      itemCode: String(row.itemId),
      warehouse: String(row.sourceWarehouseId),
      actualQty: -qty,
      voucherDetailNo: String(row.id),
      batchNo: text(row.batchNo),
      serialNos: parseSerials(row.serialNo),
    });
  }
  const extra = costs.reduce((all, row) => all + numberOf(row.amount), 0);
  const operating = await operatingShare(tx, order, id, made);
  // Every cost the entry adds to the finished good must have an account to be booked to, or it is not confirmed (the stock and the books
  // would part): the accounts are resolved here, before anything moves, and again by the composer that writes the entries.
  await entryCostParts(tx, order, { operating, costs });
  const consumption = (await readManufacturingSettings(tx)).materialConsumption
    ? await consumptionToTake(tx, order, id)
    : 0;
  // What the entry takes is written to its head first: the ledger and the books after it read these figures.
  const total = roundTo(materialValue + extra + operating + consumption, 9);
  await tx.query
    .updateTable(ENTRY_COLLECTION)
    .set({
      totalAdditionalCosts: roundTo(extra + operating, 9),
      operatingCost: operating,
      consumptionValue: consumption,
      rate: fgQty > 0 ? roundTo(total / fgQty, 9) : 0,
    })
    .where('id', '=', id)
    .execute();
  entries.push({
    itemCode: String(head.itemId),
    warehouse: String(head.toWarehouseId),
    actualQty: fgQty,
    incomingRate: fgQty > 0 ? total / fgQty : 0,
    voucherDetailNo: id,
    batchNo: text(head.batchNo),
    manufacturingDate: dateText(head.manufacturingDate),
    expiryDate: dateText(head.expiryDate),
  });
  const moment = await settlePostingMoment(tx, ENTRY_COLLECTION, head);
  return {
    voucherType: MANUFACTURE_ENTRY,
    voucherId: id,
    voucherNumber: text(head.number),
    postingDate: moment.date,
    postingTime: moment.time ? timeText(moment.time) : timeNow(),
    entries,
    allowZeroRate: total === 0,
    serialLineTable: ENTRY_ITEMS_COLLECTION,
  };
}

/**
 * After the ledger took the rows (or gave them back): the order counts what was made and lost (`status.py:_update_qty_for_purpose`),
 * its rows count what was consumed, the sales order's line is brought up to date, and the entry keeps the value the ledger gave each
 * row and the rate the finished good came in at.
 */
export async function afterEntryStep(
  tx: DatabaseConnection,
  step: { readonly id: string; readonly cancelling: boolean },
): Promise<void> {
  const head = await tx.query
    .selectFrom(ENTRY_COLLECTION)
    .selectAll()
    .where('id', '=', step.id)
    .executeTakeFirst<Row>();
  if (!head) return;
  const rows = await rowsOf(tx, ENTRY_ITEMS_COLLECTION, step.id);
  const order = await readOrder(tx, text(head.workOrderId));
  const productId = text(head.workOrderProductId);
  const sign = step.cancelling ? -1 : 1;
  const used = new Map<string, number>();
  for (const row of rows) {
    const target = targetOf(row, order);
    if (!target) continue;
    const id = String(target.id);
    used.set(id, roundTo((used.get(id) ?? 0) + stockQtyOf(row), 9));
  }
  for (const [id, qty] of used) {
    const item = order.items.find((row) => row.id === id)!;
    await tx.query
      .updateTable('workOrderItems')
      .set({
        consumedQty: Math.max(
          0,
          roundTo(numberOf(item.consumedQty) + sign * qty, 9),
        ),
      })
      .where('id', '=', id)
      .execute();
  }
  const fgQty = roundTo(
    numberOf(head.fgCompletedQty) - numberOf(head.processLossQty),
    9,
  );
  await tx.query
    .updateTable('workOrders')
    .set({
      producedQty: Math.max(
        0,
        roundTo(numberOf(order.head.producedQty) + sign * fgQty, 9),
      ),
      processLossQty: Math.max(
        0,
        roundTo(
          numberOf(order.head.processLossQty) +
            sign * numberOf(head.processLossQty),
          9,
        ),
      ),
    })
    .where('id', '=', String(order.head.id))
    .execute();
  const product = order.products?.find((row) => row.id === productId);
  if (product)
    await tx.query
      .updateTable('workOrderProducts')
      .set({
        producedQty: Math.max(
          0,
          roundTo(numberOf(product.producedQty) + sign * fgQty, 9),
        ),
        processLossQty: Math.max(
          0,
          roundTo(
            numberOf(product.processLossQty) +
              sign * numberOf(head.processLossQty),
            9,
          ),
        ),
      })
      .where('id', '=', productId!)
      .execute();
  await refreshSalesOrderLines(
    tx,
    await salesLinesOf(tx, String(order.head.id)),
  );
  if (step.cancelling) return;
  const knex = await tx.client<Knex>();
  const places = (await readStockContext(tx)).precision.money;
  const ledger = await knex('stock_ledger_entries')
    .where({
      voucher_type: MANUFACTURE_ENTRY,
      voucher_no: step.id,
      is_cancelled: false,
    })
    .select('voucher_detail_no', 'actual_qty', 'stock_value_difference');
  let outgoing = 0;
  for (const row of rows) {
    const left = ledger.find(
      (entry) =>
        entry.voucher_detail_no === row.id && numberOf(entry.actual_qty) < 0,
    );
    if (!left) continue;
    const value = Math.abs(numberOf(left.stock_value_difference));
    const qty = stockQtyOf(row);
    outgoing += value;
    await tx.query
      .updateTable(ENTRY_ITEMS_COLLECTION)
      .set({
        rate: qty ? roundTo(value / qty, places + 3) : 0,
        amount: roundTo(value, places),
      })
      .where('id', '=', String(row.id))
      .execute();
  }
  const came = ledger.find(
    (entry) =>
      entry.voucher_detail_no === step.id && numberOf(entry.actual_qty) > 0,
  );
  const incoming = numberOf(came?.stock_value_difference);
  await tx.query
    .updateTable(ENTRY_COLLECTION)
    .set({
      totalOutgoingValue: roundTo(outgoing, places),
      totalAmount: roundTo(incoming, places),
      rate: fgQty > 0 ? roundTo(incoming / fgQty, places + 3) : 0,
    })
    .where('id', '=', step.id)
    .execute();
}

/**
 * What a save fills in on an entry: the finished good, bill and warehouses of the order, the quantity left to make when none is given,
 * `fgQty`, the material rows when the person sent none, each row's unit, and the total of the extra costs.
 */
export async function fillEntry(
  tx: DatabaseConnection,
  head: Row,
  rows: Row[] | undefined,
  costs: readonly Row[],
): Promise<Row[]> {
  const order = entryOrder(
    await readOrder(tx, text(head.workOrderId)),
    text(head.workOrderProductId),
  );
  head.workOrderProductId = order.productId ?? null;
  head.itemId = order.head.itemId;
  head.itemName = order.head.itemName;
  head.bomId = order.head.bomId;
  head.uomId = order.head.uomId;
  head.fromWarehouseId ??= takeFrom(undefined, order);
  head.toWarehouseId ??= text(order.head.fgWarehouseId);
  if (!numberOf(head.fgCompletedQty)) head.fgCompletedQty = remainingQty(order);
  // A loss the person did not give is the loss of the operations not yet booked (`reset_process_loss_to_pending_qty`).
  if (head.processLossQty === undefined || head.processLossQty === null) {
    const pending = pendingLossQty(order);
    head.processLossQty = pending < numberOf(head.fgCompletedQty) ? pending : 0;
  } else head.processLossQty = numberOf(head.processLossQty);
  head.fgQty = roundTo(
    numberOf(head.fgCompletedQty) - numberOf(head.processLossQty),
    9,
  );
  const made = rows?.length
    ? rows
    : await defaultEntryRows(
        tx,
        String(order.head.id),
        numberOf(head.fgCompletedQty),
        order.productId ?? null,
      );
  for (const [index, row] of made.entries()) {
    const target = targetOf(row, order);
    row.sourceWarehouseId ??= takeFrom(target, order);
    row.workOrderItemId ??= text(target?.id);
    await fillUnit(tx, row, `items.${index}`);
  }
  head.totalAdditionalCosts = roundTo(
    costs.reduce((all, row) => all + numberOf(row.amount), 0),
    9,
  );
  return made;
}
