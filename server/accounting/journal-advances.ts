import type { DatabaseConnection } from '@nocobase/db';
import type { Knex } from 'knex';

import { docKey } from '../documents/registry.js';
import { lockEntries } from '../process/progress.js';
import { readCompany } from './company.js';
import { advanceRevaluation } from './debt-currency.js';
import { AccountingError } from './errors.js';
import { newId } from './ledger-sql.js';
import { JOURNAL_TYPE } from './journal-types.js';
import { numberOf, precisionOf, roundTo } from './posting-math.js';
import type { PostingService } from './posting.js';
import { dateText, text } from './records.js';

/**
 * The lines of approved journal entries that are paid or pay, which the reconciliation tool and the advances of an invoice read, and
 * the two moves on them (docs/design/accounting-fields/so-va-thanh-toan.md 4.2 and 5.1, `.agents/rules/accounting.md` B7b):
 *
 * - a line of the party's receivable or payable account with an amount on the paying side (the Có of a customer, the Nợ of a
 *   supplier) that names no voucher, or only an order, is an amount nobody has been charged yet (`get_jv_entries`; with `isAdvance`
 *   only it is the advance an invoice takes, `get_advance_journal_entries`);
 * - `splitJournalLine` gives an amount of such a line to a voucher (`update_reference_in_journal_entry`, utils.py:672): the line
 *   shrinks to what is left, or is the voucher's whole when nothing is left, and a copy names the voucher; the entry's payment ledger
 *   rows are made again and its general ledger lines are left as they were;
 * - `releaseJournalReference` takes the name away again (`remove_ref_doc_link_from_jv`, utils.py:1045).
 */

type Row = Record<string, unknown>;
/** The physical table of the lines (the statements here go through knex, as the ledger's do). */
const JOURNAL_LINES_TABLE = 'journal_entry_accounts';
const ORDERS = new Set(['salesOrder', 'purchaseOrder']);

/** A line that names no voucher or an order may still be given to an invoice. */
export const isOpenReference = (type: string | null): boolean =>
  !type || ORDERS.has(type);

export interface OpenJournalLine {
  readonly entryId: string;
  readonly number: string | null;
  readonly postingDate: string | null;
  readonly remarks: string | null;
  readonly lineId: string;
  /** What is left to give, in the account's currency: Có minus Nợ of a customer's line, Nợ minus Có of a supplier's. */
  readonly amount: number;
  readonly isAdvance: boolean;
  readonly costCenter: string | null;
  /** The line's own currency (null on a line of before currencies were kept): the company's. */
  readonly currency: string | null;
}

/** The open lines of one party on one account, oldest entry first. */
export async function openJournalLines(
  tx: DatabaseConnection,
  input: {
    readonly partyType: 'customer' | 'supplier';
    readonly party: string;
    readonly account: string;
    readonly advanceOnly?: boolean;
    /** Only the lines in this currency: an advance pays a debt of its own currency. */
    readonly currency?: string | null;
    readonly from?: string | null;
    readonly to?: string | null;
    readonly costCenter?: string | null;
    readonly bankCashAccount?: string | null;
    readonly minimumTotal?: number | null;
    readonly maximumTotal?: number | null;
    readonly numberLike?: string | null;
    readonly limit?: number | null;
  },
): Promise<OpenJournalLine[]> {
  const knex = await tx.client<Knex>();
  const query = knex('journal_entry_accounts as l')
    .join('journal_entries as e', 'e.id', 'l.document_id')
    .select(
      'e.id as entry_id',
      'e.number',
      'e.posting_date',
      'e.remark',
      'e.created_at',
      'l.id as line_id',
      'l.sort',
      'l.debit_in_account_currency as debit',
      'l.credit_in_account_currency as credit',
      'l.reference_type',
      'l.is_advance',
      'l.cost_center',
      'l.account_currency',
    )
    .where('e.status', 'approved')
    .where('e.posting_status', 'posted')
    .where('l.party_type', input.partyType)
    .where('l.party', input.party)
    .where('l.account', input.account);
  if (input.from) void query.where('e.posting_date', '>=', input.from);
  if (input.to) void query.where('e.posting_date', '<=', input.to);
  if (input.costCenter) void query.where('l.cost_center', input.costCenter);
  if (input.bankCashAccount)
    void query.where('l.against_account', 'like', `%${input.bankCashAccount}%`);
  if (input.minimumTotal)
    void query.where('e.total_debit', '>=', input.minimumTotal);
  if (input.maximumTotal)
    void query.where('e.total_debit', '<=', input.maximumTotal);
  if (input.numberLike)
    void query.where('e.number', 'like', `%${input.numberLike}%`);
  if (input.advanceOnly) void query.where('l.is_advance', 'yes');
  void query
    .orderBy('e.posting_date')
    .orderBy('e.created_at')
    .orderBy('e.id')
    .orderBy('l.sort')
    .orderBy('l.id');
  const rows = (await query) as Row[];
  const out: OpenJournalLine[] = [];
  for (const row of rows) {
    if (!isOpenReference(text(row.reference_type))) continue;
    if (
      input.currency &&
      (text(row.account_currency) ?? input.currency) !== input.currency
    )
      continue;
    const amount =
      input.partyType === 'customer'
        ? numberOf(row.credit) - numberOf(row.debit)
        : numberOf(row.debit) - numberOf(row.credit);
    if (amount <= 0) continue;
    out.push({
      entryId: String(row.entry_id),
      number: text(row.number),
      postingDate: dateText(row.posting_date),
      remarks: text(row.remark),
      lineId: String(row.line_id),
      amount,
      isAdvance: text(row.is_advance) === 'yes',
      costCenter: text(row.cost_center),
      currency: text(row.account_currency),
    });
    if (input.limit && out.length >= input.limit) break;
  }
  return out;
}

