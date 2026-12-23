/**
 * The machine of a station (de-bai-noi-phan-he.md, part C, point 5): which asset card a station runs on, the work waiting on
 * it read from the job cards, and stopping it with the unfinished work moved to another station. No maintenance or repair.
 */
import type { DatabaseConnection } from '@nocobase/db';
import type { Knex } from 'knex';

import { dateText } from '../accounting/records.js';
import { DocumentError } from '../documents/values.js';

/** A stored value as words; the database hands back strings and numbers. */
const words = (value: unknown): string =>
  typeof value === 'string' ? value : typeof value === 'number' ? value.toString() : '';

type Row = Record<string, unknown>;

const number = (value: unknown): number => Number(value ?? 0) || 0;
const text = (value: unknown): string | null =>
  value === null || value === undefined || value === '' ? null : words(value);

export interface MachineWork {
  readonly jobCardId: string;
  readonly jobCardNumber: string;
  readonly workOrderId: string;
  readonly workOrderNumber: string;
  readonly itemId: string | null;
  readonly itemName: string;
  readonly operationName: string;
  readonly uomName: string;
  readonly qty: number;
  readonly left: number;
  readonly done: number;
  readonly workedMins: number;
  readonly plannedMins: number;
  readonly due: string | null;
  readonly running: boolean;
}

export interface Machine {
  readonly station: {
    readonly id: string;
    readonly name: string;
    readonly assetId: string | null;
    readonly assetName: string | null;
    readonly down: {
      readonly reason: string;
      readonly until: string | null;
    } | null;
  } | null;
  readonly work: readonly MachineWork[];
  readonly monthMins: number;
  readonly lastMonthMins: number;
  /** The other stations work can be moved to, and whether each has nothing waiting. */
  readonly stations: readonly {
    readonly id: string;
    readonly name: string;
    readonly free: boolean;
    readonly down: boolean;
  }[];
}

const stationQuery = (tx: DatabaseConnection) =>
  tx.query.selectFrom('workstations').selectAll();

export async function stationOfAsset(
  tx: DatabaseConnection,
  assetId: string,
): Promise<Row | undefined> {
  return stationQuery(tx)
    .where('assetId', '=', assetId)
    .executeTakeFirst<Row>();
}

/** The cards of a station still to be finished, the running ones first, then by the day their order is due. */
async function openCards(
  tx: DatabaseConnection,
  stationId: string,
): Promise<MachineWork[]> {
  const knex = await tx.client<Knex>();
  const rows: Row[] = await knex('job_cards as c')
    .join('work_orders as w', 'w.id', 'c.work_order_id')
    .leftJoin('operations as o', 'o.id', 'c.operation_id')
    .leftJoin('uoms as u', 'u.id', 'c.uom_id')
    .where('c.workstation_id', stationId)
    .whereNot('c.status', 'cancelled')
    .whereRaw("coalesce(c.work_status, 'open') <> 'completed'")
    .whereNotIn('w.status', ['cancelled', 'closed', 'completed'])
    .select(
      'c.id as id',
      'c.number as number',
      'c.work_order_id as order_id',
      'w.number as order_number',
      'c.item_id as item_id',
      'c.item_name as item_name',
      'o.name as operation',
      'u.name as uom',
      'c.for_quantity as qty',
      'c.total_completed_qty as done',
      'c.total_time_in_mins as worked',
      'c.time_required as planned',
      'c.work_status as state',
      'w.expected_end_date as due',
    );
  return rows
    .map((row) => ({
      jobCardId: String(row.id),
      jobCardNumber: words(row.number),
      workOrderId: String(row.order_id),
      workOrderNumber: words(row.order_number),
      itemId: text(row.item_id),
      itemName: words(row.item_name),
      operationName: words(row.operation),
      uomName: words(row.uom),
      qty: number(row.qty),
      done: number(row.done),
      left: Math.max(number(row.qty) - number(row.done), 0),
      workedMins: number(row.worked),
      plannedMins: number(row.planned),
      due: dateText(row.due),
      running: String(row.state) === 'inProgress',
    }))
    .sort(
      (a, b) =>
        Number(b.running) - Number(a.running) ||
        String(a.due ?? '9999').localeCompare(String(b.due ?? '9999')),
    );
}

/** Minutes written on the cards of a station in the month of `day` and in the one before. */
async function monthsOf(
  tx: DatabaseConnection,
  stationId: string,
  day: string,
): Promise<{ readonly now: number; readonly last: number }> {
  const knex = await tx.client<Knex>();
  const [year, month] = day.split('-').map(Number) as [number, number];
  const start = (offset: number): Date =>
    new Date(Date.UTC(year, month - 1 + offset, 1));
  const rows: Row[] = await knex('job_card_time_logs as l')
    .join('job_cards as c', 'c.id', 'l.document_id')
    .where('c.workstation_id', stationId)
    .whereNot('c.status', 'cancelled')
    .where('l.from_time', '>=', start(-1))
    .where('l.from_time', '<', start(1))
    .select('l.from_time as from', 'l.time_in_mins as mins');
  let now = 0;
  let last = 0;
  for (const row of rows) {
    const from =
      row.from instanceof Date ? row.from : new Date(String(row.from));
    if (from >= start(0)) now += number(row.mins);
    else last += number(row.mins);
  }
  return { now, last };
}

