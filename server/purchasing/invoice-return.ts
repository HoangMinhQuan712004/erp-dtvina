import type { DatabaseConnection } from '@nocobase/db';
import type { Knex } from 'knex';

import { readCompany } from '../accounting/company.js';
import { bookShare, debtFigures } from '../accounting/debt-currency.js';
import type { InvoiceLines } from '../accounting/invoice-store.js';
import { numberOf, precisionOf, roundTo } from '../accounting/posting-math.js';
import type {
  PostingBuildContext,
  PostingLine,
} from '../accounting/posting-types.js';
import { dateText, flag, text } from '../accounting/records.js';
import { parseSerials } from '../stock/serials.js';
import { factorOf } from '../catalogs/uom.js';
import { docKey } from '../documents/registry.js';
import { DocumentError } from '../documents/values.js';
import { lockEntries } from '../process/progress.js';
import { instantOf, LEDGER_TABLE } from '../stock/ledger.js';
import { goodsAccountOf, type GoodsDeps } from './capture.js';
import { returnExchangeLines } from './return-exchange.js';
import {
  APPROVED_STATUSES,
  costOfGoodsAccount,
  EPSILON,
  inUnit,
  lostVatOf,
  overMetadata,
  parseList,
  partOf,
  QTY_PLACES,
  returnRate,
  returnRowsOf,
  returnTime,
  stockAt,
  type Receiving,
} from './returns.js';
import { lineField, readItems, refuse, today, type Row } from './shared.js';

/**
 * A purchase invoice with the return flag that gives goods back (dot-4 1.2 to 1.4 and 8.1). Its quantities and money are
 * negative. At approval everything its entries are built from is kept in `returnBooking` and, for the next return of the
 * same line, in `returnShares` on its rows: a repost reads them and works nothing out again.
 */

interface TaxPart {
  readonly account: string;
  readonly costCenter: string | null;
  readonly amount: number;
  readonly vat: boolean;
}

/** What one return row gives back of its source row, all positive. */
export interface ReturnShares {
  readonly stockQty: number;
  readonly net: number;
  readonly netDoc: number;
  readonly taxes: readonly TaxPart[];
}

interface Source {
  readonly receiving: Receiving;
  readonly warehouse: string;
  readonly batchNo: string | null;
}

/** What one line of an invoice can still give back. */
export interface ReturnableInvoiceLine {
  readonly row: Row;
  readonly goods: boolean;
  readonly sources: readonly Source[];
  /** Stock units: billed, arrived, returned before. */
  readonly billed: number;
  readonly arrived: number;
  readonly returned: number;
  readonly orderShort: number | null;
}

const rowsOf = (tx: DatabaseConnection, id: string): Promise<Row[]> =>
  tx.query
    .selectFrom('purchaseInvoiceItems')
    .selectAll()
    .where('documentId', '=', id)
    .orderBy('sort')
    .execute<Row>();

const headOf = (tx: DatabaseConnection, id: string): Promise<Row | undefined> =>
  tx.query
    .selectFrom('purchaseInvoices')
    .selectAll()
    .where('id', '=', id)
    .executeTakeFirst<Row>();

/**
 * Whether a return of this invoice gives goods back: the invoice received its goods, was matched with a receipt, or
 * waits for goods.
 */
export async function givesGoodsBack(
  tx: DatabaseConnection,
  originalId: string,
): Promise<boolean> {
  const head = await headOf(tx, originalId);
  if (!head || !flag(head.goodsCaptured) || flag(head.isReturn)) return false;
  if (flag(head.updateStock)) return true;
  const rows = await rowsOf(tx, originalId);
  if (
    rows.some(
      (row) => text(row.purchaseReceiptItem) || numberOf(row.awaitingQty) > 0,
    )
  )
    return true;
  // Goods that arrived after the invoice, all of them: nothing waits any more, but their receipts name the rows.
  const arrived = rows.length
    ? await tx.query
        .selectFrom('purchaseReceiptItems')
        .innerJoin(
          'purchaseReceipts',
          'purchaseReceipts.id',
          'purchaseReceiptItems.documentId',
        )
        .select(['purchaseReceiptItems.id as id'])
        .where(
          'purchaseReceiptItems.purchaseInvoiceItem',
          'in',
          rows.map((row) => String(row.id)),
        )
        .where('purchaseReceipts.status', 'in', APPROVED_STATUSES)
        .executeTakeFirst<Row>()
    : undefined;
  return Boolean(arrived);
}

