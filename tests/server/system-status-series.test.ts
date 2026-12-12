// @vitest-environment node
import { randomUUID } from 'node:crypto';

import {
  signIn,
  DEFAULT_ADMIN_CREDENTIALS,
} from '@nocobase/app-plugin-authentication/testing';
import { authorizationToken } from '@nocobase/app-plugin-authorization/server';
import {
  apiDocsToken,
  findApiDocumentSchemaProblems,
  findUndeclaredApiRoutes,
} from '@nocobase/app-server/router';
import { createAppTest } from '@nocobase/app-testing/server';
import { databaseManagerToken } from '@nocobase/db';
import { Hono } from 'hono';
import { Redis } from 'ioredis';
import { describe, expect, it, vi } from 'vitest';

import { createStandaloneServer } from '../../server/standalone.js';
import {
  cpuFinding,
  databaseFinding,
  errorsFinding,
  ramFinding,
  uptimeFinding,
} from '../../server/system-status/checks.js';
import {
  createErrorCounter,
  errorCounterToken,
  MemoryErrorCounter,
  RedisErrorCounter,
  redisOf,
  serverErrorCountMiddleware,
  type RedisLike,
} from '../../server/system-status/error-counter.js';
import {
  CpuMeter,
  cpuPercent,
  kumaConfigured,
  parseCpuStat,
  parseKumaMetrics,
  parseMeminfo,
  readKuma,
} from '../../server/system-status/metrics.js';
import { SampleRecorder } from '../../server/system-status/recorder.js';
import { SampleStore } from '../../server/system-status/samples.js';
import {
  bucketize,
  episodesOf,
  HOUR_MS,
  MAX_POINTS,
  pointLevel,
  RANGES,
  RANGE_KEYS,
  SLOT_MS,
  slotOf,
  type SampleRow,
} from '../../server/system-status/series.js';
import {
  createChecks,
  type SourceDependencies,
} from '../../server/system-status/sources.js';
import { systemStatusServiceToken } from '../../server/system-status/service.js';

/** Tình trạng hệ thống, bản 2 (docs/design/tinh-trang-2.md). */
vi.setConfig({ testTimeout: 120_000 });

const NOW = new Date('2026-12-12T08:00:00Z').getTime();

/** Whether the development Redis answers; the test of two real connections is skipped without it. */
const redisUp = await new Promise<boolean>((resolve) => {
  const probe = new Redis({
    host: '127.0.0.1',
    port: 6479,
    lazyConnect: true,
    retryStrategy: () => null,
    maxRetriesPerRequest: 0,
    enableOfflineQueue: false,
  });
  probe.on('error', () => undefined);
  probe
    .connect()
    .then(() => probe.quit())
    .then(() => resolve(true))
    .catch(() => resolve(false));
});

