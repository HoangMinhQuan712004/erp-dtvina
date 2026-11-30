import type { DatabaseConnection, DatabaseManager } from '@nocobase/db';
import {
  createServiceToken,
  type ServiceToken,
} from '@nocobase/service-provider';
import type { Knex } from 'knex';

import type {
  DocumentFieldDefinition,
  DocumentRegistry,
  DocumentTypeDefinition,
} from '../documents/registry.js';
import { defineDocumentType, docKey } from '../documents/registry.js';
import type { DocumentRules } from '../documents/rules.js';
import { lockEntries } from '../process/progress.js';
import { AccountingError, type AccountingErrorReason } from './errors.js';
import { assertCanDeleteCancelledEntries } from './immutable.js';
import { lastClosedDate } from './period-closing.js';
import type { PostingService } from './posting.js';
import { dateText, text } from './records.js';
import { readSettings, repostTypesOf } from './settings.js';
import { ACCOUNTING_SUBSYSTEM } from './types.js';

/**
 * Repost Accounting Ledger and Repost Payment Ledger (accounts/doctype/repost_accounting_ledger, repost_payment_ledger;
 * docs/design/accounting-fields/gd2-so-ky-chieu.md 5.1 to 5.5). A person picks vouchers and approves the document; a job then makes
 * each voucher's ledger rows again from what the voucher says now (an accounting ledger repost: reverse and post, or delete and post;
 * a payment ledger repost: the payment ledger rows alone, deleted and made again).
 *
 * erp2 runs the job as ERPNext does (a background job, `start_repost`) but **one voucher per row and per transaction**: a row is
 * claimed by an atomic update (the status and the claim time the process read must still hold), so two processes never repost the
 * same voucher at once; a row `running` for longer than {@link ROW_TIMEOUT_SECONDS} (its process died) is taken again; the schedule
 * `erp2.accounting-repost` carries on every document the process that began it left unfinished. A row repost writes the ledger in the
 * same transaction that marks the row `reposted`, so a crash never leaves a voucher half made again.
 */

export const REPOST_TYPE = 'repostAccountingLedger';
export const REPOST_PAYMENT_TYPE = 'repostPaymentLedger';
/** `MAX_VOUCHERS_PER_REPOST`. */
export const MAX_VOUCHERS_PER_REPOST = 50;
/** A row `running` for this long is taken again; ERPNext's job timeout is 1500 seconds. */
export const ROW_TIMEOUT_SECONDS = 1_500;
/** A row whose process died this many times is given up (`failed`), so a voucher that kills the process does not loop forever. */
export const MAX_ROW_ATTEMPTS = 3;
/** The vouchers of the payment ledger (repost_payment_ledger.py `get_vouchers`). */
export const PAYMENT_LEDGER_TYPES = [
  'salesInvoice',
  'purchaseInvoice',
  'journalEntry',
  'paymentEntry',
] as const;
export const REPOST_STATUSES = [
  'queued',
  'inProgress',
  'partiallyReposted',
  'completed',
  'failed',
  'cancelled',
] as const;
export const PAYMENT_REPOST_STATUSES = [
  'queued',
  'completed',
  'failed',
] as const;
export const ROW_STATUSES = [
  'pending',
  'running',
  'reposted',
  'skipped',
  'failed',
] as const;

type Row = Record<string, unknown>;

interface Kind {
  readonly type: string;
  readonly table: string;
  readonly rowsTable: string;
  readonly statusColumn: string;
  readonly errorColumn: string;
}
const ACCOUNTING_KIND: Kind = {
  type: REPOST_TYPE,
  table: 'repost_accounting_ledgers',
  rowsTable: 'repost_accounting_ledger_items',
  statusColumn: 'repost_status',
  errorColumn: 'error_log',
};
const PAYMENT_KIND: Kind = {
  type: REPOST_PAYMENT_TYPE,
  table: 'repost_payment_ledgers',
  rowsTable: 'repost_payment_ledger_items',
  statusColumn: 'repost_status',
  errorColumn: 'repost_error_log',
};
const KINDS: Readonly<Record<string, Kind>> = {
  [REPOST_TYPE]: ACCOUNTING_KIND,
  [REPOST_PAYMENT_TYPE]: PAYMENT_KIND,
};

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
const oneRow = async (query: PromiseLike<unknown>): Promise<Row | undefined> =>
  (await query) as Row | undefined;
