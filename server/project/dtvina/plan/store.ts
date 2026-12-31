import { randomUUID } from 'node:crypto';

import type { DatabaseConnection } from '@nocobase/db';
import type { Knex } from 'knex';

import { companyToday } from '../../../accounting/company-today.js';
import { dateText, flag, text } from '../../../accounting/records.js';
import { DocumentError } from '../../../documents/values.js';
import { timeMs } from '../../../manufacturing/job-card.js';
import { numberOf } from '../../../manufacturing/material-common.js';
import { directPredecessors } from '../../../manufacturing/operation-graph.js';
import { blocksOf } from './blocks.js';
import {
  layOut,
  minutesOf,
  momentOf,
  startOf,
  workTo,
  type Run,
} from './calendar.js';

type Row = Record<string, unknown>;

export const PLANS = 'dtvWorkPlans';
export const PLAN_STEPS = 'dtvWorkPlanSteps';
export const PRIORITIES = ['urgent', 'high', 'normal'] as const;
export type Priority = (typeof PRIORITIES)[number];

/** Orders whose operations still take a machine. */
export const LIVE = [
  'draft',
  'returned',
  'review',
  'approved',
  'active',
  'paused',
] as const;

export interface PlanHead {
  readonly priority: Priority;
  /** A person or a team, as written; the application has no list of staff. */
  readonly assignee: string | null;
  readonly note: string | null;
}
const PLAIN: PlanHead = { priority: 'normal', assignee: null, note: null };

export interface PlanOperation {
  /** Where it stands in the order, from 0. */
  readonly place: number;
  readonly operationId: string;
  readonly operationName: string;
  /** The machine of the plan, else the one the routing says. */
  readonly stationId: string | null;
  readonly stationName: string | null;
  /** The machine of the routing, where the plan names another: the core's cost and the warning of a broken machine go by it. */
  readonly routedName: string | null;
  readonly person: string | null;
  readonly minutes: number;
  readonly startsAt: string | null;
  readonly endsAt: string | null;
  /** The hours are a person's: laying out again leaves them. */
  readonly typed: boolean;
  readonly status: 'pending' | 'inProgress' | 'completed';
  /** The places of the operations right before it. */
  readonly before: readonly number[];
}

const rowsOf = (
  tx: DatabaseConnection,
  table: string,
  columns: readonly string[],
  column: string,
  values: readonly string[],
): Promise<Row[]> =>
  values.length
    ? tx.query
        .selectFrom(table)
        .select([...columns])
        .where(column, 'in', [...values])
        .execute<Row>()
    : Promise.resolve([]);

export async function namesIn(
  tx: DatabaseConnection,
  table: string,
  ids: readonly (string | null)[],
): Promise<Map<string, string>> {
  const wanted = [...new Set(ids.filter((id): id is string => Boolean(id)))];
  return new Map(
    (await rowsOf(tx, table, ['id', 'name'], 'id', wanted)).map((row) => [
      String(row.id),
      text(row.name) ?? '',
    ]),
  );
}

const iso = (at: number | null): string | null =>
  at === null ? null : new Date(at).toISOString();

export async function headsOf(
  tx: DatabaseConnection,
  orderIds: readonly string[],
): Promise<(orderId: string) => PlanHead> {
  const rows = new Map(
    (
      await rowsOf(
        tx,
        PLANS,
        ['id', 'priority', 'assignee', 'note'],
        'id',
        orderIds,
      )
    ).map((row): [string, PlanHead] => [
      String(row.id),
      {
        priority: PRIORITIES.find((one) => one === row.priority) ?? 'normal',
        assignee: text(row.assignee),
        note: text(row.note),
      },
    ]),
  );
  return (orderId) => rows.get(orderId) ?? PLAIN;
}

