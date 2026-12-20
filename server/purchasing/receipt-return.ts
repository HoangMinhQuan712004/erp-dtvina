import type { DatabaseConnection } from '@nocobase/db';

import { readCompany } from '../accounting/company.js';
import { bookShare, debtFigures } from '../accounting/debt-currency.js';
import { numberOf, precisionOf, roundTo } from '../accounting/posting-math.js';
import { dateText, flag, text } from '../accounting/records.js';
import { factorOf } from '../catalogs/uom.js';
import { docKey } from '../documents/registry.js';
import { DocumentError } from '../documents/values.js';
import { lockEntries } from '../process/progress.js';
import { instantOf, type StockVoucher } from '../stock/ledger.js';
import { parseSerials } from '../stock/serials.js';
import {
  countedAfterReturns,
  EPSILON,
  inUnit,
  overMetadata,
  partOf,
  QTY_PLACES,
  returnedOf,
  returnedOfReceiptLines,
  returnRate,
  returnTime,
  stockAt,
  APPROVED_STATUSES,
} from './returns.js';
import { lineField, refuse, today, type Row } from './shared.js';

/**
 * A goods receipt with the return flag (dot-4 1): goods of a receipt nobody billed yet go back. It copies supplier,
 * currency, rate and price from the receipt it returns; its quantities and money are stored negative.
 */

const linesOf = (tx: DatabaseConnection, id: string): Promise<Row[]> =>
  tx.query
    .selectFrom('purchaseReceiptItems')
    .selectAll()
    .where('documentId', '=', id)
    .orderBy('sort')
    .execute<Row>();

export async function readReturnSource(
  tx: DatabaseConnection,
  id: string,
): Promise<Row> {
  const source = await tx.query
    .selectFrom('purchaseReceipts')
    .selectAll()
    .where('id', '=', id)
    .executeTakeFirst<Row>();
  if (!source || !APPROVED_STATUSES.includes(String(source.status)))
    refuse(
      'PURCHASING_RETURN_SOURCE',
      'Only an approved document can be returned.',
      'returnAgainst',
    );
  if (flag(source.isReturn))
    refuse(
      'PURCHASING_RETURN_SOURCE',
      'A return cannot be made against another return.',
      'returnAgainst',
    );
  return source;
}

/** What one line of a receipt can still give back. */
export interface ReturnableLine {
  readonly line: Row;
  /** Stock units: received into the warehouse, still not returned and not billed, and in stock at the moment. */
  readonly received: number;
  readonly remaining: number;
  readonly invoiced: number;
  readonly onHand: number;
  readonly returnable: number;
  /** The invoice that billed the line, when one did. */
  readonly invoiceNumber: string | null;
  /** Ordered but not received, stock units of this line's order line; null without an order. */
  readonly orderShort: number | null;
}

