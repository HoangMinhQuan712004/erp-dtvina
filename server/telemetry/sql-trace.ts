import type { Application } from '@nocobase/app-server/application';
import { databaseManagerToken } from '@nocobase/db';

import { requestTelemetryStore } from './request-store.js';

/**
 * Measuring aid, off unless `PERF_SQL_TRACE=1`: counts the SQL statements of each request and the time the database
 * took, and the telemetry middleware reports them in the `x-sql-count`, `x-sql-ms` and `x-sql-slowest-ms` response
 * headers. `scripts/perf/measure-api.mjs` reads them. It adds one knex listener per process and two timestamps per
 * statement; never enable it in production (the numbers are for the person measuring, not for users).
 */
export interface SqlTrace {
  count: number;
  /** Sum of the statements' own durations; overlapping statements add up. */
  ms: number;
  slowestMs: number;
  slowest?: string;
}

type KnexQuery = {
  sql: string;
  bindings?: readonly unknown[];
  __knexQueryUid?: string;
};
type Knex = {
  // Knex hands its listeners different argument lists per event; the callers narrow them.
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  on(event: 'query' | 'query-response' | 'query-error', listener: (...args: any[]) => void): void;
};

export const sqlTraceEnabled = process.env.PERF_SQL_TRACE === '1';

let installed: Promise<void> | undefined;

/** Installs the listener once and returns; later calls are free. */
export function installSqlTrace(app: Application): Promise<void> {
  installed ??= (async () => {
    const connection = app.container.resolve(databaseManagerToken).connection();
    const knex = await connection.client<Knex>();
    const open = new Map<string, { at: number; trace: SqlTrace; sql: string }>();
    knex.on('query', (query: KnexQuery) => {
      const trace = requestTelemetryStore.getStore()?.sqlTrace;
      if (!trace || !query.__knexQueryUid) return;
      trace.count += 1;
      open.set(query.__knexQueryUid, {
        at: performance.now(),
        trace,
        sql: `${query.sql} -- ${JSON.stringify(query.bindings ?? []).slice(0, 200)}`,
      });
    });
    const finish = (_error: unknown, query: KnexQuery | undefined) => {
      const uid = query?.__knexQueryUid;
      const entry = uid ? open.get(uid) : undefined;
      if (!uid || !entry) return;
      open.delete(uid);
      const took = performance.now() - entry.at;
      entry.trace.ms += took;
      if (took > entry.trace.slowestMs) {
        entry.trace.slowestMs = took;
        entry.trace.slowest = entry.sql;
      }
    };
    knex.on('query-response', (_response: unknown, query: KnexQuery) => finish(undefined, query));
    knex.on('query-error', finish);
  })();
  return installed;
}
