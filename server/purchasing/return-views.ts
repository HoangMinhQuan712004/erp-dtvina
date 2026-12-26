import type { DatabaseConnection } from '@nocobase/db';
import type { Knex } from 'knex';

import { readCompany } from '../accounting/company.js';
import { debtFigures } from '../accounting/debt-currency.js';
import type { InvoiceLines } from '../accounting/invoice-store.js';
import { PLE_TABLE } from '../accounting/ledger-sql.js';
import { numberOf, precisionOf, roundTo } from '../accounting/posting-math.js';
import { dateText, flag, text } from '../accounting/records.js';
import { factorOf } from '../catalogs/uom.js';
import { DocumentError } from '../documents/values.js';
import { LEDGER_TABLE } from '../stock/ledger.js';
import {
  bookingOf,
  fillInvoiceReturn,
  givesGoodsBack,
  pickSource,
  returnableInvoiceLines,
} from './invoice-return.js';
import {
  buildReturnReceipt,
  readReturnSource,
  returnableReceiptLines,
} from './receipt-return.js';
import {
  APPROVED_STATUSES,
  inUnit,
  lostVatOf,
  parseList,
  QTY_PLACES,
} from './returns.js';
import { today, type Row } from './shared.js';
import { instantOf } from '../stock/ledger.js';

/**
 * What the return screens read (mock `tra-hang.html`): every figure comes worked out, the screen adds nothing up. Money
 * is left out for a person who sees no prices.
 */

export type ReturnSourceType = 'purchaseReceipt' | 'purchaseInvoice';

const rowsOf = (
  tx: DatabaseConnection,
  table: string,
  id: string,
): Promise<Row[]> =>
  tx.query
    .selectFrom(table)
    .selectAll()
    .where('documentId', '=', id)
    .orderBy('sort')
    .execute<Row>();

const headRow = (
  tx: DatabaseConnection,
  table: string,
  id: string,
): Promise<Row | undefined> =>
  tx.query
    .selectFrom(table)
    .selectAll()
    .where('id', '=', id)
    .executeTakeFirst<Row>();

async function namesOf(
  tx: DatabaseConnection,
  table: string,
  ids: readonly (string | null)[],
): Promise<Map<string, string>> {
  const unique = [...new Set(ids.flatMap((id) => id ?? []))];
  if (!unique.length) return new Map();
  const rows = await tx.query
    .selectFrom(table)
    .select(['id', 'name'])
    .where('id', 'in', unique)
    .execute<Row>();
  return new Map(rows.map((row) => [String(row.id), String(row.name)]));
}

const owedOf = async (
  tx: DatabaseConnection,
  type: ReturnSourceType,
  id: string,
  supplier: string,
  currency: string,
): Promise<number> =>
  (await debtFigures(tx, { type, id, party: supplier, currency })).amount;

/** Draft invoices that take goods of a receipt: the return screen names them, and leaves them as they are. */
async function draftInvoices(
  tx: DatabaseConnection,
  receiptId: string,
): Promise<{ id: string; number: string | null }[]> {
  const rows = await tx.query
    .selectFrom('purchaseInvoiceItems')
    .innerJoin(
      'purchaseInvoices',
      'purchaseInvoices.id',
      'purchaseInvoiceItems.documentId',
    )
    .select(['purchaseInvoices.id as id', 'purchaseInvoices.number as number'])
    .where('purchaseInvoiceItems.purchaseReceipt', '=', receiptId)
    .where('purchaseInvoices.status', '=', 'draft')
    .execute<Row>();
  return [
    ...new Map(
      rows.map((row) => [
        String(row.id),
        { id: String(row.id), number: text(row.number) },
      ]),
    ).values(),
  ];
}

/**
 * The one place that says whether a receipt or an invoice can still give goods back, and why not. The source of a new
 * return reads it, and so does the list the person picks from (`return-sources.ts`): the two can never disagree.
 */