export async function returnableInvoiceLines(
  tx: DatabaseConnection,
  original: Row,
  except: string | null,
): Promise<Map<string, ReturnableInvoiceLine>> {
  const rows = await rowsOf(tx, String(original.id));
  const ids = rows.map((row) => String(row.id));
  const items = await readItems(
    tx,
    rows.map((row) => text(row.itemCode) ?? ''),
  );
  // Goods billed before they arrived came in by their own receipts.
  const arrivals = ids.length
    ? await tx.query
        .selectFrom('purchaseReceiptItems')
        .innerJoin(
          'purchaseReceipts',
          'purchaseReceipts.id',
          'purchaseReceiptItems.documentId',
        )
        .select([
          'purchaseReceiptItems.id as id',
          'purchaseReceiptItems.documentId as documentId',
          'purchaseReceiptItems.purchaseInvoiceItem as invoiceItem',
          'purchaseReceiptItems.qty as qty',
          'purchaseReceiptItems.conversionFactor as conversionFactor',
          'purchaseReceiptItems.warehouse as warehouse',
          'purchaseReceiptItems.batchNo as batchNo',
        ])
        .where('purchaseReceiptItems.purchaseInvoiceItem', 'in', ids)
        .where('purchaseReceipts.status', 'in', APPROVED_STATUSES)
        .execute<Row>()
    : [];
  const matchedIds = rows.flatMap((row) => text(row.purchaseReceiptItem) ?? []);
  const matched = new Map(
    matchedIds.length
      ? (
          await tx.query
            .selectFrom('purchaseReceiptItems')
            .selectAll()
            .where('id', 'in', matchedIds)
            .execute<Row>()
        ).map((row) => [String(row.id), row])
      : [],
  );
  const orderIds = rows.flatMap((row) => text(row.purchaseOrderItem) ?? []);
  const orders = new Map(
    orderIds.length
      ? (
          await tx.query
            .selectFrom('purchaseOrderItems')
            .selectAll()
            .where('id', 'in', orderIds)
            .execute<Row>()
        ).map((row) => [String(row.id), row])
      : [],
  );
  const returned = new Map<string, number>();
  for (const row of await returnRowsOf(tx, 'purchaseInvoice', ids, except)) {
    const key = String(row.returnAgainstItem);
    returned.set(
      key,
      (returned.get(key) ?? 0) -
        numberOf(row.qty) * (numberOf(row.conversionFactor) || 1),
    );
  }
  const out = new Map<string, ReturnableInvoiceLine>();
  for (const row of rows) {
    const id = String(row.id);
    const factor = numberOf(row.conversionFactor) || 1;
    const billed = roundTo(numberOf(row.qty) * factor, QTY_PLACES);
    const goods = Boolean(items.get(text(row.itemCode) ?? '')?.isStockItem);
    const sources: Source[] = [];
    let arrived = 0;
    const line = matched.get(text(row.purchaseReceiptItem) ?? '');
    if (line) {
      arrived += numberOf(row.matchedQty) * factor;
      sources.push({
        receiving: {
          voucherType: 'purchaseReceipt',
          voucherId: String(line.documentId),
          detailNo: String(line.id),
        },
        warehouse: String(line.warehouse),
        batchNo: text(line.batchNo),
      });
    } else if (flag(original.updateStock) && text(row.warehouse) && goods) {
      arrived += billed;
      sources.push({
        receiving: {
          voucherType: 'purchaseInvoice',
          voucherId: String(original.id),
          detailNo: id,
        },
        warehouse: String(row.warehouse),
        batchNo: text(row.batchNo),
      });
    }
    for (const one of arrivals) {
      if (String(one.invoiceItem) !== id) continue;
      arrived += numberOf(one.qty) * (numberOf(one.conversionFactor) || 1);
      sources.push({
        receiving: {
          voucherType: 'purchaseReceipt',
          voucherId: String(one.documentId),
          detailNo: String(one.id),
        },
        warehouse: String(one.warehouse),
        batchNo: text(one.batchNo),
      });
    }
    const inStock =
      goods &&
      (sources.length > 0 || numberOf(row.awaitingQty) > 0 || Boolean(line));
    const order = orders.get(text(row.purchaseOrderItem) ?? '');
    out.set(id, {
      row,
      goods: inStock,
      sources,
      billed,
      // A line that is no goods (a service) gives back what it billed.
      arrived: inStock
        ? Math.min(roundTo(arrived, QTY_PLACES), billed)
        : billed,
      returned: roundTo(returned.get(id) ?? 0, QTY_PLACES),
      orderShort: order
        ? roundTo(
            Math.max(numberOf(order.qty) - numberOf(order.receivedQty), 0) *
              (numberOf(order.conversionFactor) || 1),
            QTY_PLACES,
          )
        : null,
    });
  }
  return out;
}

/** The source of a return line its goods leave from: where the person said, else the first with stock. */
export async function pickSource(
  tx: DatabaseConnection,
  line: ReturnableInvoiceLine,
  warehouse: string | null,
  instant: Date,
): Promise<{ source: Source; onHand: number } | null> {
  let best: { source: Source; onHand: number } | null = null;
  for (const source of line.sources) {
    const onHand = await stockAt(
      tx,
      {
        itemCode: String(line.row.itemCode),
        warehouse: source.warehouse,
        batchNo: source.batchNo,
      },
      instant,
    );
    if (warehouse === source.warehouse) return { source, onHand };
    if (!best || (best.onHand <= 0 && onHand > 0)) best = { source, onHand };
  }
  return best;
}

const HEADER_FROM_ORIGINAL = [
  'supplier',
  'supplierName',
  'currency',
  'conversionRate',
  'creditTo',
  'partyAccountCurrency',
  'buyingPriceList',
  'costCenter',
  'project',
  'isImport',
] as const;

const TAX_FIELDS = [
  'chargeType',
  'rowId',
  'accountHead',
  'description',
  'rate',
  'category',
  'addDeductTax',
  'costCenter',
  'setByItemTaxTemplate',
] as const;

const ROW_FROM_ORIGINAL = [
  'itemCode',
  'itemName',
  'description',
  'itemGroup',
  'stockUom',
  'expenseAccount',
  'itemTaxTemplate',
  'costCenter',
  'project',
  'purchaseOrder',
  'purchaseOrderItem',
] as const;

/**
 * Fills a draft return of goods from the invoice it returns and checks its quantities (runs on every save, before the
 * invoice's own checks). Changes `header` and `lines` in place and returns the header values it filled.
 */
