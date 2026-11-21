import type { AppPluginProviderConstructor } from '@nocobase/app-server/plugins';

import { JobsRedisProvider } from './jobs-redis.js';

const serviceProviders: readonly AppPluginProviderConstructor[] = [
  JobsRedisProvider,
];

export default serviceProviders;