/** The operations of these orders in their order, each with what the plan says of it. */
export async function operationsOf(
  tx: DatabaseConnection,
  orderIds: readonly string[],
): Promise<Map<string, PlanOperation[]>> {
  const out = new Map<string, PlanOperation[]>(orderIds.map((id) => [id, []]));
  if (!orderIds.length) return out;
  const rows = await tx.query
    .selectFrom('workOrderOperations')
    .select([
      'documentId',
      'operationId',
      'workstationId',
      'workOrderProductId',
      'sequence',
      'previousSteps',
      'timeInMins',
      'status',
      'actualStartTime',
      'actualEndTime',
      'sort',
    ])
    .where('documentId', 'in', [...orderIds])
    .orderBy('sort')
    .execute<Row>();
  const kept = new Map(
    (
      await rowsOf(
        tx,
        PLAN_STEPS,
        [
          'workOrderId',
          'place',
          'operationId',
          'workstationId',
          'person',
          'startsAt',
          'endsAt',
          'typed',
        ],
        'workOrderId',
        orderIds,
      )
    ).map((row) => [`${String(row.workOrderId)}|${numberOf(row.place)}`, row]),
  );
  const operations = await namesIn(
    tx,
    'operations',
    rows.map((row) => text(row.operationId)),
  );
  const stations = await namesIn(tx, 'workstations', [
    ...rows.map((row) => text(row.workstationId)),
    ...[...kept.values()].map((row) => text(row.workstationId)),
  ]);
  for (const orderId of out.keys()) {
    const own = rows.filter((row) => row.documentId === orderId);
    const before = predecessorsOf(own);
    out.set(
      orderId,
      own.map((row, place): PlanOperation => {
        const operationId = text(row.operationId) ?? '';
        const plan = kept.get(`${orderId}|${place}`);
        // A draft whose BOM changed has another operation there: what was planned is not about it.
        const mine = plan?.operationId === operationId ? plan : undefined;
        const routed = text(row.workstationId);
        const stationId = text(mine?.workstationId) ?? routed;
        const minutes = numberOf(row.timeInMins);
        const begun = timeMs(row.actualStartTime);
        const startsAt = begun ?? timeMs(mine?.startsAt);
        const planned =
          (row.status === 'completed' ? timeMs(row.actualEndTime) : null) ??
          timeMs(mine?.endsAt);
        // Begun after the hours planned for it were over: its standard time from when it began.
        const endsAt =
          begun !== null && (planned === null || planned < begun)
            ? momentOf(workTo(minutesOf(begun), minutes)).getTime()
            : planned;
        return {
          place,
          operationId,
          operationName: operations.get(operationId) ?? '',
          stationId,
          stationName: stationId ? (stations.get(stationId) ?? '') : null,
          routedName:
            routed && routed !== stationId
              ? (stations.get(routed) ?? '')
              : null,
          person: text(mine?.person),
          minutes,
          startsAt: iso(startsAt),
          endsAt: iso(endsAt),
          typed: flag(mine?.typed),
          status:
            row.status === 'completed' || row.status === 'inProgress'
              ? row.status
              : 'pending',
          before: before[place],
        };
      }),
    );
  }
  return out;
}

/** By place: what comes right before. The operations of each good of an order of several are a road of their own. */
function predecessorsOf(rows: readonly Row[]): number[][] {
  const out: number[][] = rows.map(() => []);
  const roads = new Map<string, number[]>();
  rows.forEach((row, place) => {
    const key = text(row.workOrderProductId) ?? '';
    roads.set(key, [...(roads.get(key) ?? []), place]);
  });
  for (const road of roads.values())
    directPredecessors(
      road.map((place, index) => ({
        sequence: numberOf(rows[place].sequence) || index + 1,
        previous: text(rows[place].previousSteps),
      })),
    ).forEach((before, index) => {
      out[road[index]] = before.map((at) => road[at]);
    });
  return out;
}

/** One at a time over every plan, on the row the requests to buy wait for too: two orders never take one machine at one hour. */
export async function lockPlans(tx: DatabaseConnection): Promise<void> {
  const knex = await tx.client<Knex>();
  await knex('manufacturing_settings')
    .where({ id: 'main' })
    .forUpdate()
    .first('id');
}

