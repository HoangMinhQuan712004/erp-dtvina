import { jobExecutorServiceToken } from '@nocobase/app-server/jobs';
import { loggingToken } from '@nocobase/app-server/logging';
import type { AppPluginApplication } from '@nocobase/app-server/plugins';
import type { JobsConfig, JobsLogger } from '@nocobase/jobs';
import { ServiceProvider } from '@nocobase/service-provider';

import { REDIS_JOBS_ADAPTER } from '../../config/index.js';
import { createRedisJobsImplementation } from '../implementation.js';
import {
  createJobsRedisInspector,
  type JobsRedisInspector,
} from '../inspector.js';
import { jobsRedisInspectorToken } from '../tokens.js';

/**
 * Registers the `redis` adapter with the application's jobs service and provides the inspector. Registration opens
 * nothing: each executor's own `setup()` connects, and the jobs service shuts executors down. Registering in
 * `register()` lets any consumer that acquires an executor later, in its own `boot()` or `start()`, select redis.
 */
export class JobsRedisProvider extends ServiceProvider<AppPluginApplication> {
  public readonly name: string = '@erp2/app-plugin-jobs-redis';
  private inspector: JobsRedisInspector | undefined;

  public override register(): void {
    const container = this.app.container;
    container
      .resolve(jobExecutorServiceToken)
      .registerImplementation(
        REDIS_JOBS_ADAPTER,
        createRedisJobsImplementation(),
      );
    container.singleton(jobsRedisInspectorToken, () => {
      this.inspector = createJobsRedisInspector({
        config: () => this.app.config.get<JobsConfig>('jobs'),
        appName: this.app.appName,
        ...this.logger(),
      });
      return this.inspector;
    });
  }

  public override async shutdown(): Promise<void> {
    await this.inspector?.close();
    this.inspector = undefined;
  }

  private logger(): { logger?: JobsLogger } {
    const container = this.app.container;
    if (!container.has(loggingToken)) return {};
    return {
      logger: container
        .resolve(loggingToken)
        .getLogger('jobs')
        .child({ module: 'jobs-redis' }),
    };
  }
}
