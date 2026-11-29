import { randomUUID } from 'node:crypto';

import type { DatabaseConnection } from '@nocobase/db';
import type { Knex } from 'knex';

import type { DocumentRules } from '../documents/rules.js';
import type { AccountingMailer } from './accounting-mail.js';
import { companyToday } from './company-today.js';
import type {
  DeferredBooking,
  DeferredError,
  DeferredRun,
} from './deferred-booking.js';
import { AccountingError } from './errors.js';
import {
  PROCESS_DEFERRED_COLLECTION,
  type DeferredType,
} from './deferred-types.js';
import { dateText, text } from './records.js';

type Row = Record<string, unknown>;

/** process_deferred_accounting.py `validate`: the end date is not before the start date; the posting date is the day it is made. */
export function processDeferredRules(): DocumentRules {
  return {
    beforeCreate: (_context, values) => {
      if (!dateText(values.postingDate)) values.postingDate = companyToday();
      return Promise.resolve();
    },
    lines: (_context, change) => {
      const pick = (name: string): unknown =>
        name in change.values ? change.values[name] : change.before?.[name];
      const start = dateText(pick('startDate'));
      const end = dateText(pick('endDate'));
      if (start && end && end < start)
        throw new AccountingError(
          'ACCOUNTING_DEFERRED_PROCESS_DATES',
          'End date cannot be before start date.',
          'endDate',
        );
      return Promise.resolve();
    },
  };
}

export interface ProcessDeferredDeps {
  readonly booking: () => DeferredBooking;
  readonly connection: () => DatabaseConnection;
  readonly mailer?: () => AccountingMailer;
}

/** Writes the outcome of a run on its `deferredRuns` row, made for a run a person made by hand when no job claimed one. */
async function recordRun(
  tx: DatabaseConnection,
  run: DeferredRun,
  outcome: {
    readonly status: string;
    readonly booked: number;
    readonly errors: readonly DeferredError[];
  },
): Promise<void> {
  const knex = await tx.client<Knex>();
  const values = {
    status: outcome.status,
    booked: outcome.booked,
    errors: outcome.errors.length ? JSON.stringify(outcome.errors) : null,
    finished_at: new Date(),
  };
  const updated = await knex('deferred_runs')
    .where({ process_id: run.id })
    .update(values);
  if (updated) return;
  const id = randomUUID();
  await knex('deferred_runs').insert({
    id,
    lock_key: `manual:${run.id}`,
    source: 'manual',
    type: run.type,
    start_date: run.startDate,
    end_date: run.endDate,
    process_id: run.id,
    notes: null,
    started_at: new Date(),
    ...values,
  });
}

/** What the approval and the cancellation of a run do (process_deferred_accounting.py `on_submit`, `on_cancel`). */
export function processDeferredOnStep(deps: ProcessDeferredDeps): (
  tx: DatabaseConnection,
  step: {
    readonly id: string;
    readonly to: string;
    readonly actorId: string;
  },
) => Promise<void> {
  return async (tx, step) => {
    if (step.to === 'cancelled') {
      await deps.booking().cancel(tx, { id: step.id, actorId: step.actorId });
      const knex = await tx.client<Knex>();
      await knex('deferred_runs')
        .where({ process_id: step.id })
        .update({ status: 'cancelled', finished_at: new Date() });
      return;
    }
    if (step.to !== 'approved') return;
    const row = await tx.query
      .selectFrom(PROCESS_DEFERRED_COLLECTION)
      .selectAll()
      .where('id', '=', step.id)
      .executeTakeFirst<Row>();
    if (!row) return;
    const run: DeferredRun = {
      id: step.id,
      type: String(row.type) as DeferredType,
      startDate: dateText(row.startDate)!,
      endDate: dateText(row.endDate)!,
      postingDate: dateText(row.postingDate) ?? dateText(row.endDate)!,
      account: text(row.account),
      actorId: step.actorId,
    };
    const result = await deps.booking().book(tx, run);
    await recordRun(tx, run, {
      status: result.errors.length ? 'partial' : 'done',
      booked: result.booked,
      errors: result.errors,
    });
    const owner = text(row.createdById) ?? step.actorId;
    tx.afterCommit(async () => {
      const errors = [...result.errors];
      if (result.journals.length)
        errors.push(
          ...(await deps
            .booking()
            .makeJournals(deps.connection(), run, result.journals)),
        );
      if (!errors.length) return;
      await settleAfterCommit(
        deps,
        run,
        text(row.number) ?? run.id,
        owner,
        errors,
      );
    });
  };
}

/** After the commit: the errors of the journals are put on the run's row, and the person who made the run is told. Never throws. */
export async function settleAfterCommit(
  deps: ProcessDeferredDeps,
  run: DeferredRun,
  number: string,
  owner: string,
  errors: readonly DeferredError[],
): Promise<void> {
  try {
    const connection = deps.connection();
    const knex = await connection.client<Knex>();
    await knex('deferred_runs')
      .where({ process_id: run.id })
      .update({ status: 'partial', errors: JSON.stringify(errors) });
    const mailer = deps.mailer?.();
    if (!mailer) return;
    const user = await connection.query
      .selectFrom('user')
      .select(['email'])
      .where('id', '=', owner)
      .executeTakeFirst<Row>();
    await mailer.toPerson('deferredFailed', {
      key: `${run.id}`,
      referenceId: run.id,
      userId: owner,
      address: text(user?.email),
      values: {
        number,
        type: run.type === 'income' ? 'revenue' : 'expense',
        endDate: run.endDate,
        count: String(errors.length),
        errors: errors
          .slice(0, 20)
          .map((error) => `${error.voucher} ${error.period}: ${error.message}`)
          .join('\n'),
      },
      path: `/accounting/process-deferred/${run.id}`,
    });
  } catch {
    // A notice is not worth a failed run.
  }
}