export async function returnability(
  tx: DatabaseConnection,
  type: ReturnSourceType,
  head: Row,
  postingDate: string,
) {
  const id = String(head.id);
  let lines: Row[];
  let orderNumbers: string[] = [];
  let reason: string | null = null;
  const invoices: { id: string; number: string | null }[] = [];
  if (!APPROVED_STATUSES.includes(String(head.status)) || flag(head.isReturn))
    reason = 'PURCHASING_RETURN_SOURCE';
  if (type === 'purchaseReceipt') {
    const found = await returnableReceiptLines(tx, head, {
      except: null,
      postingDate,
      postingTime: null,
    });
    lines = [...found.values()].map((one) => ({
      sourceLineId: String(one.line.id),
      itemCode: one.line.itemCode,
      itemName: one.line.itemName,
      uom: one.line.uom,
      factor: numberOf(one.line.conversionFactor) || 1,
      warehouse: one.line.warehouse,
      batchNo: text(one.line.batchNo),
      orderId: text(one.line.purchaseOrder),
      received: one.received,
      returnable: one.returnable,
      onHand: one.onHand,
      remaining: one.remaining,
      orderShort: one.orderShort,
      invoiceId: text(one.line.purchaseInvoice),
      invoiceNumber: one.invoiceNumber,
    }));
    // Every invoice that bills goods of the receipt (a line keeps only the last one), the way out of a refusal.
    const billed = lines.length
      ? await tx.query
          .selectFrom('purchaseInvoiceItems')
          .innerJoin(
            'purchaseInvoices',
            'purchaseInvoices.id',
            'purchaseInvoiceItems.documentId',
          )
          .select([
            'purchaseInvoices.id as id',
            'purchaseInvoices.number as number',
          ])
          .where(
            'purchaseInvoiceItems.purchaseReceiptItem',
            'in',
            lines.map((line) => String(line.sourceLineId)),
          )
          .where('purchaseInvoices.status', 'in', APPROVED_STATUSES)
          .orderBy('purchaseInvoices.number')
          .execute<Row>()
      : [];
    for (const row of billed)
      if (!invoices.some((one) => one.id === String(row.id)))
        invoices.push({ id: String(row.id), number: text(row.number) });
    orderNumbers = (text(head.orderNumbers) ?? '').split(', ').filter(Boolean);
  } else {
    const goods = await givesGoodsBack(tx, id);
    const found = await returnableInvoiceLines(tx, head, null);
    lines = [];
    for (const one of found.values()) {
      const picked = one.goods
        ? await pickSource(
            tx,
            one,
            text(one.row.warehouse),
            instantOf(postingDate, '23:59:59'),
          )
        : null;
      const remaining = Math.max(one.arrived - one.returned, 0);
      lines.push({
        sourceLineId: String(one.row.id),
        itemCode: one.row.itemCode,
        itemName: one.row.itemName,
        uom: one.row.uom,
        factor: numberOf(one.row.conversionFactor) || 1,
        warehouse: picked?.source.warehouse ?? null,
        batchNo: picked?.source.batchNo ?? null,
        orderId: text(one.row.purchaseOrder),
        received: one.arrived,
        returnable: picked ? Math.min(remaining, picked.onHand) : remaining,
        onHand: picked?.onHand ?? null,
        remaining,
        orderShort: one.orderShort,
        receiptId: text(one.row.purchaseReceipt),
      });
    }
    // Which receipt each line of the invoice came in with: lines of one item are told apart by it.
    const receiptIds = [
      ...new Set(lines.flatMap((line) => text(line.receiptId) ?? [])),
    ];
    const receipts = receiptIds.length
      ? await tx.query
          .selectFrom('purchaseReceipts')
          .select(['id', 'number', 'postingDate'])
          .where('id', 'in', receiptIds)
          .execute<Row>()
      : [];
    for (const line of lines) {
      const found = receipts.find((row) => String(row.id) === line.receiptId);
      if (!found) continue;
      line.receiptNumber = text(found.number);
      line.receiptDate = dateText(found.postingDate);
    }
    if (!goods) reason ??= 'PURCHASING_RETURN_SOURCE';
  }
  // Judged in the unit of each line: what rounds down to nothing there cannot be typed either.
  const nothing = lines.every(
    (line) =>
      !(inUnit(numberOf(line.returnable), numberOf(line.factor) || 1) > 0),
  );
  const billedElsewhere =
    type === 'purchaseReceipt' && nothing && invoices.length > 0;
  reason ??= billedElsewhere
    ? 'PURCHASING_RETURN_INVOICED'
    : nothing
      ? 'PURCHASING_RETURN_OVER'
      : null;
  return { lines, orderNumbers, invoices, reason };
}

