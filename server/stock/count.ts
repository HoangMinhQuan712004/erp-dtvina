/* eslint-disable @typescript-eslint/no-unsafe-assignment, @typescript-eslint/no-unsafe-member-access, @typescript-eslint/no-unsafe-argument, @typescript-eslint/no-unsafe-return -- raw knex rows, narrowed by text() and numberOf() */
import type { DatabaseConnection } from '@nocobase/db';
import type { Knex } from 'knex';

import { companyToday } from '../accounting/company-today.js';
import type { DocumentRules } from '../documents/rules.js';
import { readStockContext } from './context.js';
import {
  STOCK_RECONCILIATION,
  STOCK_RECONCILIATION_COLLECTION,
  STOCK_RECONCILIATION_ITEMS,
  STOCK_RECONCILIATION_ITEMS_COLLECTION,
  type ReconciliationPurpose,
} from './documents.js';
import { stockError } from './errors.js';
import { parseSerials } from './serials.js';
import type { StockGlComposer } from './gl.js';
import {
  LEDGER_TABLE,
  instantOf,
  batchStateBefore,
  lastLive,
  lockPairs,
  previousLive,
  type StockEntryDraft,
  type StockVoucher,
} from './ledger.js';
import {
  accountIdOfNumber,
  assertCounterAccount,
  cell,
  dateText,
  flag,
  numberOf,
  readItems,
  roundTo,
  text,
  timeNow,
  timeText,
  type Row,
} from './voucher-common.js';

/**
 * The count (Kiểm kê) and the opening stock (Tồn đầu kỳ), k2-chung-tu.md 5.3 and 5.4. Both are a Stock Reconciliation: each line says
 * what is counted (the quantity, and the rate when it is to change); the approval turns it into receipts and issues at the posting
 * instant, so the ledger holds the difference and nothing else.
 *
 * A count keeps the book figure of a line whose quantity is left empty (the "uncounted" lines). The account facing the stock is the
 * shortage account (default 1381, TT99 TK152 §3.13 a) when the line lowers the value and the surplus account (default 3381) when it
 * raises it; an opening stock faces one account of the balance sheet, which the person names.
 */

const asPurpose = (value: unknown): ReconciliationPurpose =>
  value === 'openingStock' ? 'openingStock' : 'stockReconciliation';

/** Highest `seq`: "after every row of the pair at this instant". */
const LAST_SEQ = 2_147_483_647;

/** The shortage and surplus accounts the voucher falls back to: Stock Settings, else the accounts numbered 1381 and 3381. */
export async function countAccountDefaults(
  tx: DatabaseConnection,
): Promise<{ shortage: string | null; surplus: string | null; temporary: string | null }> {
  const knex = await tx.client<Knex>();
  const settings = (await knex('stock_settings')
    .where('id', 'main')
    .first('stock_count_shortage_account', 'stock_count_surplus_account'));
  const shortage =
    text(settings?.stock_count_shortage_account) ?? (await accountIdOfNumber(tx, '1381'));
  const surplus =
    text(settings?.stock_count_surplus_account) ?? (await accountIdOfNumber(tx, '3381'));
  // The temporary opening account: the one account of type Temporary the chart has (TT99 3388 "Phải trả, phải nộp khác"), when it has one.
  const temporary = (await knex('accounts')
    .where({ account_type: 'temporary', is_group: false, active: true })
    .orderBy('account_number')
    .first('id'));
  return { shortage, surplus, temporary: temporary ? String(temporary.id) : null };
}

