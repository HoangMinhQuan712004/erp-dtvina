import type {
  NotificationService,
  NotificationTemplateDefinition,
} from '@nocobase/app-plugin-notification/server';
import type { WebPushService } from '@nocobase/app-plugin-notification-web-push/server';
import { executeIdempotentMutation } from '@nocobase/app-server/router';
import {
  isUniqueConstraintViolation,
  type DatabaseConnection,
  type DatabaseManager,
} from '@nocobase/db';
import type { I18nRuntime } from '@nocobase/i18n';
import {
  createServiceToken,
  type ServiceToken,
} from '@nocobase/service-provider';

import { isIdempotencyConflict, type Translate } from '../approval/notify.js';
import type { AuditService } from '../audit/service.js';
import type { NoticeOutbox } from '../approval/outbox.js';
import { APP_NAMESPACE } from '../providers/audit.js';
import {
  NotificationSettingsError,
  type NotificationSettingsCaller,
  type ScenarioSpec,
} from './service.js';

/**
 * The reminder "turn on push notices on the device you use" (storage/ui-workflow/vong-3/cai-dat-5-man-v2, "Thông báo ›
 * Kênh gửi"; `.agents/rules/notifications.md`, "The reminder to turn on push"). One Inbox message to each enabled person
 * who has no device that receives push, sent with `notify()` through the notice outbox.
 *
 * The limit is one reminder a day for the whole company. It is the row of `notificationReminders`, taken by a
 * conditional update inside the sending transaction, so two processes or two clicks never both send. A second try
 * answers `REMINDER_RATE_LIMITED` with the seconds left.
 */
export const PUSH_REMINDER_KIND = 'erp2.push.reminder';
export const PUSH_REMINDER_TABLE = 'notificationReminders';
export const PUSH_REMINDER_COOLDOWN_MS = 24 * 60 * 60_000;
/** Where the Inbox message leads: the page where a person turns push on for this device. */
export const PUSH_REMINDER_PATH = '/me/push-devices';
export const PUSH_REMINDER_OPERATION = 'notificationSettings.pushReminder';

export interface PushReminderNotice {
  readonly key: string;
  readonly userId: string;
}

export interface PushReminderStatus {
  /** False when Web Push is not set up: there is nothing to remind people of. */
  readonly configured: boolean;
  /** Enabled people with no device that receives push. */
  readonly withoutDevice: number;
  readonly lastSentAt: string | null;
  readonly lastCount: number | null;
  /** When the next reminder may go; null when one may go now. */
  readonly nextAt: string | null;
}

export interface PushReminderResult {
  readonly count: number;
  readonly sentAt: string;
}

export interface PushReminderPerson {
  readonly id: string;
  readonly disabled: boolean;
}

export interface PushReminderDependencies {
  readonly database: DatabaseManager;
  readonly people: () => Promise<readonly PushReminderPerson[]>;
  readonly webPush: () => WebPushService | undefined;
  readonly notifications: () => NotificationService | undefined;
  readonly outbox: () => NoticeOutbox | undefined;
  readonly audit: () => AuditService | undefined;
  readonly i18n: () => I18nRuntime | undefined;
  readonly locale: string;
  readonly appName: string;
  readonly now?: () => number;
  readonly logger?: { warn(bindings: object, message: string): void };
}

/** The words of the message. Pure. */
export function renderPushReminder(t: Translate): {
  title: string;
  body: string;
} {
  return {
    title: t('notificationSettings.pushReminder.title'),
    body: t('notificationSettings.pushReminder.body'),
  };
}

export class PushReminderService {
  constructor(private readonly deps: PushReminderDependencies) {}

  get locale(): string {
    return this.deps.locale;
  }

  private now(): number {
    return this.deps.now?.() ?? Date.now();
  }

  async translator(locale = this.deps.locale): Promise<Translate> {
    const i18n = this.deps.i18n();
    if (!i18n) return (key) => key;
    await i18n.ensureLocaleLoaded(locale);
    const t = i18n.i18n.getFixedT(locale, APP_NAMESPACE);
    return (key, variables) =>
      String(
        t(key, { ...(variables ?? {}), interpolation: { escapeValue: false } }),
      );
  }

