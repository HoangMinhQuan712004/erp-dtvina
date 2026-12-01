import { randomUUID } from 'node:crypto';

import type { DatabaseConnection, DatabaseManager } from '@nocobase/db';
import type { Knex } from 'knex';

import { docKey, type DocumentRegistry } from '../documents/registry.js';
import { lockEntries } from '../process/progress.js';
import { AccountingError } from './errors.js';
import { readFieldnames } from './dimension-schema.js';
import { clearResultCache } from './reports/result-cache.js';
import { GL_TABLE, glRow, insertGl, newId, type GlRow } from './ledger-sql.js';
import { PCV_TYPE, findClosedPeriod } from './period.js';
import { precisionOf, roundWith } from './posting-math.js';
import type { GuardContext, PostingGuards } from './posting-types.js';
import { NO_GUARDS } from './posting-types.js';
import { dateText, flag, text } from './records.js';
import { readCompany } from './company.js';
import { readSettings } from './settings.js';

/**
 * The period closing voucher (accounts/doctype/period_closing_voucher, process_period_closing_voucher and account_closing_balance;
 * docs/design/accounting-fields/gd2-so-ky-chieu.md 1.3 to 1.6). Closing a period moves the Profit and Loss balances of the period
 * into one equity account with entries dated its last day, and writes the **closing balance** of every account (cumulative, one row
 * per account, cost centre, project, finance book, flag and dimension), which the reports read instead of summing the whole ledger.
 *
 * erp2 runs ERPNext's non-legacy path (decision 1 of the coordinator, 2026-11-28): approving the voucher creates a
 * `processPeriodClosingVouchers` row with **one row per day and report type**, a job computes each day (an atomic claim, one short
 * transaction a day, idempotent), and when every day is computed one transaction writes the entries, the closing balances and the
 * status. A process that dies leaves its claimed day `running`; a claim older than `pcvJobTimeout` is taken again by whichever process
 * sweeps next (the follow-up of the approval, or the schedule `erp2.accounting-pcv`), so nothing is stuck and two processes never
 * compute a day twice at the same time. The legacy switch `use_legacy_controller_for_pcv` is not built.
 */

export const PCV_TABLE = 'period_closing_vouchers';
export const PROCESS_TABLE = 'process_period_closing_vouchers';
export const DETAIL_TABLE = 'process_period_closing_voucher_details';
export const ACB_TABLE = 'account_closing_balances';
export const PCV_STATUSES = ['inProgress', 'completed', 'failed'] as const;
/** `cancel_gl_entries`: above this many live entries ERPNext cancels in the background. */
export const CANCEL_INLINE_LIMIT = 5_000;
/** A day that failed this many times stops the voucher: it is `failed` with the error, as `run_and_record_failure`. */
export const MAX_DAY_ATTEMPTS = 3;
/**
 * The key of a closing balance row: ERPNext's three fixed dimensions, then the column of every accounting dimension
 * (`get_dimensions`; read from the dimension table each time a day or a voucher is processed, so a dimension made since is in).
 */
const FIXED_KEY_COLUMNS = ['cost_center', 'finance_book', 'project'] as const;
const dimensionColumnsOf = async (
  connection: DatabaseConnection,
): Promise<string[]> =>
  (await readFieldnames(connection)).map((dimension) => dimension.fieldname);

type Row = Record<string, unknown>;
const num = (value: unknown): number => {
  const result = Number(value ?? 0);
  return Number.isFinite(result) ? result : 0;
};
const str = (value: unknown): string =>
  typeof value === 'string'
    ? value
    : typeof value === 'number' || typeof value === 'bigint'
      ? String(value)
      : '';
/** A knex statement read as one row, or as rows: knex rows are untyped. */
const oneRow = async (query: PromiseLike<unknown>): Promise<Row | undefined> =>
  (await query) as Row | undefined;
const manyRows = async (query: PromiseLike<unknown>): Promise<Row[]> =>
  (await query) as Row[];

/** One closing line of a day: what `process_individual_date` saves per (account, dimensions). */
export interface DayBalance {
  readonly account: string;
  readonly cost_center: string | null;
  readonly finance_book: string | null;
  readonly project: string | null;
  readonly debit: number;
  readonly credit: number;
  readonly debit_in_account_currency: number;
  readonly credit_in_account_currency: number;
  readonly account_currency: string | null;
  /** The value of each accounting dimension, by the column it adds. */
  readonly [dimension: string]: string | number | null;
}

export interface PcvRecord {
  readonly id: string;
  readonly number: string | null;
  readonly status: string;
  readonly fiscalYear: string;
  readonly closingAccountHead: string;
  readonly remarks: string | null;
  readonly periodStartDate: string;
  readonly periodEndDate: string;
  readonly gleProcessingStatus: string | null;
}

function pcvOf(row: Row): PcvRecord {
  return {
    id: str(row.id),
    number: text(row.number),
    status: str(row.status),
    fiscalYear: str(row.fiscal_year ?? row.fiscalYear),
    closingAccountHead: str(row.closing_account_head ?? row.closingAccountHead),
    remarks: text(row.remarks),
    periodStartDate:
      dateText(row.period_start_date ?? row.periodStartDate) ?? '',
    periodEndDate: dateText(row.period_end_date ?? row.periodEndDate) ?? '',
    gleProcessingStatus: text(
      row.gle_processing_status ?? row.gleProcessingStatus,
    ),
  };
}

/** The days from `start` to `end`, both included, as `YYYY-MM-DD`. */
export function daysBetween(start: string, end: string): string[] {
  const days: string[] = [];
  for (
    let at = Date.parse(`${start}T00:00:00Z`),
      last = Date.parse(`${end}T00:00:00Z`);
    at <= last;
    at += 86_400_000
  )
    days.push(new Date(at).toISOString().slice(0, 10));
  return days;
}
const addDays = (day: string, count: number): string =>
  new Date(Date.parse(`${day}T00:00:00Z`) + count * 86_400_000)
    .toISOString()
    .slice(0, 10);