describe('the level of each new row, by its threshold', () => {
  it('RAM: a look over 85% and broken over 95%, only when it stays there', () => {
    const high = [90, 91, 92];
    expect(ramFinding(88, high)).toMatchObject({ level: 'warn', code: 'high' });
    expect(ramFinding(96, [96, 97, 98])).toMatchObject({
      level: 'down',
      code: 'full',
    });
    // One reading under the limit, or too few readings, is not "for 15 minutes".
    expect(ramFinding(88, [90, 70, 92])).toMatchObject({ level: 'ok' });
    expect(ramFinding(97, [])).toMatchObject({ level: 'ok' });
    expect(ramFinding(85, [90, 90, 90])).toMatchObject({ level: 'ok' });
  });

  it('CPU: the mean of the hour decides, 80% a look and 95% broken', () => {
    // A mean of 78 over the hour is quiet even though four readings were high.
    expect(cpuFinding(50, [85, 85, 85, 85])).toMatchObject({
      level: 'ok',
      params: { mean: 78 },
    });
    expect(cpuFinding(85, [85, 85, 85])).toMatchObject({ level: 'warn' });
    expect(cpuFinding(99, [97, 98, 96])).toMatchObject({ level: 'down' });
    // A spike in a quiet hour is nothing.
    expect(cpuFinding(100, [5, 4, 6, 5, 4, 6])).toMatchObject({ level: 'ok' });
    expect(cpuFinding(100, [])).toMatchObject({ level: 'ok' });
  });

  it('database: unreachable is broken, over 80% of the connections a look', () => {
    expect(databaseFinding({ reachable: false })).toEqual({
      level: 'down',
      code: 'unreachable',
    });
    expect(
      databaseFinding({ reachable: true, sizeMb: 400, connectionsPercent: 81 }),
    ).toMatchObject({ level: 'warn', code: 'busy' });
    expect(
      databaseFinding({ reachable: true, sizeMb: 400, connectionsPercent: 80 }),
    ).toMatchObject({ level: 'ok' });
    // SQLite has no connection limit.
    expect(databaseFinding({ reachable: true, sizeMb: 3 })).toMatchObject({
      level: 'ok',
    });
  });

  it('server errors: any in 24 hours a look, 10 in 10 minutes broken', () => {
    expect(errorsFinding({ recent: 0, day: 0 })).toMatchObject({ level: 'ok' });
    expect(errorsFinding({ recent: 0, day: 1 })).toMatchObject({
      level: 'warn',
      params: { count: 1 },
    });
    expect(errorsFinding({ recent: 9, day: 9 })).toMatchObject({
      level: 'warn',
    });
    expect(errorsFinding({ recent: 10, day: 12 })).toMatchObject({
      level: 'down',
      code: 'many',
    });
  });

  it('app reachable: not connected is good and says so, slow over 2 seconds, down when Kuma says so', () => {
    expect(uptimeFinding({ configured: false, recentMs: [] })).toEqual({
      level: 'ok',
      code: 'notConnected',
    });
    expect(uptimeFinding({ configured: true, recentMs: [] })).toMatchObject({
      level: 'warn',
      code: 'noData',
    });
    expect(
      uptimeFinding({ configured: true, up: false, recentMs: [100] }),
    ).toMatchObject({ level: 'down', code: 'unreachable' });
    expect(
      uptimeFinding({ configured: true, up: true, recentMs: [2500, 2600] }),
    ).toMatchObject({ level: 'warn', code: 'slow' });
    expect(
      uptimeFinding({ configured: true, up: true, recentMs: [180, 200] }),
    ).toMatchObject({ level: 'ok' });
  });

  it('reads each new check from its numbers, and a check without them cannot answer', async () => {
    const recent = vi.fn(async (series: string) =>
      series === 'ram' ? [90, 91, 92] : [],
    );
    const errors = new MemoryErrorCounter();
    errors.hit(NOW - 60_000);
    const deps = {
      connection: () => {
        throw new Error('no database');
      },
      notification: () => undefined,
      mailers: () => undefined,
      jobs: () => undefined,
      inspector: () => undefined,
      disk: () => {
        throw new Error('no disk');
      },
      storagePath: () => process.cwd(),
      now: () => new Date(NOW),
      metrics: {
        recent,
        memory: async () => 93,
        cpu: async () => 12,
        database: async () => {
          throw new Error('postgres://u:secret@db');
        },
        errors,
        kuma: () => undefined,
      },
    } satisfies SourceDependencies;
    const checks = createChecks(deps);
    expect(await checks.ram()).toMatchObject({ level: 'warn', code: 'high' });
    expect(await checks.cpu()).toMatchObject({ level: 'ok' });
    expect(await checks.database()).toEqual({
      level: 'down',
      code: 'unreachable',
    });
    expect(await checks.errors()).toMatchObject({
      level: 'warn',
      params: { count: 1 },
    });
    // Not configured: no question is asked of anyone.
    expect(await checks.uptime()).toEqual({
      level: 'ok',
      code: 'notConnected',
    });
    const bare = createChecks({ ...deps, metrics: undefined });
    await expect(bare.ram()).rejects.toThrow();
  });
});