export async function fillInvoiceReturn(
  tx: DatabaseConnection,
  header: Row,
  lines: InvoiceLines,
  except: string | null,
  taxesSent: boolean,
): Promise<Row> {
  const originalId = String(header.returnAgainst);
  const original = await headOf(tx, originalId);
  if (!original || !APPROVED_STATUSES.includes(String(original.status)))
    refuse(
      'PURCHASING_RETURN_SOURCE',
      'Only an approved document can be returned.',
      'returnAgainst',
    );
  const filled: Row = {};
  const put = (name: string, value: unknown) => {
    header[name] = value;
    filled[name] = value;
  };
  for (const name of HEADER_FROM_ORIGINAL) put(name, original[name] ?? null);
  put('updateStock', false);
  put('isPaid', false);
  put('paymentSource', null);
  put('additionalDiscountPercentage', 0);
  put('discountAmount', 0);
  if (!text(header.adjustmentBy)) put('adjustmentBy', 'supplier');
  if (!dateText(header.postingDate)) put('postingDate', today());

  const rows = lines.items;
  if (!rows.length || rows.every((row) => !(Math.abs(numberOf(row.qty)) > 0)))
    refuse(
      'PURCHASING_RETURN_EMPTY',
      'Type what is returned on at least one line.',
      'lines',
    );
  const known = await returnableInvoiceLines(tx, original, except);
  const instant = instantOf(
    dateText(header.postingDate) ?? today(),
    flag(header.setPostingTime) ? text(header.postingTime) : '23:59:59',
  );
  const taken = new Map<string, number>();
  const fromStock = new Map<string, number>();
  let gross = 0;
  let share = 0;
  for (const [index, row] of rows.entries()) {
    const wanted = text(row.purchaseInvoiceItem) ?? text(row.returnAgainstItem);
    const line = wanted
      ? known.get(wanted)
      : [...known.values()].find(
          (one) => String(one.row.itemCode) === text(row.itemCode),
        );
    if (!line)
      throw new DocumentError(
        'INVALID_VALUE',
        `Row ${index + 1}: the item is not on the invoice it returns.`,
        lineField(index, 'itemCode'),
      );
    const source = line.row;
    const id = String(source.id);
    const item = text(source.itemName) ?? '';
    const typed = Math.abs(numberOf(row.qty));
    if (!(typed > 0))
      refuse(
        'PURCHASING_RETURN_QTY',
        `${item}: the returned quantity must be more than 0.`,
        lineField(index, 'qty'),
        { item },
      );
    const sourceFactor = numberOf(source.conversionFactor) || 1;
    const uom = text(row.uom) ?? String(source.uom);
    const factor =
      uom === String(source.uom)
        ? sourceFactor
        : (
            await factorOf(
              tx,
              String(source.itemCode),
              uom,
              lineField(index, 'uom'),
            )
          ).factor;
    const stockQty = roundTo(typed * factor, QTY_PLACES);
    const before = taken.get(id) ?? 0;
    let left = line.arrived - line.returned - before;
    let onHand = left;
    const picked = line.goods
      ? await pickSource(tx, line, text(row.warehouse), instant)
      : null;
    if (line.goods) {
      if (line.arrived <= EPSILON || !picked)
        refuse(
          'PURCHASING_RETURN_NOT_ARRIVED',
          `${item}: goods that have not arrived cannot be returned.`,
          lineField(index, 'qty'),
          { item },
        );
      const key = `${String(source.itemCode)}|${picked.source.warehouse}|${picked.source.batchNo ?? ''}`;
      onHand = picked.onHand - (fromStock.get(key) ?? 0);
      left = Math.min(left, onHand);
      fromStock.set(key, (fromStock.get(key) ?? 0) + stockQty);
    }
    left = Math.max(left, 0);
    if (stockQty > left + EPSILON)
      refuse(
        'PURCHASING_RETURN_OVER',
        `${item}: only ${inUnit(left, factor)} can be returned.`,
        lineField(index, 'qty'),
        await overMetadata(tx, {
          item,
          uom,
          warehouse: picked?.source.warehouse ?? text(source.warehouse) ?? '',
          qty: inUnit(left, factor),
          received: inUnit(line.arrived, factor),
          onHand: inUnit(onHand, factor),
        }),
      );
    taken.set(id, before + stockQty);
    if (!text(row.returnReason))
      refuse(
        'PURCHASING_RETURN_REASON',
        'Choose why the goods are returned.',
        lineField(index, 'returnReason'),
        { item },
      );
    const scale = factor / sourceFactor;
    for (const name of ROW_FROM_ORIGINAL) row[name] = source[name] ?? null;
    const rate = roundTo(numberOf(source.netRate) * scale, 9);
    Object.assign(row, {
      uom,
      conversionFactor: factor,
      qty: -typed,
      rate,
      priceListRate: null,
      discountPercentage: null,
      discountAmount: null,
      marginType: null,
      warehouse: picked?.source.warehouse ?? null,
      batchNo: picked?.source.batchNo ?? null,
      purchaseReceipt: null,
      purchaseReceiptItem: null,
      purchaseInvoiceItem: id,
      returnAgainstItem: id,
      returnShares: null,
    });
    gross += numberOf(source.netAmount);
    share += (numberOf(source.netAmount) * stockQty) / (line.billed || 1);
  }

  if (!taxesSent) {
    const template = await tx.query
      .selectFrom('purchaseInvoiceTaxes')
      .selectAll()
      .where('documentId', '=', originalId)
      .orderBy('sort')
      .execute<Row>();
    const total = numberOf(original.netTotal) || gross;
    lines.taxes = template.map((tax) => {
      const out: Row = { includedInPrintRate: false };
      for (const name of TAX_FIELDS) out[name] = tax[name] ?? null;
      // A tax typed as an amount goes back by the share of the goods.
      if (tax.chargeType === 'actual')
        out.taxAmount = -roundTo(
          (numberOf(tax.taxAmount) * share) / (total || 1),
          precisionOf(String(original.currency)),
        );
      return out;
    });
  }
  return filled;
}

// ---- approval ----------------------------------------------------------------------------------------------------------

/** What the entries of a return are built from. Amounts are positive; `Doc` is in the invoice's currency. */
export interface ReturnBooking {
  readonly original: string;
  readonly payable: string;
  readonly currency: string;
  readonly rate: number;
  readonly goods: readonly {
    readonly detail: string;
    /** What is credited: the stock account, or the expense account of a service. */
    readonly account: string;
    readonly value: number;
    /** What the supplier takes off for the line, company currency. */
    readonly debt: number;
    readonly debtDoc: number;
    readonly costCenter: string | null;
  }[];
  /** How much of the goods comes off the original invoice; the rest the supplier owes back. */
  readonly offset: number;
  readonly offsetDoc: number;
  readonly exchange: number;
  /** The tax of the returned goods; absent day: the supplier's adjustment invoice is awaited. */
  readonly tax: {
    readonly date: string | null;
    readonly parts: readonly {
      readonly detail: string;
      readonly account: string;
      readonly costCenter: string | null;
      readonly amount: number;
      readonly amountDoc: number;
    }[];
    readonly offset: number;
    readonly offsetDoc: number;
    readonly exchange: number;
  };
}

