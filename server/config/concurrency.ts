import { defineConcurrencyConfig } from '@nocobase/app-plugin-concurrency/config';
import { envString } from '@nocobase/app-server/config';

// config.yml selects the shared `redis` backend (@erp2/app-plugin-concurrency-redis); its password comes from the
// environment, never from config.yml.
export default defineConcurrencyConfig({
  env: {
    CONCURRENCY_REDIS_PASSWORD: envString(
      'backends.redis.connection.password',
      {
        description:
          'Password of the Redis server behind concurrency.backends.redis, when that backend is configured.',
        secret: true,
        required: false,
      },
    ),
  },
});
