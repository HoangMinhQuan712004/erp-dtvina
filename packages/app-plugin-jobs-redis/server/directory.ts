import type { Queue } from 'bullmq';

import type { ResolvedRedisJobsConfig } from '../config/index.js';
import type { ScheduleRunRecord } from './schedule/backend.js';

/**
 * The plugin's own Redis keys, kept beside BullMQ's under the same prefix (the namespace) so a Redis Cluster hash tag
 * such as `{my-app}` keeps them in one slot. The segment contains a space, which a jobs scope can never contain, so
 * it cannot collide with a BullMQ queue's keys (`<prefix>:<queue>:…`).
 *
 * - `<namespace>:erp2 jobs-redis:queues` — hash: queue name → JSON `QueueDirectoryEntry`. BullMQ itself has no list
 *   of queues; every executor that opens a queue announces it here.
 * - `<namespace>:erp2 jobs-redis:last-run:<scope>` — hash: schedule job name → JSON last firing outcome.
 */
const SEGMENT = 'erp2 jobs-redis';

export type QueueKind = 'jobs' | 'schedule';

export interface QueueDirectoryEntry {
  readonly kind: QueueKind;
  readonly scope: string;
  /** When a process last opened the queue, in ms since the epoch. */
  readonly openedAt: number;
}

export interface StoredRunRecord {
  readonly jobId: string;
  readonly outcome: 'completed' | 'failed';
  readonly scheduledAt: number;
  readonly finishedAt: number;
  readonly error?: string;
}

/** How long an hour's done-count lives: a day of hours and a margin. */
export const DONE_COUNT_TTL_SECONDS: number = 25 * 3600;
const HOUR_MS = 3_600_000;

/** Start of the hour (ms since the epoch) that holds `at`. */
export const hourOf = (at: number): number => Math.floor(at / HOUR_MS) * HOUR_MS;

/** `<namespace>:erp2 jobs-redis:done:<hour start>` — integer: jobs and firings finished in that hour, all processes. */
export function doneKey(namespace: string, hourStart: number): string {
  return `${namespace}:${SEGMENT}:done:${hourStart}`;
}

/** `<namespace>:erp2 jobs-redis:done-queue:<hour start>` — hash: queue name to the jobs finished in that hour. */
export function doneQueueKey(namespace: string, hourStart: number): string {
  return `${namespace}:${SEGMENT}:done-queue:${hourStart}`;
}

/**
 * Counts one finished job in the current hour. INCR is atomic across processes; the expiry is set on every call so a
 * counter always ends 25 hours after its last write. Never throws: a counter must not fail a job.
 */
export async function countDone(
  config: ResolvedRedisJobsConfig,
  queue: unknown,
  now: number = Date.now(),
): Promise<void> {
  try {
    const client = await clientOf(queue);
    const key = doneKey(config.namespace, hourOf(now));
    await client.incr(key);
    await client.expire(key, DONE_COUNT_TTL_SECONDS);
  } catch {
    // The chart then misses one job; the job itself is unaffected.
  }
  // The same count per queue (a hash per hour), for the table of queues; its own try, so a failure of one leaves the other.
  try {
    const name = (queue as { name?: unknown }).name;
    if (typeof name !== 'string' || !name) return;
    const client = await clientOf(queue);
    const key = doneQueueKey(config.namespace, hourOf(now));
    await client.hincrby(key, name, 1);
    await client.expire(key, DONE_COUNT_TTL_SECONDS);
  } catch {
    // The table then misses one job.
  }
}

/** The commands this module sends; an ioredis client satisfies it. */
export interface DirectoryClient {
  incr(key: string): Promise<unknown>;
  hincrby(key: string, field: string, by: number): Promise<unknown>;
  expire(key: string, seconds: number): Promise<unknown>;
  hset(key: string, field: string, value: string): Promise<unknown>;
  hgetall(key: string): Promise<Record<string, string>>;
  lpush?(key: string, value: string): Promise<unknown>;
  ltrim?(key: string, start: number, stop: number): Promise<unknown>;
  lrange?(key: string, start: number, stop: number): Promise<string[]>;
}

/** How many finished firings of one schedule are kept, newest first (the strip on System settings › Tác vụ định kỳ). */
export const RUN_HISTORY = 14;

export function historyKey(namespace: string, scope: string, jobName: string): string {
  return `${namespace}:${SEGMENT}:history:${scope}:${jobName}`;
}

export function directoryKey(namespace: string): string {
  return `${namespace}:${SEGMENT}:queues`;
}

export function lastRunKey(namespace: string, scope: string): string {
  return `${namespace}:${SEGMENT}:last-run:${scope}`;
}

