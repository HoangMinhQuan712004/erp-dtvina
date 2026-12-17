import { randomUUID } from 'node:crypto';

import type { DatabaseConnection, DatabaseManager } from '@nocobase/db';
import {
  createServiceToken,
  type ServiceToken,
} from '@nocobase/service-provider';
import type { Knex } from 'knex';

import type {
  DocumentFieldDefinition,
  DocumentType,
  DocumentTypeDefinition,
} from '../documents/registry.js';
import { defineDocumentType } from '../documents/registry.js';
import type { DocumentRules } from '../documents/rules.js';
import type { DocumentCaller } from '../documents/service.js';
import { AccountingError, type AccountingErrorReason } from './errors.js';
import { readCompany } from './company.js';
import { precisionOf } from './posting-math.js';
import {
  allocateEntries,
  type AllocationInput,
  type ReconcileQuery,
  type ReconciliationService,
} from './reconciliation.js';
import { dateText, flag, readAccount, text } from './records.js';
import { readSettings } from './settings.js';
import { ACCOUNTING_SUBSYSTEM } from './types.js';

/**
 * Process Payment Reconciliation (accounts/doctype/process_payment_reconciliation and its log and allocations;
 * docs/design/accounting-fields/gd2-so-ky-chieu.md 7). A person describes a party and its filters and approves the document; a
 * schedule then fetches the party's unreconciled payments and outstanding invoices (at most 1000 of each, as
 * `get_pr_instance`), pairs them oldest first (`allocate_entries`, the very function of the manual tool) and reconciles the pairs a
 * payment at a time (`reconcile`: every pair of one payment is one batch). It never reconciles by itself: each batch is a call of
 * {@link ReconciliationService.reconcile}, the manual tool's own, so closed periods, the immutable ledger, frozen dates and the
 * locks of the vouchers are the manual tool's.
 *
 * Several processes: a document is worked on by one process at a time, which holds a lease on it (`runToken`, `runClaimedAt`, taken by
 * an atomic update and renewed after each batch). A process that dies leaves the lease to expire; the schedule's sweep then lets
 * another process carry on from the batches not yet marked reconciled. A batch that fails is tried again; after
 * {@link MAX_BATCH_ATTEMPTS} attempts it is left, and the document ends `partiallyReconciled` or `failed` with the error written.
 */

export const PROCESS_RECONCILIATION = 'processPaymentReconciliation';
const TABLE = 'process_payment_reconciliations';
const LOGS = 'process_payment_reconciliation_logs';
const ALLOCATIONS = 'process_payment_reconciliation_log_allocations';
const TABLE_CAMEL = 'processPaymentReconciliations';
const LOGS_CAMEL = 'processPaymentReconciliationLogs';
const ALLOCATIONS_CAMEL = 'processPaymentReconciliationLogAllocations';

export const PROCESS_STATUSES = [
  'draft',
  'queued',
  'running',
  'paused',
  'completed',
  'partiallyReconciled',
  'failed',
  'cancelled',
] as const;
export const LOG_STATUSES = [
  'running',
  'paused',
  'reconciled',
  'partiallyReconciled',
  'failed',
  'cancelled',
] as const;
/** `get_pr_instance`: how many invoices and payments a process takes. */
export const FETCH_LIMIT = 1_000;
/** A batch that fails this many times is left (ERPNext tries it again without end). */
export const MAX_BATCH_ATTEMPTS = 3;
/** How long a process may hold a document without renewing it before another takes it over. */
export const LEASE_SECONDS = 900;

type Row = Record<string, unknown>;

const refuse = (
  reason: AccountingErrorReason,
  message: string,
  fieldName?: string,
  metadata?: Readonly<Record<string, unknown>>,
): never => {
  throw new AccountingError(reason, message, fieldName, metadata);
};

export const autoReconcileServiceToken: ServiceToken<AutoReconcileService> =
  createServiceToken<AutoReconcileService>('erp2.accounting.autoReconcile');

// ---------------------------------------------------------------------------------------------------------------------
// The declaration

