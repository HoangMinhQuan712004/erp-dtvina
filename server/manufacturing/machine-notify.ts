/**
 * "Máy ngừng": who works on the orders a stopped machine holds up is told (noi-9). The notice is written into the outbox in the
 * transaction of the stop and sent with `notify()` after it: one message a person, naming the machine, why, and their orders.
 */
import type {
  NotificationService,
  NotificationTemplateDefinition,
} from '@nocobase/app-plugin-notification/server';
import type { DatabaseConnection } from '@nocobase/db';

import { isIdempotencyConflict, type Translate } from '../approval/notify.js';
import type { NoticeOutbox } from '../approval/outbox.js';
import type { ScenarioSpec } from '../notification-settings/service.js';
import { APP_NAMESPACE } from '../providers/audit.js';

export const MACHINE_STOPPED_KIND = 'erp2.manufacturing.machineStopped';

export interface MachineStoppedNotice {
  readonly key: string;
  readonly userId: string;
  readonly stationId: string;
  readonly machine: string;
  readonly reason: string;
  /** The numbers of the orders of this person, joined. */
  readonly orders: string;
  readonly path: string;
}

type Row = Record<string, unknown>;
const words = (value: unknown): string =>
  typeof value === 'string' ? value : '';

export interface AffectedOrder {
  readonly id: string;
  readonly number: string;
}

/**
 * Who is told of each order: who holds work on it (assigned to them); with nobody, the head of the unit the work waits at, else the
 * head of the unit of the person who holds the order. The person who reports the stop is left out.
 */
export async function peopleOfOrders(
  tx: DatabaseConnection,
  orders: readonly AffectedOrder[],
  actorId: string,
): Promise<Map<string, AffectedOrder[]>> {
  const found = new Map<string, AffectedOrder[]>();
  const add = (userId: string, order: AffectedOrder): void => {
    if (userId === actorId) return;
    const list = found.get(userId) ?? [];
    if (!list.some((one) => one.id === order.id)) list.push(order);
    found.set(userId, list);
  };
  const headOfUnit = async (unitId: string): Promise<string> => {
    if (!unitId) return '';
    const unit = await tx.query
      .selectFrom('orgUnits')
      .select(['headId'])
      .where('id', '=', unitId)
      .executeTakeFirst<Row>();
    return words(unit?.headId);
  };
  for (const order of orders) {
    const work = await tx.query
      .selectFrom('workItems')
      .select(['assigneeId', 'holderUnitId'])
      .where('sourceType', '=', 'workOrder')
      .where('sourceId', '=', order.id)
      .where('status', 'in', ['assigned', 'queued'])
      .execute<Row>();
    const holders = work.map((item) => words(item.assigneeId)).filter(Boolean);
    if (holders.length) {
      for (const holder of holders) add(holder, order);
      continue;
    }
    let head = await headOfUnit(words(work[0]?.holderUnitId));
    if (!head) {
      const held = await tx.query
        .selectFrom('workOrders')
        .select(['ownerId'])
        .where('id', '=', order.id)
        .executeTakeFirst<Row>();
      const membership = await tx.query
        .selectFrom('orgMemberships')
        .select(['unitId'])
        .where('userId', '=', words(held?.ownerId))
        .where('isPrimary', '=', true)
        .executeTakeFirst<Row>();
      head = await headOfUnit(words(membership?.unitId));
      // An owner in no unit is told themselves: somebody must know.
      if (!head) head = words(held?.ownerId);
    }
    if (head) add(head, order);
  }
  return found;
}

/** Inside the transaction of the stop: one row a person, sent once it commits. */
export async function queueMachineStopped(
  tx: DatabaseConnection,
  outbox: NoticeOutbox,
  stop: {
    readonly stationId: string;
    readonly machine: string;
    readonly reason: string;
    readonly orders: readonly AffectedOrder[];
    readonly actorId: string;
  },
): Promise<void> {
  const people = await peopleOfOrders(tx, stop.orders, stop.actorId);
  const at = Date.now();
  const notices: MachineStoppedNotice[] = [...people].map(
    ([userId, orders]) => ({
      key: `machine:${stop.stationId}:${at}:${userId}`,
      userId,
      stationId: stop.stationId,
      machine: stop.machine,
      reason: stop.reason,
      orders: orders.map((order) => order.number).join(', '),
      path:
        orders.length === 1
          ? `/manufacturing/work-orders/${orders[0].id}`
          : '/manufacturing/work-orders',
    }),
  );
  await outbox.write(
    tx,
    'machineStopped',
    `machine:${stop.stationId}`,
    notices,
  );
}

