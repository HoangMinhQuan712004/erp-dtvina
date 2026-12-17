import type { DatabaseConnection } from '@nocobase/db';
import {
  createServiceToken,
  type ServiceToken,
} from '@nocobase/service-provider';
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
import { GL_TABLE, PLE_TABLE } from './ledger-sql.js';
import { bankCurrency } from './debt-currency.js';
import { reversalInput } from './journal-build.js';
import {
  JOURNAL_COLLECTION,
  JOURNAL_LINES_COLLECTION,
  JOURNAL_TYPE,
} from './journal-types.js';
import { numberOf, precisionOf, roundTo } from './posting-math.js';
import { dateText, flag, text } from './records.js';

type Row = Record<string, unknown>;

/**
 * The period-end revaluation (B17, docs/design/accounting-fields/gd3-ngoai-te.md 3 and docs/design/ngoai-te.md; ERPNext
 * accounts/doctype/exchange_rate_revaluation/exchange_rate_revaluation.py). The document holds one row for each foreign balance of
 * a monetary account: a party's debt, a bank deposit, cash. Approving it only fixes the figures. Two buttons make the entries:
 * "Create Journal Entries" (`make_jv_entries`) and "Reverse Journal" (`make_reverse_journal`).
 *
 * - A party's debt is revalued voucher by voucher (the payment ledger): each journal line names the voucher and carries the
 *   company's currency only, so the next payment reads the revalued book rate (TT99 1.2.2.a, TT133 1.3).
 * - Prepayments are not monetary items (TT99 1.5.1) and stay out unless the person asks for them; the part of a receivable with
 *   a provision is typed on its row and left out (TT99 1.5.1).
 * - TT99 books the gain and the loss to financial income and expense (TT99 1.5.2); TT133 books them to 413 and moves the balance
 *   of 413 there in the same journal (TT133, account 413).
 * - The reverse journal is made when the user presses the button; cancelling the revaluation cancels no journal (as ERPNext).
 */

