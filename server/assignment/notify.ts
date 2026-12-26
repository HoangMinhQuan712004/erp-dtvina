import type { NotificationTemplateDefinition } from '@nocobase/app-plugin-notification/server';

import {
  gateOf,
  isIdempotencyConflict,
  type ApprovalNotifier,
  type NotifierDependencies,
  type Translate,
} from '../approval/notify.js';
import type {
  ChannelKey,
  ScenarioSpec,
} from '../notification-settings/service.js';
import { APP_NAMESPACE } from '../providers/audit.js';

/**
 * What work assignment tells people (assignment.md, "Thông báo"). One notice is one recipient and one move of an item;
 * its key is the notification's idempotency key. Content is only the type to create, the source type and number, and
 * the deadline: never a field value.
 */
export const WORK_NOTICE_KINDS = [
  'queued',
  'assigned',
  'returned',
  'takenBack',
  'cancelled',
  'dispatchOverdue',
  'workOverdue',
  'escalated',
  'supplied',
] as const;
export type WorkNoticeKind = (typeof WORK_NOTICE_KINDS)[number];

/**
 * The table of assignment.md: the channels each notice is built for. System settings › Thông báo turns them off per
 * kind or per channel.
 */
export const WORK_CHANNELS: Readonly<
  Record<WorkNoticeKind, readonly ChannelKey[]>
> = {
  queued: ['inbox', 'push'],
  assigned: ['inbox', 'push', 'email'],
  returned: ['inbox', 'push', 'email'],
  takenBack: ['inbox'],
  cancelled: ['inbox', 'push'],
  dispatchOverdue: ['inbox', 'push', 'email'],
  workOverdue: ['inbox', 'push', 'email'],
  escalated: ['inbox', 'push', 'email'],
  supplied: ['inbox', 'push'],
};

export const workScenarioId = (kind: WorkNoticeKind): string =>
  `erp2.assignment.${kind}`;

export interface WorkNoticeVariables {
  /** The type to create, in the message language. */
  readonly target: string;
  /** The source's type and number. */
  readonly source: string;
  readonly number: string;
  /** The unit whose queue it is in, or that gave it. */
  readonly unit: string;
  /** The deadline, or empty. */
  readonly due: string;
  /** Who returned or took it back. */
  readonly actor: string;
}

export interface WorkNotice {
  readonly key: string;
  readonly kind: WorkNoticeKind;
  readonly userId: string;
  readonly variables: WorkNoticeVariables;
  /**
   * What the Inbox row says instead of the template: the act and the other party, then the goods (mockup
   * `dv-q12`). Only in the app, where the reader may see the document; push and email keep to the template, which
   * never carries a field value.
   */
  readonly inbox?: { readonly title: string; readonly body: string };
  /** `/inbox?workItem=<id>`: opens the item in the Inbox. */
  readonly path: string;
  readonly itemId: string;
}

/** The one renderer of every channel and of the template directory's preview. Pure. */
export function renderWorkNotice(
  kind: WorkNoticeKind,
  variables: WorkNoticeVariables,
  t: Translate,
): { title: string; body: string } {
  // The type sits mid-sentence: "lập lệnh sản xuất", not "lập Lệnh sản xuất".
  const vars: Record<string, string> = {
    ...variables,
    target:
      variables.target.charAt(0).toLocaleLowerCase('vi') +
      variables.target.slice(1),
  };
  const body = t(`assignment.notices.${kind}.body`, vars);
  return {
    title: t(`assignment.notices.${kind}.title`, vars),
    body: variables.due ? `${body} ${t('assignment.notices.due', vars)}` : body,
  };
}

/** The name of the push hook: a notice about an item is pushed only while the item still concerns its recipient. */
export const WORK_PUSH_HOOK = 'erp2.assignment';

/**
 * Sends work notices on the channels the approval notices use (the first in-app, web push and email channel of
 * `notification.channels`), translated by the same translator, each channel as the table of assignment.md says.
 */
export class WorkNotifier {
  constructor(
    private readonly approval: ApprovalNotifier,
    private readonly deps: Pick<
      NotifierDependencies,
      | 'notifications'
      | 'webPush'
      | 'users'
      | 'basePath'
      | 'publicOrigin'
      | 'logger'
    >,
  ) {}

  get configured(): boolean {
    return this.approval.configured;
  }

  get locale(): string {
    return this.approval.locale;
  }

