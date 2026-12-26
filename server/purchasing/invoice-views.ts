import type { DatabaseConnection } from '@nocobase/db';

import {
  headTaxes,
  lineTemplates,
  ORDER_TAX_TABLES,
} from '../documents/source-taxes.js';
import { readCompany } from '../accounting/company.js';
import { numberOf, precisionOf, roundTo } from '../accounting/posting-math.js';
import { dateText, flag, text } from '../accounting/records.js';
import { APPROVED, receiptParts, rowMode } from './capture.js';
import { awaitedByOthers, stillWaitable, waitableQty } from './order-waits.js';
import { countedQty } from './receipt.js';
import { readItems, type PurchasingDeps, type Row } from './shared.js';
import { heldByDrafts, lessHeld } from '../documents/draft-papers.js';

/**
 * What the screens of the purchase invoice show, worked out here so that they add nothing up themselves: what each row
 * was ordered at and received, what is missing and what each way of handling it would leave owed, what a supplier's
 * receipts and orders still wait to be invoiced, and the goods that are on their way.
 */

const byId = async (
  tx: DatabaseConnection,
  table: string,
  ids: readonly string[],
): Promise<Map<string, Row>> => {
  const unique = [...new Set(ids)].filter(Boolean);
  if (!unique.length) return new Map();
  const rows = await tx.query
    .selectFrom(table)
    .selectAll()
    .where('id', 'in', unique)
    .execute<Row>();
  return new Map(rows.map((row) => [String(row.id), row]));
};

const itemRows = (tx: DatabaseConnection, id: string): Promise<Row[]> =>
  tx.query
    .selectFrom('purchaseInvoiceItems')
    .selectAll()
    .where('documentId', '=', id)
    .orderBy('sort')
    .execute<Row>();

