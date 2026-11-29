import type { DatabaseConnection } from '@nocobase/db';
import { createServiceToken, type ServiceToken } from '@nocobase/service-provider';
import type { Knex } from 'knex';

import type { DocumentRules } from '../documents/rules.js';
import type { DocumentCaller, DocumentService } from '../documents/service.js';
import { readCompany } from './company.js';
import { AccountingError } from './errors.js';
import { getExchangeRate, missingRate } from './fx.js';
import {
  EXCHANGE_RATE_REVALUATION,
  REVALUATION_ACCOUNTS,
  REVALUATION_ACCOUNTS_COLLECTION,
  REVALUATION_COLLECTION,
} from './fx-types.js';
import { GL_TABLE } from './ledger-sql.js';
import { reversalInput } from './journal-build.js';
import { JOURNAL_COLLECTION, JOURNAL_LINES_COLLECTION, JOURNAL_TYPE } from './journal-types.js';
import { numberOf, precisionOf, roundTo } from './posting-math.js';
import { dateText, flag, text } from './records.js';

type Row = Record<string, unknown>;

/**
 * The period-end revaluation (B17, docs/design/accounting-fields/gd3-ngoai-te.md 3; ERPNext
 * accounts/doctype/exchange_rate_revaluation/exchange_rate_revaluation.py). The document holds one row for each account in a foreign
 * currency (and party) whose balance in the company's currency is no longer what its balance in the account's currency is worth at the
 * rate of the day; approving it only fixes the figures. Two buttons make the entries: "Create Journal Entries" (`make_jv_entries`)
 * and "Reverse Journal" (`make_reverse_journal`).
 *
 * Deviations, all in `.agents/rules/accounting.md`:
 * - Coordinator decision 1: the gain and the loss of the revaluation go to the ONE unrealized account of the company (default 4131), as
 *   ERPNext does; the transfer to 515 or 635 at year end is a journal entry written by hand.
 * - Decision 2: the reverse journal is made when the user presses the button; no automatic reversal on the first day of the next period.
 * - Decision 5: cancelling the revaluation cancels no journal (as ERPNext).
 * - The rows' base amounts are kept to the precision of the company's currency.
 */

export interface RevaluationRow {
  account: string;
  partyType: string | null;
  party: string | null;
  accountCurrency: string;
  balanceInAccountCurrency: number;
  currentExchangeRate: number;
  balanceInBaseCurrency: number;
  newExchangeRate: number;
  newBalanceInBaseCurrency: number;
  gainLoss: number;
  zeroBalance: boolean;
  newBalanceInAccountCurrency: number;
}

/**
 * `get_accounts_data` (:167): the accounts of the balance sheet in a currency other than the company's, with their balance on `postingDate`
 * grouped by account and party, a balance that is not what the rate of the day gives, and the new figures. `fetcher` is the rate lookup
 * (tests pass the stored rates; a real run asks the source when the settings say so).
 */
