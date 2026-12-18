import type { DatabaseConnection } from '@nocobase/db';
import type { Knex } from 'knex';

import { numberOf, roundTo } from '../accounting/posting-math.js';
import { dateText, flag, text } from '../accounting/records.js';
import { DocumentError } from '../documents/values.js';
import { readStockContext } from '../stock/context.js';
import { LEDGER_TABLE } from '../stock/ledger.js';
import { today, type Row } from './shared.js';

/**
 * What both kinds of return share (docs/design/mua-hang-fields/dot-4-tra-hang-va-chi-phi.md, mục 1): what was returned
 * before, what a line can still give back, the value the goods leave the warehouse at, and money shared so that the last
 * return takes exactly the rest.
 *
 * A return is stored with negative quantities and money. A line returned points at its source line with
 * `returnAgainstItem`: the line of the receipt for a return receipt, of the invoice for a return invoice.
 */

export const APPROVED_STATUSES = ['approved', 'active', 'completed'];
export const QTY_PLACES = 9;
export const EPSILON = 1e-6;

export type ReturnTable = 'purchaseReceipt' | 'purchaseInvoice';

/** Lines of approved returns that name one of `sourceIds`, not those of the return `except`. */
export async function returnRowsOf(
  tx: DatabaseConnection,
  kind: ReturnTable,
  sourceIds: readonly string[],
  except: string | null,
): Promise<Row[]> {
  const ids = [...new Set(sourceIds)].filter(Boolean);
  if (!ids.length) return [];
  const items = `${kind}Items`;
  const heads = `${kind}s`;
  const rows = await tx.query
    .selectFrom(items)
    .selectAll()
    .where('returnAgainstItem', 'in', ids)
    .execute<Row>();
  if (!rows.length) return [];
  const approved = await tx.query
    .selectFrom(heads)
    .select(['id'])
    .where('id', 'in', [...new Set(rows.map((row) => String(row.documentId)))])
    .where('isReturn', '=', true)
    .where('status', 'in', APPROVED_STATUSES)
    .execute<Row>();
  const live = new Set(approved.map((row) => String(row.id)));
  return rows.filter(
    (row) =>
      String(row.documentId) !== except && live.has(String(row.documentId)),
  );
}

export interface Returned {
  /** In stock units, positive. */
  readonly stockQty: number;
  /** Of them, the part that was a surplus of unknown cause (owed to nobody). */
  readonly unknownStock: number;
  /** Money already given back, positive: company currency and the document's. */
  readonly amount: number;
  readonly docAmount: number;
  /** The value of the surplus of unknown cause given back, company currency. */
  readonly surplusAmount: number;
}

const NOTHING: Returned = {
  stockQty: 0,
  unknownStock: 0,
  amount: 0,
  docAmount: 0,
  surplusAmount: 0,
};

/** What approved return receipts took back of each receipt line. */
export async function returnedOfReceiptLines(
  tx: DatabaseConnection,
  lineIds: readonly string[],
  except: string | null,
): Promise<Map<string, Returned>> {
  const out = new Map<string, Returned>();
  for (const row of await returnRowsOf(
    tx,
    'purchaseReceipt',
    lineIds,
    except,
  )) {
    const key = String(row.returnAgainstItem);
    const before = out.get(key) ?? NOTHING;
    const factor = numberOf(row.conversionFactor) || 1;
    out.set(key, {
      stockQty: before.stockQty - numberOf(row.qty) * factor,
      unknownStock:
        before.unknownStock -
        (row.surplusHandling === 'unknown'
          ? numberOf(row.surplusQty) * factor
          : 0),
      amount: before.amount - numberOf(row.baseNetAmount),
      docAmount: before.docAmount - numberOf(row.netAmount),
      surplusAmount: before.surplusAmount + numberOf(row.returnSurplusAmount),
    });
  }
  return out;
}

export const returnedOf = (
  map: ReadonlyMap<string, Returned>,
  id: string,
): Returned => map.get(id) ?? NOTHING;

/** What still counts as bought of a receipt line after its returns, in stock units. */
export const countedAfterReturns = (
  countedStock: number,
  returned: Returned,
): number =>
  roundTo(
    countedStock - (returned.stockQty - returned.unknownStock),
    QTY_PLACES,
  );

/** Splits of `total`: the share of `qty` out of `whole`, the last one taking the rest. */
export function partOf(
  total: number,
  whole: number,
  qty: number,
  taken: { readonly qty: number; readonly amount: number },
  places: number,
): number {
  if (!(whole > 0)) return 0;
  if (taken.qty + qty >= whole - EPSILON)
    return roundTo(total - taken.amount, places);
  return roundTo((total * qty) / whole, places);
}