export async function returnableReceiptLines(
  tx: DatabaseConnection,
  source: Row,
  at: {
    readonly except: string | null;
    readonly postingDate: string;
    readonly postingTime: string | null;
  },
): Promise<Map<string, ReturnableLine>> {
  const lines = await linesOf(tx, String(source.id));
  const returned = await returnedOfReceiptLines(
    tx,
    lines.map((line) => String(line.id)),
    at.except,
  );
  const invoiceIds = lines.flatMap((line) => text(line.purchaseInvoice) ?? []);
  const numbers = new Map(
    invoiceIds.length
      ? (
          await tx.query
            .selectFrom('purchaseInvoices')
            .select(['id', 'number'])
            .where('id', 'in', invoiceIds)
            .execute<Row>()
        ).map((row) => [String(row.id), text(row.number)])
      : [],
  );
  const orderIds = lines.flatMap((line) => text(line.purchaseOrderItem) ?? []);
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
  const instant = instantOf(at.postingDate, at.postingTime ?? '23:59:59');
  const out = new Map<string, ReturnableLine>();
  for (const line of lines) {
    const id = String(line.id);
    const factor = numberOf(line.conversionFactor) || 1;
    const back = returnedOf(returned, id);
    const received =
      (numberOf(line.qty) -
        (line.surplusHandling === 'hold' ? numberOf(line.surplusQty) : 0)) *
      factor;
    const invoiced = numberOf(line.invoicedQty) * factor;
    const remaining = roundTo(
      Math.max(received - back.stockQty - invoiced, 0),
      QTY_PLACES,
    );
    const onHand = await stockAt(
      tx,
      {
        itemCode: String(line.itemCode),
        warehouse: String(line.warehouse),
        batchNo: text(line.batchNo),
      },
      instant,
    );
    const order = orders.get(text(line.purchaseOrderItem) ?? '');
    out.set(id, {
      line,
      received: roundTo(received, QTY_PLACES),
      remaining,
      invoiced: roundTo(invoiced, QTY_PLACES),
      onHand,
      returnable: Math.max(Math.min(remaining, onHand), 0),
      invoiceNumber: numbers.get(text(line.purchaseInvoice) ?? '') ?? null,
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

/** The money of one source line still owed or not billed: what the returns and invoices have not taken. */
async function lineMoneyLeft(
  tx: DatabaseConnection,
  source: Row,
  line: Row,
  except: string | null,
): Promise<{
  readonly total: number;
  readonly docTotal: number;
  readonly whole: number;
  readonly taken: { qty: number; amount: number; doc: number };
}> {
  const places = precisionOf((await readCompany(tx)).defaultCurrency);
  const docPlaces = precisionOf(String(source.currency));
  const factor = numberOf(line.conversionFactor) || 1;
  const ledger =
    numberOf(line.qty) -
    (line.surplusHandling === 'hold' ? numberOf(line.surplusQty) : 0);
  const unknown =
    line.surplusHandling === 'unknown' ? numberOf(line.surplusQty) : 0;
  const counted = ledger - unknown;
  const base = numberOf(line.baseNetAmount);
  // What the supplier is owed for the line, rounded as the receipt's entries round it (`receiptParts`).
  const total = roundTo(
    base - roundTo((base * (ledger - counted)) / (ledger || 1), places),
    places,
  );
  const docTotal = roundTo(numberOf(line.netRate) * counted, docPlaces);
  const returned = returnedOf(
    await returnedOfReceiptLines(tx, [String(line.id)], except),
    String(line.id),
  );
  const billed = await tx.query
    .selectFrom('purchaseInvoiceItems')
    .innerJoin(
      'purchaseInvoices',
      'purchaseInvoices.id',
      'purchaseInvoiceItems.documentId',
    )
    .select([
      'purchaseInvoiceItems.matchedQty as matchedQty',
      'purchaseInvoiceItems.conversionFactor as conversionFactor',
      'purchaseInvoiceItems.provisionalAmount as amount',
      'purchaseInvoiceItems.provisionalDocAmount as doc',
    ])
    .where('purchaseInvoiceItems.purchaseReceiptItem', '=', String(line.id))
    .where('purchaseInvoices.status', 'in', APPROVED_STATUSES)
    .execute<Row>();
  const taken = {
    qty: returned.stockQty - returned.unknownStock,
    amount: returned.amount,
    doc: returned.docAmount,
  };
  for (const row of billed) {
    taken.qty +=
      numberOf(row.matchedQty) * (numberOf(row.conversionFactor) || 1);
    taken.amount += numberOf(row.amount);
    taken.doc += numberOf(row.doc);
  }
  return { total, docTotal, whole: counted * factor, taken };
}

const HEADER_FROM_SOURCE = [
  'supplier',
  'supplierName',
  'currency',
  'conversionRate',
  'partyAccountCurrency',
  'buyingPriceList',
  'taxesAndCharges',
  'costCenter',
  'project',
] as const;

/**
 * Fills and checks the lines of a return receipt and works out their money. Runs on every save and again at approval,
 * under the locks. Returns the header values it fills.
 */
export async function buildReturnReceipt(
  tx: DatabaseConnection,
  header: Row,
  rows: Row[],
  except: string | null,
): Promise<Row> {
  const sourceId = text(header.returnAgainst);
  if (!sourceId)
    refuse(
      'PURCHASING_RETURN_SOURCE',
      'Only an approved document can be returned.',
      'returnAgainst',
    );
  const source = await readReturnSource(tx, sourceId);
  const out: Row = {};
  for (const name of HEADER_FROM_SOURCE) out[name] = source[name] ?? null;
  const postingDate = dateText(header.postingDate) ?? today();
  out.postingDate = postingDate;
  if (postingDate < (dateText(source.postingDate) ?? ''))
    refuse(
      'PURCHASING_RETURN_DATE',
      'The return cannot be dated before the goods were received.',
      'postingDate',
    );
  if (!rows.length || rows.every((row) => !(Math.abs(numberOf(row.qty)) > 0)))
    refuse(
      'PURCHASING_RETURN_EMPTY',
      'Type what is returned on at least one line.',
      'lines',
    );
  const lines = await returnableReceiptLines(tx, source, {
    except,
    postingDate,
    postingTime: flag(header.setPostingTime) ? text(header.postingTime) : null,
  });
  const company = (await readCompany(tx)).defaultCurrency;
  const places = precisionOf(company);
  const docPlaces = precisionOf(String(source.currency));
  const rate = numberOf(source.conversionRate) || 1;
  // What earlier lines of this return take: of a source line, and of the stock of an item in a warehouse.
  const takenOfLine = new Map<
    string,
    {
      qty: number;
      amount: number;
      doc: number;
      unknown: number;
      surplus: number;
    }
  >();
  const takenOfStock = new Map<string, number>();
  const orderNumbers = new Set<string>();
  let netTotal = 0;
  let baseNetTotal = 0;
  let totalQty = 0;

  for (const [index, row] of rows.entries()) {
    const wanted = lines.get(text(row.returnAgainstItem) ?? '');
    const found =
      wanted ??
      [...lines.values()].find(
        (one) => String(one.line.itemCode) === text(row.itemCode),
      );
    if (!found)
      throw new DocumentError(
        'INVALID_VALUE',
        `Row ${index + 1}: the item is not on the receipt it returns.`,
        lineField(index, 'itemCode'),
      );
    const line = found.line;
    const lineId = String(line.id);
    const item = text(line.itemName) ?? '';
    const typed = Math.abs(numberOf(row.qty));
    if (!(typed > 0))
      refuse(
        'PURCHASING_RETURN_QTY',
        `${item}: the returned quantity must be more than 0.`,
        lineField(index, 'qty'),
        { item },
      );
    const sourceFactor = numberOf(line.conversionFactor) || 1;
    const uom = text(row.uom) ?? String(line.uom);
    const factor =
      uom === String(line.uom)
        ? sourceFactor
        : (
            await factorOf(
              tx,
              String(line.itemCode),
              uom,
              lineField(index, 'uom'),
            )
          ).factor;
    const stockQty = roundTo(typed * factor, QTY_PLACES);
    const before = takenOfLine.get(lineId) ?? {
      qty: 0,
      amount: 0,
      doc: 0,
      unknown: 0,
      surplus: 0,
    };
    const stockKey = `${String(line.itemCode)}|${String(line.warehouse)}|${text(line.batchNo) ?? ''}`;
    const fromStock = takenOfStock.get(stockKey) ?? 0;
    const remaining = found.remaining - before.qty;
    if (remaining <= EPSILON && found.invoiced > 0 && found.invoiceNumber)
      refuse(
        'PURCHASING_RETURN_INVOICED',
        `${item} is billed on invoice ${found.invoiceNumber}: return it from that invoice.`,
        lineField(index, 'qty'),
        { item, number: found.invoiceNumber },
      );
    const left = Math.max(Math.min(remaining, found.onHand - fromStock), 0);
    if (stockQty > left + EPSILON)
      refuse(
        'PURCHASING_RETURN_OVER',
        `${item}: only ${inUnit(left, factor)} can be returned.`,
        lineField(index, 'qty'),
        await overMetadata(tx, {
          item,
          uom,
          warehouse: String(line.warehouse),
          qty: inUnit(left, factor),
          received: inUnit(found.received, factor),
          onHand: inUnit(found.onHand - fromStock, factor),
        }),
      );
    if (!text(row.returnReason))
      refuse(
        'PURCHASING_RETURN_REASON',
        'Choose why the goods are returned.',
        lineField(index, 'returnReason'),
        { item },
      );

    // The surplus of unknown cause goes back first: nobody is owed for it.
    const unknownStock =
      line.surplusHandling === 'unknown'
        ? numberOf(line.surplusQty) * sourceFactor
        : 0;
    const earlier = returnedOf(
      await returnedOfReceiptLines(tx, [lineId], except),
      lineId,
    );
    const returnedUnknown = earlier.unknownStock;
    const unknown = Math.min(
      stockQty,
      Math.max(unknownStock - returnedUnknown - before.unknown, 0),
    );
    const owedQty = stockQty - unknown;
    const money = await lineMoneyLeft(tx, source, line, except);
    const amount = partOf(
      money.total,
      money.whole,
      owedQty,
      {
        qty: money.taken.qty + before.qty - before.unknown,
        amount: money.taken.amount + before.amount,
      },
      places,
    );
    const docAmount = partOf(
      money.docTotal,
      money.whole,
      owedQty,
      {
        qty: money.taken.qty + before.qty - before.unknown,
        amount: money.taken.doc + before.doc,
      },
      docPlaces,
    );
    // What the surplus of unknown cause given back entered at (the receipt's entries hold it on 3381).
    const ledgerStock =
      (numberOf(line.qty) -
        (line.surplusHandling === 'hold' ? numberOf(line.surplusQty) : 0)) *
      sourceFactor;
    const surplusAmount = unknown
      ? partOf(
          roundTo(
            (numberOf(line.baseNetAmount) * unknownStock) / (ledgerStock || 1),
            places,
          ),
          unknownStock,
          unknown,
          {
            qty: returnedUnknown + before.unknown,
            amount: earlier.surplusAmount + before.surplus,
          },
          places,
        )
      : 0;
    takenOfLine.set(lineId, {
      qty: before.qty + stockQty,
      amount: before.amount + amount,
      doc: before.doc + docAmount,
      unknown: before.unknown + unknown,
      surplus: before.surplus + surplusAmount,
    });
    takenOfStock.set(stockKey, fromStock + stockQty);

    const scale = factor / sourceFactor;
    const netRate = roundTo(numberOf(line.netRate) * scale, 9);
    Object.assign(row, {
      itemCode: line.itemCode,
      itemName: line.itemName,
      description: line.description,
      itemGroup: line.itemGroup,
      uom,
      conversionFactor: factor,
      stockUom: line.stockUom,
      qty: -typed,
      documentQty: -typed,
      rejectedQty: 0,
      rejectedReason: null,
      stockQty: -stockQty,
      rejectedStockQty: 0,
      surplusQty: unknown ? -roundTo(unknown / factor, QTY_PLACES) : 0,
      surplusStockQty: unknown ? -unknown : 0,
      surplusHandling: unknown ? 'unknown' : null,
      warehouse: line.warehouse,
      batchNo: line.batchNo,
      priceListRate: null,
      discountPercentage: null,
      discountAmount: null,
      rate: roundTo(numberOf(line.rate) * scale, 9),
      netRate,
      amount: -docAmount,
      netAmount: -docAmount,
      baseRate: roundTo(numberOf(line.rate) * scale * rate, 9),
      baseNetRate: roundTo(netRate * rate, 9),
      baseAmount: -amount,
      baseNetAmount: -amount,
      valuationRate: 0,
      itemTaxTemplate: line.itemTaxTemplate,
      purchaseOrder: line.purchaseOrder,
      purchaseOrderItem: line.purchaseOrderItem,
      purchaseInvoice: null,
      purchaseInvoiceItem: null,
      returnAgainstItem: lineId,
      expenseAccount: line.expenseAccount,
      costCenter: line.costCenter,
      project: line.project,
      returnedToSupplierQty: 0,
      invoicedQty: 0,
      returnedQty: 0,
      transitAmount: null,
      taxShares: null,
      returnSurplusAmount: surplusAmount || null,
      returnStockValue: null,
    });
    netTotal = roundTo(netTotal + docAmount, docPlaces);
    baseNetTotal = roundTo(baseNetTotal + amount, places);
    totalQty = roundTo(totalQty + typed, QTY_PLACES);
    if (text(line.purchaseOrder))
      orderNumbers.add(text(source.orderNumbers) ?? '');
  }

  // The tax of the return is what the receipt's was of its goods: information only, nothing is booked from a receipt.
  const share = numberOf(source.netTotal)
    ? netTotal / numberOf(source.netTotal)
    : 0;
  const tax = roundTo(numberOf(source.totalTaxesAndCharges) * share, docPlaces);
  Object.assign(out, {
    orderNumbers: [...orderNumbers].filter(Boolean).join(', ') || null,
    totalQty: -totalQty,
    total: -netTotal,
    baseTotal: -baseNetTotal,
    netTotal: -netTotal,
    baseNetTotal: -baseNetTotal,
    totalTaxesAndCharges: -tax,
    baseTotalTaxesAndCharges: -roundTo(tax * rate, places),
    grandTotal: -roundTo(netTotal + tax, docPlaces),
    baseGrandTotal: -roundTo(
      baseNetTotal + roundTo(tax * rate, places),
      places,
    ),
  });
  return out;
}

/** What revaluations had added to the part of the receipt's debt the return takes off. */
async function returnExchangeOf(
  tx: DatabaseConnection,
  record: Row,
  values: Row,
): Promise<number> {
  const company = (await readCompany(tx)).defaultCurrency;
  const currency = String(values.currency);
  if (currency === company) return 0;
  const figures = await debtFigures(tx, {
    type: 'purchaseReceipt',
    id: String(record.returnAgainst),
    party: String(values.supplier),
    currency,
  });
  const booked = bookShare(figures, -numberOf(values.netTotal), company);
  return booked === null
    ? 0
    : roundTo(booked + numberOf(values.baseNetTotal), precisionOf(company));
}

/**
 * The stock rows of a return receipt being approved: the receipt it returns and the orders are locked first, what can
 * still be returned is read after, and the goods leave at the value they came in with (mục 1.3).
 */
export async function returnReceiptVoucher(
  tx: DatabaseConnection,
  record: Row,
  deps: { readonly postingDate: string; readonly postingTime: string },
): Promise<StockVoucher> {
  const id = String(record.id);
  const rows = await linesOf(tx, id);
  await lockEntries(tx, [
    docKey('purchaseReceipt', String(record.returnAgainst)),
    ...rows.flatMap((row) => {
      const order = text(row.purchaseOrder);
      return order ? [docKey('purchaseOrder', order)] : [];
    }),
  ]);
  const postingTime = flag(record.setPostingTime)
    ? deps.postingTime
    : await returnTime(
        tx,
        deps.postingDate,
        rows.map((row) => ({
          voucherType: 'purchaseReceipt' as const,
          voucherId: String(record.returnAgainst),
          detailNo: String(row.returnAgainstItem),
        })),
      );
  const header: Row = {
    ...record,
    postingDate: deps.postingDate,
    postingTime,
    setPostingTime: true,
  };
  // Worked out again: an invoice or another return may have taken part of the line since the draft was saved.
  const fresh: Row[] = rows.map((row) => ({ ...row, qty: numberOf(row.qty) }));
  const values = await buildReturnReceipt(tx, header, fresh, id);
  const exchange = await returnExchangeOf(tx, record, values);
  await tx.query
    .updateTable('purchaseReceipts')
    .set({
      ...values,
      returnExchange: exchange,
      postingDate: deps.postingDate,
      postingTime,
    })
    .where('id', '=', id)
    .execute();
  const entries: StockVoucher['entries'][number][] = [];
  for (const row of fresh) {
    await tx.query
      .updateTable('purchaseReceiptItems')
      .set({
        qty: row.qty,
        stockQty: row.stockQty,
        surplusQty: row.surplusQty,
        surplusStockQty: row.surplusStockQty,
        surplusHandling: row.surplusHandling,
        amount: row.amount,
        netAmount: row.netAmount,
        baseAmount: row.baseAmount,
        baseNetAmount: row.baseNetAmount,
        returnSurplusAmount: row.returnSurplusAmount,
      })
      .where('id', '=', String(row.id))
      .execute();
    const rate = await returnRate(tx, [
      {
        voucherType: 'purchaseReceipt',
        voucherId: String(record.returnAgainst),
        detailNo: String(row.returnAgainstItem),
      },
    ]);
    entries.push({
      itemCode: String(row.itemCode),
      warehouse: String(row.warehouse),
      actualQty: numberOf(row.stockQty),
      incomingRate: 0,
      ...(rate !== null && rate > 0 ? { outgoingRate: rate } : {}),
      voucherDetailNo: String(row.id),
      project: text(row.project) ?? text(record.project),
      batchNo: text(row.batchNo),
      serialNos: parseSerials(row.serialNo),
    });
  }
  // A return to the supplier uses the goods up: a batch past its expiry date is refused (owner's rule 18/12/2026).
  return {
    voucherType: 'purchaseReceipt',
    voucherId: id,
    voucherNumber: text(record.number),
    postingDate: deps.postingDate,
    postingTime,
    actorId: null,
    entries,
    expired: 'block',
    serialLineTable: 'purchaseReceiptItems',
  };
}

/**
 * "Đã trả" on the lines of the receipt returned, its share of goods returned, and how much of what is left is billed.
 */
export async function writeReturnedOfReceipt(
  tx: DatabaseConnection,
  sourceId: string,
): Promise<void> {
  const lines = await linesOf(tx, sourceId);
  const returned = await returnedOfReceiptLines(
    tx,
    lines.map((line) => String(line.id)),
    null,
  );
  let amount = 0;
  let back = 0;
  let due = 0;
  let billed = 0;
  let any = false;
  for (const line of lines) {
    const factor = numberOf(line.conversionFactor) || 1;
    const one = returnedOf(returned, String(line.id));
    await tx.query
      .updateTable('purchaseReceiptItems')
      .set({ returnedQty: roundTo(one.stockQty / factor, 6) })
      .where('id', '=', String(line.id))
      .execute();
    const counted =
      (numberOf(line.qty) -
        (line.surplusHandling === 'hold' || line.surplusHandling === 'unknown'
          ? numberOf(line.surplusQty)
          : 0)) *
      factor;
    const value = numberOf(line.baseNetAmount);
    amount += value;
    if (counted > 0)
      back += value * Math.min((one.stockQty - one.unknownStock) / counted, 1);
    const left = countedAfterReturns(counted, one);
    const invoiced = numberOf(line.invoicedQty) * factor;
    if (invoiced > 0) any = true;
    if (counted > 0) {
      const share = (value * Math.max(left, 0)) / counted;
      due += share;
      billed += left > EPSILON ? share * Math.min(invoiced / left, 1) : 0;
    }
  }
  await tx.query
    .updateTable('purchaseReceipts')
    .set({
      progressReturned: amount ? roundTo((back / amount) * 100, 2) : 0,
      // Nothing left to bill counts as billed: the receipt leaves the lists of what waits for an invoice.
      progressInvoiced:
        due > EPSILON
          ? any
            ? roundTo((billed / due) * 100, 2)
            : 0
          : amount
            ? 100
            : 0,
    })
    .where('id', '=', sourceId)
    .execute();
}
