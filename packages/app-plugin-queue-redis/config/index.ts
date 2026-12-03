import {
  envString,
  type ConfigValidator,
  type EnvironmentMapping,
} from '@nocobase/app-server/config';
import type { AppQueueConfig } from '@nocobase/app-server/queue';

import { connectionOrRedisUrl } from './redis-url.js';

export * from './redis-url.js';

/** The `adapter` of a `queue.backends.<name>` entry that runs on BullMQ. */
export const QUEUE_REDIS_ADAPTER = 'redis';
/** The only `queueBackend` accepted: BullMQ's own Redis backend, which is also used when none is named. */
export const QUEUE_REDIS_BACKEND = 'redis';

/** `queue.backends.<name>.connection` for the Redis adapter: plain ioredis options, no client instance. */
export interface RedisQueueConnectionConfig {
  readonly host?: string;
  readonly port?: number;
  /** A Unix socket path instead of host and port. */
  readonly path?: string;
  readonly username?: string;
  readonly password?: string;
  readonly db?: number;
  readonly tls?:
    | boolean
    | {
        readonly servername?: string;
        readonly rejectUnauthorized?: boolean;
        readonly ca?: string;
      };
  readonly connectionName?: string;
  readonly connectTimeout?: number;
  readonly family?: 0 | 4 | 6;
}

declare module '@nocobase/queue' {
  interface QueueAdapterConnections {
    redis: RedisQueueConnectionConfig;
  }
}

export interface RedisQueueConfigIssue {
  readonly path: string;
  readonly message: string;
}

type FieldCheck = (value: unknown) => string | undefined;
const CONNECTION_FIELDS: Readonly<Record<string, FieldCheck>> = {
  host: nonEmptyString,
  port: (value) => integerIn(value, 1, 65_535),
  path: nonEmptyString,
  username: anyString,
  password: anyString,
  db: (value) => integerIn(value, 0, 1_000_000),
  tls: tlsOption,
  connectionName: nonEmptyString,
  connectTimeout: positiveInteger,
  family: (value) =>
    value === 0 || value === 4 || value === 6
      ? undefined
      : 'must be 0, 4 or 6.',
};

/**
 * Problems of one Redis backend entry's backend-owned fields, with paths relative to that entry. Common fields are
 * the host's. Messages never repeat a value, so a mistyped password is not echoed into logs.
 */
export function redisQueueEntryIssues(entry: {
  readonly queueBackend?: unknown;
  readonly connection?: unknown;
}): RedisQueueConfigIssue[] {
  const issues: RedisQueueConfigIssue[] = [];
  if (
    entry.queueBackend !== undefined &&
    entry.queueBackend !== QUEUE_REDIS_BACKEND
  )
    issues.push({
      path: 'queueBackend',
      message: `must be "${QUEUE_REDIS_BACKEND}" or left out: no other BullMQ backend is registered.`,
    });
  let connection: unknown;
  try {
    // A backend without its own connection uses REDIS_URL.
    connection = connectionOrRedisUrl(entry.connection);
  } catch (error) {
    issues.push({ path: 'connection', message: (error as Error).message });
    return issues;
  }
  if (!record(connection)) {
    issues.push({
      path: 'connection',
      message: 'is required and must be an object of Redis connection options (or set REDIS_URL).',
    });
    return issues;
  }
  for (const [key, value] of Object.entries(connection)) {
    const check = CONNECTION_FIELDS[key];
    if (!check) {
      issues.push({
        path: `connection.${key}`,
        message: 'is not a supported Redis connection option.',
      });
      continue;
    }
    if (value === undefined) continue;
    const problem = check(value);
    if (problem) issues.push({ path: `connection.${key}`, message: problem });
  }
  if (connection.path !== undefined && connection.host !== undefined)
    issues.push({
      path: 'connection.path',
      message: 'cannot be combined with host.',
    });
  return issues;
}

/**
 * Checks every `adapter: redis` entry of the merged `queue` section, used or not, so `config check` reports what the
 * queue service would refuse at start. Register it beside `validateAppQueueConfig`.
 */
export const validateAppRedisQueueConfig: ConfigValidator<AppQueueConfig> = (
  value,
  context,
) => {
  if (!record(value) || !record(value.backends)) return;
  for (const [name, entry] of Object.entries(value.backends)) {
    if (!record(entry) || entry.adapter !== QUEUE_REDIS_ADAPTER) continue;
    for (const issue of redisQueueEntryIssues(entry))
      context.error(`backends.${name}.${issue.path}`, issue.message);
  }
};

/** The connection a queue backend entry runs on: its own `connection`, else the one `REDIS_URL` describes. */
export function resolveRedisQueueConnection(entry: {
  readonly connection?: unknown;
}): RedisQueueConnectionConfig {
  return connectionOrRedisUrl(
    entry.connection as RedisQueueConnectionConfig | undefined,
  ) as RedisQueueConnectionConfig;
}

/**
 * The password variable of one Redis backend entry, to spread into the `queue` section's `env`:
 * `env: { ...redisQueuePasswordEnvironment('redis') }` maps `QUEUE_REDIS_PASSWORD` to
 * `queue.backends.redis.connection.password`.
 */
export function redisQueuePasswordEnvironment(
  backend: string,
  variable = 'QUEUE_REDIS_PASSWORD',
): Record<string, EnvironmentMapping> {
  return {
    [variable]: envString(`backends.${backend}.connection.password`, {
      description: `Password of the Redis server the "${backend}" queue backend uses.`,
      secret: true,
      required: false,
    }),
  };
}

function record(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}
function nonEmptyString(value: unknown): string | undefined {
  return typeof value === 'string' && value.trim() !== ''
    ? undefined
    : 'must be a non-empty string.';
}
function anyString(value: unknown): string | undefined {
  return typeof value === 'string' ? undefined : 'must be a string.';
}
function positiveInteger(value: unknown): string | undefined {
  return Number.isInteger(value) && (value as number) > 0
    ? undefined
    : 'must be a positive integer.';
}
function integerIn(
  value: unknown,
  min: number,
  max: number,
): string | undefined {
  return Number.isInteger(value) &&
    (value as number) >= min &&
    (value as number) <= max
    ? undefined
    : `must be an integer from ${min} to ${max}.`;
}
function tlsOption(value: unknown): string | undefined {
  if (typeof value === 'boolean') return undefined;
  if (!record(value)) return 'must be a boolean or an object.';
  for (const [key, option] of Object.entries(value)) {
    if (key === 'servername' || key === 'ca') {
      if (typeof option !== 'string') return `${key} must be a string.`;
    } else if (key === 'rejectUnauthorized') {
      if (typeof option !== 'boolean') return `${key} must be a boolean.`;
    } else return `${key} is not a supported TLS option.`;
  }
  return undefined;
}