const P = 'accounting.processPaymentReconciliation';
const field = (
  name: string,
  definition: Omit<DocumentFieldDefinition, 'title'>,
): DocumentFieldDefinition => ({ ...definition, title: `${P}.fields.${name}` });
const link = (name: string, catalogKey: string, extra = {}) =>
  field(name, {
    type: 'catalog',
    catalog: catalogKey,
    filterable: true,
    ...extra,
  });

/** process_payment_reconciliation.json. `company` is not a column (one company); `amended_from` is Frappe's own. */
export function createProcessPaymentReconciliationType(
  onStep: NonNullable<DocumentTypeDefinition['onStep']>,
): DocumentType {
  return defineDocumentType({
    key: PROCESS_RECONCILIATION,
    collection: TABLE_CAMEL,
    kind: 'document',
    title: `${P}.title`,
    subsystem: ACCOUNTING_SUBSYSTEM,
    // ACC-PPR-{#####}
    numbering: { pattern: 'DTTD-{#####}', reset: 'never' },
    fields: {
      reconciliationStatus: field('reconciliationStatus', {
        type: 'choice',
        options: PROCESS_STATUSES.map((value) => ({
          value,
          title: `${P}.options.reconciliationStatus.${value}`,
        })),
        filterable: true,
      }),
      partyType: field('partyType', {
        type: 'choice',
        options: ['customer', 'supplier'].map((value) => ({
          value,
          title: `${P}.options.partyType.${value}`,
        })),
        required: true,
        filterable: true,
      }),
      party: field('party', {
        type: 'string',
        maxLength: 64,
        required: true,
        filterable: true,
      }),
      receivablePayableAccount: link('receivablePayableAccount', 'account', {
        pickWhere: { isGroup: false },
      }),
      fromInvoiceDate: field('fromInvoiceDate', { type: 'date' }),
      toInvoiceDate: field('toInvoiceDate', { type: 'date' }),
      fromPaymentDate: field('fromPaymentDate', { type: 'date' }),
      toPaymentDate: field('toPaymentDate', { type: 'date' }),
      costCenter: link('costCenter', 'costCenter', {
        pickWhere: { isGroup: false },
      }),
      bankCashAccount: link('bankCashAccount', 'account', {
        pickWhere: { isGroup: false },
      }),
      errorLog: field('errorLog', { type: 'text' }),
      defaultAdvanceAccount: link('defaultAdvanceAccount', 'account', {
        pickWhere: { isGroup: false },
      }),
    },
    lines: [],
    onStep,
  });
}

/**
 * `validate` of process_payment_reconciliation.py (the accounts belong to the company: erp2 has one) and the checks of the form: the
 * party exists, the receivable or payable account is one of the party's kind, the bank or cash account is a bank or cash one, a range
 * of dates is not turned round. The receivable or payable account is the company's default when left empty.
 */
