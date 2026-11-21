import type { AppPluginProviderConstructor } from '@nocobase/app-server/plugins';

import { ConcurrencyRedisProvider } from './concurrency-redis.js';

export const serviceProviders: readonly AppPluginProviderConstructor[] = [
  ConcurrencyRedisProvider,
];

export default serviceProviders;
