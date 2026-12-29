import type { DocumentRules } from '../../../documents/rules.js';
import type { PostingStepHandler } from '../../../accounting/posting.js';
import { numberOf } from '../../../accounting/posting-math.js';
import { dateText, text } from '../../../accounting/records.js';
import { readSettingsGroup } from '../../../settings/erp-settings.js';
import { timeNow } from '../../../stock/voucher-common.js';
import type { GoodsDeps, HiddenInvoice } from './hidden.js';
import {
  slipRules,
  slipStep,
  wrap,
  type Money,
  type Row,
  type Side,
} from './slip.js';
import { GOODS_RECEIPT_ITEMS, GOODS_RECEIPTS } from './types.js';

/** Phiếu nhập kho: goods of a purchase order, or of none. */
const RECEIPT: Side = {
  kind: 'purchase',
  slips: GOODS_RECEIPTS,
  slipItems: GOODS_RECEIPT_ITEMS,
  party: 'supplierId',
  orderId: 'purchaseOrderId',
  orderLineId: 'purchaseOrderItemId',
  orders: {
    type: 'purchaseOrder',
    table: 'purchaseOrders',
    items: 'purchaseOrderItems',
    taxes: 'purchaseOrderTaxes',
    taxDetails: 'purchaseOrderItemTaxDetails',
    party: 'supplier',
    moved: 'receivedQty',
  },
  allowance: async (tx) =>
    numberOf((await readSettingsGroup(tx, 'buying')).overReceiptAllowance),
  voucherOf: (slip, rows, money) =>
    text(slip.supplierId) ? invoiceOf(slip, rows, money) : entryOf(slip, rows),
};

const invoiceOf = (
  slip: Row,
  rows: readonly Row[],
  money: Money,
): HiddenInvoice => ({
  type: 'purchaseInvoice',
  values: {
    supplier: slip.supplierId,
    postingDate: dateText(slip.postingDate),
    setPostingTime: true,
    // The invoice brings the goods in: left unsaid, an invoice of an order does not.
    updateStock: true,
    remarks: slip.remarks ?? null,
    ...money.discount,
  },
  lines: {
    items: wrap(
      rows.map((row, index) => {
        const { orderLine, values } = money.lines[index];
        return {
          itemCode: row.itemId,
          qty: row.qty,
          rate: numberOf(row.rate),
          warehouse: row.warehouseId,
          ...(orderLine ? { purchaseOrderItem: orderLine.id } : {}),
          ...values,
        };
      }),
    ),
    taxes: wrap(money.taxes),
  },
});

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

export const receiptRules = (): DocumentRules => slipRules(RECEIPT);

export const receiptStep = (deps: GoodsDeps): PostingStepHandler =>
  slipStep(RECEIPT, deps);