export function processReconciliationRules(): DocumentRules {
  const system = (values: Row): void => {
    delete values.reconciliationStatus;
    delete values.errorLog;
    delete values.runToken;
    delete values.runClaimedAt;
  };
  return {
    beforeCreate: (_context, values) => {
      system(values);
      return Promise.resolve();
    },
    beforeUpdate: (_context, { values }) => {
      system(values);
      return Promise.resolve();
    },
    lines: async (context, change) => {
      const header: Row = { ...(change.before ?? {}), ...change.values };
      const partyType = text(header.partyType);
      const party = text(header.party);
      if (partyType && party) {
        const found = await context.tx.query
          .selectFrom(partyType === 'supplier' ? 'suppliers' : 'customers')
          .select(['id'])
          .where('id', '=', party)
          .executeTakeFirst<Row>();
        if (!found)
          refuse(
            'ACCOUNTING_AUTORECON_PARTY',
            'The party does not exist.',
            'party',
          );
      }
      if (!text(header.receivablePayableAccount) && partyType) {
        const company = await readCompany(context.tx);
        const fallback =
          partyType === 'supplier'
            ? company.defaultPayableAccount
            : company.defaultReceivableAccount;
        if (fallback) {
          change.values.receivablePayableAccount = fallback;
          header.receivablePayableAccount = fallback;
        }
      }
      const accountId = text(header.receivablePayableAccount);
      if (accountId && partyType) {
        const account = await readAccount(context.tx, accountId);
        if (
          !account ||
          account.isGroup ||
          !account.active ||
          account.accountType !==
            (partyType === 'supplier' ? 'payable' : 'receivable')
        )
          refuse(
            'ACCOUNTING_AUTORECON_ACCOUNT',
            'The account must be an active receivable account for a customer, a payable one for a supplier.',
            'receivablePayableAccount',
          );
      }
      const bankId = text(header.bankCashAccount);
      if (bankId) {
        const account = await readAccount(context.tx, bankId);
        if (
          !account ||
          account.isGroup ||
          !account.active ||
          !['bank', 'cash'].includes(account.accountType ?? '')
        )
          refuse(
            'ACCOUNTING_AUTORECON_BANK_ACCOUNT',
            'The bank or cash account must be an active bank or cash ledger account.',
            'bankCashAccount',
          );
      }
      for (const [from, to] of [
        ['fromInvoiceDate', 'toInvoiceDate'],
        ['fromPaymentDate', 'toPaymentDate'],
      ] as const) {
        const a = dateText(header[from]);
        const b = dateText(header[to]);
        if (a && b && a > b)
          refuse(
            'ACCOUNTING_AUTORECON_DATES',
            'The end date cannot be before the start date.',
            to,
          );
      }
      return Promise.resolve();
    },
  };
}

// ---------------------------------------------------------------------------------------------------------------------
// The service

export interface AutoReconcileDeps {
  readonly database: DatabaseManager;
  readonly reconciliation: () => ReconciliationService;
  /** The person a document runs as (its owner), with their grants; undefined when there is no authorization. */
  readonly callerFor: (userId: string) => DocumentCaller | undefined;
  readonly now?: () => Date;
  /** Tests shorten the lease. */
  readonly leaseSeconds?: number;
}

export interface ProgressView {
  readonly status: string;
  readonly logStatus: string | null;
  readonly processed: number;
  readonly total: number;
  readonly errorLog: string | null;
}

export class AutoReconcileService {
  constructor(private readonly deps: AutoReconcileDeps) {}

  private now(): Date {
    return this.deps.now?.() ?? new Date();
  }

  private get connection(): DatabaseConnection {
    return this.deps.database.connection();
  }

  private lease(): number {
    return this.deps.leaseSeconds ?? LEASE_SECONDS;
  }

  async enabled(): Promise<boolean> {
    return (await readSettings(this.connection)).autoReconcilePayments;
  }

  // -------------------------------------------------------------------------------------------------------------- the document's steps

  /**
   * `on_submit` and `on_cancel`: approving queues the document (`Queued`, the error log cleared); cancelling is refused while a job
   * is working on it (pause it first) and otherwise sets the document and its log `Cancelled`.
   */
  async onStep(
    tx: DatabaseConnection,
    step: {
      readonly id: string;
      readonly transition: string;
      readonly to: string;
    },
  ): Promise<void> {
    const knex = await tx.client<Knex>();
    if (step.transition === 'cancel') {
      const current = (await knex(TABLE).where('id', step.id).first()) as
        Row | undefined;
      if (text(current?.reconciliation_status) === 'running')
        refuse(
          'ACCOUNTING_AUTORECON_RUNNING',
          'The reconciliation is running: pause it before cancelling.',
        );
      await knex(TABLE).where('id', step.id).update({
        reconciliation_status: 'cancelled',
        run_token: null,
        run_claimed_at: null,
      });
      await knex(LOGS)
        .where('process_pr', step.id)
        .update({ status: 'cancelled', updated_at: this.now() });
      return;
    }
    if (
      step.to !== 'approved' ||
      (step.transition !== 'submit' && step.transition !== 'approve')
    )
      return;
    await knex(TABLE).where('id', step.id).update({
      reconciliation_status: 'queued',
      error_log: null,
      run_token: null,
      run_claimed_at: null,
    });
  }

