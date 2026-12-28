import type { DatabaseConnection } from '@nocobase/db';

import {
  numberOf,
  precisionOf,
  roundTo,
} from '../../../accounting/posting-math.js';
import type { PostingStepHandler } from '../../../accounting/posting.js';
import { dateText, text } from '../../../accounting/records.js';
import type { DocumentRules } from '../../../documents/rules.js';
import { DocumentError } from '../../../documents/values.js';
import { readSettingsGroup } from '../../../settings/erp-settings.js';
import { timeNow } from '../../../stock/voucher-common.js';
import {
  cancelHidden,
  writeHidden,
  type GoodsDeps,
  type HiddenInvoice,
} from './hidden.js';
import { GOODS_RECEIPT_ITEMS, GOODS_RECEIPTS } from './types.js';

type Row = Record<string, unknown>;

const cell = (index: number, name: string): string =>
  `lines.items.${index}.${name}`;
const places = (): number => precisionOf('VND');

interface OrderView {
  readonly head: Row;
  readonly lines: readonly Row[];
  readonly taxes: readonly Row[];
  /** VAT of each order line, by the line's id. */
  readonly vat: ReadonlyMap<string, number>;
}

async function readOrder(
  tx: DatabaseConnection,
  id: string,
): Promise<OrderView> {
  const rows = (table: string) =>
    tx.query
      .selectFrom(table)
      .selectAll()
      .where('documentId', '=', id)
      .orderBy('sort')
      .execute<Row>();
  const head = await tx.query
    .selectFrom('purchaseOrders')
    .selectAll()
    .where('id', '=', id)
    .executeTakeFirst<Row>();
  if (!head)
    throw new DocumentError(
      'SOURCE_NOT_FOUND',
      `Purchase order ${id} was not found.`,
      'purchaseOrderId',
    );
  const lines = await rows('purchaseOrderItems');
  const vat = new Map<string, number>();
  // `itemRow` is the place of the line in the order, counted from 1.
  for (const detail of await rows('purchaseOrderItemTaxDetails')) {
    const line = lines[numberOf(detail.itemRow) - 1];
    if (line)
      vat.set(
        String(line.id),
        (vat.get(String(line.id)) ?? 0) + numberOf(detail.rate),
      );
  }
  return { head, lines, taxes: await rows('purchaseOrderTaxes'), vat };
}

/** The one order the lines take from, or null for goods that come with none; never both on one slip. */
function orderOf(rows: readonly Row[], claimed: string | null): string | null {
  const orders = new Set(rows.map((row) => text(row.purchaseOrderId)));
  const [order = null] = orders;
  if (orders.size > 1 || (claimed && claimed !== order))
    throw new DocumentError(
      'LINE_NOT_ALLOWED',
      'Every line of the slip must come from its one purchase order.',
      'purchaseOrderId',
    );
  return order;
}

/** What a save fills in: the supplier, price and VAT of the order, the warehouse of the slip, the total. */
export const receiptRules = (): DocumentRules => ({
  // An edit of the head alone reaches no line, so what the lines decided holds: without it a slip of an order that lost its
  // supplier would go in as goods nobody is owed for, and the order would wait for them still.
  async beforeUpdate(_context, { before, values }) {
    const order = text(before.purchaseOrderId);
    if ('purchaseOrderId' in values && text(values.purchaseOrderId) !== order)
      throw new DocumentError(
        'LINE_NOT_ALLOWED',
        'The purchase order of a slip is that of its lines.',
        'purchaseOrderId',
      );
    if (order && 'supplierId' in values) values.supplierId = before.supplierId;
  },
  async lines({ tx }, { before, values, lines }) {
    const rows = lines?.items;
    if (!rows) return;
    const orderId = orderOf(
      rows,
      text(values.purchaseOrderId) ?? text(before?.purchaseOrderId),
    );
    const order = orderId ? await readOrder(tx, orderId) : null;
    values.purchaseOrderId = orderId;
    if (order) values.supplierId = order.head.supplier;
    const warehouse = text(values.warehouseId) ?? text(before?.warehouseId);
    let total = 0;
    for (const [index, row] of rows.entries()) {
      if (!(numberOf(row.qty) > 0))
        throw new DocumentError(
          'INVALID_VALUE',
          'The quantity must be above 0.',
          cell(index, 'qty'),
        );
      const from = order?.lines.find(
        (line) => String(line.id) === text(row.purchaseOrderItemId),
      );
      if (from) {
        if (String(from.itemCode) !== String(row.itemId))
          throw new DocumentError(
            'LINE_NOT_ALLOWED',
            'The order line is of another item.',
            cell(index, 'itemId'),
          );
        row.rate ??= from.rate;
        // The VAT of the order holds: the invoice takes the order's own tax rows.
        row.vatPercent = order?.vat.get(String(from.id)) ?? 0;
      }
      row.warehouseId ??= warehouse;
      if (!text(row.warehouseId))
        throw new DocumentError(
          'INVALID_VALUE',
          'Choose the warehouse the goods go into.',
          cell(index, 'warehouseId'),
        );
      total +=
        numberOf(row.qty) *
        numberOf(row.rate) *
        (1 + numberOf(row.vatPercent) / 100);
    }
    values.totalAmount = roundTo(total, places());
  },
});

