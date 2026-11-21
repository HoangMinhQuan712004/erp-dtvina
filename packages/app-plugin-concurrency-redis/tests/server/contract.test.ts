import { afterAll, afterEach, describe, expect, it } from 'vitest';
import {
  ConcurrentAbortError,
  ConcurrentConfigurationError,
  type ConcurrentManager,
} from '@nocobase/concurrency';

import {
  RedisProbe,
  delay,
  redisEntry,
  startHarness,
  testNamespace,
  type Harness,
} from '../helpers/harness.js';

/**
 * The backend-independent part of the concurrency contract (the C-cases the published plugin's own suite checks against
 * its local Mutex), run unchanged against the local Mutex and against Redis through the real published service. The
 * published suite itself is not reusable: it imports private modules and drives the Mutex with fake timers.
 */
const probe = new RedisProbe();
const harnesses: Harness[] = [];
afterEach(async () => {
  for (const harness of harnesses.splice(0)) await harness.shutdown();
});
afterAll(async () => {
  await probe.cleanup();
});

const backends = [
  {
    adapter: 'mutex',
    config: () => ({
      default: 'local',
      backends: { local: { adapter: 'mutex' as const } },
    }),
  },
  {
    adapter: 'redis',
    config: () => ({
      default: 'shared',
      backends: { shared: redisEntry(testNamespace('contract')) },
    }),
  },
];

