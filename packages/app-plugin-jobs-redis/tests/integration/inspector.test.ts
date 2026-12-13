import { hostname } from 'node:os';

import {
  jobQueueName,
  Job,
  type JobsConfig,
  type ManagedJobExecutorService,
} from '@nocobase/jobs';
import { afterAll, afterEach, describe, expect, it } from 'vitest';

import {
  createJobsRedisInspector,
  type JobsRedisInspector,
} from '../../server/inspector.js';
import {
  connection,
  newNamespace,
  redisService,
  removeNamespaces,
  until,
} from '../helpers/redis.js';

const services: ManagedJobExecutorService[] = [];
const inspectors: JobsRedisInspector[] = [];
const namespaces = new Set<string>();

afterEach(async () => {
  await Promise.allSettled(inspectors.splice(0).map((each) => each.close()));
  await Promise.allSettled(services.splice(0).map((each) => each.shutdown()));
});
afterAll(async () => {
  await removeNamespaces(namespaces);
});

function inspectorFor(config: JobsConfig): JobsRedisInspector {
  const inspector = createJobsRedisInspector({
    config: () => config,
    appName: 'erp2-jobs-redis-test',
  });
  inspectors.push(inspector);
  return inspector;
}

describe('jobs inspector against a real Redis', { timeout: 60_000 }, () => {
  it('shows queues, counts, workers, schedules and failed jobs, and retries a failed job', async () => {
    const namespace = newNamespace('inspect');
    namespaces.add(namespace);
    let failing = true;
    const runs: string[] = [];
    class Flaky extends Job<{ label: string }> {
      static readonly jobName: string = 'flaky';
      async execute(): Promise<void> {
        runs.push(this.payload.label);
        if (failing && this.payload.label === 'bad')
          throw new Error('planned failure\nsecond line');
      }
    }
    const service = redisService(namespace, {}, services);
    const executor = service.getJobExecutor('erp2.inspect');
    executor.registerJob(Flaky);
    await executor.setup();
    const schedule = service.getScheduleExecutor('erp2.inspect');
    await schedule.addJob({
      name: 'tick',
      options: { every: 300 },
      payload: null,
      execute: async () => undefined,
    });
    await schedule.setup();
    await executor.addJob(new Flaky({ label: 'good' }));
    const bad = await executor.addJob(new Flaky({ label: 'bad' }));

    const inspector = inspectorFor({
      default: 'redis',
      backends: {
        redis: { adapter: 'redis', connection, namespace },
        memory: { adapter: 'memory' },
      },
    });
    expect(inspector.listBackends()).toEqual({
      selected: true,
      backends: [
        {
          name: 'redis',
          isDefault: true,
          namespace,
          target: `${connection.host}:${String(connection.port)}/0`,
          concurrency: 1,
          attempts: 1,
        },
      ],
    });

    const jobsQueue = jobQueueName({ scope: 'erp2.inspect' });
    await until(async () => {
      const status = await inspector.getBackend('redis');
      const ordinary = status.queues.find((queue) => queue.name === jobsQueue);
      expect(ordinary).toMatchObject({
        kind: 'jobs',
        scope: 'erp2.inspect',
        counts: { failed: 1, completed: 1, waiting: 0, active: 0 },
      });
      expect(ordinary?.workers.map((worker) => worker.process)).toContain(
        `${hostname()}:${String(process.pid)}`,
      );
      const scheduled = status.queues.find(
        (queue) => queue.name === 'erp2.inspect',
      );
      expect(scheduled?.kind).toBe('schedule');
      expect(scheduled?.schedules).toEqual([
        expect.objectContaining({
          jobName: 'tick',
          every: 300,
          nextRunAt: expect.any(String),
          lastRun: expect.objectContaining({ outcome: 'completed' }),
          history: [expect.objectContaining({ outcome: 'completed' })],
        }),
      ]);
    });

    const failed = await inspector.listFailedJobs('redis', jobsQueue, {
      offset: 0,
      limit: 20,
    });
    expect(failed.total).toBe(1);
    expect(failed.items[0]).toMatchObject({
      id: bad.jobId,
      jobName: 'flaky',
      failedReason: 'planned failure\nsecond line',
      attemptsMade: 1,
    });
    expect(failed.items[0]?.stack[0]).toContain('planned failure');
    expect(failed.items[0]).not.toHaveProperty('payload');

    await expect(
      inspector.retryFailedJob('redis', jobsQueue, 'no-such-job'),
    ).rejects.toMatchObject({ reason: 'job-not-found' });
    failing = false;
    await inspector.retryFailedJob('redis', jobsQueue, bad.jobId);
    await until(() =>
      expect(runs.filter((label) => label === 'bad')).toHaveLength(2),
    );
    await until(async () =>
      expect(
        (
          await inspector.listFailedJobs('redis', jobsQueue, {
            offset: 0,
            limit: 20,
          })
        ).total,
      ).toBe(0),
    );
    await expect(
      inspector.retryFailedJob('redis', jobsQueue, bad.jobId),
    ).rejects.toMatchObject({ reason: 'job-not-failed' });
    await expect(
      inspector.listFailedJobs('redis', 'jobs/unknown', {
        offset: 0,
        limit: 20,
      }),
    ).rejects.toMatchObject({ reason: 'queue-not-found' });
    await expect(inspector.getBackend('memory')).rejects.toMatchObject({
      reason: 'backend-not-found',
    });
  });

  it('discards a failed job for good and counts finished jobs per queue', async () => {
    const namespace = newNamespace('discard');
    namespaces.add(namespace);
    class Boom extends Job<{ label: string }> {
      static readonly jobName: string = 'boom';
      async execute(): Promise<void> {
        if (this.payload.label === 'bad') throw new Error('planned failure');
      }
    }
    const service = redisService(namespace, {}, services);
    const executor = service.getJobExecutor('erp2.discard');
    executor.registerJob(Boom);
    await executor.setup();
    await executor.addJob(new Boom({ label: 'good' }));
    const bad = await executor.addJob(new Boom({ label: 'bad' }));
    const inspector = inspectorFor({
      default: 'redis',
      backends: { redis: { adapter: 'redis', connection, namespace } },
    });
    const queue = jobQueueName({ scope: 'erp2.discard' });
    await until(async () => {
      const status = await inspector.getBackend('redis');
      expect(status.doneByQueue[queue]).toBe(1);
      expect(status.queues.find((q) => q.name === queue)?.counts.failed).toBe(1);
    });
    await expect(
      inspector.discardFailedJob('redis', queue, 'no-such-job'),
    ).rejects.toMatchObject({ reason: 'job-not-found' });
    await inspector.discardFailedJob('redis', queue, bad.jobId);
    expect(
      (await inspector.listFailedJobs('redis', queue, { offset: 0, limit: 20 }))
        .total,
    ).toBe(0);
    await expect(
      inspector.discardFailedJob('redis', queue, bad.jobId),
    ).rejects.toMatchObject({ reason: 'job-not-found' });
  });

  it('reports an unreachable Redis instead of hanging', async () => {
    const inspector = inspectorFor({
      backends: {
        down: { adapter: 'redis', connection: { host: '127.0.0.1', port: 1 } },
      },
    });
    expect(inspector.listBackends().selected).toBe(false);
    await expect(inspector.getBackend('down')).rejects.toMatchObject({
      reason: 'redis-unavailable',
    });
  });
});
