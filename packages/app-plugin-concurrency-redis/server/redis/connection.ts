import { ConcurrentConfigurationError } from '@nocobase/concurrency';
import type { RedisOptions } from 'ioredis';

/**
 * The `connection` object of a `concurrency.backends.<name>` entry whose adapter is `redis`. One single Redis server
 * (or a primary behind a fixed address); Cluster and Sentinel are not supported.
 */
export interface RedisConcurrencyConnection {
  /** Host name or address. Required, so an entry never falls back to a local server silently. */
  readonly host: string;
  /** TCP port, 6379 by default. */
  readonly port?: number;
  /** Logical database index, 0 by default. */
  readonly db?: number;
  /** ACL user name (Redis 6+). */
  readonly username?: string;
  /** Password; keep it out of `config.yml` and map it from an environment variable in the configuration factory. */
  readonly password?: string;
  /** Connect with TLS using Node's default certificate verification. */
  readonly tls?: boolean;
  /** Milliseconds to establish a connection, 5000 by default. */
  readonly connectTimeout?: number;
  /**
   * Milliseconds after which one Redis command (acquire attempt, renewal, release) fails, 5000 by default. It also
   * bounds how long a command waits in the offline queue while the client reconnects.
   */
  readonly commandTimeout?: number;
}

const FIELDS = new Set([
  'host',
  'port',
  'db',
  'username',
  'password',
  'tls',
  'connectTimeout',
  'commandTimeout',
]);
export const DEFAULT_COMMAND_TIMEOUT_MS = 5000;
export const DEFAULT_CONNECT_TIMEOUT_MS = 5000;

function fail(path: string, message: string): never {
  throw new ConcurrentConfigurationError(`${path}: ${message}`);
}
function integer(
  value: unknown,
  path: string,
  min: number,
  max: number,
): number | undefined {
  if (value === undefined) return undefined;
  if (
    typeof value !== 'number' ||
    !Number.isInteger(value) ||
    value < min ||
    value > max
  )
    fail(path, `Expected an integer between ${min} and ${max}.`);
  return value;
}
function text(value: unknown, path: string): string | undefined {
  if (value === undefined) return undefined;
  if (typeof value !== 'string' || value.length === 0)
    fail(path, 'Expected a non-empty string.');
  return value;
}

/** Validates without I/O; messages name fields only and never echo values (a password must not reach a log). */
export function validateRedisConnection(
  value: unknown,
  path: string,
): RedisConcurrencyConnection {
  if (
    value === null ||
    typeof value !== 'object' ||
    Array.isArray(value) ||
    (Object.getPrototypeOf(value) !== Object.prototype &&
      Object.getPrototypeOf(value) !== null)
  )
    fail(path, 'Redis requires a connection object.');
  const source = value as Record<string | symbol, unknown>;
  for (const field of Reflect.ownKeys(source))
    if (typeof field !== 'string' || !FIELDS.has(field))
      fail(path, 'Unknown Redis connection field.');
  const host = text(source.host, `${path}.host`);
  if (host === undefined) fail(`${path}.host`, 'Redis requires a host.');
  if (source.tls !== undefined && typeof source.tls !== 'boolean')
    fail(`${path}.tls`, 'Expected a boolean.');
  const port = integer(source.port, `${path}.port`, 1, 65535);
  const db = integer(source.db, `${path}.db`, 0, 2147483647);
  const username = text(source.username, `${path}.username`);
  const password = text(source.password, `${path}.password`);
  const connectTimeout = integer(
    source.connectTimeout,
    `${path}.connectTimeout`,
    1,
    2147483647,
  );
  const commandTimeout = integer(
    source.commandTimeout,
    `${path}.commandTimeout`,
    1,
    2147483647,
  );
  return {
    host,
    ...(port === undefined ? {} : { port }),
    ...(db === undefined ? {} : { db }),
    ...(username === undefined ? {} : { username }),
    ...(password === undefined ? {} : { password }),
    ...(source.tls === undefined ? {} : { tls: source.tls }),
    ...(connectTimeout === undefined ? {} : { connectTimeout }),
    ...(commandTimeout === undefined ? {} : { commandTimeout }),
  };
}

/**
 * Client options chosen for locking rather than caching:
 * - `lazyConnect`: creating an instance performs no I/O; `start()` connects.
 * - `commandTimeout`: every command, including one waiting in the offline queue during a reconnect, settles in bounded
 *   time, so shutdown can always drain and a waiter never hangs on a dead server.
 * - `maxRetriesPerRequest: null`: the command timeout alone decides when a queued command fails.
 * - `autoResendUnfulfilledCommands: false`: a command in flight when the connection drops fails instead of running
 *   again later behind the caller's back (a resent SET could otherwise grant a lock nobody is waiting for).
 */
export function redisClientOptions(
  connection: RedisConcurrencyConnection,
): RedisOptions {
  return {
    host: connection.host,
    port: connection.port ?? 6379,
    db: connection.db ?? 0,
    ...(connection.username === undefined
      ? {}
      : { username: connection.username }),
    ...(connection.password === undefined
      ? {}
      : { password: connection.password }),
    ...(connection.tls ? { tls: {} } : {}),
    connectTimeout: connection.connectTimeout ?? DEFAULT_CONNECT_TIMEOUT_MS,
    commandTimeout: connection.commandTimeout ?? DEFAULT_COMMAND_TIMEOUT_MS,
    connectionName: 'nocobase-concurrency',
    lazyConnect: true,
    enableOfflineQueue: true,
    maxRetriesPerRequest: null,
    autoResendUnfulfilledCommands: false,
    enableAutoPipelining: false,
    retryStrategy: (times: number) => Math.min(times * 100, 2000),
  };
}