export async function deriveCount(
  tx: DatabaseConnection,
  header: Row,
  items: Row[],
  options: { readonly refreshLines: boolean },
): Promise<void> {
  const context = await readStockContext(tx);
  const purpose = asPurpose(header.purpose);
  header.purpose = purpose;
  if (flag(header.setPostingTime)) {
    header.postingDate = text(header.postingDate) ?? companyToday();
    header.postingTime = timeText(header.postingTime);
  } else {
    header.postingDate = companyToday();
    header.postingTime = timeNow();
  }
  const defaults = await countAccountDefaults(tx);
  if (purpose === 'openingStock') {
    header.shortageAccount = null;
    header.surplusAccount = null;
    if (context.company.perpetual) header.expenseAccount = text(header.expenseAccount) ?? defaults.temporary;
    const account = text(header.expenseAccount);
    if (account) await assertCounterAccount(tx, account, { opening: true, field: 'expenseAccount' });
  } else {
    header.expenseAccount = null;
    if (context.company.perpetual) {
      header.shortageAccount = text(header.shortageAccount) ?? defaults.shortage;
      header.surplusAccount = text(header.surplusAccount) ?? defaults.surplus;
    }
    for (const field of ['shortageAccount', 'surplusAccount'] as const) {
      const account = text(header[field]);
      if (account) await assertCounterAccount(tx, account, { opening: false, field });
    }
  }
  if (!options.refreshLines) return;

  const places = context.precision.money;
  const info = await readItems(tx, items.map((row) => String(text(row.itemCode) ?? '')).filter(Boolean));
  const knex = await tx.client<Knex>();
  const seen = new Set<string>();
  let difference = 0;
  for (const [index, row] of items.entries()) {
    const code = text(row.itemCode);
    row.warehouse = text(row.warehouse) ?? text(header.setWarehouse);
    const item = code ? info.get(code) : undefined;
    if (item) {
      row.itemName = item.name;
      row.stockUom = item.uom;
      row.itemGroup = item.itemGroupName ?? item.itemGroup;
    }
    // An item kept by batch is counted once per batch.
    const key = `${code}\u0000${String(text(row.warehouse))}\u0000${String(text(row.batchNo) ?? '')}`;
    if (code && row.warehouse) {
      if (seen.has(key))
        throw stockError(
          'ACCOUNTING_STOCK_COUNT_DUPLICATE',
          'The same item and warehouse are counted twice.',
          cell(STOCK_RECONCILIATION_ITEMS, index, 'itemCode'),
        );
      seen.add(key);
    }
    const qty = row.qty === null || row.qty === undefined || row.qty === '' ? null : numberOf(row.qty);
    const rate =
      row.valuationRate === null || row.valuationRate === undefined || row.valuationRate === ''
        ? null
        : numberOf(row.valuationRate);
    if ((qty !== null && qty < 0) || (rate !== null && rate < 0))
      throw stockError(
        'ACCOUNTING_STOCK_COUNT_NEGATIVE',
        'A counted quantity or rate cannot be negative.',
        cell(STOCK_RECONCILIATION_ITEMS, index, qty !== null && qty < 0 ? 'qty' : 'valuationRate'),
      );
    row.qty = qty;
    row.valuationRate = rate;
    // The book figure the screen shows beside what is counted: the bin as it stands now (the approval re-reads it at the posting instant).
    const bin = await bookBin(knex, row);
    const curQty = numberOf(bin?.actual_qty);
    const curRate = numberOf(bin?.valuation_rate);
    row.currentQty = curQty;
    row.currentValuationRate = curRate;
    row.currentAmount = roundTo(curQty * curRate, places);
    const newQty = qty ?? curQty;
    const newRate = rate !== null && rate > 0 ? rate : curRate;
    row.amount = qty === null && rate === null ? row.currentAmount : roundTo(newQty * newRate, places);
    row.amountDifference = roundTo(numberOf(row.amount) - curQty * curRate, places);
    difference += numberOf(row.amountDifference);
  }
  header.differenceAmount = roundTo(difference, places);
}

/** The bin a count line is counted against: an item kept by batch has the figure of its batch (K1c), not the one of the pair. */
async function bookBin(
  knex: Knex,
  row: Readonly<Record<string, unknown>>,
): Promise<{ actual_qty?: unknown; valuation_rate?: unknown } | undefined> {
  const code = text(row.itemCode);
  const warehouse = text(row.warehouse);
  if (!code || !warehouse) return undefined;
  const lot = text(row.batchNo);
  return lot
    ? await knex('stock_batch_bins')
        .where({
          item_code: String(code),
          warehouse: String(warehouse),
          batch_no: String(lot),
        })
        .first('actual_qty', 'valuation_rate')
    : await knex('stock_bins')
        .where({ item_code: String(code), warehouse: String(warehouse) })
        .first('actual_qty', 'valuation_rate');
}

