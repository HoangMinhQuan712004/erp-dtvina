import type { ScheduleJob } from '@nocobase/jobs';

import type { AutoEmailReportService } from './auto-email-report.js';
import type { AutoReconcileService } from './auto-reconcile.js';
import type { AutoRepeatService } from './auto-repeat-service.js';
import { NUMBERING_TIME_ZONE } from '../numbering/service.js';
import type { SubscriptionService } from './subscription-service.js';

/**
 * The jobs of the accounting providers that are more than one line, built here so a test can run the very object the provider
 * registers (`AccountingProvider.start`). Every job is a sweep: any process may run it, a document is claimed by an atomic update.
 */

/** The executor and job names of the schedules, as the background jobs page lists them. */
export const ACCOUNTING_SCHEDULES = {
  /** B10 to B13: the closing, repost, merge and automatic reconciliation sweeps share one executor. */
  repost: 'erp2.accounting-repost',
  autoReconcile: 'autoReconcile',
  autoRepeat: 'autoRepeat',
  subscription: 'subscription',
  autoEmailReport: 'autoEmailReport',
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

const HOUR_MS = 3_600_000;

/** The auto repeat (B14): every active record that is due makes its document; a date is made once, whichever process runs this. */
export function autoRepeatScheduleJob(
  service: () => AutoRepeatService,
): ScheduleJob<Record<string, never>> {
  return {
    name: ACCOUNTING_SCHEDULES.autoRepeat,
    options: { every: HOUR_MS },
    payload: {},
    execute: async () => {
      await service().sweep();
    },
  };
}

/**
 * The subscription (B14): `create_subscription_process`, once a day at midnight as ERPNext's `daily_long` event (hooks.py:570;
 * frappe CRON_MAP "0 0 * * *"): a Process Subscription dated today, approved, which runs every subscription; a subscription is held
 * by a lease while it is worked on.
 */
export function subscriptionScheduleJob(
  service: () => SubscriptionService,
): ScheduleJob<Record<string, never>> {
  return {
    name: ACCOUNTING_SCHEDULES.subscription,
    options: { cron: '0 0 * * *', tz: NUMBERING_TIME_ZONE },
    payload: {},
    execute: async () => {
      await service().createDailyProcess();
    },
  };
}

/**
 * The Auto Email Report (F112): frappe's `send_daily` and `send_monthly` (hooks.py `scheduler_events` daily and monthly of
 * email/doctype/auto_email_report/auto_email_report.py). One sweep once a day at 06:00; the day's rows are claimed by an atomic
 * update of `lastSentOn`, so two processes send a report once.
 */
export function autoEmailReportScheduleJob(
  service: () => AutoEmailReportService,
  log?: (message: string, error: unknown) => void,
): ScheduleJob<Record<string, never>> {
  return {
    name: ACCOUNTING_SCHEDULES.autoEmailReport,
    options: { cron: '0 6 * * *', tz: NUMBERING_TIME_ZONE },
    payload: {},
    execute: async () => {
      await service().sweep(log);
    },
  };
}