/** What can be returned from a receipt or an invoice now, line by line. */
export async function returnSource(
  tx: DatabaseConnection,
  type: ReturnSourceType,
  id: string,
  options: { readonly prices: boolean; readonly postingDate?: string },
) {
  const postingDate = options.postingDate ?? today();
  const head = (await headRow(tx, `${type}s`, id))!;
  const supplier = String(head.supplier);
  const company = (await readCompany(tx)).defaultCurrency;
  const currency = text(head.currency) ?? company;
  const { lines, orderNumbers, invoices, reason } = await returnability(
    tx,
    type,
    head,
    postingDate,
  );
  const uoms = await namesOf(
    tx,
    'uoms',
    lines.map((line) => text(line.uom)),
  );
  const warehouses = await namesOf(
    tx,
    'warehouses',
    lines.map((line) => text(line.warehouse)),
  );
  const shown = lines.map((line) => {
    const factor = numberOf(line.factor) || 1;
    return {
      ...line,
      uomName: uoms.get(String(line.uom)) ?? null,
      warehouseName: warehouses.get(String(line.warehouse)) ?? null,
      received: inUnit(numberOf(line.received), factor),
      returnable: inUnit(numberOf(line.returnable), factor),
      remaining: inUnit(numberOf(line.remaining), factor),
      onHand:
        line.onHand === null ? null : inUnit(numberOf(line.onHand), factor),
      orderShort:
        line.orderShort === null
          ? null
          : inUnit(numberOf(line.orderShort), factor),
    };
  });
  const owed = options.prices
    ? await owedOf(tx, type, id, supplier, currency)
    : null;
  return {
    type,
    id,
    number: text(head.number),
    billNo: text(head.billNo),
    supplier,
    supplierName: text(head.supplierName),
    postingDate: dateText(head.postingDate),
    orderNumbers,
    orders: await ordersNamed(
      tx,
      lines.map((line) => text(line.orderId)),
    ),
    currency,
    paid: type === 'purchaseInvoice' && owed !== null && owed <= 0,
    canReturn: reason === null,
    reason,
    invoices,
    draftInvoices:
      type === 'purchaseReceipt' ? await draftInvoices(tx, id) : [],
    owed,
    lines: shown,
  };
}

export interface PreviewInput {
  readonly type: ReturnSourceType;
  readonly id: string;
  readonly postingDate?: string;
  readonly adjustmentBy?: 'supplier' | 'buyer';
  readonly billNo?: string | null;
  readonly lines: readonly {
    readonly sourceLineId: string;
    readonly qty: number;
    readonly uom?: string;
    readonly returnReason?: string;
  }[];
}

