import type { DatabaseConnection } from '@nocobase/db';

import { creditLimitOf, customerOutstanding } from '../accounting/credit-limit.js';
import { numberOf, roundTo } from '../accounting/posting-math.js';
import { text } from '../accounting/records.js';
import { docKey } from '../documents/registry.js';
import { lastBaseRate } from '../purchasing/shared.js';
import { addDays, today, type Row } from './shared.js';

/**
 * The figures the screens of Bán hàng read from the server, so that no page counts what the server can (docs/design/ban-hang-mau.md,
 * "Điều phối chốt"). Each block is separate and is left out when it has nothing to say or its part is switched off.
 */

const CONFIRMED = ['approved', 'active', 'paused', 'completed', 'closed'];
const OPEN = ['approved', 'active'];
const WAITING = ['draft', 'returned', 'review'];
const EPSILON = 1e-9;

const monthStart = (day: string): string => `${day.slice(0, 7)}-01`;

/** `{ month, invoices, withoutOrder }`: the invoices of the month and how many of them were made with no order behind them. */
async function orderlessBlock(
  tx: DatabaseConnection,
  day: string,
  stock: boolean,
): Promise<{
  month: string;
  invoices: number;
  withoutOrder: number;
  /** Of the same invoices, those with no delivery note behind them (left out while Kho is off). */
  withoutDelivery?: number;
}> {
  const rows = await tx.query
    .selectFrom('salesInvoices')
    .select(['id'])
    .where('status', 'in', CONFIRMED)
    .where('postingDate', '>=', monthStart(day))
    .where('postingDate', '<=', day)
    .execute<Row>();
  if (!rows.length) return { month: day.slice(0, 7), invoices: 0, withoutOrder: 0 };
  const keys = rows.map((row) => docKey('salesInvoice', String(row.id)));
  const linked = new Set<string>();
  const delivered = new Set<string>();
  for (let at = 0; at < keys.length; at += 500) {
    const found = await tx.query
      .selectFrom('docLinks')
      .select(['targetKey', 'sourceKey'])
      .where('targetKey', 'in', keys.slice(at, at + 500))
      .where((eb) =>
        eb.or([
          eb('sourceKey', 'like', 'salesOrder:%'),
          eb('sourceKey', 'like', 'deliveryNote:%'),
        ]),
      )
      .execute<Row>();
    for (const row of found)
      (String(row.sourceKey).startsWith('deliveryNote:') ? delivered : linked).add(
        String(row.targetKey),
      );
  }
  return {
    month: day.slice(0, 7),
    invoices: rows.length,
    withoutOrder: rows.length - linked.size,
    ...(stock ? { withoutDelivery: rows.length - delivered.size } : {}),
  };
}

/** `{ days, count }`: approved quotations nobody ordered from, still in force, that run out within `days` days. */
async function quotesBlock(
  tx: DatabaseConnection,
  day: string,
  days: number,
): Promise<{ days: number; count: number }> {
  const rows = await tx.query
    .selectFrom('quotations')
    .select(['id'])
    .where('status', 'in', OPEN)
    .where('isLost', '=', false)
    .where('isExpired', '=', false)
    .where('isSuperseded', '=', false)
    .where('validTill', '>=', day)
    .where('validTill', '<=', addDays(day, days))
    .execute<Row>();
  let count = 0;
  for (const row of rows) {
    const taken = await tx.query
      .selectFrom('quotationItems')
      .select(['orderedQty'])
      .where('documentId', '=', String(row.id))
      .execute<Row>();
    if (!taken.some((line) => numberOf(line.orderedQty) > 0)) count += 1;
  }
  return { days, count };
}

/**
 * `{ lines }`: the lines of this month's quotations and orders whose rate is below what `validateSellingPrice` compares with, the last
 * purchase rate or, for an item kept in stock, the last valuation rate (selling_controller.py `validate_selling_price`:400).
 */
