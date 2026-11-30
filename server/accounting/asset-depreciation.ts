import { randomUUID } from 'node:crypto';

import type { DatabaseConnection } from '@nocobase/db';
import type { Knex } from 'knex';

import type { DocumentCaller, DocumentService } from '../documents/service.js';
import type { AccountingMailer } from './accounting-mail.js';
import {
  bookIndexOf,
  DEPRECIABLE_STATUSES,
  knexOf,
  readAsset,
  readBooks,
  readSchedules,
  refreshAsset,
  type AssetFacts,
} from './asset-schedule.js';
import { readCategory } from './asset-rules.js';
import {
  ASSET_COLLECTION,
  ASSET_FINANCE_BOOKS_COLLECTION,
} from './asset-types.js';
import { companyToday } from './company-today.js';
import { readCompany } from './company.js';
import { activeOf, readDimensions } from './dimensions.js';
import { AccountingError } from './errors.js';
import {
  JOURNAL_COLLECTION,
  JOURNAL_LINES_COLLECTION,
  JOURNAL_TYPE,
} from './journal-types.js';
import { numberOf, precisionOf, roundTo } from './posting-math.js';
import { dateText, readAccount, text } from './records.js';
import { readSettings } from './settings.js';

/**
 * Booking depreciation (B20-2, docs/design/accounting-fields/gd3-tai-san.md 4; ERPNext `assets/doctype/asset/depreciation.py` and
 * `accounts/doctype/journal_entry/services/asset_service.py`).
 *
 * - **The entry**: for a row of a schedule that is due (`_make_journal_entry_for_depreciation`, depreciation.py:232) a journal entry of the
 *   type Depreciation Entry dated the row's date: Có the accumulated depreciation account, Nợ the depreciation expense account (ERPNext
 *   decides the side from the root type of the expense account; erp2 always debits the expense, decision of the spec 4.1), both lines on the
 *   cost centre of the card (or the company's depreciation cost centre), naming the card (`reference_type = Asset`) and carrying its
 *   accounting dimensions, in the finance book of the schedule. It is approved at once. It goes through `PostingService` as every journal
 *   entry does; nothing writes the ledger here.
 * - **What the entry does to the card** is `AssetService.update_asset_on_depreciation` (asset_service.py:58): `depreciationAfterStep`, the
 *   `afterStep` of the journal entry type, in the transaction that posts it: the row is linked to the entry with one atomic update that
 *   matches only a row with no entry (a second process that books the same row loses there and its approval rolls back), the value of the
 *   book goes down, the card's status and next date are made again. Cancelling the entry (`unlink_asset_reference`) gives all of it back.
 * - **The job** (4.3, `post_depreciation_entries`, depreciation.py:37): `runDepreciationJob`. One run row for each schedule row, unique on
 *   its id; a process takes it with an atomic update that only a free or expired run satisfies (`claimedUntil`); the work is done outside
 *   the claim's rows, in the entry's own transactions, and the link above is the last word on whether a row is booked.
 */

type Row = Record<string, unknown>;

const refuse = (
  reason: ConstructorParameters<typeof AccountingError>[0],
  message: string,
  field?: string,
  metadata?: Readonly<Record<string, unknown>>,
): never => {
  throw new AccountingError(reason, message, field, metadata);
};

export const DEPRECIATION_ENTRY = 'depreciationEntry';

// ------------------------------------------------------------------------------------------------------------------ the entry's effect

/**
 * The `afterStep` of the journal entry type, for a Depreciation Entry (`AssetService.update_asset_value`, `unlink_asset_reference`).
 * Every line that names a card (`reference_type = asset`), debits an expense account, adds its debit to the card's depreciation.
 */
