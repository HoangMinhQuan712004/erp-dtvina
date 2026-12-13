import { readFile, statfs } from 'node:fs/promises';

import type { JobsRedisInspector } from '@erp2/app-plugin-jobs-redis/server';
import type { DatabaseConnection } from '@nocobase/db';

import { DOWN_RUNS_TO_ALERT } from './service.js';
import type { DatabaseFacts } from './metrics.js';

/**
 * The numbers beside the rows of Tình trạng hệ thống (docs/design/vong-3-day-dan.md, bản phác v3): what each row says now
 * (mails sent, connections, jobs done), who is told when something breaks and when they were last told, and which build
 * is running. Everything here only reads, and each part that cannot be read is left out, never made up.
 */

export const CHECK_EVERY_MINUTES = 10;

export interface Overview {
  readonly figures: {
    readonly emailSent?: number;
    readonly emailFailed?: number;
    readonly dbSizeMb?: number;
    readonly dbConnectionsUsed?: number;
    readonly dbConnectionsMax?: number;
    readonly jobsDone?: number;
    readonly jobsFailed?: number;
    /** Memory in use and in all, in bytes (`/proc/meminfo`: what no program can take, not merely free). */
    readonly ramUsedBytes?: number;
    readonly ramTotalBytes?: number;
    /** Room left for new files and the size of the disk they are stored on, in bytes. */
    readonly diskFreeBytes?: number;
    readonly diskTotalBytes?: number;
  };
  readonly alerts: {
    readonly recipients: readonly { id: string; name: string }[];
    readonly lastAlertAt: string | null;
    readonly afterRuns: number;
  };
  readonly server: {
    readonly version: string;
    readonly uptimeSeconds: number;
    /** Processes that work on the background jobs; absent when jobs run inside the one process. */
    readonly processes?: number;
    readonly checkEveryMinutes: number;
  };
}

export interface OverviewDependencies {
  readonly connection: () => DatabaseConnection;
  readonly inspector: () => JobsRedisInspector | undefined;
  readonly database: () => Promise<DatabaseFacts>;
  readonly countMail: (status: 'accepted' | 'failed') => Promise<number>;
  readonly jobsFailed: () => Promise<number | undefined>;
  readonly recipients: () => Promise<readonly { id: string }[]>;
  /** Where the files are stored: the disk whose free room the row tells. */
  readonly storagePath?: () => string;
}

const asNumber = async (
  read: () => Promise<number | undefined>,
): Promise<number | undefined> => {
  try {
    return await read();
  } catch {
    return undefined;
  }
};

let versionRead: Promise<string> | undefined;
/** `APP_VERSION` of the image when it has one, else the version of this package. */
function appVersion(): Promise<string> {
  versionRead ??= (async () => {
    if (process.env.APP_VERSION) return process.env.APP_VERSION;
    try {
      const text = await readFile(`${process.cwd()}/package.json`, 'utf8');
      return (JSON.parse(text) as { version?: string }).version ?? '';
    } catch {
      return '';
    }
  })();
  return versionRead;
}

/** Jobs done in the last 24 hours (the hourly counter of the jobs plugin) and the processes working on them. */
async function doneAndProcesses(
  inspector: JobsRedisInspector | undefined,
): Promise<{ done: number; processes: number } | undefined> {
  if (!inspector) return undefined;
  try {
    let done = 0;
    const processes = new Set<string>();
    for (const backend of inspector.listBackends().backends) {
      const status = await inspector.getBackend(backend.name);
      done += status.doneByHour.reduce((sum, hour) => sum + hour.count, 0);
      for (const queue of status.queues)
        for (const worker of queue.workers)
          processes.add(worker.process || worker.address);
    }
    return { done, processes: processes.size };
  } catch {
    return undefined;
  }
}