/**
 * The part of an amount of the whole order (a discount, a freight charge) this slip carries. Counted from what had come in
 * before and after it, so the parts of all slips add up to the amount whatever the rounding.
 */
function shareOf(
  order: OrderView,
  rows: readonly Row[],
  amount: number,
): number {
  const whole = order.lines.reduce(
    (sum, line) => sum + numberOf(line.qty) * numberOf(line.rate),
    0,
  );
  if (!whole || !amount) return 0;
  const before = order.lines.reduce(
    (sum, line) => sum + numberOf(line.receivedQty) * numberOf(line.rate),
    0,
  );
  const here = rows.reduce((sum, row) => {
    const line = order.lines.find(
      (one) => String(one.id) === text(row.purchaseOrderItemId),
    );
    return sum + numberOf(row.qty) * numberOf(line?.rate);
  }, 0);
  const upTo = (money: number) => roundTo((amount * money) / whole, places());
  return roundTo(upTo(before + here) - upTo(before), places());
}

const vatRow = (values: Row): Row => ({
  category: 'total',
  addDeductTax: 'add',
  ...values,
});

/** VAT of goods that come with no order: one rate, or an amount for each rate when the lines differ. */
function vatOfLines(rows: readonly Row[]): Row[] {
  const byRate = new Map<number, number>();
  for (const row of rows) {
    const rate = numberOf(row.vatPercent);
    byRate.set(
      rate,
      (byRate.get(rate) ?? 0) +
        roundTo(numberOf(row.qty) * numberOf(row.rate), places()),
    );
  }
  if (byRate.size === 1) {
    const [rate] = byRate.keys();
    return rate ? [vatRow({ chargeType: 'onNetTotal', rate })] : [];
  }
  return [...byRate]
    .filter(([rate]) => rate)
    .map(([rate, net]) =>
      vatRow({
        chargeType: 'actual',
        rate,
        taxAmount: roundTo((net * rate) / 100, places()),
      }),
    );
}

const wrap = (rows: readonly Row[]) => rows.map((values) => ({ values }));

function invoiceOf(
  slip: Row,
  rows: readonly Row[],
  order: OrderView | null,
): HiddenInvoice {
  const discount = order
    ? shareOf(order, rows, numberOf(order.head.discountAmount))
    : 0;
  return {
    type: 'purchaseInvoice',
    values: {
      supplier: slip.supplierId,
      postingDate: dateText(slip.postingDate),
      setPostingTime: true,
      // The invoice brings the goods in: left unsaid, an invoice of an order does not.
      updateStock: true,
      remarks: slip.remarks ?? null,
      ...(discount
        ? {
            applyDiscountOn: order?.head.applyDiscountOn,
            discountAmount: discount,
          }
        : {}),
    },
    lines: {
      items: wrap(
        rows.map((row) => {
          const line = order?.lines.find(
            (one) => String(one.id) === text(row.purchaseOrderItemId),
          );
          return {
            itemCode: row.itemId,
            qty: row.qty,
            rate: numberOf(row.rate),
            warehouse: row.warehouseId,
            ...(line
              ? {
                  purchaseOrderItem: line.id,
                  uom: line.uom,
                  conversionFactor: line.conversionFactor,
                  itemTaxTemplate: line.itemTaxTemplate ?? null,
                }
              : {}),
          };
        }),
      ),
      taxes: wrap(
        order
          ? order.taxes.map((tax) => ({
              chargeType: tax.chargeType,
              rowId: tax.rowId ?? null,
              accountHead: tax.accountHead,
              description: tax.description,
              category: tax.category,
              addDeductTax: tax.addDeductTax,
              includedInPrintRate: Boolean(tax.includedInPrintRate),
              rate: tax.rate,
              ...(tax.chargeType === 'actual'
                ? { taxAmount: shareOf(order, rows, numberOf(tax.taxAmount)) }
                : {}),
            }))
          : vatOfLines(rows),
      ),
    },
  };
}

