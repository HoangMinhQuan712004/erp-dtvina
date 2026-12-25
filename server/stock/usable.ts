import type { DatabaseConnection } from '@nocobase/db';
import type { Knex } from 'knex';

import { numberOf, roundTo } from '../accounting/posting-math.js';
import { dateText, text } from '../accounting/records.js';
import { ORDERED_STATES, PENDING_STATES } from '../purchasing/request-links.js';
import type { Row } from '../purchasing/shared.js';

/**
 * "Còn dùng được" (storage/ui-workflow/qt-bo-o/de-bai-noi-phan-he.md, part C), the ONE place that counts it: on hand, plus what is
 * coming (orders, billed goods, transfers) and being made, less what confirmed sales orders are owed and confirmed work orders still
 * have to take; per item and warehouse, in stock units. The sales order, the work order, the request from a sales order and the
 * nightly reorder all read it. Formulas as ERPNext `bin.py` (`projected_qty`), `stock_balance.py` and `get_reserved_qty_for_production`:
 * an order or a work order on hold is neither owed nor coming from the workshop. It carries no money.
 */

export type PartKind =
  | 'onHand'
  | 'purchase'
  | 'billed'
  | 'transit'
  | 'requested'
  | 'making'
  | 'promised'
  | 'reserved';

export type PartDocumentType =
  | 'purchaseOrder'
  | 'purchaseInvoice'
  | 'stockEntry'
  | 'materialRequest'
  | 'workOrder'
  | 'salesOrder';

export interface UsablePart {
  readonly kind: PartKind;
  readonly item: string;
  readonly warehouse: string | null;
  /** Stock units. Above nothing for every kind; `requested` is below nothing for a request to issue. */
  readonly qty: number;
  /** Coming: the day it is due. Owed: the day it is wanted. */
  readonly date: string | null;
  readonly documentType: PartDocumentType | null;
  readonly documentId: string | null;
  readonly number: string | null;
  /** Who: the supplier of an order, the customer of a sales order. */
  readonly partner: string | null;
  /** What the work order makes. */
  readonly subject: string | null;
}

export interface UsableFigures {
  readonly onHand: number;
  /** Bought, billed or on the way between warehouses, due in time. */
  readonly incoming: number;
  /** Coming out of the workshop in time. */
  readonly making: number;
  readonly promised: number;
  readonly reserved: number;
  /** Asked for and not ordered yet; not counted in `usable`. */
  readonly requested: number;
  /** May be below nothing: more is owed than is held and coming. */
  readonly usable: number;
  /** Coming or being made after `needBy`, so not counted; `lateDate` is the first of those days. */
  readonly late: number;
  readonly lateDate: string | null;
}

const DEMAND: ReadonlySet<PartKind> = new Set(['promised', 'reserved']);
const SUPPLY: ReadonlySet<PartKind> = new Set([
  'purchase',
  'billed',
  'transit',
  'making',
]);
export const isSupply = (kind: PartKind): boolean => SUPPLY.has(kind);

/** The statuses in which a sales order is owed and a work order makes and takes (ERPNext: submitted, not On Hold, not Closed). */
const OWED_ORDERS = ['approved', 'active'];
const RUNNING_WORK = ['approved', 'active'];

const atLeastZero = (sql: string) =>
  `case when ${sql} > 0 then ${sql} else 0 end`;

export type ItemFilter = readonly string[] | ((knex: Knex) => Knex.QueryBuilder);

/**
 * Every part of the figure for `items` (ids, or a subquery of ids), all warehouses. One statement a source, whatever the number of
 * items; the caller picks the warehouse, the day and what to leave out with {@link partsFor}.
 */
