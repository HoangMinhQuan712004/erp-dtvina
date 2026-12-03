import {
  defineAppConfig,
  envString,
  type AppConfigFactory,
  type ConfigValidator,
} from '@nocobase/app-server/config';
import {
  defineRealtimeConfig,
  type AppRealtimeConfig,
} from '@nocobase/app-server/realtime';

import type { RedisRealtimeConnectionOptions } from '../broker/redis-broker.js';
import { connectionOrRedisUrl } from './redis-url.js';

export * from './redis-url.js';

/** The `realtime.broker.adapter` this plugin registers. */
export const REALTIME_REDIS_ADAPTER = 'redis';

/** The connection fields accepted under `realtime.broker.connection`. */
export interface RealtimeRedisConnectionConfig {
  readonly host?: string;
  readonly port?: number;
  /** A Unix socket path instead of host and port. */
  readonly path?: string;
  readonly username?: string;
  readonly password?: string;
  /** Selects a logical database for commands only: Pub/Sub channels are shared by every database number. */
  readonly db?: number;
  readonly tls?:
    | boolean
    | {
        readonly servername?: string;
        readonly rejectUnauthorized?: boolean;
        readonly ca?: string;
      };
  /** Shown by `CLIENT LIST`; both connections of a broker carry it. */
  readonly connectionName?: string;
  /** Per-command budget, including PUBLISH. Defaults to 5000 ms. */
  readonly commandTimeout?: number;
  readonly connectTimeout?: number;
  readonly family?: 0 | 4 | 6;
}

/** `realtime.broker` when it selects Redis. Namespace stays at `realtime.namespace`. */
export interface RealtimeRedisBrokerConfig {
  readonly adapter: typeof REALTIME_REDIS_ADAPTER;
  readonly connection?: RealtimeRedisConnectionConfig;
  /** How long the application start waits for Redis. Defaults to 5000 ms. */
  readonly setupTimeoutMs?: number;
  /** Upper bound of the jittered reconnect delay. Defaults to 2000 ms. */
  readonly maxReconnectDelayMs?: number;
}

export interface RealtimeRedisConfigIssue {
  /** Relative to `realtime`. */
  readonly path: string;
  readonly message: string;
}

export interface ResolvedRealtimeRedisBrokerOptions {
  readonly connection: RedisRealtimeConnectionOptions;
  readonly setupTimeoutMs: number | undefined;
  readonly maxReconnectDelayMs: number | undefined;
}

const BROKER_FIELDS = new Set([
  'adapter',
  'connection',
  'setupTimeoutMs',
  'maxReconnectDelayMs',
]);
const CONNECTION_FIELDS: Readonly<Record<string, FieldCheck>> = {
  host: nonEmptyString,
  port: (value) => integerIn(value, 1, 65_535),
  path: nonEmptyString,
  username: anyString,
  password: anyString,
  db: (value) => integerIn(value, 0, 1_000_000),
  tls: tlsOption,
  connectionName: nonEmptyString,
  commandTimeout: positiveInteger,
  connectTimeout: positiveInteger,
  family: (value) =>
    value === 0 || value === 4 || value === 6
      ? undefined
      : 'must be 0, 4 or 6.',
};
type FieldCheck = (value: unknown) => string | undefined;

/**
 * Problems of `realtime.broker` for the Redis adapter, with paths relative to `realtime`. Nothing is reported for
 * another adapter. Messages never repeat a value, so a mistyped password is not echoed into logs.
 */
