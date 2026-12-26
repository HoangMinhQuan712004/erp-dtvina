import type { UserAdministrationService } from '@nocobase/app-plugin-authentication/server';
import type {
  NotificationService,
  NotificationTemplateDefinition,
} from '@nocobase/app-plugin-notification/server';
import type { WebPushService } from '@nocobase/app-plugin-notification-web-push/server';
import type { I18nRuntime } from '@nocobase/i18n';

import type {
  ChannelKey,
  NotificationSettingsService,
  ScenarioSpec,
} from '../notification-settings/service.js';
import { APP_NAMESPACE } from '../providers/audit.js';
import { clientWord } from '../shared/client-words.js';

/**
 * What the approval engine tells people (approval.md, "Thông báo"). One notice is one recipient and one event; its
 * key is the notification's idempotency key, so sending it again (the sweep does, for a notice a crash left unsent) has
 * effect once. Content is only the document type, its number, who sent it and what to do: never a field value, since
 * a notification is kept and does not hide itself by permission.
 */
export const NOTICE_KINDS = [
  'assigned',
  'forwarded',
  'consulted',
  'reminder',
  'returned',
  'stepApproved',
  'approved',
  'delegation',
] as const;
export type NoticeKind = (typeof NOTICE_KINDS)[number];

/**
 * The table of approval.md: the channels each notice is built for. Everything goes to the Inbox, browser push and
 * email, except the news for the submitter that a step or the whole document was approved (no email). System settings › Thông báo turns them off per kind or per channel.
 */
export const APPROVAL_CHANNELS: Readonly<
  Record<NoticeKind, readonly ChannelKey[]>
> = {
  assigned: ['inbox', 'push', 'email'],
  forwarded: ['inbox', 'push', 'email'],
  consulted: ['inbox', 'push', 'email'],
  reminder: ['inbox', 'push', 'email'],
  returned: ['inbox', 'push', 'email'],
  stepApproved: ['inbox', 'push'],
  approved: ['inbox', 'push'],
  delegation: ['inbox', 'push', 'email'],
};

export const approvalScenarioId = (kind: NoticeKind): string =>
  `erp2.approval.${kind}`;

/** The channels a notice goes through now: its table, narrowed by the settings when they are there. */
export async function gateOf(
  settings: NotificationSettingsService | undefined,
  scenarioId: string,
  built: readonly ChannelKey[],
  /** The person the notice is for: their own "off" for a channel is honoured (Personal settings › Thông báo). */
  userId?: string,
): Promise<Record<ChannelKey, boolean>> {
  const open = settings
    ? await settings.gate(scenarioId, userId)
    : { inbox: true, push: true, email: true };
  return {
    inbox: built.includes('inbox') && open.inbox,
    push: built.includes('push') && open.push,
    email: built.includes('email') && open.email,
  };
}

export interface NoticeVariables {
  /** The document type's title in the message language, or its key. */
  readonly type: string;
  readonly number: string;
  readonly submitter: string;
  /** Who added, transferred, consulted or returned. */
  readonly actor?: string;
  /** Who the document waits for now, after a step passed. */
  readonly next?: string;
  /** The person a delegated task, or a delegation, comes from. */
  readonly from?: string;
  readonly start?: string;
  readonly end?: string;
}

export interface Notice {
  readonly key: string;
  readonly kind: NoticeKind;
  readonly userId: string;
  readonly variables: NoticeVariables;
  /** An application route without the deployment base path, such as `/inbox?approvalTask=…`. */
  readonly path: string;
  /** A task notice is not pushed once the task is no longer the recipient's to decide. */
  readonly taskId?: string;
}

export type Translate = (
  key: string,
  variables?: Record<string, string>,
) => string;

