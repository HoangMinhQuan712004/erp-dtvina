/* eslint-disable @typescript-eslint/no-unsafe-assignment, @typescript-eslint/no-unsafe-member-access, @typescript-eslint/no-base-to-string --
   Raw knex rows, narrowed where they are read (as in `panels.ts`). */
import type { DatabaseConnection } from '@nocobase/db';
import type { Knex } from 'knex';

import { numberOf, roundTo } from '../accounting/posting-math.js';
import { dateText } from '../accounting/records.js';
import { upWhole, wholeUnitsOf } from '../catalogs/uom.js';
import { projectedOf, projectedParts } from '../purchasing/projected.js';
import { draftAskRows } from '../purchasing/request-drafts.js';
import { reorderNeed } from '../purchasing/reorder-need.js';
import type { ItemPanel } from './panels.js';

/**
 * What the item's "Tổng quan" shows (owner, 2026-12-22; mock mau-xem-mat-hang), over the figures of the panel: one card a
 * warehouse that holds the item or watches it, and the ten latest movements.
 */

const RECENT = 10;
/** A lot expiring within this many days is said on its warehouse's card. */
const SOON_DAYS = 30;

export interface OverviewWarehouse {
  readonly warehouse: string;
  readonly warehouseName: string;
  readonly qty: number;
  readonly value: number;
  readonly rate: number;
  readonly lastVoucherType: string | null;
  readonly lastVoucherNo: string | null;
  readonly lastVoucherNumber: string | null;
  /** The reorder row of the warehouse; `null` when it has none with numbers. */
  readonly level: number | null;
  readonly max: number | null;
  /** On the way: ordered, billed, in transit or being made. A request is not (#312). */
  readonly incoming: number;
  /** The papers below are named when one alone holds the quantity. */
  readonly incomingNumber: string | null;
  /** Asked for by a sent request and not ordered yet. */
  readonly asked: number;
  readonly askedNumber: string | null;
  /** In requests still being written: counted nowhere. */
  readonly draft: number;
  readonly draftNumber: string | null;
  /** What the run would ask for now. */
  readonly need: number;
  /** Lots with stock here, and how many of them expire soon. */
  readonly lots: number;
  readonly expiring: number;
}

export interface OverviewMovement {
  readonly id: string;
  readonly date: string | null;
  readonly voucherType: string;
  readonly voucherNo: string;
  readonly voucherNumber: string | null;
  /** The type of entry of a stock entry, by the company's own name ("Xuất dùng"). */
  readonly voucherKind: string | null;
  readonly warehouseName: string;
  readonly qty: number;
  readonly after: number;
}

export interface ItemOverview {
  readonly warehouses: readonly OverviewWarehouse[];
  readonly recent: readonly OverviewMovement[];
}