describe('reading the machine and Uptime Kuma', () => {
  it('RAM is what a program cannot get: MemAvailable, not MemFree', () => {
    const text =
      'MemTotal:       8000000 kB\nMemFree:         100000 kB\nMemAvailable:   2000000 kB\n';
    expect(parseMeminfo(text)).toBeCloseTo(75, 5);
    expect(parseMeminfo('garbage')).toBeUndefined();
  });

  it('CPU is the share of time not idle between two readings', () => {
    const a = parseCpuStat('cpu  100 0 100 700 100 0 0 0 0 0\ncpu0 1 1 1 1');
    const b = parseCpuStat('cpu  200 0 200 750 150 0 0 0 0 0');
    expect(a).toEqual({ idle: 800, total: 1000 });
    // 300 time units passed, 100 of them idle (idle + iowait).
    expect(cpuPercent(a!, b!)).toBeCloseTo(66.667, 2);
    expect(cpuPercent(a!, a!)).toBeUndefined();
    expect(parseCpuStat('nothing')).toBeUndefined();
  });

  it('the meter answers the share since its last reading, and repeats a reading asked for twice in a second', async () => {
    const lines = [
      'cpu  0 0 0 1000 0 0 0 0',
      'cpu  100 0 0 1100 0 0 0 0',
      'cpu  300 0 0 1200 0 0 0 0',
    ];
    const { writeFile, mkdtemp } = await import('node:fs/promises');
    const { tmpdir } = await import('node:os');
    const path = await import('node:path');
    const file = path.join(await mkdtemp(path.join(tmpdir(), 'cpu-')), 'stat');
    let clock = 10_000;
    let step = 0;
    const read = async () => {
      await writeFile(file, lines[Math.min(step++, 2)]!);
    };
    await read();
    const meter = new CpuMeter(
      file,
      () => clock,
      async () => {
        await read();
      },
    );
    // First reading: it waits a moment, then measures that moment (100 busy of 200).
    expect(await meter.read()).toBeCloseTo(50, 5);
    expect(await meter.read()).toBeCloseTo(50, 5);
    clock += 5000;
    await writeFile(file, lines[2]!);
    // 200 busy of 300 more.
    expect(await meter.read()).toBeCloseTo(66.667, 2);
  });

  it('reads the monitors of /metrics: down when any one is, the mean answer time of the rest', () => {
    const text = [
      '# HELP monitor_status Monitor Status (1 = UP, 0= DOWN, 2= PENDING, 3= MAINTENANCE)',
      'monitor_status{monitor_name="healthz",monitor_type="http"} 1',
      'monitor_status{monitor_name="ping",monitor_type="ping"} 1',
      'monitor_response_time{monitor_name="healthz",monitor_type="http"} 120',
      'monitor_response_time{monitor_name="ping",monitor_type="ping"} 30',
    ].join('\n');
    expect(parseKumaMetrics(text)).toEqual({ up: true, ms: 75 });
    expect(
      parseKumaMetrics(
        `${text}\nmonitor_status{monitor_name="web",monitor_type="http"} 0\nmonitor_response_time{monitor_name="web",monitor_type="http"} -1`,
      ),
    ).toEqual({ up: false, ms: 75 });
    expect(parseKumaMetrics('nothing here')).toBeUndefined();
  });

  it('asks Kuma only when it is configured, with the key as a basic login, and never repeats the key', async () => {
    expect(kumaConfigured(undefined)).toBe(false);
    expect(kumaConfigured({ url: 'https://k.test', apiKey: '' })).toBe(false);
    const never = vi.fn();
    expect(await readKuma({ url: '', apiKey: '' }, { fetch: never })).toBe(
      undefined,
    );
    expect(never).not.toHaveBeenCalled();
    const fetcher = vi.fn(
      async () =>
        new Response('monitor_status{monitor_name="a"} 1', { status: 200 }),
    );
    const reading = await readKuma(
      { url: 'https://k.test/', apiKey: 'uk1_secret' },
      { fetch: fetcher as unknown as typeof fetch },
    );
    expect(reading).toEqual({ up: true });
    const [url, init] = fetcher.mock.calls[0] as unknown as [
      string,
      { headers: { authorization: string } },
    ];
    expect(url).toBe('https://k.test/metrics');
    expect(init.headers.authorization).toBe(
      `Basic ${Buffer.from(':uk1_secret').toString('base64')}`,
    );
    const refused = vi.fn(async () => new Response('no', { status: 401 }));
    await expect(
      readKuma(
        { url: 'https://k.test', apiKey: 'uk1_secret' },
        { fetch: refused as unknown as typeof fetch },
      ),
    ).rejects.toThrow(/401/u);
    await expect(
      readKuma(
        { url: 'https://k.test', apiKey: 'uk1_secret' },
        { fetch: refused as unknown as typeof fetch },
      ),
    ).rejects.not.toThrow(/uk1_secret/u);
  });
});

