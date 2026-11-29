import { randomBytes } from 'node:crypto';

import type { DatabaseConnection, DatabaseManager } from '@nocobase/db';
import {
  createServiceToken,
  type ServiceToken,
} from '@nocobase/service-provider';
import type { Knex } from 'knex';

import type { AuditService } from '../audit/service.js';
import { catalog, choice, field, link } from '../catalogs/types.js';
import type {
  DocumentRegistry,
  DocumentType,
} from '../documents/registry.js';
import { defineDocumentType } from '../documents/registry.js';
import type { DocumentRules } from '../documents/rules.js';
import { mergeAccountIn } from './account-merge.js';
import { AccountingError, type AccountingErrorReason } from './errors.js';
import { readAccount } from './records.js';
import { ACCOUNTING_SUBSYSTEM } from './types.js';

/**
 * Ledger Merge (accounts/doctype/ledger_merge/ledger_merge.py; docs/design/accounting-fields/gd2-so-ky-chieu.md 6.1): one target
 * account and a list of accounts to merge into it. It is **not submitted** (a catalog here, as in ERPNext it has no docstatus
 * workflow): saving it checks the rows, a person starts it, and the job merges the rows one account at a time, each in its own
 * transaction, marking the row `merged` or giving the error (`merge_accounts` and `start_merge`; the "Retry" button is `start`).
 *
 * erp2 runs the job as the repost tools do: a row is claimed by an atomic update (a row not merged, without an error, whose claim is
 * empty or older than {@link ROW_TIMEOUT_SECONDS}), so two processes merge different accounts and never the same one; the schedule
 * `erp2.accounting-repost` carries on a started merge whose process died. The merge of one account is {@link mergeAccountIn}.
 */

export const ledgerMergeServiceToken: ServiceToken<LedgerMergeService> =
  createServiceToken<LedgerMergeService>('erp2.accounting.ledgerMergeService');

export const LEDGER_MERGE_TYPE = 'ledgerMerge';
export const LEDGER_MERGE_STATUSES = [
  'pending',
  'success',
  'partialSuccess',
  'error',
] as const;
export const ROW_TIMEOUT_SECONDS = 1_500;
const MERGE_TABLE = 'ledger_merges';
const ROWS_TABLE = 'ledger_merge_accounts';

type Row = Record<string, unknown>;
const str = (value: unknown): string =>
  typeof value === 'string'
    ? value
    : typeof value === 'number' || typeof value === 'bigint'
      ? String(value)
      : '';
const flag = (value: unknown): boolean => value === true || value === 1;
const manyRows = async (query: PromiseLike<unknown>): Promise<Row[]> =>
  (await query) as Row[];
const oneRow = async (query: PromiseLike<unknown>): Promise<Row | undefined> =>
  (await query) as Row | undefined;

const refuse = (
  reason: AccountingErrorReason,
  message: string,
  fieldName?: string,
): never => {
  throw new AccountingError(reason, message, fieldName);
};

const declared = catalog(
  LEDGER_MERGE_TYPE,
  'ledgerMerges',
  ACCOUNTING_SUBSYSTEM,
  'GB',
  {
    account: link('account', { required: true }),
    status: choice('ledgerMergeStatus', LEDGER_MERGE_STATUSES, {
      default: 'pending',
      required: false,
    }),
    rootType: field('rootType', { type: 'string', maxLength: 16 }),
    accountName: field('accountName', { type: 'string', maxLength: 255 }),
    isGroup: field('isGroup', { type: 'boolean', default: false }),
    accountType: field('accountType', { type: 'string', maxLength: 64 }),
    mergeStartedAt: field('mergeStartedAt', { type: 'datetime' }),
  },
  [
    {
      key: 'mergeAccounts',
      collection: 'ledgerMergeAccounts',
      title: 'catalogs.lines.mergeAccounts',
      fields: {
        // A string, not a link: the account goes when it is merged, and the row keeps its id as the record of what was merged.
        account: field('account', {
          type: 'string',
          maxLength: 64,
          required: true,
        }),
        merged: field('merged', { type: 'boolean', default: false }),
        accountName: field('accountName', { type: 'string', maxLength: 255 }),
        error: field('error', { type: 'text' }),
      },
    },
  ],
);

/** `name` is the label the rule makes (ERPNext: `{account_name} merger on {timestamp}`), so a client need not send one. */
export const LEDGER_MERGE_DECLARED: DocumentType = defineDocumentType({
  ...declared,
  fields: {
    ...declared.fields,
    name: field('name', {
      type: 'string',
      searchable: true,
      filterable: true,
    }),
  },
});

/** The row of a target account, or a refusal naming the field. */
async function targetOf(tx: DatabaseConnection, id: string, path: string) {
  const account = await readAccount(tx, id);
  if (!account)
    return refuse(
      'ACCOUNTING_ACCOUNT_MERGE',
      `The account ${id} does not exist.`,
      path,
    );
  return account;
}

