import type { NotificationService } from '@nocobase/app-plugin-notification/server';
import type { DatabaseConnection } from '@nocobase/db';

import { text } from '../accounting/records.js';
import {
  gateOf,
  isIdempotencyConflict,
  type ApprovalNotifier,
  type Translate,
} from '../approval/notify.js';
import type { NoticeOutbox } from '../approval/outbox.js';
import type {
  ChannelKey,
  ScenarioSpec,
} from '../notification-settings/service.js';
import { APP_NAMESPACE } from '../providers/audit.js';
import type { ReorderFailure } from './reorder.js';
import { MATERIAL_REQUEST_COLLECTION } from './request-types.js';
import type { Row } from './shared.js';
import { refusalWords } from '../documents/refusal-words.js';

/**
 * What the nightly reorder tells people (dot-3, mục 2.4): one message a person listing the requests just made, and one
 * to the keepers of the stock settings about the groups that could not be made. Written through the notice outbox.
 */
export const REORDER_KINDS = ['created', 'failed'] as const;
export type ReorderKind = (typeof REORDER_KINDS)[number];
export const reorderScenarioId = (kind: ReorderKind): string =>
  kind === 'created'
    ? 'erp2.purchasing.reorder'
    : 'erp2.purchasing.reorderFailed';
const CHANNELS: readonly ChannelKey[] = ['inbox', 'push', 'email'];
/** Where the messages lead. */
export const REQUESTS_PATH = '/purchasing/material-requests';
/** Requests or groups named in one message; the rest is counted. */
const NAMED = 10;

export interface ReorderNotice {
  readonly key: string;
  readonly kind: ReorderKind;
  readonly userId: string;
  readonly count: number;
  readonly list: string;
}

export interface ReorderNoticeDependencies {
  readonly connection: () => DatabaseConnection;
  readonly outbox: () => NoticeOutbox | undefined;
  /** Who is told of new requests, and who of failures. */
  readonly recipients: (kind: ReorderKind) => Promise<readonly string[]>;
  readonly notifier: () => ApprovalNotifier;
  readonly notifications: () => NotificationService | undefined;
  readonly emailsOf: (
    ids: readonly string[],
  ) => Promise<ReadonlyMap<string, string>>;
  readonly devicesOf: (userId: string) => Promise<readonly { id: string }[]>;
  readonly basePath: string;
  readonly publicOrigin?: string;
  readonly logger?: { warn(bindings: object, message: string): void };
}

const listOf = (entries: readonly string[]): string =>
  entries.length > NAMED
    ? `${entries.slice(0, NAMED).join('; ')}; +${entries.length - NAMED}`
    : entries.join('; ');

export function renderReorderNotice(
  kind: ReorderKind,
  variables: { readonly count: number | string; readonly list: string },
  t: Translate,
): { title: string; body: string } {
  const words = { count: String(variables.count), list: variables.list };
  return {
    title: t(`purchasingDocs.reorderNotices.${kind}.title`, words),
    body: t(`purchasingDocs.reorderNotices.${kind}.body`, words),
  };
}

export class ReorderNotices {
  constructor(private readonly deps: ReorderNoticeDependencies) {}

  /**
   * Tells of the machine requests nobody was told of yet, however long ago they were made: a run that died between
   * making them and telling is caught up here. Two processes never tell of one request twice: each takes it by an
   * update that the other then finds done.
   */
  async announceCreated(): Promise<number> {
    const connection = this.deps.connection();
    const waiting = await connection.query
      .selectFrom(MATERIAL_REQUEST_COLLECTION)
      .select(['id', 'number', 'itemSummary'])
      .where('autoReorder', '=', true)
      .where('reorderNotifiedAt', 'is', null)
      .orderBy('number')
      .execute<Row>();
    if (!waiting.length) return 0;
    const users = await this.deps.recipients('created');
    return connection.transaction(async (tx) => {
      const taken: Row[] = [];
      for (const row of waiting) {
        const updated = await tx.query
          .updateTable(MATERIAL_REQUEST_COLLECTION)
          .set({ reorderNotifiedAt: new Date() })
          .where('id', '=', String(row.id))
          .where('reorderNotifiedAt', 'is', null)
          .execute();
        if ((updated.updatedCount ?? 0) > 0) taken.push(row);
      }
      if (!taken.length || !users.length) return taken.length;
      const list = listOf(
        taken.map((row) =>
          [text(row.number), text(row.itemSummary)].filter(Boolean).join(' '),
        ),
      );
      const first = String(taken[0].id);
      await this.write(
        tx,
        `materialRequest:reorder:${first}`,
        users.map((userId) => ({
          key: `reorder:${first}:${userId}`,
          kind: 'created' as const,
          userId,
          count: taken.length,
          list,
        })),
      );
      return taken.length;
    });
  }

