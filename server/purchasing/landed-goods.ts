import type { DatabaseConnection } from '@nocobase/db';
import type { Knex } from 'knex';

import { numberOf, roundTo } from '../accounting/posting-math.js';
import { dateText, flag, text } from '../accounting/records.js';
import { LEDGER_TABLE } from '../stock/ledger.js';
import {
  APPROVED_STATUSES,
  EPSILON,
  QTY_PLACES,
  returnRowsOf,
} from './returns.js';
import type { ReceivingType } from './landed-types.js';
import type { Row } from './shared.js';

/** The goods a buying cost is shared over: the stock lines of receipts and of invoices that received their own goods. */

export interface Source {
  readonly receiptType: ReceivingType;
  readonly receiptId: string;
}

export interface SourceHead extends Source {
  readonly number: string;
  readonly date: string;
  readonly supplier: string | null;
  readonly supplierName: string;
  readonly currency: string | null;
  readonly isImport: boolean;
  /** Approved, not a return, and it brought goods into the stock. */
  readonly usable: boolean;
}

export interface GoodsLine {
  readonly head: SourceHead;
  readonly itemId: string;
  readonly itemCode: string;
  readonly itemName: string;
  readonly warehouse: string;
  readonly batchNo: string | null;
  readonly uom: string | null;
  readonly stockUom: string | null;
  /** Stock units received, less what was returned. */
  readonly received: number;
  /** The same in the line's unit. */
  readonly lineQty: number;
  /** The value of the goods still there, company currency, without any buying cost. */
  readonly goods: number;
  /** Buying costs already in the line: typed on the receipt, or shared by other vouchers. */
  readonly priorCharges: number;
}

const ITEMS: Record<ReceivingType, string> = {
  purchaseReceipt: 'purchaseReceiptItems',
  purchaseInvoice: 'purchaseInvoiceItems',
};

export async function readHead(
  tx: DatabaseConnection,
  source: Source,
): Promise<SourceHead | null> {
  const row = await tx.query
    .selectFrom(`${source.receiptType}s`)
    .selectAll()
    .where('id', '=', source.receiptId)
    .executeTakeFirst<Row>();
  if (!row) return null;
  const invoice = source.receiptType === 'purchaseInvoice';
  return {
    ...source,
    number: text(row.number) ?? '',
    date: dateText(row.postingDate) ?? '',
    supplier: text(row.supplier),
    supplierName: text(row.supplierName) ?? '',
    currency: text(row.currency),
    isImport: invoice && flag(row.isImport),
    usable:
      APPROVED_STATUSES.includes(String(row.status)) &&
      !flag(row.isReturn) &&
      (!invoice || flag(row.updateStock)),
  };
}

/** Stock units the ledger took in (positive) or gave out (negative) for these lines of one kind of voucher. */
async function ledgerQty(
  tx: DatabaseConnection,
  voucherType: string,
  detailNos: readonly string[],
  sign: 1 | -1,
): Promise<Map<string, number>> {
  const out = new Map<string, number>();
  if (!detailNos.length) return out;
  const knex = await tx.client<Knex>();
  const rows: Row[] = await knex(LEDGER_TABLE)
    .where({ voucher_type: voucherType, is_cancelled: false })
    .whereIn('voucher_detail_no', [...detailNos])
    .where('actual_qty', sign > 0 ? '>' : '<', 0)
    .select('voucher_detail_no', 'actual_qty');
  for (const row of rows) {
    const key = String(row.voucher_detail_no);
    out.set(key, (out.get(key) ?? 0) + sign * numberOf(row.actual_qty));
  }
  return out;
}

/** The return rows that gave goods of these lines back, by the line they take from. */
export async function returnLinesOf(
  tx: DatabaseConnection,
  receiptType: ReceivingType,
  itemIds: readonly string[],
): Promise<
  { readonly source: string; readonly type: ReceivingType; readonly row: Row }[]