export async function usableParts(
  tx: DatabaseConnection,
  items: ItemFilter,
): Promise<UsablePart[]> {
  if (Array.isArray(items) && !items.length) return [];
  const knex = await tx.client<Knex>();
  const wanted = (): readonly string[] | Knex.QueryBuilder =>
    typeof items === 'function' ? items(knex) : [...items];
  const inItems = (query: Knex.QueryBuilder, column: string) =>
    query.whereIn(column, wanted() as readonly string[]);

  const out: UsablePart[] = [];
  const read = async (
    kind: PartKind,
    type: PartDocumentType | null,
    query: Knex.QueryBuilder,
  ) => {
    const rows = (await query) as Row[];
    for (const row of rows) {
      const qty = roundTo(numberOf(row.qty), 9);
      if (!qty) continue;
      out.push({
        kind,
        item: String(row.item),
        warehouse: text(row.warehouse),
        qty,
        date: dateText(row.date),
        documentType: type,
        documentId: text(row.document),
        number: text(row.number),
        partner: text(row.partner),
        subject: text(row.subject),
      });
    }
  };
  const doc = (alias: string) => [
    `${alias}.id as document`,
    `${alias}.number as number`,
  ];

  await read(
    'onHand',
    null,
    inItems(knex('stock_bins'), 'item_code').select(
      'item_code as item',
      'warehouse',
      'actual_qty as qty',
    ),
  );

  // A closed order keeps what it ordered against its request, but nothing more is coming for it.
  await read(
    'purchase',
    'purchaseOrder',
    inItems(
      knex('purchase_order_items as i').join(
        'purchase_orders as o',
        'o.id',
        'i.document_id',
      ),
      'i.item_code',
    )
      .whereIn(
        'o.status',
        ORDERED_STATES.filter((state) => state !== 'closed'),
      )
      // Only what is still open, so that finished lines of the past are never read.
      .whereRaw('i.qty > coalesce(i.received_qty, 0)')
      .select(
        'i.item_code as item',
        'i.warehouse as warehouse',
        'o.supplier_name as partner',
        knex.raw('coalesce(i.schedule_date, o.schedule_date) as date'),
        knex.raw(
          `${atLeastZero('(i.qty - coalesce(i.received_qty, 0)) * coalesce(i.conversion_factor, 1)')} as qty`,
        ),
        ...doc('o'),
      ),
  );

  await read(
    'billed',
    'purchaseInvoice',
    inItems(
      knex('purchase_invoice_items as i').join(
        'purchase_invoices as inv',
        'inv.id',
        'i.document_id',
      ),
      'i.item_code',
    )
      .where('i.awaiting_qty', '>', 0)
      .whereNull('i.purchase_order_item')
      .whereIn('inv.status', ['approved', 'active', 'completed'])
      .select(
        'i.item_code as item',
        'inv.supplier_name as partner',
        knex.raw('coalesce(i.warehouse, inv.set_warehouse) as warehouse'),
        knex.raw('i.awaiting_qty * coalesce(i.conversion_factor, 1) as qty'),
        ...doc('inv'),
      ),
  );

  await read(
    'transit',
    'stockEntry',
    inItems(
      knex('stock_entry_items as i').join(
        'stock_entries as e',
        'e.id',
        'i.document_id',
      ),
      'i.item_code',
    )
      .where('e.status', 'approved')
      .where('e.add_to_transit', true)
      .whereRaw('i.qty > coalesce(i.transferred_qty, 0)')
      .whereIn('e.transit_status', ['inTransit', 'partlyReceived'])
      .select(
        'i.item_code as item',
        'e.to_warehouse as warehouse',
        knex.raw(
          `${atLeastZero('(i.qty - coalesce(i.transferred_qty, 0)) * coalesce(i.conversion_factor, 1)')} as qty`,
        ),
        ...doc('e'),
      ),
  );

  await read(
    'requested',
    'materialRequest',
    inItems(
      knex('material_request_items as i').join(
        'material_requests as r',
        'r.id',
        'i.document_id',
      ),
      'i.item_code',
    )
      .whereRaw('i.stock_qty > coalesce(i.ordered_qty, 0)')
      .where((open) => {
        open
          .whereIn('r.status', [
            'approved',
            'active',
            'paused',
            'completed',
            'review',
          ])
          // A request the night made that could not be sent on still counts, or the next night asks again.
          .orWhere((own) => {
            own
              .whereIn('r.status', PENDING_STATES)
              .where('r.auto_reorder', true);
          });
      })
      .select(
        'i.item_code as item',
        'i.warehouse as warehouse',
        'i.schedule_date as date',
        knex.raw(
          `(case when r.purpose = 'issue' then -1 else 1 end) * ${atLeastZero('(i.stock_qty - coalesce(i.ordered_qty, 0))')} as qty`,
        ),
        ...doc('r'),
      ),
  );

  await read(
    'making',
    'workOrder',
    inItems(knex('work_orders as w'), 'w.item_id')
      .whereIn('w.status', RUNNING_WORK)
      // An order with rows of finished goods is read from them, below: never from both.
      .whereNotExists((rows) => {
        rows
          .from('work_order_products as p')
          .select('p.id')
          .whereRaw('p.document_id = w.id');
      })
      .whereRaw(
        'w.qty > coalesce(w.produced_qty, 0) + coalesce(w.process_loss_qty, 0)',
      )
      .select(
        'w.item_id as item',
        'w.fg_warehouse_id as warehouse',
        'w.expected_end_date as date',
        'w.item_name as subject',
        knex.raw(
          `${atLeastZero('w.qty - coalesce(w.produced_qty, 0) - coalesce(w.process_loss_qty, 0)')} as qty`,
        ),
        ...doc('w'),
      ),
  );

  const goodLeft =
    'g.qty - coalesce(g.produced_qty, 0) - coalesce(g.process_loss_qty, 0)';
  await read(
    'making',
    'workOrder',
    inItems(
      knex('work_order_products as g').join(
        'work_orders as w',
        'w.id',
        'g.document_id',
      ),
      'g.item_id',
    )
      .whereIn('w.status', RUNNING_WORK)
      .whereRaw(`${goodLeft} > 0`)
      .select(
        'g.item_id as item',
        knex.raw('coalesce(g.fg_warehouse_id, w.fg_warehouse_id) as warehouse'),
        'w.expected_end_date as date',
        'g.item_name as subject',
        knex.raw(`${atLeastZero(goodLeft)} as qty`),
        ...doc('w'),
      ),
  );

  await read(
    'promised',
    'salesOrder',
    inItems(
      knex('sales_order_items as i').join(
        'sales_orders as o',
        'o.id',
        'i.document_id',
      ),
      'i.item_code',
    )
      .whereIn('o.status', OWED_ORDERS)
      .whereRaw('i.qty > coalesce(i.delivered_qty, 0)')
      .select(
        'i.item_code as item',
        'i.warehouse as warehouse',
        'o.customer_name as partner',
        knex.raw('coalesce(i.delivery_date, o.delivery_date) as date'),
        knex.raw(
          `${atLeastZero('(i.qty - coalesce(i.delivered_qty, 0)) * coalesce(i.conversion_factor, 1)')} as qty`,
        ),
        ...doc('o'),
      ),
  );

  const left =
    'i.required_stock_qty - (case when w.skip_transfer then coalesce(i.consumed_qty, 0) else coalesce(i.transferred_qty, 0) end)';
  await read(
    'reserved',
    'workOrder',
    inItems(
      knex('work_order_items as i').join(
        'work_orders as w',
        'w.id',
        'i.document_id',
      ),
      'i.item_id',
    )
      .whereIn('w.status', RUNNING_WORK)
      .whereRaw(`${left} > 0`)
      .where((made) => {
        made
          .whereNull('i.include_item_in_manufacturing')
          .orWhere('i.include_item_in_manufacturing', true);
      })
      .select(
        'i.item_id as item',
        'w.item_name as subject',
        knex.raw(
          'coalesce(i.source_warehouse_id, w.source_warehouse_id) as warehouse',
        ),
        knex.raw(
          'coalesce(w.planned_start_date, w.expected_end_date) as date',
        ),
        knex.raw(`${atLeastZero(`(${left})`)} as qty`),
        ...doc('w'),
      ),
  );
  return out;
}

