import { randomUUID } from 'node:crypto';

import type { DatabaseConnection, DatabaseManager } from '@nocobase/db';
import {
  createServiceToken,
  type ServiceToken,
} from '@nocobase/service-provider';

/**
 * The notice outbox (docs/design/perf-background.md, B1; `.agents/rules/notifications.md`, "The outbox"). A business
 * action writes the notices it owes into `noticeOutbox` inside its own transaction, 200 to a row, so a commit always
 * carries its notices and a rollback carries none. After the commit each row becomes one job on the notification jobs
 * backend; the job takes the row under a lease, hands its notices to the notifier of its source (which queues them one
 * person at a time, as before) and marks it done. A row whose job never ran (the process died after COMMIT, Redis was
 * down) or whose notices failed is taken again by the sweep. Two processes never work on one row at once: the lease is
 * taken with a conditional update. A notice handed over twice (a lease that ran out mid-batch) still has effect once,
 * through the notification's idempotency key.
 */

export const NOTICE_OUTBOX_TABLE = 'noticeOutbox';

/** Who wrote a row; each registers the handler that sends its notices. */
export type NoticeSource =
  | 'approval'
  | 'assignment'
  | 'comment'
  | 'todo'
  | 'systemStatus'
  | 'pushReminder'
  | 'reorder'
  | 'machineStopped'
  | 'salesOrderWork'
  | 'customerReply';

/** Notices per row: a job of 200 people takes a few seconds and keeps one failure small. */
export const OUTBOX_BATCH = 200;
/** How long a job owns its row without renewing; renewed after every slice, so a dead process's row comes back soon. */
const LEASE_MS = 2 * 60_000;
/** Notices handed to the handler between two renewals of the lease. */
const SLICE = 50;
/**
 * A row younger than this is left to the job its commit queued. Minutes, not seconds: a row may wait that long behind
 * others in its queue (concurrency 2), and queueing it again would only add a job that finds it done.
 */
const STALE_MS = 3 * 60_000;
/** A row whose claim was left unfinished this many times (the process died while sending it) is given up. */
const MAX_ABANDONED = 3;
/** Old rows deleted per statement, and the time the cleanup of one sweep may take. */
const PRUNE_BATCH = 500;
const PRUNE_BUDGET_MS = 10_000;
/** Rows the sweep queues again per pass. */
const SWEEP_LIMIT = 500;
/** After this many attempts a row stops being tried and is kept as `failed` for inspection. */
const MAX_ATTEMPTS = 20;
/** Done rows are deleted after a week; failed ones after a month. */
const DONE_KEEP_MS = 7 * 24 * 60 * 60_000;
const FAILED_KEEP_MS = 30 * 24 * 60 * 60_000;
const MINUTE_MS = 60_000;

/** A notice as the outbox holds it: plain JSON with its idempotency key. */
export interface QueuedNotice {
  readonly key: string;
}

/**
 * Sends a batch of notices; answers the keys it handed over (or found already handed over). A notice not in the
 * answer stays in the row and is tried again later.
 */
export type NoticeHandler = (
  notices: readonly QueuedNotice[],
) => Promise<readonly string[]>;

interface OutboxRow {
  readonly id: string;
  readonly source: string;
  readonly notices: string;
  readonly status: string;
  readonly attempts: unknown;
  readonly abandoned: unknown;
  readonly leaseUntil: unknown;
  readonly leaseToken: unknown;
}

export interface NoticeOutboxLogger {
  info(bindings: object, message: string): void;
  warn(bindings: object, message: string): void;
}

export interface NoticeOutboxDependencies {
  readonly database: DatabaseManager;
  readonly logger?: NoticeOutboxLogger;
}

export class NoticeOutbox {
  private readonly handlers = new Map<string, NoticeHandler>();
  /** Queues one job per row; unset until the jobs executor started (rows then run in the committing process). */
  private dispatcher?: (id: string) => Promise<void>;
  /** The jobs configuration the rows' jobs run on, as the provider chose it (none before start, or `jobs.default`). */
  private backend?: string;

