import type { DatabaseConnection, DatabaseManager } from '@nocobase/db';

import { dimensionFieldnames } from './dimension-schema.js';
import { docKey } from '../documents/registry.js';
import type { DocumentRules } from '../documents/rules.js';
import { companyToday } from './company-today.js';
import { lockEntries } from '../process/progress.js';
import { readCompany } from './company.js';
import { dimensionCarrier } from './dimension-values.js';
import { AccountingError } from './errors.js';
import {
  checkJournal,
  journalHeaderOf,
  type JournalContext,
} from './journal-rules.js';
import type { JournalReferences } from './journal-references.js';
import {
  JOURNAL_COLLECTION,
  JOURNAL_LINES,
  JOURNAL_LINES_COLLECTION,
  JOURNAL_TYPE,
} from './journal-types.js';
import { numberOf } from './posting-math.js';
import type { PostingBuildContext, PostingLine } from './posting-types.js';
import { dateText, flag, text } from './records.js';

type Row = Record<string, unknown>;

/** `YYYY-MM-DD` of today in the company's calendar. */
export const today = (now: Date = new Date()): string => companyToday(now);

/** The advance doctypes (`get_advance_payment_doctypes`): a line naming one is booked against the entry itself. */
const ADVANCE_ORDERS = new Set(['salesOrder', 'purchaseOrder']);

/**
 * `JournalEntryGLComposer.compose` (journal_entry/services/gl_composer.py:21): every line with a Nợ or a Có becomes one ledger
 * line, in the order of the entry, none added. The check of the entry runs first (`validate` and `before_submit` are what
 * ERPNext runs before `on_submit`): an entry is only posted if it is still valid at the moment of posting.
 */
export async function buildJournalLines(
  context: PostingBuildContext,
  references: JournalReferences,
): Promise<PostingLine[]> {
  const header = journalHeaderOf(context.record);
  const rows = (context.lines[JOURNAL_LINES] ?? []).map((row) => ({ ...row }));
  // An entry that is already posted is only read again (a line was given to an invoice by the reconciliation tool, so the payment
  // ledger rows are made again): it was checked when it was posted, and its references now count the invoices it has paid, which
  // the check of an outstanding amount would count twice.
  if (text(context.record.postingStatus) !== 'posted')
    await checkJournal(
      {
        tx: context.connection,
        currency: context.company.defaultCurrency,
        references,
        today: today(),
        id: text(context.record.id),
      },
      header,
      rows,
      'post',
    );
  const exchangeGainLoss =
    header.voucherType === 'exchangeGainOrLoss' && header.multiCurrency;
  const id = String(context.record.id);
  const lines: PostingLine[] = [];
  // B11: a journal line carries its own project and dimensions; the head has none.
  const carry = await dimensionCarrier(context.connection, {});
  for (const row of rows) {
    const debit = numberOf(row.debit);
    const credit = numberOf(row.credit);
    if (!debit && !credit && !exchangeGainLoss) continue;
    const referenceType = text(row.referenceType);
    const referenceName = text(row.referenceName);
    const advance = referenceType && ADVANCE_ORDERS.has(referenceType);
    lines.push({
      account: String(row.account),
      debit,
      credit,
      debitInAccountCurrency: numberOf(row.debitInAccountCurrency),
      creditInAccountCurrency: numberOf(row.creditInAccountCurrency),
      accountCurrency: text(row.accountCurrency) ?? undefined,
      bankAccount: text(row.bankAccount),
      // `build_gl_map` of the entry: the line is in its account's currency, at the rate of the row; the finance book is the entry's.
      transactionCurrency:
        text(row.accountCurrency) ?? context.company.defaultCurrency,
      transactionExchangeRate: numberOf(row.exchangeRate) || 1,
      debitInTransactionCurrency: numberOf(row.debitInAccountCurrency),
      creditInTransactionCurrency: numberOf(row.creditInAccountCurrency),
      financeBook: text(context.record.financeBook),
      partyType:
        (text(row.partyType) as 'customer' | 'supplier' | null) ?? null,
      party: text(row.party),
      costCenter: text(row.costCenter),
      ...carry(row, 'row'),
      // A line that names an order is an advance: booked against this entry, with the order kept for the advance ledger.
      againstVoucherType: advance ? JOURNAL_TYPE : referenceType,
      againstVoucher: advance ? id : referenceName,
      advanceVoucherType: advance
        ? referenceType
        : text(row.advanceVoucherType),
      advanceVoucherNo: advance ? referenceName : text(row.advanceVoucherNo),
      voucherDetailNo: text(row.referenceDetailNo),
      remarks:
        [text(row.userRemark), header.remark].filter(Boolean).join('\n') ||
        null,
    });
  }
  return lines;
}

