/** The steps of the overview of Mua hàng (de-bai-tong-quan.md, "Mua hàng"): each is one list with one filter. */
import { numberOf } from '../accounting/posting-math.js';
import type { Condition, StepDef } from '../home-board/board.js';
import { weekEndOf } from './payables.js';
import { pendingReturn } from './receipt.js';

const open: Condition = {
  field: 'status',
  op: 'in',
  value: ['approved', 'active'],
};
const unconfirmed: Condition = {
  field: 'status',
  op: 'in',
  value: ['draft', 'returned'],
};
const notReturn: Condition = { field: 'isReturn', op: 'eq', value: false };
const under = (field: string): Condition => ({ field, op: 'lt', value: '100' });
const over = (field: string): Condition => ({ field, op: 'gt', value: '0' });

export function purchasingSteps(today: string): StepDef[] {
  const base = { party: 'supplier' as const, counted: true };
  return [
    {
      ...base,
      key: 'requests',
      type: 'materialRequest',
      features: ['materialRequests'],
      filter: [
        open,
        { field: 'purpose', op: 'in', value: ['purchase'] },
        under('progressOrdered'),
      ],
      due: 'scheduleDate',
      date: 'transactionDate',
      done: 'orderedQty',
      action: { key: 'view', to: '/purchasing/material-requests/{id}' },
      record: '/purchasing/material-requests/{id}',
    },
    {
      ...base,
      key: 'orders',
      type: 'purchaseOrder',
      features: ['purchaseOrdering'],
      filter: [open, under('progressReceived')],
      due: 'scheduleDate',
      date: 'transactionDate',
      done: 'receivedQty',
      action: {
        key: 'receive',
        to: '/purchasing/purchase-receipts/new?order={id}',
        needs: 'purchaseReceipt',
      },
      record: '/purchasing/purchase-orders/{id}',
      more: (_record, line) =>
        line
          ? {
              received: {
                done: numberOf(line.receivedQty),
                of: numberOf(line.qty),
              },
            }
          : {},
    },
    {
      ...base,
      key: 'receipts',
      type: 'purchaseReceipt',
      uses: ['purchaseInvoice'],
      features: [],
      filter: [open, notReturn, under('progressInvoiced')],
      date: 'postingDate',
      amount: 'grandTotal',
      action: {
        key: 'bill',
        to: '/purchasing/purchase-invoices/new?receipt={id}',
        needs: 'purchaseInvoice',
      },
      record: '/purchasing/purchase-receipts/{id}',
    },
    {
      ...base,
      key: 'invoices',
      type: 'purchaseInvoice',
      features: [],
      filter: [unconfirmed, notReturn],
      date: 'postingDate',
      amount: 'grandTotal',
      action: {
        key: 'confirm',
        to: '/purchasing/purchase-invoices/{id}',
        needs: 'purchaseInvoice:submit',
      },
      record: '/purchasing/purchase-invoices/{id}',
    },
    {
      ...base,
      key: 'pay',
      type: 'purchaseInvoice',
      uses: ['paymentEntry'],
      features: [],
      filter: [
        { field: 'status', op: 'in', value: ['approved'] },
        notReturn,
        over('outstandingAmount'),
        { field: 'dueDate', op: 'lte', value: weekEndOf(today) },
      ],
      due: 'dueDate',
      date: 'postingDate',
      amount: 'outstandingAmount',
      action: {
        key: 'pay',
        to: '/purchasing/payments/new?invoice={id}',
        needs: 'paymentEntry',
      },
      record: '/purchasing/purchase-invoices/{id}',
      more: (record) =>
        record.grandTotal === undefined
          ? {}
          : {
              total: numberOf(record.grandTotal),
              paid:
                numberOf(record.grandTotal) -
                numberOf(record.outstandingAmount),
            },
    },
    {
      ...base,
      key: 'prepaid',
      type: 'purchaseOrder',
      uses: ['paymentEntry'],
      features: ['purchaseOrdering'],
      counted: false,
      filter: [open, under('progressInvoiced'), over('advancePaid')],
      date: 'scheduleDate',
      amount: 'grandTotal',
      action: {
        key: 'payMore',
        to: '/purchasing/payments/new?order={id}',
        needs: 'paymentEntry',
      },
      record: '/purchasing/purchase-orders/{id}',
      more: (record) =>
        record.advancePaid === undefined
          ? {}
          : { paid: numberOf(record.advancePaid) },
    },
    {
      ...base,
      key: 'rejects',
      type: 'purchaseReceipt',
      features: [],
      filter: [
        open,
        notReturn,
        { field: 'returnPending', op: 'eq', value: true },
      ],
      date: 'postingDate',
      action: {
        key: 'giveBack',
        to: '/purchasing/purchase-receipts/{id}',
        needs: 'purchaseReceipt',
      },
      record: '/purchasing/purchase-receipts/{id}',
      pending: pendingReturn,
      more: (_record, line) =>
        typeof line?.rejectedReason === 'string'
          ? { note: line.rejectedReason }
          : {},
    },
  ];
}