  constructor(private readonly deps: NoticeOutboxDependencies) {}

  /** The handler of a source's rows; the provider of the source registers it at boot. */
  register(source: NoticeSource, handler: NoticeHandler): () => void {
    this.handlers.set(source, handler);
    return () => {
      if (this.handlers.get(source) === handler) this.handlers.delete(source);
    };
  }

  /** How rows become jobs: set by the provider once the jobs executor is set up, with the backend it runs on. */
  useDispatcher(
    dispatcher: ((id: string) => Promise<void>) | undefined,
    backend?: string,
  ): void {
    this.dispatcher = dispatcher;
    this.backend = dispatcher ? backend : undefined;
  }

  /** The jobs configuration the rows' jobs run on; undefined for `jobs.default` or before start. */
  get jobsBackend(): string | undefined {
    return this.backend;
  }

  /**
   * Writes `notices` inside `tx`, one row per 200 in one statement, and queues their jobs once `tx` commits. `scope`
   * names what the notices are about (`approval:run:<id>`, `work:<item>`, `comment:<id>`), so a sweep can tell that a
   * thing still has notices on their way.
   */
  async write(
    tx: DatabaseConnection,
    source: NoticeSource,
    scope: string,
    notices: readonly QueuedNotice[],
  ): Promise<void> {
    if (!notices.length) return;
    const now = new Date();
    const rows = [];
    for (let at = 0; at < notices.length; at += OUTBOX_BATCH)
      rows.push({
        id: randomUUID(),
        source,
        scope,
        notices: JSON.stringify(notices.slice(at, at + OUTBOX_BATCH)),
        status: 'pending',
        attempts: 0,
        abandoned: 0,
        leaseUntil: null,
        leaseToken: null,
        createdAt: now,
        doneAt: null,
      });
    await tx.query.insertInto(NOTICE_OUTBOX_TABLE).values(rows).execute();
    const ids = rows.map((row) => row.id);
    // Only the hand-over to the jobs backend waits for the commit; a failure there leaves the rows to the sweep.
    tx.afterCommit(() => this.enqueue(ids));
  }

  /** Hands rows to the jobs backend, in order; without one, runs them here (no jobs service configured). */
  async enqueue(ids: readonly string[]): Promise<void> {
    for (const id of ids) {
      try {
        if (this.dispatcher) await this.dispatcher(id);
        else await this.run(id);
      } catch (error) {
        this.deps.logger?.warn(
          { outboxId: id, error: (error as Error).message },
          'notice outbox row not queued; the sweep takes it',
        );
      }
    }
  }

