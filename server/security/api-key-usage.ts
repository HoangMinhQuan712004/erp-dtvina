import type { Application } from '@nocobase/app-server/application';
import { defineHttpMiddleware } from '@nocobase/app-server/router';
import { Redis } from 'ioredis';

import { redisOf } from '../system-status/error-counter.js';

/**
 * How many calls each API key made, day by day, for the personal API key pages (docs/design/vong-3-in-an-ca-nhan.md).
 *
 * With Redis every process adds to the same counters (one `INCR` per call, never a database write), so the number is the
 * whole application's whichever process answered; without it each process counts its own (a development application is
 * one process). A day's counter lives `KEEP_DAYS` days, so reading seven days always finds all of them. Counting never
 * waits and never throws: a call must not be slower or fail because a counter could not be written.
 */

export const KEEP_DAYS = 8;
const DAY_MS = 86_400_000;
const KEEP_SECONDS = KEEP_DAYS * 86_400;

/** The UTC day number of an instant. */
export const dayOf = (at: number): number => Math.floor(at / DAY_MS);

export interface ApiKeyUsage {
  /** Counts one call of a key. */
  hit(keyId: string, at?: number): void;
  /**
   * Calls per day of each key, today first: `[today, yesterday, …]`, `days` entries (at most `KEEP_DAYS`). A key with
   * no calls has zeros.
   */
  counts(
    keyIds: readonly string[],
    days: number,
    now?: number,
  ): Promise<Record<string, number[]>>;
  close(): Promise<void>;
}

const span = (days: number) =>
  Math.min(Math.max(1, Math.floor(days)), KEEP_DAYS);

export class MemoryApiKeyUsage implements ApiKeyUsage {
  private readonly days = new Map<string, number>();

  hit(keyId: string, at = Date.now()): void {
    const day = dayOf(at);
    const key = `${keyId}:${day}`;
    this.days.set(key, (this.days.get(key) ?? 0) + 1);
    const oldest = day - KEEP_DAYS;
    for (const stored of this.days.keys())
      if (Number(stored.slice(stored.lastIndexOf(':') + 1)) < oldest)
        this.days.delete(stored);
  }

  counts(keyIds: readonly string[], days: number, now = Date.now()) {
    const today = dayOf(now);
    return Promise.resolve(
      Object.fromEntries(
        keyIds.map((id) => [
          id,
          Array.from(
            { length: span(days) },
            (_, back) => this.days.get(`${id}:${today - back}`) ?? 0,
          ),
        ]),
      ),
    );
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

export class RedisApiKeyUsage implements ApiKeyUsage {
  constructor(
    private readonly redis: RedisLike,
    private readonly prefix: string,
    private readonly onError?: (error: Error) => void,
  ) {}

  private key(keyId: string, day: number): string {
    return `${this.prefix}:${keyId}:${day}`;
  }

  hit(keyId: string, at = Date.now()): void {
    const key = this.key(keyId, dayOf(at));
    try {
      const pipeline = this.redis.multi();
      pipeline.incr(key);
      pipeline.expire(key, KEEP_SECONDS);
      void pipeline.exec().catch((error: Error) => this.onError?.(error));
    } catch (error) {
      this.onError?.(error as Error);
    }
  }

  async counts(keyIds: readonly string[], days: number, now = Date.now()) {
    const length = span(days);
    const today = dayOf(now);
    if (!keyIds.length) return {};
    const keys = keyIds.flatMap((id) =>
      Array.from({ length }, (_, back) => this.key(id, today - back)),
    );
    // The counter's Redis has `enableOfflineQueue: false`, so a read made while it is not connected throws at once
    // ("Stream isn't writeable"). A week of bars is a figure, not data: it shows zeros, as `hit` drops a count, and the
    // page that asked (`/api/technicalFigures/apiKeys`) answered 500 with the whole API key list otherwise.
    let values: (string | null)[];
    try {
      values = await this.redis.mget(...keys);
    } catch (error) {
      this.onError?.(error as Error);
      values = keys.map(() => null);
    }
    return Object.fromEntries(
      keyIds.map((id, index) => [
        id,
        values
          .slice(index * length, (index + 1) * length)
          .map((value) => Number(value ?? 0)),
      ]),
    );
  }

  async close(): Promise<void> {
    await this.redis.quit().catch(() => undefined);
  }
}

export function createApiKeyUsage(
  jobs: unknown,
  env: Readonly<Record<string, string | undefined>>,
  onError?: (error: Error) => void,
): ApiKeyUsage {
  const redis = redisOf(jobs, env);
  // A test run never writes into a shared Redis.
  if (!redis || env.VITEST) return new MemoryApiKeyUsage();
  const client = redis.url
    ? new Redis(redis.url, redis.options)
    : new Redis(redis.options);
  client.on('error', (error: Error) => onError?.(error));
  void client.connect().catch((error: Error) => onError?.(error));
  return new RedisApiKeyUsage(
    client,
    `${redis.namespace}:api-key-usage`,
    onError,
  );
}

/** The one counter of this process; the middleware and the routes share it. */
let shared: ApiKeyUsage | undefined;
export function apiKeyUsageOf(app: Application): ApiKeyUsage {
  shared ??= createApiKeyUsage(app.config.get('jobs'), process.env);
  return shared;
}
export function closeApiKeyUsage(): Promise<void> {
  const usage = shared;
  shared = undefined;
  return usage?.close() ?? Promise.resolve();
}
/** For tests: stands in for the counter. */
export function setApiKeyUsage(usage: ApiKeyUsage | undefined): void {
  shared = usage;
}

/**
 * Counts a call made with an API key once the application has answered it. A key's session is the key itself (Better
 * Auth's API key plugin), so the authenticated session's id is the key id, the same as the audit trail reads it.
 * Only requests that carry the `x-api-key` header are counted, and a refused call (401) is not: it names no key.
 */
export const apiKeyUsageMiddleware = defineHttpMiddleware<Application>({
  name: 'erp2/security/api-key-usage',
  register(router, app) {
    router.use('/api/*', async (context, next) => {
      try {
        await next();
      } finally {
        if (context.req.header('x-api-key')) {
          const auth = (
            context.var as { auth?: { session?: { id?: unknown } } }
          ).auth;
          const id = auth?.session?.id;
          if (typeof id === 'string' && id) apiKeyUsageOf(app).hit(id);
        }
      }
    });
  },
});
