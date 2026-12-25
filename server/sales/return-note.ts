import type { DatabaseConnection } from '@nocobase/db';

import { companyToday } from '../accounting/company-today.js';
import { numberOf, roundTo } from '../accounting/posting-math.js';
import { dateText, flag, text } from '../accounting/records.js';
import { docKey } from '../documents/registry.js';
import { DocumentError } from '../documents/values.js';
import { COUNTED_STATUSES } from '../process/declaration.js';
import { lockEntries } from '../process/progress.js';
import { parseSerials, serialKey, serialText } from '../stock/serials.js';
import type { StockEntryDraft, StockVoucher } from '../stock/ledger.js';
import { timeNow } from '../stock/voucher-common.js';
import {
  buildSalesDocument,
  storedLines,
  type SalesRights,
  type SalesValues,
} from './build.js';
import { DELIVERY_NOTE, SALES_ORDER } from './documents.js';
import {
  lineField,
  readItems,
  refuse,
  type Row,
  type SalesDeps,
} from './shared.js';

/**
 * The delivery note that takes goods back (docs/design/ban-hang-fields/dot-4-tra-hang.md 1, 3, 4, 5.1): `isReturn` and `returnAgainst`
 * name the note it returns, each row names the row of that note (`dnDetail`). The person types positive quantities; the note stores them
 * negative with the money negative, the way ERPNext's return does (`make_sales_return`, `validate_returned_items`:
 * controllers/sales_and_purchase_return.py:221). The goods go back into the warehouse at the cost they left at (`incomingRate` of the
 * source row, selling_controller.py `set_incoming_rate`), so the stock ledger and, for a company that keeps stock by `perpetual`,
 * Nợ 154/155/156 / Có 632 are the exact reverse of the delivery (TT99 TK 632 Bên Có; TT133 Điều 62 Bên Có).
 */

/** The states a source note may be returned from: what an approved note says. */
export const SOURCE_STATUSES = ['approved', 'active', 'completed'];

/** The states of a return note that count: not a draft, not a cancelled one. */
const COUNTED = [...COUNTED_STATUSES];

export const EPSILON = 1e-6;

/** Whether a price was typed (a row read back from the store always has one, which is the source's). */
const typedRate = (value: unknown): boolean =>
  value !== undefined && value !== null && value !== '';

async function headOf(
  tx: DatabaseConnection,
  id: string,
): Promise<Row | undefined> {
  return tx.query
    .selectFrom('deliveryNotes')
    .selectAll()
    .where('id', '=', id)
    .executeTakeFirst<Row>();
}

async function linesOfNote(tx: DatabaseConnection, id: string): Promise<Row[]> {
  return tx.query
    .selectFrom('deliveryNoteItems')
    .selectAll()
    .where('documentId', '=', id)
    .orderBy('sort')
    .orderBy('id')
    .execute<Row>();
}

/** The note a return is made against: approved, not cancelled, not a return itself. */
export async function readReturnSource(
  tx: DatabaseConnection,
  id: string | null,
): Promise<Row> {
  const source = id ? await headOf(tx, id) : undefined;
  if (!source)
    return refuse(
      'SALES_RETURN_SOURCE',
      'Choose the delivery note the goods came from.',
      'returnAgainst',
    );
  if (String(source.status) === 'cancelled')
    refuse(
      'SALES_RETURN_AGAINST_CANCELLED',
      'The delivery note was cancelled, nothing comes back from it.',
      'returnAgainst',
      { number: text(source.number) ?? '' },
    );
  if (!SOURCE_STATUSES.includes(String(source.status)))
    refuse(
      'SALES_RETURN_SOURCE',
      'Only an approved delivery note can be returned.',
      'returnAgainst',
      { number: text(source.number) ?? '' },
    );
  if (flag(source.isReturn))
    refuse(
      'SALES_RETURN_SOURCE',
      'A return cannot be made against another return.',
      'returnAgainst',
      { number: text(source.number) ?? '' },
    );
  return source;
}

