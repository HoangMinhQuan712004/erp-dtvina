import { randomUUID } from 'node:crypto';

import type { DatabaseConnection } from '@nocobase/db';

import type { DocumentRules } from '../documents/rules.js';
import { BANK_ACCOUNT_BALANCE } from './bank-types.js';
import { knexOf } from './bank-allocation.js';
import { AccountingError } from './errors.js';
import { numberOf } from './posting-math.js';
import { dateText, flag, text } from './records.js';

/**
 * The closing balance a bank statement states (bank_account_balance.py; bank_account.py `get_closing_balance_as_per_statement` and
 * `set_closing_balance_as_per_statement`). One row for each bank account and day; the statement import writes the last balance of
 * the file, the reconciliation screen lets the person set one. `name` is `<bank account id>|<date>`, which makes the unique
 * `(bank_account, date)` of `on_doctype_update` the unique name.
 */

type Row = Record<string, unknown>;

export const balanceName = (bankAccount: string, date: string): string =>
  `${bankAccount}|${date}`;

/** `validate`: a company bank account only, and one balance for a day. */
export async function checkBalance(
  tx: DatabaseConnection,
  input: { bankAccount: string | null; date: string | null },
  self: string | null,
): Promise<void> {
  const knex = await knexOf(tx);
  if (!input.bankAccount || !input.date) return;
  const account = (await knex('bank_accounts')
    .select('is_company_account')
    .where('id', input.bankAccount)
    .first()) as Row | undefined;
  if (!flag(account?.is_company_account))
    throw new AccountingError(
      'ACCOUNTING_BANK_BALANCE_NOT_COMPANY',
      'Closing balances can only be recorded for company bank accounts.',
      'bankAccount',
    );
  const clash = knex('bank_account_balances')
    .select('id')
    .where({ bank_account: input.bankAccount, date: input.date });
  if (self) clash.whereNot('id', self);
  if (await clash.first())
    throw new AccountingError(
      'ACCOUNTING_BANK_BALANCE_DUPLICATE',
      `A closing balance already exists for Bank Account ${input.bankAccount} on ${input.date}.`,
      'date',
    );
}

/** The rules of the closing balance catalog: the checks above, and the name the unique key rests on. */
export function bankAccountBalanceRules(): DocumentRules {
  return {
    beforeCreate: async (context, values) => {
      const bankAccount = text(values.bankAccount);
      const date = dateText(values.date);
      await checkBalance(context.tx, { bankAccount, date }, null);
      if (bankAccount && date) values.name = balanceName(bankAccount, date);
    },
    beforeUpdate: async (context, { id, before, values }) => {
      const bankAccount = text(values.bankAccount ?? before.bankAccount);
      const date = dateText(values.date ?? before.date);
      await checkBalance(context.tx, { bankAccount, date }, id);
      if (bankAccount && date) values.name = balanceName(bankAccount, date);
    },
  };
}

/** `get_closing_balance_as_per_statement`: the latest balance on or before the date. */
export async function closingBalance(
  tx: DatabaseConnection,
  bankAccount: string,
  date: string,
): Promise<{ balance: number; date: string | null }> {
  const knex = await knexOf(tx);
  const row = (await knex('bank_account_balances')
    .select('balance', 'date')
    .where('bank_account', bankAccount)
    .where('date', '<=', date)
    .orderBy('date', 'desc')
    .first()) as Row | undefined;
  return row
    ? { balance: numberOf(row.balance), date: dateText(row.date) }
    : { balance: 0, date: null };
}

/** `_set_closing_balance_as_per_statement`: a balance already there for the day is changed, else one is made. */
export async function setClosingBalance(
  tx: DatabaseConnection,
  bankAccount: string,
  date: string,
  balance: number,
  actorId: string | null,
): Promise<{ id: string; balance: number; date: string }> {
  const knex = await knexOf(tx);
  const now = new Date();
  const existing = (await knex('bank_account_balances')
    .select('id')
    .where({ bank_account: bankAccount, date })
    .first()) as Row | undefined;
  if (existing) {
    await knex('bank_account_balances')
      .where('id', String(existing.id))
      .update({ balance, updated_at: now, updated_by_id: actorId });
    return { id: String(existing.id), balance, date };
  }
  await checkBalance(tx, { bankAccount, date }, null);
  const id = randomUUID();
  await knex('bank_account_balances').insert({
    id,
    name: balanceName(bankAccount, date),
    active: true,
    bank_account: bankAccount,
    date,
    balance,
    owner_id: actorId,
    created_by_id: actorId,
    updated_by_id: actorId,
    created_at: now,
    updated_at: now,
  });
  return { id, balance, date };
}

export { BANK_ACCOUNT_BALANCE };