const manyRows = async (query: PromiseLike<unknown>): Promise<Row[]> =>
  (await query) as Row[];

const refuse = (
  reason: AccountingErrorReason,
  message: string,
  fieldName?: string,
  metadata?: Readonly<Record<string, unknown>>,
): never => {
  throw new AccountingError(reason, message, fieldName, metadata);
};

// ---------------------------------------------------------------------------------------------------------------------
// The declarations

const field = (
  prefix: string,
  name: string,
  definition: Omit<DocumentFieldDefinition, 'title'>,
): DocumentFieldDefinition => ({
  ...definition,
  title: `${prefix}.fields.${name}`,
});
const choiceField = (
  prefix: string,
  name: string,
  values: readonly string[],
  options: { readonly required?: boolean; readonly default?: string } = {},
): DocumentFieldDefinition =>
  field(prefix, name, {
    type: 'choice',
    options: values.map((value) => ({
      value,
      title: `${prefix}.options.${name}.${value}`,
    })),
    filterable: true,
    ...options,
  });

const A = 'accounting.repostAccountingLedger';
const P = 'accounting.repostPaymentLedger';

export const repostServiceToken: ServiceToken<RepostService> =
  createServiceToken<RepostService>('erp2.accounting.repostService');

const followUp = (kind: string) => ({
  name: 'runRepost',
  on: 'approved' as const,
  title: `accounting.${kind}.followUps.runRepost`,
  retry: { attempts: 5, backoffMs: 5_000, factor: 2 },
  timeoutMs: 240_000,
  run: async (context: {
    readonly record: Readonly<Record<string, unknown>>;
    readonly resolve: <T>(token: ServiceToken<T>) => T;
  }) => {
    await context
      .resolve(repostServiceToken)
      .run(kind, String(context.record.id));
  },
});

/** The voucher columns of a row: the type of the voucher and its id; the number and the status are the job's and the rules'. */
const rowFields = (prefix: string): Record<string, DocumentFieldDefinition> => ({
  voucherType: field(prefix, 'voucherType', {
    type: 'string',
    maxLength: 64,
    required: true,
  }),
  voucherNo: field(prefix, 'voucherNo', {
    type: 'string',
    maxLength: 64,
    required: true,
    filterable: true,
  }),
  voucherNumber: field(prefix, 'voucherNumber', {
    type: 'string',
    maxLength: 100,
  }),
  status: choiceField(prefix, 'status', ROW_STATUSES, { default: 'pending' }),
  traceback: field(prefix, 'traceback', { type: 'text' }),
});

export function createRepostAccountingLedgerType(
  onStep: NonNullable<DocumentTypeDefinition['onStep']>,
) {
  return defineDocumentType({
    key: REPOST_TYPE,
    collection: 'repostAccountingLedgers',
    kind: 'document',
    title: `${A}.title`,
    subsystem: ACCOUNTING_SUBSYSTEM,
    // ACC-RAL-.YYYY.-: counted again each year.
    numbering: { pattern: 'GLS-{YYYY}-{#####}', reset: 'year' },
    fields: {
      deleteCancelledEntries: field(A, 'deleteCancelledEntries', {
        type: 'boolean',
        default: false,
      }),
      repostStatus: choiceField(A, 'repostStatus', REPOST_STATUSES),
      errorLog: field(A, 'errorLog', { type: 'text' }),
    },
    lines: [
      {
        key: 'vouchers',
        collection: 'repostAccountingLedgerItems',
        title: `${A}.lines.vouchers`,
        fields: rowFields(A),
      },
    ],
    process: { followUps: [followUp(REPOST_TYPE)] },
    onStep,
  });
}

export function createRepostPaymentLedgerType(
  onStep: NonNullable<DocumentTypeDefinition['onStep']>,
) {
  return defineDocumentType({
    key: REPOST_PAYMENT_TYPE,
    collection: 'repostPaymentLedgers',
    kind: 'document',
    title: `${P}.title`,
    subsystem: ACCOUNTING_SUBSYSTEM,
    numbering: { pattern: 'GLP-{YYYY}-{#####}', reset: 'year' },
    fields: {
      postingDate: field(P, 'postingDate', {
        type: 'date',
        required: true,
        filterable: true,
      }),
      // Optional as `voucher_type` of Repost Payment Ledger: blank is every type (`get_vouchers`).
      voucherType: choiceField(P, 'voucherType', PAYMENT_LEDGER_TYPES),
      addManually: field(P, 'addManually', {
        type: 'boolean',
        default: false,
      }),
      repostStatus: choiceField(P, 'repostStatus', PAYMENT_REPOST_STATUSES),
      repostErrorLog: field(P, 'repostErrorLog', { type: 'text' }),
    },
    lines: [
      {
        key: 'repostVouchers',
        collection: 'repostPaymentLedgerItems',
        title: `${P}.lines.repostVouchers`,
        fields: rowFields(P),
      },
    ],
    process: { followUps: [followUp(REPOST_PAYMENT_TYPE)] },
    onStep,
  });
}