/** The rows of approved return notes that name one of `ids` (`dnDetail`), not those of the note `except`. */
export async function returnRowsOf(
  tx: DatabaseConnection,
  ids: readonly string[],
  except: string | null,
): Promise<Row[]> {
  if (!ids.length) return [];
  const rows = await tx.query
    .selectFrom('deliveryNoteItems')
    .innerJoin(
      'deliveryNotes',
      'deliveryNotes.id',
      'deliveryNoteItems.documentId',
    )
    .select([
      'deliveryNoteItems.id as id',
      'deliveryNoteItems.documentId as documentId',
      'deliveryNoteItems.dnDetail as dnDetail',
      'deliveryNoteItems.qty as qty',
      'deliveryNoteItems.serialNo as serialNo',
      'deliveryNoteItems.batchNo as batchNo',
      'deliveryNoteItems.conversionFactor as conversionFactor',
    ])
    .where('deliveryNoteItems.dnDetail', 'in', [...ids])
    .where('deliveryNotes.isReturn', '=', true)
    .where('deliveryNotes.status', 'in', COUNTED)
    .execute<Row>();
  return except
    ? rows.filter((row) => String(row.documentId) !== except)
    : rows;
}

/** One batch a row left the warehouse with, in stock units. */
export interface Lot {
  readonly delivered: number;
  readonly returned: number;
}

/**
 * The batches each row of a delivery (a note, or an invoice that took the goods out) left the warehouse with, by the row's id, from the
 * stock ledger: a row whose batches were picked by expiry holds none itself. `returned` counts the approved return notes.
 */
export async function lotsOfVoucher(
  tx: DatabaseConnection,
  voucherId: string,
  except: string | null = null,
): Promise<Map<string, Map<string, Lot>>> {
  const out = new Map<string, Map<string, Lot>>();
  const entries = await tx.query
    .selectFrom('stockLedgerEntries')
    .select(['voucherDetailNo', 'batchNo', 'actualQty'])
    .where('voucherNo', '=', voucherId)
    .where('isCancelled', '=', false)
    .execute<Row>();
  for (const entry of entries) {
    const batch = text(entry.batchNo);
    const detail = text(entry.voucherDetailNo);
    const qty = -numberOf(entry.actualQty);
    if (!batch || !detail || !(qty > 0)) continue;
    const lots = out.get(detail) ?? new Map<string, Lot>();
    const lot = lots.get(batch) ?? { delivered: 0, returned: 0 };
    lots.set(batch, { ...lot, delivered: roundTo(lot.delivered + qty, 9) });
    out.set(detail, lots);
  }
  for (const row of await returnRowsOf(tx, [...out.keys()], except)) {
    const lots = out.get(String(row.dnDetail));
    const lot = lots?.get(text(row.batchNo) ?? '');
    if (lots && lot)
      lots.set(String(row.batchNo), {
        ...lot,
        returned: roundTo(
          lot.returned -
            numberOf(row.qty) * (numberOf(row.conversionFactor) || 1),
          9,
        ),
      });
  }
  return out;
}

/** What one row of the source note still gives back, in the unit of that row. */
export interface ReturnableNoteLine {
  readonly line: Row;
  /** What the note delivered. */
  readonly delivered: number;
  /** What approved returns already took. */
  readonly returned: number;
  readonly remaining: number;
  /** The serials of the row that did not come back yet. */
  readonly serials: readonly string[];
}

