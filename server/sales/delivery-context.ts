import type { DatabaseConnection } from '@nocobase/db';
import type { Knex } from 'knex';

import { companyToday } from '../accounting/company-today.js';
import { numberOf } from '../accounting/posting-math.js';
import { dateText } from '../accounting/records.js';
import { readSettingsGroup } from '../settings/erp-settings.js';
import { entryContext, type ContextView } from '../stock/voucher-figures.js';

/** One row of a delivery note draft as the screen asks about it. `qty` is in the stock unit. */
export interface DeliveryContextLine {
  readonly itemCode: string;
  readonly warehouse?: string | null;
  readonly qty?: number | null;
  /** The sales order line the row delivers. */
  readonly soDetail?: string | null;
  /** The lot the row names, for its expiry. */
  readonly batchNo?: string | null;
}

export interface DeliveryContextView extends ContextView {
  /** What the order line still owes, in the unit of the order line (null for a row with no order line). */
  readonly remaining: number | null;
  /** The unit of the order line, for the same figure. */
  readonly remainingUom: string | null;
  /** The most the note may still take of that line (the over-delivery allowance counted); null: no limit for this person. */
  readonly deliverable: number | null;
  readonly hasSerialNo: boolean;
  readonly hasBatchNo: boolean;
  /** The expiry day (yyyy-mm-dd) of the lot the row names. */
  readonly batchExpiry: string | null;
}

/**
 * The figures behind a delivery note draft (docs/design/ban-hang-fields/dot-2-giao-hang.md, mục 13): per row what the warehouse holds, the
 * cost an issue is estimated at (the stock voucher's own answer, `provisional` when the ledger settles it at posting), the quantity short,
 * and what the order line still owes. One call per draft; the stock part is `entryContext`, not worked out again here.
 */
