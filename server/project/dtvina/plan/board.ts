import type { DatabaseConnection } from '@nocobase/db';
import type { Knex } from 'knex';

import { companyToday } from '../../../accounting/company-today.js';
import { text } from '../../../accounting/records.js';
import { maintenanceDue } from '../../../assets/reports.js';
import type { Balance } from '../order/balance.js';
import { openRepairs } from '../machines/facts.js';
import { minutesOf, momentOf, startOf, workTo } from './calendar.js';
import { clashesOf, planOrders, type PlanOrder } from './read.js';
import { operationsOf, runOf, type PlanOperation } from './store.js';

type Row = Record<string, unknown>;

/** From the opening of the workshop to its close. */
const A_DAY = 570;
const DAY = 86_400_000;

/** One operation of an unfinished work order with its hours. */
export interface BoardWork {
  readonly orderId: string;
  readonly number: string | null;
  readonly itemName: string;
  readonly priority: PlanOrder['priority'];
  readonly end: string | null;
  /** The order is late, or planned to end after its day. */
  readonly late: boolean;
  readonly place: number;
  readonly operationName: string;
  readonly stationId: string | null;
  readonly person: string | null;
  readonly from: string;
  readonly to: string;
  readonly status: PlanOperation['status'];
  /** Its machine has other work at the same hour. */
  readonly clash: boolean;
}
/** Hours a machine cannot work: a task of maintenance on its day, or a breakdown nobody has mended. */
export interface BoardBlock {
  readonly stationId: string;
  readonly kind: 'repair' | 'maintenance';
  readonly machine: string;
  readonly from: string;
  readonly to: string;
}
export interface Board {
  readonly works: readonly BoardWork[];
  readonly blocks: readonly BoardBlock[];
  readonly stations: readonly { readonly id: string; readonly name: string }[];
  /** The orders with an operation left that has no hours: they are not on the calendar, or not in full. */
  readonly unplanned: readonly {
    readonly type: 'workOrder';
    readonly id: string;
    readonly number: string | null;
  }[];
}

/** The days between two, both included, as the moments they begin and end at. */
export const windowOf = (
  from: string,
  to: string,
): { readonly from: number; readonly to: number } => ({
  from: Date.parse(`${from}T00:00:00+07:00`),
  to: Date.parse(`${to}T00:00:00+07:00`) + DAY,
});

async function blocksOf(
  tx: DatabaseConnection,
  stations: readonly Row[],
  until: string,
): Promise<BoardBlock[]> {
  const at = new Map<string, string[]>();
  for (const row of stations) {
    const asset = text(row.assetId);
    if (asset) at.set(asset, [...(at.get(asset) ?? []), String(row.id)]);
  }
  if (!at.size) return [];
  const today = companyToday();
  const whole = (day: string) => ({
    from: momentOf(startOf(day)).toISOString(),
    to: momentOf(startOf(day) + A_DAY).toISOString(),
  });
  const within = Math.round(
    (Date.parse(`${until}T00:00:00Z`) - Date.parse(`${today}T00:00:00Z`)) / DAY,
  );
  const { rows } = await maintenanceDue(await tx.client<Knex>(), {
    withinDays: Math.max(within, 0),
    limit: 1000,
  });
  const blocks = rows.flatMap((row): BoardBlock[] => {
    const due = text(row.nextDueDate);
    if (!due) return [];
    // Not done on its day, it is still to be done: today at the earliest.
    const day = due < today ? today : due;
    return (at.get(text(row.asset) ?? '') ?? []).map((stationId) => ({
      stationId,
      kind: 'maintenance' as const,
      machine: text(row.assetName) ?? '',
      ...whole(day),
    }));
  });
  for (const { assetId, machine, since } of await openRepairs(tx))
    for (const stationId of at.get(assetId) ?? [])
      blocks.push({
        stationId,
        kind: 'repair',
        machine,
        from: since ?? whole(today).from,
        to: whole(today).to,
      });
  // One machine once a day, however many tasks fall on it.
  return [
    ...new Map(
      blocks.map((block) => [
        `${block.stationId}|${block.kind}|${block.from}`,
        block,
      ]),
    ).values(),
  ];
}

/** "Lịch sản xuất": the work of these orders between two days, and what stops their machines. */
export async function boardOf(
  tx: DatabaseConnection,
  balance: Balance,
  seen: ReadonlySet<string>,
  days: { readonly from: string; readonly to: string },
): Promise<Board> {
  const frame = windowOf(days.from, days.to);
  const inside = (from: string, to: string): boolean =>
    Date.parse(from) < frame.to && Date.parse(to) > frame.from;
  const orders = await planOrders(tx, balance, seen);
  // Another order's work meets ours whether or not the person may open it.
  const steps = await operationsOf(tx, [...balance.work.keys()]);
  const clashes = clashesOf(steps, () => null);
  const works: BoardWork[] = [];
  const unplanned: Board['unplanned'][number][] = [];
  for (const order of orders) {
    const own = steps.get(order.id) ?? [];
    if (own.some((step) => step.status !== 'completed' && !runOf(step)))
      unplanned.push({ type: 'workOrder', id: order.id, number: order.number });
    for (const step of own) {
      const { startsAt } = step;
      if (!startsAt) continue;
      const to =
        step.endsAt ??
        momentOf(
          workTo(minutesOf(Date.parse(startsAt)), step.minutes),
        ).toISOString();
      if (!inside(startsAt, to)) continue;
      works.push({
        orderId: order.id,
        number: order.number,
        itemName: order.itemName,
        priority: order.priority,
        end: order.end,
        late: order.late !== null,
        place: step.place,
        operationName: step.operationName,
        stationId: step.stationId,
        person: step.person,
        from: startsAt,
        to,
        status: step.status,
        clash: clashes(order.id, step.place).length > 0,
      });
    }
  }
  const stations = await tx.query
    .selectFrom('workstations')
    .select(['id', 'name', 'assetId'])
    .orderBy('name')
    .execute<Row>();
  return {
    works,
    blocks: (await blocksOf(tx, stations, days.to)).filter(({ from, to }) =>
      inside(from, to),
    ),
    stations: stations.map((row) => ({
      id: String(row.id),
      name: text(row.name) ?? '',
    })),
    unplanned,
  };
}
