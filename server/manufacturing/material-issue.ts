/* eslint-disable @typescript-eslint/no-unsafe-assignment, @typescript-eslint/no-unsafe-member-access -- raw knex rows, narrowed by numberOf() */

import type { DatabaseConnection } from '@nocobase/db';
import type { Knex } from 'knex';
import { wholeUnitsOf } from '../catalogs/uom.js';

import { readStockContext } from '../stock/context.js';
import type { StockEntryDraft, StockVoucher } from '../stock/ledger.js';
import { parseSerials } from '../stock/serials.js';
import { timeNow, timeText } from '../stock/voucher-common.js';
import { liesAt } from './lies-at.js';
import {
  ORDER_FINISHED,
  ORDER_OPEN,
  allowedTransfer,
  fillUnit,
  issueCap,
  leftToIssue,
  numberOf,
  lockOrder,
  readOrder,
  roundTo,
  rowsOf,
  settlePostingMoment,
  stockQtyOf,
  text,
  transferredFor,
  writeOrderTransfer,
  type Order,
  type Row,
} from './material-common.js';
import { materialError } from './material-errors.js';
import { readManufacturingSettings } from './settings.js';

/**
 * The paper that takes material out for a work order (Phiếu xuất nguyên liệu; docs/design/san-xuat-fields/dot-3-xuat-nvl.md), in three
 * shapes picked by two flags: a normal transfer (kho nguyên liệu to kho xưởng), an additional transfer (`isAdditionalTransfer`: beyond what
 * the order needs, `Additional Material Transfer`), and a return of what was left (`isReturn`: kho xưởng back to the warehouse it came
 * from, only once the order is finished). Each reads and writes by the stock ledger: nothing here works a stock figure out; the rate and
 * value of a row are the ledger's (`afterTransferStep` writes them back).
 */

export const TRANSFER_COLLECTION = 'manufactureTransfers';
export const TRANSFER_ITEMS_COLLECTION = 'manufactureTransferItems';
export const MANUFACTURE_TRANSFER = 'manufactureTransfer';

const flag = (value: unknown): boolean =>
  value === true || value === 1 || value === 't';

/** The units of the order's materials that count whole things only. */
const wholeOf = (
  tx: DatabaseConnection,
  order: Order,
): Promise<ReadonlySet<string>> =>
  wholeUnitsOf(
    tx,
    order.items.map((item) => text(item.stockUomId)),
  );

/** The quantity of each work order row the paper moves, by order row id (`workOrderItemId`, else the first row of the item). */
function takenBy(rows: readonly Row[], order: Order): Map<string, number> {
  const taken = new Map<string, number>();
  for (const row of rows) {
    const target =
      order.items.find((item) => item.id === text(row.workOrderItemId)) ??
      order.items.find((item) => item.itemId === text(row.itemId));
    if (!target) continue;
    const id = String(target.id);
    taken.set(id, roundTo((taken.get(id) ?? 0) + stockQtyOf(row), 9));
  }
  return taken;
}

/** The work order row a paper row is for. */
function targetOf(row: Row, order: Order): Row | undefined {
  return (
    order.items.find((item) => item.id === text(row.workOrderItemId)) ??
    order.items.find((item) => item.itemId === text(row.itemId))
  );
}

/**
 * What a transfer paper must satisfy before it moves stock (stock_entry `validate_component_and_quantities`, `validate_work_order_status`,
 * work_order.py:712 `validate_additional_transferred_qty`). Read at the approval, under the order's lock, against the quantities the
 * approved papers already hold.
 */