/** The stored lines of an entry, in order. */
async function storedRows(tx: DatabaseConnection, id: string): Promise<Row[]> {
  return tx.query
    .selectFrom(JOURNAL_LINES_COLLECTION)
    .selectAll()
    .where('documentId', '=', id)
    .orderBy('sort')
    .orderBy('id')
    .execute<Row>();
}

/**
 * `map_reverse_journal_entry` (journal_entry/mapper.py:228): the entry being made reverses an approved one. Refused when the
 * original is itself a reversal (cancel it instead) or already has a reversal. The original's row is locked (through the
 * document registry, in key order) so two reversals made at once meet here, and the second finds the first.
 */
export async function assertReversible(
  tx: DatabaseConnection,
  sourceId: string,
  lock = true,
): Promise<void> {
  // The draft that opens before it is saved only looks (`lock` false); the save checks again, locked.
  if (lock) await lockEntries(tx, [docKey(JOURNAL_TYPE, sourceId)]);
  const source = await tx.query
    .selectFrom(JOURNAL_COLLECTION)
    .select(['id', 'status', 'reversalOf', 'number'])
    .where('id', '=', sourceId)
    .executeTakeFirst<Row>();
  if (!source)
    throw new AccountingError(
      'ACCOUNTING_JE_REVERSAL_SOURCE_NOT_FOUND',
      'The journal entry to reverse does not exist.',
      'reversalOf',
    );
  if (source.status !== 'approved')
    throw new AccountingError(
      'ACCOUNTING_JE_REVERSAL_SOURCE_NOT_APPROVED',
      'Only an approved journal entry can be reversed.',
      'reversalOf',
    );
  if (text(source.reversalOf))
    throw new AccountingError(
      'ACCOUNTING_JE_REVERSAL_OF_REVERSAL',
      `${text(source.number) ?? sourceId} is already the reversal of another entry. Cancel it instead of reversing it.`,
      'reversalOf',
    );
  const existing = await tx.query
    .selectFrom(JOURNAL_COLLECTION)
    .select(['id', 'number'])
    .where('reversalOf', '=', sourceId)
    .where('status', '!=', 'cancelled')
    .executeTakeFirst<Row>();
  if (existing)
    throw new AccountingError(
      'ACCOUNTING_JE_REVERSAL_EXISTS',
      `A reversal ${text(existing.number) ?? text(existing.id)} already exists for this entry.`,
      'reversalOf',
      { reversal: existing.id },
    );
}

