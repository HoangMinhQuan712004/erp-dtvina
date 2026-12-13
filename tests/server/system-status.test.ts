// @vitest-environment node
import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import path from 'node:path';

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
import { describe, expect, it, vi } from 'vitest';

import { noticeOutboxToken } from '../../server/approval/outbox.js';
import { createStandaloneServer } from '../../server/standalone.js';
import {
  aiFinding,
  backupFinding,
  CHECK_KEYS,
  diskFinding,
  emailFinding,
  jobsFinding,
  storageFinding,
  type CheckKey,
  type Level,
} from '../../server/system-status/checks.js';
import {
  nextState,
  SystemStatusService,
  systemStatusServiceToken,
  type Alert,
  type CheckState,
} from '../../server/system-status/service.js';
import {
  createChecks,
  emailConfigured,
  type Check,
  type SourceDependencies,
} from '../../server/system-status/sources.js';

/** Tình trạng hệ thống (docs/design/cai-dat-gon.md, mục 5). */
vi.setConfig({ testTimeout: 120_000 });

const NOW = new Date('2026-12-12T08:00:00Z');
const ago = (minutes: number) => new Date(NOW.getTime() - minutes * 60_000);
const HOURS = 60;

describe('the level of each check', () => {
  it('backup: good within 36 hours, a look when not copied away, broken when old or failed', () => {
    const run = { finishedAt: ago(5 * HOURS), ok: true, sizeBytes: 1 };
    expect(backupFinding({ ...run, offsite: true }, NOW)).toMatchObject({
      level: 'ok',
      code: 'ok',
    });
    expect(backupFinding({ ...run, offsite: false }, NOW)).toMatchObject({
      level: 'warn',
      code: 'noOffsite',
    });
    expect(
      backupFinding(
        { ...run, offsite: true, finishedAt: ago(37 * HOURS) },
        NOW,
      ),
    ).toMatchObject({ level: 'down', code: 'stale' });
    expect(
      backupFinding({ ...run, ok: false, offsite: false }, NOW),
    ).toMatchObject({ level: 'down', code: 'failed' });
    expect(backupFinding(undefined, NOW)).toEqual({
      level: 'warn',
      code: 'untracked',
    });
  });

  it('email: broken only when at least three messages all failed', () => {
    const configured = true;
    expect(emailFinding({ configured, sent: 4, failed: 0 }).level).toBe('ok');
    expect(
      emailFinding({ configured: false, sent: 0, failed: 0 }),
    ).toMatchObject({ level: 'warn', code: 'notConfigured' });
    expect(emailFinding({ configured, sent: 9, failed: 5 })).toMatchObject({
      level: 'warn',
      code: 'someFailed',
    });
    expect(emailFinding({ configured, sent: 0, failed: 2 }).level).toBe('warn');
    expect(emailFinding({ configured, sent: 0, failed: 3 })).toMatchObject({
      level: 'down',
      code: 'allFailed',
      params: { count: 3 },
    });
  });

  it('background work: broken without Redis or a worker', () => {
    const redis = {
      mode: 'redis',
      idle: false,
      processes: 1,
      failed: 0,
    } as const;
    expect(jobsFinding(redis).level).toBe('ok');
    expect(jobsFinding({ mode: 'inProcess' }).level).toBe('ok');
    expect(jobsFinding({ ...redis, failed: 2 })).toMatchObject({
      level: 'warn',
      code: 'failed',
    });
    expect(jobsFinding({ ...redis, idle: true })).toMatchObject({
      level: 'down',
      code: 'noWorker',
    });
    expect(jobsFinding({ mode: 'unreachable' })).toMatchObject({
      level: 'down',
      code: 'unreachable',
    });
    expect(jobsFinding({ mode: 'unknown' }).level).toBe('warn');
  });

  it('file storage', () => {
    expect(storageFinding(true).level).toBe('ok');
    expect(storageFinding(false).level).toBe('down');
  });

  it('AI: broken once every runner has been silent for over ten minutes', () => {
    expect(aiFinding({ lastSeen: [ago(1), ago(900)] }, NOW)).toMatchObject({
      level: 'ok',
      params: { count: 1 },
    });
    expect(aiFinding({ lastSeen: [ago(9)] }, NOW).level).toBe('ok');
    expect(aiFinding({ lastSeen: [] }, NOW)).toMatchObject({
      level: 'warn',
      code: 'none',
    });
    expect(aiFinding({ lastSeen: [null] }, NOW).level).toBe('warn');
    expect(aiFinding({ lastSeen: [ago(11), ago(60)] }, NOW)).toEqual({
      level: 'down',
      code: 'offline',
      params: { at: ago(11).toISOString() },
    });
  });

  it('disk: over 15% free is good, under 5% is broken', () => {
    const of = (free: number) =>
      diskFinding({ freeBytes: free, totalBytes: 100 }).level;
    expect([of(40), of(16), of(15), of(5), of(4.9), of(0)]).toEqual([
      'ok',
      'ok',
      'warn',
      'warn',
      'down',
      'down',
    ]);
  });

  it('knows whether email is set up', () => {
    const notification = {
      channels: { systemEmail: { type: 'email', mailer: 'system' } },
    };
    expect(emailConfigured(notification, {})).toBe(false);
    expect(
      emailConfigured(notification, {
        system: { provider: 'smtp', host: 'mail.test' },
      }),
    ).toBe(true);
    expect(emailConfigured({ channels: {} }, {})).toBe(false);
  });
});

