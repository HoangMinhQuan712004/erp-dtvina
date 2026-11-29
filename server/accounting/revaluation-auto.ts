import { randomUUID } from 'node:crypto';

import type { DatabaseConnection } from '@nocobase/db';
import type { Knex } from 'knex';

import type { DocumentCaller, DocumentService } from '../documents/service.js';
import { readCompany } from './company.js';
import { addDays, lastDayOfMonth } from './date-math.js';
import { EXCHANGE_RATE_REVALUATION, REVALUATION_ACCOUNTS } from './fx-types.js';
import { text } from './records.js';
import type { RevaluationService } from './revaluation.js';
import { companyToday } from './company-today.js';

/**
 * The automatic revaluation (B17, gd3-ngoai-te.md 3 "Việc nền"; ERPNext `auto_create_exchange_rate_revaluation_daily/weekly/monthly`,
 * `create_err_and_its_journals`, accounts/utils.py:2000-2060). A schedule asks every hour; the company that turned it on gets one
 * revaluation for each period, claimed by the unique row `revaluationRuns(frequency, periodEndDate)` so that two processes, or a late
 * run, make one. The date is the LAST DAY OF THE PERIOD THAT ENDED (ERPNext takes the day the job runs): a run made a day late gives the
 * same figures. A missing rate, a closed period or a missing caller marks the run `failed` with the reason; the next tick tries again.
 */
export interface AutoRevaluationDeps {
  readonly database: () => DatabaseConnection;
  readonly documents: () => DocumentService;
  readonly revaluation: () => RevaluationService;
  readonly callerFor: (userId: string) => DocumentCaller | undefined;
  readonly now?: () => Date;
}

/** The last day of the period that has ended: yesterday, the Sunday before, or the end of the month before. */
export function periodEnd(frequency: string, today: string): string {
  if (frequency === 'Daily') return addDays(today, -1);
  if (frequency === 'Weekly') {
    const weekday = new Date(`${today}T00:00:00Z`).getUTCDay(); // 0 = Sunday
    return addDays(today, -(weekday === 0 ? 7 : weekday));
  }
  return lastDayOfMonth(addDays(`${today.slice(0, 8)}01`, -1));
}

export async function runAutoRevaluation(
  deps: AutoRevaluationDeps,
  today: string = companyToday(deps.now?.()),
): Promise<{ id: string; status: string } | null> {
  const connection = deps.database();
  const company = await readCompany(connection);
  const frequency = company.autoErrFrequency;
  if (!company.autoExchangeRateRevaluation || !frequency) return null;
  const end = periodEnd(frequency, today);
  const now = new Date();
  const knex = await connection.client<Knex>();
  // The claim: the first process to insert wins; a failed run is taken again by an atomic update.
  await knex('revaluation_runs')
    .insert({
      id: randomUUID(),
      frequency,
      period_end_date: end,
      status: 'pending',
      created_at: now,
      updated_at: now,
    })
    .onConflict(['frequency', 'period_end_date'])
    .ignore();
  const taken = await knex('revaluation_runs')
    .where({ frequency, period_end_date: end })
    .whereIn('status', ['pending', 'failed'])
    .update({ status: 'running', reason: null, updated_at: now });
  if (!taken) return null;
  const runId = String(
    (await knex('revaluation_runs').where({ frequency, period_end_date: end }).first<{ id: string }>('id')).id,
  );
  const finish = (status: string, voucherId: string | null, reason: string | null) =>
    knex('revaluation_runs')
      .where({ id: runId })
      .update({ status, voucher_id: voucherId, reason, updated_at: new Date() });
  try {
    const owner = text(
      (
        await connection.query
          .selectFrom('companies')
          .select(['updatedById'])
          .executeTakeFirst<{ updatedById: unknown }>()
      )?.updatedById,
    );
    const caller = owner ? deps.callerFor(owner) : undefined;
    if (!caller) throw new Error('No person to make the revaluation for.');
    const rows = await deps.revaluation().entries(end, 0);
    if (!rows.length) {
      await finish('done', null, null);
      return { id: runId, status: 'done' };
    }
    const documents = deps.documents();
    const made = await documents.create(caller, EXCHANGE_RATE_REVALUATION, {
      values: { postingDate: end, roundingLossAllowance: 0 },
      lines: { [REVALUATION_ACCOUNTS]: rows.map((row) => ({ values: { ...row } })) },
    });
    const voucher = String(made.id);
    await documents.transition(caller, EXCHANGE_RATE_REVALUATION, voucher, 'submit');
    const journals = await deps.revaluation().makeJournals(caller, voucher);
    if (company.submitErrJv)
      for (const journal of [journals.zeroBalance, journals.revaluation])
        if (journal) await documents.transition(caller, 'journalEntry', journal, 'submit');
    await finish('done', voucher, null);
    return { id: runId, status: 'done' };
  } catch (error) {
    await finish('failed', null, error instanceof Error ? error.message : String(error));
    return { id: runId, status: 'failed' };
  }
}
