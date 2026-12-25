import type {
  NotificationService,
  NotificationTemplateDefinition,
} from '@nocobase/app-plugin-notification/server';
import type { WebPushService } from '@nocobase/app-plugin-notification-web-push/server';
import type { I18nRuntime } from '@nocobase/i18n';

import {
  gateOf,
  isIdempotencyConflict,
  type Translate,
} from '../approval/notify.js';
import { pushMessage } from '../notification-settings/push-message.js';
import type {
  ChannelKey,
  NotificationSettingsService,
  ScenarioSpec,
} from '../notification-settings/service.js';
import { APP_NAMESPACE } from '../providers/audit.js';
import type { CheckKey } from './checks.js';
import type { AlertEvent } from './service.js';

/**
 * What the system administrators are told when a check of Tình trạng hệ thống stays broken, and when it is over
 * (docs/design/cai-dat-gon.md, mục 5). The Inbox and web push. The words name the check, never an error message.
 */
export const SYSTEM_EVENTS: readonly AlertEvent[] = ['down', 'recovered'];
export const systemScenarioId = (event: AlertEvent): string =>
  `erp2.systemStatus.${event}`;
export const SYSTEM_CHANNELS: readonly ChannelKey[] = ['inbox', 'push'];
export const SYSTEM_STATUS_PATH = '/settings/system-status';

export interface SystemNotice {
  readonly key: string;
  readonly userId: string;
  readonly event: AlertEvent;
  readonly check: CheckKey;
}

interface Variables {
  readonly name: string;
  readonly detail: string;
}

/** The one renderer of the Inbox message and of the previews. Pure. */
export function renderSystemNotice(
  event: AlertEvent,
  variables: Variables,
  t: Translate,
): { title: string; body: string } {
  const vars = { ...variables };
  return {
    title: t(`systemStatus.notices.${event}.title`, vars),
    body: t(`systemStatus.notices.${event}.body`, vars),
  };
}

export interface SystemNotifierDependencies {
  readonly notifications: () => NotificationService | undefined;
  readonly i18n: () => I18nRuntime | undefined;
  /** The configured in-app channel. */
  readonly inbox?: string;
  /** The configured web push channel. */
  readonly push?: string;
  readonly webPush?: () => WebPushService | undefined;
  /** `/main`: web push URLs carry it. */
  readonly basePath?: string;
  readonly locale: string;
  readonly settings?: () => NotificationSettingsService | undefined;
  readonly logger?: { warn(bindings: object, message: string): void };
}

export class SystemNotifier {
  constructor(private readonly deps: SystemNotifierDependencies) {}

  get locale(): string {
    return this.deps.locale;
  }

  async translator(locale = this.deps.locale): Promise<Translate> {
    const i18n = this.deps.i18n();
    if (!i18n) return (key) => key;
    await i18n.ensureLocaleLoaded(locale);
    const t = i18n.i18n.getFixedT(locale, APP_NAMESPACE);
    const base: Translate = (key, variables) =>
      String(
        t(key, { ...(variables ?? {}), interpolation: { escapeValue: false } }),
      );
    const settings = this.deps.settings?.();
    return settings ? settings.translator(base, locale) : base;
  }

