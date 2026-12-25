/** The steps of the overview of Bán hàng (de-bai-tong-quan.md, "Bán hàng"): each is one list with one filter. */
import { numberOf } from '../accounting/posting-math.js';
import type { Condition, StepDef } from '../home-board/board.js';
import { weekEndOf } from '../purchasing/payables.js';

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
const yes = (field: string): Condition => ({ field, op: 'eq', value: true });
const no = (field: string): Condition => ({ field, op: 'eq', value: false });
const under = (field: string): Condition => ({ field, op: 'lt', value: '100' });
const over = (field: string): Condition => ({ field, op: 'gt', value: '0' });

export function salesSteps(today: string): StepDef[] {
  const base = { party: 'customer' as const, counted: true };
  const returned = {
    ...base,
    key: 'returns',
    features: [],
    filter: [unconfirmed, yes('isReturn')],
    date: 'postingDate',
    list: '/sales/returns?tab=draft',
  };
  return [
    {
      ...base,
      key: 'quotations',
      type: 'quotation',
      features: ['salesQuotes'],
      filter: [
        open,
        no('isLost'),
        no('isExpired'),
        no('isSuperseded'),
        { field: 'validTill', op: 'gte', value: today },
      ],
      date: 'validTill',
      amount: 'grandTotal',
      action: {
        key: 'order',
        to: '/sales/orders/new?quotation={id}',
        needs: 'salesOrder',
      },
      record: '/sales/quotations/{id}',
    },
    {
      ...base,
      key: 'orders',
      type: 'salesOrder',
      features: ['salesOrdering', 'stock'],
      filter: [open, no('skipDeliveryNote'), under('progressDelivered')],
      due: 'deliveryDate',
      date: 'transactionDate',
      done: 'deliveredQty',
      action: {
        key: 'deliver',
        to: '/sales/delivery-notes/new?source=salesOrder:{id}',
        needs: 'deliveryNote',
      },
      record: '/sales/orders/{id}',
      more: (_record, line) =>
        line
          ? {
              received: {
                done: numberOf(line.deliveredQty),
                of: numberOf(line.qty),
              },
            }
          : {},
    },
    {
      ...base,
      key: 'deliveries',
      type: 'deliveryNote',
      uses: ['salesInvoice'],
      features: ['stock'],
      filter: [open, no('isReturn'), under('progressInvoiced')],
      date: 'postingDate',
      amount: 'grandTotal',
      action: {
        key: 'invoice',
        to: '/sales/sales-invoices/new?source=deliveryNote:{id}',
        needs: 'salesInvoice',
      },
      record: '/sales/delivery-notes/{id}',
    },
    {
      ...base,
      key: 'invoices',
      type: 'salesInvoice',
      features: [],
      filter: [unconfirmed, no('isReturn')],
      date: 'postingDate',
      amount: 'grandTotal',
      action: {
        key: 'confirm',
        to: '/sales/sales-invoices/{id}',
        needs: 'salesInvoice:submit',
      },
      record: '/sales/sales-invoices/{id}',
    },
    {
      ...base,
      key: 'collect',
      type: 'salesInvoice',
      uses: ['paymentEntry'],
      features: [],
      filter: [
        { field: 'status', op: 'in', value: ['approved'] },
        no('isReturn'),
        over('outstandingAmount'),
        { field: 'dueDate', op: 'lte', value: weekEndOf(today) },
      ],
      due: 'dueDate',
      date: 'postingDate',
      amount: 'outstandingAmount',
      action: {
        key: 'collect',
        to: '/sales/receipts/new?invoice={id}',
        needs: 'paymentEntry',
      },
      record: '/sales/sales-invoices/{id}',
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
      key: 'deposits',
      type: 'salesOrder',
      uses: ['paymentEntry'],
      features: ['salesOrdering'],
      counted: false,
      filter: [open, under('progressInvoiced'), over('advancePaid')],
      date: 'deliveryDate',
      amount: 'grandTotal',
      action: {
        key: 'takeDeposit',
        to: '/sales/receipts/new?order={id}',
        needs: 'paymentEntry',
      },
      record: '/sales/orders/{id}',
      more: (record) =>
        record.advancePaid === undefined
          ? {}
          : { paid: numberOf(record.advancePaid) },
    },
    {
      ...returned,
      type: 'deliveryNote',
      features: ['stock'],
      action: { key: 'open', to: '/sales/delivery-notes/{id}' },
      record: '/sales/delivery-notes/{id}',
    },
    {
      ...returned,
      type: 'salesInvoice',
      amount: 'grandTotal',
      action: { key: 'open', to: '/sales/sales-invoices/{id}' },
      record: '/sales/sales-invoices/{id}',
    },
    {
      ...base,
      key: 'refunds',
      type: 'salesInvoice',
      uses: ['paymentEntry'],
      features: [],
      filter: [
        { field: 'status', op: 'in', value: ['approved'] },
        yes('isReturn'),
        { field: 'outstandingAmount', op: 'lt', value: '0' },
      ],
      date: 'postingDate',
      amount: 'outstandingAmount',
      list: '/sales/returns?tab=owed',
      action: {
        key: 'refund',
        to: '/sales/sales-invoices/{id}',
        needs: 'paymentEntry',
      },
      record: '/sales/sales-invoices/{id}',
    },
  ];
}
