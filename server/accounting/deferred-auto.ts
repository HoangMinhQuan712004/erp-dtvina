import type { DatabaseConnection } from '@nocobase/db';

import type { DocumentCaller, DocumentService } from '../documents/service.js';
import { companyToday } from './company-today.js';
import { addDays, addMonths } from './date-math.js';
import { asSystemDeferredRun } from './deferred-rules.js';
import {
  PROCESS_DEFERRED,
  PROCESS_DEFERRED_COLLECTION,
  type DeferredType,
} from './deferred-types.js';
import { text } from './records.js';
import { readSettings } from './settings.js';

/**
 * The scheduled job `erp2.accounting-deferred` (B19, gd3-ngan-sach-phan-bo.md 3.5; ERPNext `process_deferred_accounting`,
 * accounts/deferred_revenue.py:487-510, hooks.py `monthly_long`). ERPNext's scheduler fires it on the 1st of the month; it makes one
 * Process Deferred Accounting for each type (`Income`, `Expense`), from `add_months(today, -1)` to `add_days(today, -1)` (the month
 * that ended), dated today, and approves it (`doc.insert()`, `doc.submit()`), nothing more: no catch-up of months the job missed, and a
 * document even for a month with nothing to book. It does nothing while Accounts Settings turn the automatic booking off (:497-500).
 *
 * erp2 ticks every hour on that day so that a run that failed, or that a stopped server missed, is taken again the same day. What
 * stops a second document is the documents themselves: a month of a type that already has its Process Deferred Accounting (any status
 * but a draft) is left; a draft that was made and not approved (the approval failed) is approved again. Nothing is booked twice even
 * so: the markers of `deferredBookings` are unique on the period of a row.
 */
export interface DeferredAutoDeps {
  readonly database: () => DatabaseConnection;
  readonly documents: () => DocumentService;
  readonly callerFor: (userId: string) => DocumentCaller | undefined;
  readonly now?: () => Date;
}

export interface DeferredTickResult {
  /** Documents the tick made or approved. */
  readonly claimed: number;
  readonly failed: number;
}

export async function runDeferredJob(
  deps: DeferredAutoDeps,
): Promise<DeferredTickResult> {
  const connection = deps.database();
  const result = { claimed: 0, failed: 0 };
  const settings = await readSettings(connection);
  if (!settings.automaticallyProcessDeferredAccountingEntry) return result;
  const today = companyToday(deps.now?.());
  // The scheduler's day: the 1st of the month (`monthly_long`).
  if (!today.endsWith('-01')) return result;
  const startDate = addMonths(today, -1);
  const endDate = addDays(today, -1);
  const owner = text(
    (
      await connection.query
        .selectFrom('companies')
        .select(['updatedById'])
        .executeTakeFirst<{ updatedById: unknown }>()
    )?.updatedById,
  );
  const caller = owner ? deps.callerFor(owner) : undefined;
  if (!caller) return result;
  const documents = deps.documents();
  for (const type of ['income', 'expense'] as const satisfies readonly DeferredType[]) {
    const found = await connection.query
      .selectFrom(PROCESS_DEFERRED_COLLECTION)
      .select(['id', 'status'])
      .where('type', '=', type)
      .where('startDate', '=', startDate)
      .where('endDate', '=', endDate)
      .executeTakeFirst<{ id: string; status: string }>();
    if (found && found.status !== 'draft') continue;
    try {
      const id =
        found?.id ??
        String(
          (
            await asSystemDeferredRun(() =>
              documents.create(caller, PROCESS_DEFERRED, {
                values: { type, startDate, endDate, postingDate: today },
              }),
            )
          ).id,
        );
      result.claimed += 1;
      await asSystemDeferredRun(() =>
        documents.transition(caller, PROCESS_DEFERRED, id, 'submit'),
      );
    } catch {
      result.failed += 1;
    }
  }
  return result;
}