const fail = (
  reason:
    'ACCOUNTING_RECON_ENTRY_MODIFIED' | 'ACCOUNTING_RECON_SOURCE_NOT_FOUND',
  message: string,
  field?: string,
  metadata?: Readonly<Record<string, unknown>>,
): never => {
  throw new AccountingError(reason, message, field, metadata);
};

/** What giving a part of a journal advance to a voucher leaves to book as an exchange gain or loss. */
export interface AdvanceDifference {
  /** The line of the entry that now names the voucher. */
  readonly lineId: string;
  /** Company currency: the debt's value of the part less the advance's own. */
  readonly difference: number;
  /** Company currency: what revaluations added to the part, to move onto the voucher. */
  readonly revalued: number;
  readonly currency: string;
  readonly costCenter: string | null;
  readonly project: string | null;
}

/**
 * Gives `amount` of one line of an approved journal entry to a voucher. The entry is locked first; the line must still be open and
 * still hold what the person saw (`check_if_advance_entry_modified`, utils.py:592). Nothing changes in the general ledger.
 */
export async function splitJournalLine(
  tx: DatabaseConnection,
  posting: PostingService,
  input: {
    readonly entryId: string;
    readonly lineId: string;
    readonly referenceType: string;
    readonly referenceName: string;
    readonly amount: number;
    readonly precision: number;
    /** What the person saw as left on the line; the check is skipped without it. */
    readonly seen?: number | null;
    readonly party: {
      readonly type: 'customer' | 'supplier';
      readonly id: string;
    };
    readonly account: string;
    readonly field: string;
    /** The rate the named voucher carries this part of its debt at (another currency than the company's). */
    readonly bookedRate: number;
  },
): Promise<AdvanceDifference> {
  await lockEntries(tx, [docKey(JOURNAL_TYPE, input.entryId)]);
  const knex = await tx.client<Knex>();
  const entry = (await knex('journal_entries')
    .select('id', 'status', 'posting_status')
    .where('id', input.entryId)
    .first()) as Row | undefined;
  const lines = (await knex(JOURNAL_LINES_TABLE)
    .select('*')
    .where('document_id', input.entryId)
    .orderBy('sort')
    .orderBy('id')) as Row[];
  const line = lines.find((item) => String(item.id) === input.lineId);
  if (
    !entry ||
    entry.status !== 'approved' ||
    entry.posting_status !== 'posted' ||
    !line
  )
    return fail(
      'ACCOUNTING_RECON_ENTRY_MODIFIED',
      'The journal entry was changed after the list was read: read it again.',
      input.field,
    );
  const customer = input.party.type === 'customer';
  const own = customer
    ? 'credit_in_account_currency'
    : 'debit_in_account_currency';
  const other = customer
    ? 'debit_in_account_currency'
    : 'credit_in_account_currency';
  const left = numberOf(line[own]) - numberOf(line[other]);
  if (
    text(line.party_type) !== input.party.type ||
    text(line.party) !== input.party.id ||
    text(line.account) !== input.account ||
    !isOpenReference(text(line.reference_type)) ||
    left <= 0 ||
    (input.seen != null &&
      roundTo(input.seen, input.precision) !== roundTo(left, input.precision))
  )
    return fail(
      'ACCOUNTING_RECON_ENTRY_MODIFIED',
      'The journal entry line was changed after the list was read: read it again.',
      input.field,
      { left },
    );
  const round = (value: number) => roundTo(value, input.precision);
  const rate = numberOf(line.exchange_rate) || 1;
  const rest = round(left - input.amount);
  const side = customer ? 'credit' : 'debit';
  const sideAccount = `${side}_in_account_currency`;
  // `make_exchange_gain_loss_journal` of a journal advance: what the debt is carried at less what the advance was booked at.
  const company = (await readCompany(tx)).defaultCurrency;
  const currency = text(line.account_currency) ?? company;
  const digits = precisionOf(company);
  const revalued =
    currency === company
      ? 0
      : await advanceRevaluation(
          tx,
          {
            type: JOURNAL_TYPE,
            id: input.entryId,
            account: input.account,
            party: input.party.id,
            currency,
          },
          input.amount,
          company,
        );
  const difference =
    currency === company
      ? 0
      : roundTo(
          roundTo(input.amount * input.bookedRate, digits) -
            roundTo(input.amount * rate, digits) -
            revalued,
          digits,
        );
  const taken = rest > 0 ? newId() : input.lineId;
  const made = {
    lineId: taken,
    difference,
    revalued,
    currency,
    costCenter: text(line.cost_center),
    project: text(line.project),
  };
  const wasOrder = ORDERS.has(text(line.reference_type) ?? '');
  const naming = {
    reference_type: input.referenceType,
    reference_name: input.referenceName,
    ...(wasOrder
      ? {
          advance_voucher_type: text(line.reference_type),
          advance_voucher_no: text(line.reference_name),
        }
      : {}),
  };
  if (rest > 0) {
    // The line keeps what is left; a copy that names the voucher takes the rest of the entry (appended, as ERPNext appends).
    await knex(JOURNAL_LINES_TABLE)
      .where('id', input.lineId)
      .update({ [sideAccount]: rest, [side]: round(rest * rate) });
    const last = lines.reduce(
      (max, item) => Math.max(max, numberOf(item.sort)),
      0,
    );
    await knex(JOURNAL_LINES_TABLE).insert({
      ...line,
      id: taken,
      sort: last + 1,
      [sideAccount]: input.amount,
      [side]: round(input.amount * rate),
      ...naming,
    });
  } else {
    await knex(JOURNAL_LINES_TABLE)
      .where('id', input.lineId)
      .update({
        [sideAccount]: input.amount,
        [side]: round(input.amount * rate),
        ...naming,
      });
  }
  await posting.rebuildPaymentLedger(tx, {
    type: JOURNAL_TYPE,
    id: input.entryId,
  });
  return made;
}