  /** Called by the notice outbox; answers the keys it handed over, so the others are tried again. */
  async deliver(notices: readonly SystemNotice[]): Promise<string[]> {
    const service = this.deps.notifications();
    const inbox = this.deps.inbox;
    if (!service) return [];
    // No in-app channel: there is nowhere to send them, and trying again would not change that.
    if (!inbox) return notices.map((notice) => notice.key);
    const t = await this.translator();
    const delivered: string[] = [];
    for (const notice of notices) {
      try {
        const open = await gateOf(
          this.deps.settings?.(),
          systemScenarioId(notice.event),
          SYSTEM_CHANNELS,
          notice.userId,
        );
        const push = open.push ? this.deps.push : undefined;
        if (!open.inbox && !push) {
          delivered.push(notice.key);
          continue;
        }
        const content = renderSystemNotice(
          notice.event,
          {
            name: t(`systemStatus.names.${notice.check}`),
            detail: t(`systemStatus.alerts.${notice.check}`),
          },
          t,
        );
        const messages: Record<string, object> = {};
        if (open.inbox)
          messages[inbox] = {
            to: notice.userId,
            title: content.title,
            body: content.body,
            target: { type: 'route', path: SYSTEM_STATUS_PATH },
          };
        if (push) {
          const message = await pushMessage(
            this.deps.webPush?.(),
            notice.userId,
            {
              title: content.title,
              body: content.body,
              url: `${this.deps.basePath ?? ''}${SYSTEM_STATUS_PATH}`,
              dedupeKey: notice.key,
            },
          );
          if (message) messages[push] = message;
        }
        if (Object.keys(messages).length)
          await service.send({
            idempotencyKey: notice.key,
            source: {
              type: systemScenarioId(notice.event),
              referenceId: notice.check,
            },
            messages,
          });
        delivered.push(notice.key);
      } catch (error) {
        if (isIdempotencyConflict(error)) {
          delivered.push(notice.key);
          continue;
        }
        this.deps.logger?.warn(
          { key: notice.key, error: (error as Error).message },
          'system status notice not queued',
        );
      }
    }
    return delivered;
  }
}

const text = (key: string, defaultValue: string) => ({
  ns: APP_NAMESPACE,
  key,
  defaultValue,
});

const DEFAULTS: Record<AlertEvent, readonly [string, string]> = {
  down: [
    'Something in the system is broken',
    'A check fails twice in a row (checked every 10 minutes)',
  ],
  recovered: ['A fault is over', 'A check reported as broken works again'],
};
const SAMPLE: Variables = {
  name: 'Sao lưu',
  detail: 'Sao lưu bị lỗi hoặc đã hơn 36 giờ chưa có bản mới.',
};
const VARIABLE_NAMES = ['name', 'detail'] as const;

const words = (event: AlertEvent) => ({
  category: text('systemStatus.templates.category', 'System'),
  name: text(`systemStatus.templates.${event}.name`, DEFAULTS[event][0]),
  trigger: text(`systemStatus.templates.${event}.trigger`, DEFAULTS[event][1]),
  recipients: text(
    'systemStatus.templates.recipients',
    'System administrators',
  ),
});

/** The kinds of System settings › Thông báo. */
export function systemStatusScenarios(): ScenarioSpec[] {
  return SYSTEM_EVENTS.map((event) => ({
    id: systemScenarioId(event),
    group: 'system',
    ...words(event),
    channels: SYSTEM_CHANNELS,
    administratorsOnly: true,
    content: {
      titleKey: `systemStatus.notices.${event}.title`,
      bodyKey: `systemStatus.notices.${event}.body`,
      variables: VARIABLE_NAMES.map((name) => ({
        name,
        description: text(`systemStatus.templates.variables.${name}`, name),
        sample: SAMPLE[name],
      })),
      appended: [],
      sample: (t: Translate) => renderSystemNotice(event, SAMPLE, t),
    },
  }));
}

/** The scenarios of the template directory (`.agents/rules/notification-templates.md`). */
export function systemTemplateDefinitions(
  notifier: SystemNotifier,
  channels: NotificationTemplateDefinition['channels'],
): NotificationTemplateDefinition[] {
  return SYSTEM_EVENTS.map(
    (event) =>
      ({
        id: systemScenarioId(event),
        contributor: 'erp2',
        contributorLabel: text('systemStatus.title', 'System status'),
        ...words(event),
        businessRule: text(
          'systemStatus.templates.businessRule',
          'One notice per fault, and one when it is over.',
        ),
        locales: [notifier.locale],
        languagePolicy: text(
          'systemStatus.templates.languagePolicy',
          "Written in the application's default language.",
        ),
        variables: VARIABLE_NAMES.map((name) => ({
          name,
          description: text(`systemStatus.templates.variables.${name}`, name),
        })),
        channels,
        render: async (locale: string, example: 'sample' | 'definition') =>
          renderSystemNotice(
            event,
            example === 'sample'
              ? SAMPLE
              : { name: '{{name}}', detail: '{{detail}}' },
            await notifier.translator(locale),
          ),
      }) satisfies NotificationTemplateDefinition,
  );
}
