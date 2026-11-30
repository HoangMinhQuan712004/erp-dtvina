import { AsyncLocalStorage } from 'node:async_hooks';

import type { DatabaseConnection } from '@nocobase/db';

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
import { readSettings } from './settings.js';

type Row = Record<string, unknown>;

/**
 * Marks the runs the system makes itself (the monthly job, `deferred-auto.ts`): they use a Process Deferred Accounting
 * document as their vehicle, which ERPNext's job does not (it converts the entries directly). The refusal below is for a person.
 */
const systemRun = new AsyncLocalStorage<true>();
export const asSystemDeferredRun = <T>(work: () => Promise<T>): Promise<T> =>
  systemRun.run(true, work);

/**
 * process_deferred_accounting.js `validate`: "Manual entry cannot be created! Disable automatic entry for deferred accounting in
 * accounts settings and try again". ERPNext throws it whenever the document is saved or approved by hand while the setting is on.
 */
async function refuseManualWhenAutomatic(tx: DatabaseConnection): Promise<void> {
  if (systemRun.getStore()) return;
  const settings = await readSettings(tx);
  if (!settings.automaticallyProcessDeferredAccountingEntry) return;
  throw new AccountingError(
    'ACCOUNTING_DEFERRED_PROCESS_MANUAL',
    'Manual entry cannot be created! Disable automatic entry for deferred accounting in accounts settings and try again.',
  );
}

/** process_deferred_accounting.py `validate`: the end date is not before the start date; the posting date is the day it is made. */
export function processDeferredRules(): DocumentRules {
  return {
    beforeCreate: (_context, values) => {
      if (!dateText(values.postingDate)) values.postingDate = companyToday();
      return Promise.resolve();
    },
    lines: async (context, change) => {
      await refuseManualWhenAutomatic(context.tx);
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
    },
  };
}

export interface ProcessDeferredDeps {
  readonly booking: () => DeferredBooking;
  readonly connection: () => DatabaseConnection;
  readonly mailer?: () => AccountingMailer;
  /** The system administrators: the people `send_mail(deferred_process)` of ERPNext writes to (its System Managers). */
  readonly administrators?: () => Promise<readonly { id: string; email: string | null }[]>;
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
      return;
    }
    if (step.to !== 'approved') return;
    await refuseManualWhenAutomatic(tx);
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
    // The mail is the only thing left for after the commit (`send_mail(deferred_process)`): the entries and the journals are made above.
    if (result.errors.length)
      tx.afterCommit(async () => {
        await settleAfterCommit(
          deps,
          run,
          text(row.number) ?? run.id,
          result.errors,
        );
      });
  };
}

/**
 * After the commit: the system administrators are told of the rows that could not be booked (`send_mail(deferred_process)`,
 * deferred_revenue.py:145-146 and 594-602 write to the System Managers; ERPNext also logs each error). Never throws.
 */
export async function settleAfterCommit(
  deps: ProcessDeferredDeps,
  run: DeferredRun,
  number: string,
  errors: readonly DeferredError[],
): Promise<void> {
  try {
    const mailer = deps.mailer?.();
    if (!mailer) return;
    const values = {
      number,
      type: run.type === 'income' ? 'revenue' : 'expense',
      endDate: run.endDate,
      count: String(errors.length),
      errors: errors
        .slice(0, 20)
        .map((error) => `${error.voucher} ${error.period}: ${error.message}`)
        .join('\n'),
    };
    for (const person of (await deps.administrators?.()) ?? []) {
      await mailer.toPerson('deferredFailed', {
        key: `${run.id}:${person.id}`,
        referenceId: run.id,
        userId: person.id,
        address: person.email,
        values,
        path: `/accounting/process-deferred/${run.id}`,
      });
    }
  } catch {
    // A notice is not worth a failed run.
  }
}
