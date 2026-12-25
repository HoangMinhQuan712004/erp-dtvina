import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';

import type { Application } from '@nocobase/app-server/application';
import { defineHttpMiddleware } from '@nocobase/app-server/router';
import { loggingToken } from '@nocobase/app-server/logging';
import { createServiceToken } from '@nocobase/service-provider';
import { Redis, type RedisOptions } from 'ioredis';
import { matchedRoutes } from 'hono/route';

/**
 * Counts the requests the application answered with a 5xx code, minute by minute, for the "Lỗi máy chủ" row of Tình trạng
 * hệ thống (docs/design/tinh-trang-2.md, mục 3). With Redis every process adds to the same counters, so the number is the
 * whole application's; without it each process counts its own (a development application is one process) and keeps them
 * in a file, so a restart loses neither the number nor the list behind it.
 */

export const MINUTE_MS = 60_000;
/** A minute's counter is kept this long: the job reads the last few minutes, the check at most ten. */
const KEEP_SECONDS = 2 * 60 * 60;

/** Which request failed: the route it matched (never the path with ids in it) and a short sample of what went wrong. */
export interface ErrorDetail {
  readonly method: string;
  readonly route: string;
  readonly status: number;
  readonly message?: string;
}

/** The failures of one route over a stretch of time. */
export interface ErrorRoute {
  readonly method: string;
  readonly route: string;
  readonly count: number;
  readonly lastAt: number;
  readonly status: number;
  readonly sample?: string;
}

/** Routes are kept by hour for this long, then expire by themselves (a day and a bit, so a 24 hour read is whole). */
const ROUTE_KEEP_SECONDS = 25 * 60 * 60;
const HOUR_MS = 60 * 60_000;
const MAX_SAMPLE = 160;
/** More routes than this in one hour are not kept: a flood of distinct paths must not grow the store. */
const MAX_ROUTES_PER_HOUR = 200;

const hourOf = (at: number): number => Math.floor(at / HOUR_MS);

export interface ErrorCounter {
  /** Counts one failed request. Never throws and never waits: counting must not slow or break an answer. */
  hit(at?: number, detail?: ErrorDetail): void;
  /** Failed requests answered in [from, to). */
  count(from: number, to: number): Promise<number>;
  /** The routes that failed in [from, to), the most failures first. */
  routes(from: number, to: number): Promise<ErrorRoute[]>;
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

/** A burst of failures is written once, this long after its first. */
const SAVE_AFTER_MS = 1000;

export class MemoryErrorCounter implements ErrorCounter {
  private readonly minutes = new Map<number, number>();
  private readonly byRoute = new Map<
    string,
    { hour: number; entry: ErrorRoute }
  >();
  private saving: ReturnType<typeof setTimeout> | undefined;

  constructor(private readonly file?: string) {
    if (!file) return;
    try {
      const kept = JSON.parse(readFileSync(file, 'utf8')) as {
        minutes: [number, number][];
        routes: [string, { hour: number; entry: ErrorRoute }][];
      };
      for (const [minute, count] of kept.minutes)
        this.minutes.set(minute, count);
      for (const [key, route] of kept.routes) this.byRoute.set(key, route);
    } catch {
      // No file yet, or a broken one: counting starts from nothing.
    }
  }

  private save(): void {
    if (this.saving) clearTimeout(this.saving);
    this.saving = undefined;
    if (!this.file) return;
    try {
      mkdirSync(dirname(this.file), { recursive: true });
      writeFileSync(
        this.file,
        JSON.stringify({
          minutes: [...this.minutes],
          routes: [...this.byRoute],
        }),
      );
    } catch {
      // A file that cannot be written loses the numbers at the next restart, and nothing else.
    }
  }

  hit(at = Date.now(), detail?: ErrorDetail): void {
    if (detail) {
      const hour = hourOf(at);
      const key = `${hour} ${detail.method} ${detail.route}`;
      const old = this.byRoute.get(key)?.entry;
      for (const [k, v] of this.byRoute)
        if (v.hour < hour - ROUTE_KEEP_SECONDS / 3600) this.byRoute.delete(k);
      if (old || this.byRoute.size < MAX_ROUTES_PER_HOUR * 25)
        this.byRoute.set(key, {
          hour,
          entry: {
            method: detail.method,
            route: detail.route,
            count: (old?.count ?? 0) + 1,
            lastAt: at,
            status: detail.status,
            ...(detail.message ? { sample: clip(detail.message) } : {}),
          },
        });
    }
    const minute = minuteOf(at);
    this.minutes.set(minute, (this.minutes.get(minute) ?? 0) + 1);
    const oldest = minute - KEEP_SECONDS / 60;
    for (const key of this.minutes.keys())
      if (key < oldest) this.minutes.delete(key);
    if (this.file && !this.saving) {
      this.saving = setTimeout(() => this.save(), SAVE_AFTER_MS);
      this.saving.unref?.();
    }
  }

  count(from: number, to: number): Promise<number> {
    let total = 0;
    for (const minute of minutesIn(from, to))
      total += this.minutes.get(minute) ?? 0;
    return Promise.resolve(total);
  }