/** The order while it can still be planned; one that is done, closed or cancelled cannot. */
async function planned(tx: DatabaseConnection, orderId: string): Promise<Row> {
  const order = await tx.query
    .selectFrom('workOrders')
    .select(['id', 'status', 'plannedStartDate'])
    .where('id', '=', orderId)
    .executeTakeFirst<Row>();
  if (!order || !(LIVE as readonly unknown[]).includes(order.status))
    throw new DocumentError(
      'NOT_EDITABLE',
      'The work order is over: there is nothing left to plan.',
    );
  return order;
}

export async function writeHead(
  tx: DatabaseConnection,
  orderId: string,
  values: Partial<PlanHead>,
  userId: string,
): Promise<void> {
  await lockPlans(tx);
  await planned(tx, orderId);
  const now = new Date();
  const set = { ...values, updatedById: userId, updatedAt: now };
  const held = await tx.query
    .selectFrom(PLANS)
    .select(['id'])
    .where('id', '=', orderId)
    .executeTakeFirst<Row>();
  if (held)
    await tx.query
      .updateTable(PLANS)
      .set(set)
      .where('id', '=', orderId)
      .execute();
  else
    await tx.query
      .insertInto(PLANS)
      .values({ id: orderId, ...PLAIN, ...set, createdAt: now })
      .execute();
}

async function putStep(
  tx: DatabaseConnection,
  orderId: string,
  { place, operationId }: PlanOperation,
  values: Row,
  userId: string,
): Promise<void> {
  const now = new Date();
  const set = { ...values, operationId, updatedById: userId, updatedAt: now };
  const held = await tx.query
    .selectFrom(PLAN_STEPS)
    .select(['id', 'operationId'])
    .where('workOrderId', '=', orderId)
    .where('place', '=', place)
    .executeTakeFirst<Row>();
  const blank = {
    workstationId: null,
    person: null,
    startsAt: null,
    endsAt: null,
    typed: false,
  };
  if (held)
    await tx.query
      .updateTable(PLAN_STEPS)
      // What was planned for another operation at this place goes with it.
      .set(held.operationId === operationId ? set : { ...blank, ...set })
      .where('id', '=', String(held.id))
      .execute();
  else
    await tx.query
      .insertInto(PLAN_STEPS)
      .values({
        id: randomUUID(),
        workOrderId: orderId,
        place,
        ...blank,
        ...set,
        createdAt: now,
      })
      .execute();
}

export interface StepChange {
  readonly stationId?: string | null;
  readonly person?: string | null;
  /** Null takes the typed hours away; left out, they stay. */
  readonly startsAt?: string | null;
  /** Left out: by the standard time of the operation, in the hours of work. */
  readonly endsAt?: string | null;
}

/** What a person says of one operation. Hours typed stay when the order is laid out again. */
export async function writeStep(
  tx: DatabaseConnection,
  orderId: string,
  place: number,
  change: StepChange,
  userId: string,
): Promise<void> {
  await lockPlans(tx);
  await planned(tx, orderId);
  const step = (await operationsOf(tx, [orderId])).get(orderId)?.[place];
  if (!step)
    throw new DocumentError(
      'INVALID_VALUE',
      'The work order has no such operation.',
      'place',
    );
  if (step.status === 'completed')
    throw new DocumentError('NOT_EDITABLE', 'The operation is done.');
  const values: Row = {};
  if (change.stationId !== undefined) {
    if (
      change.stationId &&
      !(await namesIn(tx, 'workstations', [change.stationId])).size
    )
      throw new DocumentError(
        'INVALID_VALUE',
        'There is no such machine.',
        'stationId',
      );
    values.workstationId = change.stationId;
  }
  if (change.person !== undefined) values.person = change.person || null;
  if (change.startsAt === null)
    Object.assign(values, { startsAt: null, endsAt: null, typed: false });
  else if (change.startsAt !== undefined || change.endsAt) {
    const from = Date.parse(change.startsAt ?? step.startsAt ?? '');
    if (Number.isNaN(from))
      throw new DocumentError(
        'INVALID_VALUE',
        'Say when it starts first.',
        'startsAt',
      );
    const to = change.endsAt
      ? Date.parse(change.endsAt)
      : momentOf(workTo(minutesOf(from), step.minutes)).getTime();
    if (to < from || (change.endsAt && to === from))
      throw new DocumentError(
        'INVALID_VALUE',
        'It ends after it starts.',
        'endsAt',
      );
    Object.assign(values, {
      startsAt: new Date(from),
      endsAt: new Date(to),
      typed: true,
    });
  }
  if (Object.keys(values).length)
    await putStep(tx, orderId, step, values, userId);
}