describe('reading the facts', () => {
  const base = (over: Partial<SourceDependencies>): SourceDependencies => ({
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
    now: () => NOW,
    ...over,
  });
  const inspector = (
    queue: { workers: number; failedAt?: Date } | 'down',
  ): SourceDependencies['inspector'] => {
    const fake = {
      listBackends: () => ({ selected: true, backends: [{ name: 'redis' }] }),
      getBackend: async () => {
        if (queue === 'down') throw new Error('redis://:secret@10.0.0.9');
        return {
          queues: [
            {
              name: 'q',
              counts: { failed: queue.failedAt ? 1 : 0 },
              workers: Array.from({ length: queue.workers }, (_, i) => ({
                process: `host:${i}`,
                address: '',
              })),
            },
          ],
        };
      },
      listFailedJobs: async () => ({
        total: 1,
        items: [
          {
            finishedAt: (queue as { failedAt: Date }).failedAt.toISOString(),
          },
        ],
      }),
    };
    return () => fake as never;
  };

  it('counts only the jobs that failed in the last 24 hours', async () => {
    const jobs = (value: Parameters<typeof inspector>[0]) =>
      createChecks(base({ inspector: inspector(value) })).jobs();
    expect(await jobs({ workers: 2 })).toMatchObject({ level: 'ok' });
    expect(await jobs({ workers: 1, failedAt: ago(60) })).toMatchObject({
      level: 'warn',
      params: { count: 1 },
    });
    expect(await jobs({ workers: 1, failedAt: ago(30 * HOURS) })).toMatchObject(
      { level: 'ok' },
    );
    expect(await jobs({ workers: 0 })).toMatchObject({ code: 'noWorker' });
    expect(await jobs('down')).toEqual({ level: 'down', code: 'unreachable' });
  });

  it('writes, reads back and removes a probe file', async () => {
    const files = new Map<string, string>();
    const disk = {
      put: async (key: string, value: string) => void files.set(key, value),
      get: async (key: string) => files.get(key)!,
      delete: async (key: string) => void files.delete(key),
    };
    expect(await createChecks(base({ disk: () => disk })).storage()).toEqual({
      level: 'ok',
      code: 'ok',
    });
    expect(files.size).toBe(0);
  });

  it('lets one failing or hanging check leave the others standing, without its message', async () => {
    const good: Check = async () => ({ level: 'ok', code: 'ok' });
    const service = new SystemStatusService({
      database: {} as never,
      announce: async () => undefined,
      timeoutMs: 20,
      checks: {
        backup: good,
        email: async () => {
          throw new Error('password=hunter2');
        },
        jobs: () => new Promise(() => undefined),
        storage: async () => {
          throw new Error('bucket erp-files unreachable');
        },
        ai: good,
        disk: good,
        ram: good,
        cpu: good,
        database: good,
        errors: good,
        uptime: good,
      },
    });
    const status = await service.read();
    expect(status.checks).toHaveLength(CHECK_KEYS.length);
    expect(status).toMatchObject({ level: 'down', problems: 3 });
    // Broken first.
    expect(status.checks.map((c) => [c.key, c.level]).slice(0, 3)).toEqual([
      ['jobs', 'down'],
      ['storage', 'down'],
      ['email', 'warn'],
    ]);
    expect(JSON.stringify(status)).not.toMatch(/hunter2|erp-files/u);
  });

  it('remembers a result for 30 seconds, and runs again when asked', async () => {
    let now = NOW.getTime();
    const run = vi.fn(async () => ({ level: 'ok' as Level, code: 'ok' }));
    const checks = Object.fromEntries(
      CHECK_KEYS.map((key) => [key, run]),
    ) as unknown as Record<CheckKey, Check>;
    const service = new SystemStatusService({
      database: {} as never,
      announce: async () => undefined,
      checks,
      now: () => new Date(now),
    });
    await service.read();
    now += 29_000;
    await service.read();
    expect(run).toHaveBeenCalledTimes(CHECK_KEYS.length);
    await service.read({ refresh: true });
    expect(run).toHaveBeenCalledTimes(2 * CHECK_KEYS.length);
    now += 31_000;
    await service.read();
    expect(run).toHaveBeenCalledTimes(3 * CHECK_KEYS.length);
  });
});