// ---------------------------------------------------------------------------------------------------------------------
// The checks

interface VoucherRef {
  readonly voucherType: string;
  readonly voucherNo: string;
}
interface Found {
  readonly id: string;
  readonly number: string | null;
  readonly status: string;
  readonly postingStatus: string | null;
  readonly postingDate: string | null;
}

/** A voucher of a type that posts, or undefined. */
async function readVoucher(
  tx: DatabaseConnection,
  registry: DocumentRegistry,
  ref: VoucherRef,
): Promise<Found | undefined> {
  const type = registry.get(ref.voucherType);
  if (!type?.accounting) return undefined;
  const row = await tx.query
    .selectFrom(type.collection)
    .selectAll()
    .where('id', '=', ref.voucherNo)
    .executeTakeFirst<Record<string, unknown>>();
  if (!row) return undefined;
  return {
    id: str(row.id),
    number: text(row.number),
    status: str(row.status),
    postingStatus: text(row.postingStatus),
    postingDate: dateText(row[type.accounting.postingDate]),
  };
}

/**
 * `validate_vouchers` and `validate_for_closed_fiscal_year` of repost_accounting_ledger.py: at least one voucher and at most 50, of
 * the types the settings allow, none twice, each approved, and none dated in a closed fiscal year (the latest approved period
 * closing voucher's end date is on or after the latest posting date of the vouchers of a type). Deferred revenue and expense
 * (`validate_for_deferred_accounting`) is not checked: erp2 has no deferred accounting.
 */
export async function validateAccountingRepost(
  tx: DatabaseConnection,
  registry: DocumentRegistry,
  header: { readonly deleteCancelledEntries: boolean },
  rows: readonly VoucherRef[],
): Promise<Map<string, Found>> {
  if (!rows.length)
    refuse(
      'ACCOUNTING_REPOST_NO_VOUCHERS',
      'Add at least one voucher to repost.',
      'lines.vouchers',
    );
  if (rows.length > MAX_VOUCHERS_PER_REPOST)
    refuse(
      'ACCOUNTING_REPOST_TOO_MANY',
      `A repost takes at most ${MAX_VOUCHERS_PER_REPOST} vouchers.`,
      'lines.vouchers',
      { limit: MAX_VOUCHERS_PER_REPOST },
    );
  const settings = await readSettings(tx);
  if (header.deleteCancelledEntries) assertCanDeleteCancelledEntries(settings);
  const allowed = new Set(repostTypesOf(settings.repostAllowedTypes));
  const found = new Map<string, Found>();
  const dates = new Map<string, string>();
  for (const [index, row] of rows.entries()) {
    const path = `lines.vouchers.${index}`;
    if (!allowed.has(row.voucherType))
      refuse(
        'ACCOUNTING_REPOST_TYPE_NOT_ALLOWED',
        `A ${row.voucherType} cannot be reposted: the Repost Accounting Ledger Settings do not allow the type.`,
        `${path}.voucherType`,
      );
    const key = `${row.voucherType}:${row.voucherNo}`;
    if (found.has(key))
      refuse(
        'ACCOUNTING_REPOST_DUPLICATE',
        'A voucher is listed twice.',
        `${path}.voucherNo`,
      );
    const voucher = await readVoucher(tx, registry, row);
    if (!voucher)
      return refuse(
        'ACCOUNTING_REPOST_VOUCHER_NOT_FOUND',
        `The ${row.voucherType} ${row.voucherNo} does not exist.`,
        `${path}.voucherNo`,
      );
    if (voucher.status !== 'approved')
      refuse(
        'ACCOUNTING_REPOST_VOUCHER_NOT_APPROVED',
        `The ${row.voucherType} ${voucher.number ?? voucher.id} is not approved.`,
        `${path}.voucherNo`,
      );
    found.set(key, voucher);
    if (voucher.postingDate) {
      const latest = dates.get(row.voucherType);
      if (!latest || voucher.postingDate > latest)
        dates.set(row.voucherType, voucher.postingDate);
    }
  }
  const closed = await lastClosedDate(tx);
  if (closed)
    for (const [type, latest] of dates)
      if (latest <= closed)
        refuse(
          'ACCOUNTING_REPOST_PERIOD_CLOSED',
          `A ${type} is dated ${latest}, in a fiscal year closed until ${closed}: it cannot be reposted.`,
          'lines.vouchers',
          { closedUntil: closed, postingDate: latest, voucherType: type },
        );
  return found;
}

