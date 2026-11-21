import authentication, {
  defineAuthConfig,
} from '@nocobase/app-plugin-authentication/server';
import {
  AppConfig,
  defaultAppConfigs,
  defineAppConfig,
  type AppIdentityConfig,
} from '@nocobase/app-server/config';
import { defineAppDatabaseConfig } from '@nocobase/app-server/database';
import { defineServerPlugins } from '@nocobase/app-server/plugins';
import {
  defineAppRuntime,
  type AppRuntimeDefinition,
} from '@nocobase/app-server/runtime';

import { defineRealtimeRedisConfig } from '../../../../config/index.js';
import realtimeRedis from '../../../../server/index.js';

// The smallest application that has real sign-in and the realtime WebSocket: authentication supplies the session
// principal the WebSocket adapter checks, and this plugin supplies the broker the `realtime` section selects.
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
    auth: defineAuthConfig({
      defaults: {
        secret: 'realtime-redis-test-secret-at-least-32-characters',
        trustedOrigins: ['http://localhost'],
        emailAndPassword: { enabled: true, autoSignIn: false },
      },
    }),
    caching: defineAppConfig({
      defaults: {
        default: 'memory',
        providers: { memory: { driver: 'memory' } },
      },
    }),
    snowflake: defineAppConfig({ defaults: { workerId: 1 } }),
    database: defineAppDatabaseConfig(() => ({
      default: 'main',
      connections: {},
    })),
    realtime: defineRealtimeRedisConfig(),
  }),
  plugins: defineServerPlugins([authentication, realtimeRedis]),
  serviceProviders: [],
  routes: [],
});

export default runtime;