export async function returnableNoteLines(
  tx: DatabaseConnection,
  source: Row,
  except: string | null,
): Promise<Map<string, ReturnableNoteLine>> {
  const lines = await linesOfNote(tx, String(source.id));
  const back = await returnRowsOf(
    tx,
    lines.map((line) => String(line.id)),
    except,
  );
  const out = new Map<string, ReturnableNoteLine>();
  for (const line of lines) {
    const mine = back.filter((row) => String(row.dnDetail) === String(line.id));
    const returned = roundTo(
      mine.reduce((sum, row) => sum - numberOf(row.qty), 0),
      9,
    );
    const gone = new Set(
      mine.flatMap((row) => parseSerials(row.serialNo)).map(serialKey),
    );
    const delivered = numberOf(line.qty);
    out.set(String(line.id), {
      line,
      delivered,
      returned,
      remaining: roundTo(Math.max(delivered - returned, 0), 9),
      serials: parseSerials(line.serialNo).filter(
        (serial) => !gone.has(serialKey(serial)),
      ),
    });
  }
  return out;
}

const NEGATED_ROW = [
  'qty',
  'stockQty',
  'amount',
  'netAmount',
  'baseAmount',
  'baseNetAmount',
] as const;
const NEGATED_HEAD = [
  'totalQty',
  'total',
  'baseTotal',
  'netTotal',
  'baseNetTotal',
  'totalTaxesAndCharges',
  'baseTotalTaxesAndCharges',
  'grandTotal',
  'baseGrandTotal',
  'roundingAdjustment',
  'baseRoundingAdjustment',
  'roundedTotal',
  'baseRoundedTotal',
] as const;
const NEGATED_TAX = [
  'taxAmount',
  'taxAmountAfterDiscountAmount',
  'total',
  'baseTaxAmount',
  'baseTotal',
  'baseTaxAmountAfterDiscountAmount',
  'netAmount',
  'baseNetAmount',
] as const;

const negate = (row: Row, names: readonly string[]): void => {
  for (const name of names)
    if (row[name] !== undefined && row[name] !== null)
      row[name] = -Math.abs(numberOf(row[name])) || 0;
};

/** The head fields a return takes from the note it returns. */
const HEAD_FROM_SOURCE = [
  'customer',
  'currency',
  'conversionRate',
  'sellingPriceList',
  'taxCategory',
  'taxesAndCharges',
  'applyDiscountOn',
  'additionalDiscountPercentage',
  'setWarehouse',
  'costCenter',
  'project',
] as const;

/**
 * Fills and checks the rows of a return note and works out their money, on every save and again at approval. The rows come back with
 * positive figures worked out by the same builder as a delivery, then every quantity and amount is made negative.
 */
