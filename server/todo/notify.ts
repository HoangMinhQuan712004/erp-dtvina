import type {
  NotificationService,
  NotificationTemplateDefinition,
} from '@nocobase/app-plugin-notification/server';
import type { WebPushService } from '@nocobase/app-plugin-notification-web-push/server';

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
import type { MentionNotifier } from '../record-page/notify.js';

/**
 * The two notices of Assign To (frappe/desk/form/assign_to.py `notify_assignment`): "<who> assigned a new task <type> <title> to you"
 * (action ASSIGN) and "Your assignment on <type> <title> has been removed by <who>" (CLOSE, sent when a ToDo is closed or cancelled).
 * Frappe sends neither when the assigner is the assignee or the assignee is disabled. The assignment's note goes with the first
 * (`email_content`). One notice per ToDo and kind; its key `todo:<id>:<kind>` is the notification's idempotency key. They go
 * to the Inbox and by web push, like a mention (docs/design/assign-to.md).
 *
 * A third kind, `ownerMoved`, is the one notice a person gets when records are handed to them with "Chuyển người phụ trách"
 * (owner, 2026-12-24): `author` is who handed them over, `type` the plural noun of the records ("khách hàng"), `number`
 * how many; one notice for the whole transfer, its key `owner:<operation key>`.
 *
 * A fourth, `madeForYou` (#240): somebody else made a paper that follows from one of the person's (a quotation quoted
 * again, the order of a quotation) and it stayed theirs; its key `madeFor:<record id>`.
 */
export const TODO_KINDS = [
  'assigned',
  'removed',
  'ownerMoved',
  'madeForYou',
] as const;
export type TodoNoticeKind = (typeof TODO_KINDS)[number];

export const todoScenarioId = (kind: TodoNoticeKind): string =>
  `erp2.todo.${kind}`;

export const TODO_CHANNELS: readonly ChannelKey[] = ['inbox', 'push'];

export interface TodoVariables {
  /** The record type's title in the message language, or its key. */
  readonly type: string;
  /** The record's number, or its code. */
  readonly number: string;
  /** The person who assigned, or who closed or removed it. */
  readonly author: string;
  /** The assignment's note, cut to {@link NOTE_MAX}; nothing for a removal. */
  readonly note: string;
}

export interface TodoNotice {
  readonly key: string;
  readonly kind: TodoNoticeKind;
  readonly userId: string;
  readonly todoId: string;
  readonly variables: TodoVariables;
  /** `/records/<type>/<id>`, without the deployment base path. */
  readonly path: string;
}

export const NOTE_MAX = 200;

/** The one renderer of every channel and of the template directory's preview. Pure. */
export function renderTodo(
  kind: TodoNoticeKind,
  variables: TodoVariables,
  t: Translate,
): { title: string; body: string } {
  const vars = { ...variables };
  return {
    title: t(`todo.notices.${kind}.title`, vars),
    body: t(`todo.notices.${kind}.body`, vars),
  };
}

export interface TodoNotifierDependencies {
  readonly notifications: () => NotificationService | undefined;
  readonly webPush: () => WebPushService | undefined;
  /** The mention notifier: its translator, channels, locale and type titles are the ones the ToDo notices use. */
  readonly base: MentionNotifier;
  /** `/main`: web push URLs carry it. */
  readonly basePath: string;
  readonly settings?: () => NotificationSettingsService | undefined;
  readonly logger?: { warn(bindings: object, message: string): void };
}

export class TodoNotifier {
  constructor(private readonly deps: TodoNotifierDependencies) {}

  get configured(): boolean {
    return this.deps.base.configured;
  }

  get locale(): string {
    return this.deps.base.locale;
  }

  translator(locale?: string): Promise<Translate> {
    return this.deps.base.translator(locale);
  }

  typeTitle(titleKey: string, typeKey: string): Promise<string> {
    return this.deps.base.typeTitle(titleKey, typeKey);
  }

