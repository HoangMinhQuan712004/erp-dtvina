import { spawn, execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { afterAll, afterEach, describe, expect, it, vi } from 'vitest';
import {
  ConcurrentAbortError,
  ConcurrentAcquireError,
  ConcurrentConfigurationError,
  type Lease,
} from '@nocobase/concurrency';
import { encodeResourceKey } from '@nocobase/app-plugin-concurrency/server';
import { Redis } from 'ioredis';

import { RedisConcurrencyInstance } from '../../server/redis/instance.js';
import {
  REDIS_HOST,
  RedisProbe,
  RedisRelay,
  delay,
  redisEntry,
  startHarness,
  testNamespace,
  type Harness,
} from '../helpers/harness.js';

const probe = new RedisProbe();
const harnesses: Harness[] = [];
const relays: RedisRelay[] = [];
async function boot(...args: Parameters<typeof startHarness>) {
  const harness = await startHarness(...args);
  harnesses.push(harness);
  return harness;
}
async function single(
  namespace: string,
  extra: Parameters<typeof redisEntry>[1] = {},
) {
  const harness = await boot({
    default: 'shared',
    backends: { shared: redisEntry(namespace, extra) },
  });
  return harness.service.getManager();
}
async function relay() {
  const created = new RedisRelay();
  await created.listen();
  relays.push(created);
  return created;
}
function warnings() {
  return vi.spyOn(console, 'warn').mockImplementation(() => undefined);
}
function kinds(spy: ReturnType<typeof warnings>): string[] {
  return spy.mock.calls.map(
    (call) => (call[1] as { kind?: string } | undefined)?.kind ?? '',
  );
}
afterEach(async () => {
  for (const harness of harnesses.splice(0)) await harness.shutdown();
  for (const created of relays.splice(0)) await created.close();
  vi.restoreAllMocks();
});
afterAll(async () => {
  await probe.cleanup();
});

describe('configuration', () => {
  it.each([
    ['a missing connection', { adapter: 'redis' }],
    [
      'a connection without host',
      { adapter: 'redis', connection: { port: 6379 } },
    ],
    [
      'an unknown connection field',
      { adapter: 'redis', connection: { host: 'h', url: 'x' } },
    ],
    [
      'an invalid port',
      { adapter: 'redis', connection: { host: 'h', port: 70000 } },
    ],
    [
      'a non-boolean tls',
      { adapter: 'redis', connection: { host: 'h', tls: 'yes' } },
    ],
  ])(
    'fails at boot on %s, even when the entry is not selected',
    async (_, entry) => {
      await expect(
        startHarness({
          default: 'local',
          backends: { local: { adapter: 'mutex' }, shared: entry } as never,
        }),
      ).rejects.toBeInstanceOf(ConcurrentConfigurationError);
    },
  );

  it('validates without I/O: an unused entry at an unreachable address never connects', async () => {
    const harness = await boot({
      default: 'local',
      backends: {
        local: { adapter: 'mutex' },
        shared: redisEntry(testNamespace('unused'), { port: 1 }),
      },
    });
    const lock = await (await harness.service.getManager()).createLock('x');
    await (await lock.lock()).release();
    await expect(harness.service.getManager('shared')).rejects.toBeInstanceOf(
      ConcurrentConfigurationError,
    );
  });

  it('a selected Redis that cannot be reached fails startup instead of falling back to local locks', async () => {
    const harness = await boot(
      {
        default: 'shared',
        backends: {
          shared: redisEntry(testNamespace('down'), { port: 1 }),
        },
      },
      { start: false },
    );
    const spy = warnings();
    const failure = await harness.start().catch((error: unknown) => error);
    expect(failure).toBeInstanceOf(ConcurrentConfigurationError);
    expect((failure as Error).cause).toBeInstanceOf(ConcurrentAcquireError);
    expect(kinds(spy)).toContain('connection-error');
  });
});

describe('locks on Redis', () => {
  it('stores one random token per acquisition under the encoded key, and renews it while held', async () => {
    const namespace = testNamespace('layout');
    const key = probe.key(namespace, 'layout');
    expect(key).toBe(encodeResourceKey(namespace, 'layout'));
    const lock = await (
      await single(namespace)
    ).createLock('layout', {
      ttl: 1000,
    });
    const first = await lock.lock();
    const token = await probe.client.get(key);
    expect(token).toMatch(/^[A-Za-z0-9_-]{22}$/u);
    const ttl = await probe.client.pttl(key);
    expect(ttl).toBeGreaterThan(0);
    expect(ttl).toBeLessThanOrEqual(1000);
    await delay(2500);
    expect(await probe.client.get(key)).toBe(token);
    expect(await probe.client.pttl(key)).toBeGreaterThan(300);
    await first.release();
    expect(await probe.client.exists(key)).toBe(0);
    const second = await lock.lock();
    expect(await probe.client.get(key)).not.toBe(token);
    await second.release();
  });

  it('uses 30 s when no ttl is configured and at least 1 s when a smaller one is', async () => {
    const namespace = testNamespace('ttl-floor');
    const manager = await single(namespace);
    const plain = await (await manager.createLock('plain')).lock();
    expect(
      await probe.client.pttl(probe.key(namespace, 'plain')),
    ).toBeGreaterThan(29000);
    const tiny = await (await manager.createLock('tiny', { ttl: 1 })).lock();
    const tinyTtl = await probe.client.pttl(probe.key(namespace, 'tiny'));
    expect(tinyTtl).toBeGreaterThan(500);
    expect(tinyTtl).toBeLessThanOrEqual(1000);
    await plain.release();
    await tiny.release();
  });

  it('two instances (two connections) stay mutually exclusive under load', async () => {
    const namespace = testNamespace('load');
    const name = 'load';
    probe.key(namespace, name);
    const counter = probe.track(`${namespace}:counter`);
    const inside = probe.track(`${namespace}:inside`);
    const managers = [await single(namespace), await single(namespace)];
    let overlaps = 0;
    await Promise.all(
      managers.flatMap((manager) =>
        Array.from({ length: 8 }, async () => {
          const executor = await manager.createSynchronous(name);
          for (let round = 0; round < 10; round += 1)
            await executor.run(async () => {
              if ((await probe.client.incr(inside)) !== 1) overlaps += 1;
              const value = Number((await probe.client.get(counter)) ?? 0);
              await delay(Math.random() * 2);
              await probe.client.set(counter, String(value + 1));
              await probe.client.decr(inside);
            });
        }),
      ),
    );
    expect(overlaps).toBe(0);
    expect(Number(await probe.client.get(counter))).toBe(160);
  }, 60000);

  it('separate processes stay mutually exclusive on one name', async () => {
    const namespace = testNamespace('processes');
    const name = 'processes';
    probe.key(namespace, name);
    const counter = probe.track(`${namespace}:counter`);
    const inside = probe.track(`${namespace}:inside`);
    const results = await Promise.all(
      [0, 1, 2].map(() =>
        runContender({
          MODE: 'contend',
          NAMESPACE: namespace,
          NAME: name,
          ROUNDS: '25',
          COUNTER_KEY: counter,
          INSIDE_KEY: inside,
        }),
      ),
    );
    for (const output of results)
      expect(JSON.parse(output.trim().split('\n').at(-1)!)).toEqual({
        overlaps: 0,
      });
    expect(Number(await probe.client.get(counter))).toBe(75);
    expect(await probe.client.exists(probe.key(namespace, name))).toBe(0);
  }, 60000);

  it('a holder that crashes leaves its lock to expire after its ttl, never sooner', async () => {
    const namespace = testNamespace('crash');
    const name = 'crash';
    const key = probe.key(namespace, name);
    const child = spawnContender({
      MODE: 'hold',
      NAMESPACE: namespace,
      NAME: name,
      TTL: '1500',
    });
    await new Promise<void>((resolve, reject) => {
      child.stdout!.on('data', (chunk: Buffer) => {
        if (chunk.toString().includes('held')) resolve();
      });
      child.once('exit', () => reject(new Error('holder exited early')));
    });
    // Renewed while alive.
    await delay(1600);
    expect(await probe.client.exists(key)).toBe(1);
    child.kill('SIGKILL');
    const killedAt = performance.now();
    const lock = await (await single(namespace)).createLock(name);
    expect(await lock.tryLock()).toBeUndefined();
    const lease = await lock.lock();
    const waited = performance.now() - killedAt;
    expect(waited).toBeLessThan(1500 + 1000);
    await lease.release();
  }, 20000);

  it('a release or renewal that finds another token never touches that key', async () => {
    const namespace = testNamespace('foreign');
    const manager = await single(namespace);
    const spy = warnings();
    const releasedKey = probe.key(namespace, 'released');
    const lease = await (await manager.createLock('released')).lock();
    await probe.client.set(releasedKey, 'foreign-token', 'PX', 60000);
    await lease.release();
    expect(await probe.client.get(releasedKey)).toBe('foreign-token');
    expect(kinds(spy)).toContain('release-not-owned');

    const renewedKey = probe.key(namespace, 'renewed');
    const lock = await manager.createLock('renewed', { ttl: 1000 });
    const renewed = await lock.lock();
    await probe.client.set(renewedKey, 'foreign-token', 'PX', 60000);
    await delay(800);
    expect(kinds(spy)).toContain('lease-lost');
    expect(await probe.client.get(renewedKey)).toBe('foreign-token');
    // Never assumes ownership of a key it did not set.
    expect(await lock.tryLock()).toBeUndefined();
    await renewed.release();
    expect(await probe.client.get(renewedKey)).toBe('foreign-token');
  });

  it('cancelling a waiter in another instance rejects promptly and leaves the holder untouched', async () => {
    const namespace = testNamespace('cancel');
    const key = probe.key(namespace, 'cancel');
    const holder = await (await single(namespace)).createLock('cancel');
    const waiter = await (await single(namespace)).createLock('cancel');
    const held = await holder.lock();
    const token = await probe.client.get(key);
    const controller = new AbortController();
    const waiting = waiter
      .lock({ signal: controller.signal })
      .catch((error: unknown) => error);
    await delay(150);
    const abortedAt = performance.now();
    controller.abort();
    expect(await waiting).toBeInstanceOf(ConcurrentAbortError);
    expect(performance.now() - abortedAt).toBeLessThan(200);
    expect(await probe.client.get(key)).toBe(token);
    await held.release();
    await delay(300);
    expect(await probe.client.exists(key)).toBe(0);
  });

  it('named managers are separate instances; a different namespace is a separate lock domain', async () => {
    const left = testNamespace('left');
    const right = testNamespace('right');
    probe.key(left, 'x');
    probe.key(right, 'x');
    const harness = await boot({
      default: 'a',
      backends: {
        a: redisEntry(left),
        b: redisEntry(right),
        c: redisEntry(left),
        local: { adapter: 'mutex' },
      },
    });
    const [a, b, c, local] = await Promise.all(
      ['a', 'b', 'c', 'local'].map((key) => harness.service.getManager(key)),
    );
    expect(new Set([a, b, c, local]).size).toBe(4);
    expect(await harness.service.getManager()).toBe(a);
    const held = await (await a!.createLock('x')).lock();
    const other = await (await b!.createLock('x')).tryLock();
    expect(other).toBeDefined();
    // Same server and namespace means the same keys, as for two processes sharing one configuration.
    expect(await (await c!.createLock('x')).tryLock()).toBeUndefined();
    const mutex = await (await local!.createLock('x')).tryLock();
    expect(mutex).toBeDefined();
    await Promise.all([held.release(), other!.release(), mutex!.release()]);
  });
});

describe('Redis outages', () => {
  it('a short drop mid-wait is ridden out: the waiter still gets the lock and the holder keeps it', async () => {
    const namespace = testNamespace('short-drop');
    const key = probe.key(namespace, 'drop');
    const link = await relay();
    const spy = warnings();
    const holder = await (
      await single(namespace, {
        port: link.port,
        ttl: 2000,
        commandTimeout: 3000,
      })
    ).createLock('drop');
    const waiter = await (await single(namespace)).createLock('drop');
    const held = await holder.lock();
    const token = await probe.client.get(key);
    let lease: Lease | undefined;
    const waiting = waiter.lock().then((next) => {
      lease = next;
    });
    link.cut();
    await delay(1000);
    link.restore();
    await delay(1500);
    expect(lease).toBeUndefined();
    expect(await probe.client.get(key)).toBe(token);
    expect(await probe.client.pttl(key)).toBeGreaterThan(1000);
    await held.release();
    await waiting;
    expect(lease).toBeDefined();
    await lease!.release();
    expect(kinds(spy)).not.toContain('lease-lost');
  }, 20000);

  it('an outage longer than the command timeout fails waits and tries with an error, never busy or a lease', async () => {
    const namespace = testNamespace('long-drop');
    const key = probe.key(namespace, 'drop');
    const link = await relay();
    warnings();
    const lock = await (
      await single(namespace, { port: link.port, commandTimeout: 500 })
    ).createLock('drop');
    const held = await (
      await (await single(namespace)).createLock('drop')
    ).lock();
    const waiting = lock.lock().catch((error: unknown) => error);
    await delay(100);
    link.cut();
    expect(await waiting).toBeInstanceOf(ConcurrentAcquireError);
    await expect(lock.tryLock(3000)).rejects.toBeInstanceOf(
      ConcurrentAcquireError,
    );
    await expect(lock.tryLock()).rejects.toBeInstanceOf(ConcurrentAcquireError);
    link.restore();
    await held.release();
    await delay(2500);
    const lease = await lock.tryLock(2000);
    expect(lease).toBeDefined();
    expect(await probe.client.exists(key)).toBe(1);
    await lease!.release();
    expect(await probe.client.exists(key)).toBe(0);
  }, 20000);

  it('a holder cut off for longer than its ttl loses the lock, reports it, and its release spares the new owner', async () => {
    const namespace = testNamespace('partition');
    const key = probe.key(namespace, 'drop');
    const link = await relay();
    const spy = warnings();
    const holder = await (
      await single(namespace, {
        port: link.port,
        ttl: 1000,
        commandTimeout: 500,
      })
    ).createLock('drop');
    const peer = await (await single(namespace)).createLock('drop');
    const held = await holder.lock();
    link.cut();
    // The contract promises no validity past the TTL: another instance may now enter.
    const taken = await peer.tryLock(3000);
    expect(taken).toBeDefined();
    const ownerToken = await probe.client.get(key);
    link.restore();
    await delay(2500);
    expect(kinds(spy)).toContain('lease-lost');
    await held.release();
    expect(await probe.client.get(key)).toBe(ownerToken);
    await taken!.release();
  }, 20000);

  const container = process.env.CONCURRENCY_REDIS_RESTART_CONTAINER;
  const restartPort = Number(process.env.CONCURRENCY_REDIS_RESTART_PORT ?? 0);
  it.skipIf(!container || !restartPort)(
    'a real Redis restart (AOF) mid-wait: the holder keeps its lock and the waiter gets it after release',
    async () => {
      const namespace = testNamespace('restart');
      const key = encodeResourceKey(namespace, 'restart');
      const direct = new Redis({ host: REDIS_HOST, port: restartPort });
      try {
        const spy = warnings();
        const holder = await (
          await single(namespace, { port: restartPort, ttl: 5000 })
        ).createLock('restart');
        const waiter = await (
          await single(namespace, { port: restartPort })
        ).createLock('restart');
        const held = await holder.lock();
        const token = await direct.get(key);
        let lease: Lease | undefined;
        const waiting = waiter.lock().then((next) => {
          lease = next;
        });
        // appendfsync everysec: let the key reach the AOF before the restart.
        await delay(1500);
        execFileSync('docker', ['restart', '-t', '0', container!]);
        await delay(4000);
        expect(lease).toBeUndefined();
        expect(await direct.get(key)).toBe(token);
        await held.release();
        await waiting;
        expect(lease).toBeDefined();
        await lease!.release();
        expect(await direct.exists(key)).toBe(0);
        expect(kinds(spy)).not.toContain('lease-lost');
      } finally {
        direct.disconnect();
      }
    },
    30000,
  );
});

describe('instance lifecycle', () => {
  it('shutdown before start: start rejects and no connection is ever opened', async () => {
    const instance = new RedisConcurrencyInstance({
      key: 'shared',
      ...redisEntry(testNamespace('lifecycle')),
    } as never);
    await instance.shutdown();
    await expect(instance.start()).rejects.toBeInstanceOf(ConcurrentAbortError);
    await instance.shutdown();
  });

  it('shutdown during a connect interrupts start without waiting for the connect timeout', async () => {
    const instance = new RedisConcurrencyInstance({
      key: 'shared',
      adapter: 'redis',
      namespace: testNamespace('lifecycle'),
      connection: { host: '10.255.255.1', connectTimeout: 10000 },
    } as never);
    warnings();
    const starting = instance.start().catch((error: unknown) => error);
    await delay(100);
    const begun = performance.now();
    await instance.shutdown();
    expect(await starting).toBeInstanceOf(ConcurrentAbortError);
    expect(performance.now() - begun).toBeLessThan(1000);
  });
});

const fixture = fileURLToPath(
  new URL('../fixtures/contender.ts', import.meta.url),
);
function spawnContender(env: Record<string, string>) {
  return spawn(process.execPath, ['--import', 'tsx', fixture], {
    cwd: fileURLToPath(new URL('../..', import.meta.url)),
    env: { ...process.env, ...env },
    stdio: ['ignore', 'pipe', 'inherit'],
  });
}
function runContender(env: Record<string, string>): Promise<string> {
  const child = spawnContender(env);
  let output = '';
  child.stdout!.on('data', (chunk: Buffer) => {
    output += chunk.toString();
  });
  return new Promise((resolve, reject) => {
    child.once('exit', (code) =>
      code === 0
        ? resolve(output)
        : reject(new Error(`contender exited ${code}`)),
    );
  });
}