  /** The enabled people with no enabled device, for the whole company, and whether push is set up at all. */
  async missing(): Promise<{
    readonly configured: boolean;
    readonly ids: readonly string[];
  }> {
    const push = this.deps.webPush();
    const devices = push?.subscriptions.ready
      ? await push.subscriptions.enabled().catch(() => null)
      : null;
    if (!devices) return { configured: false, ids: [] };
    const owners = new Set(devices.map((device) => device.userId));
    const ids = (await this.deps.people())
      .filter((person) => !person.disabled && !owners.has(person.id))
      .map((person) => person.id);
    return { configured: true, ids };
  }

  private async lastRow(connection: DatabaseConnection): Promise<
    | {
        readonly lastSentAt: Date;
        readonly lastCount: number;
      }
    | undefined
  > {
    const row = await connection.query
      .selectFrom(PUSH_REMINDER_TABLE)
      .select(['lastSentAt', 'lastCount'])
      .where('kind', '=', PUSH_REMINDER_KIND)
      .executeTakeFirst<{ lastSentAt: unknown; lastCount: unknown }>();
    return row
      ? {
          lastSentAt: new Date(row.lastSentAt as string | Date),
          lastCount: Number(row.lastCount),
        }
      : undefined;
  }

  async status(): Promise<PushReminderStatus> {
    const [missing, row] = await Promise.all([
      this.missing(),
      this.lastRow(this.deps.database.connection()),
    ]);
    const next = row
      ? row.lastSentAt.getTime() + PUSH_REMINDER_COOLDOWN_MS
      : undefined;
    return {
      configured: missing.configured,
      withoutDevice: missing.ids.length,
      lastSentAt: row ? row.lastSentAt.toISOString() : null,
      lastCount: row ? row.lastCount : null,
      nextAt:
        next !== undefined && next > this.now()
          ? new Date(next).toISOString()
          : null,
    };
  }

  /**
   * Sends the reminder to everyone without a push device, once a day for the company. The limit, the notices and the
   * audit row commit together: a failure leaves no trace, and the click may be tried again.
   */
  async send(
    caller: NotificationSettingsCaller,
    operationKey: string,
  ): Promise<{ result: PushReminderResult; replayed: boolean }> {
    const connection = this.deps.database.connection();
    // Read before the transaction opens: the directory reads through the shared connection, and a transaction holds one.
    const missing = await this.missing();
    if (!missing.configured)
      throw new NotificationSettingsError(
        'PUSH_NOT_CONFIGURED',
        'Web Push is not set up, so there is nothing to remind people of.',
      );
    if (!missing.ids.length)
      throw new NotificationSettingsError(
        'NOTHING_TO_REMIND',
        'Everyone already has a device that receives push.',
      );
    const outcome = await executeIdempotentMutation<PushReminderResult>({
      connection,
      key: operationKey,
      principal: `${this.deps.appName}:${caller.userId}`,
      operation: PUSH_REMINDER_OPERATION,
      input: {},
      // The route checked `update` for this attempt and for a replay alike.
      authorize: () => undefined,
      authorizeReplay: () => undefined,
      execute: async (tx: DatabaseConnection) => {
        const at = new Date(this.now());
        await this.claim(tx, caller, at, missing.ids.length);
        const stamp = at.getTime();
        const notices: PushReminderNotice[] = missing.ids.map((userId) => ({
          key: `push-reminder:${stamp}:${userId}`,
          userId,
        }));
        const outbox = this.deps.outbox();
        if (outbox)
          await outbox.write(
            tx,
            'pushReminder',
            `pushReminder:${stamp}`,
            notices,
          );
        else
          tx.afterCommit(async () => {
            await this.deliver(notices);
          });
        await this.deps.audit()?.record(tx, {
          category: 'admin',
          action: 'notification.pushReminder',
          objectType: 'notification.settings',
          objectId: 'channel:push',
          objectLabel: 'push',
          changes: { fields: { reminded: { from: null, to: notices.length } } },
        });
        return { count: notices.length, sentAt: at.toISOString() };
      },
    });
    return { result: outcome.data, replayed: outcome.replayed };
  }

