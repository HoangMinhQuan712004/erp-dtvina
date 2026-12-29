import type { PostingStepHandler } from '../../../accounting/posting.js';
import { numberOf } from '../../../accounting/posting-math.js';
import { dateText, text } from '../../../accounting/records.js';
import type { DocumentRules } from '../../../documents/rules.js';
import { DocumentError } from '../../../documents/values.js';
import { readSettingsGroup } from '../../../settings/erp-settings.js';
import type { GoodsDeps, HiddenInvoice } from './hidden.js';
import {
  slipRules,
  slipStep,
  wrap,
  type Money,
  type Row,
  type Side,
} from './slip.js';
import { GOODS_ISSUE_ITEMS, GOODS_ISSUES } from './types.js';

/** Phiếu xuất kho: goods of a sales order, or sold with none. Whoever takes them owes for them. */
const ISSUE: Side = {
  kind: 'sales',
  slips: GOODS_ISSUES,
  slipItems: GOODS_ISSUE_ITEMS,
  party: 'customerId',
  orderId: 'salesOrderId',
  orderLineId: 'salesOrderItemId',
  orders: {
    type: 'salesOrder',
    table: 'salesOrders',
    items: 'salesOrderItems',
    taxes: 'salesOrderTaxes',
    taxDetails: 'salesOrderItemTaxDetails',
    party: 'customer',
    moved: 'deliveredQty',
  },
  allowance: async (tx) =>
    numberOf((await readSettingsGroup(tx, 'selling')).overDeliveryAllowance),
  voucherOf: (slip, rows, money) => invoiceOf(slip, rows, money),
  fill(values, before, order) {
    if (!text(values.customerId ?? before?.customerId))
      throw new DocumentError(
        'INVALID_VALUE',
        'Choose the customer.',
        'customerId',
      );
    if (order && !before)
      values.address ??= order.shippingAddress ?? order.customerAddress ?? null;
  },
};

const invoiceOf = (
  slip: Row,
  rows: readonly Row[],
  money: Money,
): HiddenInvoice => ({
  type: 'salesInvoice',
  values: {
    customer: slip.customerId,
    postingDate: dateText(slip.postingDate),
    setPostingTime: true,
    // The invoice takes the goods out: left unsaid, it does not.
    updateStock: true,
    // Money paid ahead for this order comes off by itself, then money paid ahead for none. What was paid for another order is
    // allocated to it, so it is not offered here.
    allocateAdvancesAutomatically: true,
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
          ...(orderLine ? { soDetail: orderLine.id } : {}),
          ...values,
        };
      }),
    ),
    taxes: wrap(money.taxes),
  },
});

export const issueRules = (): DocumentRules => slipRules(ISSUE);

export const issueStep = (deps: GoodsDeps): PostingStepHandler =>
  slipStep(ISSUE, deps);
