import type { ScheduleJob } from '@nocobase/jobs';

import type { AutoReconcileService } from './auto-reconcile.js';

/**
 * The jobs of the accounting providers that are more than one line, built here so a test can run the very object the provider
 * registers (`AccountingProvider.start`). Every job is a sweep: any process may run it, a document is claimed by an atomic update.
 */

/** The executor and job names of the schedules, as the background jobs page lists them. */
export const ACCOUNTING_SCHEDULES = {
  /** B10 to B13: the closing, repost, merge and automatic reconciliation sweeps share one executor. */
  repost: 'erp2.accounting-repost',
  autoReconcile: 'autoReconcile',
} as const;

/** The automatic reconciliation (B13): carries on a document whose process died and, at the minutes the setting names, starts queued ones. */
export function autoReconcileScheduleJob(
  service: () => AutoReconcileService,
): ScheduleJob<Record<string, never>> {
  return {
    name: ACCOUNTING_SCHEDULES.autoReconcile,
    options: { every: 60_000 },
    payload: {},
    execute: async () => {
      await service().sweep();
    },
  };
}
