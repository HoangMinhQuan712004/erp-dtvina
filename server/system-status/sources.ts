import { randomUUID } from 'node:crypto';
import { statfs } from 'node:fs/promises';

import type { JobsRedisInspector } from '@erp2/app-plugin-jobs-redis/server';
import type { DatabaseConnection } from '@nocobase/db';

import { channelsOf } from '../approval/notify.js';
import {
  aiFinding,
  backupFinding,
  diskFinding,
  emailFinding,
  EMAIL_WINDOW_MS,
  jobsFinding,
  JOB_FAILURE_WINDOW_MS,
  storageFinding,
  type CheckKey,
  type Finding,
  type JobsFacts,
} from './checks.js';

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

/** Whether an email channel exists and the mail service it names is filled in. */
export function emailConfigured(
  notification: unknown,
  mailers: unknown,
): boolean {
  const config = notification as Parameters<typeof channelsOf>[0];
  const name = channelsOf(config).email;
  if (!name) return false;
  const channel = config?.channels?.[name] as Section;
  const type = channel?.type ?? channel?.provider;
  // The old inline channels carry their own server settings.
  if (type !== 'email') return true;
  const services = mailers as Section;
  const mailer = channel?.mailer ?? services?.default;
  if (typeof mailer !== 'string') return false;
  const service = services?.[mailer] as Section;
  return Boolean(service?.provider ?? service?.host ?? service?.apiKey);
}

export function createChecks(
  deps: SourceDependencies,
): Record<CheckKey, Check> {
  const now = () => deps.now?.() ?? new Date();

  async function countDeliveries(status: string): Promise<number> {
    const row = await deps
      .connection()
      .query.selectFrom(DELIVERIES)
      .select((eb) => [eb.fn.countAll().as('count')])
      .where('channelType', 'in', EMAIL_TYPES)
      .where('status', '=', status)
      .where('createdAt', '>=', new Date(now().getTime() - EMAIL_WINDOW_MS))
      .executeTakeFirst<{ count: unknown }>();
    return Number(row?.count ?? 0);
  }

  async function jobsFacts(): Promise<JobsFacts> {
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
    const since = now().getTime() - JOB_FAILURE_WINDOW_MS;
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
  };
}