// ---------------------------------------------------------------------------------------------------------------------
// The guard: validate_against_pcv

/**
 * `validate_against_pcv` (services/gl_validator.py:137), step 8 of the posting path: no entry dated on or before the last day of
 * the latest approved voucher, and no opening entry once a voucher is approved. In an immutable ledger the posting path hands it
 * the day of the cancellation (the day the reversal is written), as `make_reverse_gl_entries` does.
 */
export function createPeriodClosingGuards(
  base: PostingGuards = NO_GUARDS,
): PostingGuards {
  return {
    ...base,
    validatePeriodClosing: async (
      context: GuardContext,
      postingDate: string,
      isOpening: boolean,
    ) => {
      await base.validatePeriodClosing(context, postingDate, isOpening);
      await assertBooksOpen(context.connection, postingDate, isOpening);
    },
  };
}

export async function lastClosedDate(
  connection: DatabaseConnection,
): Promise<string | null> {
  const knex = await connection.client<Knex>();
  const row = await oneRow(
    knex(PCV_TABLE)
      .where('status', 'approved')
      .max({ last: 'period_end_date' })
      .first(),
  );
  return dateText(row?.last);
}

export async function assertBooksOpen(
  connection: DatabaseConnection,
  postingDate: string,
  isOpening: boolean,
): Promise<void> {
  if (isOpening) {
    const knex = await connection.client<Knex>();
    const any = await oneRow(
      knex(PCV_TABLE).where('status', 'approved').first('id'),
    );
    if (any)
      throw new AccountingError(
        'ACCOUNTING_PERIOD_CLOSING_OPENING',
        'A Period Closing Voucher is already submitted and an Opening Entry can no longer be created.',
        'isOpening',
      );
  }
  const last = await lastClosedDate(connection);
  if (last && postingDate <= last)
    throw new AccountingError(
      'ACCOUNTING_PERIOD_CLOSING_BOOKS',
      `Books have been closed until the period ending on ${last}. You cannot create/amend any accounting entries until this date.`,
      undefined,
      { closedUntil: last, postingDate },
    );
}

// ---------------------------------------------------------------------------------------------------------------------
// validate

export interface PcvChecks {
  /** The person may write to frozen accounts and to the books before the frozen date. */
  readonly bypassFrozen: boolean;
}

/**
 * `PeriodClosingVoucher.validate` (:62-68) in ERPNext's order: the dates, the previous period, no later voucher, the closing
 * account and its currency, the frozen date. It runs when the voucher is saved and again when it is approved, as ERPNext's
 * `validate` runs on submit. `self` is the voucher's own id when it already exists (it never counts against itself).
 */