export async function assertTransferPostable(
  tx: DatabaseConnection,
  head: Row,
  rows: readonly Row[],
  order: Order,
): Promise<void> {
  const returning = flag(head.isReturn);
  const status = String(order.head.status);
  if (returning) {
    if (!ORDER_FINISHED.includes(status))
      throw materialError(
        'ACCOUNTING_MFG_PAPER_RETURN_STATE',
        'Components can be returned only after the work order is completed or closed.',
        'workOrderId',
      );
  } else if (!ORDER_OPEN.includes(status))
    throw materialError(
      'ACCOUNTING_MFG_PAPER_WO_STATE',
      'Material can be issued only to a work order that is not started or in progress.',
      'workOrderId',
    );
  if (!rows.length)
    throw materialError(
      'ACCOUNTING_MFG_PAPER_NO_ROWS',
      'The paper has no rows.',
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
    if (!text(row.sourceWarehouseId) || !text(row.targetWarehouseId))
      throw materialError(
        'ACCOUNTING_MFG_PAPER_WAREHOUSE',
        'Both warehouses of a row are needed.',
        `${field}.sourceWarehouseId`,
      );
  });
  const taken = takenBy(rows, order);
  const settings = await readManufacturingSettings(tx);
  if (returning) {
    // `get_returnable_qty`: what was moved to the workshop less what the manufacture used and what was already given back.
    for (const [id, qty] of taken) {
      const item = order.items.find((row) => row.id === id)!;
      const returnable = roundTo(
        numberOf(item.transferredQty) -
          numberOf(item.returnedQty) -
          numberOf(item.consumedQty),
        9,
      );
      if (qty > returnable + 1e-9)
        throw materialError(
          'ACCOUNTING_MFG_PAPER_RETURN_EXCESS',
          `Cannot return ${qty} of ${text(item.itemName) ?? text(item.itemId) ?? ''}: only ${Math.max(0, returnable)} is left in the workshop.`,
          'items',
          { qty, returnable },
        );
    }
    return;
  }
  if (flag(head.isAdditionalTransfer)) {
    // The quantity the order's rows hold, with this paper, against the order quantity and its allowance (work_order.py:712).
    const whole = await wholeOf(tx, order);
    const percent = settings.transferExtraMaterialsPercentage;
    const after: Order = {
      ...order,
      items: order.items.map((item) => {
        // In a whole unit the part of the last one that is over the need is not extra material (#307).
        const need = numberOf(item.requiredStockQty);
        const slack =
          issueCap(need, percent, whole.has(String(item.stockUomId))) -
          need * (1 + percent / 100);
        return {
          ...item,
          transferredQty: roundTo(
            numberOf(item.transferredQty) +
              (taken.get(String(item.id)) ?? 0) -
              slack,
            9,
          ),
        };
      }),
    };
    const { transferred, additional } = transferredFor(after);
    const allowed =
      numberOf(order.head.qty) *
      (1 + settings.transferExtraMaterialsPercentage / 100);
    if (roundTo(transferred + additional, 9) > roundTo(allowed, 9) + 1e-9)
      throw materialError(
        'ACCOUNTING_MFG_PAPER_ADDITIONAL_EXCESS',
        'The additional material is more than the percentage of extra material in the manufacturing settings allows.',
        'items',
        { allowed },
      );
    return;
  }
  // `_validate_no_excess_transfer`: from the order's required quantity with the extra percentage, less what was already moved. Not
  // asked when the entry uses what was transferred (`backflush_raw_materials_based_on = Material Transferred for Manufacture`).
  if (settings.backflushRawMaterialsBasedOn === 'transferred') return;
  const whole = await wholeOf(tx, order);
  for (const [id, qty] of taken) {
    const item = order.items.find((row) => row.id === id)!;
    const pending = allowedTransfer(
      item,
      settings.transferExtraMaterialsPercentage,
      whole.has(String(item.stockUomId)),
    );
    if (qty > pending + 1e-9)
      throw materialError(
        'ACCOUNTING_MFG_PAPER_TRANSFER_EXCESS',
        `Cannot issue ${qty} of ${text(item.itemName) ?? text(item.itemId) ?? ''}: the most that can still be issued is ${Math.max(0, pending)}.`,
        'items',
        {
          qty,
          pending: Math.max(0, pending),
          item: text(item.itemName) ?? text(item.itemId) ?? '',
        },
      );
  }
}

/** The rows the ledger takes for a transfer paper (the stock entry of a transfer: an issue and a receipt at the rate of the issue). */
export async function transferVoucher(
  tx: DatabaseConnection,
  id: string,
): Promise<StockVoucher> {
  const head = await tx.query
    .selectFrom(TRANSFER_COLLECTION)
    .selectAll()
    .where('id', '=', id)
    .executeTakeFirst<Row>();
  if (!head)
    throw materialError(
      'ACCOUNTING_MFG_PAPER_NO_ROWS',
      'The paper does not exist.',
      'id',
    );
  const rows = await rowsOf(tx, TRANSFER_ITEMS_COLLECTION, id);
  await lockOrder(tx, text(head.workOrderId));
  const order = await readOrder(tx, text(head.workOrderId));
  await assertTransferPostable(tx, head, rows, order);
  const entries: StockEntryDraft[] = [];
  for (const row of rows) {
    const qty = stockQtyOf(row);
    const detail = String(row.id);
    const batchNo = text(row.batchNo);
    const issueAt = entries.length;
    entries.push({
      itemCode: String(row.itemId),
      warehouse: String(row.sourceWarehouseId),
      actualQty: -qty,
      voucherDetailNo: detail,
      batchNo,
      serialNos: parseSerials(row.serialNo),
    });
    entries.push({
      itemCode: String(row.itemId),
      warehouse: String(row.targetWarehouseId),
      actualQty: qty,
      incomingRateFromIndex: issueAt,
      voucherDetailNo: detail,
      batchNo,
      serialsFromIndex: issueAt,
    });
  }
  const moment = await settlePostingMoment(tx, TRANSFER_COLLECTION, head);
  return {
    voucherType: MANUFACTURE_TRANSFER,
    voucherId: id,
    voucherNumber: text(head.number),
    postingDate: moment.date,
    postingTime: moment.time ? timeText(moment.time) : timeNow(),
    entries,
    // A transfer and a return let a batch past its expiry date through (stock entry `Material Transfer`).
    expired: 'allow',
    serialLineTable: TRANSFER_ITEMS_COLLECTION,
  };
}