export function bookingOf(header: Row): ReturnBooking | null {
  const value = text(header.returnBooking);
  return value ? (JSON.parse(value) as ReturnBooking) : null;
}

/** 33311, the output VAT of a return invoice the company issues itself (decision 8.1). */
async function outputVatAccount(tx: DatabaseConnection): Promise<string> {
  for (const number of ['33311', '3331']) {
    const row = await tx.query
      .selectFrom('accounts')
      .select(['id'])
      .where('accountNumber', '=', number)
      .where('isGroup', '=', false)
      .executeTakeFirst<Row>();
    if (row) return String(row.id);
  }
  throw new DocumentError(
    'PURCHASING_SETUP_INCOMPLETE',
    'The setup of Mua hàng is not complete.',
  );
}

/** How much of `total` comes off what is still owed of the original, and what revaluations had added to that part. */
async function offsetOf(
  tx: DatabaseConnection,
  booking: {
    readonly original: string;
    readonly payable: string;
    readonly currency: string;
    readonly supplier: string;
  },
  total: number,
  totalDoc: number,
  taken: { readonly doc: number },
): Promise<{ offset: number; offsetDoc: number; exchange: number }> {
  const company = (await readCompany(tx)).defaultCurrency;
  const figures = await debtFigures(tx, {
    type: 'purchaseInvoice',
    id: booking.original,
    account: booking.payable,
    party: booking.supplier,
    currency: booking.currency,
  });
  const owed = Math.max(figures.amount - taken.doc, 0);
  const offsetDoc = roundTo(
    Math.min(totalDoc, owed),
    precisionOf(booking.currency),
  );
  if (!offsetDoc) return { offset: 0, offsetDoc: 0, exchange: 0 };
  const offset =
    offsetDoc === totalDoc
      ? total
      : roundTo((total * offsetDoc) / totalDoc, precisionOf(company));
  if (booking.currency === company) return { offset, offsetDoc, exchange: 0 };
  const booked = bookShare(figures, offsetDoc, company);
  return {
    offset,
    offsetDoc,
    exchange:
      booked === null ? 0 : roundTo(booked - offset, precisionOf(company)),
  };
}

const sum = (values: readonly number[], places: number): number =>
  roundTo(
    values.reduce((all, value) => all + value, 0),
    places,
  );

/**
 * Runs inside the posting of a return of goods, before its entries: at approval it locks the invoice returned, its
 * orders and receipts, reads again what can be returned, takes the goods out of stock and keeps the figures.
 */
