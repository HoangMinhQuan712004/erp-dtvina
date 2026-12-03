import { ConcurrentConfigurationError } from '@nocobase/concurrency';
import type {
  ConcurrencyImplementation,
  ConcurrencyInstance,
  ResolvedConcurrencyConfig,
} from '@nocobase/app-plugin-concurrency/server';

import { validateRedisConnection } from './connection.js';
import { connectionOrRedisUrl } from './redis-url.js';
import type { RedisConcurrencyReporter } from './diagnostics.js';
import { RedisConcurrencyInstance } from './instance.js';

/** The adapter name entries select: `concurrency.backends.<name>.adapter: redis`. */
export const REDIS_CONCURRENCY_ADAPTER = 'redis';

/** Registered once with the original concurrency service; validates at boot without I/O and creates fresh instances. */
export class RedisConcurrencyImplementation implements ConcurrencyImplementation {
  public constructor(
    private readonly report: RedisConcurrencyReporter | undefined = undefined,
  ) {}

  /** The entry's own `connection`, else the one `REDIS_URL` describes. */
  private connectionOf(entry: ResolvedConcurrencyConfig): unknown {
    try {
      return connectionOrRedisUrl(
        (entry as { connection?: unknown }).connection,
      );
    } catch (error) {
      throw new ConcurrentConfigurationError(
        `backends.${entry.key}.connection: ${(error as Error).message}`,
      );
    }
  }

  public validate(entry: ResolvedConcurrencyConfig): void {
    if (entry.adapter !== REDIS_CONCURRENCY_ADAPTER)
      throw new ConcurrentConfigurationError(
        `backends.${entry.key}.adapter: Expected redis.`,
      );
    validateRedisConnection(
      this.connectionOf(entry),
      `backends.${entry.key}.connection`,
    );
  }

  /** Synchronous and network-free: the service saves the instance before awaiting its start. */
  public create(entry: ResolvedConcurrencyConfig): ConcurrencyInstance {
    this.validate(entry);
    return new RedisConcurrencyInstance(
      {
        ...entry,
        connection: validateRedisConnection(
          this.connectionOf(entry),
          `backends.${entry.key}.connection`,
        ),
      } as ResolvedConcurrencyConfig,
      this.report ? { report: this.report } : {},
    );
  }
}