/** A quantity of stock units in a line's unit, never more than there is. */
export const inUnit = (stockQty: number, factor: number): number =>
  Math.floor((Math.max(stockQty, 0) / (factor || 1)) * 1e6 + 1e-3) / 1e6;

/** What one receiving line of the stock ledger is. */
export interface Receiving {
  readonly voucherType: 'purchaseReceipt' | 'purchaseInvoice';
  readonly voucherId: string;
  readonly detailNo: string;
}

/**
 * The value per stock unit the goods of these receiving lines leave at when they are returned (mục 1.3): what they entered
 * the warehouse at, what later invoices at another price changed (also the part already issued), and the tax a cash payment
 * made a cost, over everything they received. A cost of buying allocated to a line later must be added here too.
 */
export async function returnRate(
  tx: DatabaseConnection,
  receiving: readonly Receiving[],
): Promise<number | null> {
  const knex = await tx.client<Knex>();
  let qty = 0;
  let value = 0;
  for (const one of receiving) {
    const rows: Row[] = await knex(LEDGER_TABLE)
      .where({
        voucher_type: one.voucherType,
        voucher_no: one.voucherId,
        voucher_detail_no: one.detailNo,
        is_cancelled: false,
      })
      .where('actual_qty', '>', 0)
      .select('actual_qty', 'incoming_rate');
    for (const row of rows) {
      qty += numberOf(row.actual_qty);
      value += numberOf(row.actual_qty) * numberOf(row.incoming_rate);
    }
    value += await valueChanges(tx, one);
  }
  return qty > 0 ? value / qty : null;
}

/** What later documents changed the value of the goods of one receiving line by. */
async function valueChanges(
  tx: DatabaseConnection,
  one: Receiving,
): Promise<number> {
  // The invoices that billed the line at another price, and the invoice's own row when it received the goods.
  const rows = await tx.query
    .selectFrom('purchaseInvoiceItems')
    .innerJoin(
      'purchaseInvoices',
      'purchaseInvoices.id',
      'purchaseInvoiceItems.documentId',
    )
    .select([
      'purchaseInvoiceItems.id as id',
      'purchaseInvoiceItems.documentId as documentId',
      'purchaseInvoiceItems.stockSpread as stockSpread',
      'purchaseInvoiceItems.taxShares as taxShares',
    ])
    .where(
      one.voucherType === 'purchaseReceipt'
        ? 'purchaseInvoiceItems.purchaseReceiptItem'
        : 'purchaseInvoiceItems.id',
      '=',
      one.detailNo,
    )
    .where('purchaseInvoices.status', 'in', APPROVED_STATUSES)
    .execute<Row>();
  let changed = 0;
  for (const row of rows) {
    for (const part of parseList<{ amount: number }>(row.stockSpread))
      changed += numberOf(part.amount);
    changed += await lostVatOfRow(tx, row);
  }
  // Buying costs shared into the line later (dot-4 2).
  const shared = await tx.query
    .selectFrom('landedCostItems')
    .innerJoin(
      'landedCostVouchers',
      'landedCostVouchers.id',
      'landedCostItems.documentId',
    )
    .select(['landedCostItems.total as total'])
    .where('landedCostItems.receiptItemId', '=', one.detailNo)
    .where('landedCostVouchers.status', 'in', APPROVED_STATUSES)
    .execute<Row>();
  for (const row of shared) changed += numberOf(row.total);
  return changed;
}

/** The share of an invoice row in the tax its cash payments made a cost. */
export async function lostVatOfRow(
  tx: DatabaseConnection,
  row: Row,
): Promise<number> {
  const invoice = String(row.documentId);
  const lost = await lostVatOf(tx, invoice);
  if (!lost.lost || !lost.vat) return 0;
  const own = parseList<{ amount: number; vat: boolean }>(row.taxShares)
    .filter((one) => one.vat)
    .reduce((sum, one) => sum + numberOf(one.amount), 0);
  return (lost.lost * own) / lost.vat;
}

/** The input tax of an invoice and how much of it cash payments took away. */
export async function lostVatOf(
  tx: DatabaseConnection,
  invoiceId: string,
): Promise<{ readonly vat: number; readonly lost: number }> {
  const losses = await tx.query
    .selectFrom('purchaseCashLosses')
    .select(['lostVat'])
    .where('purchaseInvoice', '=', invoiceId)
    .where('status', '=', 'posted')
    .execute<Row>();
  const lost = losses.reduce((sum, row) => sum + numberOf(row.lostVat), 0);
  if (!lost) return { vat: 0, lost: 0 };
  const rows = await tx.query
    .selectFrom('purchaseInvoiceItems')
    .select(['taxShares'])
    .where('documentId', '=', invoiceId)
    .execute<Row>();
  const vat = rows
    .flatMap((row) =>
      parseList<{ amount: number; vat: boolean }>(row.taxShares),
    )
    .filter((one) => one.vat)
    .reduce((sum, one) => sum + numberOf(one.amount), 0);
  return { vat, lost };
}