export async function buildReturnNote(
  tx: DatabaseConnection,
  deps: SalesDeps,
  header: Row,
  sent: readonly Row[],
  sentTaxes: readonly Row[],
  rights: SalesRights,
  except: string | null,
): Promise<SalesValues> {
  const source = await readReturnSource(tx, text(header.returnAgainst));
  const sourceId = String(source.id);
  if (header.customer && text(header.customer) !== text(source.customer))
    refuse(
      'SALES_RETURN_SOURCE',
      'The return must be for the customer of the note it returns.',
      'customer',
    );
  const day = dateText(header.postingDate) ?? companyToday();
  if (day < (dateText(source.postingDate) ?? ''))
    refuse(
      'SALES_RETURN_DATE',
      'The return cannot be dated before the goods were delivered.',
      'postingDate',
    );
  if (!text(header.returnReason))
    refuse(
      'SALES_RETURN_REASON',
      'Say why the goods are returned.',
      'returnReason',
    );
  const lines = await returnableNoteLines(tx, source, except);
  const items = await readItems(
    tx,
    [...lines.values()].map((one) => String(one.line.itemCode)),
  );
  const sold = await lotsOfVoucher(tx, sourceId, except);
  const lotTaken = new Map<string, number>();
  const taken = new Map<string, number>();
  const serialsTaken = new Map<string, Set<string>>();
  const rows: Row[] = [];
  for (const [index, raw] of sent.entries()) {
    const wanted = text(raw.dnDetail);
    const found =
      (wanted ? lines.get(wanted) : undefined) ??
      (wanted
        ? undefined
        : [...lines.values()].find(
            (one) => String(one.line.itemCode) === text(raw.itemCode),
          ));
    if (!found)
      throw new DocumentError(
        'INVALID_VALUE',
        `Row ${index + 1}: the item is not on the note it returns.`,
        lineField(index, 'itemCode'),
      );
    const line = found.line;
    const lineId = String(line.id);
    const item = items.get(String(line.itemCode));
    const name = text(line.itemName) ?? item?.name ?? '';
    const typed = Math.abs(numberOf(raw.qty));
    if (!(typed > 0))
      refuse(
        'SALES_QTY',
        `Row ${index + 1}: the returned quantity must be above zero.`,
        lineField(index, 'qty'),
        { item: name },
      );
    const before = taken.get(lineId) ?? 0;
    const left = roundTo(Math.max(found.remaining - before, 0), 9);
    if (typed > left + EPSILON)
      refuse(
        'SALES_RETURN_QTY_EXCEEDS',
        `${name}: only ${left} can still be returned.`,
        lineField(index, 'qty'),
        { item: name, remaining: left, delivered: found.delivered },
      );
    taken.set(lineId, before + typed);
    if (typedRate(raw.rate)) {
      if (numberOf(raw.rate) > numberOf(line.rate) + EPSILON)
        refuse(
          'SALES_RETURN_RATE_EXCEEDS',
          `${name}: the price cannot be higher than the ${numberOf(line.rate)} of the note it returns.`,
          lineField(index, 'rate'),
          { item: name, rate: numberOf(line.rate) },
        );
    }
    const warehouse = text(raw.warehouse) ?? text(line.warehouse);
    if (item?.isStockItem && !warehouse)
      refuse(
        'SALES_RETURN_NEEDS_WAREHOUSE',
        `Choose the warehouse the ${name} goes back to.`,
        lineField(index, 'warehouse'),
        { item: name },
      );
    // The serials that come back are some of the ones that left, none of them twice.
    let serialNo: string | null = null;
    if (parseSerials(line.serialNo).length) {
      const used = serialsTaken.get(lineId) ?? new Set<string>();
      const available = new Map(
        found.serials
          .filter((serial) => !used.has(serialKey(serial)))
          .map((serial) => [serialKey(serial), serial]),
      );
      const chosen = parseSerials(raw.serialNo);
      // Nothing named and everything that is left coming back: the serials that are left are the ones.
      const picked = chosen.length
        ? chosen.map((serial) => available.get(serialKey(serial)) ?? '')
        : typed >= left - EPSILON
          ? [...available.values()]
          : [];
      if (
        picked.length !== Math.round(typed) ||
        Math.round(typed) !== typed ||
        picked.some((serial) => !serial) ||
        new Set(picked.map(serialKey)).size !== picked.length
      )
        refuse(
          'SALES_RETURN_SERIALS',
          `${name}: name which ${typed} serial numbers come back, from the ones that left.`,
          lineField(index, 'serialNo'),
          { item: name, qty: typed },
        );
      for (const serial of picked) used.add(serialKey(serial));
      serialsTaken.set(lineId, used);
      serialNo = serialText(picked);
    }
    // The batch that comes back is one the row left with; picked by hand when it left with several.
    let batchNo = text(line.batchNo);
    const lots = sold.get(lineId);
    if (!batchNo && lots?.size) {
      batchNo = lots.size === 1 ? [...lots.keys()][0] : text(raw.batchNo);
      const lot = batchNo ? lots.get(batchNo) : undefined;
      if (!lot)
        refuse(
          'SALES_RETURN_BATCH',
          `${name}: choose the batch that comes back, from the ones delivered.`,
          lineField(index, 'batchNo'),
          { item: name },
        );
      const factor = numberOf(line.conversionFactor) || 1;
      const key = `${lineId}\u0001${batchNo}`;
      const held = lotTaken.get(key) ?? 0;
      const free = roundTo(lot.delivered - lot.returned - held, 9);
      if (typed * factor > free + EPSILON)
        refuse(
          'SALES_RETURN_QTY_EXCEEDS',
          `${name}: only ${roundTo(free / factor, 9)} of batch ${batchNo} can still be returned.`,
          lineField(index, 'qty'),
          {
            item: name,
            remaining: roundTo(free / factor, 9),
            delivered: roundTo(lot.delivered / factor, 9),
          },
        );
      lotTaken.set(key, held + typed * factor);
    }
    rows.push({
      ...raw,
      itemCode: line.itemCode,
      itemName: line.itemName,
      description: line.description,
      itemGroup: line.itemGroup,
      uom: line.uom,
      conversionFactor: line.conversionFactor,
      stockUom: line.stockUom,
      qty: typed,
      warehouse,
      batchNo,
      serialNo,
      priceListRate: line.priceListRate,
      discountPercentage: line.discountPercentage,
      discountAmount: line.discountAmount,
      rate: typedRate(raw.rate) ? numberOf(raw.rate) : numberOf(line.rate),
      itemTaxTemplate: line.itemTaxTemplate,
      againstSalesOrder: text(line.againstSalesOrder),
      soDetail: text(line.soDetail),
      againstSalesInvoice: null,
      siDetail: null,
      dnDetail: lineId,
      expenseAccount: text(line.expenseAccount),
      costCenter: text(line.costCenter),
      project: text(line.project),
      incomingRate: null,
      invoicedQty: 0,
      returnedQty: 0,
      loaded: false,
    });
  }
  if (!rows.length)
    refuse(
      'SALES_NO_ITEMS',
      'Type what comes back on at least one row.',
      'lines',
    );

  // A day chosen other than today stands when the return is approved (`returnNoteVoucher`); today takes the real time.
  const chosen = day !== companyToday();
  const base: Row = { ...header, postingDate: day };
  for (const name of HEAD_FROM_SOURCE) base[name] = source[name] ?? null;
  // The additional discount of a fixed sum is not carried: a return takes the rows' own prices.
  base.discountAmount = null;
  const taxes = sentTaxes.length
    ? sentTaxes
    : (await storedLines(tx, 'delivery', sourceId)).taxes;
  const built = await buildSalesDocument(
    tx,
    deps,
    'delivery',
    base,
    rows,
    taxes,
    rights,
  );
  if (chosen) built.header.setPostingTime = true;
  for (const row of built.items) {
    negate(row, NEGATED_ROW);
    row.loaded = false;
    row.returnedQty = 0;
  }
  for (const row of built.taxes) negate(row, NEGATED_TAX);
  for (const row of built.itemWiseTaxDetails)
    negate(row, ['amount', 'taxableAmount']);
  negate(built.header, NEGATED_HEAD);
  built.header.inWords = null;
  built.header.baseInWords = null;
  for (const name of HEAD_FROM_SOURCE)
    if (!(name in built.header)) built.header[name] = base[name];
  // The head names the warehouse the goods go back to when every row goes to the same one (mock phieu-giao-phieu-tra: "Kho Kho Thủ Đức").
  if (!text(built.header.setWarehouse)) {
    const stores = new Set(built.items.map((row) => text(row.warehouse) ?? ''));
    const only = stores.size === 1 ? [...stores][0] : '';
    if (only) built.header.setWarehouse = only;
  }
  return built;
}