describe('what is told', () => {
  const run = (levels: Level[]) => {
    let state: CheckState | undefined;
    return levels.map((level) => {
      const next = nextState(state, level, NOW);
      state = next.state;
      return next.event ?? '-';
    });
  };
  it('tells a fault on the second run in a row, once, and its end once', () => {
    expect(run(['down', 'down', 'down', 'down', 'ok', 'ok'])).toEqual([
      '-',
      'down',
      '-',
      '-',
      'recovered',
      '-',
    ]);
    // One bad run alone is not told, nor is its end.
    expect(run(['down', 'ok', 'down', 'warn'])).toEqual(['-', '-', '-', '-']);
    // No longer broken but still worth a look is the end of the fault.
    expect(run(['down', 'down', 'warn', 'down', 'down'])).toEqual([
      '-',
      'down',
      'recovered',
      '-',
      'down',
    ]);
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

test('401 without a session, 403 without the background jobs permission, then the six checks', async ({
  app,
  testApp,
}) => {
  const admin = await signIn(testApp, DEFAULT_ADMIN_CREDENTIALS);
  const username = `sys${randomUUID().replaceAll('-', '').slice(0, 6)}`;
  const created = await admin.fetch(
    '/users',
    send({
      name: 'Status',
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
  expect((await testApp.request('/systemStatus')).status).toBe(401);
  expect((await member.fetch('/systemStatus')).status).toBe(403);

  const authz = app.container.resolve(authorizationToken);
  await authz.permissionSets.create({
    key: 'statusReader',
    grants: [
      {
        resource: { type: 'settings', id: 'jobs.backend' },
        actions: [{ action: 'read' }],
      },
    ] as never,
  });
  await authz.permissionSets.assign({
    permissionSet: 'statusReader',
    subject: { type: 'user', id: userId },
  });
  const response = await member.fetch('/systemStatus?refresh=true');
  expect(response.status).toBe(200);
  const { data } = (await response.json()) as {
    data: { checks: { key: string; level: string; code: string }[] };
  };
  const byKey = Object.fromEntries(data.checks.map((c) => [c.key, c]));
  expect(Object.keys(byKey).sort()).toEqual([...CHECK_KEYS].sort());
  // A fresh application: no backup recorded, no runner; jobs and files work.
  expect(byKey.backup).toMatchObject({ level: 'warn', code: 'untracked' });
  expect(byKey.ai).toMatchObject({ level: 'warn', code: 'none' });
  expect(byKey.jobs!.level).toBe('ok');
  expect(byKey.storage!.level).toBe('ok');

  expect(findUndeclaredApiRoutes(testApp.application)).toEqual([]);
  const document = await app.container.resolve(apiDocsToken).getDocument();
  expect(findApiDocumentSchemaProblems(document)).toEqual([]);
});

test('a fault is written to the administrators on the second run, once, and so is its end', async ({
  app,
}) => {
  const connection = app.container.resolve(databaseManagerToken).connection();
  const service = app.container.resolve(systemStatusServiceToken);
  const outbox = app.container.resolve(noticeOutboxToken);
  const backup = async (ok: boolean) => {
    await connection.query
      .deleteFrom('systemBackupRuns')
      .allowAllRows()
      .execute();
    await connection.query
      .insertInto('systemBackupRuns')
      .values({
        id: 'latest',
        finishedAt: new Date(),
        ok,
        sizeBytes: null,
        offsite: ok,
      })
      .execute();
  };
  /** The next run of the job, ten minutes later as far as the rows know. */
  const later = async () => {
    await connection.query
      .updateTable('systemStatusChecks')
      .set({ checkedAt: new Date(Date.now() - 10 * 60_000) })
      .allowAllRows()
      .execute();
    const alerts = await service.tick();
    await outbox.idle();
    return alerts.filter((alert) => alert.check.key === 'backup');
  };
  const notices = async (event: string) =>
    connection.query
      .selectFrom('notificationDispatches')
      .select(['id', 'sourceReferenceId'])
      .where('sourceType', '=', `erp2.systemStatus.${event}`)
      .where('sourceReferenceId', '=', 'backup')
      .execute();

  await backup(false);
  expect(await later()).toHaveLength(0);
  expect(await later()).toMatchObject([{ event: 'down' }]);
  expect(await later()).toHaveLength(0);
  // A run that comes too soon after the last one counts nothing.
  expect(await service.tick()).toHaveLength(0);
  // One notice for the one administrator.
  expect(await notices('down')).toHaveLength(1);

  await backup(true);
  expect(await later()).toMatchObject([{ event: 'recovered' }]);
  expect(await later()).toHaveLength(0);
  expect(await notices('recovered')).toHaveLength(1);
  const row = await connection.query
    .selectFrom('systemStatusChecks')
    .selectAll()
    .where('checkKey', '=', 'backup')
    .executeTakeFirst<{ level: string; alertedAt: unknown }>();
  expect(row).toMatchObject({ level: 'ok', alertedAt: null });
});

test('two processes running the job at once tell a fault once', async ({
  app,
}) => {
  const database = app.container.resolve(databaseManagerToken);
  const told: Alert[] = [];
  let now = Date.now();
  const checks = Object.fromEntries(
    CHECK_KEYS.map((key) => [
      key,
      async () => ({
        level: key === 'disk' ? 'down' : 'ok',
        code: key === 'disk' ? 'full' : 'ok',
      }),
    ]),
  ) as unknown as Record<CheckKey, Check>;
  const one = () =>
    new SystemStatusService({
      database,
      checks,
      now: () => new Date(now),
      announce: async (_tx, alert) => void told.push(alert),
    });
  const [first, second] = [one(), one()];
  await database
    .connection()
    .query.deleteFrom('systemStatusChecks')
    .allowAllRows()
    .execute();
  for (let round = 0; round < 3; round++) {
    await Promise.all([first.tick(), second.tick()]);
    now += 10 * 60_000;
  }
  expect(told.map((alert) => [alert.check.key, alert.event])).toEqual([
    ['disk', 'down'],
  ]);
});

it('the backup script records its result in the table of the migration, and never fails for it', async () => {
  const script = (name: string) =>
    readFile(
      path.resolve(import.meta.dirname, '../../scripts/deploy', name),
      'utf8',
    );
  const library = await script('backup-lib.sh');
  expect(library).toContain(
    'insert into system_backup_runs (id, finished_at, ok, size_bytes, offsite)',
  );
  expect(library).toContain("to_regclass('public.system_backup_runs')");
  const calls = (await script('backup.sh'))
    .split('\n')
    .filter((line) => line.includes('record_backup '));
  expect(calls).toHaveLength(3);
  for (const call of calls) expect(call).toMatch(/\|\| true$/u);
});
