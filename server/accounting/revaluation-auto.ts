import { randomUUID } from 'node:crypto';

import type { DatabaseConnection } from '@nocobase/db';
import type { Knex } from 'knex';

import type { DocumentCaller, DocumentService } from '../documents/service.js';
import { readCompany } from './company.js';
import { EXCHANGE_RATE_REVALUATION, REVALUATION_ACCOUNTS } from './fx-types.js';
import { text } from './records.js';
import type { RevaluationService } from './revaluation.js';
import { companyToday } from './company-today.js';

/**
 * The automatic revaluation (B17; ERPNext `auto_create_exchange_rate_revaluation_daily/weekly/monthly`, hooks.py:566, 577, 582, and
 * `create_err_and_its_journals`, accounts/utils.py:2000-2015). ERPNext's scheduler fires the daily job at midnight, the weekly one on
 * Sunday and the monthly one on the 1st (frappe `scheduled_job_type.py` CRON_MAP), and each makes one revaluation dated TODAY
 * (`nowdate()`) for every company that turned it on at that frequency. erp2 ticks every hour so that a run that failed, or that a
 * stopped server missed, is taken again the same day; the unique row `revaluationRuns(frequency, periodEndDate)` (here the day of the
 * run) makes it once across processes. A missing rate, a closed period or a missing caller marks the run `failed` with the reason.
 * The person is the one who last edited the company: ERPNext runs as Administrator, erp2 has no such principal.
 */
export interface AutoRevaluationDeps {
  readonly database: () => DatabaseConnection;
  readonly documents: () => DocumentService;
  readonly revaluation: () => RevaluationService;
  readonly callerFor: (userId: string) => DocumentCaller | undefined;
  readonly now?: () => Date;
}

/** Whether the scheduler of ERPNext fires this frequency on `today`: every day, a Sunday, or the 1st of a month. */
export function isDue(frequency: string, today: string): boolean {
  if (frequency === 'Daily') return true;
  if (frequency === 'Weekly') return new Date(`${today}T00:00:00Z`).getUTCDay() === 0;
  if (frequency === 'Monthly') return today.endsWith('-01');
  return false;
}

export async function runAutoRevaluation(
  deps: AutoRevaluationDeps,
  today: string = companyToday(deps.now?.()),
): Promise<{ id: string; status: string } | null> {
  const connection = deps.database();
  const company = await readCompany(connection);
  const frequency = company.autoErrFrequency;
  if (!company.autoExchangeRateRevaluation || !frequency) return null;
  if (!isDue(frequency, today)) return null;
  // `err.posting_date = nowdate()`: the day the job runs.
  const end = today;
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