/**
 * After the ledger took the rows (or gave them back): the quantities of the order's rows (`required_items.py:194-213`, `:278-283`), the
 * figures of the order (`material_transferred_for_manufacturing`, `additional_transferred_qty`), and the rate and value of each row from
 * the ledger's own entries. The quantities move by this paper's rows only, so a repeated call after an approval must not be made.
 */
export async function afterTransferStep(
  tx: DatabaseConnection,
  step: { readonly id: string; readonly cancelling: boolean },
): Promise<void> {
  const head = await tx.query
    .selectFrom(TRANSFER_COLLECTION)
    .selectAll()
    .where('id', '=', step.id)
    .executeTakeFirst<Row>();
  if (!head) return;
  const rows = await rowsOf(tx, TRANSFER_ITEMS_COLLECTION, step.id);
  const order = await readOrder(tx, text(head.workOrderId));
  const column = flag(head.isReturn) ? 'returnedQty' : 'transferredQty';
  const sign = step.cancelling ? -1 : 1;
  for (const [id, qty] of takenBy(rows, order)) {
    const item = order.items.find((row) => row.id === id)!;
    const next = Math.max(0, roundTo(numberOf(item[column]) + sign * qty, 9));
    await tx.query
      .updateTable('workOrderItems')
      .set({ [column]: next })
      .where('id', '=', id)
      .execute();
  }
  await writeOrderTransfer(tx, String(order.head.id));
  if (step.cancelling) return;
  const knex = await tx.client<Knex>();
  const context = await readStockContext(tx);
  const places = context.precision.money;
  const ledger = await knex('stock_ledger_entries')
    .where({
      voucher_type: MANUFACTURE_TRANSFER,
      voucher_no: step.id,
      is_cancelled: false,
    })
    .select('voucher_detail_no', 'actual_qty', 'stock_value_difference');
  let total = 0;
  for (const row of rows) {
    const left = ledger.find(
      (entry) =>
        entry.voucher_detail_no === row.id && numberOf(entry.actual_qty) < 0,
    );
    if (!left) continue;
    const value = Math.abs(numberOf(left.stock_value_difference));
    const qty = stockQtyOf(row);
    total += value;
    await tx.query
      .updateTable(TRANSFER_ITEMS_COLLECTION)
      .set({
        rate: qty ? roundTo(value / qty, places + 3) : 0,
        amount: roundTo(value, places),
      })
      .where('id', '=', String(row.id))
      .execute();
  }
  await tx.query
    .updateTable(TRANSFER_COLLECTION)
    .set({ totalAmount: roundTo(total, places) })
    .where('id', '=', step.id)
    .execute();
}

/**
 * What a save fills in on a transfer paper: the warehouses of the order, each row's unit and stock quantity, and, for a return, the way
 * back. A row the person left without a quantity on a new paper is not made up: the paper with no rows is refused at the approval.
 */
export async function fillTransfer(
  tx: DatabaseConnection,
  head: Row,
  rows: Row[],
): Promise<void> {
  const order = await readOrder(tx, text(head.workOrderId));
  const returning = flag(head.isReturn);
  const wip = text(order.head.wipWarehouseId);
  // The rows whose line and order name no store to take from: looked up once for the whole paper.
  const nowhere =
    returning || text(order.head.sourceWarehouseId)
      ? []
      : rows.flatMap((row) =>
          text(targetOf(row, order)?.sourceWarehouseId)
            ? []
            : (text(row.itemId) ?? []),
        );
  const lies = await liesAt(tx, [...new Set(nowhere)], wip);
  const taken = returning
    ? await issuedFrom(tx, text(head.workOrderId) ?? '')
    : new Map<string, string>();
  for (const [index, row] of rows.entries()) {
    const target = targetOf(row, order);
    const source =
      text(target?.sourceWarehouseId) ??
      text(order.head.sourceWarehouseId) ??
      lies.get(text(row.itemId) ?? '') ??
      null;
    if (returning) {
      // A form sends '' for a store nobody chose.
      row.sourceWarehouseId =
        text(row.sourceWarehouseId) ?? text(head.fromWarehouseId) ?? wip;
      row.targetWarehouseId =
        text(row.targetWarehouseId) ??
        text(head.toWarehouseId) ??
        taken.get(text(target?.id) ?? '') ??
        source;
    } else {
      row.sourceWarehouseId ??= text(head.fromWarehouseId) ?? source;
      row.targetWarehouseId ??= text(head.toWarehouseId) ?? wip;
    }
    row.workOrderItemId ??= text(target?.id);
    await fillUnit(tx, row, `items.${index}`);
  }
}