export async function deliveryContext(
  connection: DatabaseConnection,
  input: {
    readonly lines: readonly DeliveryContextLine[];
    readonly excludeId?: string | null;
  },
  /** Whoever holds the over-delivery role of the selling settings has no limit (`server/sales/delivery.ts`). */
  holdsRole?: (role: string) => Promise<boolean>,
): Promise<{ readonly lines: readonly DeliveryContextView[] }> {
  if (!input.lines.length) return { lines: [] };
  const knex = await connection.client<Knex>();
  const stock = await entryContext(connection, {
    lines: input.lines.map((line) => ({
      itemCode: line.itemCode,
      warehouse: line.warehouse ?? null,
      qty: line.qty ?? null,
    })),
    excludeId: null,
  });
  const details = [
    ...new Set(
      input.lines
        .map((line) => line.soDetail)
        .filter((id): id is string => !!id),
    ),
  ];
  const on = (value: unknown): boolean => value === true || value === 1;
  const owed = new Map<
    string,
    { remaining: number; deliverable: number; uom: string | null }
  >();
  if (details.length) {
    const rows: {
      id: string;
      qty: unknown;
      delivered_qty: unknown;
      uom: string | null;
    }[] = await knex('sales_order_items')
      .whereIn('id', details)
      .select('id', 'qty', 'delivered_qty', 'uom');
    const allowance = numberOf(
      (await readSettingsGroup(connection, 'selling')).overDeliveryAllowance,
    );
    // A unit counted in whole numbers takes no part of one: its limit is rounded down.
    const units = rows.flatMap((row) => (row.uom ? [row.uom] : []));
    const whole = new Set(
      units.length
        ? (
            await connection.query
              .selectFrom('uoms')
              .select(['id', 'wholeNumber'])
              .where('id', 'in', units)
              .execute<{ id: string; wholeNumber: unknown }>()
          )
            .filter((unit) => on(unit.wholeNumber))
            .map((unit) => String(unit.id))
        : [],
    );
    for (const row of rows) {
      const most = Math.max(
        numberOf(row.qty) * (1 + allowance / 100) - numberOf(row.delivered_qty),
        0,
      );
      owed.set(String(row.id), {
        remaining: Math.max(numberOf(row.qty) - numberOf(row.delivered_qty), 0),
        deliverable: whole.has(row.uom ?? '') ? Math.floor(most + 1e-6) : most,
        uom: row.uom ?? null,
      });
    }
  }
  const codes = [...new Set(input.lines.map((line) => line.itemCode))];
  const flagRows: {
    id: string;
    has_serial_no: unknown;
    has_batch_no: unknown;
    is_stock_item: unknown;
  }[] = await knex('items')
    .whereIn('id', codes)
    .select('id', 'has_serial_no', 'has_batch_no', 'is_stock_item');
  const flags = new Map(flagRows.map((row) => [String(row.id), row] as const));
  const lots = input.lines.filter((line) => line.batchNo);
  const expiry = new Map<string, string | null>();
  if (lots.length) {
    const rows: { item_code: string; name: string; expiry_date: unknown }[] =
      await knex('batches')
        .whereIn('item_code', [...new Set(lots.map((line) => line.itemCode))])
        .whereIn('name', [...new Set(lots.map((line) => String(line.batchNo)))])
        .select('item_code', 'name', 'expiry_date');
    for (const row of rows)
      expiry.set(
        `${row.item_code}|${row.name}`,
        row.expiry_date
          ? new Date(row.expiry_date as string).toISOString().slice(0, 10)
          : null,
      );
  }
  const role = String(
    (await readSettingsGroup(connection, 'selling')).overDeliveryRole ?? '',
  );
  const exempt = role && holdsRole ? await holdsRole(role) : false;
  return {
    lines: stock.lines.map((view, index) => {
      const detail = input.lines[index]?.soDetail;
      const left = detail ? owed.get(detail) : undefined;
      const line = input.lines[index];
      const flag = flags.get(view.itemCode);
      return {
        ...view,
        // A service on an older draft is kept in no warehouse: it is never said to be short (#277).
        ...(on(flag?.is_stock_item) ? {} : { warehouse: null }),
        remaining: left?.remaining ?? null,
        remainingUom: left?.uom ?? null,
        deliverable: exempt ? null : (left?.deliverable ?? null),
        hasSerialNo: on(flag?.has_serial_no),
        hasBatchNo: on(flag?.has_batch_no),
        batchExpiry: line?.batchNo
          ? (expiry.get(`${view.itemCode}|${line.batchNo}`) ?? null)
          : null,
      };
    }),
  };
}

/** A lot the line may take: what the warehouse holds of it, in the stock unit. No cost: the person who writes a note need not see it. */
export interface DeliveryLot {
  readonly batchNo: string;
  readonly expiryDate: string | null;
  readonly qty: number;
}

/**
 * The lots of an item with stock in a warehouse, the one that expires first on top. A lot past its expiry date is left out: the
 * confirmation of a note refuses it (the same rule as `suggestBatches`).
 */
export async function deliveryLots(
  connection: DatabaseConnection,
  item: string,
  warehouse: string,
): Promise<readonly DeliveryLot[]> {
  const knex = await connection.client<Knex>();
  const rows = (await knex('stock_batch_bins as s')
    .join('batches as b', function join() {
      this.on('b.item_code', 's.item_code').andOn('b.name', 's.batch_no');
    })
    .where({ 's.item_code': item, 's.warehouse': warehouse })
    .where('s.actual_qty', '>', 0)
    .where('b.active', true)
    .select('s.batch_no', 's.actual_qty', 'b.expiry_date')
    .limit(500)) as {
    batch_no: string;
    actual_qty: unknown;
    expiry_date: unknown;
  }[];
  const today = companyToday();
  return rows
    .map((row) => ({
      batchNo: String(row.batch_no),
      expiryDate: dateText(row.expiry_date) || null,
      qty: numberOf(row.actual_qty),
    }))
    .filter((lot) => !lot.expiryDate || lot.expiryDate >= today)
    .sort(
      (a, b) =>
        (a.expiryDate ?? '9999-12-31').localeCompare(
          b.expiryDate ?? '9999-12-31',
        ) || a.batchNo.localeCompare(b.batchNo),
    );
}
