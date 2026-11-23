import {
  defineAppConfig,
  envString,
  type AppConfigFactory,
} from '@nocobase/app-server/config';
import {
  validateAppJobsConfig,
  type AppJobsConfig,
} from '@nocobase/app-server/jobs';

/**
 * The memory backend keeps single-process persistence; config.yml adds the shared Redis backends `redis`,
 * `notifications` and `noticeOutbox` (@erp2/app-plugin-jobs-redis) and selects them. Their passwords come from the environment.
 */
const jobs: AppConfigFactory<AppJobsConfig> = defineAppConfig({
  defaults: ({ paths }) => ({
    backends: {
      memory: {
        adapter: 'memory',
        persistence: { path: paths.storage('jobs') },
      },
    },
  }),
  env: {
    JOBS_REDIS_PASSWORD: envString('backends.redis.connection.password', {
      description:
        'Password of the Redis server behind jobs.backends.redis, when that backend is configured.',
      secret: true,
      required: false,
    }),
    JOBS_NOTICE_OUTBOX_REDIS_PASSWORD: envString(
      'backends.noticeOutbox.connection.password',
      {
        description:
          'Password of the Redis server behind jobs.backends.noticeOutbox (the notice outbox jobs), when configured.',
        secret: true,
        required: false,
      },
    ),
    JOBS_NOTIFICATIONS_REDIS_PASSWORD: envString(
      'backends.notifications.connection.password',
      {
        description:
          'Password of the Redis server behind jobs.backends.notifications (notification Deliveries), when configured.',
        secret: true,
        required: false,
      },
    ),
  },
  validate: validateAppJobsConfig,
});

export default jobs;
