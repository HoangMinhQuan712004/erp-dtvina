import { afterAll } from 'vitest';

import { RedisQueueImplementation } from '../../server/index.js';
import { defineQueueContract } from '../helpers/queue-contract.js';
import { redisEntry, removeTestKeys } from '../helpers/redis.js';

// The queue names the contract uses, so their keys can be removed afterwards.
const CONTRACT_QUEUES = [
  'batch',
  'bound',
  'bulk',
  'cancel',
  'channels',
  'drain-all',
  'drain-waiting',
  'email',
  'interrupted',
  'limited',
  'multi',
  'ordered',
  'parallel',
  'pause',
  'retry',
  'stuck',
];

defineQueueContract({
  name: 'redis',
  entry: (namespace) => redisEntry(namespace),
  register: (service) =>
    service.registerImplementation('redis', new RedisQueueImplementation()),
});

afterAll(() => removeTestKeys(CONTRACT_QUEUES));