export async function revaluationEntries(
  connection: DatabaseConnection,
  input: { readonly postingDate: string; readonly roundingLossAllowance: number },
): Promise<RevaluationRow[]> {
  const company = await readCompany(connection);
  const currency = company.defaultCurrency;
  const precision = precisionOf(currency);
  const knex = await connection.client<Knex>();
  const accounts = (await knex('accounts')
    .select('id')
    .where({ is_group: false, report_type: 'balanceSheet' })
    .whereIn('root_type', ['asset', 'liability', 'equity'])
    .whereNot('account_currency', currency)
    .whereNotNull('account_currency')
    .andWhere(function () {
      this.whereNull('account_type').orWhereNot('account_type', 'stock');
    })) as Row[];
  if (!accounts.length) return [];
  const found = (await knex(GL_TABLE)
    .select('account')
    .max({ party_type: 'party_type', party: 'party', account_currency: 'account_currency' })
    .sum({
      debit: 'debit',
      credit: 'credit',
      debit_in_account_currency: 'debit_in_account_currency',
      credit_in_account_currency: 'credit_in_account_currency',
    })
    .whereIn(
      'account',
      accounts.map((row) => String(row.id)),
    )
    .where('posting_date', '<=', input.postingDate)
    .andWhere('is_cancelled', false)
    .groupByRaw("account, NULLIF(party_type, ''), NULLIF(party, '')")
    .orderBy('account')) as Row[];
  const details = found
    .map((row) => {
      let balance = roundTo(numberOf(row.debit) - numberOf(row.credit), precision);
      let balanceIn = roundTo(
        numberOf(row.debit_in_account_currency) - numberOf(row.credit_in_account_currency),
        precision,
      );
      // `having`: the two balances differ and at least one is not nil. Taken on the sums as they are, before the allowance.
      const rawBalance = numberOf(row.debit) - numberOf(row.credit);
      const rawBalanceIn =
        numberOf(row.debit_in_account_currency) - numberOf(row.credit_in_account_currency);
      if (!(rawBalance !== rawBalanceIn && (rawBalanceIn !== 0 || rawBalance !== 0))) return null;
      if (Math.abs(balanceIn) <= input.roundingLossAllowance) balanceIn = 0;
      if (Math.abs(balance) <= input.roundingLossAllowance) balance = 0;
      return {
        account: String(row.account),
        partyType: text(row.party_type),
        party: text(row.party),
        accountCurrency: String(row.account_currency),
        balance,
        balanceIn,
        zero: balance === 0 || balanceIn === 0,
      };
    })
    .filter((row): row is NonNullable<typeof row> => row !== null);
  const rows: RevaluationRow[] = [];
  for (const detail of details.filter((item) => !item.zero)) {
    const newRate = await getExchangeRate(connection, detail.accountCurrency, currency, input.postingDate);
    if (!(newRate > 0)) throw missingRate(detail.accountCurrency, currency, 'newExchangeRate');
    const newBase = detail.balanceIn * newRate;
    rows.push({
      account: detail.account,
      partyType: detail.partyType,
      party: detail.party,
      accountCurrency: detail.accountCurrency,
      balanceInAccountCurrency: detail.balanceIn,
      currentExchangeRate: detail.balanceIn ? detail.balance / detail.balanceIn : 0,
      balanceInBaseCurrency: detail.balance,
      newExchangeRate: newRate,
      newBalanceInBaseCurrency: newBase,
      gainLoss: roundTo(newBase, precision) - roundTo(detail.balance, precision),
      zeroBalance: false,
      newBalanceInAccountCurrency: detail.balanceIn,
    });
  }
  for (const detail of details.filter((item) => item.zero)) {
    let current = 0;
    let gainLoss: number;
    if (detail.balance !== 0) {
      // The base amount is left over while the foreign balance is nil: it goes to the unrealized account.
      gainLoss = 0 - roundTo(detail.balance, precision);
    } else {
      current = await lastRate(connection, detail.account, detail.partyType, detail.party);
      gainLoss = 0 - current * detail.balanceIn;
    }
    rows.push({
      account: detail.account,
      partyType: detail.partyType,
      party: detail.party,
      accountCurrency: detail.accountCurrency,
      balanceInAccountCurrency: detail.balanceIn,
      currentExchangeRate: current,
      balanceInBaseCurrency: detail.balance,
      newExchangeRate: 0,
      newBalanceInBaseCurrency: 0,
      gainLoss,
      zeroBalance: true,
      newBalanceInAccountCurrency: 0,
    });
  }
  return rows;
}

