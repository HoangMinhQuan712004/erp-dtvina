import { concurrencyServiceToken } from '@nocobase/app-plugin-concurrency/server';
import { loggingToken } from '@nocobase/app-server/logging';
import {
  ServiceProvider,
  type ServiceContainer,
} from '@nocobase/service-provider';

import type {
  RedisConcurrencyDiagnostic,
  RedisConcurrencyReporter,
} from '../redis/diagnostics.js';
import {
  REDIS_CONCURRENCY_ADAPTER,
  RedisConcurrencyImplementation,
} from '../redis/implementation.js';

export interface ConcurrencyRedisProviderApplication {
  readonly container: ServiceContainer;
}

const MESSAGES: Record<RedisConcurrencyDiagnostic['kind'], string> = {
  'lease-lost':
    'A Redis concurrency lease was lost while held (expired or taken by another holder); its work is no longer exclusive.',
  'renew-failed':
    'Renewing a Redis concurrency lease failed; it is kept if a later renewal succeeds before the TTL ends.',
  'release-not-owned':
    'A Redis concurrency lease had already expired or changed owner when it was released.',
  'acquire-uncertain':
    'A Redis concurrency acquisition command failed; the acquisition was rejected and its key cleaned up if it was set.',
  'connection-error':
    'The Redis concurrency connection reported an error; commands fail after the command timeout until it reconnects.',
  operation: 'Concurrency operation reported a diagnostic.',
};

interface WarnLogger {
  warn(fields: Record<string, unknown>, message: string): void;
}

function causeMessage(cause: unknown): string | undefined {
  if (cause === undefined) return undefined;
  if (cause instanceof Error)
    return cause.cause instanceof Error
      ? `${cause.message}: ${cause.cause.message}`
      : cause.message;
  return typeof cause === 'string' ? cause : 'non-error cause';
}

/**
 * Registers the `redis` adapter with the original concurrency service during register, before that service boots.
 * It declares no Token of its own: consumers keep resolving `concurrencyServiceToken`.
 */
export class ConcurrencyRedisProvider extends ServiceProvider<ConcurrencyRedisProviderApplication> {
  public readonly name: string = '@erp2/app-plugin-concurrency-redis';
  private logger: WarnLogger | undefined;

  public override register(): void {
    const service = this.app.container.resolve(concurrencyServiceToken);
    service.registerImplementation(
      REDIS_CONCURRENCY_ADAPTER,
      new RedisConcurrencyImplementation(this.report),
    );
  }

  private readonly report: RedisConcurrencyReporter = (diagnostic) => {
    const logger = this.resolveLogger();
    // Only field names and messages: a cause from the client names host and port, never the password.
    const fields = {
      phase: diagnostic.phase,
      kind: diagnostic.kind,
      configKey: diagnostic.configKey,
      adapter: diagnostic.adapter,
      namespace: diagnostic.namespace,
      resource: diagnostic.resource,
      cause: causeMessage(diagnostic.cause),
    };
    if (logger) logger.warn(fields, MESSAGES[diagnostic.kind]);
    else console.warn(MESSAGES[diagnostic.kind], fields);
  };

  private resolveLogger(): WarnLogger | undefined {
    if (this.logger) return this.logger;
    if (!this.app.container.has(loggingToken)) return undefined;
    this.logger = this.app.container
      .resolve(loggingToken)
      .getLogger('concurrency')
      .child({ module: 'concurrency-redis' });
    return this.logger;
  }
}