export async function machineOf(
  tx: DatabaseConnection,
  station: Row | undefined,
  day: string,
): Promise<Machine> {
  if (!station)
    return {
      station: null,
      work: [],
      monthMins: 0,
      lastMonthMins: 0,
      stations: await otherStations(tx, ''),
    };
  const id = String(station.id);
  const assetId = text(station.assetId);
  const asset = assetId
    ? await tx.query
        .selectFrom('assets')
        .select(['assetName'])
        .where('id', '=', assetId)
        .executeTakeFirst<Row>()
    : undefined;
  const months = await monthsOf(tx, id, day);
  return {
    station: {
      id,
      name: String(station.name),
      assetId,
      assetName: text(asset?.assetName),
      down: station.downSince
        ? {
            reason: words(station.downReason),
            until: dateText(station.downUntil),
          }
        : null,
    },
    work: await openCards(tx, id),
    monthMins: months.now,
    lastMonthMins: months.last,
    stations: await otherStations(tx, id),
  };
}

async function otherStations(
  tx: DatabaseConnection,
  except: string,
): Promise<Machine['stations']> {
  const knex = await tx.client<Knex>();
  const stations: Row[] = await knex('workstations')
    .where('active', true)
    .whereNot('id', except)
    .orderBy('name')
    .limit(100)
    .select('id', 'name', 'down_since');
  const busy: Row[] = await knex('job_cards')
    .whereNot('status', 'cancelled')
    .whereRaw("coalesce(work_status, 'open') <> 'completed'")
    .distinct('workstation_id');
  const held = new Set(busy.map((row) => String(row.workstation_id)));
  return stations.map((row) => ({
    id: String(row.id),
    name: String(row.name),
    free: !held.has(String(row.id)),
    down: Boolean(row.down_since),
  }));
}

export async function stationById(
  tx: DatabaseConnection,
  id: string,
): Promise<Row> {
  const station = await stationQuery(tx)
    .where('id', '=', id)
    .executeTakeFirst<Row>();
  if (!station)
    throw new DocumentError('DOC_NOT_FOUND', 'The station is not there.');
  return station;
}

/** Names the machine of a station (null takes it off). A machine already at another station is refused. */
export async function setMachine(
  tx: DatabaseConnection,
  stationId: string,
  assetId: string | null,
): Promise<void> {
  await stationById(tx, stationId);
  if (assetId) {
    const asset = await tx.query
      .selectFrom('assets')
      .select(['id'])
      .where('id', '=', assetId)
      .executeTakeFirst<Row>();
    if (!asset)
      throw new DocumentError('DOC_NOT_FOUND', 'The asset is not there.');
    const held = await stationOfAsset(tx, assetId);
    // One machine stands at one station: naming it here takes it from the other.
    if (held && String(held.id) !== stationId)
      await tx.query
        .updateTable('workstations')
        .set({ assetId: null, updatedAt: new Date() })
        .where('id', '=', String(held.id))
        .execute();
  }
  await tx.query
    .updateTable('workstations')
    .set({ assetId, updatedAt: new Date() })
    .where('id', '=', stationId)
    .execute();
}

export interface Move {
  readonly jobCardId: string;
  /** Left out: the card waits for this machine to run again. */
  readonly stationId?: string;
}

/** Stops the machine and moves the unfinished cards named to their other station, with the order's row of each. */
export async function stopMachine(
  tx: DatabaseConnection,
  stationId: string,
  input: {
    readonly reason: string;
    readonly until?: string;
    readonly moves: readonly Move[];
  },
): Promise<{
  readonly moved: number;
  readonly machine: string;
  readonly orders: readonly { id: string; number: string }[];
}> {
  const station = await stationById(tx, stationId);
  const open = new Map(
    (await openCards(tx, stationId)).map((card) => [card.jobCardId, card]),
  );
  let moved = 0;
  for (const move of input.moves) {
    if (!move.stationId || move.stationId === stationId) continue;
    const card = open.get(move.jobCardId);
    if (!card)
      throw new DocumentError(
        'DOC_NOT_FOUND',
        'A job card named is not waiting on this machine.',
      );
    await stationById(tx, move.stationId);
    const held = await tx.query
      .selectFrom('jobCards')
      .select(['workOrderOperationId'])
      .where('id', '=', move.jobCardId)
      .executeTakeFirstOrThrow<Row>();
    await tx.query
      .updateTable('jobCards')
      .set({ workstationId: move.stationId, updatedAt: new Date() })
      .where('id', '=', move.jobCardId)
      .execute();
    await tx.query
      .updateTable('workOrderOperations')
      .set({ workstationId: move.stationId })
      .where('id', '=', String(held.workOrderOperationId))
      .execute();
    moved += 1;
  }
  await tx.query
    .updateTable('workstations')
    .set({
      downReason: input.reason,
      downUntil: input.until ?? null,
      downSince: new Date(),
      updatedAt: new Date(),
    })
    .where('id', '=', stationId)
    .execute();
  const orders = new Map(
    [...open.values()].map((card) => [card.workOrderId, card.workOrderNumber]),
  );
  return {
    moved,
    machine: String(station.name),
    orders: [...orders].map(([id, number]) => ({ id, number })),
  };
}

export async function restartMachine(
  tx: DatabaseConnection,
  stationId: string,
): Promise<void> {
  await stationById(tx, stationId);
  await tx.query
    .updateTable('workstations')
    .set({
      downReason: null,
      downUntil: null,
      downSince: null,
      updatedAt: new Date(),
    })
    .where('id', '=', stationId)
    .execute();
}
