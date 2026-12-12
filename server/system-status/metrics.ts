import { readFile } from 'node:fs/promises';

import type { DatabaseConnection } from '@nocobase/db';
import type { Knex } from 'knex';

/**
 * Where the numbers of RAM, CPU, the database and Uptime Kuma come from (docs/design/tinh-trang-2.md, mục 2 và 4). The
 * parsing is pure and tested on text; reading a file or asking the database is the thin part around it.
 */

/** Share of memory in use, from `/proc/meminfo`: what is not available to a program (MemAvailable), not merely free. */
export function parseMeminfo(text: string): number | undefined {
  const field = (name: string): number | undefined => {
    const match = new RegExp(`^${name}:\\s+(\\d+)`, 'mu').exec(text);
    return match ? Number(match[1]) : undefined;
  };
  const total = field('MemTotal');
  const available = field('MemAvailable');
  if (!total || available === undefined) return undefined;
  return Math.min(100, Math.max(0, (1 - available / total) * 100));
}

export interface CpuTimes {
  readonly idle: number;
  readonly total: number;
}

/** The first line of `/proc/stat`: every kind of time the processors spent, and how much of it was idle (idle + iowait). */
export function parseCpuStat(text: string): CpuTimes | undefined {
  const line = text.split('\n').find((l) => l.startsWith('cpu '));
  if (!line) return undefined;
  const parts = line.trim().split(/\s+/u).slice(1).map(Number);
  if (parts.length < 4 || parts.some((n) => !Number.isFinite(n)))
    return undefined;
  // user nice system idle iowait irq softirq steal: guest time is already inside user and nice.
  const [, , , idle = 0, iowait = 0] = parts;
  const total = parts.slice(0, 8).reduce((sum, n) => sum + n, 0);
  return { idle: idle + iowait, total };
}

/** Share of processor time in use between two readings. */
export function cpuPercent(
  before: CpuTimes,
  after: CpuTimes,
): number | undefined {
  const total = after.total - before.total;
  if (!(total > 0)) return undefined;
  const busy = total - (after.idle - before.idle);
  return Math.min(100, Math.max(0, (busy / total) * 100));
}

export const readMemoryPercent = async (
  file = '/proc/meminfo',
): Promise<number | undefined> => parseMeminfo(await readFile(file, 'utf8'));

/**
 * Processor use since the last time it was asked. A reading too close to the last one (under a second) repeats the
 * answer, so the page and the job asking together do not turn it into noise; the first reading waits a moment to have an
 * interval at all.
 */
export class CpuMeter {
  private last?: { times: CpuTimes; at: number; percent?: number };

  constructor(
    private readonly file = '/proc/stat',
    private readonly clock: () => number = Date.now,
    private readonly pause: (ms: number) => Promise<void> = (ms) =>
      new Promise((resolve) => setTimeout(resolve, ms)),
  ) {}

  private async times(): Promise<CpuTimes | undefined> {
    return parseCpuStat(await readFile(this.file, 'utf8'));
  }

  async read(): Promise<number | undefined> {
    let before = this.last;
    if (!before) {
      const first = await this.times();
      if (!first) return undefined;
      before = { times: first, at: this.clock() };
      this.last = before;
      await this.pause(250);
    }
    if (this.clock() - before.at < 1000 && before.percent !== undefined)
      return before.percent;
    const now = await this.times();
    if (!now) return undefined;
    const percent = cpuPercent(before.times, now);
    this.last = {
      times: now,
      at: this.clock(),
      ...(percent !== undefined ? { percent } : {}),
    };
    return percent;
  }
}

export interface DatabaseFacts {
  readonly sizeMb: number;
  /** Connections in use as a share of the most the server allows; undefined where the database has no such limit. */
  readonly connectionsPercent?: number;
}

/**
 * Size of the database and how full its connections are. PostgreSQL asks `pg_database_size` and `pg_stat_activity`; a
 * SQLite file (development) has a size and no connection limit.
 */
export async function readDatabaseFacts(
  connection: DatabaseConnection,
): Promise<DatabaseFacts> {
  const knex = await connection.client<Knex>();
  if (connection.dialect === 'postgres') {
    const result: unknown = await knex.raw(
      `SELECT pg_database_size(current_database()) AS size,
              (SELECT count(*) FROM pg_stat_activity WHERE datname = current_database()) AS used,
              current_setting('max_connections')::int AS max`,
    );
    const { size, used, max } = (
      result as { rows: { size: string; used: string; max: number }[] }
    ).rows[0];
    return {
      sizeMb: Number(size) / 1024 ** 2,
      ...(Number(max) > 0
        ? { connectionsPercent: (Number(used) / Number(max)) * 100 }
        : {}),
    };
  }
  if (connection.dialect === 'sqlite') {
    const pages = (await knex.raw('PRAGMA page_count')) as unknown as {
      page_count: number;
    }[];
    const size = (await knex.raw('PRAGMA page_size')) as unknown as {
      page_size: number;
    }[];
    return {
      sizeMb:
        (Number(pages[0]?.page_count ?? 0) * Number(size[0]?.page_size ?? 0)) /
        1024 ** 2,
    };
  }
  await knex.raw('SELECT 1');
  return { sizeMb: 0 };
}

export interface KumaConfig {
  readonly url?: string;
  readonly apiKey?: string;
}

export const kumaConfigured = (config: KumaConfig | undefined): boolean =>
  Boolean(config?.url?.trim() && config.apiKey?.trim());

export interface KumaReading {
  /** False when any monitor is down. */
  readonly up: boolean;
  /** Mean answer time of the monitors that answered, in milliseconds. */
  readonly ms?: number;
}

/**
 * Uptime Kuma's `/metrics` is the Prometheus text format. `monitor_status` is 1 up, 0 down, 2 pending (a retry is under
 * way, not yet a fault) and 3 maintenance; `monitor_response_time` is in milliseconds and -1 when the check failed.
 */
export function parseKumaMetrics(text: string): KumaReading | undefined {
  const status: number[] = [];
  const times: number[] = [];
  for (const line of text.split('\n')) {
    const match =
      /^(monitor_status|monitor_response_time)\{[^}]*\}\s+(-?[\d.]+)/u.exec(
        line,
      );
    if (!match) continue;
    const value = Number(match[2]);
    if (!Number.isFinite(value)) continue;
    if (match[1] === 'monitor_status') status.push(value);
    else if (value > 0) times.push(value);
  }
  if (!status.length) return undefined;
  return {
    up: !status.includes(0),
    ...(times.length
      ? { ms: times.reduce((sum, n) => sum + n, 0) / times.length }
      : {}),
  };
}

/** Asks Kuma for its metrics; the API key is the password of a basic login with no user name. Never throws the key. */
export async function readKuma(
  config: KumaConfig,
  options: {
    readonly fetch?: typeof fetch;
    readonly timeoutMs?: number;
  } = {},
): Promise<KumaReading | undefined> {
  if (!kumaConfigured(config)) return undefined;
  const base = config.url!.trim().replace(/\/+$/u, '');
  const response = await (options.fetch ?? fetch)(`${base}/metrics`, {
    headers: {
      authorization: `Basic ${Buffer.from(`:${config.apiKey!.trim()}`).toString('base64')}`,
    },
    signal: AbortSignal.timeout(options.timeoutMs ?? 5000),
  });
  if (!response.ok) throw new Error(`metrics answered ${response.status}`);
  return parseKumaMetrics(await response.text());
}
