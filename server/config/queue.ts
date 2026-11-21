import {
  defineAppConfig,
  type AppConfigFactory,
} from '@nocobase/app-server/config';
import {
  validateAppQueueConfig,
  type AppQueueConfig,
} from '@nocobase/app-server/queue';
import {
  redisQueuePasswordEnvironment,
  validateAppRedisQueueConfig,
} from '@erp2/app-plugin-queue-redis/config';

/**
 * The memory backend keeps single-process persistence; config.yml adds the shared `redis` backend
 * (@erp2/app-plugin-queue-redis) and selects it. QUEUE_REDIS_PASSWORD sets its password.
 */
const queue: AppConfigFactory<AppQueueConfig> = defineAppConfig({
  defaults: ({ paths }) => ({
    backends: {
      memory: {
        adapter: 'inMemory',
        persistence: { path: paths.storage('queue') },
      },
    },
  }),
  env: redisQueuePasswordEnvironment('redis'),
  validate: [validateAppQueueConfig, validateAppRedisQueueConfig],
});

export default queue;