/** `calculate_exchange_rate_using_last_gle` (:649): the rate of the last voucher that touched the account (and party). */
async function lastRate(
  connection: DatabaseConnection,
  account: string,
  partyType: string | null,
  party: string | null,
): Promise<number> {
  const knex = await connection.client<Knex>();
  const last = (await knex(GL_TABLE)
    .select('voucher_type', 'voucher_no')
    .where({ account, is_cancelled: false })
    .andWhere(function () {
      this.where('debit', '>', 0).orWhere('credit', '>', 0);
    })
    .andWhere(function () {
      this.where('debit_in_account_currency', '>', 0).orWhere('credit_in_account_currency', '>', 0);
    })
    .modify((query) => {
      if (partyType) query.where('party_type', partyType);
      if (party) query.where('party', party);
    })
    .orderBy('posting_date', 'desc')
    .orderBy('created_at', 'desc')
    .first()) as Row | undefined;
  if (!last) return 0;
  const line = (await knex(GL_TABLE)
    .select('debit', 'credit', 'debit_in_account_currency', 'credit_in_account_currency')
    .where({ voucher_type: last.voucher_type, voucher_no: last.voucher_no, account })
    .orderBy('posting_date', 'desc')
    .orderBy('created_at', 'desc')
    .first()) as Row | undefined;
  if (!line) return 0;
  const inAccount = numberOf(line.debit_in_account_currency) - numberOf(line.credit_in_account_currency);
  return inAccount ? (numberOf(line.debit) - numberOf(line.credit)) / inAccount : 0;
}

/** What `validate` (:43) derives for the rows: the new balance and the gain or loss of each, and the three totals. */
export function reviseRows(
  rows: readonly Row[],
  precision: number,
): { rows: Row[]; unbooked: number; booked: number; total: number } {
  let unbooked = 0;
  let booked = 0;
  const out = rows.map((row) => {
    const next = { ...row };
    if (!flag(next.zeroBalance)) {
      const newBase = roundTo(
        numberOf(next.balanceInAccountCurrency) * numberOf(next.newExchangeRate),
        precision,
      );
      next.newBalanceInBaseCurrency = newBase;
      next.gainLoss = roundTo(newBase - roundTo(numberOf(next.balanceInBaseCurrency), precision), precision);
      next.newBalanceInAccountCurrency = numberOf(next.balanceInAccountCurrency);
    }
    const gain = roundTo(numberOf(next.gainLoss), precision);
    if (flag(next.zeroBalance)) booked += gain;
    else unbooked += gain;
    return next;
  });
  return { rows: out, unbooked, booked, total: roundTo(unbooked + booked, precision) };
}

/** `validate_rounding_loss_allowance` (:47) and `set_total_gain_loss` (:51), on every save. */
export function exchangeRateRevaluationRules(): DocumentRules {
  const check = (value: unknown): void => {
    const allowance = numberOf(value);
    if (allowance < 0 || allowance >= 1)
      throw new AccountingError(
        'ACCOUNTING_ERR_ALLOWANCE',
        'Rounding Loss Allowance should be between 0 and 1.',
        'roundingLossAllowance',
      );
  };
  return {
    beforeCreate: (_context, values) => {
      if (values.roundingLossAllowance === undefined || values.roundingLossAllowance === null)
        values.roundingLossAllowance = 0.05;
      check(values.roundingLossAllowance);
      return Promise.resolve();
    },
    beforeUpdate: (_context, { values }) => {
      if ('roundingLossAllowance' in values) check(values.roundingLossAllowance);
      return Promise.resolve();
    },
    lines: async ({ tx }, change) => {
      const sent = change.lines?.[REVALUATION_ACCOUNTS];
      if (!sent) return;
      const company = await readCompany(tx);
      const precision = precisionOf(company.defaultCurrency);
      // The account's own currency is the row's (it cannot be typed), and a row asks for a rate it has none of.
      for (const row of sent) {
        const account = await tx.query
          .selectFrom('accounts')
          .select(['accountCurrency', 'isGroup', 'reportType'])
          .where('id', '=', String(row.account))
          .executeTakeFirst<Row>();
        if (
          !account ||
          flag(account.isGroup) ||
          text(account.reportType) !== 'balanceSheet' ||
          !text(account.accountCurrency) ||
          text(account.accountCurrency) === company.defaultCurrency
        )
          throw new AccountingError(
            'ACCOUNTING_ERR_ACCOUNT',
            'A revaluation row is for a ledger account of the balance sheet in a currency other than the company’s.',
            `lines.${REVALUATION_ACCOUNTS}.${sent.indexOf(row)}.account`,
          );
        row.accountCurrency = text(account.accountCurrency);
        if (!flag(row.zeroBalance) && !(numberOf(row.newExchangeRate) > 0))
          throw missingRate(
            String(row.accountCurrency),
            company.defaultCurrency,
            `lines.${REVALUATION_ACCOUNTS}.${sent.indexOf(row)}.newExchangeRate`,
          );
      }
      const revised = reviseRows(sent, precision);
      change.replaceLines(REVALUATION_ACCOUNTS, revised.rows);
      change.values.gainLossUnbooked = revised.unbooked;
      change.values.gainLossBooked = revised.booked;
      change.values.totalGainLoss = revised.total;
    },
  };
}