  async announceFailures(failures: readonly ReorderFailure[]): Promise<void> {
    if (!failures.length) return;
    const users = await this.deps.recipients('failed');
    if (!users.length) return;
    const list = listOf(
      failures.map(
        (one) =>
          `${one.warehouseName}: ${refusalWords(one, this.deps.notifier().locale)}`,
      ),
    );
    const run = `${failures[0].day}:${failures.map((one) => `${one.purpose}.${one.warehouse}`).join(',')}`;
    await this.deps.connection().transaction((tx) =>
      this.write(
        tx,
        'materialRequest:reorderFailed',
        users.map((userId) => ({
          key: `reorder-failed:${run.slice(0, 100)}:${userId}`,
          kind: 'failed' as const,
          userId,
          count: failures.length,
          list,
        })),
      ),
    );
  }

  private async write(
    tx: DatabaseConnection,
    scope: string,
    notices: readonly ReorderNotice[],
  ): Promise<void> {
    const outbox = this.deps.outbox();
    if (outbox) await outbox.write(tx, 'reorder', scope, notices);
    else
      tx.afterCommit(async () => {
        await this.deliver(notices);
      });
  }

  /** Called by the notice outbox; answers the keys it handed over, so the others are tried again. */
  async deliver(notices: readonly ReorderNotice[]): Promise<string[]> {
    const service = this.deps.notifications();
    if (!service || !notices.length) return [];
    const notifier = this.deps.notifier();
    const t = await notifier.translator();
    const { inbox, push, email } = notifier.channels;
    const emails = email
      ? await this.deps.emailsOf([...new Set(notices.map((n) => n.userId))])
      : new Map<string, string>();
    const delivered: string[] = [];
    for (const notice of notices) {
      try {
        const content = renderReorderNotice(notice.kind, notice, t);
        const rule = await gateOf(
          notifier.settings,
          reorderScenarioId(notice.kind),
          CHANNELS,
          notice.userId,
        );
        const messages: Record<string, object> = {};
        if (inbox && rule.inbox)
          messages[inbox] = {
            to: notice.userId,
            title: content.title,
            body: content.body,
            target: { type: 'route', path: REQUESTS_PATH },
          };
        if (push && rule.push) {
          const devices = await this.deps.devicesOf(notice.userId);
          if (devices.length)
            messages[push] = {
              to: devices.map((device) => ({
                id: device.id,
                userId: notice.userId,
              })),
              title: content.title,
              body: content.body,
              url: `${this.deps.basePath}${REQUESTS_PATH}`,
              dedupeKey: notice.key,
            };
        }
        const address = emails.get(notice.userId);
        if (email && address && rule.email)
          messages[email] = {
            to: address,
            subject: content.title,
            text: this.deps.publicOrigin
              ? `${content.body}\n\n${this.deps.publicOrigin}${this.deps.basePath}${REQUESTS_PATH}`
              : content.body,
          };
        if (Object.keys(messages).length)
          await service.send({
            idempotencyKey: notice.key,
            source: {
              type: reorderScenarioId(notice.kind),
              referenceId: notice.userId,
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
          'reorder notice not queued',
        );
      }
    }
    return delivered;
  }
}

const words = (key: string, defaultValue: string) => ({
  ns: APP_NAMESPACE,
  key: `purchasingDocs.reorderTemplates.${key}`,
  defaultValue,
});

/** The two kinds of System settings › Thông báo. */
export function reorderScenarios(): ScenarioSpec[] {
  const names: Record<ReorderKind, [string, string, string]> = {
    created: [
      'Material requests made to restock',
      'The nightly reorder made material requests',
      'The role chosen in the stock settings, else whoever approves material requests',
    ],
    failed: [
      'Restocking failed',
      'The nightly reorder could not make a request',
      'Whoever keeps the stock settings',
    ],
  };
  return REORDER_KINDS.map((kind) => {
    const [name, trigger, recipients] = names[kind];
    return {
      id: reorderScenarioId(kind),
      group: 'system',
      category: words('category', 'Purchasing'),
      name: words(`${kind}.name`, name),
      trigger: words(`${kind}.trigger`, trigger),
      recipients: words(`${kind}.recipients`, recipients),
      channels: CHANNELS,
      content: {
        titleKey: `purchasingDocs.reorderNotices.${kind}.title`,
        bodyKey: `purchasingDocs.reorderNotices.${kind}.body`,
        variables: [
          {
            name: 'count',
            description: words('variables.count', 'How many'),
            sample: '2',
          },
          {
            name: 'list',
            description: words('variables.list', 'Which ones'),
            sample: 'YCVT-2026-00021 Thép D16; YCVT-2026-00022 Xi măng',
          },
        ],
        appended: [],
        sample: (t) =>
          renderReorderNotice(
            kind,
            { count: 2, list: 'YCVT-2026-00021 Thép D16' },
            t,
          ),
      },
    } satisfies ScenarioSpec;
  });
}
