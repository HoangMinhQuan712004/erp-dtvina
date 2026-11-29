import { randomUUID } from 'node:crypto';

import type { DatabaseConnection } from '@nocobase/db';
import {
  createServiceToken,
  type ServiceToken,
} from '@nocobase/service-provider';
import type { Knex } from 'knex';

import { docKey } from '../documents/registry.js';
import type { DocumentCaller, DocumentService } from '../documents/service.js';
import { lockEntries } from '../process/progress.js';
import { readCompany } from './company.js';
import { addDays, lastDayOfMonth } from './date-math.js';
import {
  amountByDays,
  amountByMonths,
  bookingDates,
  type DeferredRowFacts,
} from './deferred-math.js';
import { PROCESS_DEFERRED, type DeferredType } from './deferred-types.js';
import { GL_TABLE } from './ledger-sql.js';
import type { PostingService } from './posting.js';
import type { PostingLine } from './posting-types.js';
import { numberOf, precisionOf, roundTo } from './posting-math.js';
import { dateText, flag, text } from './records.js';
import { readSettings } from './settings.js';

type Row = Record<string, unknown>;

/**
 * The booking of deferred revenue and expense (B19, docs/design/accounting-fields/gd3-ngan-sach-phan-bo.md 3.3 to 3.5): ERPNext
 * `accounts/deferred_revenue.py` `book_deferred_income_or_expense`, called by a Process Deferred Accounting when it is approved.
 *
 * - The rows to book are the deferred rows of the approved sales (Income) or purchase (Expense) invoices whose service overlaps the run.
 * - For each row, period by period (`get_booking_dates`): the amount (`calculate_amount` or `calculate_monthly_amount`) goes from the holding
 *   account to the income or expense account, straight into the ledger (the default) or through a journal entry (decision 7 of the
 *   coordinator; the setting `bookDeferredEntriesViaJournalEntry`).
 * - One period of one row is booked once: its marker (`deferredBookings`, unique on the period) is written in the same transaction as the
 *   entries, after the invoice's registry row is locked, so two processes that book the same month write one set of entries (3.5). Each
 *   period runs in a savepoint, so a row that cannot be booked (a closed period, a budget that stops it) leaves the others booked.
 */

export const INCOME: DeferredType = 'income';

export interface DeferredRun {
  readonly id: string;
  readonly type: DeferredType;
  readonly startDate: string;
  readonly endDate: string;
  readonly postingDate: string;
  readonly account: string | null;
  readonly actorId: string;
}

export interface DeferredError {
  readonly voucher: string;
  readonly lineId: string;
  readonly period: string;
  readonly reason: string;
  readonly message: string;
}

/** A journal entry still to be made after the run's transaction has committed (the marker of its period is already written). */
export interface JournalTask {
  readonly markerId: string;
  readonly type: DeferredType;
  readonly invoiceType: 'salesInvoice' | 'purchaseInvoice';
  readonly invoiceId: string;
  readonly lineId: string;
  readonly postingDate: string;
  readonly debitAccount: string;
  readonly creditAccount: string;
  readonly amount: number;
  readonly baseAmount: number;
  readonly accountCurrency: string;
  readonly costCenter: string | null;
  readonly project: string | null;
  readonly remark: string;
}

export interface DeferredResult {
  /** Periods booked (a period of a row is one). */
  readonly booked: number;
  readonly errors: readonly DeferredError[];
  readonly journals: readonly JournalTask[];
}

interface Candidate {
  readonly invoiceId: string;
  readonly invoiceNumber: string | null;
  readonly lineId: string;
  readonly facts: DeferredRowFacts;
  readonly holding: string;
  readonly pnl: string;
  readonly costCenter: string | null;
  readonly project: string | null;
  readonly dimensions: (string | null)[];
}

const KIND = {
  income: {
    invoiceType: 'salesInvoice',
    invoices: 'salesInvoices',
    items: 'salesInvoiceItems',
    flag: 'enableDeferredRevenue',
    holding: 'deferredRevenueAccount',
    pnl: 'incomeAccount',
    journal: 'deferredRevenue',
    /** The side of the holding account the booking moves from: Nợ for revenue (3387), Có for expense (242). */
    side: 'debit',
  },
  expense: {
    invoiceType: 'purchaseInvoice',
    invoices: 'purchaseInvoices',
    items: 'purchaseInvoiceItems',
    flag: 'enableDeferredExpense',
    holding: 'deferredExpenseAccount',
    pnl: 'expenseAccount',
    journal: 'deferredExpense',
    side: 'credit',
  },
} as const;