export async function validatePcv(
  tx: DatabaseConnection,
  pcv: Omit<PcvRecord, 'id' | 'number' | 'status' | 'gleProcessingStatus'> & {
    id?: string;
  },
  checks: PcvChecks,
): Promise<void> {
  const knex = await tx.client<Knex>();
  const others = () => {
    const query = knex(PCV_TABLE).where('status', 'approved');
    if (pcv.id) void query.whereNot('id', pcv.id);
    return query;
  };
  // 1. validate_start_and_end_date.
  const year = await oneRow(
    knex('fiscal_years')
      .where('id', pcv.fiscalYear)
      .first('year_start_date', 'year_end_date'),
  );
  if (!year)
    throw new AccountingError(
      'ACCOUNTING_PCV_DATES',
      `Fiscal Year ${pcv.fiscalYear} does not exist.`,
      'fiscalYear',
    );
  const yearStart = dateText(year.year_start_date) ?? '';
  const yearEnd = dateText(year.year_end_date) ?? '';
  const previousInYear = dateText(
    (
      await oneRow(
        others()
          .where('fiscal_year', pcv.fiscalYear)
          .max({ last: 'period_end_date' })
          .first(),
      )
    )?.last,
  );
  const validStart = previousInYear ? addDays(previousInYear, 1) : yearStart;
  if (pcv.periodStartDate !== validStart)
    throw new AccountingError(
      'ACCOUNTING_PCV_START_DATE',
      `Period Start Date must be ${validStart}.`,
      'periodStartDate',
      { validStart },
    );
  if (pcv.periodStartDate > pcv.periodEndDate)
    throw new AccountingError(
      'ACCOUNTING_PCV_DATES',
      'Period Start Date cannot be greater than Period End Date.',
      'periodStartDate',
    );
  if (pcv.periodEndDate > yearEnd)
    throw new AccountingError(
      'ACCOUNTING_PCV_DATES',
      'Period End Date cannot be greater than Fiscal Year End Date.',
      'periodEndDate',
      { yearEnd },
    );
  // 2. check_if_previous_period_closed.
  const last = await oneRow(
    others()
      .where('period_end_date', '<', pcv.periodStartDate)
      .orderBy('period_end_date', 'desc')
      .first('id', 'number', 'period_end_date', 'gle_processing_status'),
  );
  if (last && text(last.gle_processing_status) !== 'completed')
    throw new AccountingError(
      'ACCOUNTING_PCV_PREVIOUS_NOT_COMPLETED',
      `Period Closing Voucher ${text(last.number) ?? str(last.id)} has GL Entry Processing Status ${text(last.gle_processing_status) ?? ''}. Complete or cancel it before closing the next period.`,
      undefined,
      { voucher: text(last.number) ?? str(last.id) },
    );
  const lastClosed = last ? dateText(last.period_end_date) : null;
  if (!(lastClosed && addDays(lastClosed, 1) === pcv.periodStartDate)) {
    // get_first_unclosed_date: the first live, non-opening entry that no voucher has closed.
    const unclosed = knex(GL_TABLE)
      .where('is_cancelled', false)
      .where('is_opening', false)
      .whereNot('voucher_type', PCV_TYPE)
      .orderBy('posting_date')
      .first('posting_date');
    if (lastClosed)
      void unclosed
        .where('posting_date', '>=', addDays(lastClosed, 1))
        .where('posting_date', '<=', addDays(pcv.periodStartDate, -1));
    else void unclosed.where('posting_date', '<', pcv.periodStartDate);
    const first = await oneRow(unclosed);
    if (first) {
      const from = lastClosed
        ? addDays(lastClosed, 1)
        : (dateText(first.posting_date) ?? '');
      throw new AccountingError(
        'ACCOUNTING_PCV_PREVIOUS_NOT_CLOSED',
        `Previous period is not closed. Close the period from ${from} first.`,
        'periodStartDate',
        { from },
      );
    }
  }
  // 3. block_if_future_closing_voucher_exists.
  const future = await oneRow(
    others()
      .where('period_end_date', '>', pcv.periodEndDate)
      .first('id', 'number'),
  );
  if (future)
    throw new AccountingError(
      'ACCOUNTING_PCV_LATER_EXISTS',
      `You cannot create this document because another Period Closing Entry ${text(future.number) ?? str(future.id)} exists after ${pcv.periodEndDate}.`,
      undefined,
      {
        voucher: text(future.number) ?? str(future.id),
        after: pcv.periodEndDate,
      },
    );
  // 4. check_closing_account, check_closing_account_currency.
  const account = await oneRow(
    knex('accounts')
      .where('id', pcv.closingAccountHead)
      .first(
        'root_type',
        'is_group',
        'active',
        'account_currency',
        'freeze_account',
      ),
  );
  const closing = 'closingAccountHead';
  if (!account || !['liability', 'equity'].includes(str(account.root_type)))
    throw new AccountingError(
      'ACCOUNTING_PCV_CLOSING_ACCOUNT',
      'Closing Account must be of type Liability / Equity.',
      closing,
    );
  if (flag(account.is_group))
    throw new AccountingError(
      'ACCOUNTING_PCV_CLOSING_ACCOUNT',
      'Closing Account cannot be a group account.',
      closing,
    );
  if (!flag(account.active))
    throw new AccountingError(
      'ACCOUNTING_PCV_CLOSING_ACCOUNT',
      'Closing Account is disabled.',
      closing,
    );
  if (str(account.freeze_account) === 'yes' && !checks.bypassFrozen)
    throw new AccountingError(
      'ACCOUNTING_PCV_CLOSING_ACCOUNT',
      'Closing Account is frozen.',
      closing,
    );
  const company = await readCompany(tx);
  const currency = text(account.account_currency) ?? company.defaultCurrency;
  if (currency !== company.defaultCurrency)
    throw new AccountingError(
      'ACCOUNTING_PCV_CLOSING_ACCOUNT_CURRENCY',
      `Currency of the Closing Account must be ${company.defaultCurrency}.`,
      closing,
    );
  // 5. validate_accounts_not_frozen: check_freezing_date(period_end_date).
  const frozenTill = company.accountsFrozenTillDate;
  if (frozenTill && !checks.bypassFrozen && pcv.periodEndDate <= frozenTill)
    throw new AccountingError(
      'ACCOUNTING_FROZEN_POSTING',
      `You are not authorized to add or update entries dated on or before ${frozenTill}.`,
      'periodEndDate',
      { frozenTillDate: frozenTill, postingDate: pcv.periodEndDate },
    );
}

/**
 * `get_period_start_end_date` (period_closing_voucher.py:891): the start of the next period of a fiscal year (the day after the
 * latest approved voucher of that year, else the year's first day) and the end of the year.
 */
export async function periodDefaults(
  connection: DatabaseConnection,
  fiscalYear: string,
): Promise<{ periodStartDate: string; periodEndDate: string } | null> {
  const knex = await connection.client<Knex>();
  const year = await oneRow(
    knex('fiscal_years')
      .where('id', fiscalYear)
      .first('year_start_date', 'year_end_date'),
  );
  if (!year) return null;
  const previous = dateText(
    (
      await oneRow(
        knex(PCV_TABLE)
          .where({ status: 'approved', fiscal_year: fiscalYear })
          .max({ last: 'period_end_date' })
          .first(),
      )
    )?.last,
  );
  return {
    periodStartDate: previous
      ? addDays(previous, 1)
      : (dateText(year.year_start_date) ?? ''),
    periodEndDate: dateText(year.year_end_date) ?? '',
  };
}

// ---------------------------------------------------------------------------------------------------------------------
// The service

export interface PeriodClosingDeps {
  readonly database: DatabaseManager;
  readonly registry: DocumentRegistry;
  /** The clock; the tests set it. */
  readonly now?: () => Date;
}

export interface Progress {
  readonly status: string;
  readonly done: number;
  readonly total: number;
  readonly days: readonly {
    readonly date: string;
    readonly reportType: string;
    readonly parentField: string;
    readonly status: string;
    readonly attempts: number;
  }[];
}

export class PeriodClosingService {
  constructor(private readonly deps: PeriodClosingDeps) {}

  private now(): Date {
    return this.deps.now?.() ?? new Date();
  }

  private get connection(): DatabaseConnection {
    return this.deps.database.connection();
  }

