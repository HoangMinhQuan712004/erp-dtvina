import { randomUUID } from 'node:crypto';
import { statfs } from 'node:fs/promises';

import type { JobsRedisInspector } from '@erp2/app-plugin-jobs-redis/server';
import type { DatabaseConnection } from '@nocobase/db';

import { channelsOf } from '../approval/notify.js';
import {
  aiFinding,
  backupFinding,
  cpuFinding,
  CPU_WINDOW_MS,
  databaseFinding,
  diskFinding,
  emailFinding,
  EMAIL_WINDOW_MS,
  ERRORS_DOWN_WINDOW_MS,
  ERRORS_WINDOW_MS,
  errorsFinding,
  jobsFinding,
  JOB_FAILURE_WINDOW_MS,
  ramFinding,
  RAM_WINDOW_MS,
  storageFinding,
  uptimeFinding,
  UPTIME_SLOW_WINDOW_MS,
  type CheckKey,
  type Finding,
  type JobsFacts,
} from './checks.js';
import type { ErrorCounter } from './error-counter.js';
import {
  kumaConfigured,
  type DatabaseFacts,
  type KumaConfig,
} from './metrics.js';
import { SLOT_MS, slotOf, type SeriesKey } from './series.js';

/** Reads the facts of each check from the running application. Everything here only reads, except the storage probe. */

export const BACKUP_TABLE = 'systemBackupRuns';
const DELIVERIES = 'notificationDeliveries';
const RUNNERS = 'agRunners';
const EMAIL_TYPES = ['email', 'smtp', 'resend'];
/** Failed jobs read per queue to count those of the last 24 hours; newest first, so more than this shows as this. */
const FAILED_PAGE = 100;

export interface ProbeDisk {
  put(key: string, content: string): Promise<unknown>;
  get(key: string): Promise<string>;
  delete(key: string): Promise<unknown>;
}

/** What the rows of bản 2 read: the numbers of the machine, the rows the five minute job wrote, and the error counter. */
export interface MetricDependencies {
  /** The numbers of one series in [since, now], oldest first. */
  readonly recent: (
    series: SeriesKey,
    since: number,
    now: number,
  ) => Promise<number[]>;
  readonly memory: () => Promise<number | undefined>;
  readonly cpu: () => Promise<number | undefined>;
  readonly database: () => Promise<DatabaseFacts>;
  readonly errors: ErrorCounter;
  /** The `uptimeKuma` configuration section. */
  readonly kuma: () => KumaConfig | undefined;
}

export interface SourceDependencies {
  readonly connection: () => DatabaseConnection;
  /** The `notification` and `mailers` configuration sections. */
  readonly notification: () => unknown;
  readonly mailers: () => unknown;
  /** The `jobs` configuration section. */
  readonly jobs: () => unknown;
  readonly inspector: () => JobsRedisInspector | undefined;
  /** The disk new attachments are stored on. */
  readonly disk: () => ProbeDisk;
  /** The application's storage directory. */
  readonly storagePath: () => string;
  /** Absent in the tests of the older checks; the rows of bản 2 then cannot answer. */
  readonly metrics?: MetricDependencies;
  readonly now?: () => Date;
}

/** One check: reads its facts and judges them. */
export type Check = () => Promise<Finding>;

const dateOf = (value: unknown): Date | null => {
  if (value instanceof Date) return value;
  if (typeof value !== 'string' && typeof value !== 'number') return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
};
const truthy = (value: unknown): boolean =>
  value === true || value === 1 || value === '1' || value === 't';

type Section = Readonly<Record<string, unknown>> | undefined;
const fieldOf = (value: unknown, key: string): unknown =>
  (value as Section)?.[key];

/** Whether an email channel exists and the mail service it names is filled in. */
export function emailConfigured(
  notification: unknown,
  mailers: unknown,
): boolean {
  const config = notification as Parameters<typeof channelsOf>[0];
  const name = channelsOf(config).email;
  if (!name) return false;
  const channel = config?.channels?.[name];
  const type = channel?.type ?? channel?.provider;
  // The old inline channels carry their own server settings.
  if (type !== 'email') return true;
  const services = mailers as Section;
  const mailer = fieldOf(channel, 'mailer') ?? services?.default;
  if (typeof mailer !== 'string') return false;
  const service = services?.[mailer] as Section;
  return Boolean(service?.provider ?? service?.host ?? service?.apiKey);
}

/** Counts that look back a stretch of time: shared by the checks (24 hours) and the five minute job (one slot). */
export function createReaders(deps: SourceDependencies) {
  const now = () => deps.now?.() ?? new Date();

  async function countDeliveries(
    status: string,
    windowMs = EMAIL_WINDOW_MS,
  ): Promise<number> {
    const row = await deps
      .connection()
      .query.selectFrom(DELIVERIES)
      .select((eb) => [eb.fn.countAll().as('count')])
      .where('channelType', 'in', EMAIL_TYPES)
      .where('status', '=', status)
      .where('createdAt', '>=', new Date(now().getTime() - windowMs))
      .executeTakeFirst<{ count: unknown }>();
    return Number(row?.count ?? 0);
  }

  async function jobsFacts(
    windowMs = JOB_FAILURE_WINDOW_MS,
  ): Promise<JobsFacts> {
    const jobs = deps.jobs() as
      | {
          default?: string;
          backends?: Record<string, { adapter?: string } | undefined>;
        }
      | undefined;
    const inspector = deps.inspector();
    const backends = inspector?.listBackends().backends ?? [];
    if (!backends.length) {
      const adapter = jobs?.default
        ? jobs.backends?.[jobs.default]?.adapter
        : undefined;
      return adapter && adapter !== 'memory'
        ? { mode: 'unknown' }
        : { mode: 'inProcess' };
    }
    const since = now().getTime() - windowMs;
    const processes = new Set<string>();
    let idle = false;
    let failed = 0;
    for (const backend of backends) {
      let status;
      try {
        status = await inspector!.getBackend(backend.name);
      } catch {
        return { mode: 'unreachable' };
      }
      let workers = 0;
      for (const queue of status.queues) {
        workers += queue.workers.length;
        for (const worker of queue.workers)
          processes.add(worker.process || worker.address);
        if (!queue.counts.failed) continue;
        const page = await inspector!.listFailedJobs(backend.name, queue.name, {
          offset: 0,
          limit: FAILED_PAGE,
        });
        failed += page.items.filter(
          (job) =>
            new Date(job.finishedAt ?? job.enqueuedAt).getTime() >= since,
        ).length;
      }
      if (status.queues.length && !workers) idle = true;
    }
    return { mode: 'redis', idle, processes: processes.size, failed };
  }

  return { now, countDeliveries, jobsFacts };
}