  // ------------------------------------------------------------------------------------------------------- the buttons

  /**
   * `trigger_job_for_doc`: refused when Auto Reconciliation is off; a queued document starts, a paused one carries on. Runs the job
   * on this call and answers the status the document is in when the call ends.
   */
  async start(id: string): Promise<string> {
    if (!(await this.enabled()))
      refuse(
        'ACCOUNTING_AUTORECON_DISABLED',
        'Auto Reconciliation of Payments is disabled. Enable it in the Accounts Settings.',
      );
    const knex = await this.connection.client<Knex>();
    const doc = (await knex(TABLE).where('id', id).first()) as Row | undefined;
    if (!doc)
      throw new Error(
        `The process payment reconciliation ${id} does not exist.`,
      );
    if (text(doc.status) !== 'approved')
      refuse(
        'ACCOUNTING_AUTORECON_NOT_APPROVED',
        'Approve the process before starting it.',
      );
    const state = text(doc.reconciliation_status);
    if (state === 'paused') {
      await knex(TABLE).where({ id, reconciliation_status: 'paused' }).update({
        reconciliation_status: 'running',
        run_token: null,
        run_claimed_at: null,
      });
      await knex(LOGS)
        .where({ process_pr: id, status: 'paused' })
        .update({ status: 'running', updated_at: this.now() });
    } else if (state !== 'queued' && state !== 'running')
      refuse(
        'ACCOUNTING_AUTORECON_NOT_STARTABLE',
        `The process is ${state ?? ''}: only a queued or paused one can be started.`,
      );
    return this.run(id);
  }

  /** `pause_job_for_doc`: the document and its log become `Paused`; the job stops after the batch it is on. */
  async pause(id: string): Promise<string> {
    const knex = await this.connection.client<Knex>();
    const doc = (await knex(TABLE).where('id', id).first()) as Row | undefined;
    if (!doc)
      throw new Error(
        `The process payment reconciliation ${id} does not exist.`,
      );
    const state = text(doc.reconciliation_status);
    if (
      text(doc.status) !== 'approved' ||
      (state !== 'queued' && state !== 'running')
    )
      refuse(
        'ACCOUNTING_AUTORECON_NOT_PAUSABLE',
        'Only a queued or running process can be paused.',
      );
    await knex(TABLE)
      .where('id', id)
      .whereIn('reconciliation_status', ['queued', 'running'])
      .update({ reconciliation_status: 'paused' });
    await knex(LOGS)
      .where('process_pr', id)
      .whereNotIn('status', ['reconciled', 'cancelled'])
      .update({ status: 'paused', updated_at: this.now() });
    return 'paused';
  }

  /** `get_reconciled_count` and the log: how far the job is. */
  async progress(id: string): Promise<ProgressView> {
    const knex = await this.connection.client<Knex>();
    const doc = (await knex(TABLE).where('id', id).first()) as Row | undefined;
    if (!doc)
      throw new Error(
        `The process payment reconciliation ${id} does not exist.`,
      );
    const log = (await knex(LOGS).where('process_pr', id).first()) as
      Row | undefined;
    return {
      status: text(doc.reconciliation_status) ?? 'draft',
      logStatus: text(log?.status),
      processed: Number(log?.reconciled_entries ?? 0),
      total: Number(log?.total_allocations ?? 0),
      errorLog: text(doc.error_log),
    };
  }

  /** The log and its allocations, for the person who reads what the job did. */
  async log(id: string): Promise<{ log: Row | null; allocations: Row[] }> {
    const log = await this.connection.query
      .selectFrom(LOGS_CAMEL)
      .selectAll()
      .where('processPr', '=', id)
      .executeTakeFirst<Row>();
    if (!log) return { log: null, allocations: [] };
    const allocations = await this.connection.query
      .selectFrom(ALLOCATIONS_CAMEL)
      .selectAll()
      .where('documentId', '=', String(log.id))
      .orderBy('sort')
      .execute<Row>();
    return { log, allocations };
  }