/**
 * The checks of a return note being approved, under the locks: the note it returns and the orders are locked first, what can still be
 * returned is read again (another return may have taken part of it since the draft was saved) and the customer may still be dealt with.
 */
export async function assertReturnable(
  tx: DatabaseConnection,
  record: Row,
  rows: readonly Row[],
): Promise<void> {
  const id = String(record.id);
  const sourceId = text(record.returnAgainst);
  if (!sourceId)
    return refuse(
      'SALES_RETURN_SOURCE',
      'Choose the delivery note the goods came from.',
      'returnAgainst',
    );
  await lockEntries(tx, [
    docKey(DELIVERY_NOTE, sourceId),
    ...[
      ...new Set(rows.flatMap((row) => text(row.againstSalesOrder) ?? [])),
    ].map((order) => docKey(SALES_ORDER, order)),
  ]);
  const source = await readReturnSource(tx, sourceId);
  if (!text(record.returnReason))
    refuse(
      'SALES_RETURN_REASON',
      'Say why the goods are returned.',
      'returnReason',
    );
  if (!rows.length)
    refuse('SALES_NO_ITEMS', 'The delivery note has no item line.', 'lines');
  const lines = await returnableNoteLines(tx, source, id);
  const items = await readItems(
    tx,
    rows.map((row) => String(row.itemCode)),
  );
  const sold = await lotsOfVoucher(tx, sourceId, id);
  const lotAdded = new Map<string, number>();
  const added = new Map<string, number>();
  for (const [index, row] of rows.entries()) {
    const found = lines.get(text(row.dnDetail) ?? '');
    const name = text(row.itemName) ?? '';
    if (!found)
      throw new DocumentError(
        'INVALID_VALUE',
        `Row ${index + 1}: the item is not on the note it returns.`,
        lineField(index, 'itemCode'),
      );
    const typed = Math.abs(numberOf(row.qty));
    if (!(typed > 0) || numberOf(row.qty) > 0)
      refuse(
        'SALES_RETURN_NEGATIVE_ONLY',
        `Row ${index + 1}: the quantity of a return is negative.`,
        lineField(index, 'qty'),
        { item: name },
      );
    const before = added.get(String(found.line.id)) ?? 0;
    added.set(String(found.line.id), before + typed);
    if (typed + before > found.remaining + EPSILON)
      refuse(
        'SALES_RETURN_QTY_EXCEEDS',
        `${name}: only ${found.remaining} can still be returned.`,
        lineField(index, 'qty'),
        { item: name, remaining: found.remaining, delivered: found.delivered },
      );
    const batch = text(row.batchNo);
    const lot = batch ? sold.get(String(found.line.id))?.get(batch) : undefined;
    if (lot) {
      const factor = numberOf(found.line.conversionFactor) || 1;
      const key = `${String(found.line.id)}\u0001${batch}`;
      const held = (lotAdded.get(key) ?? 0) + typed * factor;
      lotAdded.set(key, held);
      if (held > lot.delivered - lot.returned + EPSILON)
        refuse(
          'SALES_RETURN_QTY_EXCEEDS',
          `${name}: more of batch ${batch} than was delivered and not yet returned.`,
          lineField(index, 'qty'),
          {
            item: name,
            remaining: roundTo((lot.delivered - lot.returned) / factor, 9),
            delivered: roundTo(lot.delivered / factor, 9),
          },
        );
    }
    if (items.get(String(row.itemCode))?.isStockItem && !text(row.warehouse))
      refuse(
        'SALES_RETURN_NEEDS_WAREHOUSE',
        `Choose the warehouse the ${name} goes back to.`,
        lineField(index, 'warehouse'),
        { item: name },
      );
  }
}