/**
 * The approval step (`before_submit`, :78): the rows without a gain or a loss go and at least one must stay; a cancel does nothing
 * more (ERPNext's `on_cancel` only lets go of the ledger links, and decision 5 keeps its journals).
 */
export async function revaluationOnStep(
  tx: DatabaseConnection,
  step: { readonly id: string; readonly transition: string; readonly to: string },
): Promise<void> {
  if (step.to !== 'approved' || (step.transition !== 'submit' && step.transition !== 'approve')) return;
  const rows = await tx.query
    .selectFrom(REVALUATION_ACCOUNTS_COLLECTION)
    .selectAll()
    .where('documentId', '=', step.id)
    .execute<Row>();
  const keep = rows.filter((row) => numberOf(row.gainLoss) !== 0);
  if (!keep.length)
    throw new AccountingError(
      'ACCOUNTING_ERR_NO_GAIN_LOSS',
      'At least one account with exchange gain or loss is required.',
      REVALUATION_ACCOUNTS,
    );
  for (const row of rows)
    if (numberOf(row.gainLoss) === 0)
      await tx.query
        .deleteFrom(REVALUATION_ACCOUNTS_COLLECTION)
        .where('id', '=', String(row.id))
        .execute();
}

export interface RevaluationDeps {
  readonly database: () => DatabaseConnection;
  readonly documents: () => DocumentService;
}

export interface MadeJournals {
  readonly revaluation: string | null;
  readonly zeroBalance: string | null;
}

export class RevaluationService {
  constructor(private readonly deps: RevaluationDeps) {}

  /** The rows the form's "Get Entries" fills in (`fetch_and_calculate_accounts_data`): the ones with a gain or a loss. */
  async entries(postingDate: string, roundingLossAllowance: number): Promise<RevaluationRow[]> {
    const rows = await revaluationEntries(this.deps.database(), { postingDate, roundingLossAllowance });
    if (!rows.length)
      throw new AccountingError(
        'ACCOUNTING_ERR_NO_ACCOUNTS',
        'No account in a foreign currency has a balance to revalue.',
      );
    return rows.filter((row) => row.gainLoss !== 0);
  }

