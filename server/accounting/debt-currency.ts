import type { DatabaseConnection } from '@nocobase/db';
import type { Knex } from 'knex';

import { AccountingError } from './errors.js';
import { PLE_TABLE } from './ledger-sql.js';
import { numberOf, precisionOf, roundTo } from './posting-math.js';
import { text } from './records.js';

/**
 * A debt keeps its own currency on a receivable or payable account kept in the company's (docs/design/ngoai-te.md,
 * decisions 1 and 2): the payment ledger holds, for each voucher, what is owed in that currency and in the company's,
 * revaluations and exchange differences included. Its booked rate is the one over the other (TT99 1.2.2.a: the rate the
 * debt was last revalued at; TT133 1.3: book value over the foreign amount).
 */

export interface DebtKey {
  readonly type: string;
  readonly id: string;
  readonly account?: string | null;
  readonly party?: string | null;
  readonly currency: string;
}

export interface DebtFigures {
  /** In the company's currency. */
  readonly base: number;
  /** In the debt's currency. */
  readonly amount: number;
}

/** What the ledger still holds against one voucher in one currency. */
export async function debtFigures(
  tx: DatabaseConnection,
  key: DebtKey,
): Promise<DebtFigures> {
  const knex = await tx.client<Knex>();
  const query = knex(PLE_TABLE)
    .sum({ base: 'amount', amount: 'amount_in_account_currency' })
    .where({
      against_voucher_type: key.type,
      against_voucher_no: key.id,
      account_currency: key.currency,
      delinked: false,
    });
  if (key.account) void query.where('account', key.account);
  if (key.party) void query.where('party', key.party);
  const [row] = (await query) as { base: unknown; amount: unknown }[];
  return {
    base: numberOf(row?.base),
    amount: roundTo(numberOf(row?.amount), precisionOf(key.currency)),
  };
}

/**
 * What revaluations have added to the value of an advance (money a party holds of ours, or we of theirs, in another
 * currency), for `amount` of what is left of it. Those are the ledger rows against the advance with nothing in its
 * currency. Positive: the advance is carried above what was paid.
 */
export async function advanceRevaluation(
  tx: DatabaseConnection,
  key: DebtKey,
  amount: number,
  baseCurrency: string,
): Promise<number> {
  const figures = await debtFigures(tx, key);
  const left = Math.abs(figures.amount);
  if (!left) return 0;
  const knex = await tx.client<Knex>();
  const query = knex(PLE_TABLE).sum({ base: 'amount' }).where({
    against_voucher_type: key.type,
    against_voucher_no: key.id,
    account_currency: key.currency,
    amount_in_account_currency: 0,
    delinked: false,
  });
  if (key.account) void query.where('account', key.account);
  if (key.party) void query.where('party', key.party);
  const [row] = (await query) as { base: unknown }[];
  const added = -numberOf(row?.base);
  return roundTo(
    amount >= left - 1e-9 ? added : (added * amount) / left,
    precisionOf(baseCurrency),
  );
}

/**
 * The part of the booked value that `settled` of the debt takes: all of it when it closes the debt, so both currencies
 * come to nil together. Null when nothing is owed to take a rate from.
 */
export function bookShare(
  figures: DebtFigures,
  settled: number,
  baseCurrency: string,
): number | null {
  if (!figures.amount || !figures.base) return null;
  const rate = figures.base / figures.amount;
  if (!(rate > 0)) return null;
  const precision = precisionOf(baseCurrency);
  return Math.abs(settled - figures.amount) < 1e-9
    ? roundTo(figures.base, precision)
    : roundTo(settled * rate, precision);
}

/** The currency of the company's bank account: its own, else its ledger account's, else the company's. */
export async function bankCurrency(
  tx: DatabaseConnection,
  bankAccountId: string,
  companyCurrency: string,
): Promise<{ currency: string; ledger: string | null } | null> {
  const bank = await tx.query
    .selectFrom('bankAccounts')
    .select(['currency', 'companyAccount'])
    .where('id', '=', bankAccountId)
    .executeTakeFirst<{ currency: unknown; companyAccount: unknown }>();
  if (!bank) return null;
  const ledger = text(bank.companyAccount);
  let currency = text(bank.currency);
  if (!currency && ledger) {
    const account = await tx.query
      .selectFrom('accounts')
      .select(['accountCurrency'])
      .where('id', '=', ledger)
      .executeTakeFirst<{ accountCurrency: unknown }>();
    currency = text(account?.accountCurrency);
  }
  return { currency: currency ?? companyCurrency, ledger };
}

/** The currency of an order a prepayment is paid against, and its total in that currency. */
export async function orderMoney(
  tx: DatabaseConnection,
  type: string,
  id: string,
  companyCurrency: string,
): Promise<{ currency: string; total: number } | null> {
  if (type !== 'purchaseOrder' && type !== 'salesOrder') return null;
  const order = await tx.query
    .selectFrom(type === 'salesOrder' ? 'salesOrders' : 'purchaseOrders')
    .select(['currency', 'grandTotal', 'baseGrandTotal'])
    .where('id', '=', id)
    .executeTakeFirst<Record<string, unknown>>();
  if (!order) return null;
  const currency = text(order.currency) ?? companyCurrency;
  return {
    currency,
    total: numberOf(
      currency === companyCurrency ? order.baseGrandTotal : order.grandTotal,
    ),
  };
}

/**
 * A voucher a period-end revaluation revalued keeps its line in that journal: cancelling it would leave the revalued part
 * behind with no debt. The revaluation is reversed first.
 */
export async function assertNotRevalued(
  tx: DatabaseConnection,
  type: string,
  id: string,
): Promise<void> {
  const knex = await tx.client<Knex>();
  const found = (await knex('journal_entry_accounts as line')
    .join('journal_entries as entry', 'entry.id', 'line.document_id')
    .select('entry.id')
    .where('line.reference_type', type)
    .where('line.reference_name', id)
    .where('entry.voucher_type', 'exchangeRateRevaluation')
    .where('entry.status', 'approved')
    .whereNull('entry.reversal_of')
    .whereNotExists(function () {
      void this.select('back.id')
        .from('journal_entries as back')
        .whereRaw('back.reversal_of = entry.id')
        .where('back.status', 'approved');
    })
    .limit(1)) as unknown[];
  if (found.length)
    throw new AccountingError(
      'ACCOUNTING_ERR_VOUCHER_REVALUED',
      'This voucher was revalued at the end of a period. Reverse that revaluation first.',
    );
}