export async function captureReturn(
  deps: GoodsDeps,
  context: PostingBuildContext,
  header: Row,
  lines: InvoiceLines,
): Promise<void> {
  const tx = context.connection;
  const approval = String(context.record.status) === 'approved';
  const id = String(context.record.id);
  const originalId = String(header.returnAgainst);
  if ((await deps.closed(tx)).has('purchaseReturns'))
    refuse('PURCHASING_RETURN_OFF', 'Returns are switched off.');
  const original = (await headOf(tx, originalId))!;
  const companyView = await readCompany(tx);
  const company = companyView.defaultCurrency;
  const places = precisionOf(company);
  const currency = text(header.currency) ?? company;
  const docPlaces = precisionOf(currency);
  const rate = numberOf(header.conversionRate) || 1;
  const stockContext = await tx.query
    .selectFrom('companies')
    .selectAll()
    .where('id', '=', 'main')
    .executeTakeFirst<Row>();
  const perpetual = stockContext?.inventoryAccountingMethod !== 'periodic';
  const vatDirect = companyView.vatMethod === 'direct';

  const postingDate = dateText(header.postingDate) ?? today();
  if (approval) {
    const originalRows = await rowsOf(tx, originalId);
    await lockEntries(tx, [
      docKey('purchaseInvoice', originalId),
      ...originalRows.flatMap((row) => {
        const order = text(row.purchaseOrder);
        const receipt = text(row.purchaseReceipt);
        return [
          ...(order ? [docKey('purchaseOrder', order)] : []),
          ...(receipt ? [docKey('purchaseReceipt', receipt)] : []),
        ];
      }),
    ]);
  }
  const known = await returnableInvoiceLines(tx, original, id);
  const postingTime = flag(header.setPostingTime)
    ? (text(header.postingTime) ?? '23:59:59')
    : await returnTime(
        tx,
        postingDate,
        [...known.values()].flatMap((line) =>
          line.sources.map((source) => source.receiving),
        ),
      );
  const instant = instantOf(postingDate, postingTime);
  const items = await readItems(
    tx,
    lines.items.map((row) => text(row.itemCode) ?? ''),
  );

  // ---- what each row gives back -------------------------------------------------------------------------------------
  const taken = new Map<string, number>();
  const earlierOf = async (sourceId: string): Promise<ReturnShares[]> =>
    (await returnRowsOf(tx, 'purchaseInvoice', [sourceId], id)).flatMap(
      (row) => {
        const value = text(row.returnShares);
        return value ? [JSON.parse(value) as ReturnShares] : [];
      },
    );
  const lost = await lostVatOf(tx, originalId);
  const keptShare = lost.vat ? Math.max(1 - lost.lost / lost.vat, 0) : 1;
  const shares: ReturnShares[] = [];
  const entries: {
    row: Row;
    source: Source;
    qty: number;
    rate: number | null;
  }[] = [];
  const earlierHere = new Map<string, ReturnShares[]>();
  for (const [index, row] of lines.items.entries()) {
    const line = known.get(text(row.purchaseInvoiceItem) ?? '')!;
    const source = line.row;
    const sourceId = String(source.id);
    const factor = numberOf(row.conversionFactor) || 1;
    const stockQty = roundTo(Math.abs(numberOf(row.qty)) * factor, QTY_PLACES);
    const before = taken.get(sourceId) ?? 0;
    const item = text(source.itemName) ?? '';
    const picked = line.goods
      ? await pickSource(tx, line, text(row.warehouse), instant)
      : null;
    const left = Math.max(
      Math.min(
        line.arrived - line.returned - before,
        picked ? picked.onHand : Number.POSITIVE_INFINITY,
      ),
      0,
    );
    if (approval && stockQty > left + EPSILON)
      refuse(
        'PURCHASING_RETURN_OVER',
        `${item}: only ${inUnit(left, factor)} can be returned.`,
        lineField(index, 'qty'),
        await overMetadata(tx, {
          item,
          uom: String(row.uom),
          warehouse: picked?.source.warehouse ?? '',
          qty: inUnit(left, factor),
          received: inUnit(line.arrived, factor),
          onHand: inUnit(picked?.onHand ?? left, factor),
        }),
      );
    taken.set(sourceId, before + stockQty);
    const earlier = [
      ...(await earlierOf(sourceId)),
      ...(earlierHere.get(sourceId) ?? []),
    ];
    const returnedQty = sum(
      earlier.map((one) => one.stockQty),
      QTY_PLACES,
    );
    const part = (total: number, amount: number[], at: number) =>
      partOf(
        total,
        line.billed,
        stockQty,
        { qty: returnedQty, amount: sum(amount, at) },
        at,
      );
    const net = part(
      numberOf(source.baseNetAmount),
      earlier.map((one) => one.net),
      places,
    );
    const netDoc = part(
      numberOf(source.netAmount),
      earlier.map((one) => one.netDoc),
      docPlaces,
    );
    const sourceTaxes = parseList<TaxPart>(source.taxShares);
    const taxes = sourceTaxes.map((one, at) => ({
      account: one.account,
      costCenter: one.costCenter,
      vat: one.vat,
      amount: part(
        numberOf(one.amount),
        earlier.map((past) => numberOf(past.taxes[at]?.amount)),
        places,
      ),
    }));
    const share: ReturnShares = { stockQty, net, netDoc, taxes };
    shares.push(share);
    earlierHere.set(sourceId, [...(earlierHere.get(sourceId) ?? []), share]);
    if (line.goods && picked) {
      const valueRate = await returnRate(
        tx,
        line.sources.map((one) => one.receiving),
      );
      entries.push({
        row,
        source: picked.source,
        qty: stockQty,
        rate: valueRate,
      });
      row.warehouse = picked.source.warehouse;
      row.batchNo = picked.source.batchNo;
    }
  }

  // ---- the goods leave the warehouse --------------------------------------------------------------------------------
  const values = new Map<string, number>();
  if (approval && entries.length) {
    await deps.stock().post(tx, {
      voucherType: 'purchaseInvoice',
      voucherId: id,
      voucherNumber: text(context.record.number),
      postingDate,
      postingTime,
      actorId: null,
      entries: entries.map((one) => ({
        itemCode: String(one.row.itemCode),
        warehouse: one.source.warehouse,
        actualQty: -one.qty,
        incomingRate: 0,
        ...(one.rate !== null && one.rate > 0
          ? { outgoingRate: one.rate }
          : {}),
        voucherDetailNo: String(one.row.id),
        project: text(one.row.project) ?? text(header.project),
        batchNo: one.source.batchNo,
        serialNos: parseSerials(one.row.serialNo),
      })),
      // A return to the supplier uses the goods up: a batch past its expiry date is refused (owner's rule 18/12/2026).
      expired: 'block',
      serialLineTable: 'purchaseInvoiceItems',
    });
    const knex = await tx.client<Knex>();
    const written: Row[] = await knex(LEDGER_TABLE)
      .where({
        voucher_type: 'purchaseInvoice',
        voucher_no: id,
        is_cancelled: false,
      })
      .select('voucher_detail_no', 'stock_value_difference');
    for (const row of written)
      values.set(
        String(row.voucher_detail_no),
        roundTo(-numberOf(row.stock_value_difference), places),
      );
  }

  // ---- the figures of the entries -----------------------------------------------------------------------------------
  const goods: ReturnBooking['goods'][number][] = [];
  const taxParts: ReturnBooking['tax']['parts'][number][] = [];
  const buyer = text(header.adjustmentBy) === 'buyer';
  let output: string | null = null;
  // Returned tax a cash payment had already made a cost: the VAT return counted it off once.
  let lostBack = 0;
  for (const [index, row] of lines.items.entries()) {
    const share = shares[index];
    const detail = String(row.id);
    const line = known.get(String(row.purchaseInvoiceItem))!;
    let debt = share.net;
    let debtDoc = share.netDoc;
    for (const tax of share.taxes) {
      // The direct method keeps the tax in the price; tax a cash payment made a cost stays in it too.
      // A company that issues the invoice of the return owes its whole output tax, whatever it lost on the way in.
      const booked =
        vatDirect && tax.vat
          ? 0
          : tax.vat && !buyer
            ? roundTo(tax.amount * keptShare, places)
            : tax.amount;
      if (tax.vat && !vatDirect)
        lostBack = roundTo(lostBack + tax.amount - booked, places);
      const rest = roundTo(tax.amount - booked, places);
      debt = roundTo(debt + rest, places);
      debtDoc = roundTo(debtDoc + roundTo(rest / rate, docPlaces), docPlaces);
      if (!booked) continue;
      if (buyer && tax.vat) output ??= await outputVatAccount(tx);
      taxParts.push({
        detail,
        account: buyer && tax.vat ? output! : tax.account,
        costCenter: tax.costCenter,
        amount: booked,
        amountDoc: roundTo(booked / rate, docPlaces),
      });
    }
    const stocked = entries.some((one) => one.row === row);
    const account = stocked
      ? await goodsAccountOf(tx, String(row.itemCode), String(row.warehouse))
      : String(line.row.expenseAccount);
    goods.push({
      detail,
      account,
      value: stocked && perpetual ? (values.get(detail) ?? debt) : debt,
      debt,
      debtDoc,
      costCenter: text(row.costCenter) ?? text(header.costCenter),
    });
  }
  // The return that leaves nothing billed also takes what rounding left: of the invoice's total, and in another
  // currency of the tax shares. So the debt ends at zero.
  const complete = [...known.values()].every((line) => {
    const here = sum(
      lines.items.map((row, index) =>
        String(row.purchaseInvoiceItem) === String(line.row.id)
          ? shares[index].stockQty
          : 0,
      ),
      QTY_PLACES,
    );
    return line.returned + here >= line.billed - EPSILON;
  });
  const rounding = complete ? numberOf(original.baseRoundingAdjustment) : 0;
  let roundingDoc = 0;
  if (complete) {
    const earlier = await tx.query
      .selectFrom('purchaseInvoices')
      .select(['returnBooking'])
      .where('returnAgainst', '=', originalId)
      .where('status', 'in', APPROVED_STATUSES)
      .where('id', '!=', id)
      .execute<Row>();
    const bookings = earlier.flatMap((row) => bookingOf(row) ?? []);
    const given = sum(
      [...goods, ...bookings.flatMap((one) => one.goods)].map(
        (one) => one.debtDoc,
      ),
      docPlaces,
    );
    const givenTax = sum(
      [...taxParts, ...bookings.flatMap((one) => one.tax.parts)].map(
        (one) => one.amountDoc,
      ),
      docPlaces,
    );
    const billedDoc =
      numberOf(original.roundedTotal) || numberOf(original.grandTotal);
    const left = roundTo(billedDoc - given - givenTax, docPlaces);
    // More than a rounding would be something not returned (a charge of its own): that stays owed.
    if (Math.abs(left) < 1) roundingDoc = left;
  }
  if (rounding || roundingDoc) {
    const settings = await readCompany(tx);
    goods.push({
      detail: '',
      account: String(
        flag(original.isOpening)
          ? settings.roundOffForOpening
          : settings.roundOffAccount,
      ),
      value: rounding,
      debt: rounding,
      debtDoc: roundingDoc,
      costCenter: settings.roundOffCostCenter ?? text(header.costCenter),
    });
  }
  const debt = sum(
    goods.map((one) => one.debt),
    places,
  );
  const debtDoc = sum(
    goods.map((one) => one.debtDoc),
    docPlaces,
  );
  const tax = sum(
    taxParts.map((one) => one.amount),
    places,
  );
  const taxDoc = sum(
    taxParts.map((one) => one.amountDoc),
    docPlaces,
  );
  // The tax comes off at once when the company issues the invoice, or the supplier's adjustment is already here.
  const hasTax = taxParts.length > 0;
  const taxNow = !hasTax || buyer || Boolean(text(header.billNo));
  const key = {
    original: originalId,
    payable: String(header.creditTo),
    currency: text(header.partyAccountCurrency) ?? currency,
    supplier: String(header.supplier),
  };
  const first = await offsetOf(tx, key, debt, debtDoc, { doc: 0 });
  const second = taxNow
    ? await offsetOf(tx, key, tax, taxDoc, { doc: first.offsetDoc })
    : { offset: 0, offsetDoc: 0, exchange: 0 };
  const booking: ReturnBooking = {
    original: originalId,
    payable: key.payable,
    currency,
    rate,
    goods,
    offset: first.offset,
    offsetDoc: first.offsetDoc,
    exchange: first.exchange,
    tax: {
      date: taxNow ? postingDate : null,
      parts: taxParts,
      offset: second.offset,
      offsetDoc: second.offsetDoc,
      exchange: second.exchange,
    },
  };

  // ---- the amounts of the document, from the same shares ------------------------------------------------------------
  const netTotal = sum(
    shares.map((one) => one.netDoc),
    docPlaces,
  );
  const baseNetTotal = sum(
    shares.map((one) => one.net),
    places,
  );
  const taxTotal = sum(
    shares.flatMap((one) => one.taxes.map((part) => part.amount)),
    places,
  );
  const amounts: Row = {
    total: -netTotal,
    netTotal: -netTotal,
    baseTotal: -baseNetTotal,
    baseNetTotal: -baseNetTotal,
    totalTaxesAndCharges: -roundTo(taxTotal / rate, docPlaces),
    baseTotalTaxesAndCharges: -taxTotal,
    grandTotal: -roundTo(
      netTotal + roundTo(taxTotal / rate, docPlaces),
      docPlaces,
    ),
    baseGrandTotal: -roundTo(baseNetTotal + taxTotal, places),
    roundedTotal: 0,
    baseRoundedTotal: 0,
    roundingAdjustment: -roundingDoc,
    baseRoundingAdjustment: -rounding,
  };
  if (rounding || roundingDoc) {
    amounts.roundedTotal = roundTo(
      Number(amounts.grandTotal) - roundingDoc,
      docPlaces,
    );
    amounts.baseRoundedTotal = roundTo(
      Number(amounts.baseGrandTotal) - rounding,
      places,
    );
  }
  Object.assign(header, amounts, {
    updateStock: true,
    goodsCaptured: true,
    vatDirect,
    offsetAmount: roundTo(booking.offsetDoc + booking.tax.offsetDoc, docPlaces),
    returnBooking: JSON.stringify(booking),
    returnLostVat: lostBack,
    // The day the VAT return counts it: unset while the supplier's adjustment invoice has not come.
    ...(taxNow && !buyer ? { adjustmentReceivedDate: postingDate } : {}),
  });
  if (!approval) return;
  for (const [index, row] of lines.items.entries()) {
    const share = shares[index];
    await tx.query
      .updateTable('purchaseInvoiceItems')
      .set({
        amount: -share.netDoc,
        netAmount: -share.netDoc,
        baseAmount: -share.net,
        baseNetAmount: -share.net,
        warehouse: items.get(String(row.itemCode))?.isStockItem
          ? (text(row.warehouse) ?? null)
          : null,
        batchNo: text(row.batchNo),
        returnShares: JSON.stringify(share),
      })
      .where('id', '=', String(row.id))
      .execute();
  }
  await writeTaxAmounts(tx, id, shares, rate, places, docPlaces);
  await tx.query
    .updateTable('purchaseInvoices')
    .set({
      ...amounts,
      updateStock: true,
      goodsCaptured: true,
      vatDirect,
      offsetAmount: header.offsetAmount,
      returnBooking: header.returnBooking,
      returnLostVat: lostBack,
      ...(header.adjustmentReceivedDate
        ? { adjustmentReceivedDate: postingDate }
        : {}),
    })
    .where('id', '=', id)
    .execute();
}