export function renderMachineStopped(
  data: { machine: string; reason: string; orders: string },
  t: Translate,
): { title: string; body: string } {
  return {
    title: t('manufacturingNotices.machineStopped.title', { ...data }),
    body: t('manufacturingNotices.machineStopped.body', { ...data }),
  };
}

const text = (key: string, defaultValue: string) => ({
  ns: APP_NAMESPACE,
  key: `manufacturingShort.notice.${key}`,
  defaultValue,
});
const SAMPLE = {
  machine: 'Máy ép số 3',
  reason: 'Hỏng bộ gia nhiệt',
  orders: 'LSX-2026-00011, LSX-2026-00016',
};

export function machineStoppedScenario(): ScenarioSpec {
  return {
    id: MACHINE_STOPPED_KIND,
    group: 'assignment',
    category: text('category', 'Manufacturing'),
    name: text('name', 'Machine stopped'),
    trigger: text('trigger', 'Somebody reports that a machine stopped'),
    recipients: text(
      'recipients',
      'Who holds work on the orders that need the machine, else the head of the unit',
    ),
    channels: ['inbox'],
  };
}

export interface MachineNotifierDependencies {
  readonly notifications: () => NotificationService | undefined;
  readonly translator: () => Promise<Translate>;
  readonly allowed: (userId: string) => Promise<boolean>;
  readonly logger?: { warn(bindings: object, message: string): void };
}

export function machineStoppedKind(
  locale: string,
  translator: () => Promise<Translate>,
): NotificationTemplateDefinition {
  return {
    id: MACHINE_STOPPED_KIND,
    contributor: 'erp2',
    contributorLabel: text('category', 'Manufacturing'),
    category: text('category', 'Manufacturing'),
    name: text('name', 'Machine stopped'),
    trigger: text('trigger', 'Somebody reports that a machine stopped'),
    recipients: text(
      'recipients',
      'Who holds work on the orders that need the machine, else the head of the unit',
    ),
    businessRule: text('rule', 'One message a person for each stop.'),
    locales: [locale],
    languagePolicy: text(
      'language',
      "Written in the application's default language.",
    ),
    variables: ['machine', 'reason', 'orders'].map((name) => ({
      name,
      description: text(`variables.${name}`, name),
    })),
    channels: { 'in-app': 'required' },
    content: async ({ data }) =>
      renderMachineStopped(data as unknown as typeof SAMPLE, await translator()),
    sample: SAMPLE,
  };
}

/** Called by the notice outbox; answers the keys it handed over, so the others are tried again. */
export async function deliverMachineStopped(
  deps: MachineNotifierDependencies,
  notices: readonly MachineStoppedNotice[],
): Promise<string[]> {
  const service = deps.notifications();
  if (!service) return [];
  const delivered: string[] = [];
  for (const notice of notices) {
    try {
      if (await deps.allowed(notice.userId))
        await service.notify(MACHINE_STOPPED_KIND, {
          to: [notice.userId],
          data: {
            machine: notice.machine,
            reason: notice.reason,
            orders: notice.orders,
          },
          target: { type: 'route', path: notice.path },
          source: { type: MACHINE_STOPPED_KIND, referenceId: notice.stationId },
          idempotencyKey: notice.key,
        });
      delivered.push(notice.key);
    } catch (error) {
      if (isIdempotencyConflict(error)) {
        delivered.push(notice.key);
        continue;
      }
      deps.logger?.warn(
        { key: notice.key, error: (error as Error).message },
        'machine stopped notice not queued',
      );
    }
  }
  return delivered;
}