  /** `on_submit`: the voucher is `inProgress`, the process and its day rows are made (`populate_processing_tables`). */
  async start(
    tx: DatabaseConnection,
    id: string,
    checks: PcvChecks,
  ): Promise<void> {
    const knex = await tx.client<Knex>();
    await lockEntries(tx, [docKey(PCV_TYPE, id)]);
    const pcv = await this.read(knex, id);
    await validatePcv(tx, pcv, checks);
    const now = this.now();
    await knex(PCV_TABLE)
      .where('id', id)
      .update({ gle_processing_status: 'inProgress', error_message: null });
    const processId = newId();
    await knex(PROCESS_TABLE).insert({
      id: processId,
      parent_pcv: id,
      status: 'queued',
      created_at: now,
      updated_at: now,
    });
    const days: Row[] = [];
    let sort = 0;
    for (const date of daysBetween(pcv.periodStartDate, pcv.periodEndDate))
      for (const reportType of ['profitAndLoss', 'balanceSheet'])
        days.push({
          id: newId(),
          document_id: processId,
          sort: sort++,
          parent_field: 'normal',
          processing_date: date,
          status: 'queued',
          report_type: reportType,
          attempts: 0,
        });
    // `generate_opening_balances_dates`: the first voucher of the company also counts the opening entries, every day the ledger holds.
    if (await this.isFirst(knex, id)) {
      const range = await oneRow(
        knex(GL_TABLE)
          .min({ first: 'posting_date' })
          .max({ last: 'posting_date' })
          .first(),
      );
      const first = dateText(range?.first);
      const last = dateText(range?.last);
      if (first && last)
        for (const date of daysBetween(first, last))
          days.push({
            id: newId(),
            document_id: processId,
            sort: sort++,
            parent_field: 'opening',
            processing_date: date,
            status: 'queued',
            report_type: 'balanceSheet',
            attempts: 0,
          });
    }
    for (let at = 0; at < days.length; at += 500)
      await knex(DETAIL_TABLE).insert(days.slice(at, at + 500));
    await knex(PROCESS_TABLE)
      .where('id', processId)
      .update({ status: 'running' });
  }

  private async isFirst(knex: Knex, id: string): Promise<boolean> {
    const first = await oneRow(
      knex(PCV_TABLE)
        .where('status', 'approved')
        .orderBy('period_end_date')
        .first('id'),
    );
    return !first || str(first.id) === id;
  }

  private async read(knex: Knex, id: string): Promise<PcvRecord> {
    const row = await oneRow(knex(PCV_TABLE).where('id', id).first());
    if (!row) throw new Error(`Period Closing Voucher ${id} does not exist.`);
    return pcvOf(row);
  }

  /**
   * Runs what is left of a voucher's process: claims a day, computes it, and when no day is left, summarises. Every process may call
   * it at once. Returns true when the voucher is `completed` (by this call or before).
   */
  async run(id: string): Promise<boolean> {
    const knex = await this.connection.client<Knex>();
    const proc = await oneRow(
      knex(PROCESS_TABLE).where('parent_pcv', id).first(),
    );
    if (!proc) return false;
    for (;;) {
      const status = str(
        (
          await oneRow(
            knex(PROCESS_TABLE).where('id', str(proc.id)).first('status'),
          )
        )?.status,
      );
      if (status !== 'running' && status !== 'queued')
        return status === 'completed';
      const claim = await this.claimDay(
        str(proc.id),
        await this.timeoutSeconds(),
      );
      if (!claim) break;
      try {
        await this.computeDay(claim);
      } catch (error) {
        await this.recordFailure(id, str(proc.id), claim.id, error);
        return false;
      }
    }
    const left = (await knex(DETAIL_TABLE)
      .where('document_id', str(proc.id))
      .whereNot('status', 'completed')
      .count({ n: '*' })
      .first()) as { n?: unknown };
    if (num(left.n) > 0) return false;
    try {
      return await this.deps.database
        .connection()
        .transaction((tx) => this.summarize(tx, id));
    } catch (error) {
      await this.recordFailure(id, str(proc.id), null, error);
      return false;
    }
  }

  private async timeoutSeconds(): Promise<number> {
    const settings = await oneRow(
      (await this.connection.client<Knex>())('account_settings')
        .where('id', 'main')
        .first('pcv_job_timeout'),
    );
    return num(settings?.pcv_job_timeout) || 3600;
  }

  /** An atomic claim: the next queued day, or one `running` for longer than the timeout (its process died). */
  private async claimDay(
    processId: string,
    timeoutSeconds: number,
  ): Promise<{
    id: string;
    date: string;
    reportType: string;
    parentField: string;
  } | null> {
    const knex = await this.connection.client<Knex>();
    const stale = new Date(this.now().getTime() - timeoutSeconds * 1000);
    for (let attempt = 0; attempt < 5; attempt += 1) {
      const next = await oneRow(
        knex(DETAIL_TABLE)
          .where('document_id', processId)
          .where(function () {
            this.where('status', 'queued').orWhere(function () {
              this.where('status', 'running').where('claimed_at', '<', stale);
            });
          })
          .orderBy('sort')
          .first(),
      );
      if (!next) return null;
      const claimedAt = this.now();
      // The condition repeats what was read, so a second process that read the same row updates nothing.
      const changed = await knex(DETAIL_TABLE)
        .where('id', str(next.id))
        .where('status', str(next.status))
        .where(function () {
          if (next.claimed_at === null || next.claimed_at === undefined)
            this.whereNull('claimed_at');
          else this.where('claimed_at', next.claimed_at as Date);
        })
        .update({
          status: 'running',
          claimed_at: claimedAt,
          attempts: num(next.attempts) + 1,
        });
      if (changed === 1)
        return {
          id: str(next.id),
          date: dateText(next.processing_date) ?? '',
          reportType: str(next.report_type),
          parentField: str(next.parent_field),
        };
    }
    return null;
  }