/** One line of a saved count whose book quantity is no longer what the draft says. */
export interface MovedBook {
  readonly itemCode: string;
  readonly itemName: string;
  readonly from: number;
  readonly to: number;
}

/** The lines of a saved count whose stock moved since it was saved: what "Xác nhận" says before it goes on. */
export async function movedBooks(
  connection: DatabaseConnection,
  id: string,
): Promise<MovedBook[]> {
  const rows = await connection.query
    .selectFrom(STOCK_RECONCILIATION_ITEMS_COLLECTION)
    .selectAll()
    .where('documentId', '=', id)
    .orderBy('sort')
    .execute<Row>();
  const counted = rows.filter(
    (row) => text(row.itemCode) && text(row.warehouse),
  );
  const knex = await connection.client<Knex>();
  const codes = [...new Set(counted.map((row) => String(text(row.itemCode))))];
  const warehouses = [
    ...new Set(counted.map((row) => String(text(row.warehouse)))),
  ];
  // The bins of the whole count in two reads (a few hundred lines must not be a few hundred statements).
  const held = new Map<string, number>();
  const keyOf = (...parts: readonly unknown[]): string =>
    parts.map((part) => (typeof part === 'string' ? part : '')).join('\u0000');
  for (let at = 0; at < codes.length; at += 500) {
    const part = codes.slice(at, at + 500);
    const bins = await knex('stock_bins')
      .whereIn('item_code', part)
      .whereIn('warehouse', warehouses)
      .select<Row[]>('item_code', 'warehouse', 'actual_qty');
    for (const bin of bins)
      held.set(
        keyOf(bin.item_code, bin.warehouse, ''),
        numberOf(bin.actual_qty),
      );
    if (!counted.some((row) => text(row.batchNo))) continue;
    const lots = await knex('stock_batch_bins')
      .whereIn('item_code', part)
      .whereIn('warehouse', warehouses)
      .select<Row[]>('item_code', 'warehouse', 'batch_no', 'actual_qty');
    for (const lot of lots)
      held.set(
        keyOf(lot.item_code, lot.warehouse, lot.batch_no),
        numberOf(lot.actual_qty),
      );
  }
  const moved: MovedBook[] = [];
  for (const row of counted) {
    const from = numberOf(row.currentQty);
    const to =
      held.get(
        keyOf(text(row.itemCode), text(row.warehouse), text(row.batchNo)),
      ) ?? 0;
    if (Math.abs(to - from) > 1e-9)
      moved.push({
        itemCode: String(text(row.itemCode)),
        itemName: String(text(row.itemName) ?? text(row.itemCode)),
        from,
        to,
      });
  }
  return moved;
}

export function stockReconciliationRules(): DocumentRules {
  return {
    lines: async (context, change) => {
      const merged: Row = { ...(change.before ?? {}), ...change.values };
      const lines = change.lines?.[STOCK_RECONCILIATION_ITEMS];
      const refresh = !!lines || !change.id;
      let rows: Row[] = lines ?? [];
      if (!lines && refresh && change.id)
        rows = await context.tx.query
          .selectFrom(STOCK_RECONCILIATION_ITEMS_COLLECTION)
          .selectAll()
          .where('documentId', '=', change.id)
          .orderBy('sort')
          .execute<Row>();
      await deriveCount(context.tx, merged, rows, { refreshLines: refresh });
      for (const name of [
        'purpose',
        'postingDate',
        'postingTime',
        'expenseAccount',
        'shortageAccount',
        'surplusAccount',
        'differenceAmount',
      ])
        if (name in merged) change.values[name] = merged[name];
    },
  };
}

