import type { DatabaseConnection } from '@nocobase/db';
import type { Knex } from 'knex';

import { numberOf } from '../accounting/posting-math.js';
import { dateText, text } from '../accounting/records.js';
import { inChunks, type Visible } from './payables.js';
import type { Row } from './shared.js';

/**
 * What has been bought from a supplier (`nha-cung-cap.html`, tab "Hàng mua"): the last price of each item, its price of
 * each of the last six months, and whether another supplier sells it for less. Prices are before tax, in the company's
 * currency, for one of the unit the line was bought in. A receipt is a purchase; an invoice is one only for the lines no
 * receipt stands behind.
 */

export interface Purchase {
  readonly supplier: string;
  readonly item: string;
  readonly uom: string | null;
  readonly date: string;
  readonly qty: number;
  readonly price: number;
  readonly voucherType: 'purchaseReceipt' | 'purchaseInvoice';
  readonly voucherId: string;
  readonly number: string | null;
}

async function purchases(
  connection: DatabaseConnection,
  visible: Visible,
  input: {
    readonly supplier?: string;
    readonly items?: readonly string[];
    readonly since?: string;
  },
): Promise<Purchase[]> {
  const knex = await connection.client<Knex>();
  const out: Purchase[] = [];
  const read = async (
    type: Purchase['voucherType'],
    items: readonly string[] | null,
  ) => {
    const invoice = type === 'purchaseInvoice';
    const date = invoice
      ? 'coalesce(h.bill_date, h.posting_date)'
      : 'h.posting_date';
    const query = knex(
      `${invoice ? 'purchase_invoices' : 'purchase_receipts'} as h`,
    )
      .join(
        `${invoice ? 'purchase_invoice_items' : 'purchase_receipt_items'} as l`,
        'l.document_id',
        'h.id',
      )
      .where('l.qty', '>', 0)
      .select(
        'h.supplier',
        'l.item_code as item',
        'l.uom',
        'l.qty',
        'l.base_net_rate as price',
        'h.id as voucherId',
        'h.number',
        knex.raw(`${date} as day`),
      );
    if (invoice)
      void query
        .where('h.status', 'approved')
        .where('h.is_return', false)
        .where('h.is_opening', false)
        .whereNull('l.purchase_receipt_item');
    else void query.whereIn('h.status', ['approved', 'active', 'completed']);
    if (input.supplier) void query.where('h.supplier', input.supplier);
    if (items) void query.whereIn('l.item_code', items);
    if (input.since) void query.whereRaw(`${date} >= ?`, [input.since]);
    const own = visible[type];
    for (const row of (await query) as Row[]) {
      if (own !== true && !own.has(String(row.voucherId))) continue;
      const item = text(row.item);
      if (!item) continue;
      out.push({
        supplier: String(row.supplier),
        item,
        uom: text(row.uom),
        date: dateText(row.day) as string,
        qty: numberOf(row.qty),
        price: numberOf(row.price),
        voucherType: type,
        voucherId: String(row.voucherId),
        number: text(row.number),
      });
    }
  };
  for (const type of ['purchaseReceipt', 'purchaseInvoice'] as const)
    if (input.items)
      for (const part of inChunks(input.items)) await read(type, part);
    else await read(type, null);
  return out.sort(
    (a, b) =>
      a.date.localeCompare(b.date) ||
      String(a.number).localeCompare(String(b.number)),
  );
}

const keyOf = (purchase: Purchase): string =>
  `${purchase.item}|${purchase.uom ?? ''}`;

/** `YYYY-MM` of the six months that end with the month of `today`. */
export function lastMonths(today: string, count = 6): string[] {
  const [year, month] = today.split('-').map(Number) as [number, number];
  return Array.from({ length: count }, (_, at) =>
    new Date(Date.UTC(year, month - count + at, 1)).toISOString().slice(0, 7),
  );
}

export interface BoughtItem {
  readonly item: string;
  readonly name: string;
  readonly uom: string | null;
  readonly uomName: string | null;
  readonly lastDate: string;
  readonly lastPrice: number;
  readonly months: readonly {
    readonly month: string;
    readonly price: number | null;
  }[];
  /** Against the purchase before the last, in percent; null when there was none. */
  readonly change: number | null;
  readonly cheaper: {
    readonly supplier: string;
    readonly name: string;
    readonly price: number;
    readonly date: string;
  } | null;
}