  /**
   * `payment_reconciliation.py:603`: while a job runs (or is paused) for the same party and account, the manual button is blocked.
   * Only when Auto Reconciliation is on.
   */
  async assertNoJobFor(filter: {
    readonly partyType: string;
    readonly party: string;
    readonly receivablePayableAccount: string;
  }): Promise<void> {
    if (!(await this.enabled())) return;
    const running = await this.connection.query
      .selectFrom(TABLE_CAMEL)
      .select(['id', 'number'])
      .where('status', '=', 'approved')
      .where('reconciliationStatus', 'in', ['running', 'paused'])
      .where('partyType', '=', filter.partyType)
      .where('party', '=', filter.party)
      .where('receivablePayableAccount', '=', filter.receivablePayableAccount)
      .executeTakeFirst<Row>();
    if (running)
      refuse(
        'ACCOUNTING_AUTORECON_FILTER_RUNNING',
        `A Reconciliation Job ${text(running.number) ?? String(running.id)} is running for the same filters. Cannot reconcile now.`,
        undefined,
        { process: String(running.id) },
      );
  }

  // ---------------------------------------------------------------------------------------------------------------- the schedule

  /**
   * What the schedule runs every minute (any process may): the documents a dead process left `running` are carried on, and, at the
   * minutes the cron `0/N * * * *` names, the queued ones are started (`trigger_reconciliation_for_queued_docs`). Does nothing
   * while Auto Reconciliation is off.
   */
  async sweep(at: Date = this.now()): Promise<void> {
    const settings = await readSettings(this.connection);
    if (!settings.autoReconcilePayments) return;
    const knex = await this.connection.client<Knex>();
    const stale = new Date(at.getTime() - this.lease() * 1000);
    const orphans = await knex<Row>(TABLE)
      .where({ status: 'approved', reconciliation_status: 'running' })
      .where(function () {
        this.whereNull('run_token').orWhere('run_claimed_at', '<', stale);
      })
      .select('id');
    for (const row of orphans) await this.run(String(row.id));
    if (at.getMinutes() % settings.autoReconciliationJobTrigger !== 0) return;
    await this.triggerQueued(settings.reconciliationQueueSize);
  }

  /**
   * `trigger_reconciliation_for_queued_docs`: the queued documents, newest first, one for each different (party type, party, account,
   * advance account) up to the queue size, and none for a party a job already runs for (`is_any_doc_running`).
   */
  async triggerQueued(queueSize: number): Promise<string[]> {
    const knex = await this.connection.client<Knex>();
    const queued = await knex<Row>(TABLE)
      .where({ status: 'approved', reconciliation_status: 'queued' })
      .orderBy('created_at', 'desc')
      .orderBy('id', 'desc');
    const busy = await knex<Row>(TABLE)
      .where('status', 'approved')
      .whereIn('reconciliation_status', ['running', 'paused'])
      .select('party_type', 'party', 'receivable_payable_account');
    const key = (row: Row) =>
      [row.party_type, row.party, row.receivable_payable_account].join(
        '\u0000',
      );
    const taken = new Set(busy.map(key));
    const unique = new Set<string>();
    const chosen: string[] = [];
    for (const row of queued) {
      const filter = [
        row.party_type,
        row.party,
        row.receivable_payable_account,
        row.default_advance_account ?? '',
      ].join('\u0000');
      if (unique.has(filter) || taken.has(key(row))) continue;
      unique.add(filter);
      chosen.push(String(row.id));
      if (chosen.length === queueSize) break;
    }
    // Two documents of one party never run together: the first chosen holds the party.
    const started = new Set<string>();
    for (const id of chosen) {
      const row = queued.find((item) => String(item.id) === id) as Row;
      if (started.has(key(row))) continue;
      started.add(key(row));
      await this.run(id);
    }
    return chosen;
  }

  // ------------------------------------------------------------------------------------------------------------------- the job