export async function depreciationAfterStep(
  tx: DatabaseConnection,
  step: { readonly id: string; readonly cancelling: boolean },
): Promise<void> {
  const head = await tx.query
    .selectFrom(JOURNAL_COLLECTION)
    .select(['id', 'voucherType', 'postingDate', 'financeBook'])
    .where('id', '=', step.id)
    .executeTakeFirst<Row>();
  if (!head || text(head.voucherType) !== DEPRECIATION_ENTRY) return;
  const lines = await tx.query
    .selectFrom(JOURNAL_LINES_COLLECTION)
    .selectAll()
    .where('documentId', '=', step.id)
    .orderBy('sort')
    .orderBy('id')
    .execute<Row>();
  const touched = new Set<string>();
  for (const line of lines) {
    const assetId = text(line.referenceName);
    const debit = numberOf(line.debit);
    if (text(line.referenceType) !== 'asset' || !assetId || debit <= 0)
      continue;
    const account = await readAccount(tx, String(line.account));
    if (account?.rootType !== 'expense') continue;
    const asset = await readAsset(tx, assetId);
    if (!asset) continue;
    if (step.cancelling)
      await giveBack(tx, asset, step.id, text(head.financeBook), debit);
    else
      await apply(
        tx,
        asset,
        {
          id: step.id,
          postingDate: dateText(head.postingDate) ?? '',
          financeBook: text(head.financeBook),
        },
        text(line.referenceDetailNo),
        debit,
      );
    touched.add(assetId);
  }
  for (const id of touched) await refreshAsset(tx, id);
}

/** `update_asset_on_depreciation` (asset_service.py:58). */
async function apply(
  tx: DatabaseConnection,
  asset: AssetFacts,
  entry: { id: string; postingDate: string; financeBook: string | null },
  rowId: string | null,
  debit: number,
): Promise<void> {
  const knex = await knexOf(tx);
  if (!asset.calculateDepreciation) {
    await knex(ASSET_COLLECTION_TABLE)
      .where({ id: asset.id })
      .update({
        value_after_depreciation: knex.raw('value_after_depreciation - ?', [
          debit,
        ]),
      });
    return;
  }
  const company = await readCompany(tx);
  const precision = precisionOf(company.defaultCurrency);
  const books = await readBooks(tx, asset.id);
  const schedule = (await readSchedules(tx, asset.id, ['active'])).find(
    (item) => item.financeBook === entry.financeBook,
  );
  // `update_journal_entry_link_on_depr_schedule`: the row of the date and the amount that has no entry (or the row the line names).
  const row =
    (rowId ? schedule?.rows.find((item) => item.id === rowId) : undefined) ??
    schedule?.rows.find(
      (item) =>
        item.scheduleDate === entry.postingDate &&
        !item.journalEntry &&
        roundTo(item.depreciationAmount, precision) ===
          roundTo(debit, precision),
    );
  if (rowId && row) {
    const linked = await knex('depreciation_schedule_rows')
      .where({ id: row.id })
      .whereNull('journal_entry')
      .update({ journal_entry: entry.id });
    if (!linked)
      refuse(
        'ACCOUNTING_ASSET_DEPR_ROW_BOOKED',
        'This depreciation period already has an entry.',
        'lines',
        { row: row.id },
      );
  } else if (row && !row.journalEntry)
    await knex('depreciation_schedule_rows')
      .where({ id: row.id })
      .whereNull('journal_entry')
      .update({ journal_entry: entry.id });
  // `update_value_after_depreciation`: the book of the entry's finance book, the first one when none is named.
  const book = books[bookIndexOf(books, entry.financeBook)];
  if (book)
    await knex(FINANCE_BOOK_TABLE)
      .where({ id: book.id })
      .update({
        value_after_depreciation: knex.raw('value_after_depreciation - ?', [
          debit,
        ]),
      });
}