/** The rows as the rules see them: what a client sent, with the status the job owns put back to `pending`. */
const refOf = (row: Record<string, unknown>): VoucherRef => ({
  voucherType: str(row.voucherType),
  voucherNo: str(row.voucherNo),
});

export function repostAccountingLedgerRules(deps: {
  readonly registry: DocumentRegistry;
}): DocumentRules {
  return {
    beforeCreate: (_context, values) => {
      delete values.repostStatus;
      delete values.errorLog;
      return Promise.resolve();
    },
    beforeUpdate: (_context, { values }) => {
      delete values.repostStatus;
      delete values.errorLog;
      return Promise.resolve();
    },
    lines: async (context, change) => {
      const rows = change.lines?.vouchers;
      if (!rows) return;
      const header = { ...(change.before ?? {}), ...change.values };
      const found = await validateAccountingRepost(
        context.tx,
        deps.registry,
        { deleteCancelledEntries: header.deleteCancelledEntries === true },
        rows.map(refOf),
      );
      for (const row of rows) {
        const voucher = found.get(`${str(row.voucherType)}:${str(row.voucherNo)}`);
        row.voucherNumber = voucher?.number ?? null;
        row.status = 'pending';
        row.traceback = null;
      }
    },
  };
}

export function repostPaymentLedgerRules(deps: {
  readonly registry: DocumentRegistry;
}): DocumentRules {
  const system = (values: Record<string, unknown>): void => {
    delete values.repostStatus;
    delete values.repostErrorLog;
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
      const header = { ...(change.before ?? {}), ...change.values };
      const type = str(header.voucherType);
      const postingDate = dateText(header.postingDate);
      if (type && !(PAYMENT_LEDGER_TYPES as readonly string[]).includes(type))
        refuse(
          'ACCOUNTING_REPOST_PAYMENT_TYPE',
          'Only a sales invoice, purchase invoice, journal entry or payment entry has payment ledger rows.',
          'voucherType',
        );
      let rows: Record<string, unknown>[];
      if (header.addManually !== true) {
        // `get_vouchers`: every approved voucher of the type (of every type when none is chosen) dated on or after the posting date.
        rows = [];
        for (const each of type ? [type] : PAYMENT_LEDGER_TYPES)
          rows.push(
            ...(await loadVouchers(context.tx, deps.registry, each, postingDate)),
          );
        change.replaceLines('repostVouchers', rows);
      } else rows = change.lines?.repostVouchers ?? [];
      if (header.addManually === true && !change.lines?.repostVouchers) return;
      const seen = new Set<string>();
      for (const [index, row] of rows.entries()) {
        const path = `lines.repostVouchers.${index}`;
        const ref = refOf(row);
        if (
          type
            ? ref.voucherType !== type
            : !(PAYMENT_LEDGER_TYPES as readonly string[]).includes(
                ref.voucherType,
              )
        )
          refuse(
            'ACCOUNTING_REPOST_PAYMENT_TYPE',
            'Every voucher must be of the type chosen above.',
            `${path}.voucherType`,
          );
        if (seen.has(ref.voucherNo))
          refuse(
            'ACCOUNTING_REPOST_DUPLICATE',
            'A voucher is listed twice.',
            `${path}.voucherNo`,
          );
        seen.add(ref.voucherNo);
        const voucher = await readVoucher(context.tx, deps.registry, ref);
        if (!voucher)
          refuse(
            'ACCOUNTING_REPOST_VOUCHER_NOT_FOUND',
            `The ${ref.voucherType} ${ref.voucherNo} does not exist.`,
            `${path}.voucherNo`,
          );
        row.voucherNumber = voucher?.number ?? null;
        row.status = 'pending';
        row.traceback = null;
      }
    },
  };
}