const DIMENSIONS = [
  'dimension1',
  'dimension2',
  'dimension3',
  'dimension4',
  'dimension5',
] as const;
/** `YYYY-MM` of a date: the key of the month a job run is for. */
export const monthOf = (date: string): string => date.slice(0, 7);

export interface DeferredBookingDeps {
  readonly posting: () => PostingService;
  readonly documents?: () => DocumentService;
  readonly callerFor?: (userId: string) => DocumentCaller | undefined;
  readonly database?: () => DatabaseConnection;
}

export const deferredBookingToken: ServiceToken<DeferredBooking> =
  createServiceToken<DeferredBooking>('erp2.accounting.deferredBooking');

export class DeferredBooking {
  constructor(private readonly deps: DeferredBookingDeps) {}

  /** The rows a run may book: deferred, on an approved invoice (not a return), the service overlapping `startDate` to `endDate`. */
  async candidates(
    tx: DatabaseConnection,
    run: DeferredRun,
  ): Promise<Candidate[]> {
    const kind = KIND[run.type];
    const rows = await tx.query
      .selectFrom(kind.items)
      .selectAll()
      .where(kind.flag, '=', true)
      .where('serviceStartDate', '<=', run.endDate)
      .where('serviceEndDate', '>=', run.startDate)
      .where('baseNetAmount', '>', 0)
      .execute<Row>();
    const filtered = rows.filter(
      (row) => !run.account || text(row[kind.holding]) === run.account,
    );
    if (!filtered.length) return [];
    const ids = [...new Set(filtered.map((row) => String(row.documentId)))];
    const headers = new Map<string, Row>();
    for (let at = 0; at < ids.length; at += 500) {
      const chunk = ids.slice(at, at + 500);
      for (const header of await tx.query
        .selectFrom(kind.invoices)
        .selectAll()
        .where('id', 'in', chunk)
        .where('status', '=', 'approved')
        .where('postingStatus', '=', 'posted')
        .execute<Row>())
        headers.set(String(header.id), header);
    }
    const found: Candidate[] = [];
    for (const row of filtered) {
      const header = headers.get(String(row.documentId));
      const start = dateText(row.serviceStartDate);
      const end = dateText(row.serviceEndDate);
      const holding = text(row[kind.holding]);
      const pnl = text(row[kind.pnl]);
      if (
        !header ||
        flag(header.isReturn) ||
        !start ||
        !end ||
        !holding ||
        !pnl
      )
        continue;
      found.push({
        invoiceId: String(header.id),
        invoiceNumber: text(header.number),
        lineId: String(row.id),
        facts: {
          serviceStartDate: start,
          serviceEndDate: end,
          serviceStopDate: dateText(row.serviceStopDate),
          baseNetAmount: numberOf(row.baseNetAmount),
          netAmount: numberOf(row.netAmount),
        },
        holding,
        pnl,
        costCenter: text(row.costCenter) ?? text(header.costCenter),
        project: text(row.project) ?? text(header.project),
        dimensions: DIMENSIONS.map(
          (name) => text(row[name]) ?? text(header[name]),
        ),
      });
    }
    return found.sort(
      (a, b) =>
        a.invoiceId.localeCompare(b.invoiceId) ||
        a.lineId.localeCompare(b.lineId),
    );
  }