  routes(from: number, to: number): Promise<ErrorRoute[]> {
    const merged = new Map<string, ErrorRoute>();
    for (const { hour, entry } of this.byRoute.values()) {
      if (hour < hourOf(from) || hour > hourOf(to - 1)) continue;
      mergeRoute(merged, entry);
    }
    return Promise.resolve(sortRoutes(merged));
  }

  close(): Promise<void> {
    if (this.saving) this.save();
    return Promise.resolve();
  }
}

const clip = (text: string): string =>
  text.length > MAX_SAMPLE ? `${text.slice(0, MAX_SAMPLE - 1)}…` : text;

function mergeRoute(into: Map<string, ErrorRoute>, entry: ErrorRoute): void {
  const key = `${entry.method} ${entry.route}`;
  const old = into.get(key);
  if (!old) {
    into.set(key, entry);
    return;
  }
  const newer = entry.lastAt >= old.lastAt ? entry : old;
  into.set(key, {
    ...newer,
    count: old.count + entry.count,
    ...((newer.sample ?? old.sample)
      ? { sample: newer.sample ?? old.sample! }
      : {}),
  });
}

const sortRoutes = (merged: Map<string, ErrorRoute>): ErrorRoute[] =>
  [...merged.values()].sort((a, b) => b.count - a.count || b.lastAt - a.lastAt);

/** The part of ioredis the counter uses, so a test may stand in for it. */
export interface RedisLike {
  multi(): {
    incr(key: string): unknown;
    expire(key: string, seconds: number): unknown;
    hincrby(key: string, field: string, by: number): unknown;
    hset(key: string, field: string, value: string): unknown;
    exec(): Promise<unknown>;
  };
  mget(...keys: string[]): Promise<(string | null)[]>;
  hgetall(key: string): Promise<Record<string, string>>;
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

  hit(at = Date.now(), detail?: ErrorDetail): void {
    const key = this.key(minuteOf(at));
    try {
      const pipeline = this.redis.multi();
      pipeline.incr(key);
      pipeline.expire(key, KEEP_SECONDS);
      if (detail) {
        // One hash of counts and one of the last failure of each route, per hour; both expire by themselves.
        const counts = `${this.prefix}:routes:${hourOf(at)}`;
        const lasts = `${this.prefix}:routelast:${hourOf(at)}`;
        const field = `${detail.method} ${detail.route}`;
        pipeline.hincrby(counts, field, 1);
        pipeline.hset(
          lasts,
          field,
          JSON.stringify({
            at,
            status: detail.status,
            ...(detail.message ? { message: clip(detail.message) } : {}),
          }),
        );
        pipeline.expire(counts, ROUTE_KEEP_SECONDS);
        pipeline.expire(lasts, ROUTE_KEEP_SECONDS);
      }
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

  async routes(from: number, to: number): Promise<ErrorRoute[]> {
    const merged = new Map<string, ErrorRoute>();
    for (let hour = hourOf(from); hour <= hourOf(to - 1); hour++) {
      const [counts, lasts] = await Promise.all([
        this.redis.hgetall(`${this.prefix}:routes:${hour}`),
        this.redis.hgetall(`${this.prefix}:routelast:${hour}`),
      ]);
      for (const [field, count] of Object.entries(counts)) {
        const space = field.indexOf(' ');
        let last: { at?: number; status?: number; message?: string } = {};
        try {
          last = JSON.parse(lasts[field] ?? '{}') as typeof last;
        } catch {
          // A broken value keeps the count and loses the sample.
        }
        mergeRoute(merged, {
          method: field.slice(0, space),
          route: field.slice(space + 1),
          count: Number(count),
          lastAt: last.at ?? hour * HOUR_MS,
          status: last.status ?? 500,
          ...(last.message ? { sample: last.message } : {}),
        });
      }
    }
    return sortRoutes(merged);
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
  file?: string,
): ErrorCounter {
  const redis = redisOf(jobs, env);
  // A test run never writes into a shared Redis: the number of the development application is the application's own.
  if (!redis || env.VITEST)
    return new MemoryErrorCounter(env.VITEST ? undefined : file);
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

/** The route pattern that answered (`/api/reports/:id`), not the path asked: ids would make every request its own row. */
function routeOf(context: Parameters<typeof matchedRoutes>[0]): string {
  // A catch-all (`/*`, `/api/*`) names nothing; the last route that names a real pattern does.
  const found = matchedRoutes(context).filter(
    (route) => !route.path.endsWith('*'),
  );
  const path = found.at(-1)?.path ?? context.req.path;
  return path
    .replace(/\/[0-9a-f]{8}-[0-9a-f-]{27}|\/\d+/giu, '/:id')
    .slice(0, 120);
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
      let failedMessage: string | undefined;
      try {
        await next();
      } catch (error) {
        failed = true;
        failedMessage = error instanceof Error ? error.message : undefined;
        throw error;
      } finally {
        if (failed || context.res.status >= 500) {
          const container = app.container;
          if (container.has(errorCounterToken))
            container.resolve(errorCounterToken).hit(Date.now(), {
              method: context.req.method,
              route: routeOf(context),
              status: failed ? 500 : context.res.status,
              // Hono answers an error nobody caught itself and leaves it on the context.
              ...((failedMessage ?? context.error?.message)
                ? { message: failedMessage ?? context.error?.message }
                : {}),
            });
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