/** The one renderer of every channel and of the template directory's preview. Pure. */
export function renderNotice(
  kind: NoticeKind,
  variables: NoticeVariables,
  t: Translate,
): { title: string; body: string } {
  const vars: Record<string, string> = {
    type: variables.type,
    number: variables.number,
    submitter: variables.submitter,
    actor: variables.actor ?? '',
    next: variables.next ?? '',
    from: variables.from ?? '',
    start: variables.start ?? '',
    end: variables.end ?? '',
  };
  // Approved by time alone has nobody to name.
  const body = t(
    kind === 'approved' && !variables.actor
      ? 'approval.notices.approved.byTime'
      : `approval.notices.${kind}.body`,
    vars,
  );
  return {
    title: t(`approval.notices.${kind}.title`, vars),
    body:
      kind === 'assigned' && variables.from
        ? `${body} ${t('approval.notices.onBehalfOf', vars)}`
        : body,
  };
}

/** The time a delegation starts or ends, as the people of the application read it (Vietnam time). */
export function formatTime(value: Date, locale: string): string {
  // Midnight there (UTC+7) is a day with no hour of its own: only the day is written.
  const midnight = (value.getTime() + 7 * 3_600_000) % 86_400_000 < 60_000;
  return new Intl.DateTimeFormat(locale, {
    timeZone: 'Asia/Ho_Chi_Minh',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    ...(midnight ? {} : { hour: '2-digit', minute: '2-digit' }),
  }).format(value);
}

const EMAIL_TYPES = new Set(['email', 'smtp', 'resend']);

export interface ApprovalChannels {
  readonly inbox?: string;
  readonly push?: string;
  readonly email?: string;
}

/** The configured channels the notices use, by type: the first in-app, web push and email channel that is not off. */
export function channelsOf(
  config:
    | {
        readonly channels?: Readonly<
          Record<
            string,
            {
              readonly type?: string;
              readonly provider?: string;
              readonly enabled?: boolean;
            }
          >
        >;
      }
    | undefined,
): ApprovalChannels {
  const result: { inbox?: string; push?: string; email?: string } = {};
  for (const [name, channel] of Object.entries(config?.channels ?? {})) {
    if (channel.enabled === false) continue;
    const type = channel.type ?? channel.provider ?? '';
    if (type === 'in-app') result.inbox ??= name;
    else if (type === 'web-push') result.push ??= name;
    else if (EMAIL_TYPES.has(type)) result.email ??= name;
  }
  return result;
}

export interface NotifierDependencies {
  readonly notifications: () => NotificationService | undefined;
  readonly webPush: () => WebPushService | undefined;
  readonly users: () => UserAdministrationService | undefined;
  readonly i18n: () => I18nRuntime | undefined;
  readonly channels: ApprovalChannels;
  /** `/main`: web push URLs carry it; in-app routes do not. */
  readonly basePath: string;
  /** `https://erp.example.com`: email links; none without it. */
  readonly publicOrigin?: string;
  readonly locale: string;
  readonly logger?: {
    warn(bindings: object, message: string): void;
    info?(bindings: object, message: string): void;
  };
  /** System settings › Thông báo: the switches and the rewritten words. */
  readonly settings?: () => NotificationSettingsService | undefined;
}

/**
 * The notification plugin's answer to a key it already logged for a different request
 * (`NotificationIdempotencyConflictError`): that notice was queued once, which is all its key promises.
 */
export function isIdempotencyConflict(error: unknown): boolean {
  return (
    !!error &&
    typeof error === 'object' &&
    (error as { code?: unknown }).code === 'IDEMPOTENCY_KEY_CONFLICT'
  );
}

/** The name of the push hook: it checks again, on every attempt, that a task notice still concerns its recipient. */
export const PUSH_HOOK = 'erp2.approval';

export class ApprovalNotifier {
  constructor(private readonly deps: NotifierDependencies) {}

  get configured(): boolean {
    return !!(
      this.deps.channels.inbox ||
      this.deps.channels.push ||
      this.deps.channels.email
    );
  }

  get channels(): ApprovalChannels {
    return this.deps.channels;
  }

  get locale(): string {
    return this.deps.locale;
  }

  get settings(): NotificationSettingsService | undefined {
    return this.deps.settings?.();
  }