/** `_reverse_asset_depreciation` (asset_service.py:149). */
async function giveBack(
  tx: DatabaseConnection,
  asset: AssetFacts,
  entryId: string,
  financeBook: string | null,
  debit: number,
): Promise<void> {
  const knex = await knexOf(tx);
  // A cancelled entry is booked again by the job when its row is due: the job's own record of the row goes with it.
  await knex('depreciation_runs').where({ journal_entry: entryId }).del();
  if (!asset.calculateDepreciation) {
    await knex(ASSET_COLLECTION_TABLE)
      .where({ id: asset.id })
      .update({
        value_after_depreciation: knex.raw('value_after_depreciation + ?', [
          debit,
        ]),
      });
    return;
  }
  const books = await readBooks(tx, asset.id);
  const schedules = await readSchedules(tx, asset.id, ['active']);
  for (const book of books) {
    const schedule = schedules.find((item) => item.financeBookId === book.idx);
    const row = schedule?.rows.find((item) => item.journalEntry === entryId);
    if (!row) continue;
    await knex('depreciation_schedule_rows')
      .where({ id: row.id })
      .update({ journal_entry: null });
    await knex(FINANCE_BOOK_TABLE)
      .where({ id: book.id })
      .update({
        value_after_depreciation: knex.raw('value_after_depreciation + ?', [
          debit,
        ]),
      });
    return;
  }
  // `_restore_finance_book_value`: no row names the entry; the book of its finance book takes the value back.
  const book = books[bookIndexOf(books, financeBook)];
  if (book)
    await knex(FINANCE_BOOK_TABLE)
      .where({ id: book.id })
      .update({
        value_after_depreciation: knex.raw('value_after_depreciation + ?', [
          debit,
        ]),
      });
}

const ASSET_COLLECTION_TABLE = 'assets';
const FINANCE_BOOK_TABLE = 'asset_finance_books';
void ASSET_COLLECTION;
void ASSET_FINANCE_BOOKS_COLLECTION;

// ------------------------------------------------------------------------------------------------------------------ the entry's making

export interface DepreciationAccounts {
  readonly credit: string;
  readonly debit: string;
}

/**
 * `get_credit_debit_accounts_for_asset` (depreciation.py:137): the accumulated depreciation and the depreciation expense accounts of the
 * card's category for the company, the company's own when the category has none (`get_depreciation_accounts`, :783).
 */
export async function depreciationAccounts(
  tx: DatabaseConnection,
  asset: AssetFacts,
): Promise<DepreciationAccounts> {
  const category = asset.assetCategory
    ? await readCategory(tx, asset.assetCategory)
    : undefined;
  const company = await readCompany(tx);
  const credit =
    text(category?.accounts?.accumulatedDepreciationAccount) ??
    company.accumulatedDepreciationAccount;
  const debit =
    text(category?.accounts?.depreciationExpenseAccount) ??
    company.depreciationExpenseAccount;
  if (!credit || !debit)
    return refuse(
      'ACCOUNTING_ASSET_DEPRECIATION_ACCOUNTS_MISSING',
      `Please set Depreciation related Accounts in Asset Category ${asset.assetCategory ?? ''} or in the company.`,
      'assetCategory',
    );
  const root = (await readAccount(tx, debit))?.rootType;
  if (root !== 'expense')
    return refuse(
      'ACCOUNTING_ASSET_DEPR_ACCOUNT_ROOT',
      'Depreciation Expense Account should be an Income or Expense Account.',
      'depreciationExpenseAccount',
    );
  return { credit, debit };
}

export interface DueRow {
  readonly rowId: string;
  readonly scheduleId: string;
  readonly asset: string;
  readonly assetNumber: string | null;
  readonly assetName: string | null;
  readonly financeBook: string | null;
  readonly scheduleDate: string;
  readonly amount: number;
}

/**
 * `get_depreciable_assets_data` (depreciation.py:82): the rows that are due on `date` (`schedule_date <= date`) and have no entry, of the
 * live schedules of the approved cards that calculate depreciation and are `Submitted` or `Partially Depreciated`, the newest card first.
 */
