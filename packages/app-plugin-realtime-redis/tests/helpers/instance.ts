import {
  RealtimeProvider,
  realtimeServiceToken,
  type AppRealtimeConfig,
  type RealtimeService,
} from '@nocobase/app-server/realtime';
import { ServiceContainer } from '@nocobase/service-provider';

import { RealtimeRedisProvider } from '../../server/index.js';

export interface RealtimeInstance {
  readonly container: ServiceContainer;
  readonly realtime: RealtimeService;
  close(): Promise<void>;
}

/**
 * One application process as far as realtime goes: the host's RealtimeProvider and this plugin's provider in the
 * order an application registers them, configured from a `realtime` section.
 */
export function createRealtimeInstance(
  realtime: AppRealtimeConfig,
  appName = 'main',
): RealtimeInstance {
  const container = new ServiceContainer();
  const sections: Record<string, unknown> = {
    realtime,
    app: { name: appName },
  };
  const app = {
    container,
    appName,
    config: { get: <T>(key: string) => sections[key] as T | undefined },
  };
  const host = new RealtimeProvider(app);
  const plugin = new RealtimeRedisProvider(app);
  host.register();
  plugin.register();
  return {
    container,
    get realtime() {
      return container.resolve(realtimeServiceToken);
    },
    async close() {
      await host.shutdown();
    },
  };
}

export async function startRealtimeInstance(
  realtime: AppRealtimeConfig,
  appName?: string,
): Promise<RealtimeInstance> {
  const instance = createRealtimeInstance(realtime, appName);
  await instance.realtime.setup();
  return instance;
}