export function createChecks(
  deps: SourceDependencies,
): Record<CheckKey, Check> {
  const { now, countDeliveries, jobsFacts } = createReaders(deps);

  function metrics() {
    if (!deps.metrics) throw new Error('metrics are not wired');
    return deps.metrics;
  }

  return {
    async backup() {
      const row = await deps
        .connection()
        .query.selectFrom(BACKUP_TABLE)
        .select(['finishedAt', 'ok', 'sizeBytes', 'offsite'])
        .where('id', '=', 'latest')
        .executeTakeFirst<Record<string, unknown>>();
      const finishedAt = dateOf(row?.finishedAt);
      return backupFinding(
        row && finishedAt
          ? {
              finishedAt,
              ok: truthy(row.ok),
              sizeBytes:
                row.sizeBytes === null ? null : Number(row.sizeBytes ?? 0),
              offsite: truthy(row.offsite),
            }
          : undefined,
        now(),
      );
    },

    async email() {
      const configured = emailConfigured(deps.notification(), deps.mailers());
      if (!configured) return emailFinding({ configured, sent: 0, failed: 0 });
      const [sent, failed] = await Promise.all([
        countDeliveries('accepted'),
        countDeliveries('failed'),
      ]);
      return emailFinding({ configured, sent, failed });
    },

    async jobs() {
      return jobsFinding(await jobsFacts());
    },

    async storage() {
      const disk = deps.disk();
      const key = `system-status/probe-${randomUUID()}.txt`;
      await disk.put(key, key);
      try {
        return storageFinding((await disk.get(key)) === key);
      } finally {
        await disk.delete(key);
      }
    },

    async ai() {
      const rows = await deps
        .connection()
        .query.selectFrom(RUNNERS)
        .select(['lastSeenAt'])
        .where('status', '!=', 'revoked')
        .execute<{ lastSeenAt: unknown }>();
      return aiFinding(
        { lastSeen: rows.map((row) => dateOf(row.lastSeenAt)) },
        now(),
      );
    },

    async disk() {
      const stats = await statfs(deps.storagePath());
      return diskFinding({
        freeBytes: stats.bavail * stats.bsize,
        totalBytes: stats.blocks * stats.bsize,
      });
    },

    async ram() {
      const { memory, recent } = metrics();
      const percent = await memory();
      if (percent === undefined) throw new Error('no memory reading');
      const at = now().getTime();
      return ramFinding(percent, await recent('ram', at - RAM_WINDOW_MS, at));
    },

    async cpu() {
      const { cpu, recent } = metrics();
      const percent = await cpu();
      if (percent === undefined) throw new Error('no processor reading');
      const at = now().getTime();
      return cpuFinding(percent, await recent('cpu', at - CPU_WINDOW_MS, at));
    },

    async database() {
      const { database } = metrics();
      try {
        const facts = await database();
        return databaseFinding({
          reachable: true,
          sizeMb: facts.sizeMb,
          ...(facts.connectionsPercent !== undefined
            ? { connectionsPercent: facts.connectionsPercent }
            : {}),
        });
      } catch {
        return databaseFinding({ reachable: false });
      }
    },

    async errors() {
      const { errors, recent } = metrics();
      const at = now().getTime();
      const [last, merged, partial] = await Promise.all([
        errors.count(at - ERRORS_DOWN_WINDOW_MS, at + 1),
        recent('errors', at - ERRORS_WINDOW_MS, at),
        errors.count(slotOf(at), at + 1),
      ]);
      return errorsFinding({
        recent: last,
        // The slot just ended may not be written yet: what was counted in the last ten minutes is part of the day.
        day: Math.max(merged.reduce((sum, v) => sum + v, 0) + partial, last),
      });
    },

    async uptime() {
      const { kuma, recent } = metrics();
      const configured = kumaConfigured(kuma());
      if (!configured) return uptimeFinding({ configured, recentMs: [] });
      const at = now().getTime();
      const since = at - UPTIME_SLOW_WINDOW_MS;
      const [up, ms] = await Promise.all([
        // The latest reading must be recent: two missed slots mean Kuma itself could not be read.
        recent('uptime', at - 3 * SLOT_MS, at),
        recent('uptimeMs', since, at),
      ]);
      const last = up.at(-1);
      return uptimeFinding({
        configured,
        ...(last !== undefined ? { up: last > 0 } : {}),
        recentMs: ms,
      });
    },
  };
}
