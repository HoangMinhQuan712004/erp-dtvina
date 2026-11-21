// @vitest-environment node
import { createECDH, randomBytes, randomUUID } from 'node:crypto';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { Session } from 'node:inspector/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { monitorEventLoopDelay } from 'node:perf_hooks';
import { setFlagsFromString } from 'node:v8';
import { runInNewContext } from 'node:vm';

import type { Knex } from 'knex';
import { webPushServiceToken } from '@nocobase/app-plugin-notification-web-push/server';
import { createAppTest } from '@nocobase/app-testing/server';
import { afterAll, expect, vi } from 'vitest';

import {
  connection as redisConnection,
  newNamespace,
  removeNamespaces,
} from '../../packages/app-plugin-jobs-redis/tests/helpers/redis.js';
import { approvalServiceToken } from '../../server/approval/service.js';
import type { Notice } from '../../server/approval/notify.js';
import { createStandaloneServer } from '../../server/standalone.js';
import { startPushService, subscription } from './push-stand-in.js';

/**
 * Web Push to many devices at once through the application's own path: the approval notifier hands one notice per
 * person to the notification service (Inbox plus every enabled device), the jobs executor runs each Delivery, and the
 * Web Push channel encrypts (ECDH + AES-128-GCM, VAPID signature) and POSTs it. The push service is a local stand-in
 * (`push-fake-service.mjs`, a child process) behind a certificate made for this run; the subscriptions are fake keys
 * on the real push host's name, and this process's https agent connects that name to the stand-in, so nothing leaves
 * the machine and the plugin's endpoint allow-list and TLS checks stay on. Two devices per person.
 *
 * Measured per size: how long the caller waits for the notices to be queued, until every Inbox item and every push is
 * settled, the application's CPU time, the longest event-loop stall, the most requests the push service saw at once,
 * and (in a second pass with a forced collection every 250 ms) the memory held. A last case checks 404/410 (device
 * removed) and 429/503 (retried, honouring Retry-After).
 *
 * Slow: run it alone, under the heavy lock, with `--maxWorkers=1`. Environment:
 * - `PUSH_PERF_SIZES=200,1000,5000` device counts;
 * - `PUSH_PERF_RTT_MS=0` a network round trip to the push service: every request waits one, every new connection two
 *   more (TCP and TLS 1.3), the way a distant push service does;
 * - `PUSH_PERF_JOBS=memory|redis` the jobs backend (Redis: a namespace of this run's own, removed afterwards);
 * - `PUSH_PERF_CONCURRENCY=8` the notification jobs backend's concurrency, as `.agents/rules/notifications.md`
 *   recommends; `PUSH_PERF_BASELINE=1` the configuration before (Deliveries on the shared jobs backend one at a time, no
 *   retry), for the "before" column;
 * - `PUSH_PERF_OUT=<file>` writes the numbers; `PUSH_PERF_BUDGETS=off` records them without asserting the budgets;
 *   `PUSH_PERF_MEMORY=off` skips the memory pass; `PUSH_PERF_PROFILE=<file>` writes a CPU profile of the first size.
 */
vi.setConfig({ testTimeout: 60 * 60_000 });
setFlagsFromString('--expose_gc');
const gc = runInNewContext('gc') as () => void;

const SIZES = (process.env.PUSH_PERF_SIZES ?? '200,1000,5000')
  .split(',')
  .map(Number);
const RTT_MS = Number(process.env.PUSH_PERF_RTT_MS ?? 0);
const REDIS = process.env.PUSH_PERF_JOBS === 'redis';
const BASELINE = process.env.PUSH_PERF_BASELINE === '1';
const CONCURRENCY = Number(process.env.PUSH_PERF_CONCURRENCY ?? 8);
const BUDGETS = process.env.PUSH_PERF_BUDGETS !== 'off';
const MEMORY = process.env.PUSH_PERF_MEMORY !== 'off';

const namespace = REDIS ? newNamespace('push-perf') : undefined;
const vapid = createECDH('prime256v1');
vapid.generateKeys();

/**
 * The jobs configuration under test. Apart from the baseline, Deliveries run on a backend of their own with its own
 * concurrency, on the same adapter as everything else (what config.yml declares as `notifications`).
 */
const adapter = REDIS
  ? { adapter: 'redis', connection: redisConnection, namespace: namespace! }
  : { adapter: 'memory', namespace: 'push-perf' };
