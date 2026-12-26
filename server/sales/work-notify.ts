/**
 * The owner of a work order is told when a change of a sales order stopped or changed it (#271). The person at the order
 * may hold no right on the work order, so the screen's comment cannot reach the owner: this notice covers those, and a
 * draft that was removed. Written into the outbox in the transaction of the change and sent after it.
 */
import type {
  NotificationService,
  NotificationTemplateDefinition,
} from '@nocobase/app-plugin-notification/server';

import { isIdempotencyConflict, type Translate } from '../approval/notify.js';
import type { ScenarioSpec } from '../notification-settings/service.js';
import { APP_NAMESPACE } from '../providers/audit.js';

export const ORDER_WORK_KIND = 'erp2.manufacturing.salesOrderChanged';

export type OrderStep = 'cancel' | 'close' | 'change';

export interface OrderWorkNotice {
  readonly key: string;
  readonly userId: string;
  readonly orderId: string;
  readonly step: OrderStep;
  /** The number of the sales order. */
  readonly order: string;
  readonly actor: string;
  /** The numbers of this person's work orders, joined; empty for a draft without one. */
  readonly orders: string;
  readonly path: string;
}

export function renderOrderWork(
  data: { step: OrderStep; order: string; actor: string; orders: string },
  t: Translate,
): { title: string; body: string } {
  const key = `manufacturingNotices.salesOrderChanged.${data.step}`;
  return {
    title: t(`${key}.title`, { ...data }),
    body: t(`${key}.body`, { ...data }),
  };
}

const text = (key: string, defaultValue: string) => ({
  ns: APP_NAMESPACE,
  key: `manufacturingShort.orderNotice.${key}`,
  defaultValue,
});
const category = {
  ns: APP_NAMESPACE,
  key: 'manufacturingShort.notice.category',
  defaultValue: 'Manufacturing',
};
const name = text('name', 'Sales order changed a work order');
const trigger = text(
  'trigger',
  'A change of a sales order stops or lowers a work order',
);
const recipients = text('recipients', 'Who keeps the work order');
const SAMPLE = {
  step: 'cancel' as OrderStep,
  order: 'DBH-2026-00040',
  actor: 'Nguyễn Minh',
  orders: 'LSX-2026-00028',
};

export function orderWorkScenario(): ScenarioSpec {
  return {
    id: ORDER_WORK_KIND,
    group: 'assignment',
    category,
    name,
    trigger,
    recipients,
    channels: ['inbox'],
  };
}

export function orderWorkKind(
  locale: string,
  translator: () => Promise<Translate>,
): NotificationTemplateDefinition {
  return {
    id: ORDER_WORK_KIND,
    contributor: 'erp2',
    contributorLabel: category,
    category,
    name,
    trigger,
    recipients,
    businessRule: text('rule', 'One message a person for each change.'),
    locales: [locale],
    languagePolicy: {
      ns: APP_NAMESPACE,
      key: 'manufacturingShort.notice.language',
      defaultValue: "Written in the application's default language.",
    },
    variables: ['step', 'order', 'actor', 'orders'].map((variable) => ({
      name: variable,
      description: text(`variables.${variable}`, variable),
    })),
    channels: { 'in-app': 'required' },
    content: async ({ data }) =>
      renderOrderWork(data as unknown as typeof SAMPLE, await translator()),
    sample: SAMPLE,
  };
}

/** Called by the notice outbox; answers the keys it handed over, so the others are tried again. */
export async function deliverOrderWork(
  deps: {
    readonly notifications: () => NotificationService | undefined;
    readonly allowed: (userId: string) => Promise<boolean>;
    readonly logger?: { warn(bindings: object, message: string): void };
  },
  notices: readonly OrderWorkNotice[],
): Promise<string[]> {
  const service = deps.notifications();
  if (!service) return [];
  const delivered: string[] = [];
  for (const notice of notices) {
    try {
      if (await deps.allowed(notice.userId))
        await service.notify(ORDER_WORK_KIND, {
          to: [notice.userId],
          data: {
            step: notice.step,
            order: notice.order,
            actor: notice.actor,
            orders: notice.orders,
          },
          target: { type: 'route', path: notice.path },
          source: { type: ORDER_WORK_KIND, referenceId: notice.orderId },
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
        'sales order work notice not queued',
      );
    }
  }
  return delivered;
}
