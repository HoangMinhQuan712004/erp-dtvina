import type { DatabaseConnection } from '@nocobase/db';
import type { Knex } from 'knex';

import { asString, dateText, text } from '../../../accounting/records.js';
import { maintenanceDue } from '../../../assets/reports.js';
import { shortItems } from '../../../manufacturing/work-order-products.js';
import { workOrderRows } from '../../../manufacturing/work-order-running.js';

type Row = Record<string, unknown>;

/** Orders still to be made. A draft is not an order yet. */
const OPEN_ORDERS = ['approved', 'active', 'paused'];
/** A repair holds its machine until somebody says it is completed: as the core decides "out of order" (`hasPendingRepair`). */
const OPEN_REPAIRS = ['draft', 'approved'];

const moment = (value: unknown): string | null => {
  if (value === null || value === undefined || value === '') return null;
  const at = new Date(value as string | number | Date);
  return Number.isNaN(at.getTime()) ? null : at.toISOString();
};

export interface OpenRepair {
  readonly id: string;
  readonly number: string;
  readonly assetId: string;
  readonly machine: string;
  readonly since: string | null;
  readonly what: string | null;
}

/** The repairs not finished, the oldest breakdown first. */
export async function openRepairs(
  connection: DatabaseConnection,
  assetId?: string,
): Promise<OpenRepair[]> {
  const knex = await connection.client<Knex>();
  const query = knex('asset_repairs as r')
    .join('assets as a', 'a.id', 'r.asset')
    .where('r.repair_status', 'pending')
    .whereIn('r.status', OPEN_REPAIRS)
    .orderBy('r.failure_date')
    .orderBy('r.id')
    .select(
      'r.id as id',
      'r.number as number',
      'r.asset as asset',
      'a.asset_name as machine',
      'r.failure_date as since',
      'r.description as what',
    );
  if (assetId) query.where('r.asset', assetId);
  return ((await query) as Row[]).map((row) => ({
    id: asString(row.id),
    number: asString(row.number),
    assetId: asString(row.asset),
    machine: asString(row.machine),
    since: moment(row.since),
    what: text(row.what),
  }));
}

/** The machines with a task of maintenance due today or before, each with its earliest day. */
export async function dueMachines(
  connection: DatabaseConnection,
): Promise<Map<string, string>> {
  const { rows } = await maintenanceDue(await connection.client<Knex>(), {
    withinDays: 0,
    limit: 1000,
  });
  const due = new Map<string, string>();
  for (const row of rows) {
    const asset = asString(row.asset);
    if (!due.has(asset)) due.set(asset, asString(row.nextDueDate));
  }
  return due;
}

/**
 * The operations still to do at the station of a machine, in the orders still to be made: of one machine, or of one order. An
 * operation already done waits for no machine.
 */
const stepsLeft = (knex: Knex): Knex.QueryBuilder =>
  knex('work_order_operations as o')
    .join('work_orders as w', 'w.id', 'o.document_id')
    .join('workstations as s', 's.id', 'o.workstation_id')
    .leftJoin('operations as p', 'p.id', 'o.operation_id')
    .whereIn('w.status', OPEN_ORDERS)
    .whereRaw("coalesce(o.status, 'pending') <> 'completed'")
    .orderBy('o.sort');

export interface WaitingOrder {
  readonly id: string;
  readonly number: string;
  readonly itemName: string;
  readonly due: string | null;
  /** As the core's list says it: `active` once somebody works on it. */
  readonly status: string;
  readonly operations: readonly string[];
}

/** The orders with work left at a machine, the one due first at the head. */
export async function ordersAt(
  connection: DatabaseConnection,
  assetId: string,
): Promise<WaitingOrder[]> {
  const rows = await stepsLeft(await connection.client<Knex>())
    .where('s.asset_id', assetId)
    .select<Row[]>(
      'w.id as id',
      'w.number as number',
      'w.item_name as item',
      'w.expected_end_date as due',
      'w.status as status',
      'p.name as operation',
    );
  const steps = new Map<string, string[]>();
  const orders = new Map<string, Row>();
  for (const row of rows) {
    const id = asString(row.id);
    orders.set(id, row);
    const names = steps.get(id) ?? [];
    const name = asString(row.operation);
    if (name && !names.includes(name)) names.push(name);
    steps.set(id, names);
  }
  const shown = await workOrderRows(connection, [...orders.values()]);
  return shown
    .map((row) => ({
      id: asString(row.id),
      number: asString(row.number),
      itemName: shortItems(text(row.item)) ?? '',
      due: dateText(row.due),
      status: asString(row.shownStatus),
      operations: steps.get(asString(row.id)) ?? [],
    }))
    .sort(
      (a, b) =>
        (a.due ?? '9999').localeCompare(b.due ?? '9999') ||
        a.number.localeCompare(b.number),
    );
}

export interface OrderWarning {
  readonly repair: OpenRepair;
  readonly operations: readonly string[];
}

/** What holds an order up: each repair not finished of a machine it still needs, with the operations that need it. */
export async function warningsOf(
  connection: DatabaseConnection,
  orderId: string,
): Promise<OrderWarning[]> {
  const rows = await stepsLeft(await connection.client<Knex>())
    .where('w.id', orderId)
    .whereNotNull('s.asset_id')
    .select<Row[]>('s.asset_id as asset', 'p.name as operation');
  if (!rows.length) return [];
  const steps = new Map<string, Set<string>>();
  for (const row of rows) {
    const asset = asString(row.asset);
    const names = steps.get(asset) ?? new Set<string>();
    if (text(row.operation)) names.add(asString(row.operation));
    steps.set(asset, names);
  }
  return (await openRepairs(connection)).flatMap((repair) => {
    const names = steps.get(repair.assetId);
    return names ? [{ repair, operations: [...names] }] : [];
  });
}