const jobs = {
  ...(REDIS ? { default: 'redis' } : {}),
  backends: {
    ...(REDIS ? { redis: adapter } : {}),
    ...(BASELINE
      ? {}
      : { notifications: { ...adapter, concurrency: CONCURRENCY } }),
  },
};
const test = createAppTest({
  createServer: createStandaloneServer,
  config: {
    app: { publicOrigin: 'http://localhost' },
    auth: { secret: 'test-auth-secret-at-least-32-characters' },
    secrets: { keys: [{ version: 1, key: randomBytes(32).toString('hex') }] },
    push: {
      privateKey: vapid.getPrivateKey().toString('hex'),
      contact: 'mailto:push-perf@example.invalid',
    },
    notification: {
      channels: {
        inbox: { type: 'in-app' },
        webPush: { type: 'web-push' },
      },
      // The baseline is the plugin's own default: one attempt.
      ...(BASELINE ? { retry: { maxAttempts: 1 } } : { jobs: 'notifications' }),
    },
    jobs,
  },
});

afterAll(async () => {
  if (namespace) await removeNamespaces([namespace]);
});

const numbers: Record<string, unknown> = {
  dialect: process.env.NOCOBASE_TEST_DB_DIALECT ?? 'sqlite',
  node: process.version,
  jobs: REDIS ? 'redis' : 'memory',
  rttMs: RTT_MS,
  baseline: BASELINE,
  concurrency: BASELINE ? 1 : CONCURRENCY,
};
const round = (value: number) => Math.round(value * 10) / 10;
const MB = 1024 * 1024;
const heldOf = (usage: NodeJS.MemoryUsage) =>
  usage.heapUsed + usage.external + usage.arrayBuffers;

const SETTLED = new Set(['accepted', 'failed', 'unknown']);