export async function dueRows(
  connection: DatabaseConnection,
  date: string,
  filter: { readonly asset?: string; readonly scheduleId?: string } = {},
): Promise<DueRow[]> {
  const knex = await connection.client<Knex>();
  const query = knex('depreciation_schedule_rows as r')
    .join('asset_depreciation_schedules as s', 's.id', 'r.document_id')
    .join('assets as a', 'a.id', 's.asset')
    .where('s.status', 'active')
    .where('a.status', 'approved')
    .where('a.calculate_depreciation', true)
    .whereIn('a.asset_status', [...DEPRECIABLE_STATUSES])
    .whereNull('r.journal_entry')
    .where('r.schedule_date', '<=', date)
    .select(
      'r.id as rowId',
      's.id as scheduleId',
      's.asset as asset',
      'a.number as assetNumber',
      'a.asset_name as assetName',
      's.finance_book as financeBook',
      'r.schedule_date as scheduleDate',
      'r.depreciation_amount as amount',
    )
    .orderBy('a.created_at', 'desc')
    .orderBy('s.asset')
    .orderBy('r.schedule_date')
    .orderBy('r.sort');
  if (filter.asset) query.where('s.asset', filter.asset);
  if (filter.scheduleId) query.where('s.id', filter.scheduleId);
  const rows = (await query) as Row[];
  return rows.map((row) => ({
    rowId: String(row.rowId),
    scheduleId: String(row.scheduleId),
    asset: String(row.asset),
    assetNumber: text(row.assetNumber),
    assetName: text(row.assetName),
    financeBook: text(row.financeBook),
    scheduleDate: dateText(row.scheduleDate) ?? '',
    amount: numberOf(row.amount),
  }));
}

export interface DepreciationDeps {
  readonly database: () => DatabaseConnection;
  readonly documents: () => DocumentService;
  /** Who the job acts as: the person of the company. */
  readonly callerFor: (userId: string) => DocumentCaller | undefined;
  /** A person who runs it by hand: the entries are made in their name. */
  readonly asCaller?: DocumentCaller;
  readonly mailer?: () => AccountingMailer | undefined;
  /** The people who hold a role. */
  readonly holdersOf?: (role: string) => Promise<readonly string[]>;
  readonly now?: () => Date;
  /** How long a claim lasts before another process may take the row again (default 10 minutes). */
  readonly claimMs?: number;
  readonly log?: (message: string, error: unknown) => void;
}

export type RowOutcome =
  | { readonly status: 'done'; readonly journalEntry: string | null }
  | { readonly status: 'skipped'; readonly reason: string }
  | {
      readonly status: 'failed';
      readonly error: string;
      readonly reason: string;
    }
  | { readonly status: 'busy' };

/** The reasons the posting path refuses a date that is in a closed or a frozen period: the row is skipped, not failed (decision 11). */
const LOCKED_REASONS = new Set([
  'ACCOUNTING_FROZEN_POSTING',
  'ACCOUNTING_PERIOD_CLOSED',
]);

const reasonOf = (error: unknown): string =>
  (error as { reason?: string }).reason ?? 'ERROR';
const messageOf = (error: unknown): string =>
  error instanceof Error ? error.message : String(error);

/** The person of the company: who the job's entries are made for. */
async function companyPerson(
  connection: DatabaseConnection,
): Promise<string | null> {
  return text(
    (
      await connection.query
        .selectFrom('companies')
        .select(['updatedById'])
        .executeTakeFirst<{ updatedById: unknown }>()
    )?.updatedById,
  );
}

/**
 * Takes a schedule row for one process (4.3): the run row is made when it is missing (`INSERT ... ON CONFLICT DO NOTHING`, so two processes
 * that both find the row due make one), then claimed by an atomic update that a free run (pending, failed, skipped: tried again) or a
 * run whose claim expired satisfies. Returns the run id, or null when another process holds it or it is done.
 */
export async function claimRun(
  deps: DepreciationDeps,
  row: DueRow,
  source: 'auto' | 'manual',
): Promise<{ id: string; journalEntry: string | null } | null> {
  const knex = await deps.database().client<Knex>();
  const now = deps.now?.() ?? new Date();
  await knex('depreciation_runs')
    .insert({
      id: randomUUID(),
      lock_key: row.rowId,
      asset: row.asset,
      schedule_id: row.scheduleId,
      row_id: row.rowId,
      schedule_date: row.scheduleDate,
      source,
      status: 'pending',
      attempts: 0,
      created_at: now,
    })
    .onConflict('lock_key')
    .ignore();
  const until = new Date(now.getTime() + (deps.claimMs ?? 600_000));
  const taken = await knex('depreciation_runs')
    .where({ lock_key: row.rowId })
    .andWhere((free) => {
      free
        .whereIn('status', ['pending', 'failed', 'skipped'])
        .orWhere((expired) => {
          expired.where('status', 'running').where('claimed_until', '<', now);
        });
    })
    .update({
      status: 'running',
      claimed_until: until,
      attempts: knex.raw('attempts + 1'),
      source,
      error: null,
      finished_at: null,
    });
  if (!taken) return null;
  // eslint-disable-next-line @typescript-eslint/no-unnecessary-type-assertion -- knex's untyped builder resolves to any
  const run = (await knex('depreciation_runs')
    .where({ lock_key: row.rowId })
    .first('id', 'journal_entry')) as {
    id: string;
    journal_entry: string | null;
  };
  return { id: run.id, journalEntry: run.journal_entry };
}

