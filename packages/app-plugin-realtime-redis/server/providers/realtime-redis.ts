import { realtimeBrokerRegistryToken } from '@nocobase/app-server/realtime';
import {
  ServiceProvider,
  type ServiceContainer,
} from '@nocobase/service-provider';

import { createRedisRealtimeBroker } from '../../broker/redis-broker.js';
import {
  REALTIME_REDIS_ADAPTER,
  resolveRealtimeRedisBrokerOptions,
} from '../../config/index.js';

export interface RealtimeRedisProviderApplication {
  readonly container: ServiceContainer;
}

/**
 * Adds the `redis` factory to the host's realtime broker registry. Registration connects nothing: the factory runs
 * only when `realtime.broker.adapter` selects it, and the host's realtime service drives setup and shutdown of the
 * broker it creates, so this provider owns no resources of its own.
 */
export class RealtimeRedisProvider extends ServiceProvider<RealtimeRedisProviderApplication> {
  public readonly name: string = '@erp2/app-plugin-realtime-redis';

  public override register(): void {
    if (!this.app.container.has(realtimeBrokerRegistryToken))
      throw new Error(
        '@erp2/app-plugin-realtime-redis needs the host RealtimeProvider from @nocobase/app-server/realtime, registered before this plugin.',
      );
    this.app.container
      .resolve(realtimeBrokerRegistryToken)
      .register(REALTIME_REDIS_ADAPTER, ({ namespace, config, logger }) => {
        const options = resolveRealtimeRedisBrokerOptions(config.broker);
        return createRedisRealtimeBroker({
          namespace,
          connection: options.connection,
          setupTimeoutMs: options.setupTimeoutMs,
          maxReconnectDelayMs: options.maxReconnectDelayMs,
          onError: (err) =>
            logger?.error({ err }, 'Realtime Redis broker reported an error.'),
        });
      });
  }
}
