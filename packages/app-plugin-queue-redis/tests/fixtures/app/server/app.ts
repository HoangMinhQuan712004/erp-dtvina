import type { Application } from '@nocobase/app-server/application';
import { DatabaseProvider } from '@nocobase/app-server/database';
import { QueueServiceProvider } from '@nocobase/app-server/queue';
import {
  createAppFromRuntime,
  type AppRuntimeContext,
} from '@nocobase/app-server/runtime';

// The queue service is added before the plugins, as this application's server/app.ts adds it.
export function createApp(runtime: AppRuntimeContext): Application {
  const app = createAppFromRuntime(runtime);
  app.addServiceProvider(DatabaseProvider);
  app.addServiceProvider(QueueServiceProvider, { nodeEnv: 'test' });
  app.addRuntimeContributions(runtime);
  return app;
}
