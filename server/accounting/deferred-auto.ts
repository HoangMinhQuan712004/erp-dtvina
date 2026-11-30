import { randomUUID } from 'node:crypto';

import type { DatabaseConnection } from '@nocobase/db';
import type { Knex } from 'knex';

import type { DocumentCaller, DocumentService } from '../documents/service.js';
import { companyToday } from './company-today.js';
import {
  addDays,
  addMonths,
  firstDayOfMonth,
  lastDayOfMonth,
} from './date-math.js';
import type { DeferredBooking, DeferredRun } from './deferred-booking.js';
import { monthOf } from './deferred-booking.js';
import { asSystemDeferredRun } from './deferred-rules.js';
import { PROCESS_DEFERRED, type DeferredType } from './deferred-types.js';
import { dateText, text } from './records.js';
import { readSettings } from './settings.js';

/**
 * The scheduled job `erp2.accounting-deferred` (B19, gd3-ngan-sach-phan-bo.md 3.5; ERPNext `process_deferred_accounting`,
 * accounts/deferred_revenue.py:487-510, hooks.py `monthly_long`). ERPNext's scheduler fires it on the 1st of the month; it makes one
 * Process Deferred Accounting for each type, from `add_months(today, -1)` to `add_days(today, -1)` (the month that ended), dated today,
 * and submits it, nothing more: no catch-up of months the job missed, and a document even for a month with nothing to book.
 * erp2 ticks every hour so that a run that failed, or that a stopped server missed, is taken again the same day: the unique
 * `deferredRuns.lockKey` (`auto:<income|expense>:<YYYY-MM>`) is the claim, so two processes that both find the month missing insert the
 * same key and only the one whose update takes the row works; a run that failed as a whole is taken again by the next tick, one that
 * booked some rows and not others (`partial`) is not. Nothing is booked twice even so: the markers of `deferredBookings` are unique.
 *
 * A person who presses "Chạy ngay" in the run log (`asCaller`) gets the earlier behaviour instead: every month that has ended and is
 * not booked yet, from the oldest row's service start (the run log is an owner decision still open, see remove-5 F63).
 */
export interface DeferredAutoDeps {
  readonly database: () => DatabaseConnection;
  readonly documents: () => DocumentService;
  readonly booking: () => DeferredBooking;
  readonly callerFor: (userId: string) => DocumentCaller | undefined;
  /** A person who runs the tick by hand: the runs are made in their name (the job uses the person of the company). */
  readonly asCaller?: DocumentCaller;
  /** At most this many months for each type in one tick (the rest wait for the next hour). */
  readonly monthsPerTick?: number;
  readonly now?: () => Date;
}

const ITEM_TABLE: Record<DeferredType, [string, string]> = {
  income: ['salesInvoiceItems', 'enableDeferredRevenue'],
  expense: ['purchaseInvoiceItems', 'enableDeferredExpense'],
};

export interface DeferredTickResult {
  readonly claimed: number;
  readonly booked: number;
  readonly failed: number;
}

export async function runDeferredJob(
  deps: DeferredAutoDeps,
): Promise<DeferredTickResult> {
  const connection = deps.database();
  const settings = await readSettings(connection);
  const result = { claimed: 0, booked: 0, failed: 0 };
  if (!settings.automaticallyProcessDeferredAccountingEntry) return result;
  const today = companyToday(deps.now?.());
  const limit = deps.monthsPerTick ?? 12;
  const knex = await connection.client<Knex>();
  if (!deps.asCaller) {
    // The scheduler's day: the 1st of the month (`monthly_long`).
    if (!today.endsWith('-01')) return result;
    const startDate = addMonths(today, -1);
    const endDate = addDays(today, -1);
    for (const type of ['income', 'expense'] as const) {
      const lockKey = `auto:${type}:${monthOf(startDate)}`;
      const settled: { id: string } | undefined = await knex('deferred_runs')
        .where({ lock_key: lockKey })
        .whereIn('status', ['done', 'partial', 'cancelled', 'running'])
        .first('id');
      if (settled) continue;
      const outcome = await runMonth(deps, knex, type, startDate, endDate, lockKey, today, false);
      if (!outcome) continue;
      result.claimed += 1;
      result.booked += outcome.booked;
      if (outcome.status === 'failed') result.failed += 1;
    }
    return result;
  }
  for (const type of ['income', 'expense'] as const) {
    const [table, flagColumn] = ITEM_TABLE[type];
    const oldest = await connection.query
      .selectFrom(table)
      .select(['serviceStartDate'])
      .where(flagColumn, '=', true)
      .orderBy('serviceStartDate')
      .executeTakeFirst<Record<string, unknown>>();
    const first = dateText(oldest?.serviceStartDate);
    if (!first) continue;
    // Every month that has ended, the oldest first.
    const last = addDays(firstDayOfMonth(today), -1);
    let monthStart = firstDayOfMonth(first);
    let made = 0;
    while (monthStart <= last && made < limit) {
      const end = lastDayOfMonth(monthStart);
      const lockKey = `auto:${type}:${monthOf(monthStart)}`;
      const settled: { id: string } | undefined = await knex('deferred_runs')
        .where({ lock_key: lockKey })
        .whereIn('status', ['done', 'partial', 'cancelled', 'running'])
        .first('id');
      if (!settled) {
        made += 1;
        const outcome = await runMonth(
          deps,
          knex,
          type,
          monthStart,
          end,
          lockKey,
          today,
          true,
        );
        if (outcome) {
          result.claimed += 1;
          result.booked += outcome.booked;
          if (outcome.status === 'failed') result.failed += 1;
        }
      }
      monthStart = addMonths(monthStart, 1);
    }
  }
  return result;
}

