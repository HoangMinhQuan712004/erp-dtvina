import type { NotificationService } from '@nocobase/app-plugin-notification/server';
import type { I18nRuntime } from '@nocobase/i18n';

import {
  gateOf,
  isIdempotencyConflict,
  type Translate,
} from '../approval/notify.js';
import type {
  ChannelKey,
  NotificationSettingsService,
  ScenarioSpec,
} from '../notification-settings/service.js';
import { APP_NAMESPACE } from '../providers/audit.js';

/**
 * Two notices of the personal pages (ca-nhan-v4/ghi-chu.md):
 *
 * - M7 `erp2.apiKey.expiring`: a key of a person expires within 7 days. One notice per key and expiry date, to the
 *   key's owner, from a schedule that runs every few hours; the idempotency key (`keyId` + expiry) stops a second
 *   notice, so renewing the key (a new expiry) is the only thing that can raise another.
 * - M11 `erp2.account.adminReport`: "Báo quản trị" from a person who is in no unit, to the system administrators, at
 *   most one a day for the same person (the key carries the day).
 *
 * Both go to the Inbox only. They are plain kinds of System settings › Thông báo, so an administrator can switch them
 * off or reword them; a person's own "off" for the Inbox is honoured by `gateOf`.
 */
export const EXPIRING_ID = 'erp2.apiKey.expiring';
export const ADMIN_REPORT_ID = 'erp2.account.adminReport';
export const NOTICE_CHANNELS: readonly ChannelKey[] = ['inbox'];
/** A key is reminded of this many days before it expires. */
export const EXPIRY_NOTICE_DAYS = 7;
export const KEYS_PATH = '/me/api-keys';
export const USERS_PATH = '/settings/organization';

export type MeNoticeEvent =
  | 'apiKeyExpiring'
  | 'adminReport'
  | 'passwordReset'
  | 'emailChanged';

export interface MeNotice {
  /** The idempotency key: one notice per key. */
  readonly key: string;
  readonly userId: string;
  readonly event: MeNoticeEvent;
  readonly variables: Readonly<Record<string, string>>;
  readonly path: string;
  readonly reference: string;
}

/** Somebody else set the person's password or address (server/users/credentials.ts). */
const SCENARIO_IDS: Record<MeNoticeEvent, string> = {
  apiKeyExpiring: EXPIRING_ID,
  adminReport: ADMIN_REPORT_ID,
  passwordReset: 'erp2.account.passwordReset',
  emailChanged: 'erp2.account.emailChanged',
};
export const scenarioIdOf = (event: MeNoticeEvent): string =>
  SCENARIO_IDS[event];

/** The one renderer of the Inbox message and of the previews. Pure. */
export function renderMeNotice(
  event: MeNoticeEvent,
  variables: Readonly<Record<string, string>>,
  t: Translate,
): { title: string; body: string } {
  const vars = { ...variables };
  return {
    title: t(`meNotices.notices.${event}.title`, vars),
    body: t(`meNotices.notices.${event}.body`, vars),
  };
}

export interface MeNotifierDependencies {
  readonly notifications: () => NotificationService | undefined;
  readonly i18n: () => I18nRuntime | undefined;
  /** The configured in-app channel. */
  readonly inbox?: string;
  readonly locale: string;
  readonly settings?: () => NotificationSettingsService | undefined;
  readonly logger?: { warn(bindings: object, message: string): void };
}

export interface DeliverResult {
  /** Keys handed over now. */
  readonly sent: readonly string[];
  /** Keys the notification log already held: sent before, so nothing new went out. */
  readonly already: readonly string[];
}

export class MeNotifier {
  constructor(private readonly deps: MeNotifierDependencies) {}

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

  async deliver(notices: readonly MeNotice[]): Promise<DeliverResult> {
    const service = this.deps.notifications();
    const inbox = this.deps.inbox;
    const sent: string[] = [];
    const already: string[] = [];
    if (!service || !inbox) return { sent, already };
    const t = await this.translator();
    for (const notice of notices) {
      try {
        const open = await gateOf(
          this.deps.settings?.(),
          scenarioIdOf(notice.event),
          NOTICE_CHANNELS,
          notice.userId,
        );
        if (!open.inbox) continue;
        const content = renderMeNotice(notice.event, notice.variables, t);
        await service.send({
          idempotencyKey: notice.key,
          source: {
            type: scenarioIdOf(notice.event),
            referenceId: notice.reference,
          },
          messages: {
            [inbox]: {
              to: notice.userId,
              title: content.title,
              body: content.body,
              target: { type: 'route', path: notice.path },
            },
          },
        });
        sent.push(notice.key);
      } catch (error) {
        if (isIdempotencyConflict(error)) {
          already.push(notice.key);
          continue;
        }
        this.deps.logger?.warn(
          { key: notice.key, error: (error as Error).message },
          'personal notice not queued',
        );
      }
    }
    return { sent, already };
  }
}

const text = (key: string, defaultValue: string) => ({
  ns: APP_NAMESPACE,
  key,
  defaultValue,
});

const DEFAULTS: Record<MeNoticeEvent, readonly [string, string]> = {
  apiKeyExpiring: [
    'An API key is about to expire',
    'Seven days before a key of the person expires',
  ],
  adminReport: [
    'A person asks the administrators for help',
    'A person without a unit presses "Report to administrators"',
  ],
  passwordReset: [
    'Somebody else reset your password',
    'Another person sets a new password for the account',
  ],
  emailChanged: [
    'Somebody else changed your email address',
    "Another person changes the account's address",
  ],
};
const SAMPLES: Record<MeNoticeEvent, Record<string, string>> = {
  apiKeyExpiring: { name: 'Đồng bộ báo cáo', days: '7' },
  adminReport: { person: 'Đỗ Minh Khoa' },
  passwordReset: { person: 'Đỗ Minh Khoa' },
  emailChanged: { person: 'Đỗ Minh Khoa' },
};
const RECIPIENTS: Record<MeNoticeEvent, readonly [string, string]> = {
  apiKeyExpiring: ['recipients', 'The owner of the key'],
  adminReport: ['adminRecipients', 'System administrators'],
  passwordReset: ['accountRecipients', 'The owner of the account'],
  emailChanged: ['accountRecipients', 'The owner of the account'],
};

const words = (event: MeNoticeEvent) => ({
  category: text('meNotices.templates.category', 'Account'),
  name: text(`meNotices.templates.${event}.name`, DEFAULTS[event][0]),
  trigger: text(`meNotices.templates.${event}.trigger`, DEFAULTS[event][1]),
  recipients: text(
    `meNotices.templates.${RECIPIENTS[event][0]}`,
    RECIPIENTS[event][1],
  ),
});

/** The kinds of System settings › Thông báo. */
export function meNoticeScenarios(): ScenarioSpec[] {
  return (Object.keys(SCENARIO_IDS) as MeNoticeEvent[]).map((event) => ({
    id: scenarioIdOf(event),
    group: 'account',
    ...words(event),
    channels: NOTICE_CHANNELS,
    content: {
      titleKey: `meNotices.notices.${event}.title`,
      bodyKey: `meNotices.notices.${event}.body`,
      variables: Object.entries(SAMPLES[event]).map(([name, sample]) => ({
        name,
        description: text(`meNotices.templates.variables.${name}`, name),
        sample,
      })),
      appended: [],
      sample: (t: Translate) => renderMeNotice(event, SAMPLES[event], t),
    },
  }));
}
