import {
  AppConfig,
  defaultAppConfigs,
  defineAppConfig,
  type AppIdentityConfig,
} from '@nocobase/app-server/config';
import { defineAppDatabaseConfig } from '@nocobase/app-server/database';
import { defineServerPlugins } from '@nocobase/app-server/plugins';
import {
  validateAppQueueConfig,
  type AppQueueConfig,
} from '@nocobase/app-server/queue';
import {
  defineAppRuntime,
  type AppRuntimeDefinition,
} from '@nocobase/app-server/runtime';

import {
  redisQueuePasswordEnvironment,
  validateAppRedisQueueConfig,
} from '../../../../config/index.js';
import queueRedis from '../../../../server/index.js';

// The smallest application with the host queue service and this plugin, configured the way an application's
// server/config/queue.ts is: the built-in memory backend plus a `redis` entry the test config selects.
const runtime: AppRuntimeDefinition = defineAppRuntime({
  createAppConfig(context) {
    const config = new AppConfig();
    const configPath =
      context.configPath ?? context.environment.APP_CONFIG_FILE;
    if (configPath) config.loadFile(context.paths.root(configPath));
    return config;
  },
  defaultConfigs: defaultAppConfigs({
    app: defineAppConfig<AppIdentityConfig>({
      defaults: {
        name: 'main',
        publicBasePath: '/main',
        internalBasePath: '',
        publicApiUrl: '/main/api',
        publicOrigin: 'http://localhost',
      },
    }),
    database: defineAppDatabaseConfig(() => ({
      default: 'main',
      connections: {},
    })),
    queue: defineAppConfig<AppQueueConfig>({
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
    }),
  }),
  plugins: defineServerPlugins([queueRedis]),
  serviceProviders: [],
  routes: [],
});

export default runtime;