  /**
   * A translator in the message language; the keys are the application's server locale files, except the words an
   * administrator rewrote in System settings › Thông báo, which answer for their keys.
   */
  async translator(locale = this.deps.locale): Promise<Translate> {
    const i18n = this.deps.i18n();
    if (!i18n) return (key) => key;
    await i18n.ensureLocaleLoaded(locale);
    const t = i18n.i18n.getFixedT(locale, APP_NAMESPACE);
    // Plain text in every channel: names are not HTML-escaped (the email is `text`, the inbox renders as text).
    const base: Translate = (key, variables) =>
      String(
        t(key, { ...(variables ?? {}), interpolation: { escapeValue: false } }),
      );
    const settings = this.settings;
    return settings ? settings.translator(base, locale) : base;
  }

  /** A translator without the rewritten words: type titles and other text that is not a notice's words. */
  async plainTranslator(): Promise<Translate> {
    const i18n = this.deps.i18n();
    if (!i18n) return (key) => key;
    await i18n.ensureLocaleLoaded(this.deps.locale);
    const t = i18n.i18n.getFixedT(this.deps.locale, APP_NAMESPACE);
    return (key, variables) => String(t(key, variables ?? {}));
  }

  /** A type's title in the message language; its key when the server locale files do not name it. */
  async typeTitle(titleKey: string, typeKey: string): Promise<string> {
    const t = await this.plainTranslator();
    const text = t(titleKey);
    if (text && text !== titleKey) return text;
    // The title of a catalog or a document type is among the client's words, which the server files do not repeat.
    return (await clientWord(this.deps.locale, titleKey)) ?? typeKey;
  }

  /**
   * Hands each notice to the notification service; returns the keys it accepted, and those already in the
   * notification log (B1a). A notice that fails to queue stays unsent and is tried again (the outbox, the sweep).
   * Called after the step's transaction committed, from the outbox's job or the sweep, never inside a transaction.
   */
  async deliver(notices: readonly Notice[]): Promise<string[]> {
    const service = this.deps.notifications();
    if (!service || !notices.length || !this.configured) return [];
    const t = await this.translator();
    const users = this.deps.users();
    const ids = [...new Set(notices.map((notice) => notice.userId))];
    const emails = new Map<string, string>();
    if (this.deps.channels.email && users)
      for (let at = 0; at < ids.length; at += 100) {
        const page = await users.list({
          userIds: ids.slice(at, at + 100),
          pageSize: 100,
          kind: 'person',
        });
        for (const user of page.items)
          if (user.email && !user.disabledAt) emails.set(user.id, user.email);
      }
    const delivered: string[] = [];
    for (const notice of notices) {
      try {
        const content = renderNotice(notice.kind, notice.variables, t);
        const messages: Record<string, object> = {};
        const { inbox, push, email } = this.deps.channels;
        // Asked when the notice is built and handed over (in the outbox's job): a channel switched off while the
        // notice still waits in the outbox is not used; once handed to the notification service, it goes.
        const open = await gateOf(
          this.settings,
          approvalScenarioId(notice.kind),
          APPROVAL_CHANNELS[notice.kind],
          notice.userId,
        );
        if (inbox && open.inbox)
          messages[inbox] = {
            to: notice.userId,
            title: content.title,
            body: content.body,
            target: { type: 'route', path: notice.path },
          };
        if (push && open.push) {
          const devices = await this.deps
            .webPush()
            ?.subscriptions.forUser(notice.userId)
            .catch(() => []);
          const enabled = (devices ?? []).filter((device) => device.enabled);
          if (enabled.length)
            messages[push] = {
              to: enabled.map((device) => ({
                id: device.id,
                userId: notice.userId,
              })),
              title: content.title,
              body: content.body,
              url: `${this.deps.basePath}${notice.path}`,
              dedupeKey: notice.key,
              beforeSend: {
                name: PUSH_HOOK,
                context: notice.taskId
                  ? { taskId: notice.taskId, userId: notice.userId }
                  : { userId: notice.userId },
              },
            };
        }
        const address = emails.get(notice.userId);
        if (email && address && open.email) {
          const link = this.deps.publicOrigin
            ? `${this.deps.publicOrigin}${this.deps.basePath}${notice.path}`
            : undefined;
          messages[email] = {
            to: address,
            subject: content.title,
            text: link ? `${content.body}\n\n${link}` : content.body,
          };
        }
        if (!Object.keys(messages).length) {
          delivered.push(notice.key);
          continue;
        }
        await service.send({
          idempotencyKey: notice.key,
          // The kind, so the log of System settings › Thông báo names it.
          source: {
            type: approvalScenarioId(notice.kind),
            referenceId: notice.taskId ?? notice.key,
          },
          messages,
        });
        delivered.push(notice.key);
      } catch (error) {
        // B1a: the key is already in the notification log with other content (a device added, words rewritten since
        // the first attempt). The notice had its effect; trying again would only conflict again, forever.
        if (isIdempotencyConflict(error)) {
          delivered.push(notice.key);
          this.deps.logger?.info?.(
            { key: notice.key },
            'approval notice already queued',
          );
          continue;
        }
        this.deps.logger?.warn(
          { key: notice.key, error: (error as Error).message },
          'approval notice not queued',
        );
      }
    }
    return delivered;
  }
}