export interface RevaluationRow {
  account: string;
  partyType: string | null;
  party: string | null;
  accountCurrency: string;
  bankAccount: string | null;
  isAdvance: boolean;
  provisionedAmount: number | null;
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
  input: {
    readonly postingDate: string;
    readonly roundingLossAllowance: number;
    readonly includeAdvances?: boolean;
  },
): Promise<RevaluationRow[]> {
  const company = await readCompany(connection);
  const currency = company.defaultCurrency;
  const precision = precisionOf(currency);
  const balances = await foreignBalances(connection, input, currency);
  const details = balances
    .map((found) => {
      let balance = roundTo(found.balance, precision);
      let balanceIn = roundTo(
        found.balanceIn,
        precisionOf(found.accountCurrency),
      );
      // `having`: the two balances differ and at least one is not nil. Taken on the sums as they are, before the allowance.
      if (!(
        found.balance !== found.balanceIn &&
        (found.balanceIn !== 0 || found.balance !== 0)
      ))
        return null;
      if (Math.abs(balanceIn) <= input.roundingLossAllowance) balanceIn = 0;
      if (Math.abs(balance) <= input.roundingLossAllowance) balance = 0;
      return {
        ...found,
        balance,
        balanceIn,
        zero: balance === 0 || balanceIn === 0,
      };
    })
    .filter((row): row is NonNullable<typeof row> => row !== null);
  const rows: RevaluationRow[] = [];
  for (const detail of details.filter((item) => !item.zero)) {
    const newRate = await getExchangeRate(
      connection,
      detail.accountCurrency,
      currency,
      input.postingDate,
    );
    if (!(newRate > 0))
      throw missingRate(detail.accountCurrency, currency, 'newExchangeRate');
    const newBase = detail.balanceIn * newRate;
    rows.push({
      account: detail.account,
      partyType: detail.partyType,
      party: detail.party,
      accountCurrency: detail.accountCurrency,
      bankAccount: detail.bankAccount,
      isAdvance: detail.isAdvance,
      provisionedAmount: null,
      balanceInAccountCurrency: detail.balanceIn,
      currentExchangeRate: detail.balanceIn
        ? detail.balance / detail.balanceIn
        : 0,
      balanceInBaseCurrency: detail.balance,
      newExchangeRate: newRate,
      newBalanceInBaseCurrency: newBase,
      gainLoss:
        roundTo(newBase, precision) - roundTo(detail.balance, precision),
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
      current = await lastRate(
        connection,
        detail.account,
        detail.partyType,
        detail.party,
      );
      gainLoss = 0 - current * detail.balanceIn;
    }
    rows.push({
      account: detail.account,
      partyType: detail.partyType,
      party: detail.party,
      accountCurrency: detail.accountCurrency,
      bankAccount: detail.bankAccount,
      isAdvance: detail.isAdvance,
      provisionedAmount: null,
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

/** A foreign balance to revalue, debit less credit in both currencies. */
interface ForeignBalance {
  account: string;
  partyType: string | null;
  party: string | null;
  accountCurrency: string;
  bankAccount: string | null;
  isAdvance: boolean;
  balance: number;
  balanceIn: number;
}

/** One voucher a party's balance is made of. */
interface OpenVoucher {
  type: string;
  id: string;
  isAdvance: boolean;
  balance: number;
  balanceIn: number;
}

/**
 * The monetary balances in a foreign currency on the balance sheet, by account, party, currency and (on a ledger account kept
 * in the company's currency) bank account. A party's debts and prepayments come apart.
 */
async function foreignBalances(
  connection: DatabaseConnection,
  input: { readonly postingDate: string; readonly includeAdvances?: boolean },
  currency: string,
): Promise<ForeignBalance[]> {
  const knex = await connection.client<Knex>();
  const accounts = new Map(
    (
      (await knex('accounts')
        .select('id', 'account_type', 'account_currency')
        .where({ is_group: false, report_type: 'balanceSheet' })
        .whereIn('root_type', ['asset', 'liability', 'equity'])
        .andWhere(function () {
          this.whereNull('account_type').orWhereNot('account_type', 'stock');
        })) as Row[]
    ).map((row) => [String(row.id), row]),
  );
  const found = (await knex(GL_TABLE)
    .select(
      'account',
      'party_type',
      'party',
      'account_currency',
      'bank_account',
    )
    .sum({
      debit: 'debit',
      credit: 'credit',
      debit_in: 'debit_in_account_currency',
      credit_in: 'credit_in_account_currency',
    })
    .whereNot('account_currency', currency)
    .whereNotNull('account_currency')
    .where('posting_date', '<=', input.postingDate)
    .andWhere('is_cancelled', false)
    .groupBy(
      'account',
      'party_type',
      'party',
      'account_currency',
      'bank_account',
    )
    .orderBy('account')
    .orderBy('party')
    .orderBy('account_currency')) as Row[];
  const groups = new Map<string, ForeignBalance>();
  for (const row of found) {
    const account = accounts.get(String(row.account));
    if (!account) continue;
    const declared = text(account.account_currency);
    const shared = !declared || declared === currency;
    const party = text(row.party);
    const group: ForeignBalance = {
      account: String(row.account),
      partyType: party ? text(row.party_type) : null,
      party,
      accountCurrency: String(row.account_currency),
      bankAccount: shared && !party ? text(row.bank_account) : null,
      isAdvance: false,
      balance: 0,
      balanceIn: 0,
    };
    const key = [
      group.account,
      group.party,
      group.accountCurrency,
      group.bankAccount,
    ].join('|');
    const sum = groups.get(key) ?? group;
    sum.balance += numberOf(row.debit) - numberOf(row.credit);
    sum.balanceIn += numberOf(row.debit_in) - numberOf(row.credit_in);
    groups.set(key, sum);
  }
  const out: ForeignBalance[] = [];
  for (const group of groups.values()) {
    const type = text(accounts.get(group.account)?.account_type);
    const vouchers =
      group.party && (type === 'receivable' || type === 'payable')
        ? await openVouchers(connection, group, input.postingDate, type)
        : [];
    if (!vouchers.length) {
      out.push(group);
      continue;
    }
    for (const isAdvance of [false, true]) {
      if (isAdvance && !input.includeAdvances) continue;
      const part = vouchers.filter((item) => item.isAdvance === isAdvance);
      if (!part.length) continue;
      out.push({
        ...group,
        isAdvance,
        balance: part.reduce((total, item) => total + item.balance, 0),
        balanceIn: part.reduce((total, item) => total + item.balanceIn, 0),
      });
    }
  }
  return out;
}

/** What each voucher of a party still carries at the date, in the signs of the ledger (debit less credit). */
async function openVouchers(
  connection: DatabaseConnection,
  group: {
    readonly account: string;
    readonly party: string | null;
    readonly accountCurrency: string;
  },
  postingDate: string,
  accountType: string,
): Promise<OpenVoucher[]> {
  const knex = await connection.client<Knex>();
  const rows = (await knex(PLE_TABLE)
    .select('against_voucher_type', 'against_voucher_no')
    .sum({ amount: 'amount', amount_in: 'amount_in_account_currency' })
    .where({
      account: group.account,
      party: group.party,
      account_currency: group.accountCurrency,
      delinked: false,
    })
    .where('posting_date', '<=', postingDate)
    .groupBy('against_voucher_type', 'against_voucher_no')
    .orderBy('against_voucher_no')) as Row[];
  // The payment ledger is positive for what is owed, on either kind of account.
  const sign = accountType === 'payable' ? -1 : 1;
  const precision = precisionOf(group.accountCurrency);
  return rows
    .map((row) => {
      const type = String(row.against_voucher_type);
      const owed = roundTo(numberOf(row.amount_in), precision);
      return {
        type,
        id: String(row.against_voucher_no),
        // Money paid or received ahead of any invoice: the voucher of the money still holds it, the other way round.
        isAdvance:
          (type === 'paymentEntry' || type === 'journalEntry') && owed < 0,
        balance: sign * numberOf(row.amount),
        balanceIn: sign * owed,
      };
    })
    .filter((item) => item.balance !== 0 || item.balanceIn !== 0);
}

/** The share of a balance that is revalued: the part with a provision stays at its book value. */
function revaluedShare(row: Row): number {
  const balance = Math.abs(numberOf(row.balanceInAccountCurrency));
  const provisioned = Math.min(
    Math.max(numberOf(row.provisionedAmount), 0),
    balance,
  );
  return balance ? (balance - provisioned) / balance : 0;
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
      this.where('debit_in_account_currency', '>', 0).orWhere(
        'credit_in_account_currency',
        '>',
        0,
      );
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
    .select(
      'debit',
      'credit',
      'debit_in_account_currency',
      'credit_in_account_currency',
    )
    .where({
      voucher_type: last.voucher_type,
      voucher_no: last.voucher_no,
      account,
    })
    .orderBy('posting_date', 'desc')
    .orderBy('created_at', 'desc')
    .first()) as Row | undefined;
  if (!line) return 0;
  const inAccount =
    numberOf(line.debit_in_account_currency) -
    numberOf(line.credit_in_account_currency);
  return inAccount
    ? (numberOf(line.debit) - numberOf(line.credit)) / inAccount
    : 0;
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
      const book = roundTo(numberOf(next.balanceInBaseCurrency), precision);
      const full = roundTo(
        numberOf(next.balanceInAccountCurrency) *
          numberOf(next.newExchangeRate),
        precision,
      );
      next.gainLoss = roundTo((full - book) * revaluedShare(next), precision);
      next.newBalanceInBaseCurrency = roundTo(
        book + numberOf(next.gainLoss),
        precision,
      );
      next.newBalanceInAccountCurrency = numberOf(
        next.balanceInAccountCurrency,
      );
    }
    const gain = roundTo(numberOf(next.gainLoss), precision);
    if (flag(next.zeroBalance)) booked += gain;
    else unbooked += gain;
    return next;
  });
  return {
    rows: out,
    unbooked,
    booked,
    total: roundTo(unbooked + booked, precision),
  };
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
      if (
        values.roundingLossAllowance === undefined ||
        values.roundingLossAllowance === null
      )
        values.roundingLossAllowance = 0.05;
      check(values.roundingLossAllowance);
      return Promise.resolve();
    },
    beforeUpdate: (_context, { values }) => {
      if ('roundingLossAllowance' in values)
        check(values.roundingLossAllowance);
      return Promise.resolve();
    },
    lines: async ({ tx }, change) => {
      const sent = change.lines?.[REVALUATION_ACCOUNTS];
      if (!sent) return;
      const company = await readCompany(tx);
      const precision = precisionOf(company.defaultCurrency);
      // The account's own currency is the row's (it cannot be typed), and a row asks for a rate it has none of.
      for (const row of sent) {
        const at = `lines.${REVALUATION_ACCOUNTS}.${sent.indexOf(row)}`;
        const account = await tx.query
          .selectFrom('accounts')
          .select(['accountCurrency', 'accountType', 'isGroup', 'reportType'])
          .where('id', '=', String(row.account))
          .executeTakeFirst<Row>();
        const declared = text(account?.accountCurrency);
        let own =
          declared && declared !== company.defaultCurrency ? declared : null;
        const type = text(account?.accountType);
        if (
          !own &&
          text(row.party) &&
          (type === 'receivable' || type === 'payable')
        )
          own = text(row.accountCurrency);
        if (!own && type === 'bank' && text(row.bankAccount))
          own =
            (
              await bankCurrency(
                tx,
                String(row.bankAccount),
                company.defaultCurrency,
              )
            )?.currency ?? null;
        if (
          !account ||
          flag(account.isGroup) ||
          text(account.reportType) !== 'balanceSheet' ||
          !own ||
          own === company.defaultCurrency
        )
          throw new AccountingError(
            'ACCOUNTING_ERR_ACCOUNT',
            'A revaluation row is for a balance in a currency other than the company’s on an account of the balance sheet.',
            `${at}.account`,
          );
        row.accountCurrency = own;
        if (!flag(row.zeroBalance) && !(numberOf(row.newExchangeRate) > 0))
          throw missingRate(
            own,
            company.defaultCurrency,
            `${at}.newExchangeRate`,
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
  step: {
    readonly id: string;
    readonly transition: string;
    readonly to: string;
  },
): Promise<void> {
  if (
    step.to !== 'approved' ||
    (step.transition !== 'submit' && step.transition !== 'approve')
  )
    return;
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
  async entries(
    postingDate: string,
    roundingLossAllowance: number,
    includeAdvances = false,
  ): Promise<RevaluationRow[]> {
    const rows = await revaluationEntries(this.deps.database(), {
      postingDate,
      roundingLossAllowance,
      includeAdvances,
    });
    if (!rows.length)
      throw new AccountingError(
        'ACCOUNTING_ERR_NO_ACCOUNTS',
        'No account in a foreign currency has a balance to revalue.',
      );
    return rows.filter((row) => row.gainLoss !== 0);
  }

  /** `make_jv_entries` (:374): the zero balance journal first, then the revaluation journal; both are drafts. */
  async makeJournals(
    caller: DocumentCaller,
    id: string,
  ): Promise<MadeJournals> {
    const connection = this.deps.database();
    const doc = await this.read(connection, id);
    const company = await readCompany(connection);
    const rows = doc.rows;
    // TT133 keeps the revaluation on 413 and moves its balance on in the same journal; TT99 books it straight away.
    const unrealized =
      company.framework === 'tt133'
        ? company.unrealizedExchangeGainLossAccount
        : null;
    if (company.framework === 'tt133' && !unrealized) throw this.noAccount();
    /** Financial income for a gain, financial expense for a loss. */
    const result = (gain: number): string => {
      const found =
        (gain > 0
          ? company.exchangeGainAccount
          : company.exchangeLossAccount) ?? company.exchangeGainLossAccount;
      if (!found)
        throw new AccountingError(
          'ACCOUNTING_FX_GAIN_LOSS_ACCOUNT',
          'Set the exchange gain and loss accounts in the company.',
        );
      return found;
    };
    const precision = precisionOf(company.defaultCurrency);
    const centre = company.costCenter;
    const ref = { referenceType: 'exchangeRateRevaluation', referenceName: id };
    let zeroBalance: string | null = null;
    let revaluation: string | null = null;

    const zero = rows.filter((row) => flag(row.zeroBalance));
    if (numberOf(doc.head.gainLossBooked) !== 0 && zero.length) {
      const lines: Row[] = [];
      for (const row of zero) {
        const gainLoss = numberOf(row.gainLoss);
        const party = {
          partyType: text(row.partyType),
          party: text(row.party),
        };
        const balanceIn = numberOf(row.balanceInAccountCurrency);
        const balance = numberOf(row.balanceInBaseCurrency);
        const account = result(gainLoss);
        const bank = { bankAccount: text(row.bankAccount) };
        if (balanceIn && !numberOf(row.newBalanceInAccountCurrency)) {
          // The foreign balance is left: the account's side opposite to it, in the account's currency only.
          const credit = balanceIn > 0;
          lines.push(
            {
              account: row.account,
              ...party,
              ...bank,
              accountCurrency: row.accountCurrency,
              exchangeRate: 0,
              costCenter: centre,
              ...ref,
              [credit ? 'creditInAccountCurrency' : 'debitInAccountCurrency']:
                Math.abs(
                  roundTo(balanceIn, precisionOf(String(row.accountCurrency))),
                ),
              [credit ? 'debitInAccountCurrency' : 'creditInAccountCurrency']:
                0,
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
              ...bank,
              accountCurrency: row.accountCurrency,
              exchangeRate: 0,
              costCenter: centre,
              ...ref,
              [credit ? 'credit' : 'debit']: Math.abs(
                roundTo(balance, precision),
              ),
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
        zeroBalance = await this.journal(
          caller,
          id,
          'exchangeGainOrLoss',
          doc,
          lines,
        );
    }

    // Gains and losses that cancel out still move the book rate of each debt, so the rows decide, not their total.
    const open = rows.filter(
      (row) =>
        !flag(row.zeroBalance) && roundTo(numberOf(row.gainLoss), precision),
    );
    if (open.length) {
      const lines: Row[] = [];
      let gains = 0;
      let losses = 0;
      for (const row of open) {
        const gainLoss = roundTo(numberOf(row.gainLoss), precision);
        if (!gainLoss) continue;
        lines.push(
          ...(await this.revaluedLines(connection, row, {
            date: dateText(doc.head.postingDate) as string,
            company: company.defaultCurrency,
            gainLoss,
            common: { costCenter: centre, ...ref },
          })),
        );
        if (gainLoss > 0) gains = roundTo(gains + gainLoss, precision);
        else losses = roundTo(losses - gainLoss, precision);
      }
      if (lines.length) {
        const entry = (
          account: string,
          side: 'debit' | 'credit',
          amount: number,
          detail?: string,
        ): Row => ({
          account,
          exchangeRate: 1,
          costCenter: centre,
          ...ref,
          referenceDetailNo: detail ?? null,
          [`${side}InAccountCurrency`]: amount,
        });
        if (unrealized) {
          const net = roundTo(gains - losses, precision);
          if (net) {
            lines.push(
              entry(unrealized, net > 0 ? 'credit' : 'debit', Math.abs(net)),
              // The balance of 413 to financial income or expense; its own lines, so that both stay in the ledger.
              entry(
                unrealized,
                net > 0 ? 'debit' : 'credit',
                Math.abs(net),
                'transfer',
              ),
              entry(
                result(net),
                net > 0 ? 'credit' : 'debit',
                Math.abs(net),
                'transfer',
              ),
            );
          }
        } else {
          if (gains) lines.push(entry(result(1), 'credit', gains));
          if (losses) lines.push(entry(result(-1), 'debit', losses));
        }
        revaluation = await this.journal(
          caller,
          id,
          'exchangeRateRevaluation',
          doc,
          lines,
        );
      }
    }
    return { revaluation, zeroBalance };
  }

  /**
   * The lines of one row. A party's debt: one per voucher, naming it, in the company's currency only. A deposit on a ledger
   * account kept in the company's currency: one, in the company's currency only, naming the bank account. An account kept in a
   * foreign currency: the balance out at the old rate and in at the new one.
   */
  private async revaluedLines(
    connection: DatabaseConnection,
    row: Row,
    input: {
      readonly date: string;
      readonly company: string;
      readonly gainLoss: number;
      readonly common: Row;
    },
  ): Promise<Row[]> {
    const precision = precisionOf(input.company);
    const account = await connection.query
      .selectFrom('accounts')
      .select(['accountType', 'accountCurrency'])
      .where('id', '=', String(row.account))
      .executeTakeFirst<Row>();
    const type = text(account?.accountType);
    const code = String(row.accountCurrency);
    const party = { partyType: text(row.partyType), party: text(row.party) };
    const common = {
      ...input.common,
      account: row.account,
      ...party,
      accountCurrency: code,
    };
    const valueOnly = (amount: number): Row => ({
      ...common,
      bankAccount: text(row.bankAccount),
      exchangeRate: 0,
      [amount > 0 ? 'debit' : 'credit']: Math.abs(amount),
      [amount > 0 ? 'credit' : 'debit']: 0,
      debitInAccountCurrency: 0,
      creditInAccountCurrency: 0,
    });
    if (party.party && (type === 'receivable' || type === 'payable')) {
      const vouchers = (
        await openVouchers(
          connection,
          {
            account: String(row.account),
            party: party.party,
            accountCurrency: code,
          },
          input.date,
          type,
        )
      ).filter((item) => item.isAdvance === flag(row.isAdvance));
      if (vouchers.length) {
        const rate = numberOf(row.newExchangeRate);
        const share = revaluedShare(row);
        const parts = vouchers.map((item) =>
          roundTo((item.balanceIn * rate - item.balance) * share, precision),
        );
        // The row's figure is the document's: what the parts miss of it (rounding, a balance that moved) goes to the last.
        const last = parts.length - 1;
        parts[last] = roundTo(
          input.gainLoss - parts.slice(0, last).reduce((a, b) => a + b, 0),
          precision,
        );
        return vouchers.flatMap((item, index) =>
          parts[index]
            ? [
                {
                  ...valueOnly(parts[index]),
                  referenceType: item.type,
                  referenceName: item.id,
                },
              ]
            : [],
        );
      }
    }
    const declared = text(account?.accountCurrency);
    if (!declared || declared === input.company)
      return [valueOnly(input.gainLoss)];
    const balanceIn = roundTo(
      numberOf(row.balanceInAccountCurrency),
      precisionOf(code),
    );
    if (!balanceIn) return [];
    const debit = balanceIn > 0;
    const amount = Math.abs(balanceIn);
    const current = numberOf(row.currentExchangeRate);
    // The rate the balance comes back at carries the revalued part only.
    const next = (balanceIn * current + input.gainLoss) / balanceIn;
    return [
      {
        ...common,
        exchangeRate:
          revaluedShare(row) === 1 ? numberOf(row.newExchangeRate) : next,
        [debit ? 'debitInAccountCurrency' : 'creditInAccountCurrency']: amount,
      },
      {
        ...common,
        exchangeRate: current,
        [debit ? 'creditInAccountCurrency' : 'debitInAccountCurrency']: amount,
      },
    ];
  }

  /**
   * `make_reverse_journal` (:605): for the journals of this revaluation that nobody has reversed, a draft reversal; the day of the
   * reversal is the one the user gives (ERPNext: today).
   */
  async reverse(
    caller: DocumentCaller,
    id: string,
    postingDate: string,
  ): Promise<string[]> {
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
      if (entry && text(entry.status) === 'approved' && !text(entry.reversalOf))
        approved.push(journal);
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
    await this.assertUnsettled(connection, approved);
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

  /**
   * A voucher paid after its revaluation left the books at the revalued rate: reversing then would leave a value on a debt
   * that is gone.
   */
  private async assertUnsettled(
    connection: DatabaseConnection,
    journals: readonly string[],
  ): Promise<void> {
    const knex = await connection.client<Knex>();
    const moved = (await knex(`${PLE_TABLE} as later`)
      .join(`${PLE_TABLE} as made`, function () {
        this.on('later.against_voucher_type', 'made.against_voucher_type')
          .andOn('later.against_voucher_no', 'made.against_voucher_no')
          .andOn('later.account', 'made.account')
          .andOn('later.party', 'made.party')
          .andOn('later.account_currency', 'made.account_currency');
      })
      .select('later.voucher_no')
      .whereIn('made.voucher_no', [...journals])
      .where('made.delinked', false)
      .where('later.delinked', false)
      .whereNotIn('later.voucher_no', [...journals])
      .whereNot('later.amount_in_account_currency', 0)
      .andWhereRaw('later.created_at > made.created_at')
      .limit(1)) as Row[];
    if (moved.length)
      throw new AccountingError(
        'ACCOUNTING_ERR_REVERSE_SETTLED',
        'A debt of this revaluation has been paid since at the revalued rate. Cancel that payment first.',
      );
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
        remark: `Đánh giá lại tỷ giá ${typeof doc.head.number === 'string' ? doc.head.number : id}`,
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