describe('the points of a chart', () => {
  const rows = (
    series: 'cpu' | 'errors',
    count: number,
    every: number,
    value: (i: number) => number,
  ): SampleRow[] =>
    Array.from({ length: count }, (_, i) => ({
      series,
      at: NOW - i * every,
      value: value(i),
    }));

  it('no range gives a row more than 200 points, and a gap stays a gap', () => {
    for (const key of RANGE_KEYS) {
      const { ms, stepMs } = RANGES[key];
      const dense = rows('cpu', Math.floor(ms / SLOT_MS), SLOT_MS, () => 10);
      const points = bucketize('cpu', dense, stepMs);
      expect(points.length).toBeLessThanOrEqual(MAX_POINTS);
      expect(ms / stepMs).toBeLessThanOrEqual(MAX_POINTS);
    }
    const gap = bucketize(
      'cpu',
      [
        { series: 'cpu', at: HOUR_MS, value: 10 },
        { series: 'cpu', at: 5 * HOUR_MS, value: 30 },
      ],
      HOUR_MS,
    );
    expect(gap.map(([, v]) => v)).toEqual([10, 30]);
  });

  it('a level is the mean of its stretch, a count the total', () => {
    const base = NOW - HOUR_MS + SLOT_MS;
    const hour = (series: 'cpu' | 'errors', value: (i: number) => number) =>
      Array.from({ length: 12 }, (_, i) => ({
        series,
        at: base + i * SLOT_MS,
        value: value(i),
      }));
    const cpu = bucketize(
      'cpu',
      hour('cpu', (i) => i),
      HOUR_MS,
    );
    expect(cpu).toHaveLength(1);
    expect(cpu[0]![1]).toBeCloseTo(5.5, 3);
    const errors = bucketize(
      'errors',
      hour('errors', () => 2),
      HOUR_MS,
    );
    expect(errors[0]![1]).toBe(24);
  });

  it('lists the stretches that were not good, joined and with the worst level', () => {
    const points: [number, number][] = [
      [0, 0],
      [HOUR_MS, 1],
      [2 * HOUR_MS, 12],
      [3 * HOUR_MS, 0],
      [6 * HOUR_MS, 3],
    ];
    expect(episodesOf('errors', points, HOUR_MS)).toEqual([
      { from: HOUR_MS, to: 3 * HOUR_MS, level: 'down' },
      { from: 6 * HOUR_MS, to: 7 * HOUR_MS, level: 'warn' },
    ]);
    expect(pointLevel('uptime', 0.5)).toBe('warn');
    expect(pointLevel('backup', -1)).toBe('down');
    expect(slotOf(NOW + 1000)).toBe(NOW);
  });
});