export async function itemOverview(
  connection: DatabaseConnection,
  panel: ItemPanel,
  today: string,
): Promise<ItemOverview> {
  const knex = await connection.client<Knex>();
  const item = panel.itemCode;
  const reorders = await knex('item_reorders')
    .where({ document_id: item })
    .orderBy('sort')
    .select(
      'warehouse',
      'warehouse_group',
      'reorder_level',
      'reorder_qty',
      'max_level',
    );
  const parts = reorders.length ? await projectedParts(connection) : [];
  const stockUom = String(
    (await knex('items').where('id', item).first('uom'))?.uom ?? '',
  );
  const whole = (await wholeUnitsOf(connection, [stockUom])).has(stockUom);
  const projected = projectedOf(parts);
  const drafts = reorders.length ? await draftAskRows(connection, [item]) : [];
  const unsent = new Set(drafts.map((row) => row.id));
  const mine = parts.filter((part) => part.item === item && part.qty > 0);
  const coming = mine.filter((part) =>
    ['purchase', 'billed', 'transit', 'making'].includes(part.kind),
  );
  // The night's own drafts stand among the requested parts, so that it does not ask twice; a screen says draft of them.
  const asked = mine.filter(
    (part) => part.kind === 'requested' && !unsent.has(part.documentId ?? ''),
  );
  const only = (numbers: readonly (string | null)[]): string | null =>
    new Set(numbers).size === 1 ? numbers[0] : null;
  const held = (rows: readonly { qty: number; number: string | null }[]) => ({
    qty: roundTo(
      rows.reduce((sum, row) => sum + row.qty, 0),
      9,
    ),
    number: only(rows.map((row) => row.number)),
  });
  const houses = await knex('warehouses').select(
    'id',
    'name',
    'is_group',
    'lft',
    'rgt',
  );
  const house = new Map(houses.map((row) => [String(row.id), row]));
  const isGroup = (value: unknown) =>
    value === true || value === 1 || value === '1';
  /** The warehouses a row adds up: its own, or every warehouse under its group. */
  const places = (warehouse: string, group: unknown): string[] => {
    const parent = group ? house.get(String(group)) : undefined;
    if (!parent) return [warehouse];
    return houses
      .filter(
        (one) =>
          !isGroup(one.is_group) &&
          numberOf(one.lft) > numberOf(parent.lft) &&
          numberOf(one.rgt) < numberOf(parent.rgt),
      )
      .map((one) => String(one.id));
  };

  const lots = new Map<string, { lots: number; expiring: number }>();
  if (panel.hasBatchNo) {
    const soon = new Date(`${today}T00:00:00Z`);
    soon.setUTCDate(soon.getUTCDate() + SOON_DAYS);
    const until = soon.toISOString().slice(0, 10);
    const rows = await knex('stock_batch_bins as b')
      .leftJoin('batches as l', function () {
        this.on('l.item_code', 'b.item_code').andOn('l.name', 'b.batch_no');
      })
      .where('b.item_code', item)
      .where('b.actual_qty', '>', 0)
      .select('b.warehouse as warehouse', 'l.expiry_date as expiry');
    for (const row of rows) {
      const held = lots.get(String(row.warehouse)) ?? { lots: 0, expiring: 0 };
      held.lots += 1;
      const expiry = dateText(row.expiry);
      if (expiry && expiry <= until) held.expiring += 1;
      lots.set(String(row.warehouse), held);
    }
  }

  const balances = new Map(panel.balances.map((row) => [row.warehouse, row]));
  const levels = new Map<
    string,
    Pick<
      OverviewWarehouse,
      | 'incoming'
      | 'incomingNumber'
      | 'asked'
      | 'askedNumber'
      | 'draft'
      | 'draftNumber'
    > & { level: number; max: number; need: number }
  >();
  for (const row of reorders) {
    const warehouse = String(row.warehouse);
    const limits = {
      level: numberOf(row.reorder_level),
      max: numberOf(row.max_level),
      qty: numberOf(row.reorder_qty),
    };
    if (!(limits.level > 0) && !(limits.max > 0) && !(limits.qty > 0)) continue;
    const under = places(warehouse, row.warehouse_group);
    const expected = roundTo(
      under.reduce(
        (sum, place) => sum + (projected.get(`${item}|${place}`) ?? 0),
        0,
      ),
      9,
    );
    const at = (part: { warehouse: string | null }) =>
      part.warehouse !== null && under.includes(part.warehouse);
    const incoming = held(coming.filter(at));
    const requested = held(asked.filter(at));
    const written = held(
      drafts.filter((one) => !one.warehouse || under.includes(one.warehouse)),
    );
    // A warehouse with a row for buying and one for moving shows the first; both are on the "Khai báo" table.
    if (levels.has(warehouse)) continue;
    levels.set(warehouse, {
      level: limits.level,
      // A row from before the maximum tops up by its quantity: its bar ends at minimum plus that.
      max: limits.max > 0 ? limits.max : roundTo(limits.level + limits.qty, 9),
      need: upWhole(reorderNeed(limits, expected), whole),
      incoming: incoming.qty,
      incomingNumber: incoming.number,
      asked: requested.qty,
      askedNumber: requested.number,
      draft: written.qty,
      draftNumber: written.number,
    });
  }

  const ids = [...new Set([...balances.keys(), ...levels.keys()])];
  const warehouses = ids
    .map((id): OverviewWarehouse => {
      const balance = balances.get(id);
      const level = levels.get(id);
      return {
        warehouse: id,
        warehouseName:
          balance?.warehouseName ?? String(house.get(id)?.name ?? id),
        qty: balance?.qty ?? 0,
        value: balance?.value ?? 0,
        rate: balance?.rate ?? 0,
        lastVoucherType: balance?.lastVoucherType ?? null,
        lastVoucherNo: balance?.lastVoucherNo ?? null,
        lastVoucherNumber: balance?.lastVoucherNumber ?? null,
        level: level?.level ?? null,
        max: level?.max ?? null,
        incoming: level?.incoming ?? 0,
        incomingNumber: level?.incomingNumber ?? null,
        asked: level?.asked ?? 0,
        askedNumber: level?.askedNumber ?? null,
        draft: level?.draft ?? 0,
        draftNumber: level?.draftNumber ?? null,
        need: level?.need ?? 0,
        lots: lots.get(id)?.lots ?? 0,
        expiring: lots.get(id)?.expiring ?? 0,
      };
    })
    // Watched warehouses first (what needs doing), then by name.
    .sort(
      (a, b) =>
        Number(b.need > 0) - Number(a.need > 0) ||
        a.warehouseName.localeCompare(b.warehouseName, 'vi'),
    );

  const moves = await knex('stock_ledger_entries')
    .where({ item_code: item, is_cancelled: false })
    .orderBy([
      { column: 'posting_datetime', order: 'desc' },
      { column: 'seq', order: 'desc' },
    ])
    .limit(RECENT)
    .select(
      'id',
      'posting_date',
      'voucher_type',
      'voucher_no',
      'voucher_number',
      'warehouse',
      'actual_qty',
      'qty_after_transaction',
    );
  const entries = moves
    .filter((row) => row.voucher_type === 'stockEntry')
    .map((row) => String(row.voucher_no));
  const kinds = new Map<string, string>(
    entries.length
      ? (
          await knex('stock_entries as e')
            .join('stock_entry_types as k', 'k.id', 'e.stock_entry_type')
            .whereIn('e.id', entries)
            .select('e.id as id', 'k.name as name')
        ).map((row) => [String(row.id), String(row.name)])
      : [],
  );
  return {
    warehouses,
    recent: moves.map((row) => ({
      id: String(row.id),
      date: dateText(row.posting_date),
      voucherType: String(row.voucher_type),
      voucherNo: String(row.voucher_no),
      voucherNumber: (row.voucher_number as string | null) ?? null,
      voucherKind: kinds.get(String(row.voucher_no)) ?? null,
      warehouseName: String(house.get(String(row.warehouse))?.name ?? ''),
      qty: numberOf(row.actual_qty),
      after: numberOf(row.qty_after_transaction),
    })),
  };
}
