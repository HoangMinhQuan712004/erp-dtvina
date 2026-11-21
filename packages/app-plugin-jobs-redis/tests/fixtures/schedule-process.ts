/**
 * A second application process for the multi-process schedule test: its own jobs service on the same Redis
 * namespace, the redis implementation registered as the plugin's provider does, and the same interval rule. Each
 * firing it runs is reported to the parent over IPC. Arguments: namespace, scope, interval in ms.
 */
import { createJobExecutorService } from '@nocobase/jobs';

import { createRedisJobsImplementation } from '../../server/implementation.js';

const [namespace, scope, every] = process.argv.slice(2);
if (!namespace || !scope || !every)
  throw new Error('namespace, scope and interval are required');
// The parent's environment: JOBS_REDIS_URL when the tests run against another server (tests/helpers/redis.ts).
const connection = process.env.JOBS_REDIS_URL
  ? { url: process.env.JOBS_REDIS_URL }
  : {
      host: process.env.REDIS_HOST ?? '127.0.0.1',
      port: Number(process.env.REDIS_PORT ?? 6379),
    };
const service = createJobExecutorService(
  {
    default: 'redis',
    backends: { redis: { adapter: 'redis', connection, namespace } },
  },
  { appName: 'erp2-jobs-redis-test', storagePath: '/nonexistent' },
);
service.registerImplementation('redis', createRedisJobsImplementation());
const executor = service.getScheduleExecutor(scope);
await executor.addJob({
  name: 'tick',
  options: { every: Number(every) },
  payload: null,
  execute: async ({ jobId, scheduledAt }) => {
    process.send?.({ jobId, scheduledAt: scheduledAt.getTime() });
  },
});
await executor.setup();
process.send?.({ ready: true });
process.on('message', (message) => {
  if (message === 'stop')
    void service.shutdown().then(() => {
      process.send?.({ stopped: true });
      process.exit(0);
    });
});