async function finishRun(
  deps: DepreciationDeps,
  runId: string,
  status: 'done' | 'failed' | 'skipped',
  extra: { journalEntry?: string | null; error?: string | null } = {},
): Promise<void> {
  const knex = await deps.database().client<Knex>();
  await knex('depreciation_runs')
    .where({ id: runId })
    .update({
      status,
      claimed_until: null,
      finished_at: deps.now?.() ?? new Date(),
      ...(extra.journalEntry !== undefined
        ? { journal_entry: extra.journalEntry }
        : {}),
      error: extra.error ?? null,
    });
}

/** The values of the two lines of an entry (`get_credit_and_debit_entry`, depreciation.py:206). */
async function entryLines(
  connection: DatabaseConnection,
  asset: AssetFacts,
  accounts: DepreciationAccounts,
  row: DueRow,
): Promise<{ accounts: { values: Record<string, unknown> }[] }> {
  const company = await readCompany(connection);
  const costCenter = asset.costCenter ?? company.depreciationCostCenter;
  const common = {
    costCenter,
    referenceType: 'asset',
    referenceName: asset.id,
    // erp2 only: the row the entry is for, so the approval links exactly it (ERPNext matches by date and amount).
    referenceDetailNo: row.rowId,
    exchangeRate: 1,
    accountCurrency: company.defaultCurrency,
  };
  const credit: Record<string, unknown> = {
    account: accounts.credit,
    ...common,
    credit: row.amount,
    creditInAccountCurrency: row.amount,
  };
  const debit: Record<string, unknown> = {
    account: accounts.debit,
    ...common,
    debit: row.amount,
    debitInAccountCurrency: row.amount,
  };
  // The card's dimensions: the value when it has one; when it has none and the dimension is mandatory for that side of the books, the
  // dimension's default for the company (`value or default_dimension`).
  for (const dimension of activeOf(await readDimensions(connection))) {
    const value = text(asset.row[dimension.fieldname]);
    const defaults = dimension.defaults;
    if (value || defaults?.mandatoryForBs)
      credit[dimension.fieldname] = value ?? defaults?.defaultDimension ?? null;
    if (value || defaults?.mandatoryForPl)
      debit[dimension.fieldname] = value ?? defaults?.defaultDimension ?? null;
  }
  return { accounts: [{ values: credit }, { values: debit }] };
}

/**
 * Makes and approves the entry of one schedule row (`_make_journal_entry_for_depreciation`), in the name of `caller`. A draft entry
 * left by a process that died between the two steps is approved instead of making a second one. Returns the entry's id.
 */
async function makeEntry(
  deps: DepreciationDeps,
  caller: DocumentCaller,
  row: DueRow,
  draftId: string | null,
): Promise<string> {
  const connection = deps.database();
  const documents = deps.documents();
  const knex = await connection.client<Knex>();
  let id = draftId;
  if (id) {
    const stored = await connection.query
      .selectFrom(JOURNAL_COLLECTION)
      .select(['id', 'status'])
      .where('id', '=', id)
      .executeTakeFirst<Row>();
    if (!stored || stored.status === 'cancelled') id = null;
    else if (stored.status === 'approved') return id;
  }
  if (!id) {
    const asset = await readAsset(connection, row.asset);
    if (!asset) throw new Error('The asset does not exist.');
    const accounts = await depreciationAccounts(connection, asset);
    const created = await documents.create(caller, JOURNAL_TYPE, {
      values: {
        voucherType: DEPRECIATION_ENTRY,
        postingDate: row.scheduleDate,
        financeBook: row.financeBook,
        multiCurrency: false,
        customRemark: true,
        remark: `Depreciation Entry against ${asset.number ?? asset.id} worth ${row.amount}`,
      },
      lines: await entryLines(connection, asset, accounts, row),
    });
    id = String(created.id);
    // Remembered before the approval: a process that dies after it finds the draft again.
    await knex('depreciation_runs')
      .where({ lock_key: row.rowId })
      .update({ journal_entry: id });
  }
  try {
    await documents.transition(caller, JOURNAL_TYPE, id, 'submit');
  } catch (error) {
    // The entry never took: it goes, so a retry makes a clean one.
    await documents.remove(caller, JOURNAL_TYPE, id).catch(() => undefined);
    await knex('depreciation_runs')
      .where({ lock_key: row.rowId })
      .update({ journal_entry: null });
    throw error;
  }
  return id;
}