/**
 * The reconciliation as the ledger takes it. Reads what each pair holds at the posting instant (after locking the pairs, so another
 * process cannot move it) and turns the difference into receipts and issues:
 * - quantity only, or the same rate: a receipt of the surplus or an issue of the shortage (valued by the method);
 * - a new rate on a pair that holds stock: the whole quantity out, the counted quantity in at the new rate;
 * - an uncounted line (no quantity, no rate): nothing.
 */
export async function reconciliationVoucher(
  tx: DatabaseConnection,
  id: string,
): Promise<StockVoucher> {
  const header = await tx.query
    .selectFrom(STOCK_RECONCILIATION_COLLECTION)
    .selectAll()
    .where('id', '=', id)
    .executeTakeFirst<Row>();
  if (!header) throw stockError('ACCOUNTING_STOCK_EMPTY', 'The count does not exist.', 'id');
  const items = await tx.query
    .selectFrom(STOCK_RECONCILIATION_ITEMS_COLLECTION)
    .selectAll()
    .where('documentId', '=', id)
    .orderBy('sort')
    .orderBy('id')
    .execute<Row>();
  if (!items.length) throw stockError('ACCOUNTING_STOCK_EMPTY', 'A count has no rows.', 'lines');
  const purpose = asPurpose(header.purpose);
  const context = await readStockContext(tx);
  let postingDate = String(header.postingDate).slice(0, 10);
  let postingTime = timeText(header.postingTime);
  if (!flag(header.setPostingTime)) {
    postingDate = companyToday();
    postingTime = timeNow();
    await tx.query
      .updateTable(STOCK_RECONCILIATION_COLLECTION)
      .set({ postingDate, postingTime })
      .where('id', '=', id)
      .execute();
  }
  if (purpose === 'openingStock' && context.company.perpetual && !text(header.expenseAccount))
    throw stockError(
      'ACCOUNTING_STOCK_COUNT_ACCOUNT',
      'An opening stock needs the account facing the stock (a temporary opening account).',
      'expenseAccount',
    );
  if (purpose === 'stockReconciliation' && context.company.perpetual) {
    for (const field of ['shortageAccount', 'surplusAccount'] as const)
      if (!text(header[field]))
        throw stockError('ACCOUNTING_STOCK_COUNT_ACCOUNT', 'The shortage and surplus accounts are required.', field);
  }
  const knex = await tx.client<Knex>();
  const pairs = items
    .filter((row) => text(row.itemCode) && text(row.warehouse))
    .map((row) => ({ item: String(row.itemCode), warehouse: String(text(row.warehouse)), uom: text(row.stockUom) }));
  await lockPairs(tx, pairs);
  const key = { postingDatetime: instantOf(postingDate, postingTime), seq: LAST_SEQ };
  const info = await readItems(tx, pairs.map((pair) => pair.item));
  const entries: StockEntryDraft[] = [];
  for (const [index, row] of items.entries()) {
    const item = String(row.itemCode);
    const warehouse = String(text(row.warehouse));
    const at = (field: string) => cell(STOCK_RECONCILIATION_ITEMS, index, field);
    const qty = row.qty === null || row.qty === undefined ? null : numberOf(row.qty);
    const rate = row.valuationRate === null || row.valuationRate === undefined ? null : numberOf(row.valuationRate);
    if (qty === null && rate === null) continue;
    // K1c: an item kept by batch is counted batch by batch: the book figures are those of the batch the line names.
    const batchNo = info.get(item)?.hasBatchNo ? text(row.batchNo) : null;
    if (info.get(item)?.hasBatchNo && !batchNo)
      throw stockError('ACCOUNTING_STOCK_BATCH_REQUIRED', 'A line of an item kept by batch names its batch.', at('batchNo'), {
        itemCode: item,
      });
    let curQty: number;
    let curRate: number;
    if (batchNo) {
      const state = await batchStateBefore(knex, item, warehouse, batchNo, key);
      curQty = state.qty;
      curRate = state.qty ? state.value / state.qty : 0;
    } else {
      const before = await previousLive(knex, item, warehouse, key);
      curQty = before?.qtyAfterTransaction ?? 0;
      curRate = before?.valuationRate ?? 0;
    }
    if (purpose === 'openingStock') {
      if (await lastLive(knex, item, warehouse)) {
        // What the screen says at the line: the item, the warehouse and the day of the first movement ("đã có phát sinh từ …").
        const first = await knex(LEDGER_TABLE)
          .where({ item_code: item, warehouse, is_cancelled: false })
          .orderBy('posting_datetime', 'asc')
          .first('posting_date');
        const named = await knex('warehouses').where({ id: warehouse }).first('name');
        throw stockError(
          'ACCOUNTING_STOCK_COUNT_OPENING_USED',
          'This item already moved in this warehouse: an opening stock goes only on a pair with no movement.',
          at('itemCode'),
          {
            itemCode: item,
            itemName: info.get(item)?.name ?? item,
            warehouse,
            warehouseName: text(named?.name) ?? warehouse,
            since: dateText(first?.posting_date),
          },
        );
      }
      if (!(qty !== null && qty > 0)) continue;
      const openingRate = rate ?? 0;
      if (!(openingRate > 0) && !flag(row.allowZeroValuationRate))
        throw stockError('ACCOUNTING_STOCK_RATE_MISSING', 'The rate of an opening stock is required.', at('valuationRate'));
      entries.push({
        itemCode: item,
        warehouse,
        actualQty: qty,
        incomingRate: openingRate,
        voucherDetailNo: String(row.id),
        batchNo: text(row.batchNo),
        serialNos: parseSerials(row.serialNo),
      });
      continue;
    }
    const newQty = qty ?? curQty;
    const rated = rate !== null && rate > 0;
    const detail = String(row.id);
    // K57b: serials are counted by the numbers that are missing or in surplus, so a count of serial items does not revalue.
    if (rated && curQty > 0 && Math.abs(rate - curRate) > 1e-9 && !info.get(item)?.hasSerialNo) {
      entries.push({ itemCode: item, warehouse, actualQty: -curQty, voucherDetailNo: detail, batchNo });
      if (newQty > 0)
        entries.push({ itemCode: item, warehouse, actualQty: newQty, incomingRate: rate, voucherDetailNo: detail, batchNo });
    } else if (newQty > curQty) {
      let incoming = rated ? rate : curRate;
      if (!(incoming > 0)) incoming = info.get(item)?.valuationRate ?? 0;
      if (!(incoming > 0) && !flag(row.allowZeroValuationRate))
        throw stockError('ACCOUNTING_STOCK_RATE_MISSING', 'This pair has no rate: enter the rate of the count.', at('valuationRate'));
      entries.push({
        itemCode: item,
        warehouse,
        actualQty: roundTo(newQty - curQty, 9),
        incomingRate: incoming,
        voucherDetailNo: detail,
        batchNo,
        serialNos: parseSerials(row.serialNo),
      });
    } else if (newQty < curQty) {
      entries.push({
        itemCode: item,
        warehouse,
        actualQty: -roundTo(curQty - newQty, 9),
        voucherDetailNo: detail,
        batchNo,
        serialNos: parseSerials(row.serialNo),
      });
    }
  }
  if (!entries.length)
    throw stockError(
      'ACCOUNTING_STOCK_COUNT_NO_CHANGE',
      purpose === 'openingStock' ? 'No line has a quantity to put in.' : 'The count equals the books: nothing to post.',
      'lines',
    );
  return {
    voucherType: STOCK_RECONCILIATION,
    voucherId: id,
    voucherNumber: text(header.number),
    postingDate,
    postingTime,
    entries,
    allowZeroRate: items.some((row) => flag(row.allowZeroValuationRate)),
    allowNegativeStock: false,
    // A count sets the book right; it does not use the goods, so an expired batch may be counted (K57b).
    expired: 'allow',
    serialLineTable: STOCK_RECONCILIATION_ITEMS,
  };
}