/** The tax rows of a return show what its rows give back, so the reports and the books read one number. */
async function writeTaxAmounts(
  tx: DatabaseConnection,
  id: string,
  shares: readonly ReturnShares[],
  rate: number,
  places: number,
  docPlaces: number,
): Promise<void> {
  const taxes = await tx.query
    .selectFrom('purchaseInvoiceTaxes')
    .selectAll()
    .where('documentId', '=', id)
    .orderBy('sort')
    .execute<Row>();
  const done = new Set<string>();
  const items = await rowsOf(tx, id);
  for (const tax of taxes) {
    const account = String(tax.accountHead);
    // Two rows of one account: the first shows the whole.
    const repeated = done.has(account);
    const amount = repeated
      ? 0
      : sum(
          shares.flatMap((one) =>
            one.taxes
              .filter((part) => part.account === account)
              .map((part) => part.amount),
          ),
          places,
        );
    done.add(account);
    const inDoc = roundTo(amount / rate, docPlaces);
    const sign = text(tax.addDeductTax) === 'deduct' ? 1 : -1;
    // The tax of each line, which the VAT return and the invoice list read.
    for (const [index, item] of items.entries()) {
      const share = shares[index];
      const own = sum(
        share.taxes
          .filter((part) => part.account === account)
          .map((part) => part.amount),
        places,
      );
      await tx.query
        .updateTable('purchaseInvoiceItemWiseTaxDetails')
        .set({
          amount: repeated ? 0 : sign * own,
          taxableAmount: -share.net,
        })
        .where('documentId', '=', id)
        .where('itemRow', '=', String(Number(item.sort ?? 0) + 1))
        .where('taxRow', '=', String(Number(tax.sort ?? 0) + 1))
        .execute();
    }
    await tx.query
      .updateTable('purchaseInvoiceTaxes')
      .set({
        taxAmount: sign * inDoc,
        taxAmountAfterDiscountAmount: sign * inDoc,
        baseTaxAmount: sign * amount,
        baseTaxAmountAfterDiscountAmount: sign * amount,
      })
      .where('id', '=', String(tax.id))
      .execute();
  }
}

