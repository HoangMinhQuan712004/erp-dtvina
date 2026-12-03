/**
 * Redis options of a `jobs.backends.<name>` entry whose adapter is `redis`, and their pure resolution.
 *
 * Derived from the open-source `@nocobase/jobs` before the Redis backends were extracted:
 * nocobase/nocobase commit a0b45681ee^ (2026-10-29), `packages/libs/jobs/src/config.ts`
 * (`JobsRetentionPolicy`, `JobsRedisConnectionOptions`, `RedisJobsAdapterConfig`, the retention defaults and the
 * `redis` branch of `resolveJobsConfig`). Adapted to today's contract, where `@nocobase/jobs` resolves the common
 * fields and a registered implementation resolves only its own.
 */
import type {
  JobsAdapterConfig,
  JobsConfigDefaults,
  ResolvedJobsConfig,
} from '@nocobase/jobs';

/** The adapter name this plugin registers. */
export const REDIS_JOBS_ADAPTER = 'redis';

/**
 * How many finished jobs BullMQ keeps: `true` removes them at once, `false` keeps all, a number keeps that many, and
 * `{ count, age }` bounds by count and by age in seconds.
 */
export type JobsRetentionPolicy =
  boolean | number | { readonly count?: number; readonly age?: number };

/**
 * Redis connection options handed to BullMQ (ioredis options). They are plain options, never a client instance:
 * BullMQ owns every connection it opens. `url` (`redis://` or `rediss://`) is split into the matching options.
 */
export interface JobsRedisConnectionOptions {
  readonly host?: string;
  readonly port?: number;
  readonly db?: number;
  readonly username?: string;
  readonly password?: string;
  readonly url?: string;
  readonly tls?: boolean | Readonly<Record<string, unknown>>;
  readonly [option: string]: unknown;
}

/** BullMQ worker timing. Shorter values recover a crashed process's work sooner and cost more Redis calls. */
export interface RedisJobsWorkerOptions {
  /** How long a worker's lock on an active job lasts before it must be renewed, in ms. BullMQ default 30000. */
  readonly lockDuration?: number;
  /** How often a worker looks for jobs whose lock expired, in ms. BullMQ default 30000. */
  readonly stalledInterval?: number;
  /** How many times a job may stall before it fails. BullMQ default 1. */
  readonly maxStalledCount?: number;
}

export interface RedisJobsAdapterConfig extends JobsAdapterConfig {
  readonly adapter: 'redis';
  readonly connection: JobsRedisConnectionOptions;
  readonly removeOnComplete?: JobsRetentionPolicy;
  readonly removeOnFail?: JobsRetentionPolicy;
  readonly worker?: RedisJobsWorkerOptions;
}

/** Connection options as BullMQ receives them: `url` already split, `tls: true` turned into `{}`. */
export type ResolvedRedisConnection = Readonly<Record<string, unknown>>;

export interface ResolvedRedisJobsConfig extends ResolvedJobsConfig {
  readonly adapter: 'redis';
  readonly connection: ResolvedRedisConnection;
  readonly removeOnComplete: JobsRetentionPolicy;
  readonly removeOnFail: JobsRetentionPolicy;
  readonly worker: RedisJobsWorkerOptions;
}

export const DEFAULT_REMOVE_ON_COMPLETE: JobsRetentionPolicy = Object.freeze({
  count: 1000,
});
export const DEFAULT_REMOVE_ON_FAIL: JobsRetentionPolicy = Object.freeze({
  age: 604_800,
});

const KNOWN_OPTIONS = new Set([
  'adapter',
  'namespace',
  'concurrency',
  'attempts',
  'connection',
  'removeOnComplete',
  'removeOnFail',
  'worker',
]);
const WORKER_OPTIONS = ['lockDuration', 'stalledInterval', 'maxStalledCount'];

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return (
    value !== null &&
    typeof value === 'object' &&
    !Array.isArray(value) &&
    (Object.getPrototypeOf(value) === Object.prototype ||
      Object.getPrototypeOf(value) === null)
  );
}

function retention(
  value: unknown,
  label: string,
  fallback: JobsRetentionPolicy,
): JobsRetentionPolicy {
  if (value === undefined) return fallback;
  if (typeof value === 'boolean') return value;
  if (typeof value === 'number') {
    if (!Number.isInteger(value) || value < 0)
      throw new Error(`${label} must be a non-negative integer.`);
    return value;
  }
  if (!isPlainObject(value))
    throw new Error(
      `${label} must be a boolean, a count or an object with count and age.`,
    );
  for (const key of Object.keys(value))
    if (key !== 'count' && key !== 'age')
      throw new Error(`${label} accepts only count and age.`);
  for (const key of ['count', 'age'] as const) {
    const bound = value[key];
    if (bound !== undefined && (!Number.isInteger(bound) || Number(bound) < 0))
      throw new Error(`${label}.${key} must be a non-negative integer.`);
  }
  return Object.freeze({
    ...(value.count !== undefined ? { count: value.count as number } : {}),
    ...(value.age !== undefined ? { age: value.age as number } : {}),
  });
}

