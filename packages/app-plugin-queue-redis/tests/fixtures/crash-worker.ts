// A second application process for the crash case: it takes a job, reports it, and hangs until it is killed.
import { createQueueService } from '@nocobase/queue';

import { RedisQueueImplementation } from '../../server/index.js';
import { silentLogger } from '../helpers/queue-contract.js';

const [namespace, host, port] = process.argv.slice(2);
const service = createQueueService(
  {
    default: 'main',
    backends: {
      main: {
        adapter: 'redis',
        connection: {
          host,
          port: Number(port),
          // The parent's environment: a password-protected or TLS test server (tests/helpers/redis.ts).
          ...(process.env.QUEUE_REDIS_PASSWORD
            ? { password: process.env.QUEUE_REDIS_PASSWORD }
            : {}),
          ...(process.env.REDIS_TEST_TLS === '1' ? { tls: {} } : {}),
        },
        namespace,
      } as never,
    },
  },
  { appName: 'crash', storagePath: '/nonexistent', logger: silentLogger },
);
service.registerImplementation('redis', new RedisQueueImplementation());
service.consumer('crash').consume(async (_channel, message) => {
  process.stdout.write(`started ${JSON.stringify(message)}\n`);
  await new Promise(() => undefined);
});
await service.setup();
process.stdout.write('ready\n');