/**
 * The rows a transfer for the order would carry by default: each row of the order still to be issued, the quantity it still needs
 * (`get_pending_raw_materials`, material_transfer.py:526), in the stock unit, from the warehouse of the row or of the order to the workshop.
 */
export async function pendingTransferRows(
  tx: DatabaseConnection,
  orderId: string,
): Promise<Row[]> {
  const order = await readOrder(tx, orderId);
  const out: Row[] = [];
  const lies = text(order.head.sourceWarehouseId)
    ? new Map<string, string>()
    : await liesAt(
        tx,
        order.items
          .filter((item) => !text(item.sourceWarehouseId))
          .map((item) => String(item.itemId)),
        text(order.head.wipWarehouseId),
      );
  // 4,8 cartons still needed are filled in as 5: the unit takes whole numbers only.
  const whole = await wholeOf(tx, order);
  for (const item of order.items) {
    if (item.includeItemInManufacturing === false) continue;
    const pending = leftToIssue(
      numberOf(item.requiredStockQty),
      numberOf(item.transferredQty),
      whole.has(String(item.stockUomId)),
    );
    if (pending <= 0) continue;
    out.push({
      itemId: item.itemId,
      itemName: item.itemName,
      qty: pending,
      uomId: item.stockUomId,
      workOrderItemId: item.id,
      sourceWarehouseId:
        text(item.sourceWarehouseId) ??
        text(order.head.sourceWarehouseId) ??
        lies.get(String(item.itemId)),
      targetWarehouseId: text(order.head.wipWarehouseId),
    });
  }
  return out;
}

/** Everything a transfer paper's rules fill in (the warehouses default to the order's), kept for the rules that connect it. */
export async function transferDefaults(
  tx: DatabaseConnection,
  head: Row,
): Promise<Row> {
  const order = await readOrder(tx, text(head.workOrderId));
  return {
    fromWarehouseId: text(order.head.sourceWarehouseId),
    toWarehouseId: text(order.head.wipWarehouseId),
  };
}

/** The rows of a return for the order: what each row still holds in the workshop (transferred less returned and consumed). */
export async function returnableRows(
  tx: DatabaseConnection,
  orderId: string,
): Promise<Row[]> {
  const order = await readOrder(tx, orderId);
  const taken = await issuedFrom(tx, orderId);
  const out: Row[] = [];
  for (const item of order.items) {
    const left = roundTo(
      numberOf(item.transferredQty) -
        numberOf(item.returnedQty) -
        numberOf(item.consumedQty),
      9,
    );
    if (left <= 0) continue;
    out.push({
      itemId: item.itemId,
      itemName: item.itemName,
      qty: left,
      uomId: item.stockUomId,
      workOrderItemId: item.id,
      sourceWarehouseId: text(order.head.wipWarehouseId),
      // Back to where it was taken from; an order or a row that names a store only stands in for that.
      targetWarehouseId:
        taken.get(String(item.id)) ??
        text(item.sourceWarehouseId) ??
        text(order.head.sourceWarehouseId),
    });
  }
  return out;
}

/** The store each row of the order was last issued from, by the confirmed issue papers. */
async function issuedFrom(
  tx: DatabaseConnection,
  orderId: string,
): Promise<Map<string, string>> {
  const papers = await tx.query
    .selectFrom('manufactureTransfers')
    .select(['id'])
    .where('workOrderId', '=', orderId)
    .where('status', '=', 'approved')
    .where('isReturn', '=', false)
    .orderBy('postingDate', 'asc')
    .orderBy('postingTime', 'asc')
    .execute<Row>();
  const out = new Map<string, string>();
  for (const paper of papers) {
    const lines = await tx.query
      .selectFrom('manufactureTransferItems')
      .select(['workOrderItemId', 'sourceWarehouseId'])
      .where('documentId', '=', String(paper.id))
      .execute<Row>();
    for (const line of lines) {
      const row = text(line.workOrderItemId);
      const from = text(line.sourceWarehouseId);
      if (row && from) out.set(row, from);
    }
  }
  return out;
}