  /** `make_jv_entries` (:374): the zero balance journal first, then the revaluation journal; both are drafts. */
  async makeJournals(caller: DocumentCaller, id: string): Promise<MadeJournals> {
    const connection = this.deps.database();
    const doc = await this.read(connection, id);
    const company = await readCompany(connection);
    const account = company.unrealizedExchangeGainLossAccount;
    const rows = doc.rows;
    const precision = precisionOf(company.defaultCurrency);
    const centre = company.costCenter;
    const ref = { referenceType: 'exchangeRateRevaluation', referenceName: id };
    let zeroBalance: string | null = null;
    let revaluation: string | null = null;

    const zero = rows.filter((row) => flag(row.zeroBalance));
    if (numberOf(doc.head.gainLossBooked) !== 0 && zero.length) {
      if (!account) throw this.noAccount();
      const lines: Row[] = [];
      for (const row of zero) {
        const gainLoss = numberOf(row.gainLoss);
        const party = { partyType: text(row.partyType), party: text(row.party) };
        const balanceIn = numberOf(row.balanceInAccountCurrency);
        const balance = numberOf(row.balanceInBaseCurrency);
        if (balanceIn && !numberOf(row.newBalanceInAccountCurrency)) {
          // The foreign balance is left: the account's side opposite to it, in the account's currency only.
          const credit = balanceIn > 0;
          lines.push(
            {
              account: row.account,
              ...party,
              accountCurrency: row.accountCurrency,
              exchangeRate: 0,
              costCenter: centre,
              ...ref,
              [credit ? 'creditInAccountCurrency' : 'debitInAccountCurrency']: Math.abs(roundTo(balanceIn, precisionOf(String(row.accountCurrency)))),
              [credit ? 'debitInAccountCurrency' : 'creditInAccountCurrency']: 0,
              debit: 0,
              credit: 0,
            },
            {
              account,
              exchangeRate: 1,
              costCenter: centre,
              ...ref,
              debit: 0,
              credit: 0,
              debitInAccountCurrency: gainLoss < 0 ? Math.abs(gainLoss) : 0,
              creditInAccountCurrency: gainLoss > 0 ? Math.abs(gainLoss) : 0,
            },
          );
        } else if (balance && !numberOf(row.newBalanceInBaseCurrency)) {
          // The company's currency is left: the opposite side, in the company's currency only.
          const credit = balance > 0;
          lines.push(
            {
              account: row.account,
              ...party,
              accountCurrency: row.accountCurrency,
              exchangeRate: 0,
              costCenter: centre,
              ...ref,
              [credit ? 'credit' : 'debit']: Math.abs(roundTo(balance, precision)),
              [credit ? 'debit' : 'credit']: 0,
              debitInAccountCurrency: 0,
              creditInAccountCurrency: 0,
            },
            {
              account,
              exchangeRate: 1,
              costCenter: centre,
              ...ref,
              debit: gainLoss < 0 ? Math.abs(gainLoss) : 0,
              credit: gainLoss > 0 ? Math.abs(gainLoss) : 0,
              debitInAccountCurrency: 0,
              creditInAccountCurrency: 0,
            },
          );
        }
      }
      if (lines.length)
        zeroBalance = await this.journal(caller, id, 'exchangeGainOrLoss', doc, lines);
    }

    const open = rows.filter((row) => !flag(row.zeroBalance));
    if (numberOf(doc.head.gainLossUnbooked) !== 0 && open.length) {
      if (!account) throw this.noAccount();
      const lines: Row[] = [];
      let difference = 0;
      for (const row of open) {
        const balanceIn = roundTo(numberOf(row.balanceInAccountCurrency), precisionOf(String(row.accountCurrency)));
        if (!balanceIn) continue;
        const debit = balanceIn > 0;
        const party = { partyType: text(row.partyType), party: text(row.party) };
        const common = {
          account: row.account,
          ...party,
          accountCurrency: row.accountCurrency,
          costCenter: centre,
          ...ref,
        };
        // The balance at the new rate on its own side; the same foreign amount on the other at the current rate.
        const newRate = numberOf(row.newExchangeRate);
        const currentRate = numberOf(row.currentExchangeRate);
        lines.push(
          {
            ...common,
            exchangeRate: newRate,
            [debit ? 'debitInAccountCurrency' : 'creditInAccountCurrency']: Math.abs(balanceIn),
          },
          {
            ...common,
            exchangeRate: currentRate,
            [debit ? 'creditInAccountCurrency' : 'debitInAccountCurrency']: Math.abs(balanceIn),
          },
        );
        // `journal_entry.difference` of the pair, which the balancing line takes (`:582`).
        const side = debit ? 1 : -1;
        difference +=
          side * roundTo(Math.abs(balanceIn) * newRate, precision) -
          side * roundTo(Math.abs(balanceIn) * currentRate, precision);
      }
      difference = roundTo(difference, precision);
      if (lines.length) {
        lines.push({
          account,
          exchangeRate: 1,
          costCenter: centre,
          ...ref,
          debitInAccountCurrency: difference < 0 ? Math.abs(difference) : 0,
          creditInAccountCurrency: difference > 0 ? difference : 0,
        });
        revaluation = await this.journal(caller, id, 'exchangeRateRevaluation', doc, lines);
      }
    }
    return { revaluation, zeroBalance };
  }