  /** `process_individual_date`: one day, one report type, grouped by account and dimensions, saved on the day row. */
  private async computeDay(day: {
    id: string;
    date: string;
    reportType: string;
    parentField: string;
  }): Promise<void> {
    const connection = this.connection;
    const knex = await connection.client<Knex>();
    const KEY_COLUMNS = [
      ...FIXED_KEY_COLUMNS,
      ...(await dimensionColumnsOf(connection)),
    ];
    const accounts = knex('accounts')
      .where('report_type', day.reportType)
      .select('id');
    const rows = await manyRows(
      knex(GL_TABLE)
        .select(['account', ...KEY_COLUMNS])
        .sum({
          debit: 'debit',
          credit: 'credit',
          dac: 'debit_in_account_currency',
          cac: 'credit_in_account_currency',
        })
        .max({ account_currency: 'account_currency' })
        .where('is_cancelled', false)
        .whereNot('voucher_type', PCV_TYPE)
        .where('posting_date', day.date)
        .where('is_opening', day.parentField === 'opening')
        .whereIn('account', accounts)
        .groupBy(['account', ...KEY_COLUMNS]),
    );
    const balances: DayBalance[] = rows.map((row) => ({
      account: str(row.account),
      cost_center: text(row.cost_center),
      finance_book: text(row.finance_book),
      project: text(row.project),
      ...Object.fromEntries(
        KEY_COLUMNS.filter((column) => !FIXED_KEY_COLUMNS.includes(column as never)).map((column) => [
          column,
          text(row[column]),
        ]),
      ),
      debit: num(row.debit),
      credit: num(row.credit),
      debit_in_account_currency: num(row.dac),
      credit_in_account_currency: num(row.cac),
      account_currency: text(row.account_currency),
    }));
    // Only the claim that still holds saves its result (the day may have been taken again after a timeout, or cancelled).
    await knex(DETAIL_TABLE)
      .where({ id: day.id, status: 'running' })
      .update({
        closing_balance: JSON.stringify(balances),
        status: 'completed',
      });
  }

  private async recordFailure(
    id: string,
    processId: string,
    dayId: string | null,
    error: unknown,
  ): Promise<void> {
    const knex = await this.connection.client<Knex>();
    const message = error instanceof Error ? error.message : String(error);
    if (dayId) {
      const attempts = num(
        (await oneRow(knex(DETAIL_TABLE).where('id', dayId).first('attempts')))
          ?.attempts,
      );
      // A day is computed again from nothing (it is idempotent): back to the queue until it has failed three times.
      if (attempts < MAX_DAY_ATTEMPTS) {
        await knex(DETAIL_TABLE)
          .where({ id: dayId, status: 'running' })
          .update({ status: 'queued', claimed_at: null });
        return;
      }
    }
    // `run_and_record_failure`: the voucher is `failed` with the error; a person cancels it and makes another.
    await knex(PCV_TABLE)
      .where('id', id)
      .where('gle_processing_status', 'inProgress')
      .update({
        gle_processing_status: 'failed',
        error_message: message.slice(0, 2000),
      });
    await knex(PROCESS_TABLE)
      .where('id', processId)
      .update({ status: 'paused', updated_at: this.now() });
  }

