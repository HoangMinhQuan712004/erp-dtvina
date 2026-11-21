import { ConcurrentConfigurationError } from '@nocobase/concurrency';
import type {
  ConcurrencyImplementation,
  ConcurrencyInstance,
  ResolvedConcurrencyConfig,
} from '@nocobase/app-plugin-concurrency/server';

import { validateRedisConnection } from './connection.js';
import type { RedisConcurrencyReporter } from './diagnostics.js';
import { RedisConcurrencyInstance } from './instance.js';

/** The adapter name entries select: `concurrency.backends.<name>.adapter: redis`. */
export const REDIS_CONCURRENCY_ADAPTER = 'redis';

/** Registered once with the original concurrency service; validates at boot without I/O and creates fresh instances. */
export class RedisConcurrencyImplementation implements ConcurrencyImplementation {
  public constructor(
    private readonly report: RedisConcurrencyReporter | undefined = undefined,
  ) {}

  public validate(entry: ResolvedConcurrencyConfig): void {
    if (entry.adapter !== REDIS_CONCURRENCY_ADAPTER)
      throw new ConcurrentConfigurationError(
        `backends.${entry.key}.adapter: Expected redis.`,
      );
    validateRedisConnection(
      (entry as { connection?: unknown }).connection,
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
          (entry as { connection?: unknown }).connection,
          `backends.${entry.key}.connection`,
        ),
      } as ResolvedConcurrencyConfig,
      this.report ? { report: this.report } : {},
    );
  }
}