  /**
   * `make_reverse_journal` (:605): for the journals of this revaluation that nobody has reversed, a draft reversal; the day of the
   * reversal is the one the user gives (ERPNext: today).
   */
  async reverse(caller: DocumentCaller, id: string, postingDate: string): Promise<string[]> {
    const connection = this.deps.database();
    const lines = await connection.query
      .selectFrom(JOURNAL_LINES_COLLECTION)
      .select(['documentId'])
      .where('referenceType', '=', 'exchangeRateRevaluation')
      .where('referenceName', '=', id)
      .execute<Row>();
    const ids = [...new Set(lines.map((line) => String(line.documentId)))];
    const approved: string[] = [];
    for (const journal of ids) {
      const entry = await connection.query
        .selectFrom(JOURNAL_COLLECTION)
        .select(['status', 'reversalOf'])
        .where('id', '=', journal)
        .executeTakeFirst<Row>();
      if (entry && text(entry.status) === 'approved' && !text(entry.reversalOf)) approved.push(journal);
    }
    if (!approved.length)
      throw new AccountingError(
        'ACCOUNTING_ERR_NOTHING_TO_REVERSE',
        'No approved journal of this revaluation is left to reverse.',
      );
    const reversals = await connection.query
      .selectFrom(JOURNAL_COLLECTION)
      .select(['id', 'reversalOf', 'status'])
      .where('reversalOf', 'in', approved)
      .execute<Row>();
    const drafts = reversals.filter((row) => text(row.status) === 'draft');
    if (drafts.length)
      throw new AccountingError(
        'ACCOUNTING_ERR_REVERSE_DRAFT',
        'A reverse journal is already available in draft.',
        undefined,
        { drafts: drafts.map((row) => String(row.id)) },
      );
    const made: string[] = [];
    for (const original of approved) {
      if (reversals.some((row) => text(row.reversalOf) === original)) continue;
      const header = await connection.query
        .selectFrom(JOURNAL_COLLECTION)
        .selectAll()
        .where('id', '=', original)
        .executeTakeFirstOrThrow<Row>();
      const rows = await connection.query
        .selectFrom(JOURNAL_LINES_COLLECTION)
        .selectAll()
        .where('documentId', '=', original)
        .orderBy('sort')
        .orderBy('id')
        .execute<Row>();
      const created = await this.deps
        .documents()
        .create(caller, JOURNAL_TYPE, reversalInput(header, rows, postingDate));
      made.push(String(created.id));
    }
    return made;
  }

  private async journal(
    caller: DocumentCaller,
    id: string,
    voucherType: 'exchangeRateRevaluation' | 'exchangeGainOrLoss',
    doc: { head: Row },
    lines: Row[],
  ): Promise<string> {
    const created = await this.deps.documents().create(caller, JOURNAL_TYPE, {
      values: {
        voucherType,
        postingDate: dateText(doc.head.postingDate),
        multiCurrency: true,
        customRemark: true,
        remark: `Exchange rate revaluation ${typeof doc.head.number === 'string' ? doc.head.number : id}`,
      },
      lines: { accounts: lines.map((values) => ({ values })) },
    });
    return String(created.id);
  }

  private noAccount(): AccountingError {
    return new AccountingError(
      'ACCOUNTING_ERR_UNREALIZED_ACCOUNT',
      'Please set Unrealized Exchange Gain/Loss Account in the company.',
    );
  }

  private async read(
    connection: DatabaseConnection,
    id: string,
  ): Promise<{ head: Row; rows: Row[] }> {
    const head = await connection.query
      .selectFrom(REVALUATION_COLLECTION)
      .selectAll()
      .where('id', '=', id)
      .executeTakeFirst<Row>();
    if (!head || text(head.status) !== 'approved')
      throw new AccountingError(
        'ACCOUNTING_ERR_NOT_APPROVED',
        'Only an approved revaluation makes journals.',
      );
    const rows = await connection.query
      .selectFrom(REVALUATION_ACCOUNTS_COLLECTION)
      .selectAll()
      .where('documentId', '=', id)
      .orderBy('sort')
      .execute<Row>();
    return { head, rows };
  }
}

export const revaluationServiceToken: ServiceToken<RevaluationService> =
  createServiceToken<RevaluationService>('erp2.accounting.revaluation');

export { EXCHANGE_RATE_REVALUATION };