export function ledgerMergeRules(): DocumentRules {
  const guard = (before: Readonly<Record<string, unknown>> | undefined) => {
    if (before && before.mergeStartedAt && before.status === 'pending')
      refuse(
        'ACCOUNTING_MERGE_IN_PROGRESS',
        'The merge is running: wait until it ends.',
      );
  };
  return {
    beforeCreate: async ({ tx }, values) => {
      const target = await targetOf(tx, str(values.account), 'account');
      values.accountName = target.name;
      values.isGroup = target.isGroup;
      values.accountType = target.accountType;
      values.rootType = target.rootType;
      values.status = 'pending';
      delete values.mergeStartedAt;
      // `autoname`: "{account_name} merger on {timestamp}" (the suffix keeps two merges into one account apart).
      values.name = `${target.name} merger on ${new Date().toISOString().slice(0, 19).replace('T', ' ')} ${randomBytes(2).toString('hex')}`;
    },
    beforeUpdate: (_context, { before, values }) => {
      guard(before);
      if (
        values.account !== undefined &&
        values.account !== before.account
      )
        refuse(
          'ACCOUNTING_MERGE_ACCOUNT_LOCKED',
          'The account to merge into cannot be changed after the record is saved.',
          'account',
        );
      delete values.status;
      delete values.mergeStartedAt;
      delete values.accountName;
      delete values.isGroup;
      delete values.accountType;
      delete values.rootType;
      return Promise.resolve();
    },
    beforeRemove: (_context, { before }) => {
      guard(before);
      return Promise.resolve();
    },
    lines: async ({ tx }, change) => {
      const rows = change.lines?.mergeAccounts;
      if (!rows) return;
      const header = { ...(change.before ?? {}), ...change.values };
      const targetId = str(header.account);
      const target = await targetOf(tx, targetId, 'account');
      // The rows already merged stay as they were (their account is gone); the others are checked as `get_accounts` filters them.
      const knex = await tx.client<Knex>();
      const stored = change.id
        ? await manyRows(knex(ROWS_TABLE).where('document_id', change.id))
        : [];
      const mergedBefore = new Map(
        stored.filter((row) => flag(row.merged)).map((row) => [str(row.account), row]),
      );
      const seen = new Set<string>();
      for (const [index, row] of rows.entries()) {
        const path = `lines.mergeAccounts.${index}.account`;
        const id = str(row.account);
        if (seen.has(id))
          refuse(
            'ACCOUNTING_MERGE_ROW_DUPLICATE',
            'An account is listed twice.',
            path,
          );
        seen.add(id);
        const done = mergedBefore.get(id);
        if (done) {
          row.merged = true;
          row.accountName = str(done.account_name) || null;
          row.error = null;
          continue;
        }
        if (id === targetId)
          refuse(
            'ACCOUNTING_MERGE_SAME_ACCOUNT',
            'An account cannot be merged into itself.',
            path,
          );
        const account = await targetOf(tx, id, path);
        if (
          account.isGroup !== target.isGroup ||
          account.rootType !== target.rootType ||
          (!account.isGroup &&
            (account.accountType ?? '') !== (target.accountType ?? ''))
        )
          refuse(
            'ACCOUNTING_MERGE_ROW_TARGET',
            'Only an account with the same group flag, root type and, for a ledger account, account type can be merged.',
            path,
          );
        row.accountName = account.name;
        row.merged = false;
        row.error = null;
      }
    },
  };
}

export interface LedgerMergeDeps {
  readonly database: DatabaseManager;
  readonly registry: DocumentRegistry;
  readonly audit: () => AuditService | undefined;
  readonly now?: () => Date;
  readonly rowTimeoutSeconds?: number;
}

export class LedgerMergeService {
  constructor(private readonly deps: LedgerMergeDeps) {}

  private now(): Date {
    return this.deps.now?.() ?? new Date();
  }

  private get connection(): DatabaseConnection {
    return this.deps.database.connection();
  }

  private timeoutSeconds(): number {
    return this.deps.rowTimeoutSeconds ?? ROW_TIMEOUT_SECONDS;
  }

  /**
   * `start_merge` and the Retry button: refused while a row is being merged (a fresh claim); the rows that failed are cleared and
   * the job runs. Returns the status of the record when this call is over.
   */
  async start(id: string): Promise<string> {
    const knex = await this.connection.client<Knex>();
    const doc = await oneRow(knex(MERGE_TABLE).where('id', id).first());
    if (!doc) throw new Error(`The ledger merge ${id} does not exist.`);
    if (str(doc.status) === 'success')
      refuse('ACCOUNTING_MERGE_IN_PROGRESS', 'Every account is already merged.');
    const stale = new Date(this.now().getTime() - this.timeoutSeconds() * 1000);
    const live = await oneRow(
      knex(ROWS_TABLE)
        .where('document_id', id)
        .where('merged', false)
        .where('claimed_at', '>=', stale)
        .first('id'),
    );
    if (live)
      refuse('ACCOUNTING_MERGE_IN_PROGRESS', 'The merge is already running.');
    await knex(ROWS_TABLE)
      .where('document_id', id)
      .where('merged', false)
      .update({ error: null, claimed_at: null, attempts: 0 });
    await knex(MERGE_TABLE)
      .where('id', id)
      .update({ status: 'pending', merge_started_at: this.now() });
    return this.run(id);
  }