/**
 * The work of one claimed row: look again at what is stored (a row that already has an entry is done), skip a frozen date, make the entry.
 * It records the outcome on the run and on the card (`depr_entry_posting_status`).
 */
export async function bookRow(
  deps: DepreciationDeps,
  caller: DocumentCaller,
  row: DueRow,
  claim: { id: string; journalEntry: string | null },
): Promise<RowOutcome> {
  const connection = deps.database();
  const knex = await connection.client<Knex>();
  // The row of a schedule that is still live (a replaced schedule keeps its rows, which are no longer due).
  // eslint-disable-next-line @typescript-eslint/no-unnecessary-type-assertion -- knex's untyped builder resolves to any
  const stored = (await knex('depreciation_schedule_rows as r')
    .join('asset_depreciation_schedules as s', 's.id', 'r.document_id')
    .where('r.id', row.rowId)
    .where('s.status', 'active')
    .first('r.journal_entry as journal_entry')) as
    { journal_entry: string | null } | undefined;
  if (!stored) {
    await finishRun(deps, claim.id, 'skipped', {
      error: 'The schedule row is gone (the schedule was replaced).',
    });
    return { status: 'skipped', reason: 'ROW_GONE' };
  }
  // Booked already, by this or another process: the work is done, and nothing is made twice.
  if (stored.journal_entry) {
    await finishRun(deps, claim.id, 'done', {
      journalEntry: stored.journal_entry,
    });
    return { status: 'done', journalEntry: stored.journal_entry };
  }
  try {
    const entry = await makeEntry(deps, caller, row, claim.journalEntry);
    await finishRun(deps, claim.id, 'done', { journalEntry: entry });
    await knex(ASSET_COLLECTION_TABLE)
      .where({ id: row.asset })
      .update({ depr_entry_posting_status: 'successful' });
    return { status: 'done', journalEntry: entry };
  } catch (error) {
    const reason = reasonOf(error);
    if (LOCKED_REASONS.has(reason)) {
      await finishRun(deps, claim.id, 'skipped', { error: messageOf(error) });
      return { status: 'skipped', reason };
    }
    // Booked by another process between our read and our approval: the row's link stopped the second entry; it is done.
    if (reason === 'ACCOUNTING_ASSET_DEPR_ROW_BOOKED') {
      // eslint-disable-next-line @typescript-eslint/no-unnecessary-type-assertion -- knex's untyped builder resolves to any
      const now = (await knex('depreciation_schedule_rows')
        .where({ id: row.rowId })
        .first('journal_entry')) as
        { journal_entry: string | null } | undefined;
      await finishRun(deps, claim.id, 'done', {
        journalEntry: now?.journal_entry ?? null,
      });
      return { status: 'done', journalEntry: now?.journal_entry ?? null };
    }
    await finishRun(deps, claim.id, 'failed', { error: messageOf(error) });
    return { status: 'failed', error: messageOf(error), reason };
  }
}

export interface DepreciationTick {
  readonly due: number;
  readonly booked: number;
  readonly skipped: number;
  readonly failed: number;
  readonly busy: number;
}