/** The approved vouchers of a type dated on or after `from` (all of them when no date): the rows of a payment ledger repost. */
async function loadVouchers(
  tx: DatabaseConnection,
  registry: DocumentRegistry,
  voucherType: string,
  from: string | null,
): Promise<Record<string, unknown>[]> {
  const type = registry.get(voucherType);
  if (!type?.accounting) return [];
  const knex = await tx.client<Knex>();
  const table =
    (await tx.collections.getPhysical(type.collection))?.tableName ??
    type.collection;
  const date = String(type.accounting.postingDate).replace(
    /[A-Z]/gu,
    (letter) => `_${letter.toLowerCase()}`,
  );
  const query = knex(table)
    .select('id', 'number')
    .where('status', 'approved')
    .where('posting_status', 'posted')
    .orderBy(date)
    .orderBy('id');
  if (from) query.where(date, '>=', from);
  return (await manyRows(query)).map((row) => ({
    voucherType,
    voucherNo: str(row.id),
    voucherNumber: text(row.number),
    status: 'pending',
  }));
}

// ---------------------------------------------------------------------------------------------------------------------
// The service

export interface RepostDeps {
  readonly database: DatabaseManager;
  readonly registry: DocumentRegistry;
  readonly posting: () => PostingService;
  readonly now?: () => Date;
  /** Tests shorten the timeout of a row. */
  readonly rowTimeoutSeconds?: number;
}

export class RepostService {
  constructor(private readonly deps: RepostDeps) {}

  private now(): Date {
    return this.deps.now?.() ?? new Date();
  }

  private get connection(): DatabaseConnection {
    return this.deps.database.connection();
  }

  private kind(type: string): Kind {
    const kind = KINDS[type];
    if (!kind) throw new Error(`${type} is not a repost document.`);
    return kind;
  }

  /**
   * The approval's step (`on_submit`): the checks run again on the rows as stored (a setting or a voucher may have changed since
   * the draft was saved), and the document is `queued`. Cancelling is refused while the job runs; afterwards it is `cancelled`.
   */
  async onStep(
    tx: DatabaseConnection,
    type: string,
    step: { readonly id: string; readonly transition: string; readonly to: string },
  ): Promise<void> {
    const kind = this.kind(type);
    const knex = await tx.client<Knex>();
    if (step.transition === 'cancel') {
      const current = await oneRow(knex(kind.table).where('id', step.id).first());
      if (str(current?.[kind.statusColumn]) === 'inProgress')
        refuse(
          'ACCOUNTING_REPOST_IN_PROGRESS',
          'The repost is running: wait until it ends before cancelling it.',
        );
      if (type === REPOST_TYPE)
        await knex(kind.table)
          .where('id', step.id)
          .update({ [kind.statusColumn]: 'cancelled' });
      return;
    }
    if (
      step.to !== 'approved' ||
      (step.transition !== 'submit' && step.transition !== 'approve')
    )
      return;
    const header = await oneRow(knex(kind.table).where('id', step.id).first());
    const rows = (
      await manyRows(
        knex(kind.rowsTable)
          .where('document_id', step.id)
          .orderBy('sort')
          .orderBy('id'),
      )
    ).map((row) => ({
      voucherType: str(row.voucher_type),
      voucherNo: str(row.voucher_no),
    }));
    if (type === REPOST_TYPE)
      await validateAccountingRepost(
        tx,
        this.deps.registry,
        { deleteCancelledEntries: header?.delete_cancelled_entries === true || header?.delete_cancelled_entries === 1 },
        rows,
      );
    else if (!rows.length)
      refuse(
        'ACCOUNTING_REPOST_NO_VOUCHERS',
        'Add at least one voucher to repost.',
        'lines.repostVouchers',
      );
    await knex(kind.rowsTable)
      .where('document_id', step.id)
      .update({ status: 'pending', traceback: null, claimed_at: null, attempts: 0 });
    await knex(kind.table)
      .where('id', step.id)
      .update({ [kind.statusColumn]: 'queued', [kind.errorColumn]: null });
  }