export function parseList<T>(value: unknown): T[] {
  if (typeof value !== 'string' || !value) return [];
  const parsed: unknown = JSON.parse(value);
  return Array.isArray(parsed) ? (parsed as T[]) : [];
}

/** The numbers of the approved returns made of one document. */
export async function approvedReturnNumbers(
  tx: DatabaseConnection,
  kind: ReturnTable,
  sourceId: string,
): Promise<string[]> {
  const rows = await tx.query
    .selectFrom(`${kind}s`)
    .selectAll()
    .where('returnAgainst', '=', sourceId)
    .where('isReturn', '=', true)
    .where('status', 'in', APPROVED_STATUSES)
    .execute<Row>();
  // The supplier's adjusting invoice of short goods is not a return.
  return rows.flatMap((row) =>
    flag(row.isSupplierAdjustment) ? [] : (text(row.number) ?? []),
  );
}

/** What is in a warehouse (of one batch) at an instant, in the stock unit. */
export async function stockAt(
  tx: DatabaseConnection,
  where: {
    readonly itemCode: string;
    readonly warehouse: string;
    readonly batchNo: string | null;
  },
  instant: Date,
): Promise<number> {
  const knex = await tx.client<Knex>();
  const query = knex(LEDGER_TABLE)
    .where({
      item_code: where.itemCode,
      warehouse: where.warehouse,
      is_cancelled: false,
    })
    .andWhere('posting_datetime', '<=', instant);
  if (where.batchNo) void query.andWhere('batch_no', where.batchNo);
  const found = await query.sum({ qty: 'actual_qty' }).first();
  return roundTo(numberOf(found?.qty), QTY_PLACES);
}

export const isReturnRecord = (record: Row | undefined | null): boolean =>
  flag(record?.isReturn);

export async function overMetadata(
  tx: DatabaseConnection,
  input: {
    readonly item: string;
    readonly uom: string;
    readonly warehouse: string;
    readonly qty: number;
    readonly received: number;
    readonly onHand: number;
  },
): Promise<Record<string, string | number>> {
  const name = async (table: string, id: string): Promise<string> =>
    text(
      (
        await tx.query
          .selectFrom(table)
          .select(['name'])
          .where('id', '=', id)
          .executeTakeFirst<Row>()
      )?.name,
    ) ?? '';
  return {
    ...input,
    uom: await name('uoms', input.uom),
    warehouse: await name('warehouses', input.warehouse),
  };
}

/** 632 "Giá vốn hàng bán": where the difference of a return goes. */
export async function costOfGoodsAccount(
  tx: DatabaseConnection,
): Promise<string> {
  const row = await tx.query
    .selectFrom('accounts')
    .select(['id'])
    .where('accountNumber', '=', '632')
    .where('isGroup', '=', false)
    .executeTakeFirst<Row>();
  const account =
    text(row?.id) ??
    (await readStockContext(tx)).company.stockAdjustmentAccount;
  if (!account)
    throw new DocumentError(
      'PURCHASING_SETUP_INCOMPLETE',
      'The setup of Mua hàng is not complete.',
    );
  return account;
}

/**
 * The time a return leaves the warehouse at when the person set none: now in Vietnam's time, never before the goods it
 * returns came in (an invoice that received goods stamps them in universal time).
 */
export async function returnTime(
  tx: DatabaseConnection,
  postingDate: string,
  receiving: readonly Receiving[],
): Promise<string> {
  const now =
    postingDate === today()
      ? new Date().toLocaleTimeString('en-GB', {
          timeZone: 'Asia/Ho_Chi_Minh',
          hour12: false,
        })
      : '23:59:59';
  const knex = await tx.client<Knex>();
  let latest = now;
  for (const one of receiving) {
    const rows: Row[] = await knex(LEDGER_TABLE)
      .where({
        voucher_type: one.voucherType,
        voucher_no: one.voucherId,
        voucher_detail_no: one.detailNo,
        is_cancelled: false,
      })
      .select('posting_date', 'posting_time');
    for (const row of rows) {
      const time = (text(row.posting_time) ?? '').slice(0, 8);
      if (dateText(row.posting_date) === postingDate && time > latest)
        latest = time;
    }
  }
  return latest;
}