/**
 * The daily job `erp2.accounting-depreciation` (4.3, `post_depreciation_entries`, depreciation.py:37), also run by hand from the card:
 * what Accounts Settings say (`book_asset_depreciation_entry_automatically`), every row due today, one by one, each its own claim and its
 * own transactions, so a card that fails leaves the others booked. The cards that failed are marked `failed` and the role told
 * (`notify_depr_entry_posting_error`, :328).
 */
export async function runDepreciationJob(
  deps: DepreciationDeps,
  options: { readonly date?: string; readonly force?: boolean } = {},
): Promise<DepreciationTick> {
  const connection = deps.database();
  const tick = { due: 0, booked: 0, skipped: 0, failed: 0, busy: 0 };
  const settings = await readSettings(connection);
  if (!settings.bookAssetDepreciationEntryAutomatically && !options.force)
    return tick;
  const date = options.date ?? companyToday(deps.now?.());
  const owner = deps.asCaller?.userId ?? (await companyPerson(connection));
  const caller = deps.asCaller ?? (owner ? deps.callerFor(owner) : undefined);
  if (!caller) return tick;
  // Decision 11: a row in a frozen or closed period is refused by the posting path itself (the job acts as the person of the company, or
  // the person who ran it); the refusal makes the row `skipped`, with its reason, and the others go on.
  const rows = await dueRows(connection, date);
  tick.due = rows.length;
  const failed = new Map<string, { row: DueRow; error: string }[]>();
  const skipped: DueRow[] = [];
  for (const row of rows) {
    const claim = await claimRun(deps, row, 'auto');
    if (!claim) {
      tick.busy += 1;
      continue;
    }
    let outcome: RowOutcome;
    try {
      outcome = await bookRow(deps, caller, row, claim);
    } catch (error) {
      await finishRun(deps, claim.id, 'failed', { error: messageOf(error) });
      outcome = {
        status: 'failed',
        error: messageOf(error),
        reason: reasonOf(error),
      };
    }
    if (outcome.status === 'done') tick.booked += 1;
    else if (outcome.status === 'skipped') {
      tick.skipped += 1;
      skipped.push(row);
    } else if (outcome.status === 'failed') {
      tick.failed += 1;
      failed.set(row.asset, [
        ...(failed.get(row.asset) ?? []),
        { row, error: outcome.error },
      ]);
    }
  }
  if (failed.size) {
    const knex = await connection.client<Knex>();
    await knex(ASSET_COLLECTION_TABLE)
      .whereIn('id', [...failed.keys()])
      .update({ depr_entry_posting_status: 'failed' });
  }
  if (failed.size || skipped.length)
    await notifyFailures(
      deps,
      owner,
      date,
      failed,
      skipped,
      settings.roleToNotifyOnDepreciationFailure,
    );
  return tick;
}

/** Where the failure notice leads: the card when one card is concerned, the runs of the job that failed when there are several. */
function noticePath(
  failed: ReadonlyMap<string, unknown>,
  skipped: readonly DueRow[],
): string {
  const cards = new Set([...failed.keys(), ...skipped.map((row) => row.asset)]);
  if (cards.size === 1)
    return `/accounting/assets/${encodeURIComponent([...cards][0])}`;
  return '/accounting/asset-depreciation-runs?status=failed';
}

/** `notify_depr_entry_posting_error` (depreciation.py:328): the role in Accounts Settings, the person of the company when none holds it. */
async function notifyFailures(
  deps: DepreciationDeps,
  owner: string | null,
  date: string,
  failed: ReadonlyMap<string, { row: DueRow; error: string }[]>,
  skipped: readonly DueRow[],
  role: string | null,
): Promise<void> {
  try {
    const mailer = deps.mailer?.();
    if (!mailer) return;
    let people: readonly string[] = [];
    if (role && deps.holdersOf) people = await deps.holdersOf(role);
    if (!people.length && owner) people = [owner];
    if (!people.length) return;
    const connection = deps.database();
    const lines = [
      ...[...failed.values()]
        .flat()
        .map(
          ({ row, error }) =>
            `${row.assetNumber ?? row.asset} ${row.scheduleDate}: ${error}`,
        ),
      ...skipped.map(
        (row) =>
          `${row.assetNumber ?? row.asset} ${row.scheduleDate}: the period is closed or frozen, not booked`,
      ),
    ];
    const assets = [
      ...new Set([
        ...[...failed.values()]
          .flat()
          .map(({ row }) => row.assetNumber ?? row.asset),
        ...skipped.map((row) => row.assetNumber ?? row.asset),
      ]),
    ];
    for (const userId of people) {
      const user = await connection.query
        .selectFrom('user')
        .select(['email'])
        .where('id', '=', userId)
        .executeTakeFirst<Row>();
      await mailer.toPerson('depreciationFailed', {
        key: `${date}:${userId}:${assets.slice(0, 20).join(',')}`,
        referenceId: date,
        userId,
        address: text(user?.email),
        values: {
          date,
          count: String(lines.length),
          assets: assets.slice(0, 20).join(', '),
          errors: lines.slice(0, 20).join('\n'),
        },
        // One card failed: its page. Several: the runs list, filtered to the failed ones.
        path: noticePath(failed, skipped),
      });
    }
  } catch (error) {
    deps.log?.('The depreciation failure notice was not sent.', error);
  }
}