  /**
   * `start_repost`: what the person's "Repost" button does. A completed or cancelled document is not started again, one that is
   * running is refused; a failed or partially reposted one takes its failed rows again. Then the job runs on the caller's turn.
   */
  async start(type: string, id: string): Promise<string> {
    const kind = this.kind(type);
    const knex = await this.connection.client<Knex>();
    const doc = await oneRow(knex(kind.table).where('id', id).first());
    if (!doc) throw new Error(`The ${type} ${id} does not exist.`);
    if (str(doc.status) !== 'approved')
      refuse(
        'ACCOUNTING_REPOST_NOT_APPROVED',
        'Approve the repost before starting it.',
      );
    const state = str(doc[kind.statusColumn]);
    if (state === 'completed' || state === 'cancelled')
      refuse(
        'ACCOUNTING_REPOST_FINISHED',
        `The repost is ${state}: it cannot be started again.`,
      );
    if (await this.isRunning(kind, id))
      refuse(
        'ACCOUNTING_REPOST_IN_PROGRESS',
        'The repost is already running.',
      );
    await knex(kind.rowsTable)
      .where('document_id', id)
      .whereIn('status', ['failed', 'running'])
      .update({ status: 'pending', claimed_at: null, attempts: 0 });
    await knex(kind.table)
      .where('id', id)
      .update({ [kind.statusColumn]: 'queued' });
    await this.run(type, id);
    const after = await oneRow(knex(kind.table).where('id', id).first(kind.statusColumn));
    return str(after?.[kind.statusColumn]);
  }

  /** A row `running` and not past its timeout: some process is working on the document. */
  private async isRunning(kind: Kind, id: string): Promise<boolean> {
    const knex = await this.connection.client<Knex>();
    const stale = new Date(this.now().getTime() - this.timeoutSeconds() * 1000);
    const live = await oneRow(
      knex(kind.rowsTable)
        .where('document_id', id)
        .where('status', 'running')
        .where('claimed_at', '>=', stale)
        .first('id'),
    );
    return Boolean(live);
  }

  private timeoutSeconds(): number {
    return this.deps.rowTimeoutSeconds ?? ROW_TIMEOUT_SECONDS;
  }

  /**
   * `repost` (the job): claims a row at a time and reposts its voucher, until none is left to claim. Every process may call it at
   * once; each claims different rows. Returns the status of the document when this call is over.
   */
  async run(type: string, id: string): Promise<string> {
    const kind = this.kind(type);
    const knex = await this.connection.client<Knex>();
    const doc = await oneRow(knex(kind.table).where('id', id).first());
    if (!doc || str(doc.status) !== 'approved') return '';
    const state = str(doc[kind.statusColumn]);
    if (state === 'completed' || state === 'cancelled') return state;
    if (type === REPOST_TYPE && state === 'queued')
      await knex(kind.table)
        .where({ id, [kind.statusColumn]: 'queued' })
        .update({ [kind.statusColumn]: 'inProgress' });
    for (;;) {
      const claim = await this.claimRow(kind, id);
      if (!claim) break;
      await this.repostRow(kind, doc, claim);
    }
    return this.finish(kind, id);
  }