export interface PartsOf {
  readonly item: string;
  /** `null`: every warehouse together. */
  readonly warehouse: string | null;
  /** Documents whose own claims and output are left out: the one being looked at. */
  readonly exclude?: ReadonlySet<string>;
}

/**
 * The parts that count for one item in one warehouse (or in all). Something owed with no warehouse named counts in every one. A
 * transfer on its way is already on hand in the transit warehouse, so it counts only for the warehouse it is bound for.
 */
export function partsFor(
  parts: readonly UsablePart[],
  { item, warehouse, exclude }: PartsOf,
): UsablePart[] {
  return parts.filter(
    (part) =>
      part.item === item &&
      !(part.documentId && exclude?.has(part.documentId)) &&
      (warehouse
        ? part.warehouse === warehouse ||
          (!part.warehouse && DEMAND.has(part.kind))
        : part.kind !== 'transit'),
  );
}

/** The figures of parts already picked by {@link partsFor}. What is due after `needBy` does not count as enough. */
export function figuresOf(
  parts: readonly UsablePart[],
  needBy: string | null = null,
): UsableFigures {
  const sum = { onHand: 0, incoming: 0, making: 0, promised: 0, reserved: 0 };
  let requested = 0;
  let late = 0;
  let lateDate: string | null = null;
  for (const part of parts) {
    if (SUPPLY.has(part.kind) && needBy && part.date && part.date > needBy) {
      late += part.qty;
      if (!lateDate || part.date < lateDate) lateDate = part.date;
      continue;
    }
    if (part.kind === 'onHand') sum.onHand += part.qty;
    else if (part.kind === 'making') sum.making += part.qty;
    else if (SUPPLY.has(part.kind)) sum.incoming += part.qty;
    else if (part.kind === 'promised') sum.promised += part.qty;
    else if (part.kind === 'reserved') sum.reserved += part.qty;
    else requested += part.qty;
  }
  const round = (value: number) => roundTo(value, 9);
  return {
    onHand: round(sum.onHand),
    incoming: round(sum.incoming),
    making: round(sum.making),
    promised: round(sum.promised),
    reserved: round(sum.reserved),
    requested: round(requested),
    usable: round(
      sum.onHand + sum.incoming + sum.making - sum.promised - sum.reserved,
    ),
    late: round(late),
    lateDate,
  };
}