/** Goods nobody is owed for: the core's plain stock entry. */
const entryOf = (slip: Row, rows: readonly Row[]): HiddenInvoice => ({
  type: 'stockEntry',
  values: {
    stockEntryType: 'stock-entry-type-receipt',
    postingDate: dateText(slip.postingDate),
    setPostingTime: true,
    // Left out it is midnight: before everything else of the day, so the value waits for the job that recounts.
    postingTime: timeNow(),
    remarks: slip.remarks ?? null,
  },
  lines: {
    items: wrap(
      rows.map((row) => ({
        itemCode: row.itemId,
        qty: row.qty,
        tWarehouse: row.warehouseId,
        // Without a price the core takes the one the goods have in stock, and refuses when there is none.
        ...(numberOf(row.rate) > 0 ? { basicRate: row.rate } : {}),
      })),
    ),
  },
});

const slipOf = (tx: DatabaseConnection, id: string): Promise<Row | undefined> =>
  tx.query
    .selectFrom(GOODS_RECEIPTS)
    .selectAll()
    .where('id', '=', id)
    .executeTakeFirst<Row>();

/**
 * No more than the order still waits for, with the allowance of Thiết lập mua hàng. The core refuses it too, but in the
 * words of the invoice behind the slip, which the person never sees.
 */
async function assertOrderWaits(
  tx: DatabaseConnection,
  order: OrderView,
  rows: readonly Row[],
): Promise<void> {
  const allowance = numberOf(
    (await readSettingsGroup(tx, 'buying')).overReceiptAllowance,
  );
  const taken = new Map<string, number>();
  for (const [index, row] of rows.entries()) {
    const id = text(row.purchaseOrderItemId);
    const line = order.lines.find((one) => String(one.id) === id);
    if (!id || !line) continue;
    const before = numberOf(line.receivedQty) + (taken.get(id) ?? 0);
    const most = numberOf(line.qty) * (1 + allowance / 100);
    if (before + numberOf(row.qty) > most + 1e-6)
      throw new DocumentError(
        'QUANTITY_EXCEEDED',
        `Line ${index + 1}: at most ${roundTo(Math.max(most - before, 0), 6)} remains on the order.`,
        cell(index, 'qty'),
      );
    taken.set(id, (taken.get(id) ?? 0) + numberOf(row.qty));
  }
}

/** Takes the place of the posting steps for the slip (`PostingService.useStepHandler`), in the transaction of the step. */
export const receiptStep =
  (deps: GoodsDeps): PostingStepHandler =>
  async (tx, step) => {
    const approving =
      step.to === 'approved' &&
      (step.transition === 'submit' || step.transition === 'approve');
    const cancelling = step.to === 'cancelled' && step.transition === 'cancel';
    if (!approving && !cancelling) return;
    const slip = await slipOf(tx, step.id);
    if (!slip) throw new Error(`Goods receipt ${step.id} is gone.`);
    const actor = { userId: step.actorId };
    const hiddenId = text(slip.hiddenId);

    if (cancelling) {
      if (hiddenId)
        await cancelHidden(
          tx,
          deps,
          actor,
          { hiddenType: String(slip.hiddenType), hiddenId },
          text(step.input.reason) ?? '',
        );
      return;
    }

    if (hiddenId)
      throw new Error(`Goods receipt ${step.id} already has its voucher.`);
    const rows = await tx.query
      .selectFrom(GOODS_RECEIPT_ITEMS)
      .selectAll()
      .where('documentId', '=', step.id)
      .orderBy('sort')
      .execute<Row>();
    const orderId = text(slip.purchaseOrderId);
    const order = orderId ? await readOrder(tx, orderId) : null;
    if (order) await assertOrderWaits(tx, order, rows);
    const hidden = await writeHidden(
      tx,
      deps,
      actor,
      text(slip.supplierId)
        ? invoiceOf(slip, rows, order)
        : entryOf(slip, rows),
    );
    const total =
      hidden.type === 'purchaseInvoice'
        ? await tx.query
            .selectFrom('purchaseInvoices')
            .select(['grandTotal as total'])
            .where('id', '=', hidden.id)
            .executeTakeFirst<Row>()
        : await tx.query
            .selectFrom('stockEntries')
            .select(['totalIncomingValue as total'])
            .where('id', '=', hidden.id)
            .executeTakeFirst<Row>();
    await tx.query
      .updateTable(GOODS_RECEIPTS)
      .set({
        hiddenType: hidden.type,
        hiddenId: hidden.id,
        totalAmount: numberOf(total?.total),
      })
      .where('id', '=', step.id)
      .execute();
  };