  /**
   * `summarize_and_post_ledger_entries`: one transaction under the voucher's lock writes the entries, the closing balances and the
   * status. It writes nothing twice: a voucher that is `completed`, cancelled or already holds entries is left as it is.
   */
  async summarize(tx: DatabaseConnection, id: string): Promise<boolean> {
    const knex = await tx.client<Knex>();
    const DIMENSIONS = await dimensionColumnsOf(tx);
    const KEY_COLUMNS = [...FIXED_KEY_COLUMNS, ...DIMENSIONS];
    await lockEntries(tx, [docKey(PCV_TYPE, id)]);
    const pcv = await this.read(knex, id);
    const proc = await oneRow(
      knex(PROCESS_TABLE).where('parent_pcv', id).first(),
    );
    if (!proc) return false;
    if (str(proc.status) === 'completed') return true;
    if (pcv.status !== 'approved' || str(proc.status) !== 'running')
      return false;
    if (pcv.gleProcessingStatus === 'completed') return true;
    const live = await oneRow(
      knex(GL_TABLE)
        .where({ voucher_type: PCV_TYPE, voucher_no: id, is_cancelled: false })
        .first('id'),
    );
    const existing = await oneRow(
      knex(ACB_TABLE).where('period_closing_voucher', id).first('id'),
    );
    if (live || existing)
      throw new Error(
        `Period Closing Voucher ${id} has already been processed.`,
      );
    const days = await manyRows(
      knex(DETAIL_TABLE).where('document_id', str(proc.id)).orderBy('sort'),
    );
    if (days.some((day) => str(day.status) !== 'completed')) return false;
    const company = await readCompany(tx);
    const settings = await readSettings(tx);
    const precision = precisionOf(company.defaultCurrency);
    const round = roundWith(settings.roundingMethod);
    const balancesOf = (
      reportType: string,
      fields: string[],
    ): Map<string, Bucket> => {
      const merged = new Map<string, Bucket>();
      for (const day of days) {
        if (
          str(day.report_type) !== reportType ||
          !fields.includes(str(day.parent_field))
        )
          continue;
        for (const line of JSON.parse(
          str(day.closing_balance) || '[]',
        ) as DayBalance[]) {
          const key = KEY_COLUMNS.map((column) => str(line[column])).join(
            '\u0001',
          );
          let bucket = merged.get(key);
          if (!bucket)
            merged.set(
              key,
              (bucket = { dimensions: line, accounts: new Map(), net: 0 }),
            );
          let sums = bucket.accounts.get(line.account);
          if (!sums)
            bucket.accounts.set(
              line.account,
              (sums = {
                debit: 0,
                credit: 0,
                dac: 0,
                cac: 0,
                currency: line.account_currency,
              }),
            );
          sums.debit += line.debit;
          sums.credit += line.credit;
          sums.dac += line.debit_in_account_currency;
          sums.cac += line.credit_in_account_currency;
          bucket.net += line.debit - line.credit;
        }
      }
      return merged;
    };
    const profitLoss = balancesOf('profitAndLoss', ['normal']);
    const balanceSheet = balancesOf('balanceSheet', ['normal', 'opening']);
    const closingCurrency =
      text(
        (
          await oneRow(
            knex('accounts')
              .where('id', pcv.closingAccountHead)
              .first('account_currency'),
          )
        )?.account_currency,
      ) ?? company.defaultCurrency;
    const lines: PcvLine[] = [];
    const closingLines: PcvLine[] = [];
    for (const bucket of profitLoss.values()) {
      for (const [account, sums] of bucket.accounts) {
        const balance = round(sums.debit - sums.credit, precision);
        if (!balance) continue;
        const balanceAc = round(sums.dac - sums.cac, precision);
        lines.push({
          account,
          currency: sums.currency ?? company.defaultCurrency,
          debit: balance < 0 ? -balance : 0,
          credit: balance > 0 ? balance : 0,
          debitAc: balanceAc < 0 ? -balanceAc : 0,
          creditAc: balanceAc > 0 ? balanceAc : 0,
          dimensions: bucket.dimensions,
          flag: true,
        });
      }
      const net = round(bucket.net, precision);
      if (net)
        closingLines.push({
          account: pcv.closingAccountHead,
          currency: closingCurrency,
          debit: net > 0 ? net : 0,
          credit: net < 0 ? -net : 0,
          debitAc: net > 0 ? net : 0,
          creditAc: net < 0 ? -net : 0,
          dimensions: bucket.dimensions,
          flag: true,
        });
    }
    const entries = [...lines, ...closingLines];
    const createdAt = this.now();
    const fiscalYear = pcv.fiscalYear;
    if (entries.length)
      await insertGl(
        tx,
        entries.map((line, index) =>
          glRow({
            line: {
              account: line.account,
              debit: line.debit,
              credit: line.credit,
              accountCurrency: line.currency ?? company.defaultCurrency,
              debitInAccountCurrency: line.debitAc,
              creditInAccountCurrency: line.creditAc,
              transactionCurrency: company.defaultCurrency,
              transactionExchangeRate: 1,
              debitInTransactionCurrency: line.debit,
              creditInTransactionCurrency: line.credit,
              partyType: null,
              party: null,
              costCenter: line.dimensions.cost_center,
              project: line.dimensions.project,
              dimensions: Object.fromEntries(
                DIMENSIONS.map((column) => [column, text(line.dimensions[column])]),
              ),
              against: null,
              againstVoucherType: null,
              againstVoucher: null,
              voucherDetailNo: null,
              remarks: pcv.remarks,
              isOpening: false,
              isAdvance: false,
              dueDate: null,
              financeBook: line.dimensions.finance_book,
            },
            postingDate: pcv.periodEndDate,
            fiscalYear,
            voucherType: PCV_TYPE,
            voucherNo: id,
            voucherNumber: pcv.number,
            voucherSubtype: null,
            isCancelled: false,
            sort: index,
            createdAt,
          }),
        ),
      );
    // make_closing_entries: this voucher's lines (P&L reversal flag 1, its mirror flag 0, balance sheet, closing account), plus
    // every row of the voucher before it, merged by (account, currency, cost centre, project, finance book, flag, dimensions).
    const merged = new Map<string, ClosingRow>();
    const add = (
      account: string,
      currency: string | null,
      dimensions: DayBalance,
      flagValue: boolean,
      amounts: { debit: number; credit: number; dac: number; cac: number },
    ): void => {
      const key = [
        account,
        str(currency),
        str(dimensions.cost_center),
        str(dimensions.project),
        str(dimensions.finance_book),
        flagValue ? '1' : '0',
        ...DIMENSIONS.map((column) => str(dimensions[column])),
      ].join('\u0001');
      const row = merged.get(key);
      if (row) {
        row.debit += amounts.debit;
        row.credit += amounts.credit;
        row.dac += amounts.dac;
        row.cac += amounts.cac;
      } else
        merged.set(key, {
          account,
          currency,
          dimensions,
          flag: flagValue,
          ...amounts,
        });
    };
    for (const line of lines) {
      add(line.account, line.currency, line.dimensions, true, {
        debit: line.debit,
        credit: line.credit,
        dac: line.debitAc,
        cac: line.creditAc,
      });
      add(line.account, line.currency, line.dimensions, false, {
        debit: line.credit,
        credit: line.debit,
        dac: line.creditAc,
        cac: line.debitAc,
      });
    }
    for (const bucket of balanceSheet.values())
      for (const [account, sums] of bucket.accounts)
        if (round(sums.debit - sums.credit, precision))
          add(account, sums.currency, bucket.dimensions, false, {
            debit: sums.debit,
            credit: sums.credit,
            dac: sums.dac,
            cac: sums.cac,
          });
    for (const line of closingLines)
      add(line.account, line.currency, line.dimensions, true, {
        debit: line.debit,
        credit: line.credit,
        dac: line.debitAc,
        cac: line.creditAc,
      });
    const previous = await oneRow(
      knex(PCV_TABLE)
        .where('status', 'approved')
        .where('period_end_date', '<', pcv.periodEndDate)
        .orderBy('period_end_date', 'desc')
        .first('id'),
    );
    if (previous)
      for (const row of await manyRows(
        knex(ACB_TABLE).where('period_closing_voucher', str(previous.id)),
      ))
        add(
          str(row.account),
          text(row.account_currency),
          Object.fromEntries(
            KEY_COLUMNS.map((column) => [column, text(row[column])]),
          ) as unknown as DayBalance,
          flag(row.is_period_closing_voucher_entry),
          {
            debit: num(row.debit),
            credit: num(row.credit),
            dac: num(row.debit_in_account_currency),
            cac: num(row.credit_in_account_currency),
          },
        );
    const closingRows: Row[] = [...merged.values()].map((row) => {
      const out: Row = {
        id: newId(),
        closing_date: pcv.periodEndDate,
        account: row.account,
        cost_center: row.dimensions.cost_center,
        debit: round(row.debit, precision),
        credit: round(row.credit, precision),
        account_currency: row.currency,
        debit_in_account_currency: round(row.dac, precision),
        credit_in_account_currency: round(row.cac, precision),
        project: row.dimensions.project,
        finance_book: row.dimensions.finance_book,
        period_closing_voucher: id,
        is_period_closing_voucher_entry: row.flag,
        debit_in_reporting_currency: null,
        credit_in_reporting_currency: null,
        reporting_currency_exchange_rate: null,
        created_at: createdAt,
      };
      for (const column of DIMENSIONS) out[column] = row.dimensions[column];
      return out;
    });
    // Chunks of 10,000 rows (`bulk_insert`), below the bind limit of every dialect.
    for (let at = 0; at < closingRows.length; at += 1_000)
      await knex(ACB_TABLE).insert(closingRows.slice(at, at + 1_000));
    clearResultCache();
    await knex(PROCESS_TABLE)
      .where('id', str(proc.id))
      .update({
        status: 'completed',
        pl_closing_balance: JSON.stringify(dictOf(profitLoss)),
        bs_closing_balance: JSON.stringify(dictOf(balanceSheet)),
        updated_at: createdAt,
      });
    await knex(PCV_TABLE)
      .where('id', id)
      .update({ gle_processing_status: 'completed', error_message: null });
    return true;
  }