  /**
   * Takes the day's reminder: a conditional update of a row older than a day, or the first insert. Whoever loses finds
   * the row younger than a day (or the insert refused by the primary key) and answers with the time left.
   */
  private async claim(
    tx: DatabaseConnection,
    caller: NotificationSettingsCaller,
    at: Date,
    count: number,
  ): Promise<void> {
    const values = {
      lastSentAt: at,
      lastSentById: caller.userId,
      lastCount: count,
    };
    const updated = await tx.query
      .updateTable(PUSH_REMINDER_TABLE)
      .set(values)
      .where('kind', '=', PUSH_REMINDER_KIND)
      .where(
        'lastSentAt',
        '<=',
        new Date(at.getTime() - PUSH_REMINDER_COOLDOWN_MS),
      )
      .execute();
    if ((updated.updatedCount ?? 0) > 0) return;
    const row = await this.lastRow(tx);
    if (!row) {
      try {
        await tx.query
          .insertInto(PUSH_REMINDER_TABLE)
          .values({ kind: PUSH_REMINDER_KIND, ...values })
          .execute();
        return;
      } catch (error) {
        // Another process inserted the first row between our read and our insert: it has the day.
        if (!isUniqueConstraintViolation(error)) throw error;
      }
    }
    // No row yet and the insert refused: another process took the day a moment ago, so a whole day is left.
    const left = row
      ? row.lastSentAt.getTime() + PUSH_REMINDER_COOLDOWN_MS - at.getTime()
      : PUSH_REMINDER_COOLDOWN_MS;
    throw new NotificationSettingsError(
      'REMINDER_RATE_LIMITED',
      'A reminder already went out today; the next one can go in 24 hours.',
      { retryAfterSeconds: Math.max(1, Math.ceil(left / 1000)) },
    );
  }

  /** Called by the notice outbox; answers the keys it handed over, so the others are tried again. */
  async deliver(notices: readonly PushReminderNotice[]): Promise<string[]> {
    const service = this.deps.notifications();
    if (!service) return [];
    const delivered: string[] = [];
    for (const notice of notices) {
      try {
        await service.notify(PUSH_REMINDER_KIND, {
          to: [notice.userId],
          target: { type: 'route', path: PUSH_REMINDER_PATH },
          source: { type: PUSH_REMINDER_KIND, referenceId: notice.userId },
          idempotencyKey: notice.key,
        });
        delivered.push(notice.key);
      } catch (error) {
        if (isIdempotencyConflict(error)) {
          delivered.push(notice.key);
          continue;
        }
        this.deps.logger?.warn(
          { key: notice.key, error: (error as Error).message },
          'push reminder not queued',
        );
      }
    }
    return delivered;
  }
}

export const pushReminderToken: ServiceToken<PushReminderService> =
  createServiceToken<PushReminderService>(
    'erp2.notificationSettings.pushReminder',
  );

const text = (key: string, defaultValue: string) => ({
  ns: APP_NAMESPACE,
  key,
  defaultValue,
});

/** The kind of System settings › Thông báo: Inbox only, and the Inbox cannot be turned off for it. */
export function pushReminderScenario(): ScenarioSpec {
  return {
    id: PUSH_REMINDER_KIND,
    group: 'system',
    category: text('notificationSettings.pushReminder.category', 'System'),
    name: text(
      'notificationSettings.pushReminder.name',
      'Reminder to turn on push',
    ),
    trigger: text(
      'notificationSettings.pushReminder.trigger',
      'An administrator sends it from Notifications › Channels (once a day)',
    ),
    recipients: text(
      'notificationSettings.pushReminder.recipients',
      'People with no device that receives push',
    ),
    channels: ['inbox'],
    required: ['inbox'],
  };
}

/** The kind for `notify()`, and its entry in the template directory. */
export function pushReminderKind(
  reminder: PushReminderService,
): NotificationTemplateDefinition {
  return {
    id: PUSH_REMINDER_KIND,
    contributor: 'erp2',
    contributorLabel: text('notificationSettings.title', 'Notifications'),
    category: text('notificationSettings.pushReminder.category', 'System'),
    name: text(
      'notificationSettings.pushReminder.name',
      'Reminder to turn on push',
    ),
    trigger: text(
      'notificationSettings.pushReminder.trigger',
      'An administrator sends it from Notifications › Channels (once a day)',
    ),
    recipients: text(
      'notificationSettings.pushReminder.recipients',
      'People with no device that receives push',
    ),
    businessRule: text(
      'notificationSettings.pushReminder.businessRule',
      'At most one reminder a day for the whole company.',
    ),
    locales: [reminder.locale],
    languagePolicy: text(
      'notificationSettings.pushReminder.languagePolicy',
      "Written in the application's default language.",
    ),
    variables: [],
    channels: { 'in-app': 'required' },
    content: async ({ locale }) =>
      renderPushReminder(await reminder.translator(locale)),
    sample: {},
  };
}
