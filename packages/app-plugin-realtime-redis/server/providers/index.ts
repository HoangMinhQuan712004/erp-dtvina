import type { AppPluginProviderConstructor } from '@nocobase/app-server/plugins';

import { RealtimeRedisProvider } from './realtime-redis.js';

const serviceProviders: readonly AppPluginProviderConstructor[] = [
  RealtimeRedisProvider,
];

export default serviceProviders;