// ---- the books ---------------------------------------------------------------------------------------------------------

/** The entries of the tax of a return, on the day it is taken off. */
export async function returnTaxLines(
  tx: DatabaseConnection,
  header: Row,
  booking: ReturnBooking,
  date: string,
): Promise<PostingLine[]> {
  const company = (await readCompany(tx)).defaultCurrency;
  const supplier = String(header.supplier);
  const id = String(header.id);
  const foreign = booking.currency !== company;
  const places = precisionOf(company);
  const docPlaces = precisionOf(booking.currency);
  const of = (amountDoc: number): Partial<PostingLine> =>
    foreign
      ? {
          transactionCurrency: booking.currency,
          transactionExchangeRate: booking.rate,
          debitInTransactionCurrency: amountDoc,
        }
      : {};
  const total = sum(
    booking.tax.parts.map((one) => one.amount),
    places,
  );
  if (!total) return [];
  const totalDoc = sum(
    booking.tax.parts.map((one) => one.amountDoc),
    docPlaces,
  );
  const lines: PostingLine[] = [];
  const party = (against: string, base: number, doc: number): PostingLine => ({
    account: booking.payable,
    debit: base,
    ...of(doc),
    ...(foreign
      ? { accountCurrency: booking.currency, debitInAccountCurrency: doc }
      : {}),
    partyType: 'supplier',
    party: supplier,
    againstVoucherType: 'purchaseInvoice',
    againstVoucher: against,
    costCenter: text(header.costCenter),
    postingDate: date,
  });
  const rest = roundTo(total - booking.tax.offset, places);
  if (booking.tax.offset)
    lines.push(
      party(booking.original, booking.tax.offset, booking.tax.offsetDoc),
    );
  if (rest)
    lines.push(
      party(id, rest, roundTo(totalDoc - booking.tax.offsetDoc, docPlaces)),
    );
  for (const part of booking.tax.parts)
    lines.push({
      account: part.account,
      credit: part.amount,
      ...(foreign
        ? {
            transactionCurrency: booking.currency,
            transactionExchangeRate: booking.rate,
            creditInTransactionCurrency: part.amountDoc,
          }
        : {}),
      costCenter: part.costCenter ?? text(header.costCenter),
      voucherDetailNo: part.detail,
      postingDate: date,
    });
  if (booking.tax.exchange)
    lines.push(
      ...(
        await returnExchangeLines(tx, {
          exchange: booking.tax.exchange,
          payable: booking.payable,
          supplier,
          currency: booking.currency,
          accountCurrency: booking.currency,
          against: { type: 'purchaseInvoice', id: booking.original },
        })
      ).map((line) => ({ ...line, postingDate: date })),
    );
  return lines;
}