async function priceBlock(
  tx: DatabaseConnection,
  day: string,
): Promise<{ lines: number }> {
  let lines = 0;
  for (const [items, head] of [
    ['quotationItems', 'quotations'],
    ['salesOrderItems', 'salesOrders'],
  ] as const) {
    const rows = await tx.query
      .selectFrom(items)
      .innerJoin(head, `${head}.id`, `${items}.documentId`)
      .select([
        `${items}.itemCode as itemCode`,
        `${items}.baseRate as baseRate`,
        `${items}.conversionFactor as conversionFactor`,
      ])
      .where(`${head}.status`, 'not in', ['cancelled'])
      .where(`${head}.transactionDate`, '>=', monthStart(day))
      .where(`${head}.transactionDate`, '<=', day)
      .limit(5000)
      .execute<Row>();
    const cost = new Map<string, number>();
    for (const row of rows) {
      const code = String(row.itemCode);
      if (!cost.has(code)) {
        const last = (await lastBaseRate(tx, code)) ?? 0;
        const valuation = await tx.query
          .selectFrom('stockLedgerEntries')
          .select(['valuationRate'])
          .where('itemCode', '=', code)
          .where('valuationRate', '>', 0)
          .orderBy('postingDatetime', 'desc')
          .limit(1)
          .executeTakeFirst<Row>();
        cost.set(code, Math.max(last, numberOf(valuation?.valuationRate)));
      }
      const floor = (cost.get(String(row.itemCode)) ?? 0) * (numberOf(row.conversionFactor) || 1);
      if (floor > 0 && numberOf(row.baseRate) < roundTo(floor, 9) - EPSILON)
        lines += 1;
    }
  }
  // The delivery notes of the month: a line sold under what the goods cost (the valuation the ledger took them out at).
  const sent = await tx.query
    .selectFrom('deliveryNoteItems')
    .innerJoin('deliveryNotes', 'deliveryNotes.id', 'deliveryNoteItems.documentId')
    .select([
      'deliveryNoteItems.baseRate as baseRate',
      'deliveryNoteItems.incomingRate as incomingRate',
      'deliveryNoteItems.conversionFactor as conversionFactor',
    ])
    .where('deliveryNotes.status', 'in', CONFIRMED)
    .where('deliveryNotes.isReturn', '=', false)
    .where('deliveryNotes.postingDate', '>=', monthStart(day))
    .where('deliveryNotes.postingDate', '<=', day)
    .limit(5000)
    .execute<Row>();
  for (const row of sent) {
    const floor = numberOf(row.incomingRate) * (numberOf(row.conversionFactor) || 1);
    if (floor > 0 && numberOf(row.baseRate) < roundTo(floor, 9) - EPSILON) lines += 1;
  }
  return { lines };
}

/**
 * `{ customers, withLimit, ordersWaiting }`: the active customers, those that have a credit limit (their own, their group's or the
 * company's), and the orders not confirmed yet whose confirmation the customer's limit would refuse.
 */
async function creditBlock(
  tx: DatabaseConnection,
): Promise<{ customers: number; withLimit: number; ordersWaiting: number }> {
  const customers = await tx.query
    .selectFrom('customers')
    .select(['id'])
    .where('active', '=', true)
    .execute<Row>();
  let withLimit = 0;
  const limits = new Map<string, number>();
  for (const row of customers) {
    const limit = await creditLimitOf(tx, String(row.id));
    limits.set(String(row.id), limit);
    if (limit > 0) withLimit += 1;
  }
  const waiting = await tx.query
    .selectFrom('salesOrders')
    .select(['id', 'customer', 'baseGrandTotal'])
    .where('status', 'in', WAITING)
    .orderBy('createdAt', 'desc')
    .limit(200)
    .execute<Row>();
  let ordersWaiting = 0;
  const owed = new Map<string, number>();
  for (const order of waiting) {
    const customer = text(order.customer);
    const limit = customer ? (limits.get(customer) ?? 0) : 0;
    if (!customer || !(limit > 0)) continue;
    if (!owed.has(customer))
      owed.set(customer, await customerOutstanding(tx, customer));
    if ((owed.get(customer) ?? 0) + numberOf(order.baseGrandTotal) > limit)
      ordersWaiting += 1;
  }
  return { customers: customers.length, withLimit, ordersWaiting };
}

export interface SettingsFigures {
  readonly orderless?: Awaited<ReturnType<typeof orderlessBlock>>;
  readonly quotes?: Awaited<ReturnType<typeof quotesBlock>>;
  readonly price?: Awaited<ReturnType<typeof priceBlock>>;
  readonly credit?: Awaited<ReturnType<typeof creditBlock>>;
}

/** `GET /api/sales/settingsFigures`: a block that fails to count is left out and never stops the others. */
export async function settingsFigures(
  tx: DatabaseConnection,
  off: { readonly quotes: boolean; readonly ordering: boolean; readonly stock?: boolean },
  day: string = today(),
): Promise<SettingsFigures> {
  const result: { -readonly [K in keyof SettingsFigures]: SettingsFigures[K] } = {};
  const attempt = async <T>(run: () => Promise<T>): Promise<T | undefined> => {
    try {
      return await run();
    } catch {
      return undefined;
    }
  };
  const orderless = await attempt(() => orderlessBlock(tx, day, !off.stock));
  if (orderless) result.orderless = orderless;
  if (!off.quotes) {
    const quotes = await attempt(() => quotesBlock(tx, day, 3));
    if (quotes) result.quotes = quotes;
  }
  const price = await attempt(() => priceBlock(tx, day));
  if (price) result.price = price;
  const credit = await attempt(() => creditBlock(tx));
  if (credit) result.credit = credit;
  return result;
}
