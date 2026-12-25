import { isUniqueConstraintViolation } from '@nocobase/db';
import type { DatabaseConnection } from '@nocobase/db';
import type { Knex } from 'knex';

import { numberOf, roundTo } from '../accounting/posting-math.js';
import { dateText, flag, text } from '../accounting/records.js';
import { companyToday } from '../accounting/company-today.js';
import { itemUnits } from '../catalogs/uom.js';
import type { DocumentCaller, DocumentService } from '../documents/service.js';
import { asSystemWrite } from '../documents/system-write.js';
import { readSettingsGroup } from '../settings/erp-settings.js';
import { timeNow } from '../stock/voucher-common.js';
import { projectedQuantities } from './projected.js';
import { reorderNeed } from './reorder-need.js';
import { MATERIAL_REQUEST, type RequestPurpose } from './request-types.js';
import type { PurchasingDeps, Row } from './shared.js';

/**
 * The nightly reorder (dot-3, mục 2.3 and 2.4): items at or below their reorder level get one material request per
 * (purpose, warehouse reordered into), sent for approval at once. `materialRequests.reorderKey` is unique on
 * `{day}|{purpose}|{warehouse}`, so a second run, or a second process, makes nothing twice.
 */

/** The most lines one request holds (server/process/documents.ts `MAX_LINES`). */
const LINES_PER_REQUEST = 500;
const EPSILON = 1e-9;

export interface ReorderDependencies {
  readonly connection: () => DatabaseConnection;
  readonly documents: () => DocumentService;
  /** The actor the requests are made by: nobody, so no grant of a person is used or needed. */
  readonly caller: () => DocumentCaller;
  readonly closed: PurchasingDeps['closed'];
  readonly logger?: { warn(bindings: object, message: string): void };
  /** Fewer lines a request than the most one holds; for tests. */
  readonly linesPerRequest?: number;
}

export interface ReorderFailure {
  readonly day: string;
  readonly purpose: RequestPurpose;
  readonly warehouse: string;
  readonly warehouseName: string;
  readonly message: string;
  /** The refusal's code, when it has one: the notice words it in its reader's language. */
  readonly reason?: string;
}

export interface ReorderResult {
  /** False when it is not time, the day is done, or the work is switched off. */
  readonly ran: boolean;
  readonly created: readonly string[];
  readonly failures: readonly ReorderFailure[];
}

interface Group {
  readonly purpose: RequestPurpose;
  readonly warehouse: string;
  readonly warehouseName: string;
  readonly lines: Row[];
}