  /**
   * `get_already_booked_amount`: what moved out of the holding account for the row, from the ledger and the journal entries that are
   * not cancelled, and the periods a journal is still being made for (their marker is there, the journal is not).
   */
  private async alreadyBooked(
    tx: DatabaseConnection,
    run: DeferredRun,
    row: Candidate,
  ): Promise<{ base: number; document: number }> {
    const kind = KIND[run.type];
    const knex = await tx.client<Knex>();
    const column = kind.side; // `debit` for revenue, `credit` for expense
    const ledger = (await knex(GL_TABLE)
      .sum({ base: column, document: `${column}_in_account_currency` })
      .where({
        voucher_type: kind.invoiceType,
        voucher_no: row.invoiceId,
        voucher_detail_no: row.lineId,
        account: row.holding,
        is_cancelled: false,
      })
      .first()) as { base: unknown; document: unknown } | undefined;
    const journal = (await knex('journal_entry_accounts as line')
      .join('journal_entries as head', 'head.id', 'line.document_id')
      .sum({
        base: `line.${column}`,
        document: `line.${column}_in_account_currency`,
      })
      .where('line.account', row.holding)
      .where('line.reference_type', kind.invoiceType)
      .where('line.reference_name', row.invoiceId)
      .where('line.reference_detail_no', row.lineId)
      .whereNot('head.status', 'cancelled')
      .first()) as { base: unknown; document: unknown } | undefined;
    const pending = (await knex('deferred_bookings')
      .sum({ base: 'amount' })
      .where({
        voucher_type: kind.invoiceType,
        voucher_id: row.invoiceId,
        line_id: row.lineId,
        mode: 'journal',
      })
      .whereNull('journal_entry_id')
      .first()) as { base: unknown } | undefined;
    return {
      base:
        numberOf(ledger?.base) +
        numberOf(journal?.base) +
        numberOf(pending?.base),
      document:
        numberOf(ledger?.document) +
        numberOf(journal?.document) +
        numberOf(pending?.base),
    };
  }

  /** The end of the last period booked for the row: where the next one starts (the markers are the memory of the run). */
  private async lastBookedEnd(
    tx: DatabaseConnection,
    run: DeferredRun,
    row: Candidate,
  ): Promise<string | null> {
    const knex = await tx.client<Knex>();
    const found = (await knex('deferred_bookings')
      .max({ end: 'period_end' })
      .where({
        voucher_type: KIND[run.type].invoiceType,
        voucher_id: row.invoiceId,
        line_id: row.lineId,
      })
      .first()) as { end: unknown } | undefined;
    return dateText(found?.end);
  }

  /**
   * Books every deferred row the run reaches, inside `tx` (the transaction of the step that approves the run). Journal entries are
   * not made here: the markers of their periods are written and the tasks returned, for the caller to make once `tx` has committed.
   */
  async book(
    tx: DatabaseConnection,
    run: DeferredRun,
  ): Promise<DeferredResult> {
    const kind = KIND[run.type];
    const settings = await readSettings(tx);
    const company = await readCompany(tx);
    const precision = precisionOf(company.defaultCurrency);
    const precisions = {
      base: precision,
      document: precision,
      method: settings.roundingMethod,
    };
    const viaJournal = settings.bookDeferredEntriesViaJournalEntry;
    const errors: DeferredError[] = [];
    const journals: JournalTask[] = [];
    let booked = 0;
    const rows = await this.candidates(tx, run);
    let lockedInvoice = '';
    const knex = await tx.client<Knex>();
    const accountCurrencies = new Map<string, string>();
    const currencyOf = async (account: string): Promise<string> => {
      const known = accountCurrencies.get(account);
      if (known) return known;
      const found = (await knex('accounts')
        .select('account_currency')
        .where({ id: account })
        .first()) as { account_currency: unknown } | undefined;
      const value = text(found?.account_currency) ?? company.defaultCurrency;
      accountCurrencies.set(account, value);
      return value;
    };
    for (const row of rows) {
      // The invoice first: a second process that books it waits here, and then finds this one's markers.
      if (lockedInvoice !== row.invoiceId) {
        await lockEntries(tx, [docKey(kind.invoiceType, row.invoiceId)]);
        lockedInvoice = row.invoiceId;
      }
      let cursor = await this.lastBookedEnd(tx, run, row);
      let sofar = await this.alreadyBooked(tx, run, row);
      const accountCurrency = await currencyOf(row.pnl);
      const sameCurrency = accountCurrency === company.defaultCurrency;
      // The loop of `_book_deferred_revenue_or_expense`: one period after the other until the run's end or the service's last one.
      for (let guard = 0; guard < 1200; guard += 1) {
        const period = bookingDates(row.facts, run.endDate, cursor);
        if (!period) break;
        const money =
          settings.bookDeferredEntriesBasedOn === 'months'
            ? amountByMonths(row.facts, period, sofar, precisions, sameCurrency)
            : amountByDays(row.facts, period, sofar, precisions, sameCurrency);
        const base = roundTo(money.base, precision, settings.roundingMethod);
        const amount = roundTo(
          money.amount,
          precision,
          settings.roundingMethod,
        );
        cursor = period.end;
        if (base) {
          // Frozen books: the entries go to the last day of the month after the frozen date (`gl_posting_date`); the marker keeps
          // the period's own end, so the next period starts after it.
          let postingDate = period.end;
          if (
            company.accountsFrozenTillDate &&
            period.end <= company.accountsFrozenTillDate
          )
            postingDate = lastDayOfMonth(
              addDays(company.accountsFrozenTillDate, 1),
            );
          try {
            const done = await tx.transaction((inner) =>
              this.bookPeriod(inner, run, row, {
                periodStart: period.start,
                periodEnd: period.end,
                postingDate,
                base,
                amount,
                accountCurrency,
                viaJournal,
                kind,
                journals,
                remark: `Deferred ${run.type === INCOME ? 'revenue' : 'expense'} ${row.invoiceNumber ?? row.invoiceId} ${period.start} to ${period.end}`,
              }),
            );
            if (done) {
              booked += 1;
              sofar = {
                base: sofar.base + base,
                document: sofar.document + amount,
              };
            }
          } catch (error) {
            errors.push({
              voucher: row.invoiceNumber ?? row.invoiceId,
              lineId: row.lineId,
              period: `${period.start}..${period.end}`,
              reason: (error as { reason?: string }).reason ?? 'ERROR',
              message: error instanceof Error ? error.message : String(error),
            });
            // A failed period stops the row (ERPNext returns on `deferred_accounting_error`): the next run takes it up again.
            break;
          }
        }
        if (period.last || period.end >= run.endDate) break;
      }
    }
    return { booked, errors, journals };
  }