test('web push to 200, 1,000 and 5,000 devices', async ({ app, database }) => {
  const scratch = mkdtempSync(path.join(tmpdir(), 'erp2-push-perf-'));
  const push = await startPushService(scratch, RTT_MS);
  try {
    const connection = database.connection();
    const knex = await connection.client<Knex>();
    let queries = 0;
    /** `PUSH_PERF_SQL=1`: the statements by shape, to see where the per-device work goes. */
    const shapes = new Map<string, number>();
    knex.on('query', (query: { sql?: string }) => {
      queries += 1;
      if (process.env.PUSH_PERF_SQL && query.sql) {
        const shape = query.sql.replace(/\$\d+|\?/gu, '?').slice(0, 160);
        shapes.set(shape, (shapes.get(shape) ?? 0) + 1);
      }
    });
    const service = app.container.resolve(webPushServiceToken);
    const notifier = app.container.resolve(approvalServiceToken).notifier;
    expect(notifier.channels).toMatchObject({
      inbox: 'inbox',
      push: 'webPush',
    });

    /** `people` users, each with two devices whose endpoint ids start with `prefix`. */
    const seed = async (label: string, people: number, prefix = '') => {
      const now = new Date().toISOString();
      const users = Array.from({ length: people }, (_, index) => ({
        id: `push-${label}-${index}`,
        name: `Người nhận ${label} ${index}`,
        username: `push-${label}-${index}`,
        email: `push-${label}-${index}@example.invalid`,
        email_verified: false,
        kind: 'person',
        created_at: now,
        updated_at: now,
      }));
      for (let at = 0; at < users.length; at += 200)
        await knex('user').insert(users.slice(at, at + 200));
      for (let at = 0; at < users.length; at += 25)
        await Promise.all(
          users.slice(at, at + 25).flatMap((user) =>
            ['laptop', 'phone'].map((device) =>
              service.subscribe(user.id, {
                name: device,
                locale: 'vi-VN',
                subscription: subscription(
                  `${prefix}${user.id}-${device}-${randomUUID()}`,
                ),
              }),
            ),
          ),
        );
      return users.map((user) => user.id);
    };

    const notices = (userIds: string[], run: string): Notice[] =>
      userIds.map((userId) => ({
        key: `push-perf:${run}:${userId}`,
        kind: 'assigned',
        userId,
        path: '/inbox',
        variables: {
          type: 'Phiếu đề nghị',
          number: 'PDN-2026-00042',
          submitter: 'Nguyễn Văn A',
        },
      }));

    /** Delivery counts by channel and status for the notices of one run. */
    const deliveries = async (run: string) => {
      const rows = await knex('notification_deliveries')
        .select('channel_name', 'status')
        .count({ count: '*' })
        .whereIn(
          'notification_id',
          knex('notification_dispatches')
            .select('id')
            .where('idempotency_key', 'like', `push-perf:${run}:%`),
        )
        .groupBy('channel_name', 'status');
      const result: Record<string, Record<string, number>> = {};
      for (const row of rows as {
        channel_name: string;
        status: string;
        count: number | string;
      }[])
        (result[row.channel_name] ??= {})[row.status] = Number(row.count);
      return result;
    };
    const open = (counts: Record<string, number> | undefined) =>
      Object.entries(counts ?? {})
        .filter(([status]) => !SETTLED.has(status))
        .reduce((sum, [, count]) => sum + count, 0);

    /** One notice per person; returns the timings once every Inbox item and push has settled. */
    const send = async (userIds: string[], run: string, timeoutMs: number) => {
      await push.configure(RTT_MS);
      const began = performance.now();
      const delivered = await notifier.deliver(notices(userIds, run));
      const queuedMs = performance.now() - began;
      expect(delivered).toHaveLength(userIds.length);
      let inboxMs: number | undefined;
      let pushMs: number | undefined;
      let counts: Record<string, Record<string, number>> = {};
      while (inboxMs === undefined || pushMs === undefined) {
        if (performance.now() - began > timeoutMs)
          throw new Error(
            `Not settled after ${timeoutMs} ms: ${JSON.stringify(counts)}`,
          );
        await new Promise((resolve) => setTimeout(resolve, 100));
        counts = await deliveries(run);
        const at = performance.now() - began;
        if (inboxMs === undefined && counts.inbox && !open(counts.inbox))
          inboxMs = at;
        if (pushMs === undefined && counts.webPush && !open(counts.webPush))
          pushMs = at;
      }
      return { queuedMs, inboxMs, pushMs, counts };
    };

    const timeoutFor = (devices: number) =>
      Math.max(120_000, devices * (RTT_MS * 3 + 40) * 2);

    // Warm-up: first translations, prepared statements and TLS session, not counted.
    await send(await seed('warm', 2), 'warm', 60_000);

    for (const size of SIZES) {
      const userIds = await seed(`n${size}`, size / 2);
      // Timed pass: nothing else running in this process.
      gc();
      const loop = monitorEventLoopDelay({ resolution: 5 });
      loop.enable();
      // `PUSH_PERF_PROFILE=<file>`: a CPU profile of the first size's timed pass (it slows that pass down).
      const profile =
        process.env.PUSH_PERF_PROFILE && size === SIZES[0]
          ? new Session()
          : undefined;
      if (profile) {
        profile.connect();
        await profile.post('Profiler.enable');
        await profile.post('Profiler.start');
      }
      const cpu = process.cpuUsage();
      const queriesBefore = queries;
      const timed = await send(userIds, `timed-${size}`, timeoutFor(size));
      const cpuUsed = process.cpuUsage(cpu);
      const queriesUsed = queries - queriesBefore;
      if (profile) {
        const { profile: data } = await profile.post('Profiler.stop');
        writeFileSync(process.env.PUSH_PERF_PROFILE!, JSON.stringify(data));
        profile.disconnect();
      }
      loop.disable();
      const stats = await push.stats();
      expect(stats.malformed).toBe(0);
      expect(stats.statuses['201']).toBe(size);
      expect(timed.counts.webPush).toEqual({ accepted: size });
      expect(timed.counts.inbox).toEqual({ accepted: size / 2 });

      // Memory pass: the same devices, new notices, a forced collection every 250 ms.
      let memory: Record<string, number> | undefined;
      if (MEMORY) {
        gc();
        const start = process.memoryUsage();
        let peakHeld = heldOf(start);
        let peakRss = start.rss;
        const sampler = setInterval(() => {
          gc();
          const usage = process.memoryUsage();
          peakHeld = Math.max(peakHeld, heldOf(usage));
          peakRss = Math.max(peakRss, usage.rss);
        }, 250);
        try {
          await send(userIds, `memory-${size}`, timeoutFor(size));
        } finally {
          clearInterval(sampler);
        }
        gc();
        memory = {
          peakHeldMb: round((peakHeld - heldOf(start)) / MB),
          peakRssMb: round((peakRss - start.rss) / MB),
          retainedMb: round(
            (heldOf(process.memoryUsage()) - heldOf(start)) / MB,
          ),
        };
      }
      const result = {
        devices: size,
        people: size / 2,
        queuedMs: Math.round(timed.queuedMs),
        inboxSettledMs: Math.round(timed.inboxMs!),
        pushSettledMs: Math.round(timed.pushMs!),
        pushesPerSecond: round(size / (timed.pushMs! / 1000)),
        cpuMs: Math.round((cpuUsed.user + cpuUsed.system) / 1000),
        /** Statements per device, Inbox items and the test's own progress polls included. */
        queriesPerDevice: round(queriesUsed / size),
        loopMaxMs: round(loop.max / 1e6),
        loopP99Ms: round(loop.percentile(99) / 1e6),
        pushMaxInFlight: stats.maxInFlight,
        pushConnections: stats.connections,
        ...memory,
      };
      numbers[`devices${size}`] = result;
      console.log(JSON.stringify(result));
    }

    // Expired and refused devices: 3 people per kind, two devices each.
    const kinds = ['gone-', 'missing-', 'busy-', 'down-'] as const;
    const people: Record<string, string[]> = {};
    for (const kind of kinds)
      people[kind] = await seed(`e-${kind.slice(0, -1)}`, 3, kind);
    await push.configure(0);
    const errorsBegan = performance.now();
    await notifier.deliver(notices(Object.values(people).flat(), 'errors'));
    let counts: Record<string, Record<string, number>> = {};
    // Settled: with the application's retry (three attempts, Retry-After or 15 s apart) about 30 s.
    while (performance.now() - errorsBegan < 60_000) {
      await new Promise((resolve) => setTimeout(resolve, 250));
      counts = await deliveries('errors');
      if (counts.webPush && !open(counts.webPush)) break;
    }
    const stats = await push.stats();
    const hitsOf = (kind: string) =>
      Object.entries(stats.hits)
        .filter(([url]) => url.startsWith(`/fcm/send/${kind}`))
        .map(([, times]) => times);
    const remaining = async (kind: string) =>
      (
        await Promise.all(
          people[kind]!.map((userId) => service.subscriptions.forUser(userId)),
        )
      ).flat().length;
    const attempts = (kind: string) =>
      hitsOf(kind).map((times) => times.length);
    const gaps = (kind: string) =>
      hitsOf(kind).flatMap((times) =>
        times.slice(1).map((time, index) => time - times[index]!),
      );
    const errors = {
      deliveries: counts.webPush,
      goneDevicesLeft: await remaining('gone-'),
      missingDevicesLeft: await remaining('missing-'),
      busyDevicesLeft: await remaining('busy-'),
      downDevicesLeft: await remaining('down-'),
      busyAttempts: attempts('busy-'),
      busyGapsMs: gaps('busy-'),
      downAttempts: attempts('down-'),
      downGapsMs: gaps('down-'),
    };
    numbers.errors = errors;
    console.log(JSON.stringify(errors));
    // 404 and 410: the device is gone for good and removed; 429 and 503 leave the device in place.
    expect(errors.goneDevicesLeft).toBe(0);
    expect(errors.missingDevicesLeft).toBe(0);
    expect(errors.busyDevicesLeft).toBe(6);
    expect(errors.downDevicesLeft).toBe(6);

    if (process.env.PUSH_PERF_SQL)
      numbers.statements = [...shapes].sort((a, b) => b[1] - a[1]).slice(0, 40);
    if (process.env.PUSH_PERF_OUT)
      writeFileSync(
        process.env.PUSH_PERF_OUT,
        `${JSON.stringify(numbers, null, 2)}\n`,
      );

    if (BUDGETS) {
      // 429 is tried three times in all, waiting the service's Retry-After (1 s); 503 the 15 s retry interval.
      expect(errors.deliveries).toEqual({ failed: 24 });
      expect(errors.busyAttempts).toEqual([3, 3, 3, 3, 3, 3]);
      for (const gap of errors.busyGapsMs)
        expect(gap).toBeGreaterThanOrEqual(900);
      expect(errors.downAttempts).toEqual([3, 3, 3, 3, 3, 3]);
      for (const gap of errors.downGapsMs)
        expect(gap).toBeGreaterThanOrEqual(14_000);
      for (const size of SIZES) {
        const result = numbers[`devices${size}`] as Record<string, number>;
        // Never more requests at once than the notification jobs' concurrency, and connections are kept alive and
        // reused (an idle one closes after 5 s, so a long run opens a few).
        expect(result.pushMaxInFlight).toBeLessThanOrEqual(CONCURRENCY);
        expect(result.pushConnections).toBeLessThanOrEqual(
          Math.max(CONCURRENCY, size / 100),
        );
        // With a distant push service the sends overlap.
        if (RTT_MS > 0) expect(result.pushMaxInFlight).toBeGreaterThan(1);
        // Encrypting one message never stalls the loop for long. Not on SQLite: its driver is synchronous, so queueing
        // a batch holds the loop for the whole batch (development only).
        if (numbers.dialect === 'postgres')
          expect(result.loopMaxMs).toBeLessThan(250);
        if (result.peakHeldMb !== undefined)
          expect(result.peakHeldMb).toBeLessThan(150);
      }
    }
  } finally {
    push.close();
    rmSync(scratch, { recursive: true, force: true });
  }
});