/** Synthetic values for the template directory's preview: no real person or document. */
const SAMPLE: NoticeVariables = {
  type: 'Phiếu đề nghị',
  number: 'PDN-2026-00042',
  submitter: 'Nguyễn Văn A',
  actor: 'Trần Thị B',
  next: 'Phạm Văn D',
  from: 'Lê Văn C',
  start: '01/12/2026 08:00',
  end: '05/12/2026 17:00',
};
const PLACEHOLDERS: NoticeVariables = {
  type: '{{type}}',
  number: '{{number}}',
  submitter: '{{submitter}}',
  actor: '{{actor}}',
  next: '{{next}}',
  from: '{{from}}',
  start: '{{start}}',
  end: '{{end}}',
};

const text = (key: string, defaultValue: string) => ({
  ns: APP_NAMESPACE,
  key,
  defaultValue,
});

const SCENARIO_NAMES: Record<NoticeKind, [string, string, string]> = {
  assigned: [
    'New approval task',
    'A level starts, or the person before in a sequential group approved',
    'The approver who receives the task (or the person they delegated to)',
  ],
  forwarded: [
    'Approval task added or transferred',
    'An approver adds someone after or with them, transfers their task, or a task is escalated',
    'The person added or transferred to',
  ],
  consulted: [
    'Opinion requested',
    'An approver asks someone for an opinion before deciding',
    'The person asked',
  ],
  reminder: [
    'Approval due soon',
    'A pending task reaches the reminder time of its level',
    'The approver holding the task',
  ],
  returned: [
    'Document returned',
    'A level rejects the document back to the submitter',
    'The person who submitted it',
  ],
  stepApproved: [
    'A step approved the document',
    'A step passes and the document still waits for another one',
    'The person who submitted it',
  ],
  approved: [
    'Document approved',
    'The last level approves the document (Inbox and push)',
    'The person who submitted it',
  ],
  delegation: [
    'Approval delegation starts',
    'A delegation reaches its start time',
    'The person who receives the delegated approvals',
  ],
};

/** The scenarios of the template directory (`.agents/rules/notification-templates.md`), one per notice kind. */
export function templateDefinitions(
  notifier: ApprovalNotifier,
  /** The configured channels among those a kind is built for, so the directory lists what is really sent. */
  channels: (
    built: readonly ChannelKey[],
  ) => ReturnType<
    Extract<NotificationTemplateDefinition['channels'], () => unknown>
  >,
): NotificationTemplateDefinition[] {
  return NOTICE_KINDS.map((kind) => {
    const [name, trigger, recipients] = SCENARIO_NAMES[kind];
    return {
      id: `erp2.approval.${kind}`,
      contributor: 'erp2',
      contributorLabel: text('approval.templates.contributor', 'Approvals'),
      category: text('approval.templates.category', 'Approvals'),
      name: text(`approval.templates.${kind}.name`, name),
      trigger: text(`approval.templates.${kind}.trigger`, trigger),
      recipients: text(`approval.templates.${kind}.recipients`, recipients),
      businessRule: text(
        'approval.templates.businessRule',
        'Sent whenever a document type has an approval flow; only the document type, its number, who sent it and what to do, never a field value.',
      ),
      locales: [notifier.locale],
      languagePolicy: text(
        'approval.templates.languagePolicy',
        "Written in the application's default language for every recipient.",
      ),
      variables: [
        {
          name: 'type',
          description: text(
            'approval.templates.variables.type',
            'Document type',
          ),
        },
        {
          name: 'number',
          description: text(
            'approval.templates.variables.number',
            'Document number',
          ),
        },
        {
          name: 'submitter',
          description: text(
            'approval.templates.variables.submitter',
            'Who sent it for approval',
          ),
        },
        {
          name: 'actor',
          description: text(
            'approval.templates.variables.actor',
            'Who added, transferred, consulted or returned',
          ),
        },
        {
          name: 'next',
          description: text(
            'approval.templates.variables.next',
            'Who it waits for now',
          ),
        },
        {
          name: 'from',
          description: text(
            'approval.templates.variables.from',
            'Who delegated',
          ),
        },
      ],
      channels: () => channels(APPROVAL_CHANNELS[kind]),
      render: async (locale, example) => {
        const t = await notifier.translator(locale);
        return renderNotice(
          kind,
          example === 'sample' ? SAMPLE : PLACEHOLDERS,
          t,
        );
      },
    } satisfies NotificationTemplateDefinition;
  });
}

