import {
  isNotificationProviderErrorCategory,
  type NotificationProviderErrorCategory,
} from '@nocobase/app-plugin-notification/server';
import type { DatabaseConnection } from '@nocobase/db';

import type { ApprovalChannels } from '../approval/notify.js';

/**
 * Tab "Lịch sử gửi" (docs/design/notification-settings.md, "Hợp đồng API"): every channel delivery the notification
 * plugin logged, newest first, filtered on the server. One row per delivery, paged by `(createdAt, id)` of the
 * delivery; a delivery is created in the same instant as its notification, so the order is the notifications' order.
 *
 * Reading only. Dependency to watch on plugin upgrades: the notification plugin's `notificationDispatches` (`id`,
 * `sourceType`, `sourceReferenceId`) and `notificationDeliveries` (`notificationId`, `channelName`, `channelType`,
 * `providerType`, `attemptCount`, `status`, `nextRunAt`, `lastError`, `createdAt`, `updatedAt`). Never write them from
 * the application; a retry goes through the plugin's `retryDelivery`. The recipient and message snapshots, the lease
 * and the provider idempotency are never selected, so they cannot reach an answer.
 */

export const HISTORY_PAGE_SIZE = { default: 50, max: 100 } as const;
export const HISTORY_SOURCE_TYPES_MAX = 50;

export const DELIVERY_STATUSES = [
  'pending',
  'preparing',
  'submitting',
  'retrying',
  'accepted',
  'failed',
  'unknown',
] as const;
export type DeliveryStatus = (typeof DELIVERY_STATUSES)[number];

type ChannelKey = 'inbox' | 'push' | 'email';

const DISPATCHES = 'notificationDispatches';
const DELIVERIES = 'notificationDeliveries';

/** The channel types of each channel, as `channelsOf` reads the configuration. */
const CHANNEL_TYPES: Readonly<Record<ChannelKey, readonly string[]>> = {
  inbox: ['in-app'],
  push: ['web-push'],
  email: ['email', 'smtp', 'resend'],
};

export interface HistoryFilter {
  /** Kinds (`sourceType`); with `tests`, the kinds the test sends were of (`sourceReferenceId`). */
  readonly sourceTypes?: readonly string[];
  readonly channel?: ChannelKey;
  readonly status?: DeliveryStatus;
  /** Only test sends (`sourceType` `notificationTest`). */
  readonly tests?: boolean;
  /** Created at or after. */
  readonly from?: Date;
  /** Created before. */
  readonly to?: Date;
  readonly pageSize?: number;
  readonly pageToken?: string;
}

/** The provider's error as the plugin's log API shows it: its message, code and category only. */
export interface HistoryError {
  readonly message: string;
  readonly code?: string;
  readonly category?: NotificationProviderErrorCategory;
}

export interface HistoryEntry {
  /** The delivery id, which `POST /notificationSettings/deliveries/{id}/retry` takes. */
  readonly id: string;
  /** The notification, which `GET /notifications/logs/{id}` details. */
  readonly notificationId: string;
  readonly sourceType: string;
  readonly sourceReferenceId: string | null;
  /** The application channel, from the configured name or else the channel type; null for another channel. */
  readonly channel: ChannelKey | null;
  readonly channelName: string;
  readonly channelType: string;
  readonly providerType: string;
  readonly status: DeliveryStatus;
  readonly attemptCount: number;
  readonly nextRunAt: string | null;
  readonly lastError: HistoryError | null;
  readonly createdAt: string;
  readonly updatedAt: string;
}

export interface HistoryPage {
  readonly data: readonly HistoryEntry[];
  /** Absent on the last page. */
  readonly nextPageToken?: string;
}

export class HistoryPageTokenError extends Error {
  constructor() {
    super('pageToken is not a token this list returned.');
    this.name = 'HistoryPageTokenError';
  }
}

interface DeliveryRow {
  readonly id: string;
  readonly notificationId: string;
  readonly channelName: string;
  readonly channelType: string;
  readonly providerType: string;
  readonly attemptCount: unknown;
  readonly status: string;
  readonly nextRunAt: unknown;
  readonly lastError: unknown;
  readonly createdAt: unknown;
  readonly updatedAt: unknown;
}

const iso = (value: unknown): string | null => {
  if (value === null || value === undefined || value === '') return null;
  if (
    !(value instanceof Date) &&
    typeof value !== 'string' &&
    typeof value !== 'number'
  )
    return null;
  const date = value instanceof Date ? value : new Date(value);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
};

/**
 * The stored error the way the plugin's `parseError` reads it (message, code, category; an unknown category becomes
 * `unknown`), without throwing on a malformed row: such a row shows no error instead of failing the whole page. The
 * column is JSON holding the JSON text the plugin wrote, so it may arrive parsed once or not at all.
 */
export function cleanError(value: unknown): HistoryError | null {
  let parsed = value;
  for (let depth = 0; depth < 2 && typeof parsed === 'string'; depth++) {
    try {
      parsed = JSON.parse(parsed);
    } catch {
      return null;
    }
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed))
    return null;
  const record = parsed as Record<string, unknown>;
  if (typeof record.message !== 'string') return null;
  const code = typeof record.code === 'string' ? record.code : undefined;
  const category =
    record.category === undefined ||
    record.category === null ||
    record.category === ''
      ? undefined
      : isNotificationProviderErrorCategory(record.category)
        ? record.category
        : 'unknown';
  return {
    message: record.message,
    ...(code ? { code } : {}),
    ...(category ? { category } : {}),
  };
}