/** The figures of a return being typed, and why it cannot be saved yet. Writes nothing. */
export async function returnPreview(
  tx: DatabaseConnection,
  input: PreviewInput,
  prices: boolean,
) {
  const source = await returnSource(tx, input.type, input.id, {
    prices,
    postingDate: input.postingDate,
  });
  const typed = input.lines.filter((line) => line.qty > 0);
  const rows: Row[] = typed.map((line) => ({
    [input.type === 'purchaseReceipt'
      ? 'returnAgainstItem'
      : 'purchaseInvoiceItem']: line.sourceLineId,
    qty: line.qty,
    uom: line.uom,
    // The reason is asked at saving; it does not hold back the figures.
    returnReason: line.returnReason ?? '-',
  }));
  const header: Row = {
    returnAgainst: input.id,
    postingDate: input.postingDate ?? today(),
  };
  let error: {
    reason: string;
    field: string | null;
    metadata: Record<string, unknown>;
  } | null = null;
  try {
    if (input.type === 'purchaseReceipt') {
      await readReturnSource(tx, input.id);
      await buildReturnReceipt(tx, header, rows, null);
    } else {
      const lines = { items: rows, taxes: [] } as unknown as InvoiceLines;
      await fillInvoiceReturn(tx, header, lines, null, false);
    }
  } catch (caught) {
    if (!(caught instanceof DocumentError)) throw caught;
    error = {
      reason: caught.reason,
      field: caught.field ?? null,
      metadata: caught.metadata ?? {},
    };
  }

  const head = (await headRow(tx, `${input.type}s`, input.id))!;
  const places = precisionOf(source.currency);
  const items = await rowsOf(
    tx,
    input.type === 'purchaseReceipt'
      ? 'purchaseReceiptItems'
      : 'purchaseInvoiceItems',
    input.id,
  );
  const lost =
    input.type === 'purchaseInvoice'
      ? await lostVatOf(tx, input.id)
      : { vat: 0, lost: 0 };
  const kept = lost.vat ? Math.max(1 - lost.lost / lost.vat, 0) : 1;
  const rate = numberOf(head.conversionRate) || 1;
  const direct = flag(head.vatDirect);
  let goods = 0;
  let tax = 0;
  // The part of the tax still claimed: what waits for the supplier's adjustment invoice. Tax a cash payment made a cost
  // was never claimed, so it comes back with the goods at once, as saving books it.
  let claimed = 0;
  const lines = [];
  for (const line of source.lines as Row[]) {
    const one = typed.find((row) => row.sourceLineId === line.sourceLineId);
    const item = items.find((row) => String(row.id) === line.sourceLineId)!;
    const factor = numberOf(item.conversionFactor) || 1;
    const own =
      one?.uom && one.uom !== item.uom
        ? (await factorOf(tx, String(item.itemCode), one.uom, 'uom')).factor
        : factor;
    const stockQty = roundTo((one?.qty ?? 0) * own, QTY_PLACES);
    const share = stockQty / (numberOf(item.qty) * factor || 1);
    // The money of a receipt line is what saving works out (goods of an unknown surplus come back at no price), read from
    // the row it filled; where that refused, a share of the line.
    const built = rows.find(
      (row) => row.returnAgainstItem === line.sourceLineId,
    );
    const amount =
      input.type === 'purchaseReceipt' && !error && built
        ? roundTo(Math.abs(numberOf(built.netAmount)), places)
        : roundTo(numberOf(item.netAmount) * share, places);
    goods += amount;
    if (input.type === 'purchaseInvoice')
      for (const part of parseList<{ amount: number; vat: boolean }>(
        item.taxShares,
      )) {
        const value = (part.amount * share) / rate;
        if (part.vat && direct) goods += roundTo(value, places);
        else {
          const whole = roundTo(value, places);
          tax += whole;
          claimed += part.vat ? roundTo(whole * kept, places) : whole;
        }
      }
    const before = numberOf(line.orderShort);
    lines.push({
      sourceLineId: line.sourceLineId,
      ...(prices ? { rate: numberOf(item.netRate), amount } : {}),
      orderShortBefore: line.orderShort,
      orderShortAfter:
        line.orderShort === null
          ? null
          : roundTo(before + stockQty / factor, 6),
    });
  }
  goods = roundTo(goods, places);
  tax = roundTo(tax, places);
  claimed = roundTo(claimed, places);
  // Without an adjustment invoice in hand, the supplier's tax comes off later.
  const later =
    input.type === 'purchaseInvoice' &&
    (input.adjustmentBy ?? 'supplier') === 'supplier' &&
    !input.billNo;
  const taxLater = later ? claimed : 0;
  const now = roundTo(goods + tax - taxLater, places);
  const owed = source.owed;
  return {
    error,
    count: typed.length,
    lines,
    ...(prices && owed !== null
      ? {
          money: {
            owed,
            goods,
            tax: input.type === 'purchaseInvoice' ? tax : 0,
            taxLater,
            // What a new supplier bill would take, whichever way is chosen now.
            taxIfLater:
              input.type === 'purchaseInvoice' && !input.billNo ? claimed : 0,
            takenOff: roundTo(Math.min(now, Math.max(owed, 0)), places),
            left: roundTo(Math.max(owed - now, 0), places),
            owedBack: roundTo(Math.max(now - Math.max(owed, 0), 0), places),
          },
        }
      : {}),
  };
}