/** The lines of one invoice with their order, receipt and what is missing. `prices` false leaves every amount out. */
export async function invoiceGoods(
  tx: DatabaseConnection,
  deps: PurchasingDeps,
  id: string,
  prices: boolean,
) {
  const header = await tx.query
    .selectFrom('purchaseInvoices')
    .selectAll()
    .where('id', '=', id)
    .executeTakeFirst<Row>();
  if (!header) return null;
  const company = await readCompany(tx);
  const currency = text(header.currency) ?? company.defaultCurrency;
  const places = precisionOf(currency);
  const closed = await deps.closed(tx);
  const rows = await itemRows(tx, id);
  const items = await readItems(
    tx,
    rows.map((row) => text(row.itemCode) ?? ''),
  );
  const captured = flag(header.goodsCaptured);
  const parts = await receiptParts(
    tx,
    rows.flatMap((row) => text(row.purchaseReceiptItem) ?? []),
    currency,
    id,
  );
  const orderLines = await byId(
    tx,
    'purchaseOrderItems',
    rows.flatMap((row) => text(row.purchaseOrderItem) ?? []),
  );
  const documents = new Map([
    ...(await byId(
      tx,
      'purchaseReceipts',
      rows.flatMap((row) => text(row.purchaseReceipt) ?? []),
    )),
    ...(await byId(
      tx,
      'purchaseOrders',
      rows.flatMap((row) => text(row.purchaseOrder) ?? []),
    )),
  ]);
  const awaitedElsewhere = await awaitedByOthers(
    tx,
    [...orderLines.values()],
    id,
  );
  const usedOfLine = new Map<string, number>();
  const total = numberOf(header.roundedTotal) || numberOf(header.grandTotal);
  const net = numberOf(header.netTotal);
  // What a unit of net amount costs with its tax, to say what each choice leaves owed.
  const gross = net ? total / net : 1;
  let missingValue = 0;
  const taken = new Map<string, number>();
  const lines = rows.map((row) => {
    const qty = numberOf(row.qty);
    const factor = numberOf(row.conversionFactor) || 1;
    const mode = rowMode(
      row,
      header,
      items.get(text(row.itemCode) ?? ''),
      !closed.has('stock'),
    );
    let received = qty;
    let missing = 0;
    if (captured) {
      missing = numberOf(row.missingQty);
      received = qty - missing;
    } else if (mode === 'matched') {
      const key = String(row.purchaseReceiptItem);
      const part = parts.get(key);
      const left = Math.max(
        (part?.remainingStock ?? 0) - (taken.get(key) ?? 0),
        0,
      );
      const stock = Math.min(qty * factor, left);
      taken.set(key, (taken.get(key) ?? 0) + stock);
      received = roundTo(stock / factor, 9);
      missing = roundTo(qty - received, 9);
    } else if (mode === 'awaiting') {
      // What the order's receipts already brought is not on its way.
      missing = waitableQty(
        row,
        orderLines.get(text(row.purchaseOrderItem) ?? ''),
        awaitedElsewhere,
        usedOfLine,
      );
      received = roundTo(qty - missing, 9);
    }
    const order = orderLines.get(text(row.purchaseOrderItem) ?? '');
    const orderRate = order
      ? roundTo(
          (numberOf(order.netRate) * factor) /
            (numberOf(order.conversionFactor) || 1),
          9,
        )
      : null;
    const rateDifference =
      orderRate !== null && orderRate > 0
        ? roundTo((numberOf(row.netRate) - orderRate) * qty, places)
        : 0;
    if (mode === 'matched' && missing > 0 && qty)
      missingValue += (numberOf(row.netAmount) * missing) / qty;
    const receipt = documents.get(text(row.purchaseReceipt) ?? '');
    const ordered = documents.get(text(row.purchaseOrder) ?? '');
    return {
      id: String(row.id),
      mode,
      qty,
      receivedQty: received,
      missingQty: missing,
      awaitingQty: captured
        ? Math.min(
            numberOf(row.awaitingQty),
            stillWaitable(
              row,
              orderLines.get(text(row.purchaseOrderItem) ?? ''),
              awaitedElsewhere,
            ),
          )
        : missing,
      missingHandling: text(row.missingHandling),
      receipt: receipt
        ? { id: String(receipt.id), number: text(receipt.number) }
        : null,
      order: ordered
        ? { id: String(ordered.id), number: text(ordered.number) }
        : null,
      ...(prices
        ? {
            rate: numberOf(row.netRate),
            orderRate,
            rateDifference,
          }
        : {}),
    };
  });
  const owed = roundTo(total, places);
  const missingTotal = roundTo(missingValue * gross, places);
  const handlings = [
    'await',
    'supplierAdjusts',
    ...(closed.has('accounting') ? [] : ['unknown']),
  ];
  return {
    currency,
    vatMethod: company.vatMethod,
    awaitingAdjustment: flag(header.awaitingAdjustment),
    // Off the debt until the supplier's adjusting invoice comes, though nothing was paid.
    ...(prices && flag(header.awaitingAdjustment)
      ? { notOwed: missingTotal }
      : {}),
    progressReceived:
      header.progressReceived === null || header.progressReceived === undefined
        ? null
        : numberOf(header.progressReceived),
    lines,
    choices: lines.some(
      (line) => line.mode === 'matched' && line.missingQty > 0,
    )
      ? handlings.map((handling) => ({
          handling,
          ...(prices
            ? {
                payable:
                  handling === 'supplierAdjusts'
                    ? roundTo(owed - missingTotal, places)
                    : owed,
              }
            : {}),
        }))
      : [],
  };
}