  /**
   * `reconcile_based_on_filters`: takes the document's lease, allocates (once) and reconciles batch after batch until none is left,
   * the document is paused or cancelled, or the lease is lost. Returns the document's status when this call is over; a call that
   * finds another process working on the document does nothing and answers the status as it is.
   */
  async run(id: string): Promise<string> {
    const token = await this.claim(id);
    if (!token) return this.statusOf(id);
    try {
      return await this.work(id, token);
    } finally {
      await this.release(id, token);
    }
  }

  private async statusOf(id: string): Promise<string> {
    const knex = await this.connection.client<Knex>();
    const row = await knex<Row>(TABLE)
      .where('id', id)
      .first('reconciliation_status');
    return text(row?.reconciliation_status) ?? '';
  }

  /** An atomic claim: only the process whose update changes the row holds the lease. */
  private async claim(id: string): Promise<string | null> {
    const knex = await this.connection.client<Knex>();
    const doc = (await knex(TABLE).where('id', id).first()) as Row | undefined;
    if (!doc || text(doc.status) !== 'approved') return null;
    const state = text(doc.reconciliation_status);
    if (state !== 'queued' && state !== 'running') return null;
    const stale = new Date(this.now().getTime() - this.lease() * 1000);
    const held = text(doc.run_token);
    // The lease is compared by the database, as repost.ts does: the stored time has the column's own type.
    if (held) {
      const fresh = await knex<Row>(TABLE)
        .where('id', id)
        .where('run_claimed_at', '>=', stale)
        .first('id');
      if (fresh) return null;
    }
    const token = randomUUID();
    const changed = await knex(TABLE)
      .where('id', id)
      .whereIn('reconciliation_status', ['queued', 'running'])
      .where(function () {
        if (held) this.where('run_token', held);
        else this.whereNull('run_token');
      })
      .update({
        run_token: token,
        run_claimed_at: this.now(),
        reconciliation_status: 'running',
      });
    return changed === 1 ? token : null;
  }

  /** Renews the lease; false when another process has taken it. */
  private async renew(id: string, token: string): Promise<boolean> {
    const knex = await this.connection.client<Knex>();
    const changed = await knex(TABLE)
      .where({ id, run_token: token })
      .update({ run_claimed_at: this.now() });
    return changed === 1;
  }

  private async release(id: string, token: string): Promise<void> {
    const knex = await this.connection.client<Knex>();
    await knex(TABLE)
      .where({ id, run_token: token })
      .update({ run_token: null, run_claimed_at: null });
  }

  private queryOf(doc: Row): ReconcileQuery {
    return {
      partyType: String(doc.party_type) as 'customer' | 'supplier',
      party: String(doc.party),
      receivablePayableAccount: String(doc.receivable_payable_account),
      defaultAdvanceAccount: text(doc.default_advance_account),
      bankCashAccount: text(doc.bank_cash_account),
      costCenter: text(doc.cost_center),
      fromInvoiceDate: dateText(doc.from_invoice_date),
      toInvoiceDate: dateText(doc.to_invoice_date),
      fromPaymentDate: dateText(doc.from_payment_date),
      toPaymentDate: dateText(doc.to_payment_date),
      invoiceLimit: FETCH_LIMIT,
      paymentLimit: FETCH_LIMIT,
    };
  }

  private async work(id: string, token: string): Promise<string> {
    const knex = await this.connection.client<Knex>();
    const doc = (await knex(TABLE).where('id', id).first()) as Row;
    const caller = this.deps.callerFor(text(doc.owner_id) ?? '');
    if (!caller) return this.fail(id, 'The process has no person to run as.');
    let log = await this.ensureLog(id);
    try {
      if (!flag(log.allocated)) {
        await this.allocate(caller, doc, log);
        log = (await knex(LOGS).where('id', String(log.id)).first()) as Row;
      }
    } catch (error) {
      return this.fail(
        id,
        error instanceof Error ? (error.stack ?? error.message) : String(error),
      );
    }
    for (;;) {
      const state = await this.statusOf(id);
      if (state !== 'running') return state;
      if (!(await this.renew(id, token))) return this.statusOf(id);
      const batch = await this.nextBatch(String(log.id));
      if (!batch.length) break;
      await this.reconcileBatch(caller, doc, log, batch);
    }
    return this.finish(id, String(log.id));
  }