  /** An atomic claim: the next `pending` row, or one `running` past the timeout. */
  private async claimRow(
    kind: Kind,
    id: string,
  ): Promise<{ id: string; voucherType: string; voucherNo: string; claimedAt: Date } | null> {
    const knex = await this.connection.client<Knex>();
    const stale = new Date(this.now().getTime() - this.timeoutSeconds() * 1000);
    for (let attempt = 0; attempt < 5; attempt += 1) {
      const next = await oneRow(
        knex(kind.rowsTable)
          .where('document_id', id)
          .where(function () {
            this.where('status', 'pending').orWhere(function () {
              this.where('status', 'running').where('claimed_at', '<', stale);
            });
          })
          .orderBy('sort')
          .orderBy('id')
          .first(),
      );
      if (!next) return null;
      if (str(next.status) === 'running' && num(next.attempts) >= MAX_ROW_ATTEMPTS) {
        // Its process died on this voucher again and again: give it up, as a failure the person can read.
        await knex(kind.rowsTable)
          .where({ id: str(next.id), status: 'running' })
          .update({
            status: 'failed',
            traceback: `The voucher was taken ${MAX_ROW_ATTEMPTS} times and its process died each time.`,
          });
        continue;
      }
      const claimedAt = this.now();
      // The condition repeats what was read, so a second process that read the same row updates nothing.
      const changed = await knex(kind.rowsTable)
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
          voucherType: str(next.voucher_type),
          voucherNo: str(next.voucher_no),
          claimedAt,
        };
    }
    return null;
  }

  /** One voucher, in one transaction: the ledger rows and the row's status commit together. */
  private async repostRow(
    kind: Kind,
    doc: Row,
    claim: { id: string; voucherType: string; voucherNo: string; claimedAt: Date },
  ): Promise<void> {
    try {
      await this.connection.transaction(async (tx) => {
        const knex = await tx.client<Knex>();
        await lockEntries(tx, [docKey(claim.voucherType, claim.voucherNo)]);
        const voucher = await readVoucher(tx, this.deps.registry, claim);
        let outcome: 'reposted' | 'skipped' = 'reposted';
        let note: string | null = null;
        if (
          !voucher ||
          voucher.status !== 'approved' ||
          voucher.postingStatus !== 'posted'
        ) {
          // A cancelled voucher (docstatus 2) is skipped, as is one that was never posted: there is nothing to make again.
          outcome = 'skipped';
          note = voucher
            ? `The ${claim.voucherType} is ${voucher.status === 'approved' ? 'not posted' : voucher.status}.`
            : 'The voucher no longer exists.';
        } else if (kind.type === REPOST_TYPE) {
          await this.deps.posting().repostVoucher(tx, {
            type: claim.voucherType,
            id: claim.voucherNo,
            deleteCancelledEntries:
              doc.delete_cancelled_entries === true ||
              doc.delete_cancelled_entries === 1,
          });
        } else {
          await this.deps.posting().rebuildPaymentLedger(tx, {
            type: claim.voucherType,
            id: claim.voucherNo,
            purge: true,
          });
        }
        // Only the claim that still holds saves its result (the row may have been taken again after the timeout).
        const saved = await knex(kind.rowsTable)
          .where({ id: claim.id, status: 'running' })
          .where('claimed_at', claim.claimedAt)
          .update({ status: outcome, traceback: note });
        if (saved !== 1) throw new Error('The row was taken by another process.');
      });
    } catch (error) {
      const knex = await this.connection.client<Knex>();
      const message =
        error instanceof Error ? (error.stack ?? error.message) : String(error);
      await knex(kind.rowsTable)
        .where({ id: claim.id, status: 'running' })
        .where('claimed_at', claim.claimedAt)
        .update({ status: 'failed', traceback: message.slice(0, 8000) });
    }
  }

  /**
   * `_derive_status`: once no row is `pending` or `running` the document is `completed` (every row reposted or skipped), `failed`
   * (none) or partially reposted; the failures are gathered in the error log. Called by whichever process ends the last row.
   */
  private async finish(kind: Kind, id: string): Promise<string> {
    const knex = await this.connection.client<Knex>();
    const rows = await manyRows(
      knex(kind.rowsTable).where('document_id', id).orderBy('sort').orderBy('id'),
    );
    if (rows.some((row) => ['pending', 'running'].includes(str(row.status))))
      return 'inProgress';
    const handled = rows.filter((row) =>
      ['reposted', 'skipped'].includes(str(row.status)),
    ).length;
    const failed = rows.filter((row) => str(row.status) === 'failed');
    const status =
      handled === rows.length
        ? 'completed'
        : kind.type === REPOST_PAYMENT_TYPE || handled === 0
          ? 'failed'
          : 'partiallyReposted';
    const log = failed
      .map((row) => `${str(row.voucher_type)} ${str(row.voucher_no)}\n${str(row.traceback)}`)
      .join('\n\n');
    await knex(kind.table)
      .where('id', id)
      .whereNot(kind.statusColumn, 'cancelled')
      .update({ [kind.statusColumn]: status, [kind.errorColumn]: log || null });
    return status;
  }

  /** What the schedule runs: every approved document the process that began it left unfinished (or its rows `running` past the timeout). */
  async sweep(): Promise<void> {
    const knex = await this.connection.client<Knex>();
    for (const kind of [ACCOUNTING_KIND, PAYMENT_KIND]) {
      const ids = (
        await manyRows(
          knex(kind.table)
            .where('status', 'approved')
            .whereIn(
              kind.statusColumn,
              kind.type === REPOST_TYPE ? ['queued', 'inProgress'] : ['queued'],
            )
            .select('id'),
        )
      ).map((row) => str(row.id));
      for (const id of ids) await this.run(kind.type, id);
    }
  }
}
