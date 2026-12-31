import type { DatabaseConnection } from '@nocobase/db';

import { numberOf, roundTo } from '../../../accounting/posting-math.js';
import { flag, text } from '../../../accounting/records.js';
import type { DocumentRegistry } from '../../../documents/registry.js';
import type {
  DocumentCaller,
  DocumentService,
} from '../../../documents/service.js';
import { DocumentError } from '../../../documents/values.js';
import { IN_FORCE } from '../goods/hidden.js';
import {
  DTV_GOODS_ISSUE,
  DTV_GOODS_RECEIPT,
  GOODS_ISSUES,
  GOODS_RECEIPTS,
} from '../goods/types.js';

/**
 * What a paper the person sees still owes, and which debt the core's form of money in or out has to open on. The debt is the
 * core's: that of the invoice behind the slip (`goods/hidden.ts`).
 */
export const OWING_TYPES = [
  DTV_GOODS_ISSUE,
  DTV_GOODS_RECEIPT,
  'salesOrder',
  'purchaseOrder',
  'salesInvoice',
  'purchaseInvoice',
] as const;
export type OwingType = (typeof OWING_TYPES)[number];

export interface Owed {
  readonly side: 'collect' | 'pay';
  readonly party: string | null;
  /** The voucher behind the slip that still owes, the earliest first. */
  readonly invoice: string | null;
  /** Left out for a person who may not see the price. */
  readonly total?: number;
  readonly paid?: number;
  readonly owed?: number;
}

type Row = Record<string, unknown>;

const SIDES = {
  collect: {
    slip: DTV_GOODS_ISSUE,
    slips: GOODS_ISSUES,
    order: 'salesOrder',
    orders: 'salesOrders',
    orderId: 'salesOrderId',
    invoice: 'salesInvoice',
    invoices: 'salesInvoices',
    party: 'customer',
  },
  pay: {
    slip: DTV_GOODS_RECEIPT,
    slips: GOODS_RECEIPTS,
    order: 'purchaseOrder',
    orders: 'purchaseOrders',
    orderId: 'purchaseOrderId',
    invoice: 'purchaseInvoice',
    invoices: 'purchaseInvoices',
    party: 'supplier',
  },
} as const;

/** The invoices behind slips that are in force; a return is no sale. */
async function invoicesOf(
  { query }: DatabaseConnection,
  of: (typeof SIDES)[keyof typeof SIDES],
  ids: readonly string[],
): Promise<Row[]> {
  if (!ids.length) return [];
  const rows = await query
    .selectFrom(of.invoices)
    .select([
      'id',
      of.party,
      'status',
      'isReturn',
      'grandTotal',
      'outstandingAmount',
    ])
    .where('id', 'in', [...ids])
    .orderBy('postingDate')
    .orderBy('number')
    .execute<Row>();
  return rows.filter(
    (row) => IN_FORCE.includes(String(row.status)) && !flag(row.isReturn),
  );
}

export interface Money {
  readonly total: number;
  readonly paid: number;
  readonly owed: number;
}

/** What an order, or the slips alone, come to. What was paid ahead of the goods is the order's until a slip takes it off. */
function sumUp(order: Row | undefined, invoices: readonly Row[]): Money {
  let billed = 0;
  let due = 0;
  for (const row of invoices) {
    billed += numberOf(row.grandTotal);
    due += Math.max(numberOf(row.outstandingAmount), 0);
  }
  const total = order ? numberOf(order.grandTotal) : billed;
  const paid = billed - due + numberOf(order?.advancePaid);
  return {
    total: roundTo(total, 2),
    paid: roundTo(paid, 2),
    owed: roundTo(Math.max(total - paid, 0), 2),
  };
}

/** The same figures for many sales orders at once, by order: what a contract adds up. The rights are the caller's to ask. */
export async function salesOrdersMoney(
  connection: DatabaseConnection,
  ids: readonly string[],
): Promise<ReadonlyMap<string, Money>> {
  const of = SIDES.collect;
  const found = new Map<string, Money>();
  // PostgreSQL and SQLite both take so many values in one statement.
  for (let at = 0; at < ids.length; at += 500) {
    const part = ids.slice(at, at + 500);
    const orders = await connection.query
      .selectFrom(of.orders)
      .select(['id', 'grandTotal', 'advancePaid'])
      .where('id', 'in', part)
      .execute<Row>();
    const slips = await connection.query
      .selectFrom(of.slips)
      .select([of.orderId, 'hiddenId', 'hiddenType'])
      .where(of.orderId, 'in', part)
      .execute<Row>();
    const orderOf = new Map(
      slips.flatMap((slip) => {
        const invoice =
          slip.hiddenType === of.invoice ? text(slip.hiddenId) : null;
        return invoice ? [[invoice, String(slip[of.orderId])] as const] : [];
      }),
    );
    const invoices = await invoicesOf(connection, of, [...orderOf.keys()]);
    for (const order of orders)
      found.set(
        String(order.id),
        sumUp(
          order,
          invoices.filter((row) => orderOf.get(String(row.id)) === order.id),
        ),
      );
  }
  return found;
}

const missing = (): never => {
  throw new DocumentError('DOC_NOT_FOUND', 'The paper does not exist.');
};

export async function owedOf(
  connection: DatabaseConnection,
  documents: DocumentService,
  registry: DocumentRegistry,
  caller: DocumentCaller,
  asked: { readonly type: OwingType; readonly id: string },
): Promise<Owed> {
  const side = (
    ['salesOrder', 'salesInvoice', DTV_GOODS_ISSUE] as readonly string[]
  ).includes(asked.type)
    ? 'collect'
    : 'pay';
  const of = SIDES[side];
  const { query } = connection;
  const slipBy = (column: string) =>
    query
      .selectFrom(of.slips)
      .select(['id', 'hiddenId', 'hiddenType'])
      .where(column, '=', asked.id)
      .execute<Row>();

  // A voucher is read by the right on its slip; the debt of before the application has none, so it takes every slip.
  const slips = await slipBy(
    asked.type === of.order
      ? of.orderId
      : asked.type === of.invoice
        ? 'hiddenId'
        : 'id',
  );
  const shown = asked.type === of.invoice ? of.slip : asked.type;
  const id = asked.type === of.invoice ? text(slips[0]?.id) : asked.id;
  if (id) {
    if (!(await documents.viewable(caller, shown, [id])).has(id)) missing();
  } else {
    const type = registry.get(of.slip);
    if (!type || (await documents.roleScope(caller, type, 'view')) !== true)
      missing();
  }

  const ids =
    asked.type === of.invoice
      ? [asked.id]
      : slips
          .filter((slip) => slip.hiddenType === of.invoice)
          .flatMap((slip) => text(slip.hiddenId) ?? []);
  const invoices = await invoicesOf(connection, of, ids);
  if (asked.type === of.invoice && !invoices.length) missing();
  const order =
    asked.type === of.order
      ? await query
          .selectFrom(of.orders)
          .select([of.party, 'grandTotal', 'advancePaid'])
          .where('id', '=', asked.id)
          .executeTakeFirst<Row>()
      : undefined;

  const open = invoices.filter((row) => numberOf(row.outstandingAmount) > 0);
  return {
    side,
    party: text((order ?? invoices[0])?.[of.party]),
    invoice: text(open[0]?.id),
    ...((await documents.seesTotal(caller, shown))
      ? sumUp(order, invoices)
      : {}),
  };
}