async function runMonth(
  deps: DeferredAutoDeps,
  knex: Knex,
  type: DeferredType,
  startDate: string,
  endDate: string,
  lockKey: string,
  today: string,
  skipEmpty: boolean,
): Promise<{ status: string; booked: number } | null> {
  const now = new Date();
  // The claim: the first process to insert wins; a run that failed is taken again by an atomic update.
  await knex('deferred_runs')
    .insert({
      id: randomUUID(),
      lock_key: lockKey,
      source: 'auto',
      type,
      start_date: startDate,
      end_date: endDate,
      status: 'pending',
      booked: 0,
      started_at: now,
    })
    .onConflict(['lock_key'])
    .ignore();
  const taken = await knex('deferred_runs')
    .where({ lock_key: lockKey })
    .whereIn('status', ['pending', 'failed'])
    .update({
      status: 'running',
      errors: null,
      notes: null,
      started_at: now,
      finished_at: null,
    });
  if (!taken) return null;
  const row = (await knex('deferred_runs')
    .where({ lock_key: lockKey })
    .first()) as {
    id: string;
  };
  const finish = (status: string, booked: number, notes: string | null) =>
    knex('deferred_runs')
      .where({ id: row.id })
      .update({ status, booked, notes, finished_at: new Date() });
  try {
    const connection = deps.database();
    const owner =
      deps.asCaller?.userId ??
      text(
        (
          await connection.query
            .selectFrom('companies')
            .select(['updatedById'])
            .executeTakeFirst<{ updatedById: unknown }>()
        )?.updatedById,
      );
    const caller = deps.asCaller ?? (owner ? deps.callerFor(owner) : undefined);
    if (!caller) throw new Error('No person to make the deferral run for.');
    const run: DeferredRun = {
      id: row.id,
      type,
      startDate,
      endDate,
      postingDate: today,
      account: null,
      actorId: owner!,
    };
    // A person's "Chạy ngay": no document is made for a month with nothing to book (the scheduler's run makes one, as ERPNext does).
    if (
      skipEmpty &&
      !(await deps.booking().candidates(connection, run)).length
    ) {
      await finish('done', 0, 'nothing to book');
      return { status: 'done', booked: 0 };
    }
    const documents = deps.documents();
    const made = await asSystemDeferredRun(() =>
      documents.create(caller, PROCESS_DEFERRED, {
        values: { type, startDate, endDate, postingDate: today },
      }),
    );
    const id = String(made.id);
    await knex('deferred_runs')
      .where({ id: row.id })
      .update({ process_id: id });
    await asSystemDeferredRun(() =>
      documents.transition(caller, PROCESS_DEFERRED, id, 'submit'),
    );
    const after = (await knex('deferred_runs')
      .where({ id: row.id })
      .first()) as {
      status: string;
      booked: number;
    };
    // The approval wrote its outcome (`done` or `partial`) on the row.
    if (after.status === 'running') await finish('done', after.booked, null);
    return {
      status: after.status === 'running' ? 'done' : after.status,
      booked: after.booked,
    };
  } catch (error) {
    await finish(
      'failed',
      0,
      error instanceof Error ? error.message : String(error),
    );
    return { status: 'failed', booked: 0 };
  }
}