/** The stock rows of a return note: every row of an item kept in stock goes back into its warehouse at the cost it left at. */
export async function returnNoteVoucher(
  tx: DatabaseConnection,
  record: Row,
  rows: readonly Row[],
): Promise<StockVoucher> {
  const id = String(record.id);
  const source = await readReturnSource(tx, text(record.returnAgainst));
  const sourceLines = await linesOfNote(tx, String(source.id));
  const byId = new Map(sourceLines.map((line) => [String(line.id), line]));
  let postingDate = dateText(record.postingDate) ?? companyToday();
  let postingTime = text(record.postingTime) ?? timeNow();
  if (!flag(record.setPostingTime)) {
    postingDate = companyToday();
    postingTime = timeNow();
    await tx.query
      .updateTable('deliveryNotes')
      .set({ postingDate, postingTime })
      .where('id', '=', id)
      .execute();
  }
  const sourceDay = dateText(source.postingDate) ?? '';
  const sourceTime = text(source.postingTime) ?? '00:00:00';
  if (
    postingDate < sourceDay ||
    // By the minute: the form types no seconds, the delivery note holds them.
    (postingDate === sourceDay &&
      postingTime.slice(0, 5) < sourceTime.slice(0, 5))
  )
    refuse(
      'SALES_RETURN_DATE',
      'The return cannot be dated before the goods were delivered.',
      'postingDate',
    );
  const goods = await readItems(
    tx,
    rows.map((row) => String(row.itemCode)),
  );
  const entries: StockEntryDraft[] = [];
  let free = false;
  for (const row of rows) {
    if (!goods.get(String(row.itemCode))?.isStockItem) continue;
    const qty = roundTo(
      Math.abs(
        numberOf(row.stockQty) ||
          numberOf(row.qty) * (numberOf(row.conversionFactor) || 1),
      ),
      9,
    );
    if (!(qty > 0)) continue;
    const from = byId.get(text(row.dnDetail) ?? '');
    // The cost the goods left at, per stock unit (selling_controller.py `set_incoming_rate`:639).
    const rate = numberOf(from?.incomingRate);
    if (!(rate > 0)) free = true;
    await tx.query
      .updateTable('deliveryNoteItems')
      .set({ incomingRate: rate })
      .where('id', '=', String(row.id))
      .execute();
    entries.push({
      itemCode: String(row.itemCode),
      warehouse: String(row.warehouse),
      actualQty: qty,
      incomingRate: rate,
      voucherDetailNo: String(row.id),
      returnAgainstDetailNo: text(row.dnDetail),
      project: text(row.project),
      batchNo: text(row.batchNo),
      serialNos: parseSerials(row.serialNo),
    });
  }
  return {
    voucherType: DELIVERY_NOTE,
    voucherId: id,
    voucherNumber: text(record.number),
    postingDate,
    postingTime,
    entries,
    // The goods come back: a batch past its expiry date is taken back all the same.
    expired: 'allow',
    ...(free ? { allowZeroRate: true } : {}),
    serialLineTable: 'deliveryNoteItems',
  };
}