  /**
   * `on_cancel`: nothing later may be closed, the frozen date applies, the process stops, and the entries are reversed on the last day
   * of the period (`reverse_closing_entries`) and the closing balances deleted. Up to 5,000 live entries it is done here, in the
   * step's transaction; above that the voucher stays `inProgress` and {@link finishCancel} (a follow-up of the cancel) does it.
   */
  async cancel(
    tx: DatabaseConnection,
    id: string,
    checks: PcvChecks & { readonly exemptedRoles?: readonly string[] },
  ): Promise<{ readonly done: boolean }> {
    const knex = await tx.client<Knex>();
    await lockEntries(tx, [docKey(PCV_TYPE, id)]);
    const pcv = await this.read(knex, id);
    const future = await oneRow(
      knex(PCV_TABLE)
        .where('status', 'approved')
        .where('period_end_date', '>', pcv.periodEndDate)
        .first('id', 'number'),
    );
    if (future)
      throw new AccountingError(
        'ACCOUNTING_PCV_LATER_EXISTS',
        `You cannot cancel this document because another Period Closing Entry ${text(future.number) ?? str(future.id)} exists after ${pcv.periodEndDate}.`,
        undefined,
        {
          voucher: text(future.number) ?? str(future.id),
          after: pcv.periodEndDate,
        },
      );
    // make_reverse_gl_entries: `validate_accounting_period` on the voucher's own type, at the last day of the period.
    const closed = await findClosedPeriod(tx, PCV_TYPE, pcv.periodEndDate);
    if (
      closed &&
      !(
        closed.exemptedRole &&
        checks.exemptedRoles?.includes(closed.exemptedRole)
      )
    )
      throw new AccountingError(
        'ACCOUNTING_PERIOD_CLOSED',
        `You cannot create or cancel any accounting entries within the closed Accounting Period ${closed.name}.`,
        undefined,
        { period: closed.name, postingDate: pcv.periodEndDate },
      );
    const company = await readCompany(tx);
    if (
      company.accountsFrozenTillDate &&
      !checks.bypassFrozen &&
      pcv.periodEndDate <= company.accountsFrozenTillDate
    )
      throw new AccountingError(
        'ACCOUNTING_FROZEN_CANCEL',
        `You are not authorized to cancel entries dated on or before ${company.accountsFrozenTillDate}.`,
        'periodEndDate',
        {
          frozenTillDate: company.accountsFrozenTillDate,
          postingDate: pcv.periodEndDate,
        },
      );
    const now = this.now();
    await knex(DETAIL_TABLE)
      .whereIn(
        'document_id',
        knex(PROCESS_TABLE).where('parent_pcv', id).select('id'),
      )
      .whereNot('status', 'completed')
      .update({ status: 'cancelled' });
    await knex(PROCESS_TABLE)
      .where('parent_pcv', id)
      .update({ status: 'cancelled', updated_at: now });
    await knex(PCV_TABLE)
      .where('id', id)
      .update({ gle_processing_status: 'inProgress' });
    const count = (await knex(GL_TABLE)
      .where({ voucher_type: PCV_TYPE, voucher_no: id, is_cancelled: false })
      .count({ n: '*' })
      .first()) as { n?: unknown };
    if (num(count.n) > CANCEL_INLINE_LIMIT) return { done: false };
    await this.reverseClosingEntries(tx, pcv);
    return { done: true };
  }

  /** The background half of a large cancel: reverses and deletes now, once (a second call finds nothing left to reverse). */
  async finishCancel(id: string): Promise<void> {
    await this.connection.transaction(async (tx) => {
      const knex = await tx.client<Knex>();
      await lockEntries(tx, [docKey(PCV_TYPE, id)]);
      const pcv = await this.read(knex, id);
      if (
        pcv.status !== 'cancelled' ||
        pcv.gleProcessingStatus !== 'inProgress'
      )
        return;
      await this.reverseClosingEntries(tx, pcv);
    });
  }