/** The variables each kind's words may use: the ones its notice fills in. */
const KIND_VARIABLES: Record<NoticeKind, readonly (keyof NoticeVariables)[]> = {
  assigned: ['type', 'number', 'submitter', 'from'],
  forwarded: ['type', 'number', 'submitter', 'actor'],
  consulted: ['type', 'number', 'submitter', 'actor'],
  reminder: ['type', 'number', 'submitter'],
  returned: ['type', 'number', 'submitter', 'actor'],
  stepApproved: ['type', 'number', 'submitter', 'actor', 'next'],
  approved: ['type', 'number', 'submitter', 'actor'],
  delegation: ['from', 'start', 'end'],
};

const VARIABLE_NAMES: Record<keyof NoticeVariables, string> = {
  type: 'Document type',
  number: 'Document number',
  submitter: 'Who sent it for approval',
  actor: 'Who added, transferred, consulted or returned',
  next: 'Who it waits for now',
  from: 'Who delegated',
  start: 'Delegation start',
  end: 'Delegation end',
};

/** The kinds of System settings › Thông báo (notification-settings.md), one per notice kind. */
export function approvalScenarios(): ScenarioSpec[] {
  return NOTICE_KINDS.map((kind) => {
    const [name, trigger, recipients] = SCENARIO_NAMES[kind];
    return {
      id: approvalScenarioId(kind),
      group: 'approval',
      category: text('approval.templates.category', 'Approvals'),
      name: text(`approval.templates.${kind}.name`, name),
      trigger: text(`approval.templates.${kind}.trigger`, trigger),
      recipients: text(`approval.templates.${kind}.recipients`, recipients),
      channels: APPROVAL_CHANNELS[kind],
      content: {
        titleKey: `approval.notices.${kind}.title`,
        bodyKey: `approval.notices.${kind}.body`,
        variables: KIND_VARIABLES[kind].map((variable) => ({
          name: variable,
          description: text(
            `approval.templates.variables.${variable}`,
            VARIABLE_NAMES[variable],
          ),
          sample: SAMPLE[variable] ?? '',
        })),
        // "(uỷ quyền từ …)" is part of the body (renderNotice), so every channel of the kind carries it; the link only
        // the email (deliver).
        appended: [
          ...(kind === 'assigned'
            ? [
                {
                  text: text(
                    'notificationSettings.appended.onBehalfOf',
                    '"(delegated by …)" when the task comes through a delegation',
                  ),
                  channels: APPROVAL_CHANNELS[kind],
                },
              ]
            : []),
          ...(APPROVAL_CHANNELS[kind].includes('email')
            ? [
                {
                  text: text(
                    'notificationSettings.appended.emailLink',
                    'The link that opens it, at the end of the email',
                  ),
                  channels: ['email' as const],
                },
              ]
            : []),
        ],
        sample: (t) => renderNotice(kind, SAMPLE, t),
      },
    } satisfies ScenarioSpec;
  });
}