/** What `DocumentService.create` takes to make the reversal of `source`: Nợ and Có of every line swapped. */
export function reversalInput(
  source: Row,
  rows: readonly Row[],
  postingDate?: string,
): {
  values: Record<string, unknown>;
  lines: { accounts: { values: Record<string, unknown> }[] };
} {
  const type = text(source.voucherType) ?? 'journalEntry';
  const values: Record<string, unknown> = {
    voucherType: type,
    postingDate: postingDate ?? dateText(source.postingDate),
    isOpening: flag(source.isOpening),
    userRemark: text(source.userRemark),
    billNo: text(source.billNo),
    billDate: dateText(source.billDate),
    dueDate: dateText(source.dueDate),
    modeOfPayment: text(source.modeOfPayment),
    multiCurrency: flag(source.multiCurrency),
    customRemark: flag(source.customRemark),
    writeOffBasedOn: text(source.writeOffBasedOn),
    reversalOf: String(source.id),
  };
  // A bank entry keeps the number and date of its bank document (mapper.py:`post_process`).
  if (type === 'bankEntry') {
    values.chequeNo = text(source.chequeNo);
    values.chequeDate = dateText(source.chequeDate);
  }
  if (flag(source.customRemark)) values.remark = text(source.remark);
  if (source.writeOffAmount !== null && source.writeOffAmount !== undefined)
    values.writeOffAmount = numberOf(source.writeOffAmount);
  const lines = rows.map((row) => ({
    values: {
      account: row.account,
      costCenter: text(row.costCenter),
      project: text(row.project),
      // The cell of every accounting dimension the row has.
      ...Object.fromEntries(
        dimensionFieldnames()
          .filter((name) => name in row)
          .map((name) => [name, text(row[name])]),
      ),
      partyType: text(row.partyType),
      party: text(row.party),
      // Nợ and Có swapped, in both currencies (the two pairs; the others are derived again).
      debitInAccountCurrency: numberOf(row.creditInAccountCurrency),
      creditInAccountCurrency: numberOf(row.debitInAccountCurrency),
      // B17: a line keeps its rate; an exchange gain or loss entry has no derived company amounts, so these swap too.
      exchangeRate: numberOf(row.exchangeRate),
      // So does a revaluation row that carries the company's currency only.
      accountCurrency: text(row.accountCurrency),
      ...((type === 'exchangeGainOrLoss' && flag(source.multiCurrency)) ||
      (type === 'exchangeRateRevaluation' &&
        !numberOf(row.debitInAccountCurrency) &&
        !numberOf(row.creditInAccountCurrency))
        ? { debit: numberOf(row.credit), credit: numberOf(row.debit) }
        : {}),
      referenceType: text(row.referenceType),
      referenceName: text(row.referenceName),
      isAdvance: text(row.isAdvance) ?? 'no',
      userRemark: text(row.userRemark),
      bankAccount: text(row.bankAccount),
      referenceDetailNo: text(row.referenceDetailNo),
    },
  }));
  return { values, lines: { accounts: lines } };
}

/** The checks of the entry as it is saved (`validate`), and the one reversal an entry may have. */
export function journalEntryRules(deps: {
  readonly database: DatabaseManager;
  readonly references: () => JournalReferences;
}): DocumentRules {
  const contextOf = (
    tx: DatabaseConnection,
    prepared: unknown,
    id: string | null,
  ): JournalContext => ({
    tx,
    currency: (prepared as { currency: string }).currency,
    references: deps.references(),
    today: today(),
    id,
  });
  return {
    // The company's currency, read before the transaction (SQLite does not read through the root connection inside it).
    prepare: async () => ({
      currency: (await readCompany(deps.database.connection())).defaultCurrency,
    }),
    beforeCreate: async ({ tx }, values) => {
      // Never the client's to say: the system makes these (`is_system_generated`), the reversal alone sets `reversalOf`.
      values.isSystemGenerated = false;
      // B19: only the deferred accounting run says which run made an entry; it sets the column itself once the entry exists.
      values.processDeferredAccounting = null;
      const reversalOf = text(values.reversalOf);
      if (reversalOf) await assertReversible(tx, reversalOf);
      else values.reversalOf = null;
    },
    beforeUpdate: (_context, { values }) => {
      delete values.reversalOf;
      delete values.isSystemGenerated;
      delete values.processDeferredAccounting;
      return Promise.resolve();
    },
    lines: async (context, change) => {
      const rows =
        change.lines?.[JOURNAL_LINES] ??
        (change.id ? await storedRows(context.tx, change.id) : []);
      const header = journalHeaderOf({
        ...(change.before ?? {}),
        ...change.values,
      });
      const outcome = await checkJournal(
        contextOf(context.tx, context.prepared, change.id ?? null),
        header,
        rows,
        'save',
      );
      Object.assign(change.values, outcome.values);
    },
  };
}
