import type {
  NotificationService,
  NotificationTemplateDefinition,
} from '@nocobase/app-plugin-notification/server';
import { clientWord } from '../shared/client-words.js';
import type { WebPushService } from '@nocobase/app-plugin-notification-web-push/server';
import type { I18nRuntime } from '@nocobase/i18n';

import {
  gateOf,
  isIdempotencyConflict,
  type ApprovalChannels,
  type Translate,
} from '../approval/notify.js';
import type {
  ChannelKey,
  NotificationSettingsService,
  ScenarioSpec,
} from '../notification-settings/service.js';
import { APP_NAMESPACE } from '../providers/audit.js';

/**
 * The notice a person gets when named with @ in a comment (record-page.md, "Bình luận"). One notice per comment and
 * person; its key `comment:<commentId>:mention:<userId>` is the notification's idempotency key. Content is who named
 * them on which document type and number, never the comment's text: a notification is kept, leaves the application
 * by push, and does not hide itself when the person later loses the record, the same rule as the approval notices.
 */
export const MENTION_SCENARIO = 'erp2.recordComment.mention';

/** In-app and web push; no email for mentions (too much mail for a conversation). */
export const MENTION_CHANNELS: readonly ChannelKey[] = ['inbox', 'push'];

export interface MentionVariables {
  /** The record type's title in the message language, or its key. */
  readonly type: string;
  /** The record's number, its code for a catalog record, or nothing. */
  readonly number: string;
  readonly author: string;
  /** The person told is answered, not named. */
  readonly reply?: boolean;
}

export interface MentionNotice {
  readonly key: string;
  readonly userId: string;
  readonly commentId: string;
  readonly variables: MentionVariables;
  /** An application route without the deployment base path: `/records/<type>/<id>?comment=<commentId>`. */
  readonly path: string;
}

/** The one renderer of every channel and of the template directory's preview. Pure. */
export function renderMention(
  variables: MentionVariables,
  t: Translate,
): { title: string; body: string } {
  const kind = variables.reply ? 'reply' : 'mention';
  const vars = {
    type: variables.type,
    number: variables.number,
    author: variables.author,
  };
  return {
    title: t(`recordComments.notices.${kind}.title`, vars),
    body: t(`recordComments.notices.${kind}.body`, vars),
  };
}

/** The record page's route, as the client resolves it (`/records/:type/:id`); the comment opens in view. */
export function recordPath(
  type: string,
  id: string,
  commentId?: string,
): string {
  const base = `/records/${encodeURIComponent(type)}/${encodeURIComponent(id)}`;
  return commentId ? `${base}?comment=${encodeURIComponent(commentId)}` : base;
}

export interface MentionNotifierDependencies {
  readonly notifications: () => NotificationService | undefined;
  readonly webPush: () => WebPushService | undefined;
  readonly i18n: () => I18nRuntime | undefined;
  /** The approval notices' channels (`channelsOf`): mentions use the in-app and web push ones, not email. */
  readonly channels: ApprovalChannels;
  /** `/main`: web push URLs carry it; in-app routes do not. */
  readonly basePath: string;
  readonly locale: string;
  readonly logger?: { warn(bindings: object, message: string): void };
  /** System settings › Thông báo: the switches and the rewritten words. */
  readonly settings?: () => NotificationSettingsService | undefined;
}

export class MentionNotifier {
  constructor(private readonly deps: MentionNotifierDependencies) {}

  /** In-app or web push is configured; email is not used for mentions (too much mail for a conversation). */
  get configured(): boolean {
    return !!(this.deps.channels.inbox || this.deps.channels.push);
  }

  get channels(): ApprovalChannels {
    return this.deps.channels;
  }

  get locale(): string {
    return this.deps.locale;
  }

  /** A translator in the message language; the keys are the application's server locale files. */
  async translator(locale = this.deps.locale): Promise<Translate> {
    const i18n = this.deps.i18n();
    if (!i18n) return (key) => key;
    await i18n.ensureLocaleLoaded(locale);
    const t = i18n.i18n.getFixedT(locale, APP_NAMESPACE);
    // Plain text in every channel: names are not HTML-escaped (the inbox renders text).
    const base: Translate = (key, variables) =>
      String(
        t(key, { ...(variables ?? {}), interpolation: { escapeValue: false } }),
      );
    const settings = this.deps.settings?.();
    return settings ? settings.translator(base, locale) : base;
  }

  /** A type's title in the message language; its key when the server locale files do not name it. */
  async typeTitle(titleKey: string, typeKey: string): Promise<string> {
    const t = await this.translator();
    const text = t(titleKey);
    if (text && text !== titleKey) return text;
    // The title of a catalog or a document type is among the client's words, which the server files do not repeat.
    return (await clientWord(this.deps.locale, titleKey)) ?? typeKey;
  }