  private async bookPeriod(
    tx: DatabaseConnection,
    run: DeferredRun,
    row: Candidate,
    period: {
      readonly periodStart: string;
      readonly periodEnd: string;
      readonly postingDate: string;
      readonly base: number;
      readonly amount: number;
      readonly accountCurrency: string;
      readonly viaJournal: boolean;
      readonly kind: (typeof KIND)[DeferredType];
      readonly journals: JournalTask[];
      readonly remark: string;
    },
  ): Promise<boolean> {
    const { kind } = period;
    const knex = await tx.client<Knex>();
    // The marker first: a period already taken by another run leaves the key occupied and this one books nothing.
    const markerId = randomUUID();
    await knex('deferred_bookings')
      .insert({
        id: markerId,
        voucher_type: kind.invoiceType,
        voucher_id: row.invoiceId,
        line_id: row.lineId,
        period_start: period.periodStart,
        period_end: period.periodEnd,
        booked_on: period.postingDate,
        amount: period.base,
        process_id: run.id,
        run_id: null,
        journal_entry_id: null,
        mode: period.viaJournal ? 'journal' : 'ledger',
        created_at: new Date(),
      })
      .onConflict(['voucher_type', 'voucher_id', 'line_id', 'period_end'])
      .ignore();
    const mine = (await knex('deferred_bookings')
      .select('id')
      .where({
        voucher_type: kind.invoiceType,
        voucher_id: row.invoiceId,
        line_id: row.lineId,
        period_end: period.periodEnd,
      })
      .first()) as { id: string } | undefined;
    if (mine?.id !== markerId) return false;
    // Sales: Nợ the deferred account / Có the income account. Purchase: Nợ the expense account / Có the deferred account.
    const debitAccount = run.type === INCOME ? row.holding : row.pnl;
    const creditAccount = run.type === INCOME ? row.pnl : row.holding;
    if (period.viaJournal) {
      period.journals.push({
        markerId,
        type: run.type,
        invoiceType: kind.invoiceType,
        invoiceId: row.invoiceId,
        lineId: row.lineId,
        postingDate: period.postingDate,
        debitAccount,
        creditAccount,
        amount: period.amount,
        baseAmount: period.base,
        accountCurrency: period.accountCurrency,
        costCenter: row.costCenter,
        project: row.project,
        remark: period.remark,
      });
      return true;
    }
    const sameCurrency = period.amount === period.base;
    const common = {
      againstVoucherType: PROCESS_DEFERRED,
      againstVoucher: run.id,
      voucherDetailNo: row.lineId,
      costCenter: row.costCenter,
      project: row.project,
      dimensions: row.dimensions,
      remarks: period.remark,
    };
    const lines: PostingLine[] = [
      {
        account: debitAccount,
        debit: period.base,
        ...(sameCurrency ? {} : { debitInAccountCurrency: period.amount }),
        ...common,
      },
      {
        account: creditAccount,
        credit: period.base,
        ...(sameCurrency ? {} : { creditInAccountCurrency: period.amount }),
        ...common,
      },
    ];
    await this.deps.posting().postDeferredEntries(tx, {
      type: kind.invoiceType,
      id: row.invoiceId,
      bookingDate: period.postingDate,
      lines,
      actorId: run.actorId,
    });
    return true;
  }