/** BullMQ 6 exposes the queue's own Redis connection as `getBackend().client`, a public promise. */
async function clientOf(queue: unknown): Promise<DirectoryClient> {
  const client = await (queue as Pick<Queue, 'getBackend'>).getBackend().client;
  return client as unknown as DirectoryClient;
}

export async function announceQueue(
  config: ResolvedRedisJobsConfig,
  kind: QueueKind,
  queueName: string,
  queue: unknown,
): Promise<void> {
  const client = await clientOf(queue);
  const entry: QueueDirectoryEntry = {
    kind,
    scope: config.scope,
    openedAt: Date.now(),
  };
  await client.hset(
    directoryKey(config.namespace),
    queueName,
    JSON.stringify(entry),
  );
}

export async function recordScheduleRun(
  config: ResolvedRedisJobsConfig,
  queue: unknown,
  record: ScheduleRunRecord,
): Promise<void> {
  const client = await clientOf(queue);
  const stored: StoredRunRecord = {
    jobId: record.jobId,
    outcome: record.outcome,
    scheduledAt: record.scheduledAt.getTime(),
    finishedAt: record.finishedAt.getTime(),
    ...(record.error !== undefined ? { error: record.error } : {}),
  };
  await client.hset(
    lastRunKey(config.namespace, config.scope),
    record.jobName,
    JSON.stringify(stored),
  );
  if (client.lpush && client.ltrim) {
    const key = historyKey(config.namespace, config.scope, record.jobName);
    await client.lpush(key, JSON.stringify(stored));
    await client.ltrim(key, 0, RUN_HISTORY - 1);
  }
  if (record.outcome === 'completed')
    await countDone(config, queue, record.finishedAt.getTime());
}

export async function readDirectory(
  client: DirectoryClient,
  namespace: string,
): Promise<Map<string, QueueDirectoryEntry>> {
  const raw = await client.hgetall(directoryKey(namespace));
  const entries = new Map<string, QueueDirectoryEntry>();
  for (const [queueName, value] of Object.entries(raw)) {
    const parsed = parseJson(value);
    if (
      parsed &&
      (parsed.kind === 'jobs' || parsed.kind === 'schedule') &&
      typeof parsed.scope === 'string' &&
      typeof parsed.openedAt === 'number'
    )
      entries.set(queueName, {
        kind: parsed.kind,
        scope: parsed.scope,
        openedAt: parsed.openedAt,
      });
  }
  return entries;
}

export async function readLastRuns(
  client: DirectoryClient,
  namespace: string,
  scope: string,
): Promise<Map<string, StoredRunRecord>> {
  const raw = await client.hgetall(lastRunKey(namespace, scope));
  const runs = new Map<string, StoredRunRecord>();
  for (const [jobName, value] of Object.entries(raw)) {
    const parsed = parseJson(value);
    if (
      parsed &&
      typeof parsed.jobId === 'string' &&
      (parsed.outcome === 'completed' || parsed.outcome === 'failed') &&
      typeof parsed.scheduledAt === 'number' &&
      typeof parsed.finishedAt === 'number'
    )
      runs.set(jobName, {
        jobId: parsed.jobId,
        outcome: parsed.outcome,
        scheduledAt: parsed.scheduledAt,
        finishedAt: parsed.finishedAt,
        ...(typeof parsed.error === 'string' ? { error: parsed.error } : {}),
      });
  }
  return runs;
}

/** The kept firings of one schedule, newest first; empty when none were recorded or the client cannot read lists. */
export async function readRunHistory(
  client: DirectoryClient,
  namespace: string,
  scope: string,
  jobName: string,
): Promise<StoredRunRecord[]> {
  if (!client.lrange) return [];
  const raw = await client.lrange(
    historyKey(namespace, scope, jobName),
    0,
    RUN_HISTORY - 1,
  );
  const runs: StoredRunRecord[] = [];
  for (const value of raw) {
    const parsed = parseJson(value);
    if (
      parsed &&
      typeof parsed.jobId === 'string' &&
      (parsed.outcome === 'completed' || parsed.outcome === 'failed') &&
      typeof parsed.scheduledAt === 'number' &&
      typeof parsed.finishedAt === 'number'
    )
      runs.push({
        jobId: parsed.jobId,
        outcome: parsed.outcome,
        scheduledAt: parsed.scheduledAt,
        finishedAt: parsed.finishedAt,
        ...(typeof parsed.error === 'string' ? { error: parsed.error } : {}),
      });
  }
  return runs;
}

function parseJson(value: string): Record<string, unknown> | undefined {
  try {
    const parsed: unknown = JSON.parse(value);
    return parsed !== null && typeof parsed === 'object'
      ? (parsed as Record<string, unknown>)
      : undefined;
  } catch {
    return undefined;
  }
}