export function realtimeRedisBrokerIssues(
  broker: unknown,
): RealtimeRedisConfigIssue[] {
  if (!record(broker) || broker.adapter !== REALTIME_REDIS_ADAPTER) return [];
  const issues: RealtimeRedisConfigIssue[] = [];
  for (const key of Object.keys(broker))
    if (!BROKER_FIELDS.has(key))
      issues.push({
        path: `broker.${key}`,
        message: 'is not a Redis realtime broker option.',
      });
  for (const key of ['setupTimeoutMs', 'maxReconnectDelayMs'] as const) {
    if (broker[key] === undefined) continue;
    const problem = positiveInteger(broker[key]);
    if (problem) issues.push({ path: `broker.${key}`, message: problem });
  }
  let connection: unknown;
  try {
    // Without its own connection the broker uses REDIS_URL, when set.
    connection = connectionOrRedisUrl(broker.connection);
  } catch (error) {
    issues.push({
      path: 'broker.connection',
      message: (error as Error).message,
    });
    return issues;
  }
  if (connection === undefined) return issues;
  if (!record(connection)) {
    issues.push({ path: 'broker.connection', message: 'must be an object.' });
    return issues;
  }
  for (const [key, value] of Object.entries(connection)) {
    const check = CONNECTION_FIELDS[key];
    if (!check) {
      issues.push({
        path: `broker.connection.${key}`,
        message: 'is not a supported Redis connection option.',
      });
      continue;
    }
    if (value === undefined) continue;
    const problem = check(value);
    if (problem)
      issues.push({ path: `broker.connection.${key}`, message: problem });
  }
  if (connection.path !== undefined && connection.host !== undefined)
    issues.push({
      path: 'broker.connection.path',
      message: 'cannot be combined with host.',
    });
  return issues;
}

/** Validates the Redis part of the merged `realtime` section; the host validates the rest. */
export const validateRealtimeRedisConfig: ConfigValidator<AppRealtimeConfig> = (
  value,
  context,
) => {
  if (!record(value)) return;
  for (const issue of realtimeRedisBrokerIssues(value.broker))
    context.error(issue.path, issue.message);
};

/**
 * The application's `realtime` section with the Redis broker's validation and its password variable. Use it in place
 * of `defineRealtimeConfig()` from `@nocobase/app-server/realtime`; without `broker.adapter: redis` it behaves the
 * same and keeps the in-memory broker.
 */
export function defineRealtimeRedisConfig(
  defaults: AppRealtimeConfig = {},
): AppConfigFactory<AppRealtimeConfig> {
  const host = defineRealtimeConfig(defaults);
  return defineAppConfig<AppRealtimeConfig>({
    defaults,
    validate: [
      ...((host.rules?.validators ??
        []) as ConfigValidator<AppRealtimeConfig>[]),
      validateRealtimeRedisConfig,
    ],
    env: {
      REALTIME_REDIS_PASSWORD: envString('broker.connection.password', {
        description:
          'Password of the Redis server the realtime broker publishes to, when realtime.broker.adapter is redis.',
        secret: true,
        required: false,
      }),
    },
  });
}

/** Turns a validated `realtime.broker` into broker options; throws a TypeError listing every problem. */
export function resolveRealtimeRedisBrokerOptions(
  broker: unknown,
): ResolvedRealtimeRedisBrokerOptions {
  if (!record(broker) || broker.adapter !== REALTIME_REDIS_ADAPTER)
    throw new TypeError(
      `realtime.broker.adapter must be "${REALTIME_REDIS_ADAPTER}" for the Redis realtime broker.`,
    );
  const issues = realtimeRedisBrokerIssues(broker);
  if (issues.length)
    throw new TypeError(
      issues
        .map(({ path, message }) => `realtime.${path} ${message}`)
        .join(' '),
    );
  const connection = (connectionOrRedisUrl(broker.connection) ??
    {}) as RealtimeRedisConnectionConfig;
  const { tls, ...rest } = connection;
  return {
    connection: {
      ...rest,
      ...(tls === undefined || tls === false
        ? {}
        : { tls: tls === true ? {} : { ...tls } }),
    },
    setupTimeoutMs: broker.setupTimeoutMs as number | undefined,
    maxReconnectDelayMs: broker.maxReconnectDelayMs as number | undefined,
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
