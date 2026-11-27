import type { DatabaseConnection } from '@nocobase/db';
import type { Knex } from 'knex';

import type { LedgerProbe } from './ledger.js';
import { GL_TABLE } from './ledger-sql.js';
import { numberOf } from './posting-math.js';

/**
 * The real reads of `LedgerProbe` over `gl_entries` (accounts: `check_gle_exists`, `has_ledger_entries_in_subtree`,
 * `get_balance_on`; cost centres: `check_gle_exists`). A cancelled line still counts as an entry (account.py 501 to 502 does not
 * filter `is_cancelled`) but not toward a balance.
 */
export const GL_LEDGER: LedgerProbe = {
  async accountHasEntries(tx, accountId) {
    const knex = await tx.client<Knex>();
    return Boolean(
      await knex(GL_TABLE).select('id').where('account', accountId).first(),
    );
  },
  async subtreeHasEntries(tx, range) {
    const knex = await tx.client<Knex>();
    return Boolean(
      await knex(GL_TABLE)
        .select(`${GL_TABLE}.id`)
        .join('accounts', 'accounts.id', `${GL_TABLE}.account`)
        .whereBetween('accounts.lft', [range.lft, range.rgt])
        .first(),
    );
  },
  async balanceOf(tx, accountId) {
    const knex = await tx.client<Knex>();
    const row = (await knex(GL_TABLE)
      .sum({ debit: 'debit', credit: 'credit' })
      .where('account', accountId)
      .where('is_cancelled', false)
      .first()) as Record<string, unknown> | undefined;
    return numberOf(row?.debit) - numberOf(row?.credit);
  },
  async costCenterHasEntries(tx, costCenterId) {
    const knex = await tx.client<Knex>();
    return Boolean(
      await knex(GL_TABLE)
        .select('id')
        .where('cost_center', costCenterId)
        .first(),
    );
  },
  async hasAnyEntries(tx: DatabaseConnection) {
    const knex = await tx.client<Knex>();
    return Boolean(await knex(GL_TABLE).select('id').first());
  },
};