describe.each(backends)('$adapter backend', ({ adapter, config }) => {
  let namespace = '';
  async function boot(value: ReturnType<typeof config>): Promise<Harness> {
    const entry = Object.values(value.backends)[0] as { namespace?: string };
    namespace = entry.namespace ?? 'concurrency-redis-test';
    const harness = await startHarness(value);
    harnesses.push(harness);
    return harness;
  }
  async function manager(): Promise<ConcurrentManager> {
    return (await boot(config())).service.getManager();
  }
  const name = (label: string) => {
    if (adapter === 'redis') probe.key(namespace, label);
    return label;
  };

  it('same-name Lock and Executor handles compete; other names do not', async () => {
    const m = await manager();
    const left = await m.createLock(name('same'));
    const right = await m.createLock(name('same'), { ttl: 5000 });
    const other = await m.createLock(name('other'));
    const executor = await m.createSynchronous(name('same'));
    const held = await left.lock();
    expect(await right.tryLock()).toBeUndefined();
    expect(await executor.tryRun(() => 'wrong')).toEqual({ acquired: false });
    await (await other.lock()).release();
    await held.release();
    expect(await executor.tryRun(() => 'ok')).toEqual({
      acquired: true,
      value: 'ok',
    });
  });

  it('a positive try budget answers busy after about its budget, and no lease is left behind', async () => {
    const m = await manager();
    const lock = await m.createLock(name('budget'));
    const held = await lock.lock();
    const started = performance.now();
    expect(await lock.tryLock(150)).toBeUndefined();
    const waited = performance.now() - started;
    expect(waited).toBeGreaterThanOrEqual(140);
    expect(waited).toBeLessThan(1000);
    await held.release();
    await (await lock.tryLock(150))!.release();
  });

  it('ordinary waits are served first come, first served inside one process', async () => {
    const m = await manager();
    const lock = await m.createLock(name('fifo'));
    const held = await lock.lock();
    const order: number[] = [];
    const waiters = [1, 2, 3].map((index) =>
      lock.lock().then(async (lease) => {
        order.push(index);
        await lease.release();
      }),
    );
    await delay(50);
    await held.release();
    await Promise.all(waiters);
    expect(order).toEqual([1, 2, 3]);
  });

  it('the request signal is read once; cancelling one waiter does not cancel peers or delivered leases', async () => {
    const m = await manager();
    const lock = await m.createLock(name('cancel'));
    const held = await lock.lock();
    const original = new AbortController();
    const replacement = new AbortController();
    let current = original.signal;
    let reads = 0;
    const waiting = lock.lock({
      get signal() {
        reads += 1;
        return current;
      },
    });
    const rejected = waiting.catch((error: unknown) => error);
    current = replacement.signal;
    replacement.abort();
    const peer = lock.lock();
    original.abort();
    expect(await rejected).toBeInstanceOf(ConcurrentAbortError);
    expect(reads).toBe(1);
    await held.release();
    await (await peer).release();
    const after = new AbortController();
    const delivered = await lock.lock({ signal: after.signal });
    after.abort();
    expect(await lock.tryLock()).toBeUndefined();
    await delivered.release();
    await expect(
      lock.lock({ signal: AbortSignal.abort() }),
    ).rejects.toBeInstanceOf(ConcurrentAbortError);
  });

  it('an explicit ttl never ends a live holder: the lock stays held past it until release', async () => {
    const m = await manager();
    const lock = await m.createLock(name('ttl'), { ttl: 1000 });
    const peer = await m.createLock(name('ttl'), { ttl: 7 });
    const lease = await lock.lock();
    await delay(2600);
    expect(await peer.tryLock()).toBeUndefined();
    await lease.release();
    await (await peer.tryLock())!.release();
  }, 10000);

  it('executors wait for the runner, keep its value or error, and release after it settles', async () => {
    const m = await manager();
    const executor = await m.createSynchronous(name('runner'));
    const peer = await m.createLock(name('runner'));
    const finish = Promise.withResolvers<string>();
    const started = Promise.withResolvers<void>();
    const running = executor.run(() => {
      started.resolve();
      return finish.promise;
    });
    await started.promise;
    let ran = false;
    expect(
      await executor.tryRun(() => {
        ran = true;
      }, 50),
    ).toEqual({ acquired: false });
    expect(ran).toBe(false);
    finish.resolve('actual');
    expect(await running).toBe('actual');
    const failure = new Error('original business failure');
    await expect(executor.run(() => Promise.reject(failure))).rejects.toBe(
      failure,
    );
    await (await peer.tryLock())!.release();
  });

  it('release is idempotent and concurrent releases share one result', async () => {
    const m = await manager();
    const lock = await m.createLock(name('release'));
    const lease = await lock.lock();
    const [first, second] = [lease.release(), lease.release()];
    await Promise.all([first, second]);
    await lease.release();
    await (await lock.tryLock())!.release();
  });

  it('strict names and options: invalid ones fail before any wait', async () => {
    const value = config();
    const harness = await boot(value);
    const m = await harness.service.getManager();
    await expect(m.createLock('')).rejects.toBeInstanceOf(
      ConcurrentConfigurationError,
    );
    await expect(m.createLock('x', { ttl: 0 } as never)).rejects.toBeInstanceOf(
      ConcurrentConfigurationError,
    );
    await expect(
      m.createLock('x', { other: 1 } as never),
    ).rejects.toBeInstanceOf(ConcurrentConfigurationError);
    const lock = await m.createLock(name('strict'));
    await expect(lock.tryLock(-1)).rejects.toBeInstanceOf(
      ConcurrentConfigurationError,
    );
    await expect(lock.lock({ signal: 'nope' } as never)).rejects.toBeInstanceOf(
      ConcurrentConfigurationError,
    );
    for (const key of ['unknown', 'default', ''])
      await expect(harness.service.getManager(key)).rejects.toBeInstanceOf(
        ConcurrentConfigurationError,
      );
    expect(
      await harness.service.getManager(Object.keys(value.backends)[0]),
    ).toBe(m);
  });

  it('shutdown rejects new work, interrupts waiters, releases holders and does not drain runners', async () => {
    const harness = await boot(config());
    const m = await harness.service.getManager();
    const lock = await m.createLock(name('close'));
    const held = await lock.lock();
    const pending = lock.lock().catch((error: unknown) => error);
    const executor = await m.createSynchronous(name('close-runner'));
    const runnerDone = Promise.withResolvers<void>();
    const started = Promise.withResolvers<void>();
    const runner = executor.run(() => {
      started.resolve();
      return runnerDone.promise;
    });
    await started.promise;
    const closing = harness.service.shutdown();
    expect(harness.service.shutdown()).toBe(closing);
    await closing;
    expect(await pending).toBeInstanceOf(ConcurrentAbortError);
    if (adapter === 'redis') {
      expect(await probe.client.exists(probe.key(namespace, 'close'))).toBe(0);
      expect(
        await probe.client.exists(probe.key(namespace, 'close-runner')),
      ).toBe(0);
    }
    await held.release();
    await expect(lock.lock()).rejects.toBeInstanceOf(ConcurrentAbortError);
    await expect(m.createLock('after')).rejects.toBeInstanceOf(
      ConcurrentAbortError,
    );
    runnerDone.resolve();
    await runner;
    await harness.service.shutdown();
  });
});