/** Memory from `/proc/meminfo` (kB to bytes); absent where there is no such file. */
export function parseMemoryBytes(
  text: string,
): { used: number; total: number } | undefined {
  const field = (name: string): number | undefined => {
    const match = new RegExp(`^${name}:\\s+(\\d+)`, 'mu').exec(text);
    return match ? Number(match[1]) * 1024 : undefined;
  };
  const total = field('MemTotal');
  const available = field('MemAvailable');
  if (!total || available === undefined) return undefined;
  return { used: Math.max(0, total - available), total };
}

async function machineFigures(
  storagePath: string | undefined,
): Promise<Partial<Overview['figures']>> {
  const out: { -readonly [K in keyof Overview['figures']]?: number } = {};
  try {
    const memory = parseMemoryBytes(await readFile('/proc/meminfo', 'utf8'));
    if (memory) {
      out.ramUsedBytes = memory.used;
      out.ramTotalBytes = memory.total;
    }
  } catch {
    // No such file here (not Linux): the row simply has no sum.
  }
  try {
    const stats = await statfs(storagePath ?? process.cwd());
    out.diskFreeBytes = stats.bavail * stats.bsize;
    out.diskTotalBytes = stats.blocks * stats.bsize;
  } catch {
    // The disk could not be read: no sum, never a made up one.
  }
  return out;
}

async function lastAlert(
  connection: DatabaseConnection,
): Promise<string | null> {
  try {
    const rows = await connection.query
      .selectFrom('systemStatusChecks')
      .select(['lastAlertedAt'])
      .where('lastAlertedAt', 'is not', null)
      .execute<{ lastAlertedAt: unknown }>();
    let latest = 0;
    for (const row of rows)
      latest = Math.max(
        latest,
        new Date(row.lastAlertedAt as string).getTime(),
      );
    return latest ? new Date(latest).toISOString() : null;
  } catch {
    return null;
  }
}

async function namesOf(
  connection: DatabaseConnection,
  ids: readonly string[],
): Promise<{ id: string; name: string }[]> {
  if (!ids.length) return [];
  const rows = await connection.query
    .selectFrom('user')
    .select(['id', 'name'])
    .where('id', 'in', [...ids])
    .execute<{ id: string; name: string }>();
  return rows.map((row) => ({ id: row.id, name: row.name }));
}

export async function readOverview(
  deps: OverviewDependencies,
): Promise<Overview> {
  const inspector = deps.inspector();
  const [
    emailSent,
    emailFailed,
    jobsFailed,
    db,
    done,
    recipients,
    last,
    version,
    machine,
  ] = await Promise.all([
    asNumber(() => deps.countMail('accepted')),
    asNumber(() => deps.countMail('failed')),
    asNumber(() => deps.jobsFailed()),
    deps.database().catch(() => undefined),
    doneAndProcesses(inspector),
    deps.recipients().catch(() => []),
    lastAlert(deps.connection()),
    appVersion(),
    machineFigures(deps.storagePath?.()),
  ]);
  const names = await namesOf(
    deps.connection(),
    recipients.map((r) => r.id),
  );
  return {
    figures: {
      ...(emailSent === undefined ? {} : { emailSent }),
      ...(emailFailed === undefined ? {} : { emailFailed }),
      ...(db ? { dbSizeMb: db.sizeMb } : {}),
      ...(db?.connectionsUsed === undefined
        ? {}
        : { dbConnectionsUsed: db.connectionsUsed }),
      ...(db?.connectionsMax === undefined
        ? {}
        : { dbConnectionsMax: db.connectionsMax }),
      ...(done ? { jobsDone: done.done } : {}),
      ...(jobsFailed === undefined ? {} : { jobsFailed }),
      ...machine,
    },
    alerts: {
      recipients: names,
      lastAlertAt: last,
      afterRuns: DOWN_RUNS_TO_ALERT,
    },
    server: {
      version,
      uptimeSeconds: Math.floor(process.uptime()),
      ...(done?.processes ? { processes: done.processes } : {}),
      checkEveryMinutes: CHECK_EVERY_MINUTES,
    },
  };
}
