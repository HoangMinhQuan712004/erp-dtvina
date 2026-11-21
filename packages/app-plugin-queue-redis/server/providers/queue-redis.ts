import { queueServiceToken } from '@nocobase/app-server/queue';
import {
  ServiceProvider,
  type ServiceContainer,
} from '@nocobase/service-provider';

import { QUEUE_REDIS_ADAPTER } from '../../config/index.js';
import { RedisQueueImplementation } from '../redis/implementation.js';

export interface QueueRedisProviderApplication {
  readonly container: ServiceContainer;
}

/**
 * Registers the `redis` implementation with the application's queue service during `register()`, before the
 * service's setup freezes registration. Nothing connects here: queues open when the service sets up or when they are
 * first used, and the service closes them at shutdown, so this provider owns no resources of its own.
 */
export class QueueRedisProvider extends ServiceProvider<QueueRedisProviderApplication> {
  public readonly name: string = '@erp2/app-plugin-queue-redis';

  public override register(): void {
    if (!this.app.container.has(queueServiceToken))
      throw new Error(
        '@erp2/app-plugin-queue-redis needs QueueServiceProvider from @nocobase/app-server/queue, added before the plugins.',
      );
    this.app.container
      .resolve(queueServiceToken)
      .registerImplementation(
        QUEUE_REDIS_ADAPTER,
        new RedisQueueImplementation(),
      );
  }
}