const addDays = (day: string, days: number): string => {
  const date = new Date(`${day}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
};

/** What would be asked for on `day`, grouped as the requests will be. A fixed number of statements. */
export async function reorderGroups(
  tx: DatabaseConnection,
  day: string,
): Promise<Group[]> {
  const knex = await tx.client<Knex>();
  const rows: Row[] = await knex('item_reorders as r')
    .join('items as i', 'i.id', 'r.document_id')
    .join('warehouses as w', 'w.id', 'r.warehouse')
    .leftJoin('warehouses as f', 'f.id', 'r.from_warehouse')
    .where('i.active', true)
    .where('i.is_stock_item', true)
    .where('w.active', true)
    .where('w.is_group', false)
    .where((current) => {
      current.whereNull('i.end_of_life').orWhere('i.end_of_life', '>', day);
    })
    .orderBy(['i.name', 'i.id', 'r.sort'])
    .select(
      'r.document_id as item',
      'r.warehouse as warehouse',
      'r.warehouse_group as warehouseGroup',
      'r.reorder_level as reorderLevel',
      'r.reorder_qty as reorderQty',
      'r.max_level as maxLevel',
      'r.purpose as purpose',
      'r.from_warehouse as fromWarehouse',
      'f.active as fromActive',
      'w.name as warehouseName',
      'i.uom as stockUom',
      'i.purchase_uom as purchaseUom',
      'i.is_purchase_item as isPurchaseItem',
      'i.lead_time_days as leadTimeDays',
    );
  if (!rows.length) return [];

  const projected = await projectedQuantities(tx);
  // The warehouses under each group a level adds up.
  const under = new Map<string, string[]>();
  if (rows.some((row) => text(row.warehouseGroup))) {
    const all = await tx.query
      .selectFrom('warehouses')
      .select(['id', 'isGroup', 'lft', 'rgt'])
      .execute<Row>();
    for (const group of all)
      if (flag(group.isGroup))
        under.set(
          String(group.id),
          all
            .filter(
              (one) =>
                !flag(one.isGroup) &&
                numberOf(one.lft) > numberOf(group.lft) &&
                numberOf(one.rgt) < numberOf(group.rgt),
            )
            .map((one) => String(one.id)),
        );
  }

  const needed: { row: Row; need: number; expected: number }[] = [];
  for (const row of rows) {
    const levels = {
      level: numberOf(row.reorderLevel),
      max: numberOf(row.maxLevel),
      qty: numberOf(row.reorderQty),
    };
    if (!(levels.level > 0) && !(levels.qty > 0) && !(levels.max > 0))
      continue;
    const places = text(row.warehouseGroup)
      ? (under.get(String(row.warehouseGroup)) ?? [])
      : [String(row.warehouse)];
    const expected = roundTo(
      places.reduce(
        (sum, place) =>
          sum + (projected.get(`${String(row.item)}|${place}`) ?? 0),
        0,
      ),
      9,
    );
    const need = reorderNeed(levels, expected);
    if (need > 0) needed.push({ row, need, expected });
  }
  if (!needed.length) return [];

  const units = await itemUnits(tx, [
    ...new Set(needed.map(({ row }) => String(row.item))),
  ]);
  const whole = new Set(
    (
      await tx.query
        .selectFrom('uoms')
        .select(['id'])
        .where('wholeNumber', '=', true)
        .execute<Row>()
    ).map((row) => String(row.id)),
  );
  const groups = new Map<string, Group>();
  for (const { row, need, expected } of needed) {
    const purpose = (text(row.purpose) ?? 'purchase') as RequestPurpose;
    if (purpose === 'purchase' && !flag(row.isPurchaseItem)) continue;
    const from = purpose === 'transfer' ? text(row.fromWarehouse) : null;
    if (purpose === 'transfer' && (!from || !flag(row.fromActive))) continue;
    const item = String(row.item);
    const stockUom = text(row.stockUom);
    if (!stockUom) continue;
    let uom = stockUom;
    let factor = 1;
    const bought = purpose === 'purchase' ? text(row.purchaseUom) : null;
    const known = units[item]?.units.find((unit) => unit.uom === bought);
    if (known && known.factor > 0) {
      uom = known.uom;
      factor = known.factor;
    }
    const inUnit = (): number =>
      whole.has(uom)
        ? Math.ceil(need / factor - EPSILON)
        : roundTo(need / factor, 9);
    let qty = inUnit();
    // A purchase unit that would leave a fraction of a unit counted whole is not used.
    if (
      uom !== stockUom &&
      whole.has(stockUom) &&
      !Number.isInteger(roundTo(qty * factor, 9))
    ) {
      uom = stockUom;
      factor = 1;
    }
    if (uom === stockUom) qty = inUnit();
    const warehouse = String(row.warehouse);
    const key = `${purpose}|${warehouse}`;
    let group = groups.get(key);
    if (!group) {
      group = {
        purpose,
        warehouse,
        warehouseName: text(row.warehouseName) ?? '',
        lines: [],
      };
      groups.set(key, group);
    }
    group.lines.push({
      itemCode: item,
      qty,
      uom,
      conversionFactor: factor,
      warehouse,
      fromWarehouse: from,
      scheduleDate: addDays(day, numberOf(row.leadTimeDays)),
      reorderLevel: numberOf(row.reorderLevel),
      // A row with a maximum has no quantity of its own: the line keeps what was asked for, in the stock unit.
      reorderQty: numberOf(row.maxLevel) > 0 ? need : numberOf(row.reorderQty),
      projectedQty: expected,
    });
  }
  return [...groups.values()];
}

/**
 * Makes one request in its own transaction, of the lines no request of this day asks yet. Its key ends with its first
 * item, so a run that finishes one that died takes new keys. Null when nothing is left to make.
 */
async function makeRequest(
  deps: ReorderDependencies,
  day: string,
  group: Group,
  lines: readonly Row[],
): Promise<{ id: string; refused?: Error } | null> {
  const documents = deps.documents();
  const caller = deps.caller();
  try {
    return await deps.connection().transaction((tx) =>
      asSystemWrite([MATERIAL_REQUEST], () =>
        documents.join(tx, async () => {
          // Two processes wait here for one another, so what the other made is read, not made again.
          if (tx.dialect !== 'sqlite')
            await (
              await tx.client<Knex>()
            )('stock_settings')
              .where({ id: 'main' })
              .forUpdate()
              .first('id');
          const prefix = `${day}|${group.purpose}|${group.warehouse}`;
          const asked = new Set(
            (
              await tx.query
                .selectFrom('materialRequestItems')
                .innerJoin(
                  'materialRequests',
                  'materialRequests.id',
                  'materialRequestItems.documentId',
                )
                .select(['materialRequestItems.itemCode as itemCode'])
                .where('materialRequests.autoReorder', '=', true)
                .where('materialRequests.transactionDate', '=', day)
                .where('materialRequests.purpose', '=', group.purpose)
                .where('materialRequests.setWarehouse', '=', group.warehouse)
                .execute<Row>()
            ).map((row) => String(row.itemCode)),
          );
          const wanted = lines.filter(
            (line) => !asked.has(String(line.itemCode)),
          );
          if (!wanted.length) return null;
          const key = `${prefix}|${String(wanted[0].itemCode)}`;
          const created = await documents.create(caller, MATERIAL_REQUEST, {
            values: {
              purpose: group.purpose,
              transactionDate: day,
              setWarehouse: group.warehouse,
              autoReorder: true,
              reorderKey: key,
            },
            lines: { items: wanted.map((line) => ({ values: line })) },
          });
          const id = String(created.id);
          try {
            await documents.transition(caller, MATERIAL_REQUEST, id, 'submit');
          } catch (error) {
            // The request stays as a draft, which the projected quantity counts, and somebody is told.
            return { id, refused: error as Error };
          }
          return { id };
        }),
      ),
    );
  } catch (error) {
    if (isUniqueConstraintViolation(error)) return null;
    throw error;
  }
}

/** The run of one tick: does the day's work once, when `reorderTime` of the company day has passed. */
export async function runReorder(
  deps: ReorderDependencies,
  now: Date = new Date(),
): Promise<ReorderResult> {
  const nothing = { ran: false, created: [], failures: [] };
  const connection = deps.connection();
  const settings = await readSettingsGroup(connection, 'stock');
  if (!flag(settings.autoReorder)) return nothing;
  const closed = await deps.closed(connection);
  if (closed.has('stock') || closed.has('materialRequests')) return nothing;
  const day = companyToday(now);
  if (timeNow(now).slice(0, 5) < (text(settings.reorderTime) ?? '06:00'))
    return nothing;
  const done = await connection.query
    .selectFrom('stockSettings')
    .select(['reorderRunDay'])
    .where('id', '=', 'main')
    .executeTakeFirst<Row>();
  if (dateText(done?.reorderRunDay) === day) return nothing;

  const created: string[] = [];
  const failures: ReorderFailure[] = [];
  const failed = (group: Group, error: Error) => {
    const { message } = error;
    const { reason } = error as { reason?: string };
    failures.push({
      day,
      purpose: group.purpose,
      warehouse: group.warehouse,
      warehouseName: group.warehouseName,
      message,
      ...(reason ? { reason } : {}),
    });
    deps.logger?.warn(
      { purpose: group.purpose, warehouse: group.warehouse, error: message },
      'material request not made',
    );
  };
  const groups = await connection.transaction((tx) => reorderGroups(tx, day));
  const size = deps.linesPerRequest ?? LINES_PER_REQUEST;
  for (const group of groups)
    for (let at = 0; at < group.lines.length; at += size) {
      try {
        const made = await makeRequest(
          deps,
          day,
          group,
          group.lines.slice(at, at + size),
        );
        if (!made) continue;
        created.push(made.id);
        if (made.refused) failed(group, made.refused);
      } catch (error) {
        failed(group, error as Error);
      }
    }
  await connection.query
    .updateTable('stockSettings')
    .set({ reorderRunDay: day })
    .where('id', '=', 'main')
    .execute();
  return { ran: true, created, failures };
}
