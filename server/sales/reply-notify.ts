import type { NotificationService } from '@nocobase/app-plugin-notification/server';
import type { WebPushService } from '@nocobase/app-plugin-notification-web-push/server';
import type { DatabaseConnection } from '@nocobase/db';

import {
  gateOf,
  isIdempotencyConflict,
  type ApprovalNotifier,
  type Translate,
} from '../approval/notify.js';
import type {
  ChannelKey,
  ScenarioSpec,
} from '../notification-settings/service.js';
import { APP_NAMESPACE } from '../providers/audit.js';
import type { Row } from './shared.js';

/**
 * The notice to the person who sent a quotation: the customer answered, or the letter came back. Inbox and web push,
 * once per letter (its key is the notification's idempotency key).
 */

/**
 * "assignment." so the personal notification screen lists it under Công việc; no "quotation" in it, which that screen
 * takes for a letter to a customer and hides.
 */
export const REPLY_SCENARIO = 'erp2.assignment.customerReply';
const CHANNELS: readonly ChannelKey[] = ['inbox', 'push'];

export interface CustomerReplyNotice {
  readonly key: string;
  readonly event: 'reply' | 'bounce';
  /** The sender of the letter. */
  readonly userId: string;
  /** Told instead when the sender's account is off. */
  readonly ownerId: string | null;
  readonly quotationId: string;
  readonly number: string;
  readonly customer: string;
  readonly mailId: string;
}

const render = (
  event: CustomerReplyNotice['event'],
  values: { number: string; customer: string },
  t: Translate,
) => ({
  title: t(`salesDocs.customerReply.${event}.title`, values),
  body: t(`salesDocs.customerReply.${event}.body`, values),
});

export interface ReplyNotifyDeps {
  readonly connection: () => DatabaseConnection;
  /** Channels, language and rewritten words are those of the approval notices. */
  readonly base: () => ApprovalNotifier;
  readonly notifications: () => NotificationService | undefined;
  readonly webPush: () => WebPushService | undefined;
  readonly basePath: string;
  readonly warn?: (bindings: object, message: string) => void;
  /**
   * The first words of the customer's letter, for the Hộp thư of a recipient who is sent prices; null otherwise. A push
   * never carries them: it shows on a locked screen.
   */
  readonly words?: (
    userId: string,
    quotationId: string,
    mailId: string,
  ) => Promise<string | null>;
}

async function recipient(
  connection: DatabaseConnection,
  notice: CustomerReplyNotice,
): Promise<string | null> {
  for (const id of [notice.userId, notice.ownerId]) {
    if (!id) continue;
    const user = await connection.query
      .selectFrom('user')
      .select(['disabledAt', 'deletedAt'])
      .where('id', '=', id)
      .executeTakeFirst<Row>();
    if (user && !user.disabledAt && !user.deletedAt) return id;
  }
  return null;
}

/** The handler of the notice outbox: returns the keys that need no further try. */
export async function deliverReplyNotices(
  deps: ReplyNotifyDeps,
  notices: readonly CustomerReplyNotice[],
): Promise<string[]> {
  const service = deps.notifications();
  const base = deps.base();
  if (!service || !base.configured) return [];
  const t = await base.translator();
  const { inbox, push } = base.channels;
  const delivered: string[] = [];
  for (const notice of notices) {
    try {
      const userId = await recipient(deps.connection(), notice);
      const open = await gateOf(
        base.settings,
        REPLY_SCENARIO,
        CHANNELS,
        userId ?? undefined,
      );
      const content = render(notice.event, notice, t);
      const path = `/sales/quotations/${notice.quotationId}?mail=${notice.mailId}`;
      const messages: Record<string, object> = {};
      if (userId && inbox && open.inbox) {
        // An answer in Hộp thư reads as a letter: who wrote, then what they wrote.
        const own =
          notice.event === 'reply'
            ? await deps
                .words?.(userId, notice.quotationId, notice.mailId)
                .catch(() => null)
            : null;
        messages[inbox] = {
          to: userId,
          title: notice.event === 'reply' ? notice.customer : content.title,
          body: own || content.body,
          target: { type: 'route', path },
        };
      }
      if (userId && push && open.push) {
        const devices = await deps
          .webPush()
          ?.subscriptions.forUser(userId)
          .catch(() => []);
        const enabled = (devices ?? []).filter((device) => device.enabled);
        if (enabled.length)
          messages[push] = {
            to: enabled.map((device) => ({ id: device.id, userId })),
            title: content.title,
            body: content.body,
            url: `${deps.basePath}${path}`,
            dedupeKey: notice.key,
          };
      }
      if (Object.keys(messages).length)
        await service.send({
          idempotencyKey: notice.key,
          source: { type: REPLY_SCENARIO, referenceId: notice.quotationId },
          messages,
        });
      delivered.push(notice.key);
    } catch (error) {
      if (isIdempotencyConflict(error)) {
        delivered.push(notice.key);
        continue;
      }
      deps.warn?.(
        { key: notice.key, error: (error as Error).message },
        'customer reply notice not queued',
      );
    }
  }
  return delivered;
}

const words = (key: string, defaultValue: string) => ({
  ns: APP_NAMESPACE,
  key: `salesDocs.customerReplyTemplates.${key}`,
  defaultValue,
});

const SAMPLE = { number: 'BG-2026-00012', customer: 'Công ty TNHH Minh Long' };

/** The kind in System settings › Thông báo. */
export function customerReplyScenario(): ScenarioSpec {
  return {
    id: REPLY_SCENARIO,
    group: 'assignment',
    category: words('category', 'Sales'),
    name: words('name', 'A customer answered'),
    trigger: words(
      'trigger',
      'A customer answers a quotation sent by email, or the letter comes back',
    ),
    recipients: words(
      'recipients',
      "The person who sent the letter; the quotation's owner when that account is off",
    ),
    channels: CHANNELS,
    content: {
      titleKey: 'salesDocs.customerReply.reply.title',
      bodyKey: 'salesDocs.customerReply.reply.body',
      variables: (['number', 'customer'] as const).map((name) => ({
        name,
        description: words(`variables.${name}`, name),
        sample: SAMPLE[name],
      })),
      appended: [],
      sample: (t) => render('reply', SAMPLE, t),
    },
  };
}