  /**
   * One row: take its lease, send its notices, mark it done. Answers false when the row is not this caller's to run
   * (done, failed, or leased by another process). Never throws for a notice that failed: it stays in the row.
   */
  async run(id: string, now = new Date()): Promise<boolean> {
    const connection = this.deps.database.connection();
    const row = await connection.query
      .selectFrom(NOTICE_OUTBOX_TABLE)
      .select([
        'id',
        'source',
        'notices',
        'status',
        'attempts',
        'abandoned',
        'leaseUntil',
        'leaseToken',
      ])
      .where('id', '=', id)
      .executeTakeFirst<OutboxRow>();
    if (!row || row.status !== 'pending') return false;
    const leaseUntil = dateOf(row.leaseUntil);
    if (leaseUntil && leaseUntil > now) return false;
    const attempts = Number(row.attempts ?? 0);
    // Every claim that finishes clears its token: a token still here is a claim whose process died (or stalled past
    // its lease) while sending. A row that does that again and again is given up instead of taking process after
    // process down with it.
    const abandoned =
      Number(row.abandoned ?? 0) +
      (row.leaseToken === null || row.leaseToken === undefined ? 0 : 1);
    if (abandoned >= MAX_ABANDONED || attempts >= MAX_ATTEMPTS) {
      const given = await connection.query
        .updateTable(NOTICE_OUTBOX_TABLE)
        .set({
          status: 'failed',
          abandoned,
          doneAt: now,
          leaseUntil: null,
          leaseToken: null,
        })
        .where('id', '=', id)
        .where('status', '=', 'pending')
        .where('attempts', '=', attempts)
        .execute();
      if ((given.updatedCount ?? 0) > 0)
        this.deps.logger?.warn(
          { outboxId: id, attempts, abandoned },
          'notice outbox row gave up',
        );
      return false;
    }
    const token = randomUUID();
    // The lease: only one caller turns this exact row state into its own.
    const claimed = await connection.query
      .updateTable(NOTICE_OUTBOX_TABLE)
      .set({
        leaseUntil: new Date(now.getTime() + LEASE_MS),
        leaseToken: token,
        attempts: attempts + 1,
        abandoned,
      })
      .where('id', '=', id)
      .where('status', '=', 'pending')
      .where('attempts', '=', attempts)
      .execute();
    if ((claimed.updatedCount ?? 0) === 0) return false;

    const notices = parseNotices(row.notices);
    const handler = this.handlers.get(row.source);
    const accepted = new Set<string>();
    if (!handler)
      this.deps.logger?.warn(
        { outboxId: id, source: row.source },
        'no handler for notice outbox source',
      );
    else
      for (let at = 0; at < notices.length; at += SLICE) {
        try {
          for (const key of await handler(notices.slice(at, at + SLICE)))
            accepted.add(key);
        } catch (error) {
          this.deps.logger?.warn(
            { outboxId: id, error: (error as Error).message },
            'notice outbox batch failed',
          );
        }
        if (at + SLICE >= notices.length) break;
        // Still ours: the lease runs from now again. Taken by another process meanwhile: leave the rest to it.
        const renewed = await connection.query
          .updateTable(NOTICE_OUTBOX_TABLE)
          .set({ leaseUntil: new Date(Date.now() + LEASE_MS) })
          .where('id', '=', id)
          .where('leaseToken', '=', token)
          .execute();
        if ((renewed.updatedCount ?? 0) === 0) return true;
      }
    const left = notices.filter((notice) => !accepted.has(notice.key));
    const finished = new Date();
    if (!left.length) {
      await connection.query
        .updateTable(NOTICE_OUTBOX_TABLE)
        .set({
          status: 'done',
          doneAt: finished,
          leaseUntil: null,
          leaseToken: null,
          abandoned: 0,
        })
        .where('id', '=', id)
        .where('leaseToken', '=', token)
        .execute();
      return true;
    }
    // What failed waits longer each time (1, 2, ... 30 minutes), then is kept as failed.
    const failed = attempts + 1 >= MAX_ATTEMPTS;
    if (failed)
      this.deps.logger?.warn(
        { outboxId: id, notices: left.length, attempts: attempts + 1 },
        'notice outbox row gave up',
      );
    await connection.query
      .updateTable(NOTICE_OUTBOX_TABLE)
      .set({
        notices: JSON.stringify(left),
        status: failed ? 'failed' : 'pending',
        leaseUntil: new Date(
          finished.getTime() + Math.min(attempts + 1, 30) * MINUTE_MS,
        ),
        leaseToken: null,
        // A claim that finished, even with failures, was not abandoned.
        abandoned: 0,
        ...(failed ? { doneAt: finished } : {}),
      })
      .where('id', '=', id)
      .where('leaseToken', '=', token)
      .execute();
    return true;
  }

  /**
   * Every minute: rows whose job never came (older than 3 minutes, no live lease) are queued again, and old done and
   * failed rows are deleted, 500 to a statement for at most 10 s. One process per tick runs it (the schedule); a row queued twice still runs once (the lease).
   */
  async sweep(now = new Date()): Promise<{ requeued: number; pruned: number }> {
    const connection = this.deps.database.connection();
    const stale = await connection.query
      .selectFrom(NOTICE_OUTBOX_TABLE)
      .select(['id'])
      .where('status', '=', 'pending')
      .where('createdAt', '<=', new Date(now.getTime() - STALE_MS))
      .where((eb) =>
        eb.or([eb('leaseUntil', 'is', null), eb('leaseUntil', '<', now)]),
      )
      .orderBy('createdAt')
      .limit(SWEEP_LIMIT)
      .execute<{ id: string }>();
    await this.enqueue(stale.map((row) => String(row.id)));
    const pruned = await this.prune(now);
    return { requeued: stale.length, pruned };
  }