export async function boughtItems(
  connection: DatabaseConnection,
  input: {
    readonly supplier: string;
    readonly today: string;
    readonly visible: Visible;
    readonly page: number;
    readonly pageSize: number;
    readonly search?: string | undefined;
  },
): Promise<{ total: number; items: BoughtItem[] }> {
  const own = await purchases(connection, input.visible, {
    supplier: input.supplier,
  });
  const grouped = new Map<string, Purchase[]>();
  for (const purchase of own) {
    const list = grouped.get(keyOf(purchase)) ?? [];
    list.push(purchase);
    grouped.set(keyOf(purchase), list);
  }
  const names = await itemNames(
    connection,
    own.map((purchase) => purchase.item),
  );
  const wanted = input.search?.trim().toLocaleLowerCase('vi');
  const all = [...grouped.values()]
    .filter(
      (list) =>
        !wanted ||
        (names.get(list[0].item) ?? '')
          .toLocaleLowerCase('vi')
          .includes(wanted),
    )
    .sort(
      (a, b) =>
        b[b.length - 1].date.localeCompare(a[a.length - 1].date) ||
        (names.get(a[0].item) ?? '').localeCompare(
          names.get(b[0].item) ?? '',
          'vi',
        ),
    );
  const page = all.slice(
    (input.page - 1) * input.pageSize,
    input.page * input.pageSize,
  );
  const months = lastMonths(input.today);
  const elsewhere = page.length
    ? await purchases(connection, input.visible, {
        items: page.map((list) => list[0].item),
        since: `${months[0]}-01`,
      })
    : [];
  // The last price of each other supplier, then the lowest of those.
  const latest = new Map<string, Purchase>();
  for (const purchase of elsewhere)
    if (purchase.supplier !== input.supplier)
      latest.set(`${keyOf(purchase)}|${purchase.supplier}`, purchase);
  const lowest = new Map<string, Purchase>();
  for (const purchase of latest.values()) {
    const so = lowest.get(keyOf(purchase));
    if (!so || purchase.price < so.price) lowest.set(keyOf(purchase), purchase);
  }
  const suppliers = await namesOf(
    connection,
    'suppliers',
    [...lowest.values()].map((purchase) => purchase.supplier),
  );
  const units = await namesOf(
    connection,
    'uoms',
    page.flatMap((list) => (list[0].uom ? [list[0].uom] : [])),
  );
  return {
    total: all.length,
    items: page.map((list) => {
      const last = list[list.length - 1];
      const before = list.length > 1 ? list[list.length - 2] : null;
      const other = lowest.get(keyOf(last));
      return {
        item: last.item,
        name: names.get(last.item) ?? last.item,
        uom: last.uom,
        uomName: last.uom ? (units.get(last.uom) ?? last.uom) : null,
        lastDate: last.date,
        lastPrice: last.price,
        months: months.map((month) => ({
          month,
          price:
            [...list].reverse().find((one) => one.date.startsWith(month))
              ?.price ?? null,
        })),
        change: before?.price
          ? Math.round(((last.price - before.price) / before.price) * 1000) / 10
          : null,
        cheaper:
          other && other.price < last.price
            ? {
                supplier: other.supplier,
                name: suppliers.get(other.supplier) ?? other.supplier,
                price: other.price,
                date: other.date,
              }
            : null,
      };
    }),
  };
}

/** Every purchase of one item from one supplier, newest first. */
export async function boughtHistory(
  connection: DatabaseConnection,
  input: {
    readonly supplier: string;
    readonly item: string;
    readonly visible: Visible;
  },
): Promise<Purchase[]> {
  return (
    await purchases(connection, input.visible, {
      supplier: input.supplier,
      items: [input.item],
    })
  ).reverse();
}

async function namesOf(
  connection: DatabaseConnection,
  collection: string,
  ids: readonly string[],
): Promise<Map<string, string>> {
  const out = new Map<string, string>();
  for (const part of inChunks([...new Set(ids)])) {
    const rows = await connection.query
      .selectFrom(collection)
      .select(['id', 'name'])
      .where('id', 'in', part)
      .execute<Row>();
    for (const row of rows) out.set(String(row.id), String(row.name));
  }
  return out;
}

const itemNames = (connection: DatabaseConnection, ids: readonly string[]) =>
  namesOf(connection, 'items', ids);