  private async ensureLog(id: string): Promise<Row> {
    const knex = await this.connection.client<Knex>();
    const found = (await knex(LOGS).where('process_pr', id).first()) as
      Row | undefined;
    if (found) return found;
    const now = this.now();
    try {
      await knex(LOGS).insert({
        id: randomUUID(),
        process_pr: id,
        status: 'running',
        reconciled: false,
        total_allocations: 0,
        allocated: false,
        reconciled_entries: 0,
        created_at: now,
        updated_at: now,
      });
    } catch {
      // Another process made the log first (the process is unique): read theirs.
    }
    return (await knex(LOGS).where('process_pr', id).first()) as Row;
  }

  /** `fetch_and_allocate`: the party's entries, FIFO, written as the log's allocations in one transaction. */
  private async allocate(
    caller: DocumentCaller,
    doc: Row,
    log: Row,
  ): Promise<void> {
    void caller;
    const company = await readCompany(this.connection);
    const { payments, invoices } = await this.deps
      .reconciliation()
      .unreconciled(this.queryOf(doc));
    const pairs: AllocationInput[] =
      payments.length && invoices.length
        ? allocateEntries(
            payments,
            invoices,
            precisionOf(company.defaultCurrency),
          )
        : [];
    const byPayment = new Map(
      payments.map((payment) => [
        `${payment.referenceType}\u0000${payment.referenceName}\u0000${payment.referenceRow ?? ''}`,
        payment,
      ]),
    );
    await this.connection.transaction(async (tx) => {
      const knex = await tx.client<Knex>();
      const fresh = (await knex(LOGS)
        .where('id', String(log.id))
        .first()) as Row;
      if (flag(fresh.allocated)) return;
      for (const [index, pair] of pairs.entries()) {
        const source = byPayment.get(
          `${pair.referenceType}\u0000${pair.referenceName}\u0000${pair.referenceRow ?? ''}`,
        );
        await knex(ALLOCATIONS).insert({
          id: randomUUID(),
          document_id: String(log.id),
          sort: index,
          reference_type: pair.referenceType,
          reference_name: pair.referenceName,
          reference_row: pair.referenceRow ?? null,
          invoice_type: pair.invoiceType,
          invoice_number: pair.invoiceNumber,
          allocated_amount: pair.allocatedAmount,
          unreconciled_amount: pair.unreconciledAmount ?? null,
          amount: source?.amount ?? null,
          is_advance: source?.isAdvance ?? false,
          difference_amount: 0,
          exchange_rate: 1,
          currency: source?.currency ?? company.defaultCurrency,
          reconciled: false,
          cost_center: pair.costCenter ?? null,
          attempts: 0,
        });
      }
      await knex(LOGS).where('id', String(log.id)).update({
        allocated: true,
        total_allocations: pairs.length,
        reconciled_entries: 0,
        updated_at: this.now(),
      });
    });
  }

  /** `get_next_allocation`: the first allocation not yet reconciled and every other of the same payment. */
  private async nextBatch(logId: string): Promise<Row[]> {
    const knex = await this.connection.client<Knex>();
    const first = (await knex(ALLOCATIONS)
      .where({ document_id: logId, reconciled: false })
      .where('attempts', '<', MAX_BATCH_ATTEMPTS)
      .orderBy('sort')
      .first()) as Row | undefined;
    if (!first) return [];
    return (await knex(ALLOCATIONS)
      .where({
        document_id: logId,
        reconciled: false,
        reference_type: first.reference_type,
        reference_name: first.reference_name,
      })
      .orderBy('sort')) as Row[];
  }