/** `buildInvoiceLines` of a return of goods: all of it from what was kept. */
export async function returnInvoiceLines(
  tx: DatabaseConnection,
  header: Row,
): Promise<PostingLine[]> {
  const booking = bookingOf(header)!;
  const company = (await readCompany(tx)).defaultCurrency;
  const places = precisionOf(company);
  const docPlaces = precisionOf(booking.currency);
  const foreign = booking.currency !== company;
  const supplier = String(header.supplier);
  const id = String(header.id);
  const lines: PostingLine[] = [];
  const debt = sum(
    booking.goods.map((one) => one.debt),
    places,
  );
  const debtDoc = sum(
    booking.goods.map((one) => one.debtDoc),
    docPlaces,
  );
  const inDoc = (side: 'debit' | 'credit', amount: number) =>
    foreign
      ? {
          transactionCurrency: booking.currency,
          transactionExchangeRate: booking.rate,
          ...(side === 'debit'
            ? { debitInTransactionCurrency: amount }
            : { creditInTransactionCurrency: amount }),
        }
      : {};
  const party = (against: string, base: number, doc: number): PostingLine => ({
    account: booking.payable,
    debit: base,
    ...inDoc('debit', doc),
    ...(foreign
      ? { accountCurrency: booking.currency, debitInAccountCurrency: doc }
      : {}),
    partyType: 'supplier',
    party: supplier,
    againstVoucherType: 'purchaseInvoice',
    againstVoucher: against,
    costCenter: text(header.costCenter),
  });
  const rest = roundTo(debt - booking.offset, places);
  if (booking.offset)
    lines.push(party(booking.original, booking.offset, booking.offsetDoc));
  if (rest)
    lines.push(
      party(id, rest, roundTo(debtDoc - booking.offsetDoc, docPlaces)),
    );
  let cost: string | null = null;
  for (const one of booking.goods) {
    lines.push({
      account: one.account,
      credit: one.value,
      ...inDoc('credit', one.debtDoc),
      costCenter: one.costCenter,
      voucherDetailNo: one.detail,
    });
    // What the goods leave the stock at against what the supplier takes back (mục 1.3).
    const gap = roundTo(one.value - one.debt, places);
    if (!gap) continue;
    cost ??= await costOfGoodsAccount(tx);
    lines.push({
      account: cost,
      debit: gap,
      ...inDoc('debit', 0),
      costCenter: one.costCenter ?? (await readCompany(tx)).costCenter,
      voucherDetailNo: one.detail,
    });
  }
  if (booking.exchange)
    lines.push(
      ...(await returnExchangeLines(tx, {
        exchange: booking.exchange,
        payable: booking.payable,
        supplier,
        currency: booking.currency,
        accountCurrency: booking.currency,
        against: { type: 'purchaseInvoice', id: booking.original },
      })),
    );
  if (booking.tax.date)
    lines.push(
      ...(await returnTaxLines(tx, header, booking, booking.tax.date)),
    );
  return lines;
}

/** What a repost compares the ledger with for a row of the return: what its entry credited the stock with. */
export async function enteredByReturn(
  tx: DatabaseConnection,
  invoiceId: string,
  detail: string,
): Promise<number | null> {
  const head = await headOf(tx, invoiceId);
  const line = head
    ? bookingOf(head)?.goods.find((one) => one.detail === detail)
    : undefined;
  return line ? -line.value : null;
}

// ---- the supplier's adjustment invoice ---------------------------------------------------------------------------------

/**
 * The tax of a return the supplier adjusts comes off the day the adjustment invoice arrives. Returns what to enter; the
 * caller enters it in the same transaction.
 */
export async function enterAdjustment(
  tx: DatabaseConnection,
  id: string,
  input: {
    readonly billNo: string;
    readonly billDate: string;
    readonly receivedDate: string;
  },
): Promise<PostingLine[]> {
  await lockEntries(tx, [docKey('purchaseInvoice', id)]);
  const head = await headOf(tx, id);
  const booking = head ? bookingOf(head) : null;
  if (
    !head ||
    !booking ||
    !APPROVED_STATUSES.includes(String(head.status)) ||
    head.adjustmentBy !== 'supplier' ||
    booking.tax.date
  )
    refuse(
      'PURCHASING_RETURN_ADJUSTMENT',
      'This return does not wait for an adjustment invoice.',
    );
  if (input.receivedDate < (dateText(head.postingDate) ?? ''))
    refuse(
      'PURCHASING_RETURN_DATE',
      'The adjustment invoice cannot be received before the goods were returned.',
      'receivedDate',
    );
  await lockEntries(tx, [docKey('purchaseInvoice', booking.original)]);
  const company = (await readCompany(tx)).defaultCurrency;
  const total = sum(
    booking.tax.parts.map((one) => one.amount),
    precisionOf(company),
  );
  const totalDoc = sum(
    booking.tax.parts.map((one) => one.amountDoc),
    precisionOf(booking.currency),
  );
  const offset = await offsetOf(
    tx,
    {
      original: booking.original,
      payable: booking.payable,
      currency: text(head.partyAccountCurrency) ?? booking.currency,
      supplier: String(head.supplier),
    },
    total,
    totalDoc,
    { doc: 0 },
  );
  const next: ReturnBooking = {
    ...booking,
    tax: { ...booking.tax, ...offset, date: input.receivedDate },
  };
  await tx.query
    .updateTable('purchaseInvoices')
    .set({
      billNo: input.billNo,
      billDate: input.billDate,
      adjustmentReceivedDate: input.receivedDate,
      offsetAmount: roundTo(booking.offsetDoc + offset.offsetDoc, 9),
      returnBooking: JSON.stringify(next),
    })
    .where('id', '=', id)
    .execute();
  return returnTaxLines(tx, head, next, input.receivedDate);
}