function redisUrlConnection(
  env: Readonly<Record<string, string | undefined>>,
): { url: string } | undefined {
  const url = env.REDIS_URL?.trim();
  return url ? { url } : undefined;
}

/** Splits `redis://user:pass@host:port/db` into ioredis options; explicit options win over the URL. */
function connectionOf(value: unknown, key: string): ResolvedRedisConnection {
  if (!isPlainObject(value))
    throw new Error(
      `Jobs configuration "${key}" needs a redis connection object.`,
    );
  const { url, tls, ...rest } = value;
  let fromUrl: Record<string, unknown> = {};
  if (url !== undefined) {
    if (typeof url !== 'string')
      throw new Error(
        `Jobs configuration "${key}" connection.url must be a string.`,
      );
    let parsed: URL;
    try {
      parsed = new URL(url);
    } catch {
      throw new Error(
        `Jobs configuration "${key}" connection.url is not a valid URL.`,
      );
    }
    if (parsed.protocol !== 'redis:' && parsed.protocol !== 'rediss:')
      throw new Error(
        `Jobs configuration "${key}" connection.url must start with redis:// or rediss://.`,
      );
    const db = parsed.pathname.replace(/^\//u, '');
    fromUrl = {
      ...(parsed.hostname ? { host: parsed.hostname } : {}),
      ...(parsed.port ? { port: Number(parsed.port) } : {}),
      ...(parsed.username
        ? { username: decodeURIComponent(parsed.username) }
        : {}),
      ...(parsed.password
        ? { password: decodeURIComponent(parsed.password) }
        : {}),
      ...(db ? { db: Number(db) } : {}),
      ...(parsed.protocol === 'rediss:' ? { tls: {} } : {}),
    };
  }
  if (rest.port !== undefined && !Number.isInteger(rest.port))
    throw new Error(
      `Jobs configuration "${key}" connection.port must be an integer.`,
    );
  if (
    rest.db !== undefined &&
    (!Number.isInteger(rest.db) || Number(rest.db) < 0)
  )
    throw new Error(
      `Jobs configuration "${key}" connection.db must be a non-negative integer.`,
    );
  if (tls !== undefined && typeof tls !== 'boolean' && !isPlainObject(tls))
    throw new Error(
      `Jobs configuration "${key}" connection.tls must be a boolean or an object.`,
    );
  const tlsOption =
    tls === true ? { tls: {} } : isPlainObject(tls) ? { tls: { ...tls } } : {};
  return Object.freeze({ ...fromUrl, ...rest, ...tlsOption });
}

function workerOf(value: unknown, key: string): RedisJobsWorkerOptions {
  if (value === undefined) return Object.freeze({});
  if (!isPlainObject(value))
    throw new Error(`Jobs configuration "${key}" worker must be an object.`);
  const resolved: Record<string, number> = {};
  for (const [option, bound] of Object.entries(value)) {
    if (!WORKER_OPTIONS.includes(option))
      throw new Error(
        `Jobs configuration "${key}" worker accepts only ${WORKER_OPTIONS.join(', ')}.`,
      );
    const minimum = option === 'maxStalledCount' ? 0 : 1;
    if (!Number.isInteger(bound) || Number(bound) < minimum)
      throw new Error(
        `Jobs configuration "${key}" worker.${option} must be an integer of at least ${String(minimum)}.`,
      );
    resolved[option] = bound as number;
  }
  return Object.freeze(resolved);
}

/**
 * The pure `resolve` step of the Redis implementation: no I/O, no environment. `base` carries what `@nocobase/jobs`
 * already resolved (key, scope, namespace, concurrency, attempts).
 */
export function resolveRedisJobsConfig(
  config: JobsAdapterConfig,
  base: ResolvedJobsConfig,
  _defaults?: JobsConfigDefaults,
  env: Readonly<Record<string, string | undefined>> = process.env,
): ResolvedRedisJobsConfig {
  for (const option of Object.keys(config))
    if (!KNOWN_OPTIONS.has(option))
      throw new Error(
        `Jobs configuration "${base.key}" has the unknown redis option "${option}".`,
      );
  return Object.freeze({
    ...base,
    adapter: 'redis' as const,
    // A backend without its own connection uses REDIS_URL (the shared Redis address of the deployment).
    connection: connectionOf(
      config.connection ?? redisUrlConnection(env),
      base.key,
    ),
    removeOnComplete: retention(
      config.removeOnComplete,
      `Jobs configuration "${base.key}" removeOnComplete`,
      DEFAULT_REMOVE_ON_COMPLETE,
    ),
    removeOnFail: retention(
      config.removeOnFail,
      `Jobs configuration "${base.key}" removeOnFail`,
      DEFAULT_REMOVE_ON_FAIL,
    ),
    worker: workerOf(config.worker, base.key),
  });
}

/** `host:port/db` of a connection, for diagnostics; never includes credentials. */
export function describeRedisTarget(
  connection: ResolvedRedisConnection,
): string {
  const host =
    typeof connection.host === 'string' ? connection.host : '127.0.0.1';
  const port = typeof connection.port === 'number' ? connection.port : 6379;
  const db = typeof connection.db === 'number' ? connection.db : 0;
  return `${host}:${String(port)}/${String(db)}`;
}