/** What a supplier delivered or was ordered from and no invoice took yet. */
export async function invoiceSources(tx: DatabaseConnection, supplier: string) {
  const receipts = await tx.query
    .selectFrom('purchaseReceipts')
    .selectAll()
    .where('supplier', '=', supplier)
    .where('status', 'in', APPROVED)
    // A document nothing was invoiced of yet holds no percentage at all.
    .where((eb) =>
      eb.or([
        eb('progressInvoiced', 'is', null),
        eb('progressInvoiced', '<', 100),
      ]),
    )
    .orderBy('postingDate')
    .limit(100)
    .execute<Row>();
  const lines = receipts.length
    ? await tx.query
        .selectFrom('purchaseReceiptItems')
        .selectAll()
        .where(
          'documentId',
          'in',
          receipts.map((row) => String(row.id)),
        )
        .orderBy('sort')
        .execute<Row>()
    : [];
  // A receipt carries no tax of its own: each line takes the tax of the order it came from.
  const orderTax = await headTaxes(
    tx,
    ORDER_TAX_TABLES.purchase,
    lines.flatMap((line) => text(line.purchaseOrder) ?? []),
  );
  const orderTemplates = await lineTemplates(
    tx,
    'purchaseOrderItems',
    lines.flatMap((line) => text(line.purchaseOrderItem) ?? []),
  );
  const drafted = await heldByDrafts(
    tx,
    'purchaseReceipt',
    'purchaseInvoice',
    lines.map((line) => String(line.id)),
  );
  return receipts.map((receipt) => ({
    id: String(receipt.id),
    taxesAndCharges: text(receipt.taxesAndCharges),
    applyDiscountOn: text(receipt.applyDiscountOn),
    additionalDiscountPercentage: numberOf(
      receipt.additionalDiscountPercentage,
    ),
    discountAmount: numberOf(receipt.discountAmount),
    number: text(receipt.number),
    postingDate: dateText(receipt.postingDate),
    currency: text(receipt.currency),
    lines: lines
      .filter((line) => String(line.documentId) === String(receipt.id))
      .map((line) => ({
        id: String(line.id),
        itemCode: String(line.itemCode),
        itemName: text(line.itemName),
        uom: text(line.uom),
        conversionFactor: numberOf(line.conversionFactor) || 1,
        // Goods returned before they were billed are not billed any more; a surplus of unknown cause goes back first.
        qty: lessHeld(
          roundTo(
            countedQty(line) -
              Math.max(
                numberOf(line.returnedQty) -
                  (line.surplusHandling === 'unknown'
                    ? numberOf(line.surplusQty)
                    : 0),
                0,
              ) -
              numberOf(line.invoicedQty),
            9,
          ),
          line.conversionFactor,
          drafted.get(String(line.id)),
        ),
        // The agreed price and its discount; the discount on the whole document comes with the head.
        rate: numberOf(line.rate),
        priceListRate: numberOf(line.priceListRate),
        discountPercentage: numberOf(line.discountPercentage),
        discountAmount: numberOf(line.discountAmount),
        orderId: text(line.purchaseOrder),
        orderLineId: text(line.purchaseOrderItem),
        itemTaxTemplate:
          text(line.itemTaxTemplate) ??
          orderTemplates.get(text(line.purchaseOrderItem) ?? '') ??
          null,
        headTax: orderTax.get(text(line.purchaseOrder) ?? '') ?? null,
      }))
      .filter((line) => line.qty > 0),
  }));
}

/** The rows of approved invoices whose goods are not here, and whether a month end entered them on 151. */
export async function goodsOnTheirWay(tx: DatabaseConnection, prices: boolean) {
  const rows = await tx.query
    .selectFrom('purchaseInvoiceItems')
    .innerJoin(
      'purchaseInvoices',
      'purchaseInvoices.id',
      'purchaseInvoiceItems.documentId',
    )
    .select([
      'purchaseInvoiceItems.id as id',
      'purchaseInvoiceItems.itemCode as itemCode',
      'purchaseInvoiceItems.itemName as itemName',
      'purchaseInvoiceItems.uom as uom',
      'purchaseInvoiceItems.awaitingQty as awaitingQty',
      'purchaseInvoiceItems.missingQty as missingQty',
      'purchaseInvoiceItems.waitingAmount as waitingAmount',
      'purchaseInvoiceItems.purchaseOrderItem as purchaseOrderItem',
      'purchaseInvoiceItems.conversionFactor as conversionFactor',
      'purchaseInvoiceItems.qty as qty',
      'purchaseInvoices.id as invoice',
      'purchaseInvoices.number as number',
      'purchaseInvoices.supplier as supplier',
      'purchaseInvoices.supplierName as supplierName',
      'purchaseInvoices.postingDate as postingDate',
    ])
    .where('purchaseInvoiceItems.awaitingQty', '>', 0)
    .where('purchaseInvoices.status', 'in', APPROVED)
    .orderBy('purchaseInvoices.postingDate')
    .limit(500)
    .execute<Row>();
  const entered = rows.length
    ? await tx.query
        .selectFrom('goodsInTransitItems')
        .selectAll()
        .where(
          'invoiceItem',
          'in',
          rows.map((row) => String(row.id)),
        )
        .execute<Row>()
    : [];
  const places = precisionOf((await readCompany(tx)).defaultCurrency);
  // A line of an order that was received since (a receipt made straight from it) is no longer on its way.
  const orderLines = await byId(
    tx,
    'purchaseOrderItems',
    rows.flatMap((row) => text(row.purchaseOrderItem) ?? []),
  );
  const elsewhere = await awaitedByOthers(tx, [...orderLines.values()], null);
  return rows.map((row) => {
    const own = entered.filter(
      (one) => String(one.invoiceItem) === String(row.id),
    );
    const onBooks = own.reduce(
      (sum, one) => sum + numberOf(one.qty) - numberOf(one.consumedQty),
      0,
    );
    const line = orderLines.get(text(row.purchaseOrderItem) ?? '');
    const key = text(row.purchaseOrderItem) ?? '';
    // `elsewhere` holds every approved invoice here, this row too: its own part is taken out.
    const ownPart =
      line === undefined
        ? 0
        : (numberOf(row.awaitingQty) * (numberOf(row.conversionFactor) || 1)) /
          (numberOf(line.conversionFactor) || 1);
    const awaiting = stillWaitable(
      row,
      line,
      new Map([[key, Math.max((elsewhere.get(key) ?? 0) - ownPart, 0)]]),
    );
    return {
      id: String(row.id),
      invoice: {
        id: String(row.invoice),
        number: text(row.number),
        postingDate: dateText(row.postingDate),
      },
      supplier: String(row.supplier),
      supplierName: text(row.supplierName),
      itemCode: String(row.itemCode),
      itemName: text(row.itemName),
      uom: text(row.uom),
      awaitingQty: awaiting,
      onBooksQty: roundTo(onBooks, 9),
      ...(prices
        ? {
            amount: roundTo(
              (numberOf(row.waitingAmount) * awaiting) /
                (numberOf(row.missingQty) || 1),
              places,
            ),
          }
        : {}),
    };
  });
}