  translator(locale?: string): Promise<Translate> {
    return this.approval.translator(locale);
  }

  /**
   * The application's words without the rewritten ones: what a transaction may ask for. The rewritten words are read on
   * a connection of their own, which waits for the transaction that holds SQLite's only one until it times out.
   */
  plainTranslator(): Promise<Translate> {
    return this.approval.plainTranslator();
  }

  typeTitle(titleKey: string, typeKey: string): Promise<string> {
    return this.approval.typeTitle(titleKey, typeKey);
  }

  /**
   * Queues each notice; returns the keys accepted (and those already in the notification log). Called from the
   * notice outbox's job after the commit, never inside a transaction; a key left out is tried again by the outbox.
   */
  async deliver(notices: readonly WorkNotice[]): Promise<string[]> {
    const service = this.deps.notifications();
    if (!service || !notices.length || !this.configured) return [];
    const t = await this.translator();
    const { inbox, push, email } = this.approval.channels;
    const users = this.deps.users();
    const ids = [...new Set(notices.map((notice) => notice.userId))];
    const emails = new Map<string, string>();
    if (email && users)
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
        const content = renderWorkNotice(notice.kind, notice.variables, t);
        // Asked when the notice is built and handed over (in the outbox's job): a channel switched off while the
        // notice still waits in the outbox is not used; once handed to the notification service, it goes.
        const rule = await gateOf(
          this.approval.settings,
          workScenarioId(notice.kind),
          WORK_CHANNELS[notice.kind],
          notice.userId,
        );
        const messages: Record<string, object> = {};
        if (inbox && rule.inbox)
          messages[inbox] = {
            to: notice.userId,
            title: notice.inbox?.title ?? content.title,
            body: notice.inbox?.body ?? content.body,
            target: { type: 'route', path: notice.path },
          };
        if (push && rule.push) {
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
                name: WORK_PUSH_HOOK,
                context: { itemId: notice.itemId, userId: notice.userId },
              },
            };
        }
        const address = emails.get(notice.userId);
        if (email && address && rule.email) {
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
          source: {
            type: workScenarioId(notice.kind),
            referenceId: notice.itemId,
          },
          messages,
        });
        delivered.push(notice.key);
      } catch (error) {
        // B1a: already in the notification log with other content; it had its effect once.
        if (isIdempotencyConflict(error)) {
          delivered.push(notice.key);
          this.deps.logger?.info?.(
            { key: notice.key },
            'work notice already queued',
          );
          continue;
        }
        this.deps.logger?.warn(
          { key: notice.key, error: (error as Error).message },
          'work notice not queued',
        );
      }
    }
    return delivered;
  }
}

/** Synthetic values for the template directory's preview: no real person or document. */
const SAMPLE: WorkNoticeVariables = {
  target: 'Phiếu xuất kho',
  source: 'Đơn hàng',
  number: 'DH-2026-00042',
  unit: 'Phòng Kinh doanh',
  due: '25/11/2026 17:00',
  actor: 'Trần Thị B',
};
const PLACEHOLDERS: WorkNoticeVariables = {
  target: '{{target}}',
  source: '{{source}}',
  number: '{{number}}',
  unit: '{{unit}}',
  due: '{{due}}',
  actor: '{{actor}}',
};

const text = (key: string, defaultValue: string) => ({
  ns: APP_NAMESPACE,
  key,
  defaultValue,
});

const SCENARIO_NAMES: Record<WorkNoticeKind, [string, string, string]> = {
  queued: [
    'New work in the queue',
    'Work arrives in the queue of a unit that dispatches or shares its queue',
    "The unit's dispatchers, or every member of a shared queue",
  ],
  assigned: [
    'Queue work assigned',
    'A dispatcher, a direct assignment, auto assignment or a claim gives the work to someone',
    'The person who receives the work',
  ],
  returned: [
    'Work returned',
    'The person assigned gives the work back, with a reason',
    'The dispatchers of the unit that gave it',
  ],
  takenBack: [
    'Work taken back',
    'A dispatcher takes back work to give it to someone else (Inbox only)',
    'The person or unit that held it',
  ],
  cancelled: [
    'Work cancelled',
    'The source document is cancelled or closed before the work is done',
    'The person or unit that held it',
  ],
  dispatchOverdue: [
    'Work waiting to be dispatched',
    'Work stays in a queue past its dispatch deadline',
    "The unit's dispatchers",
  ],
  workOverdue: [
    'Work overdue',
    'Assigned work is not done by its deadline',
    'The person assigned',
  ],
  escalated: [
    'Overdue work escalated',
    'Work is still not dispatched or done one deadline after the reminder',
    'The head of the unit above (dispatch) or the dispatchers (work)',
  ],
  supplied: [
    'Goods ready for the work',
    'Goods come in and work that waited for them can be done',
    'The person assigned, else who may take it',
  ],
};