  /**
   * The journal entries of a run made in journal mode, once the run's transaction has committed (the document service opens its own
   * transactions). A period whose journal cannot be made gives its marker back, so the next run books it; the failure is returned.
   */
  async makeJournals(
    connection: DatabaseConnection,
    run: DeferredRun,
    tasks: readonly JournalTask[],
  ): Promise<DeferredError[]> {
    const documents = this.deps.documents?.();
    const caller = this.deps.callerFor?.(run.actorId);
    const errors: DeferredError[] = [];
    if (!tasks.length) return errors;
    const knex = await connection.client<Knex>();
    const give = (task: JournalTask) =>
      knex('deferred_bookings').where({ id: task.markerId }).del();
    const settings = await readSettings(connection);
    for (const task of tasks) {
      try {
        if (!documents || !caller)
          throw new Error('No person to make the journal for.');
        const kind = KIND[task.type];
        const sameCurrency = task.amount === task.baseAmount;
        const side = (debit: boolean) => ({
          [debit ? 'debit' : 'credit']: task.baseAmount,
          [debit ? 'debitInAccountCurrency' : 'creditInAccountCurrency']:
            task.amount,
        });
        const common = {
          costCenter: task.costCenter,
          project: task.project,
          referenceType: task.invoiceType,
          referenceName: task.invoiceId,
          referenceDetailNo: task.lineId,
          exchangeRate: sameCurrency ? 1 : task.baseAmount / task.amount,
          accountCurrency: task.accountCurrency,
        };
        const created = await documents.create(caller, 'journalEntry', {
          values: {
            voucherType: kind.journal,
            postingDate: task.postingDate,
            multiCurrency: !sameCurrency,
            customRemark: true,
            remark: task.remark,
          },
          lines: {
            accounts: [
              {
                values: {
                  account: task.debitAccount,
                  ...common,
                  ...side(true),
                },
              },
              {
                values: {
                  account: task.creditAccount,
                  ...common,
                  ...side(false),
                },
              },
            ],
          },
        });
        const id = String(created.id);
        // `process_deferred_accounting`: the document service never takes it from a client, so it is set here, before the approval.
        await connection.query
          .updateTable('journalEntries')
          .set({ processDeferredAccounting: run.id })
          .where('id', '=', id)
          .execute();
        if (settings.submitJournalEntries) {
          try {
            await documents.transition(caller, 'journalEntry', id, 'submit');
          } catch (error) {
            await documents
              .remove(caller, 'journalEntry', id)
              .catch(() => undefined);
            throw error;
          }
        }
        await knex('deferred_bookings')
          .where({ id: task.markerId })
          .update({ journal_entry_id: id });
      } catch (error) {
        await give(task);
        errors.push({
          voucher: task.invoiceId,
          lineId: task.lineId,
          period: task.postingDate,
          reason: (error as { reason?: string }).reason ?? 'ERROR',
          message: error instanceof Error ? error.message : String(error),
        });
      }
    }
    return errors;
  }

  /**
   * Cancelling a run (`on_cancel`): the entries it wrote are reversed and their markers go, so the periods can be booked again.
   * Journal entries a run made stay (ERPNext leaves them): their markers stay with them.
   */
  async cancel(
    tx: DatabaseConnection,
    run: { readonly id: string; readonly actorId: string },
  ): Promise<void> {
    await this.deps.posting().reverseDeferredEntries(tx, {
      processType: PROCESS_DEFERRED,
      processId: run.id,
      actorId: run.actorId,
    });
    const knex = await tx.client<Knex>();
    await knex('deferred_bookings')
      .where({ process_id: run.id, mode: 'ledger' })
      .del();
  }
}