describe('counting server errors across processes', () => {
  /** A Redis two processes share: what one adds the other reads. */
  function sharedRedis(): { client: () => RedisLike } {
    const store = new Map<string, number>();
    return {
      client: () => ({
        multi() {
          const ops: (() => void)[] = [];
          const chain = {
            incr(key: string) {
              ops.push(() => store.set(key, (store.get(key) ?? 0) + 1));
              return chain;
            },
            expire() {
              return chain;
            },
            exec: async () => {
              for (const op of ops) op();
              return [];
            },
          };
          return chain;
        },
        mget: async (...keys: string[]) =>
          keys.map((key) => (store.has(key) ? String(store.get(key)) : null)),
        quit: async () => 'OK',
      }),
    };
  }

  it('two processes add to one number', async () => {
    const redis = sharedRedis();
    const a = new RedisErrorCounter(redis.client(), 'ns:errors');
    const b = new RedisErrorCounter(redis.client(), 'ns:errors');
    a.hit(NOW);
    a.hit(NOW + 10_000);
    b.hit(NOW + 20_000);
    b.hit(NOW + 65_000);
    // Each sees the whole application's count, minute by minute.
    expect(await a.count(NOW, NOW + 60_000)).toBe(3);
    expect(await b.count(NOW, NOW + 120_000)).toBe(4);
    expect(await b.count(NOW + 120_000, NOW + 180_000)).toBe(0);
  });

  it('counts for one process alone when there is no Redis, and never throws', async () => {
    const memory = new MemoryErrorCounter();
    memory.hit(NOW);
    expect(await memory.count(NOW - 60_000, NOW + 60_000)).toBe(1);
    const broken = new RedisErrorCounter(
      {
        multi() {
          throw new Error('offline');
        },
        mget: async () => [],
        quit: async () => 'OK',
      },
      'x',
      () => undefined,
    );
    expect(() => broken.hit(NOW)).not.toThrow();
    expect(
      redisOf(
        { default: 'memory', backends: { memory: { adapter: 'memory' } } },
        {},
      ),
    ).toBeUndefined();
    expect(createErrorCounter({ default: 'memory' }, {})).toBeInstanceOf(
      MemoryErrorCounter,
    );
    expect(
      redisOf(
        {
          default: 'redis',
          backends: {
            redis: {
              adapter: 'redis',
              namespace: 'erp2-dev',
              connection: { host: '10.0.0.1', port: 6479 },
            },
          },
        },
        {},
      ),
    ).toMatchObject({ namespace: 'erp2-dev', options: { host: '10.0.0.1' } });
  });

  it('counts a 5xx answer and an error nobody caught, not a 4xx or a 200', async () => {
    const counter = new MemoryErrorCounter();
    const app = {
      container: {
        has: (token: unknown) => token === errorCounterToken,
        resolve: () => counter,
      },
    };
    const router = new Hono();
    serverErrorCountMiddleware.register(router as never, app as never);
    router.get('/ok', (c) => c.text('fine'));
    router.get('/missing', (c) => c.text('no', 404));
    router.get('/down', (c) => c.text('bad', 503));
    router.get('/boom', () => {
      throw new Error('boom');
    });
    const before = Date.now();
    for (const path of ['/ok', '/missing', '/down', '/boom', '/down'])
      await router.request(path);
    expect(await counter.count(before - 60_000, Date.now() + 60_000)).toBe(3);
  });

  it.skipIf(!redisUp)(
    'two connections to a real Redis share one count',
    async () => {
      const prefix = `erp2-test-${randomUUID()}:system-status:errors`;
      const open = () =>
        new Redis({ host: '127.0.0.1', port: 6479, maxRetriesPerRequest: 1 });
      const [one, two] = [open(), open()];
      const a = new RedisErrorCounter(one, prefix);
      const b = new RedisErrorCounter(two, prefix);
      try {
        a.hit(NOW);
        b.hit(NOW);
        b.hit(NOW + 1000);
        await vi.waitFor(async () => {
          expect(await a.count(NOW, NOW + 60_000)).toBe(3);
        });
        expect(await b.count(NOW, NOW + 60_000)).toBe(3);
      } finally {
        const keys = await one.keys(`${prefix}:*`);
        if (keys.length) await one.del(...keys);
        await a.close();
        await b.close();
      }
    },
  );
});

describe('the five minute job', () => {
  it('leaves out a number that cannot be read and keeps the others', async () => {
    const written: Record<string, number>[] = [];
    const store = {
      write: async (_at: number, values: Record<string, number>) => {
        written.push(values);
        return 1;
      },
      compact: vi.fn(async () => ({ merged: 0, deleted: 0 })),
    } as unknown as SampleStore;
    const warn = vi.fn();
    const recorder = new SampleRecorder({
      store,
      logger: { warn },
      collectors: {
        cpu: async () => 40,
        ram: async () => {
          throw new Error('postgres://u:secret@h');
        },
        uptime: async () => undefined,
        backup: async () => ({ at: NOW - 3600_000, value: 1.6 }),
      },
    });
    expect(await recorder.run(NOW)).toBe(2);
    expect(written).toEqual([{ cpu: 40 }, { backup: 1.6 }]);
    // The reason stays in the log (never in a row or a response): it is the one place an operator looks.
    expect(warn).toHaveBeenCalledTimes(1);
    expect(warn.mock.calls[0]![0]).toMatchObject({ series: 'ram' });
    // The merge runs on the first slot of an hour only.
    expect(store.compact).toHaveBeenCalledTimes(1);
    await recorder.run(NOW + SLOT_MS);
    expect(store.compact).toHaveBeenCalledTimes(1);
  });
});

