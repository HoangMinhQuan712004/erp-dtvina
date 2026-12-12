import type { Application } from '@nocobase/app-server/application';
import { defineHttpMiddleware } from '@nocobase/app-server/router';
import { loggingToken } from '@nocobase/app-server/logging';
import { createServiceToken } from '@nocobase/service-provider';
import { Redis, type RedisOptions } from 'ioredis';

/**
 * Counts the requests the application answered with a 5xx code, minute by minute, for the "Lỗi máy chủ" row of Tình trạng
 * hệ thống (docs/design/tinh-trang-2.md, mục 3). With Redis every process adds to the same counters, so the number is the
 * whole application's; without it each process counts its own (a development application is one process).
 */

export const MINUTE_MS = 60_000;
/** A minute's counter is kept this long: the job reads the last few minutes, the check at most ten. */
const KEEP_SECONDS = 2 * 60 * 60;

export interface ErrorCounter {
  /** Counts one failed request. Never throws and never waits: counting must not slow or break an answer. */
  hit(at?: number): void;
  /** Failed requests answered in [from, to). */
  count(from: number, to: number): Promise<number>;
  close(): Promise<void>;
}

export const errorCounterToken = createServiceToken<ErrorCounter>(
  'erp2/system-status-error-counter',
);

const minuteOf = (at: number): number => Math.floor(at / MINUTE_MS);

function minutesIn(from: number, to: number): number[] {
  const minutes: number[] = [];
  for (let m = minuteOf(from); m * MINUTE_MS < to; m++) minutes.push(m);
  return minutes;
}

export class MemoryErrorCounter implements ErrorCounter {
  private readonly minutes = new Map<number, number>();

  hit(at = Date.now()): void {
    const minute = minuteOf(at);
    this.minutes.set(minute, (this.minutes.get(minute) ?? 0) + 1);
    const oldest = minute - KEEP_SECONDS / 60;
    for (const key of this.minutes.keys())
      if (key < oldest) this.minutes.delete(key);
  }

  count(from: number, to: number): Promise<number> {
    let total = 0;
    for (const minute of minutesIn(from, to))
      total += this.minutes.get(minute) ?? 0;
    return Promise.resolve(total);
  }

  close(): Promise<void> {
    return Promise.resolve();
  }
}

/** The part of ioredis the counter uses, so a test may stand in for it. */
export interface RedisLike {
  multi(): {
    incr(key: string): unknown;
    expire(key: string, seconds: number): unknown;
    exec(): Promise<unknown>;
  };
  mget(...keys: string[]): Promise<(string | null)[]>;
  quit(): Promise<unknown>;
}

export class RedisErrorCounter implements ErrorCounter {
  constructor(
    private readonly redis: RedisLike,
    private readonly prefix: string,
    private readonly onError?: (error: Error) => void,
  ) {}

  private key(minute: number): string {
    return `${this.prefix}:${minute}`;
  }

  hit(at = Date.now()): void {
    const key = this.key(minuteOf(at));
    try {
      const pipeline = this.redis.multi();
      pipeline.incr(key);
      pipeline.expire(key, KEEP_SECONDS);
      void pipeline.exec().catch((error: Error) => this.onError?.(error));
    } catch (error) {
      this.onError?.(error as Error);
    }
  }

  async count(from: number, to: number): Promise<number> {
    const keys = minutesIn(from, to).map((m) => this.key(m));
    if (!keys.length) return 0;
    const values = await this.redis.mget(...keys);
    return values.reduce((sum, value) => sum + Number(value ?? 0), 0);
  }

  async close(): Promise<void> {
    await this.redis.quit().catch(() => undefined);
  }
}

interface RedisConnection {
  readonly host?: string;
  readonly port?: number;
  readonly password?: string;
  readonly db?: number;
  readonly url?: string;
  readonly tls?: unknown;
}

/**
 * The Redis the application already uses for its background work: the default `jobs` backend's connection, or
 * `REDIS_URL` when that backend names none. Undefined when jobs run in memory.
 */
export function redisOf(
  jobs: unknown,
  env: Readonly<Record<string, string | undefined>>,
): { options: RedisOptions; url?: string; namespace: string } | undefined {
  const section = jobs as
    | {
        default?: string;
        backends?: Record<
          string,
          | {
              adapter?: string;
              namespace?: string;
              connection?: RedisConnection;
            }
          | undefined
        >;
      }
    | undefined;
  const backend = section?.default
    ? section.backends?.[section.default]
    : undefined;
  if (backend?.adapter !== 'redis') return undefined;
  const base: RedisOptions = {
    lazyConnect: true,
    // A counter that cannot reach Redis drops the count: never queue, never retry for long.
    enableOfflineQueue: false,
    maxRetriesPerRequest: 1,
    commandTimeout: 2000,
  };
  const namespace = backend.namespace ?? 'erp2';
  const connection = backend.connection;
  if (connection?.host || connection?.url)
    return {
      namespace,
      ...(connection.url ? { url: connection.url } : {}),
      options: {
        ...base,
        ...(connection.host ? { host: connection.host } : {}),
        ...(connection.port ? { port: connection.port } : {}),
        ...(connection.password ? { password: connection.password } : {}),
        ...(connection.db !== undefined ? { db: connection.db } : {}),
        ...(connection.tls ? { tls: {} } : {}),
      },
    };
  return env.REDIS_URL
    ? { namespace, url: env.REDIS_URL, options: base }
    : undefined;
}

export function createErrorCounter(
  jobs: unknown,
  env: Readonly<Record<string, string | undefined>>,
  onError?: (error: Error) => void,
): ErrorCounter {
  const redis = redisOf(jobs, env);
  // A test run never writes into a shared Redis: the number of the development application is the application's own.
  if (!redis || env.VITEST) return new MemoryErrorCounter();
  const client = redis.url
    ? new Redis(redis.url, redis.options)
    : new Redis(redis.options);
  // Without a listener ioredis writes every connection error to the console.
  client.on('error', (error: Error) => onError?.(error));
  void client.connect().catch((error: Error) => onError?.(error));
  return new RedisErrorCounter(
    client,
    `${redis.namespace}:system-status:errors`,
    onError,
  );
}

let lastLogged = 0;
/** Says which request failed (method, path without query, status), at most once a second, so a burst can be traced. */
function logServerError(
  app: Application,
  method: string,
  path: string,
  status: number,
): void {
  const at = Date.now();
  if (at - lastLogged < 1000 || !app.container.has(loggingToken)) return;
  lastLogged = at;
  app.container
    .resolve(loggingToken)
    .getLogger('system-status')
    .warn({ method, path, status }, 'server error answered');
}

/**
 * Counts what leaves the application as a 5xx, whoever caused it. It sits first among the middleware so it sees the
 * answer after every other one has had its say; an error nobody caught counts as the 500 the error handler answers.
 */
export const serverErrorCountMiddleware = defineHttpMiddleware<Application>({
  name: 'erp2/system-status/errors',
  register(router, app) {
    router.use('*', async (context, next) => {
      let failed = false;
      try {
        await next();
      } catch (error) {
        failed = true;
        throw error;
      } finally {
        if (failed || context.res.status >= 500) {
          const container = app.container;
          if (container.has(errorCounterToken))
            container.resolve(errorCounterToken).hit();
          logServerError(
            app,
            context.req.method,
            context.req.path,
            failed ? 500 : context.res.status,
          );
        }
      }
    });
  },
});