  /** `reconcile`: one batch through the manual tool; the rows are marked reconciled, or their failure is written. */
  private async reconcileBatch(
    caller: DocumentCaller,
    doc: Row,
    log: Row,
    batch: Row[],
  ): Promise<void> {
    const knex = await this.connection.client<Knex>();
    const ids = batch.map((row) => String(row.id));
    try {
      await this.deps.reconciliation().reconcile(caller, {
        partyType: String(doc.party_type) as 'customer' | 'supplier',
        party: String(doc.party),
        receivablePayableAccount: String(doc.receivable_payable_account),
        defaultAdvanceAccount: text(doc.default_advance_account),
        allocations: batch.map((row) => ({
          referenceType: String(
            row.reference_type,
          ) as AllocationInput['referenceType'],
          referenceName: String(row.reference_name),
          referenceRow: text(row.reference_row),
          invoiceType: String(
            row.invoice_type,
          ) as AllocationInput['invoiceType'],
          invoiceNumber: String(row.invoice_number),
          allocatedAmount: Number(row.allocated_amount),
          unreconciledAmount:
            row.unreconciled_amount === null ||
            row.unreconciled_amount === undefined
              ? null
              : Number(row.unreconciled_amount),
          costCenter: text(row.cost_center),
        })),
      });
    } catch (error) {
      const message =
        error instanceof Error ? (error.stack ?? error.message) : String(error);
      await knex(ALLOCATIONS)
        .whereIn('id', ids)
        .update({
          attempts: knex.raw('attempts + 1'),
          last_error: message.slice(0, 4000),
        });
      await this.writeError(
        String(doc.id),
        String(log.id),
        `${String(batch[0].reference_type)} ${String(batch[0].reference_name)}\n${message.slice(0, 4000)}`,
      );
      return;
    }
    await knex(ALLOCATIONS)
      .whereIn('id', ids)
      .update({ reconciled: true, last_error: null });
    const done = (await knex(ALLOCATIONS)
      .where({ document_id: String(log.id), reconciled: true })
      .count({ n: '*' })
      .first()) as Row;
    await knex(LOGS)
      .where('id', String(log.id))
      .update({ reconciled_entries: Number(done.n), updated_at: this.now() });
  }

  private async writeError(
    id: string,
    logId: string,
    message: string,
  ): Promise<void> {
    const knex = await this.connection.client<Knex>();
    for (const [table, key, column] of [
      [TABLE, id, 'error_log'],
      [LOGS, logId, 'error_log'],
    ] as const) {
      const row = await knex<Row>(table).where('id', key).first(column);
      const previous = text(row?.[column]);
      await knex(table)
        .where('id', key)
        .update({ [column]: previous ? `${previous}\n\n${message}` : message });
    }
  }

  private async fail(id: string, message: string): Promise<string> {
    const knex = await this.connection.client<Knex>();
    await knex(TABLE)
      .where('id', id)
      .update({
        reconciliation_status: 'failed',
        error_log: message.slice(0, 8000),
      });
    await knex(LOGS)
      .where('process_pr', id)
      .update({
        status: 'failed',
        error_log: message.slice(0, 8000),
        updated_at: this.now(),
      });
    return 'failed';
  }

  /**
   * The end of the job: every allocation reconciled is `Completed` (also when there was nothing to pair); some left over after the
   * attempts is `Partially Reconciled` when something was reconciled, `Failed` when nothing.
   */
  private async finish(id: string, logId: string): Promise<string> {
    const knex = await this.connection.client<Knex>();
    const log = (await knex(LOGS).where('id', logId).first()) as Row;
    const total = Number(log.total_allocations ?? 0);
    const done = Number(log.reconciled_entries ?? 0);
    if (done === total) {
      await knex(LOGS).where('id', logId).update({
        status: 'reconciled',
        reconciled: true,
        updated_at: this.now(),
      });
      await knex(TABLE)
        .where('id', id)
        .whereNot('reconciliation_status', 'cancelled')
        .update({ reconciliation_status: 'completed' });
      return 'completed';
    }
    const partly = done > 0;
    await knex(LOGS)
      .where('id', logId)
      .update({
        status: partly ? 'partiallyReconciled' : 'failed',
        updated_at: this.now(),
      });
    await knex(TABLE)
      .where('id', id)
      .whereNot('reconciliation_status', 'cancelled')
      .update({
        reconciliation_status: partly ? 'partiallyReconciled' : 'failed',
      });
    return partly ? 'partiallyReconciled' : 'failed';
  }
}