const test = createAppTest({
  createServer: createStandaloneServer,
  config: {
    app: { publicOrigin: 'http://localhost' },
    auth: { secret: 'test-auth-secret-at-least-32-characters' },
    notification: { channels: { inbox: { type: 'in-app' } } },
  },
});

const send = (body: unknown) => ({
  method: 'POST',
  headers: {
    'content-type': 'application/json',
    origin: 'http://localhost',
    'Idempotency-Key': `${Date.now()}.${randomUUID()}`,
  },
  body: JSON.stringify(body),
});

test('the rows are written once per slot, merged into hours after 7 days, deleted after 90', async ({
  app,
}) => {
  const database = app.container.resolve(databaseManagerToken);
  const store = new SampleStore(database);
  const connection = database.connection();
  await connection.query
    .deleteFrom('systemStatusSamples')
    .allowAllRows()
    .execute();
  const now = Date.UTC(2026, 11, 12, 8, 0, 0);

  // The same slot twice: the second changes nothing.
  expect(await store.write(now, { cpu: 10, errors: 2 })).toBe(2);
  expect(await store.write(now, { cpu: 99, errors: 9 })).toBe(0);
  expect(await store.recent('cpu', now - 1000, now)).toEqual([10]);
  await connection.query
    .deleteFrom('systemStatusSamples')
    .allowAllRows()
    .execute();

  // Eight days of five minute rows ending now: the oldest day is past the seven that stay as they are.
  const slots = (8 * 24 * 60) / 5;
  const rows = Array.from({ length: slots }, (_, i) => ({
    at: now - i * SLOT_MS,
    i,
  }));
  for (let from = 0; from < rows.length; from += 200) {
    await connection.query
      .insertInto('systemStatusSamples')
      .values(
        rows.slice(from, from + 200).flatMap(({ at }) => [
          { series: 'cpu', sampledAt: new Date(at), value: 10 },
          { series: 'errors', sampledAt: new Date(at), value: 1 },
        ]),
      )
      .execute();
  }
  // Older than 90 days goes at once.
  await store.write(now - 91 * 24 * HOUR_MS, { cpu: 5 });
  const before = await store.rows(
    ['cpu', 'errors'],
    now - 100 * 24 * HOUR_MS,
    now,
  );
  const { merged, deleted } = await store.compact(now);
  expect(merged).toBeGreaterThan(0);
  expect(deleted).toBe(1);
  const after = await store.rows(
    ['cpu', 'errors'],
    now - 100 * 24 * HOUR_MS,
    now,
  );
  expect(after.length).toBeLessThan(before.length);
  const cutoff = now - 7 * 24 * HOUR_MS;
  const old = after.filter((row) => row.at <= cutoff);
  // Past the 7 days: one row an hour, on the hour; a mean for a level, a total for a count (12 slots of 1 error).
  expect(old.every((row) => row.at % HOUR_MS === 0)).toBe(true);
  expect(
    old.filter((r) => r.series === 'cpu').every((r) => r.value === 10),
  ).toBe(true);
  expect(
    old.filter((r) => r.series === 'errors').every((r) => r.value === 12),
  ).toBe(true);
  // Inside the 7 days nothing changed.
  const kept = after.filter((row) => row.at > cutoff);
  expect(kept.filter((r) => r.series === 'cpu')).toHaveLength(
    (7 * 24 * 60) / 5,
  );
  // And running it again changes nothing.
  expect(await store.compact(now)).toEqual({ merged: 0, deleted: 0 });
  expect(
    await store.rows(['cpu', 'errors'], now - 100 * 24 * HOUR_MS, now),
  ).toHaveLength(after.length);
  await connection.query
    .deleteFrom('systemStatusSamples')
    .allowAllRows()
    .execute();
});