/** Lines of approved orders that no invoice took in full: services, and goods not received yet. */
export async function orderSources(tx: DatabaseConnection, supplier: string) {
  const orders = await tx.query
    .selectFrom('purchaseOrders')
    .selectAll()
    .where('supplier', '=', supplier)
    .where('status', 'in', [...APPROVED, 'paused'])
    // A document nothing was invoiced of yet holds no percentage at all.
    .where((eb) =>
      eb.or([
        eb('progressInvoiced', 'is', null),
        eb('progressInvoiced', '<', 100),
      ]),
    )
    .orderBy('transactionDate')
    .limit(100)
    .execute<Row>();
  const lines = orders.length
    ? await tx.query
        .selectFrom('purchaseOrderItems')
        .selectAll()
        .where(
          'documentId',
          'in',
          orders.map((row) => String(row.id)),
        )
        .orderBy('sort')
        .execute<Row>()
    : [];
  const orderTax = await headTaxes(
    tx,
    ORDER_TAX_TABLES.purchase,
    orders.map((row) => String(row.id)),
  );
  const drafted = await heldByDrafts(
    tx,
    'purchaseOrder',
    'purchaseInvoice',
    lines.map((line) => String(line.id)),
    'purchaseReceiptItem',
  );
  return orders.map((order) => ({
    id: String(order.id),
    number: text(order.number),
    transactionDate: dateText(order.transactionDate),
    currency: text(order.currency),
    taxesAndCharges: text(order.taxesAndCharges),
    applyDiscountOn: text(order.applyDiscountOn),
    additionalDiscountPercentage: numberOf(order.additionalDiscountPercentage),
    discountAmount: numberOf(order.discountAmount),
    lines: lines
      .filter((line) => String(line.documentId) === String(order.id))
      .map((line) => ({
        id: String(line.id),
        itemCode: String(line.itemCode),
        itemName: text(line.itemName),
        uom: text(line.uom),
        conversionFactor: numberOf(line.conversionFactor) || 1,
        // What was received comes from the receipts (they are listed with the receipts); what is left is billed in advance.
        qty: lessHeld(
          roundTo(
            numberOf(line.qty) -
              Math.max(numberOf(line.invoicedQty), numberOf(line.receivedQty)),
            9,
          ),
          line.conversionFactor,
          drafted.get(String(line.id)),
        ),
        rate: numberOf(line.rate),
        priceListRate: numberOf(line.priceListRate),
        discountPercentage: numberOf(line.discountPercentage),
        discountAmount: numberOf(line.discountAmount),
        itemTaxTemplate: text(line.itemTaxTemplate),
        headTax: orderTax.get(String(order.id)) ?? null,
      }))
      .filter((line) => line.qty > 0),
  }));
}