  /** `merge_accounts`: claims a row at a time and merges its account, until none is left to claim. Every process may call it at once. */
  async run(id: string): Promise<string> {
    const knex = await this.connection.client<Knex>();
    const doc = await oneRow(knex(MERGE_TABLE).where('id', id).first());
    if (!doc || !doc.merge_started_at) return str(doc?.status);
    for (;;) {
      const claim = await this.claim(id);
      if (!claim) break;
      await this.mergeRow(doc, claim);
    }
    return this.finish(id);
  }

  private async claim(
    id: string,
  ): Promise<{ id: string; account: string; claimedAt: Date } | null> {
    const knex = await this.connection.client<Knex>();
    const stale = new Date(this.now().getTime() - this.timeoutSeconds() * 1000);
    for (let attempt = 0; attempt < 5; attempt += 1) {
      const next = await oneRow(
        knex(ROWS_TABLE)
          .where('document_id', id)
          .where('merged', false)
          .whereNull('error')
          .where(function () {
            this.whereNull('claimed_at').orWhere('claimed_at', '<', stale);
          })
          .orderBy('sort')
          .orderBy('id')
          .first(),
      );
      if (!next) return null;
      const claimedAt = this.now();
      const changed = await knex(ROWS_TABLE)
        .where('id', str(next.id))
        .where('merged', false)
        .whereNull('error')
        .where(function () {
          if (next.claimed_at === null || next.claimed_at === undefined)
            this.whereNull('claimed_at');
          else this.where('claimed_at', next.claimed_at as Date);
        })
        .update({
          claimed_at: claimedAt,
          attempts: Number(next.attempts ?? 0) + 1,
        });
      if (changed === 1)
        return { id: str(next.id), account: str(next.account), claimedAt };
    }
    return null;
  }

  private async mergeRow(
    doc: Row,
    claim: { id: string; account: string; claimedAt: Date },
  ): Promise<void> {
    try {
      await this.connection.transaction(async (tx) => {
        await mergeAccountIn(
          tx,
          {
            registry: this.deps.registry,
            audit: this.deps.audit(),
            ...(this.deps.now ? { now: this.deps.now } : {}),
          },
          claim.account,
          str(doc.account),
        );
        const knex = await tx.client<Knex>();
        const saved = await knex(ROWS_TABLE)
          .where({ id: claim.id, merged: false })
          .where('claimed_at', claim.claimedAt)
          .update({ merged: true, error: null, claimed_at: null });
        if (saved !== 1) throw new Error('The row was taken by another process.');
      });
    } catch (error) {
      const knex = await this.connection.client<Knex>();
      const text = error instanceof Error ? error.message : String(error);
      // A refusal of the rules carries its reason code: the row keeps it in front of the English text ("CODE: message") so the
      // screen can say the reason in the viewer's language (`docs.errors.<code>`) and fall back to the text.
      const reason = (error as { reason?: unknown } | null)?.reason;
      const message =
        typeof reason === 'string' && /^ACCOUNTING_[A-Z0-9_]+$/u.test(reason)
          ? `${reason}: ${text}`
          : text;
      await knex(ROWS_TABLE)
        .where({ id: claim.id, merged: false })
        .where('claimed_at', claim.claimedAt)
        .update({ error: message.slice(0, 4000), claimed_at: null });
    }
  }

  /** Once no row can be claimed: `success` (all merged), `error` (none) or `partialSuccess`; a row still claimed leaves it `pending`. */
  private async finish(id: string): Promise<string> {
    const knex = await this.connection.client<Knex>();
    const rows = await manyRows(knex(ROWS_TABLE).where('document_id', id));
    const merged = rows.filter((row) => flag(row.merged)).length;
    const unfinished = rows.some(
      (row) => !flag(row.merged) && row.error === null,
    );
    if (unfinished) return 'pending';
    const status =
      merged === rows.length
        ? 'success'
        : merged === 0
          ? 'error'
          : 'partialSuccess';
    await knex(MERGE_TABLE).where('id', id).update({ status });
    return status;
  }

  /** What the schedule runs: a merge that was started and has rows left (its process died) is carried on. */
  async sweep(): Promise<void> {
    const knex = await this.connection.client<Knex>();
    const ids = (
      await manyRows(
        knex(MERGE_TABLE)
          .where('status', 'pending')
          .whereNotNull('merge_started_at')
          .select('id'),
      )
    ).map((row) => str(row.id));
    for (const id of ids) await this.run(id);
  }
}