/** Which account faces a row: the opening account, or the surplus/shortage account by the net effect of the line on value. */
export function stockReconciliationComposer(): StockGlComposer {
  return {
    async counterAccount(tx, voucher, row) {
      const header = await tx.query
        .selectFrom(STOCK_RECONCILIATION_COLLECTION)
        .selectAll()
        .where('id', '=', voucher.id)
        .executeTakeFirst<Row>();
      if (!header) return null;
      if (asPurpose(header.purpose) === 'openingStock') return text(header.expenseAccount);
      const knex = await tx.client<Knex>();
      const net = (await knex('stock_ledger_entries')
        .where({ voucher_type: voucher.type, voucher_no: voucher.id, is_cancelled: false })
        .where('voucher_detail_no', row.voucherDetailNo)
        .sum({ total: 'stock_value_difference' })
        .first());
      return numberOf(net?.total) >= 0 ? text(header.surplusAccount) : text(header.shortageAccount);
    },
    async costCenter(tx, voucher) {
      const header = await tx.query
        .selectFrom(STOCK_RECONCILIATION_COLLECTION)
        .select('costCenter')
        .where('id', '=', voucher.id)
        .executeTakeFirst<Row>();
      return text(header?.costCenter);
    },
  };
}

/** After the approval: the book figure each line was counted against and the difference, from the ledger's own rows. */
export async function afterCountStep(
  tx: DatabaseConnection,
  step: { readonly id: string; readonly cancelling: boolean },
): Promise<void> {
  if (step.cancelling) return;
  const knex = await tx.client<Knex>();
  const context = await readStockContext(tx);
  const places = context.precision.money;
  const rows = (await knex('stock_ledger_entries')
    .where({ voucher_type: STOCK_RECONCILIATION, voucher_no: step.id, is_cancelled: false })
    .orderBy('seq')
    .select(
      'voucher_detail_no',
      'posting_datetime',
      'seq',
      'actual_qty',
      'qty_after_transaction',
      'stock_value',
      'stock_value_difference',
      'valuation_rate',
    ));
  const lines = await tx.query
    .selectFrom(STOCK_RECONCILIATION_ITEMS_COLLECTION)
    .selectAll()
    .where('documentId', '=', step.id)
    .execute<Row>();
  let difference = 0;
  for (const line of lines) {
    const mine = rows.filter((row) => row.voucher_detail_no === line.id);
    if (!mine.length) continue;
    const first = mine[0];
    const last = mine[mine.length - 1];
    // A batch line is counted against its own batch: the pair's running figures on the row would mix in the other batches,
    // so the book figure is the batch's own state just before the voucher's first row.
    const lot = text(line.batchNo);
    const lotBefore = lot
      ? await batchStateBefore(knex, String(text(line.itemCode)), String(text(line.warehouse)), lot, {
          postingDatetime: first.posting_datetime,
          seq: numberOf(first.seq),
        })
      : null;
    const curQty = lotBefore
      ? roundTo(lotBefore.qty, 9)
      : roundTo(numberOf(first.qty_after_transaction) - numberOf(first.actual_qty), 9);
    const curAmount = lotBefore
      ? roundTo(lotBefore.value, places)
      : roundTo(numberOf(first.stock_value) - numberOf(first.stock_value_difference), places);
    const delta = roundTo(
      mine.reduce((all, row) => all + numberOf(row.stock_value_difference), 0),
      places,
    );
    difference += delta;
    await tx.query
      .updateTable(STOCK_RECONCILIATION_ITEMS_COLLECTION)
      .set({
        currentQty: curQty,
        currentAmount: curAmount,
        currentValuationRate: curQty ? roundTo(curAmount / curQty, places + 3) : 0,
        amount: roundTo(numberOf(last.stock_value), places),
        amountDifference: delta,
      })
      .where('id', '=', line.id)
      .execute();
  }
  await tx.query
    .updateTable(STOCK_RECONCILIATION_COLLECTION)
    .set({ differenceAmount: roundTo(difference, places) })
    .where('id', '=', step.id)
    .execute();
}