/** Orders that were full before this return and are short only of what it took back: "Đóng đơn mua" is offered. */
async function ordersToClose(
  tx: DatabaseConnection,
  rows: readonly Row[],
): Promise<{ id: string; number: string | null }[]> {
  const back = new Map<string, number>();
  for (const row of rows) {
    const key = text(row.purchaseOrderItem);
    if (key)
      back.set(
        key,
        (back.get(key) ?? 0) -
          numberOf(row.qty) * (numberOf(row.conversionFactor) || 1),
      );
  }
  const orderIds = [
    ...new Set(rows.flatMap((row) => text(row.purchaseOrder) ?? [])),
  ];
  const out: { id: string; number: string | null }[] = [];
  for (const orderId of orderIds) {
    const order = await headRow(tx, 'purchaseOrders', orderId);
    if (
      !order ||
      !['approved', 'active', 'paused'].includes(String(order.status))
    )
      continue;
    const lines = await rowsOf(tx, 'purchaseOrderItems', orderId);
    const onlyReturned = lines.every((line) => {
      const factor = numberOf(line.conversionFactor) || 1;
      const short = (numberOf(line.qty) - numberOf(line.receivedQty)) * factor;
      return short <= (back.get(String(line.id)) ?? 0) + 1e-6;
    });
    if (onlyReturned) out.push({ id: orderId, number: text(order.number) });
  }
  return out;
}

async function ordersNamed(
  tx: DatabaseConnection,
  ids: readonly (string | null)[],
): Promise<{ id: string; number: string | null }[]> {
  const out: { id: string; number: string | null }[] = [];
  for (const id of new Set(ids.flatMap((one) => one ?? []))) {
    const order = await headRow(tx, 'purchaseOrders', id);
    if (order) out.push({ id, number: text(order.number) });
  }
  return out;
}