export const runOf = (step: PlanOperation): Run | null =>
  step.startsAt && step.endsAt
    ? {
        from: minutesOf(Date.parse(step.startsAt)),
        to: minutesOf(Date.parse(step.endsAt)),
      }
    : null;

/** How far ahead maintenance is looked for: a schedule never reaches that far. */
const AHEAD_DAYS = 366;

/** What the other unfinished orders hold of the machines, and the days those stand still for maintenance or are broken, by station. */
async function busyWithout(
  tx: DatabaseConnection,
  orderId: string,
  from: number,
): Promise<Map<string, Run[]>> {
  const others = await tx.query
    .selectFrom('workOrders')
    .select(['id'])
    .where('status', 'in', [...LIVE])
    .where('id', '!=', orderId)
    .execute<Row>();
  const busy = new Map<string, Run[]>();
  for (const steps of (
    await operationsOf(
      tx,
      others.map((row) => String(row.id)),
    )
  ).values())
    for (const step of steps) {
      const run = runOf(step);
      if (!step.stationId || !run || step.status === 'completed') continue;
      busy.set(step.stationId, [...(busy.get(step.stationId) ?? []), run]);
    }
  const stations = await tx.query
    .selectFrom('workstations')
    .select(['id', 'assetId'])
    .where('assetId', 'is not', null)
    .execute<Row>();
  const until = companyToday(new Date(from + AHEAD_DAYS * 86_400_000));
  for (const block of await blocksOf(tx, stations, until))
    busy.set(block.stationId, [
      ...(busy.get(block.stationId) ?? []),
      {
        from: minutesOf(Date.parse(block.from)),
        to: minutesOf(Date.parse(block.to)),
      },
    ]);
  return busy;
}

/** "Tự xếp lịch": every operation not begun and not typed, from the day the order starts, and never before now. */
export async function schedule(
  tx: DatabaseConnection,
  orderId: string,
  userId: string,
): Promise<void> {
  await lockPlans(tx);
  const order = await planned(tx, orderId);
  const start = Math.max(
    startOf(dateText(order.plannedStartDate) ?? companyToday()),
    minutesOf(Date.now()),
  );
  const steps = (await operationsOf(tx, [orderId])).get(orderId) ?? [];
  // Work begun or done stays where it is, and so do the hours a person typed.
  const held = steps.map((step) =>
    step.typed || step.status !== 'pending' ? runOf(step) : null,
  );
  const runs = layOut(
    steps.map((step, place) => ({
      station: step.stationId,
      minutes: step.minutes,
      before: step.before,
      held: held[place],
    })),
    start,
    await busyWithout(tx, orderId, momentOf(start).getTime()),
  );
  for (const [place, step] of steps.entries())
    if (step.status === 'pending' && !step.typed)
      await putStep(
        tx,
        orderId,
        step,
        {
          startsAt: momentOf(runs[place].from),
          endsAt: momentOf(runs[place].to),
          typed: false,
        },
        userId,
      );
}

/** The start of the order moved: hours laid out before go with it. An order never laid out stays so, and typed hours stay. */
export async function moved(
  tx: DatabaseConnection,
  orderId: string,
  userId: string,
): Promise<void> {
  const steps = (await operationsOf(tx, [orderId])).get(orderId) ?? [];
  if (
    steps.some(
      (step) => step.status === 'pending' && !step.typed && step.startsAt,
    )
  )
    await schedule(tx, orderId, userId);
}
