import type { DatabaseConnection } from '@nocobase/db';

import { readCompany } from '../accounting/company.js';
import { numberOf, precisionOf, roundTo } from '../accounting/posting-math.js';
import { flag, text } from '../accounting/records.js';
import type { InvoiceLines } from '../accounting/invoice-store.js';
import { readSettingsGroup } from '../settings/erp-settings.js';
import { APPROVED, invoiceRowsOf } from './capture.js';
import { payableAccount } from './receipt.js';
import {
  lineField,
  readItems,
  refuse,
  type PurchasingDeps,
  type Row,
} from './shared.js';

/**
 * The chain from the order to the invoice: what a saved invoice takes from the order and the receipts it names, and the
 * rules of Thiết lập mua hàng (docs/design/mua-hang-fields/dot-2-hoa-don-va-tra-tien.md, section 4).
 */

export interface InvoiceRights {
  readonly overrideRate: boolean;
}

/** Read before the write transaction: roles come from the organisation snapshot. */
export async function invoiceRights(
  deps: PurchasingDeps,
  userId: string,
): Promise<InvoiceRights> {
  const settings = await readSettingsGroup(deps.connection(), 'buying');
  const role = text(settings.overrideRateRole);
  return {
    overrideRate: role && userId ? await deps.holdsRole(userId, role) : false,
  };
}

/** The columns only the server writes. */
export const SERVER_HEADER = [
  'progressReceived',
  'awaitingAdjustment',
  'isSupplierAdjustment',
  'goodsCaptured',
  'vatDirect',
] as const;
const SERVER_ROW = [
  'orderRate',
  'matchedQty',
  'provisionalAmount',
  'provisionalDocAmount',
  'missingQty',
  'waitingAmount',
  'awaitingQty',
  'taxShares',
  'stockSpread',
] as const;

const HANDLINGS = new Set(['await', 'supplierAdjusts', 'unknown']);