/**
 * Takes the name of a voucher off the lines of one journal entry that name it (`remove_ref_doc_link_from_jv`), and makes the
 * entry's payment ledger rows again. Returns the amount the lines held (the party's side), 0 when no line names it.
 */
export async function releaseJournalReference(
  tx: DatabaseConnection,
  posting: PostingService,
  input: {
    readonly entryId: string;
    readonly referenceType: string;
    readonly referenceName: string;
  },
): Promise<number> {
  await lockEntries(tx, [docKey(JOURNAL_TYPE, input.entryId)]);
  const knex = await tx.client<Knex>();
  const lines = (await knex(JOURNAL_LINES_TABLE)
    .select('*')
    .where('document_id', input.entryId)
    .where('reference_type', input.referenceType)
    .where('reference_name', input.referenceName)) as Row[];
  if (!lines.length) return 0;
  await knex(JOURNAL_LINES_TABLE)
    .whereIn(
      'id',
      lines.map((line) => String(line.id)),
    )
    .update({
      reference_type: null,
      reference_name: null,
      advance_voucher_type: null,
      advance_voucher_no: null,
    });
  await posting.rebuildPaymentLedger(tx, {
    type: JOURNAL_TYPE,
    id: input.entryId,
  });
  return lines.reduce(
    (sum, line) =>
      sum +
      Math.max(
        numberOf(line.credit_in_account_currency),
        numberOf(line.debit_in_account_currency),
      ),
    0,
  );
}