  /**
   * Hands each notice to the notification service, from the notice outbox's job after the comment's transaction
   * committed; returns the keys it accepted, those with nothing to send and those already in the notification log. A
   * key left out is tried again by the outbox.
   */
  async deliver(notices: readonly MentionNotice[]): Promise<string[]> {
    const service = this.deps.notifications();
    if (!service || !notices.length || !this.configured) return [];
    const t = await this.translator();
    const delivered: string[] = [];
    for (const notice of notices) {
      try {
        const content = renderMention(notice.variables, t);
        const messages: Record<string, object> = {};
        const { inbox, push } = this.deps.channels;
        const open = await gateOf(
          this.deps.settings?.(),
          MENTION_SCENARIO,
          MENTION_CHANNELS,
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
        // Every channel off or unconfigured for this person: nothing to send, and nothing to try again.
        if (!Object.keys(messages).length) {
          delivered.push(notice.key);
          continue;
        }
        await service.send({
          idempotencyKey: notice.key,
          source: { type: MENTION_SCENARIO, referenceId: notice.commentId },
          messages,
        });
        delivered.push(notice.key);
      } catch (error) {
        // B1a: already in the notification log with other content; it had its effect once.
        if (isIdempotencyConflict(error)) {
          delivered.push(notice.key);
          continue;
        }
        this.deps.logger?.warn(
          { key: notice.key, error: (error as Error).message },
          'mention notice not queued',
        );
      }
    }
    return delivered;
  }
}

/** Synthetic values for the template directory's preview: no real person or record. */
const SAMPLE: MentionVariables = {
  type: 'Phiếu đề nghị',
  number: 'PDN-2026-00042',
  author: 'Nguyễn Văn A',
};
const PLACEHOLDERS: MentionVariables = {
  type: '{{type}}',
  number: '{{number}}',
  author: '{{author}}',
};

const text = (key: string, defaultValue: string) => ({
  ns: APP_NAMESPACE,
  key,
  defaultValue,
});

/** The scenario of the template directory (`.agents/rules/notification-templates.md`). */
export function mentionTemplateDefinition(
  notifier: MentionNotifier,
  channels: NotificationTemplateDefinition['channels'],
): NotificationTemplateDefinition {
  return {
    id: MENTION_SCENARIO,
    contributor: 'erp2',
    contributorLabel: text('recordComments.templates.contributor', 'Comments'),
    category: text('recordComments.templates.category', 'Comments'),
    name: text(
      'recordComments.templates.mention.name',
      'Mentioned in a comment',
    ),
    trigger: text(
      'recordComments.templates.mention.trigger',
      'Someone names a person with @ in a comment on a record',
    ),
    recipients: text(
      'recordComments.templates.mention.recipients',
      'Each person named who may view the record, except the author',
    ),
    businessRule: text(
      'recordComments.templates.businessRule',
      'Only who wrote the comment and the record type and number, never the comment text.',
    ),
    locales: [notifier.locale],
    languagePolicy: text(
      'recordComments.templates.languagePolicy',
      "Written in the application's default language for every recipient.",
    ),
    variables: [
      {
        name: 'type',
        description: text(
          'recordComments.templates.variables.type',
          'Record type',
        ),
      },
      {
        name: 'number',
        description: text(
          'recordComments.templates.variables.number',
          'Record number or code',
        ),
      },
      {
        name: 'author',
        description: text(
          'recordComments.templates.variables.author',
          'Who wrote the comment',
        ),
      },
    ],
    channels,
    render: async (locale, example) => {
      const t = await notifier.translator(locale);
      return renderMention(example === 'sample' ? SAMPLE : PLACEHOLDERS, t);
    },
  } satisfies NotificationTemplateDefinition;
}

/** The kind of System settings › Thông báo (notification-settings.md). */
export function mentionScenario(): ScenarioSpec {
  const variable = (
    name: Exclude<keyof MentionVariables, 'reply'>,
    fallback: string,
  ) => ({
    name,
    description: text(`recordComments.templates.variables.${name}`, fallback),
    sample: SAMPLE[name],
  });
  return {
    id: MENTION_SCENARIO,
    group: 'record',
    category: text('recordComments.templates.category', 'Comments'),
    name: text(
      'recordComments.templates.mention.name',
      'Mentioned in a comment',
    ),
    trigger: text(
      'recordComments.templates.mention.trigger',
      'Someone names a person with @ in a comment on a record',
    ),
    recipients: text(
      'recordComments.templates.mention.recipients',
      'Each person named who may view the record, except the author',
    ),
    channels: MENTION_CHANNELS,
    content: {
      titleKey: 'recordComments.notices.mention.title',
      bodyKey: 'recordComments.notices.mention.body',
      variables: [
        variable('type', 'Record type'),
        variable('number', 'Record number or code'),
        variable('author', 'Who wrote the comment'),
      ],
      appended: [],
      sample: (t) => renderMention(SAMPLE, t),
    },
  };
}