const read = async (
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

/**
 * Before the invoice is checked and saved: takes the supplier, currency, rate and account from the documents the rows name,
 * and refuses rows that cannot be invoices of them. Changes `header` and the rows in place and answers the header values it
 * set.
 */
export async function fillGoods(
  tx: DatabaseConnection,
  deps: PurchasingDeps,
  rights: InvoiceRights,
  header: Row,
  lines: InvoiceLines,
): Promise<Row> {
  const set: Row = {};
  const put = (name: string, value: unknown) => {
    header[name] = value;
    set[name] = value;
  };
  const closed = await deps.closed(tx);
  const rows = lines.items;
  for (const row of rows) {
    for (const name of SERVER_ROW) delete row[name];
    const handling = text(row.missingHandling);
    if (
      handling &&
      (!HANDLINGS.has(handling) ||
        (handling === 'unknown' && closed.has('accounting')))
    )
      refuse(
        'PURCHASING_PI_HANDLING',
        'This handling of missing goods is not available.',
        'lines',
      );
  }
  const receiptLines = await read(
    tx,
    'purchaseReceiptItems',
    rows.flatMap((row) => text(row.purchaseReceiptItem) ?? []),
  );
  const receipts = await read(
    tx,
    'purchaseReceipts',
    [...receiptLines.values()].map((row) => String(row.documentId)),
  );
  for (const [index, row] of rows.entries()) {
    const id = text(row.purchaseReceiptItem);
    if (!id) {
      row.purchaseReceipt = null;
      continue;
    }
    const line = receiptLines.get(id);
    const receipt = line && receipts.get(String(line.documentId));
    if (!line || !receipt || !APPROVED.includes(String(receipt.status)))
      refuse(
        'PURCHASING_PI_RECEIPT_NOT_APPROVED',
        'A receipt of this invoice is not approved or was cancelled.',
        lineField(index, 'itemCode'),
      );
    if (String(line.itemCode) !== String(row.itemCode))
      refuse(
        'PURCHASING_PI_RECEIPT_NOT_APPROVED',
        'The receipt line is of another item.',
        lineField(index, 'itemCode'),
      );
    row.purchaseReceipt = String(receipt.id);
    row.purchaseOrder = text(line.purchaseOrder);
    row.purchaseOrderItem = text(line.purchaseOrderItem);
  }
  const orderLines = await read(
    tx,
    'purchaseOrderItems',
    rows.flatMap((row) => text(row.purchaseOrderItem) ?? []),
  );
  const orders = await read(
    tx,
    'purchaseOrders',
    [...orderLines.values()].map((row) => String(row.documentId)),
  );
  const firstReceipt = [...receipts.values()][0];
  const firstOrder = [...orders.values()][0];
  const source = firstReceipt ?? firstOrder;
  if (source) {
    if (!text(header.supplier)) put('supplier', String(source.supplier));
    if (!text(header.currency)) put('currency', String(source.currency));
    for (const one of [...receipts.values(), ...orders.values()]) {
      if (String(one.supplier) !== String(header.supplier))
        refuse(
          'PURCHASING_PI_RECEIPT_SUPPLIER',
          'The order or receipt is of another supplier.',
          'supplier',
          { number: text(one.number) ?? '' },
        );
      if (String(one.currency) !== String(header.currency))
        refuse(
          'PURCHASING_PI_CURRENCY',
          'The currency must be the one of the order or receipt.',
          'currency',
          { number: text(one.number) ?? '' },
        );
    }
  }
  if (firstReceipt) {
    if (!text(header.creditTo))
      put('creditTo', await payableAccount(tx, String(header.supplier)));
    // The rate of the receipts, weighed by the money of the rows (docs/design/ngoai-te.md): the debt they entered stays.
    const company = (await readCompany(tx)).defaultCurrency;
    if (String(header.currency) !== company && !flag(header.isImport)) {
      let money = 0;
      let base = 0;
      for (const row of rows) {
        const receipt = receipts.get(String(row.purchaseReceipt));
        if (!receipt) continue;
        const amount = Math.abs(numberOf(row.qty) * numberOf(row.rate));
        money += amount;
        base += amount * (numberOf(receipt.conversionRate) || 1);
      }
      if (money > 0) put('conversionRate', roundTo(base / money, 9));
    }
  }

  const settings = await readSettingsGroup(tx, 'buying');
  if (
    settings.maintainSameRate === true &&
    settings.maintainSameRateAction !== 'warn' &&
    !rights.overrideRate &&
    !flag(header.isReturn)
  ) {
    const half = 10 ** -precisionOf(text(header.currency) ?? 'VND') / 2;
    for (const [index, row] of rows.entries()) {
      const line = orderLines.get(text(row.purchaseOrderItem) ?? '');
      if (!line || !(numberOf(line.rate) > 0)) continue;
      const rate = roundTo(
        (numberOf(line.rate) * (numberOf(row.conversionFactor) || 1)) /
          (numberOf(line.conversionFactor) || 1),
        9,
      );
      if (
        row.rate !== null &&
        row.rate !== undefined &&
        Math.abs(numberOf(row.rate) - rate) > half
      )
        refuse(
          'PURCHASING_PI_RATE_DIFFERS',
          `${text(row.itemName) ?? text(line.itemName) ?? ''}: the rate differs from the order's.`,
          lineField(index, 'rate'),
          { item: text(row.itemName) ?? text(line.itemName) ?? '' },
        );
    }
  }

  // Bought directly, stock items go into the warehouse with the invoice unless the person says otherwise.
  if (header.updateStock === undefined) {
    let direct = false;
    if (
      !closed.has('stock') &&
      !flag(header.isReturn) &&
      !flag(header.isOpening)
    ) {
      const items = await readItems(
        tx,
        rows.map((row) => text(row.itemCode) ?? ''),
      );
      const goods = rows.filter((row) => {
        const item = items.get(text(row.itemCode) ?? '');
        return item?.isStockItem && !flag(row.isFixedAsset);
      });
      direct =
        goods.length > 0 &&
        goods.every(
          (row) =>
            !text(row.purchaseOrderItem) &&
            !text(row.purchaseReceiptItem) &&
            (text(row.warehouse) ??
              text(header.setWarehouse) ??
              items.get(String(row.itemCode))?.defaultWarehouse),
        );
    }
    put('updateStock', direct);
  }
  if (flag(header.updateStock)) {
    if (closed.has('stock')) put('updateStock', false);
    else if (rows.some((row) => text(row.purchaseReceiptItem)))
      refuse(
        'PURCHASING_PI_STOCK_AND_RECEIPT',
        'Goods of a receipt are already in the warehouse.',
        'updateStock',
      );
  }
  return set;
}

/**
 * The rules an approval must pass: an order or a receipt first when the company asks for one, not more than the order
 * allows, and every part billed and not received said what happens to it.
 */
export async function checkChain(
  tx: DatabaseConnection,
  deps: PurchasingDeps,
  header: Row,
  rows: readonly Row[],
): Promise<void> {
  if (flag(header.isReturn) || flag(header.isOpening)) return;
  const settings = await readSettingsGroup(tx, 'buying');
  const closed = await deps.closed(tx);
  const items = await readItems(
    tx,
    rows.map((row) => text(row.itemCode) ?? ''),
  );
  for (const [index, row] of rows.entries()) {
    const item = items.get(text(row.itemCode) ?? '');
    if (!item || flag(row.isFixedAsset)) continue;
    if (
      settings.poRequired === true &&
      !closed.has('purchaseOrdering') &&
      !text(row.purchaseOrderItem) &&
      !text(row.purchaseReceiptItem)
    )
      refuse(
        'PURCHASING_PI_PO_REQUIRED',
        `${item.name}: make a purchase order first.`,
        lineField(index, 'itemCode'),
        { item: item.name },
      );
    if (
      settings.prRequired === true &&
      item.isStockItem &&
      !closed.has('stock') &&
      !flag(header.updateStock) &&
      !text(row.purchaseReceiptItem)
    )
      refuse(
        'PURCHASING_PI_PR_REQUIRED',
        `${item.name}: receive the goods first.`,
        lineField(index, 'itemCode'),
        { item: item.name },
      );
  }
  const lineIds = rows.flatMap((row) => text(row.purchaseOrderItem) ?? []);
  if (!lineIds.length) return;
  const orderLines = await read(tx, 'purchaseOrderItems', lineIds);
  const billed = await invoiceRowsOf(
    tx,
    'purchaseOrderItem',
    lineIds,
    text(header.id),
  );
  const allowance = numberOf(settings.overBillingAllowance);
  const stock = (row: Row) =>
    numberOf(row.qty) * (numberOf(row.conversionFactor) || 1);
  const here = new Map<string, number>();
  for (const [index, row] of rows.entries()) {
    const id = text(row.purchaseOrderItem);
    const line = id ? orderLines.get(id) : undefined;
    if (!id || !line) continue;
    const before =
      billed
        .filter((one) => String(one.purchaseOrderItem) === id)
        .reduce((sum, one) => sum + stock(one), 0) + (here.get(id) ?? 0);
    const ordered = stock(line);
    if (before + stock(row) > ordered * (1 + allowance / 100) + 1e-6) {
      const remaining = roundTo(
        Math.max(ordered - before, 0) / (numberOf(row.conversionFactor) || 1),
        6,
      );
      refuse(
        'PURCHASING_PI_OVER_ORDER',
        `${text(row.itemName) ?? ''}: the invoice passes what the order still waits for (${remaining}).`,
        lineField(index, 'qty'),
        { item: text(row.itemName) ?? '', remaining },
      );
    }
    here.set(id, (here.get(id) ?? 0) + stock(row));
  }
}