  /**
   * `make_reverse_gl_entries(posting_date = period_end_date)` then `delete_closing_entries`. A normal ledger marks the entries
   * cancelled and writes the cancelled mirror; an immutable one leaves them and writes live mirrors; both dated the last day of the
   * period (the voucher passes its own date, so the day of the cancellation does not apply to it).
   */
  private async reverseClosingEntries(
    tx: DatabaseConnection,
    pcv: PcvRecord,
  ): Promise<void> {
    const knex = await tx.client<Knex>();
    const settings = await readSettings(tx);
    const immutable = settings.enableImmutableLedger;
    const live = (await knex(GL_TABLE)
      .where({
        voucher_type: PCV_TYPE,
        voucher_no: pcv.id,
        is_cancelled: false,
      })
      .orderBy('sort')
      .orderBy('id')) as GlRow[];
    const createdAt = this.now();
    if (!immutable)
      await knex(GL_TABLE)
        .where({
          voucher_type: PCV_TYPE,
          voucher_no: pcv.id,
          is_cancelled: false,
        })
        .update({ is_cancelled: true });
    const base =
      live.reduce((max, row) => Math.max(max, num(row.sort)), -1) + 1;
    const mirrors = live.map((row, index) => ({
      ...row,
      id: randomUUID(),
      debit: row.credit,
      credit: row.debit,
      debit_in_account_currency: row.credit_in_account_currency,
      credit_in_account_currency: row.debit_in_account_currency,
      debit_in_transaction_currency: row.credit_in_transaction_currency,
      credit_in_transaction_currency: row.debit_in_transaction_currency,
      remarks: `On cancellation of ${pcv.number ?? pcv.id}`,
      is_cancelled: !immutable,
      posting_date: pcv.periodEndDate,
      sort: base + index,
      created_at: createdAt,
    }));
    await insertGl(tx, mirrors);
    await knex(ACB_TABLE).where('period_closing_voucher', pcv.id).delete();
    clearResultCache();
    await knex(PCV_TABLE)
      .where('id', pcv.id)
      .update({ gle_processing_status: 'completed' });
  }

  /** The vouchers whose process is not finished: what the schedule picks up again. */
  async unfinished(): Promise<string[]> {
    const knex = await this.connection.client<Knex>();
    const rows = await manyRows(
      knex(PROCESS_TABLE)
        .join(PCV_TABLE, `${PCV_TABLE}.id`, `${PROCESS_TABLE}.parent_pcv`)
        .whereIn(`${PROCESS_TABLE}.status`, ['queued', 'running'])
        .where(`${PCV_TABLE}.status`, 'approved')
        .where(`${PCV_TABLE}.gle_processing_status`, 'inProgress')
        .select(`${PCV_TABLE}.id as id`),
    );
    return rows.map((row) => str(row.id));
  }

  /** Cancels whose reversal waits for the background (more than 5,000 entries). */
  async unfinishedCancels(): Promise<string[]> {
    const knex = await this.connection.client<Knex>();
    const rows = await manyRows(
      knex(PCV_TABLE)
        .where({ status: 'cancelled', gle_processing_status: 'inProgress' })
        .select('id'),
    );
    return rows.map((row) => str(row.id));
  }

  /** What the schedule runs: every unfinished voucher is carried on, every large cancel finished. */
  async sweep(): Promise<void> {
    for (const id of await this.unfinished()) await this.run(id);
    for (const id of await this.unfinishedCancels())
      await this.finishCancel(id);
  }

  /** `pause_pcv_processing` / `resume_pcv_processing`: a failed voucher's days go back to the queue and it carries on. */
  async resume(id: string): Promise<boolean> {
    const knex = await this.connection.client<Knex>();
    const proc = await oneRow(
      knex(PROCESS_TABLE).where('parent_pcv', id).first(),
    );
    if (!proc) return false;
    const pcv = await this.read(knex, id);
    if (
      pcv.status !== 'approved' ||
      str(proc.status) === 'completed' ||
      str(proc.status) === 'cancelled'
    )
      return false;
    await knex(DETAIL_TABLE)
      .where('document_id', str(proc.id))
      .whereIn('status', ['running', 'paused'])
      .update({ status: 'queued', claimed_at: null, attempts: 0 });
    await knex(PROCESS_TABLE)
      .where('id', str(proc.id))
      .update({ status: 'running', updated_at: this.now() });
    await knex(PCV_TABLE)
      .where('id', id)
      .update({ gle_processing_status: 'inProgress', error_message: null });
    return true;
  }

  /** The dates a new voucher of a fiscal year starts with (`get_pcv_dates`). */
  defaults(fiscalYear: string) {
    return periodDefaults(this.connection, fiscalYear);
  }

  async progress(id: string): Promise<Progress | null> {
    const knex = await this.connection.client<Knex>();
    const proc = await oneRow(
      knex(PROCESS_TABLE).where('parent_pcv', id).first(),
    );
    if (!proc) return null;
    const days = await manyRows(
      knex(DETAIL_TABLE)
        .where('document_id', str(proc.id))
        .orderBy('sort')
        .select(
          'processing_date',
          'report_type',
          'parent_field',
          'status',
          'attempts',
        ),
    );
    return {
      status: str(proc.status),
      done: days.filter((day) => str(day.status) === 'completed').length,
      total: days.length,
      days: days.map((day) => ({
        date: dateText(day.processing_date) ?? '',
        reportType: str(day.report_type),
        parentField: str(day.parent_field),
        status: str(day.status),
        attempts: num(day.attempts),
      })),
    };
  }
}

interface Bucket {
  dimensions: DayBalance;
  accounts: Map<
    string,
    {
      debit: number;
      credit: number;
      dac: number;
      cac: number;
      currency: string | null;
    }
  >;
  net: number;
}
interface PcvLine {
  account: string;
  currency: string | null;
  debit: number;
  credit: number;
  debitAc: number;
  creditAc: number;
  dimensions: DayBalance;
  flag: boolean;
}
interface ClosingRow {
  account: string;
  currency: string | null;
  dimensions: DayBalance;
  flag: boolean;
  debit: number;
  credit: number;
  dac: number;
  cac: number;
}

/** `make_dict_json_compliant`: `{ "key,key": { account: { debit, credit } } }`, kept on the process for whoever reads it. */
function dictOf(
  buckets: Map<string, Bucket>,
): Record<string, Record<string, { debit: number; credit: number }>> {
  const out: Record<
    string,
    Record<string, { debit: number; credit: number }>
  > = {};
  for (const [key, bucket] of buckets) {
    const accounts: Record<string, { debit: number; credit: number }> = {};
    for (const [account, sums] of bucket.accounts)
      accounts[account] = { debit: sums.debit, credit: sums.credit };
    out[key.replaceAll('\u0001', ',')] = accounts;
  }
  return out;
}