/** The scenarios of the template directory, one per notice kind. */
export function workTemplateDefinitions(
  notifier: WorkNotifier,
  channels: (
    built: readonly ChannelKey[],
  ) => ReturnType<
    Extract<NotificationTemplateDefinition['channels'], () => unknown>
  >,
): NotificationTemplateDefinition[] {
  const variable = (name: string, fallback: string) => ({
    name,
    description: text(`assignment.templates.variables.${name}`, fallback),
  });
  return WORK_NOTICE_KINDS.map((kind) => {
    const [name, trigger, recipients] = SCENARIO_NAMES[kind];
    return {
      id: `erp2.assignment.${kind}`,
      contributor: 'erp2',
      contributorLabel: text('assignment.templates.contributor', 'Work'),
      category: text('assignment.templates.category', 'Work assignment'),
      name: text(`assignment.templates.${kind}.name`, name),
      trigger: text(`assignment.templates.${kind}.trigger`, trigger),
      recipients: text(`assignment.templates.${kind}.recipients`, recipients),
      businessRule: text(
        'assignment.templates.businessRule',
        'Sent whenever a process step makes work; only the document types, the source number, the unit and the deadline, never a field value.',
      ),
      locales: [notifier.locale],
      languagePolicy: text(
        'assignment.templates.languagePolicy',
        "Written in the application's default language for every recipient.",
      ),
      variables: [
        variable('target', 'Document type to create'),
        variable('source', 'Source document type'),
        variable('number', 'Source document number'),
        variable('unit', 'Unit'),
        variable('due', 'Deadline'),
        variable('actor', 'Who returned or took it back'),
      ],
      channels: () => channels(WORK_CHANNELS[kind]),
      render: async (locale, example) => {
        const t = await notifier.translator(locale);
        return renderWorkNotice(
          kind,
          example === 'sample' ? SAMPLE : PLACEHOLDERS,
          t,
        );
      },
    } satisfies NotificationTemplateDefinition;
  });
}

const WORK_VARIABLES: Record<keyof WorkNoticeVariables, string> = {
  target: 'Document type to create',
  source: 'Source document type',
  number: 'Source document number',
  unit: 'Unit',
  due: 'Deadline',
  actor: 'Who returned or took it back',
};

/** The kinds of System settings › Thông báo (notification-settings.md), one per notice kind. */
export function workScenarios(): ScenarioSpec[] {
  return WORK_NOTICE_KINDS.map((kind) => {
    const [name, trigger, recipients] = SCENARIO_NAMES[kind];
    return {
      id: workScenarioId(kind),
      group: 'assignment',
      category: text('assignment.templates.category', 'Work assignment'),
      name: text(`assignment.templates.${kind}.name`, name),
      trigger: text(`assignment.templates.${kind}.trigger`, trigger),
      recipients: text(`assignment.templates.${kind}.recipients`, recipients),
      channels: WORK_CHANNELS[kind],
      content: {
        titleKey: `assignment.notices.${kind}.title`,
        bodyKey: `assignment.notices.${kind}.body`,
        variables: (
          Object.keys(WORK_VARIABLES) as (keyof WorkNoticeVariables)[]
        ).map((variable) => ({
          name: variable,
          description: text(
            `assignment.templates.variables.${variable}`,
            WORK_VARIABLES[variable],
          ),
          sample: SAMPLE[variable],
        })),
        // "Hạn …" is part of the body (renderWorkNotice), so every channel of the kind carries it; the link only the
        // email.
        appended: [
          {
            text: text(
              'notificationSettings.appended.due',
              '"Due …" when the work has a deadline',
            ),
            channels: WORK_CHANNELS[kind],
          },
          ...(WORK_CHANNELS[kind].includes('email')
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
        sample: (t) => renderWorkNotice(kind, SAMPLE, t),
      },
    } satisfies ScenarioSpec;
  });
}
