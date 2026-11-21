import { jobExecutorServiceToken } from '@nocobase/app-server/jobs';
import type { AppPluginApplication } from '@nocobase/app-server/plugins';
import { createJobExecutorService, Job, type JobsConfig } from '@nocobase/jobs';
import { ServiceContainer } from '@nocobase/service-provider';
import { afterAll, describe, expect, it } from 'vitest';

import plugin, {
  JobsRedisProvider,
  jobsRedisInspectorToken,
} from '../../server/index.js';
import {
  connection,
  newNamespace,
  removeNamespaces,
  until,
} from '../helpers/redis.js';

const namespace = newNamespace('provider');
afterAll(async () => {
  await removeNamespaces([namespace]);
});

describe('@erp2/app-plugin-jobs-redis provider', { timeout: 30_000 }, () => {
  it('declares the Server plugin with its provider', () => {
    expect(plugin).toMatchObject({
      packageName: '@erp2/app-plugin-jobs-redis',
      serviceProviders: [JobsRedisProvider],
    });
  });

  it('registers the redis adapter on the application jobs service and provides the inspector', async () => {
    const jobs: JobsConfig = {
      default: 'redis',
      backends: { redis: { adapter: 'redis', connection, namespace } },
    };
    const service = createJobExecutorService(jobs, {
      appName: 'erp2-jobs-redis-test',
      storagePath: '/nonexistent',
    });
    const container = new ServiceContainer();
    container.instance(jobExecutorServiceToken, service);
    const provider = new JobsRedisProvider({
      appName: 'erp2-jobs-redis-test',
      container,
      config: { get: (key: string) => (key === 'jobs' ? jobs : undefined) },
    } as unknown as AppPluginApplication);
    provider.register();

    const ran: string[] = [];
    class Echo extends Job<{ text: string }> {
      static readonly jobName: string = 'echo';
      async execute(): Promise<void> {
        ran.push(this.payload.text);
      }
    }
    const executor = service.getJobExecutor('erp2.provider');
    executor.registerJob(Echo);
    await executor.setup();
    await executor.addJob(new Echo({ text: 'hello' }));
    await until(() => expect(ran).toEqual(['hello']));

    const inspector = container.resolve(jobsRedisInspectorToken);
    expect(
      inspector.listBackends().backends.map((backend) => backend.name),
    ).toEqual(['redis']);
    await provider.shutdown();
    await service.shutdown();
  });
});