function encodeToken(row: { createdAt: string; id: string }): string {
  return Buffer.from(JSON.stringify([row.createdAt, row.id])).toString(
    'base64url',
  );
}

function decodeToken(token: string): { createdAt: Date; id: string } {
  try {
    const parsed = JSON.parse(
      Buffer.from(token, 'base64url').toString('utf8'),
    ) as unknown;
    if (Array.isArray(parsed) && parsed.length === 2) {
      const [time, id] = parsed as unknown[];
      const createdAt = new Date(String(time));
      if (
        typeof time === 'string' &&
        typeof id === 'string' &&
        id &&
        !Number.isNaN(createdAt.getTime())
      )
        return { createdAt, id };
    }
  } catch {
    // Reported below.
  }
  throw new HistoryPageTokenError();
}

function channelOf(
  channels: ApprovalChannels,
  name: string,
  type: string,
): ChannelKey | null {
  for (const key of ['inbox', 'push', 'email'] as const)
    if (channels[key] === name) return key;
  for (const key of ['inbox', 'push', 'email'] as const)
    if (CHANNEL_TYPES[key].includes(type)) return key;
  return null;
}

const statusOf = (value: string): DeliveryStatus =>
  (DELIVERY_STATUSES as readonly string[]).includes(value)
    ? (value as DeliveryStatus)
    : 'unknown';

export async function listHistory(
  connection: DatabaseConnection,
  channels: ApprovalChannels,
  testSource: string,
  filter: HistoryFilter = {},
): Promise<HistoryPage> {
  const size = Math.min(
    Math.max(filter.pageSize ?? HISTORY_PAGE_SIZE.default, 1),
    HISTORY_PAGE_SIZE.max,
  );
  const before =
    filter.pageToken === undefined ? undefined : decodeToken(filter.pageToken);
  const sourceTypes = filter.sourceTypes?.length
    ? [...new Set(filter.sourceTypes)]
    : undefined;

  let query = connection.query
    .selectFrom(DELIVERIES)
    .select([
      'id',
      'notificationId',
      'channelName',
      'channelType',
      'providerType',
      'attemptCount',
      'status',
      'nextRunAt',
      'lastError',
      'createdAt',
      'updatedAt',
    ])
    .orderBy('createdAt', 'desc')
    .orderBy('id', 'desc')
    .limit(size + 1);
  if (filter.status) query = query.where('status', '=', filter.status);
  if (filter.channel) {
    const name = channels[filter.channel];
    const types = CHANNEL_TYPES[filter.channel];
    query = query.where((eb) =>
      name
        ? eb.or([eb('channelName', '=', name), eb('channelType', 'in', types)])
        : eb('channelType', 'in', types),
    );
  }
  if (filter.from) query = query.where('createdAt', '>=', filter.from);
  if (filter.to) query = query.where('createdAt', '<', filter.to);
  if (filter.tests || sourceTypes)
    query = query.where((eb) => {
      let dispatches = eb.selectFrom(DISPATCHES).select('id');
      if (filter.tests) {
        dispatches = dispatches.where('sourceType', '=', testSource);
        if (sourceTypes)
          dispatches = dispatches.where('sourceReferenceId', 'in', sourceTypes);
      } else if (sourceTypes)
        dispatches = dispatches.where('sourceType', 'in', sourceTypes);
      return eb('notificationId', 'in', dispatches);
    });
  if (before)
    query = query.where((eb) =>
      eb.or([
        eb('createdAt', '<', before.createdAt),
        eb.and([
          eb('createdAt', '=', before.createdAt),
          eb('id', '<', before.id),
        ]),
      ]),
    );

  const rows = await query.execute<DeliveryRow>();
  const page = rows.slice(0, size);
  const ids = [...new Set(page.map((row) => row.notificationId))];
  const sources = new Map<
    string,
    { sourceType: string; sourceReferenceId: string | null }
  >();
  for (let index = 0; index < ids.length; index += 500) {
    const found = await connection.query
      .selectFrom(DISPATCHES)
      .select(['id', 'sourceType', 'sourceReferenceId'])
      .where('id', 'in', ids.slice(index, index + 500))
      .execute<{
        id: string;
        sourceType: string;
        sourceReferenceId: string | null;
      }>();
    for (const row of found)
      sources.set(row.id, {
        sourceType: row.sourceType,
        sourceReferenceId: row.sourceReferenceId ?? null,
      });
  }

  const data = page.map((row): HistoryEntry => {
    const source = sources.get(row.notificationId);
    const createdAt = iso(row.createdAt) ?? String(row.createdAt);
    return {
      id: row.id,
      notificationId: row.notificationId,
      sourceType: source?.sourceType ?? '',
      sourceReferenceId: source?.sourceReferenceId ?? null,
      channel: channelOf(channels, row.channelName, row.channelType),
      channelName: row.channelName,
      channelType: row.channelType,
      providerType: row.providerType,
      status: statusOf(row.status),
      attemptCount: Number(row.attemptCount) || 0,
      nextRunAt: iso(row.nextRunAt),
      lastError: cleanError(row.lastError),
      createdAt,
      updatedAt: iso(row.updatedAt) ?? createdAt,
    };
  });
  const last = data.at(-1);
  return {
    data,
    ...(rows.length > size && last
      ? {
          nextPageToken: encodeToken({
            createdAt: last.createdAt,
            id: last.id,
          }),
        }
      : {}),
  };
}