  /** Deletes done rows older than 7 days and failed ones older than 30, in short batches on `(status, doneAt)`. */
  private async prune(now: Date): Promise<number> {
    const connection = this.deps.database.connection();
    const until = Date.now() + PRUNE_BUDGET_MS;
    let pruned = 0;
    for (const [status, keep] of [
      ['done', DONE_KEEP_MS],
      ['failed', FAILED_KEEP_MS],
    ] as const)
      for (;;) {
        const ids = (
          await connection.query
            .selectFrom(NOTICE_OUTBOX_TABLE)
            .select(['id'])
            .where('status', '=', status)
            .where('doneAt', '<', new Date(now.getTime() - keep))
            .limit(PRUNE_BATCH)
            .execute<{ id: string }>()
        ).map((row) => String(row.id));
        if (!ids.length) break;
        const deleted = await connection.query
          .deleteFrom(NOTICE_OUTBOX_TABLE)
          .where('id', 'in', ids)
          .execute();
        pruned += deletedOf(deleted);
        if (ids.length < PRUNE_BATCH || Date.now() > until) break;
      }
    return pruned;
  }

  /** Of `scopes`, those that still have notices on their way (a pending row). */
  async pendingScopes(scopes: readonly string[]): Promise<Set<string>> {
    const unique = [...new Set(scopes)];
    const result = new Set<string>();
    const connection = this.deps.database.connection();
    for (let at = 0; at < unique.length; at += SWEEP_LIMIT) {
      const rows = await connection.query
        .selectFrom(NOTICE_OUTBOX_TABLE)
        .select(['scope'])
        .where('status', '=', 'pending')
        .where('scope', 'in', unique.slice(at, at + SWEEP_LIMIT))
        .execute<{ scope: string }>();
      for (const row of rows) result.add(String(row.scope));
    }
    return result;
  }

  /**
   * Waits until no row is pending, running free rows here: for tests and for a shutdown that wants its notices out.
   * Rows waiting for a retry later than `timeoutMs` make it give up.
   */
  async idle(timeoutMs = 30_000): Promise<void> {
    const until = Date.now() + timeoutMs;
    const connection = this.deps.database.connection();
    for (;;) {
      const rows = await connection.query
        .selectFrom(NOTICE_OUTBOX_TABLE)
        .select(['id'])
        .where('status', '=', 'pending')
        .orderBy('createdAt')
        .execute<{ id: string }>();
      if (!rows.length) return;
      for (const row of rows) await this.run(String(row.id));
      if (Date.now() > until)
        throw new Error(`${rows.length} notice outbox rows still pending`);
      await new Promise((resolve) => setTimeout(resolve, 20));
    }
  }
}

function parseNotices(text: string): QueuedNotice[] {
  try {
    const value: unknown = JSON.parse(text);
    return Array.isArray(value)
      ? value.filter(
          (item): item is QueuedNotice =>
            !!item && typeof (item as QueuedNotice).key === 'string',
        )
      : [];
  } catch {
    return [];
  }
}

function dateOf(value: unknown): Date | undefined {
  if (value === null || value === undefined) return undefined;
  const date = value instanceof Date ? value : new Date(value as string);
  return Number.isNaN(date.getTime()) ? undefined : date;
}

function deletedOf(result: unknown): number {
  const count =
    (result as { deletedCount?: unknown } | undefined)?.deletedCount ?? 0;
  return Number(count) || 0;
}

export const noticeOutboxToken: ServiceToken<NoticeOutbox> =
  createServiceToken<NoticeOutbox>('erp2.noticeOutbox');