  /**
   * Hands each notice to the notification service from the notice outbox's job after the transaction committed; returns the keys
   * it accepted, those with nothing to send and those already in the notification log. A key left out is tried again.
   */
  async deliver(notices: readonly TodoNotice[]): Promise<string[]> {
    const service = this.deps.notifications();
    if (!service || !notices.length || !this.configured) return [];
    const t = await this.translator();
    const delivered: string[] = [];
    const { inbox, push } = this.deps.base.channels;
    for (const notice of notices) {
      try {
        const content = renderTodo(notice.kind, notice.variables, t);
        const messages: Record<string, object> = {};
        const open = await gateOf(
          this.deps.settings?.(),
          todoScenarioId(notice.kind),
          TODO_CHANNELS,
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
            };
        }
        if (!Object.keys(messages).length) {
          delivered.push(notice.key);
          continue;
        }
        await service.send({
          idempotencyKey: notice.key,
          source: {
            type: todoScenarioId(notice.kind),
            referenceId: notice.todoId,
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
          'todo notice not queued',
        );
      }
    }
    return delivered;
  }
}

const SAMPLE: TodoVariables = {
  type: 'Phiếu kế toán',
  number: 'ACC-JV-2026-00042',
  author: 'Nguyễn Văn A',
  note: 'Kiểm tra số liệu trước thứ Sáu',
};
const PLACEHOLDERS: TodoVariables = {
  type: '{{type}}',
  number: '{{number}}',
  author: '{{author}}',
  note: '{{note}}',
};

const text = (key: string, defaultValue: string) => ({
  ns: APP_NAMESPACE,
  key,
  defaultValue,
});

const NAME: Record<TodoNoticeKind, [string, string]> = {
  assigned: [
    'Record assigned to you',
    'Someone assigns a record to a person (Assign To)',
  ],
  removed: [
    'Assignment removed or completed',
    'A ToDo of a record is closed or cancelled',
  ],
  ownerMoved: [
    'Records handed to you',
    'Someone hands records over to a person with "Chuyển người phụ trách"',
  ],
  madeForYou: [
    'A paper made for you',
    'Someone else makes a quotation or an order that follows from one the person holds',
  ],
};
const RECIPIENTS =
  'The person the record was assigned to, unless they assigned it to themselves or are disabled';
const RECIPIENTS_BY_KIND: Partial<Record<TodoNoticeKind, string>> = {
  ownerMoved:
    'The person who now holds the records, unless they handed them to themselves or are disabled',
  madeForYou:
    'The owner of the paper it follows from, unless they made it themselves or are disabled',
};

/** The scenarios of the template directory (`.agents/rules/notification-templates.md`). */
export function todoTemplateDefinitions(
  notifier: TodoNotifier,
  channels: NotificationTemplateDefinition['channels'],
): NotificationTemplateDefinition[] {
  return TODO_KINDS.map(
    (kind) =>
      ({
        id: todoScenarioId(kind),
        contributor: 'erp2',
        contributorLabel: text('todo.templates.contributor', 'Assign To'),
        category: text('todo.templates.category', 'Assign To'),
        name: text(`todo.templates.${kind}.name`, NAME[kind][0]),
        trigger: text(`todo.templates.${kind}.trigger`, NAME[kind][1]),
        recipients: text(
          RECIPIENTS_BY_KIND[kind]
            ? `todo.templates.${kind}.recipients`
            : 'todo.templates.recipients',
          RECIPIENTS_BY_KIND[kind] ?? RECIPIENTS,
        ),
        businessRule: text(
          'todo.templates.businessRule',
          'Who assigned, the record type and number, and the assignment note.',
        ),
        locales: [notifier.locale],
        languagePolicy: text(
          'todo.templates.languagePolicy',
          "Written in the application's default language for every recipient.",
        ),
        variables: (['type', 'number', 'author', 'note'] as const).map(
          (name) => ({
            name,
            description: text(`todo.templates.variables.${name}`, name),
          }),
        ),
        channels,
        render: async (locale: string, example: 'sample' | 'definition') => {
          const t = await notifier.translator(locale);
          return renderTodo(
            kind,
            example === 'sample' ? SAMPLE : PLACEHOLDERS,
            t,
          );
        },
      }) satisfies NotificationTemplateDefinition,
  );
}

/** The kinds of System settings › Thông báo (notification-settings.md). */
export function todoScenarios(): ScenarioSpec[] {
  return TODO_KINDS.map((kind) => ({
    id: todoScenarioId(kind),
    group: 'record',
    category: text('todo.templates.category', 'Assign To'),
    name: text(`todo.templates.${kind}.name`, NAME[kind][0]),
    trigger: text(`todo.templates.${kind}.trigger`, NAME[kind][1]),
    recipients: text(
      RECIPIENTS_BY_KIND[kind]
        ? `todo.templates.${kind}.recipients`
        : 'todo.templates.recipients',
      RECIPIENTS_BY_KIND[kind] ?? RECIPIENTS,
    ),
    channels: TODO_CHANNELS,
    content: {
      titleKey: `todo.notices.${kind}.title`,
      bodyKey: `todo.notices.${kind}.body`,
      variables: (['type', 'number', 'author', 'note'] as const).map(
        (name) => ({
          name,
          description: text(`todo.templates.variables.${name}`, name),
          sample: SAMPLE[name],
        }),
      ),
      appended: [],
      sample: (t: Translate) => renderTodo(kind, SAMPLE, t),
    },
  }));
}