/** One saved return as its page shows it. */
export async function returnView(
  tx: DatabaseConnection,
  type: ReturnSourceType,
  id: string,
  prices: boolean,
) {
  const head = (await headRow(tx, `${type}s`, id))!;
  const rows = await rowsOf(tx, `${type}Items`, id);
  const sourceId = String(head.returnAgainst);
  const source = (await headRow(tx, `${type}s`, sourceId))!;
  const booking = type === 'purchaseInvoice' ? bookingOf(head) : null;
  const approved = APPROVED_STATUSES.includes(String(head.status));
  const awaiting =
    type === 'purchaseInvoice' &&
    approved &&
    head.adjustmentBy === 'supplier' &&
    Boolean(booking && !booking.tax.date && booking.tax.parts.length);
  const uoms = await namesOf(
    tx,
    'uoms',
    rows.map((row) => text(row.uom)),
  );
  const orderItems = new Map<string, Row>();
  for (const orderId of new Set(
    rows.flatMap((row) => text(row.purchaseOrder) ?? []),
  ))
    for (const line of await rowsOf(tx, 'purchaseOrderItems', orderId))
      orderItems.set(String(line.id), line);
  const knex = await tx.client<Knex>();
  const stock = (await knex(LEDGER_TABLE)
    .where({ voucher_type: type, voucher_no: id, is_cancelled: false })
    .orderBy('seq')) as Row[];
  const warehouses = await namesOf(
    tx,
    'warehouses',
    stock.map((row) => String(row.warehouse)),
  );
  const names = new Map(
    rows.map((row) => [String(row.itemCode), text(row.itemName)]),
  );
  const stockUomNames = await namesOf(
    tx,
    'uoms',
    rows.map((row) => text(row.stockUom)),
  );
  const stockUoms = new Map(
    rows.map((row) => [
      String(row.itemCode),
      stockUomNames.get(String(row.stockUom)) ?? null,
    ]),
  );
  const lineWarehouses = await namesOf(
    tx,
    'warehouses',
    rows.map((row) => text(row.warehouse)),
  );
  const company = (await readCompany(tx)).defaultCurrency;
  const currency = text(head.currency) ?? company;
  const negated = (value: unknown) => roundTo(-numberOf(value), 9);
  const usedBy: Row[] = await knex(PLE_TABLE)
    .where({ against_voucher_no: id, delinked: false })
    .whereNot('voucher_no', id)
    .select('voucher_no', 'voucher_type');
  // The documents the credit was taken off, named by the locked cancel.
  const numbered: Row[] = usedBy.length
    ? await knex('doc_registry')
        .whereIn(
          'record_id',
          usedBy.map((row) => String(row.voucher_no)),
        )
        .select('number')
    : [];
  const usedIn = numbered.map((row) => String(row.number));
  const owedBack = prices
    ? Math.max(
        -(await owedOf(tx, type, id, String(head.supplier), currency)),
        0,
      )
    : null;
  return {
    type,
    id,
    number: text(head.number),
    status:
      head.status === 'draft' ||
      head.status === 'review' ||
      head.status === 'returned'
        ? head.status
        : head.status === 'cancelled'
          ? 'cancelled'
          : awaiting
            ? 'awaitingAdjustment'
            : 'confirmed',
    source: {
      type,
      id: sourceId,
      number: text(source.number),
      billNo: text(source.billNo),
    },
    supplier: String(head.supplier),
    supplierName: text(head.supplierName),
    postingDate: dateText(head.postingDate),
    postingTime: text(head.postingTime),
    returnDocumentNo: text(head.returnDocumentNo),
    collectedBy: text(head.collectedBy),
    adjustmentBy: text(head.adjustmentBy),
    billNo: text(head.billNo),
    billDate: dateText(head.billDate),
    adjustmentReceivedDate: dateText(head.adjustmentReceivedDate),
    currency,
    lines: rows.map((row) => {
      const order = orderItems.get(text(row.purchaseOrderItem) ?? '');
      const factor = numberOf(row.conversionFactor) || 1;
      return {
        id: String(row.id),
        itemCode: String(row.itemCode),
        itemName: text(row.itemName),
        uomName: uoms.get(String(row.uom)) ?? null,
        warehouseName: lineWarehouses.get(String(row.warehouse)) ?? null,
        qty: negated(row.qty),
        returnReason: text(row.returnReason),
        ...(prices
          ? { rate: numberOf(row.netRate), amount: negated(row.netAmount) }
          : {}),
        orderShort: order
          ? roundTo(
              Math.max(numberOf(order.qty) - numberOf(order.receivedQty), 0) *
                ((numberOf(order.conversionFactor) || 1) / factor),
              6,
            )
          : null,
      };
    }),
    ...(prices
      ? {
          money: {
            goods: negated(head.netTotal),
            tax: negated(head.totalTaxesAndCharges),
            total: negated(head.grandTotal),
            takenOff:
              type === 'purchaseInvoice'
                ? numberOf(head.offsetAmount)
                : negated(head.netTotal),
            owedBack,
            // What is still owed on the document returned, after this return and whatever was paid since.
            sourceOwed: Math.max(
              await owedOf(tx, type, sourceId, String(head.supplier), currency),
              0,
            ),
            // The tax that comes off once the supplier's adjustment invoice is entered.
            taxLater: awaiting
              ? roundTo(
                  booking!.tax.parts.reduce(
                    (all, part) => all + part.amountDoc,
                    0,
                  ),
                  precisionOf(currency),
                )
              : 0,
          },
        }
      : {}),
    stock: stock.map((row) => ({
      itemCode: String(row.item_code),
      itemName: names.get(String(row.item_code)) ?? null,
      warehouseName: warehouses.get(String(row.warehouse)) ?? null,
      // Stock units, and the name of the unit.
      qty: numberOf(row.actual_qty),
      uomName: stockUoms.get(String(row.item_code)) ?? null,
      ...(prices ? { value: numberOf(row.stock_value_difference) } : {}),
    })),
    orders: await ordersNamed(
      tx,
      rows.map((row) => text(row.purchaseOrder)),
    ),
    creditUsed: usedBy.length > 0,
    creditUsedIn: [...new Set(usedIn)].join(', '),
    creditUsedByPayment:
      usedBy.length > 0 &&
      usedBy.every((row) => row.voucher_type === 'paymentEntry'),
    closeOrders: approved ? await ordersToClose(tx, rows) : [],
  };
}
