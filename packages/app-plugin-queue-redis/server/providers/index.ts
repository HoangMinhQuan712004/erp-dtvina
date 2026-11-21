import type { AppPluginProviderConstructor } from '@nocobase/app-server/plugins';

import { QueueRedisProvider } from './queue-redis.js';

const serviceProviders: readonly AppPluginProviderConstructor[] = [
  QueueRedisProvider,
];

export default serviceProviders;
