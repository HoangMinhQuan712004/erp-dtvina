import type { DatabaseManager } from '@nocobase/db';

import type { DocumentType } from '../documents/registry.js';
import { lifecycleNameOf } from './lifecycle.js';

const EFFECT_RUNS = 'lifecycleEffectRuns';
/** A run that will not run again by itself: someone looks at it and runs it again. */
export const STUCK_RUN_STATUSES: readonly string[] = ['failed', 'dead'];

/** One follow-up run as the run history reads it. */
export interface EffectRunRow {
  readonly id: string;
  readonly lifecycle: string;
  readonly recordId: string;
  readonly effect: string;
  readonly status: string;
}

/**
 * The follow-up runs of the lifecycle store as System settings › Quy trình reads them (process.md, "Màn quản lý quy
 * trình"): which documents of a type have a run that failed every attempt, how many each, and one run by id. Reads
 * only; running again goes through `ProcessEngine.runtime.retryRun`.
 */
export class ProcessEffectRuns {
  constructor(private readonly database: DatabaseManager) {}

  /** Whether a run's status means it will not run again by itself. */
  isStuck(status: string): boolean {
    return STUCK_RUN_STATUSES.includes(status);
  }

  /**
   * The ids of the documents of `type` with a stuck run, newest run first: at most 200 documents, read from the last
   * 1000 stuck runs.
   */
  async stuckRecordIds(type: DocumentType): Promise<string[]> {
    const rows = await this.database
      .connection()
      .query.selectFrom(EFFECT_RUNS)
      .select(['recordId'])
      .where('lifecycle', 'in', lifecyclesOf(type))
      .where('status', 'in', STUCK_RUN_STATUSES)
      .orderBy('id', 'desc')
      .limit(1000)
      .execute<{ recordId: string }>();
    return [...new Set(rows.map((row) => String(row.recordId)))].slice(0, 200);
  }

  /** How many stuck runs each of `ids` has; a document without one is absent. */
  async stuckCounts(
    type: DocumentType,
    ids: readonly string[],
  ): Promise<Map<string, number>> {
    const counts = new Map<string, number>();
    if (!ids.length) return counts;
    const rows = await this.database
      .connection()
      .query.selectFrom(EFFECT_RUNS)
      .select(['recordId'])
      .where('lifecycle', 'in', lifecyclesOf(type))
      .where('recordId', 'in', [...ids])
      .where('status', 'in', STUCK_RUN_STATUSES)
      .execute<{ recordId: string }>();
    for (const row of rows)
      counts.set(
        String(row.recordId),
        (counts.get(String(row.recordId)) ?? 0) + 1,
      );
    return counts;
  }

  /** One run by id, or undefined. */
  async get(runId: string): Promise<EffectRunRow | undefined> {
    const row = await this.database
      .connection()
      .query.selectFrom(EFFECT_RUNS)
      .select(['id', 'lifecycle', 'recordId', 'effect', 'status'])
      .where('id', '=', runId)
      .executeTakeFirst<Record<keyof EffectRunRow, unknown>>();
    return row
      ? {
          id: String(row.id),
          lifecycle: String(row.lifecycle),
          recordId: String(row.recordId),
          effect: String(row.effect),
          status: String(row.status),
        }
      : undefined;
  }
}

/** Every lifecycle of a type: one per process version. */
function lifecyclesOf(type: DocumentType): string[] {
  return type.processModel.versions.map((version) =>
    lifecycleNameOf(type.key, version.version),
  );
}