/**
 * "Đã trả" on the rows of the notes returned and how much of each note is returned (`progressReturned`); the note's share still to bill
 * follows (`writeNotesInvoiced`). Read again from the approved returns, so approving and cancelling are the same work (status_updater.py).
 */
export async function writeReturnedOfNotes(
  tx: DatabaseConnection,
  noteIds: readonly string[],
): Promise<void> {
  for (const noteId of [...new Set(noteIds)]) {
    const lines = await linesOfNote(tx, noteId);
    const back = await returnRowsOf(
      tx,
      lines.map((line) => String(line.id)),
      null,
    );
    let amount = 0;
    let given = 0;
    let qty = 0;
    let gave = 0;
    for (const line of lines) {
      const returned = roundTo(
        back
          .filter((row) => String(row.dnDetail) === String(line.id))
          .reduce((sum, row) => sum - numberOf(row.qty), 0),
        9,
      );
      if (Math.abs(returned - numberOf(line.returnedQty)) >= 1e-9)
        await tx.query
          .updateTable('deliveryNoteItems')
          .set({ returnedQty: returned })
          .where('id', '=', String(line.id))
          .execute();
      const asked = numberOf(line.qty);
      const share = asked > 0 ? Math.min(returned / asked, 1) : 0;
      amount += numberOf(line.baseNetAmount);
      given += numberOf(line.baseNetAmount) * share;
      qty += asked;
      gave += Math.min(returned, asked);
    }
    const progress = amount
      ? (given / amount) * 100
      : qty
        ? (gave / qty) * 100
        : 0;
    await tx.query
      .updateTable('deliveryNotes')
      .set({ progressReturned: roundTo(progress, 2) })
      .where('id', '=', noteId)
      .execute();
  }
}