test('401 without a session, 403 without the permission, 200 with at most 200 points a row', async ({
  app,
  testApp,
}) => {
  const database = app.container.resolve(databaseManagerToken);
  const connection = database.connection();
  await connection.query
    .deleteFrom('systemStatusSamples')
    .allowAllRows()
    .execute();
  const store = new SampleStore(database);
  const now = Date.now();
  // Ninety days of five minute rows would be 25 920 inserts; the route merges whatever is there, so a dense week and
  // sparse older rows prove the cap.
  const rows = [
    ...Array.from({ length: (7 * 24 * 60) / 5 }, (_, i) => now - i * SLOT_MS),
    ...Array.from(
      { length: 83 * 24 },
      (_, i) => now - 7 * 24 * HOUR_MS - i * HOUR_MS,
    ),
  ];
  for (let from = 0; from < rows.length; from += 200)
    await connection.query
      .insertInto('systemStatusSamples')
      .values(
        rows.slice(from, from + 200).map((at) => ({
          series: 'cpu',
          sampledAt: new Date(at),
          value: 20,
        })),
      )
      .execute();
  void store;

  const admin = await signIn(testApp, DEFAULT_ADMIN_CREDENTIALS);
  const username = `ser${randomUUID().replaceAll('-', '').slice(0, 6)}`;
  const created = await admin.fetch(
    '/users',
    send({
      name: 'Series',
      username,
      email: `${username}@example.test`,
      password: 'Member-test-123!',
    }),
  );
  expect(created.status).toBe(201);
  const userId = ((await created.json()) as { data: { id: string } }).data.id;
  const member = await signIn(testApp, {
    username,
    password: 'Member-test-123!',
  });
  expect((await testApp.request('/systemStatus/series')).status).toBe(401);
  expect((await member.fetch('/systemStatus/series')).status).toBe(403);

  const authz = app.container.resolve(authorizationToken);
  await authz.permissionSets.create({
    key: 'seriesReader',
    grants: [
      {
        resource: { type: 'settings', id: 'jobs.backend' },
        actions: [{ action: 'read' }],
      },
    ] as never,
  });
  await authz.permissionSets.assign({
    permissionSet: 'seriesReader',
    subject: { type: 'user', id: userId },
  });
  for (const range of RANGE_KEYS) {
    const response = await member.fetch(`/systemStatus/series?range=${range}`);
    expect(response.status).toBe(200);
    const { data } = (await response.json()) as {
      data: {
        range: string;
        stepMs: number;
        firstAt: string | null;
        series: Record<string, [number, number][]>;
      };
    };
    expect(data.range).toBe(range);
    expect(data.stepMs).toBe(RANGES[range].stepMs);
    expect(typeof data.firstAt).toBe('string');
    for (const points of Object.values(data.series))
      expect(points.length).toBeLessThanOrEqual(200);
    expect(data.series.cpu!.length).toBeGreaterThan(
      range === '24h' ? 100 : 100,
    );
    expect(data.series.uptime).toEqual([]);
  }
  // The default is a week; an unknown range is refused.
  const week = (await (await member.fetch('/systemStatus/series')).json()) as {
    data: { range: string };
  };
  expect(week.data.range).toBe('7d');
  expect((await member.fetch('/systemStatus/series?range=1y')).status).toBe(
    400,
  );

  expect(findUndeclaredApiRoutes(testApp.application)).toEqual([]);
  const document = await app.container.resolve(apiDocsToken).getDocument();
  expect(findApiDocumentSchemaProblems(document)).toEqual([]);

  // The status of the page now has eleven checks.
  const status = (await (
    await member.fetch('/systemStatus?refresh=true')
  ).json()) as {
    data: { checks: { key: string; level: string; code: string }[] };
  };
  const byKey = Object.fromEntries(status.data.checks.map((c) => [c.key, c]));
  expect(byKey.uptime).toMatchObject({ level: 'ok', code: 'notConnected' });
  expect(['ok', 'warn']).toContain(byKey.ram!.level);
  expect(byKey.database!.level).toBe('ok');
  expect(byKey.errors!.level).toBe('ok');
  await connection.query
    .deleteFrom('systemStatusSamples')
    .allowAllRows()
    .execute();
  void systemStatusServiceToken;
});

describe('a test run never counts into a shared Redis', () => {
  it('uses the memory counter under vitest even when the jobs section names a Redis', () => {
    const jobs = {
      default: 'redis',
      backends: {
        redis: {
          adapter: 'redis',
          namespace: 'erp2-dev',
          connection: { host: '10.0.0.1' },
        },
      },
    };
    expect(createErrorCounter(jobs, { VITEST: 'true' })).toBeInstanceOf(
      MemoryErrorCounter,
    );
  });
});
