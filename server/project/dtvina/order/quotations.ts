import type { DatabaseConnection } from '@nocobase/db';

import { numberOf, roundTo } from '../../../accounting/posting-math.js';
import { dateText, text } from '../../../accounting/records.js';

type Row = Record<string, unknown>;

export interface OpenQuotation {
  readonly id: string;
  readonly number: string | null;
  readonly customerName: string | null;
  readonly date: string | null;
  readonly validTill: string | null;
  readonly total?: number;
  /** Its lines with something no order has taken yet. */
  readonly left: readonly string[];
  /** The orders that took from it. */
  readonly orders: readonly {
    readonly type: 'salesOrder';
    readonly id: string | null;
    readonly number: string | null;
  }[];
}

/** The newest; a form is no place to look through hundreds. */
const LIMIT = 50;

/**
 * The quotations of a customer an order can be made from, or was: with what is left of each. An order not confirmed counts too, as
 * it does when the core makes the lines of an order. `except`: the order being written, whose own lines the form knows better.
 */
export async function openQuotations(
  tx: DatabaseConnection,
  customerId: string,
  except: string | null,
): Promise<OpenQuotation[]> {
  const heads = await tx.query
    .selectFrom('quotations')
    .select([
      'id',
      'number',
      'customerName',
      'transactionDate',
      'validTill',
      'grandTotal',
      'isLost',
      'isSuperseded',
    ])
    .where('customer', '=', customerId)
    .where('status', 'in', ['approved', 'active', 'completed'])
    .orderBy('transactionDate', 'desc')
    .limit(LIMIT)
    .execute<Row>();
  const open = heads.filter((row) => !row.isLost && !row.isSuperseded);
  if (!open.length) return [];
  const lines = await tx.query
    .selectFrom('quotationItems')
    .select(['id', 'documentId', 'qty'])
    .where(
      'documentId',
      'in',
      open.map((row) => String(row.id)),
    )
    .orderBy('sort')
    .execute<Row>();
  const taken = lines.length
    ? await tx.query
        .selectFrom('salesOrderItems as l')
        .innerJoin('salesOrders as o', 'o.id', 'l.documentId')
        .select(['l.quotationItem', 'l.qty', 'o.id', 'o.number'])
        .where(
          'l.quotationItem',
          'in',
          lines.map((line) => String(line.id)),
        )
        .where('o.status', '!=', 'cancelled')
        .execute<Row>()
    : [];
  return open.map((row): OpenQuotation => {
    const own = lines.filter((line) => line.documentId === row.id);
    const ids = new Set(own.map((line) => String(line.id)));
    const orders = taken.filter(
      (one) => ids.has(String(one.quotationItem)) && one.id !== except,
    );
    return {
      id: String(row.id),
      number: text(row.number),
      customerName: text(row.customerName),
      date: dateText(row.transactionDate),
      validTill: dateText(row.validTill),
      total: numberOf(row.grandTotal),
      left: own
        .filter((line) => {
          const used = orders
            .filter((one) => one.quotationItem === line.id)
            .reduce((sum, one) => sum + numberOf(one.qty), 0);
          return roundTo(numberOf(line.qty) - used, 6) > 0;
        })
        .map((line) => String(line.id)),
      orders: [
        ...new Map(
          orders.map((one) => [
            String(one.id),
            {
              type: 'salesOrder' as const,
              id: String(one.id),
              number: text(one.number),
            },
          ]),
        ).values(),
      ],
    };
  });
}