> {
  const out: { source: string; type: ReceivingType; row: Row }[] = [];
  if (receiptType === 'purchaseReceipt') {
    for (const row of await returnRowsOf(tx, 'purchaseReceipt', itemIds, null))
      out.push({
        source: String(row.returnAgainstItem),
        type: 'purchaseReceipt',
        row,
      });
    // Once billed, a receipt's goods go back from the invoice.
    const billed = itemIds.length
      ? await tx.query
          .selectFrom('purchaseInvoiceItems')
          .select(['id', 'purchaseReceiptItem'])
          .where('purchaseReceiptItem', 'in', [...itemIds])
          .execute<Row>()
      : [];
    const lineOf = new Map(
      billed.map((row) => [String(row.id), String(row.purchaseReceiptItem)]),
    );
    for (const row of await returnRowsOf(
      tx,
      'purchaseInvoice',
      [...lineOf.keys()],
      null,
    ))
      out.push({
        source: lineOf.get(String(row.returnAgainstItem))!,
        type: 'purchaseInvoice',
        row,
      });
  } else
    for (const row of await returnRowsOf(tx, 'purchaseInvoice', itemIds, null))
      out.push({
        source: String(row.returnAgainstItem),
        type: 'purchaseInvoice',
        row,
      });
  return out;
}

/** What each line's returns took out of the stock, in stock units. */
async function returnedQty(
  tx: DatabaseConnection,
  receiptType: ReceivingType,
  itemIds: readonly string[],
): Promise<Map<string, number>> {
  const returns = await returnLinesOf(tx, receiptType, itemIds);
  const out = new Map<string, number>();
  for (const type of ['purchaseReceipt', 'purchaseInvoice'] as const) {
    const mine = returns.filter((one) => one.type === type);
    const moved = await ledgerQty(
      tx,
      type,
      mine.map((one) => String(one.row.id)),
      -1,
    );
    for (const one of mine)
      out.set(
        one.source,
        (out.get(one.source) ?? 0) + (moved.get(String(one.row.id)) ?? 0),
      );
  }
  return out;
}

/** The buying costs approved vouchers have put on these receiving lines. */
export async function allocatedOfLines(
  tx: DatabaseConnection,
  itemIds: readonly string[],
  except: string | null,
): Promise<Map<string, number>> {
  const out = new Map<string, number>();
  if (!itemIds.length) return out;
  const knex = await tx.client<Knex>();
  const query = knex('landed_cost_items as i')
    .join('landed_cost_vouchers as v', 'v.id', 'i.document_id')
    .whereIn('i.receipt_item_id', [...itemIds])
    .where('v.status', 'approved')
    .select('i.receipt_item_id as line', 'i.total as total');
  if (except) void query.whereNot('v.id', except);
  for (const row of (await query) as Row[]) {
    const key = String(row.line);
    out.set(key, (out.get(key) ?? 0) + numberOf(row.total));
  }
  return out;
}

/**
 * The stock lines of one source, in the order of the document. A line wholly returned is kept with `received` 0 so that
 * the caller can name it.
 */
export async function goodsOf(
  tx: DatabaseConnection,
  head: SourceHead,
  exceptVoucher: string | null,
): Promise<GoodsLine[]> {
  const rows = await tx.query
    .selectFrom(ITEMS[head.receiptType])
    .selectAll()
    .where('documentId', '=', head.receiptId)
    .orderBy('sort')
    .execute<Row>();
  const ids = rows.map((row) => String(row.id));
  const incoming = await ledgerQty(tx, head.receiptType, ids, 1);
  const returned = await returnedQty(tx, head.receiptType, ids);
  const allocated = await allocatedOfLines(tx, ids, exceptVoucher);
  const out: GoodsLine[] = [];
  for (const row of rows) {
    const id = String(row.id);
    const original = incoming.get(id) ?? 0;
    if (!(original > EPSILON)) continue;
    const received = Math.max(
      roundTo(original - (returned.get(id) ?? 0), QTY_PLACES),
      0,
    );
    const factor = numberOf(row.conversionFactor) || 1;
    out.push({
      head,
      itemId: id,
      itemCode: String(row.itemCode),
      itemName: text(row.itemName) ?? '',
      warehouse: String(row.warehouse),
      batchNo: text(row.batchNo),
      uom: text(row.uom),
      stockUom: text(row.stockUom),
      received,
      lineQty: roundTo(received / factor, 6),
      goods: (numberOf(row.baseNetAmount) * received) / original,
      priorCharges: numberOf(row.landedCharge) + (allocated.get(id) ?? 0),
    });
  }
  return out;
}
