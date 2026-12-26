import type { DatabaseConnection } from '@nocobase/db';

import {
  bypassesOrderCheck,
  ledgerOutstanding,
} from '../accounting/credit-limit.js';
import { readCompany } from '../accounting/company.js';
import { numberOf, precisionOf, roundTo } from '../accounting/posting-math.js';
import { flag, text } from '../accounting/records.js';
import { today, type Row } from './shared.js';

/**
 * What the box "Vượt hạn mức nợ" of an order adds up (don-ban.html, "Hoá đơn còn nợ", "Đơn đã xác nhận, chưa lập hoá đơn", "Phiếu giao
 * chưa lập hoá đơn"): the same three parts as `customerOutstanding` (accounting/credit-limit.ts), each on its own, so the lines of the
 * box add up to the number the limit is checked against. Also the invoices past their day and the people who may still confirm.
 */
export interface CreditDetail {
  /** What the books say the customer owes: the invoices not paid, less what was paid ahead. */
  readonly ledger: number;
  /** The orders confirmed and not invoiced, each with its share not yet invoiced (the order being looked at is left out). */
  readonly orders: readonly { id: string; number: string; amount: number }[];
  /** The deliveries made from no order and not invoiced; none until the delivery notes of Bán hàng dot 2. */
  readonly deliveries: number;
  /** The invoices past their due day and still owing: how many, and how much in the company's money. */
  readonly overdue: { count: number; amount: number };
}

const OUTSTANDING = ['approved', 'active', 'paused', 'completed'];

export async function creditDetail(
  tx: DatabaseConnection,
  customer: string,
  exclude: string | undefined,
): Promise<CreditDetail> {
  const deliveredOnly = await bypassesOrderCheck(tx, customer);
  const rows = await tx.query
    .selectFrom('salesOrders')
    .select([
      'id',
      'number',
      'baseGrandTotal',
      'progressDelivered',
      'progressInvoiced',
    ])
    .where('customer', '=', customer)
    .where('status', 'in', OUTSTANDING)
    .where('progressInvoiced', '<', 100)
    .orderBy('transactionDate')
    .execute<Row>();
  const orders = rows
    .filter((row) => String(row.id) !== exclude)
    .map((row) => {
      const billed = numberOf(row.progressInvoiced);
      const share = deliveredOnly
        ? Math.max(numberOf(row.progressDelivered) - billed, 0)
        : 100 - billed;
      return {
        id: String(row.id),
        number: text(row.number) ?? '',
        amount: (numberOf(row.baseGrandTotal) * share) / 100,
      };
    })
    .filter((row) => row.amount > 0);

  const notes = await tx.query
    .selectFrom('deliveryNotes')
    .select(['baseGrandTotal', 'progressInvoiced', 'salesOrder', 'isReturn'])
    .where('customer', '=', customer)
    .where('status', 'in', OUTSTANDING)
    .where('progressInvoiced', '<', 100)
    .execute<Row>();
  const deliveries = notes
    .filter((row) => !flag(row.isReturn) && !text(row.salesOrder))
    .reduce(
      (sum, row) =>
        sum +
        (numberOf(row.baseGrandTotal) *
          (100 - numberOf(row.progressInvoiced))) /
          100,
      0,
    );

  const late = await tx.query
    .selectFrom('salesInvoices')
    .select(['grandTotal', 'baseGrandTotal', 'outstandingAmount'])
    .where('customer', '=', customer)
    .where('status', '=', 'approved')
    .where('outstandingAmount', '>', 0)
    .where('dueDate', '<', today())
    .execute<Row>();
  // Shares of orders leave fractions of a dong: rounded where the figures leave.
  const places = precisionOf((await readCompany(tx)).defaultCurrency);
  return {
    ledger: roundTo(await ledgerOutstanding(tx, customer), places),
    orders: orders.map((order) => ({
      ...order,
      amount: roundTo(order.amount, places),
    })),
    deliveries: roundTo(deliveries, places),
    overdue: {
      count: late.length,
      // What is owed is in the invoice's own currency: its share of the total gives it in the company's money.
      amount: roundTo(
        late.reduce(
          (sum, row) =>
            sum +
            (numberOf(row.grandTotal) > 0
              ? (numberOf(row.outstandingAmount) *
                  numberOf(row.baseGrandTotal)) /
                numberOf(row.grandTotal)
              : numberOf(row.outstandingAmount)),
          0,
        ),
        places,
      ),
    },
  };
}

/** The names of the people who hold the credit controller role, for the sentence "Người có vai trò … xác nhận được: …". */
export async function controllerNames(
  tx: DatabaseConnection,
  ids: readonly string[],
): Promise<string[]> {
  return (await controllers(tx, ids)).map((person) => person.name);
}

/** The same people with their ids, by name. */
export async function controllers(
  tx: DatabaseConnection,
  ids: readonly string[],
): Promise<{ id: string; name: string }[]> {
  if (!ids.length) return [];
  const rows = await tx.query
    .selectFrom('user')
    .select(['id', 'name', 'username'])
    .where('id', 'in', [...ids])
    .orderBy('name')
    .execute<Row>();
  return rows
    .map((row) => ({
      id: String(row.id),
      name: text(row.name) ?? text(row.username) ?? '',
    }))
    .filter((person) => person.name);
}