/**
 * A person books depreciation from the card (`make_depreciation_entry`, depreciation.py:164; spec 4.2): every row of the card's live
 * schedules that is due on `date` (today by default), or one row. The entries are made in their name, so the frozen date and the closed
 * periods stop them as they would stop any journal entry of theirs. Returns what was made.
 */
export async function bookByHand(
  deps: DepreciationDeps & { readonly asCaller: DocumentCaller },
  input: {
    readonly asset: string;
    readonly rowId?: string;
    readonly financeBook?: string | null;
    readonly date?: string;
  },
): Promise<{
  readonly booked: {
    rowId: string;
    journalEntry: string;
    scheduleDate: string;
  }[];
  readonly skipped: number;
}> {
  const connection = deps.database();
  const asset = await readAsset(connection, input.asset);
  if (!asset)
    return refuse(
      'ACCOUNTING_ASSET_SCHEDULE_NOT_FOUND',
      'The asset does not exist.',
      'asset',
    );
  if (!asset.calculateDepreciation)
    refuse(
      'ACCOUNTING_ASSET_SCHEDULE_NOT_CALCULATED',
      'Asset is not set to calculate depreciation.',
      'asset',
    );
  if (asset.status !== 'approved')
    refuse(
      'ACCOUNTING_ASSET_SCHEDULE_ASSET_NOT_APPROVED',
      'Asset is not submitted. Please submit the asset before proceeding.',
      'asset',
    );
  if (!(DEPRECIABLE_STATUSES as readonly string[]).includes(asset.assetStatus))
    refuse(
      'ACCOUNTING_ASSET_DEPR_STATUS',
      `Asset is ${asset.assetStatus}: depreciation is not booked.`,
      'asset',
      { status: asset.assetStatus },
    );
  const date = input.date ?? companyToday(deps.now?.());
  let rows = await dueRows(connection, date, { asset: input.asset });
  if (input.financeBook !== undefined)
    rows = rows.filter((row) => row.financeBook === input.financeBook);
  if (input.rowId) rows = rows.filter((row) => row.rowId === input.rowId);
  const booked: {
    rowId: string;
    journalEntry: string;
    scheduleDate: string;
  }[] = [];
  let skipped = 0;
  for (const row of rows) {
    const claim = await claimRun(deps, row, 'manual');
    if (!claim) {
      skipped += 1;
      continue;
    }
    try {
      const entry = await makeEntry(
        deps,
        deps.asCaller,
        row,
        claim.journalEntry,
      );
      await finishRun(deps, claim.id, 'done', { journalEntry: entry });
      const knex = await connection.client<Knex>();
      await knex(ASSET_COLLECTION_TABLE)
        .where({ id: row.asset })
        .update({ depr_entry_posting_status: 'successful' });
      booked.push({
        rowId: row.rowId,
        journalEntry: entry,
        scheduleDate: row.scheduleDate,
      });
    } catch (error) {
      // The person is told why at once; the run goes back to free so the job (or the next click) tries it again.
      await finishRun(deps, claim.id, 'failed', { error: messageOf(error) });
      throw error;
    }
  }
  return { booked, skipped };
}
