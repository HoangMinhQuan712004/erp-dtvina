import path from 'node:path';
import type { MigrationSource } from '@nocobase/db';
import { describeMigration } from '@nocobase/app-testing/server';
import type { Knex } from 'knex';
import { expect } from 'vitest';

const sources: readonly MigrationSource[] = [
  {
    packageName: 'accounting-tt99-balance-must-be-test',
    directory: path.resolve(import.meta.dirname, '../../database/main/migrations'),
  },
];
const now = new Date();

// 141 and 335 are in the circular's list, 3387 is not (Tài khoản 338 "có thể có số dư bên Nợ"), 244 already has a side somebody chose.
const ACCOUNTS: readonly [string, string | null][] = [
  ['141', null],
  ['335', null],
  ['3387', null],
  ['244', 'credit'],
];

describeMigration('202612090200_tt99_balance_must_be', {
  sources,
  before: async ({ connection }) => {
    const knex = await connection.client<Knex>();
    await knex('companies').where('id', 'main').delete();
    await knex('companies').insert({
      id: 'main',
      company_name: 'Test',
      chart_of_accounts: 'vn_tt99_2025',
      updated_at: now,
    });
    let at = 0;
    for (const [number, side] of ACCOUNTS) {
      await knex('accounts').insert({
        id: `bmb-${number}`,
        code: `${number} - x`,
        active: true,
        created_at: now,
        updated_at: now,
        name: 'x',
        account_number: number,
        is_group: false,
        lft: (at += 1),
        rgt: (at += 1),
        balance_must_be: side,
      });
    }
  },
  up: async ({ connection }) => {
    const knex = await connection.client<Knex>();
    const side = async (number: string): Promise<unknown> =>
      ((await knex('accounts').where('id', `bmb-${number}`).first()) as { balance_must_be: unknown }).balance_must_be;
    expect(await side('141')).toBe('debit');
    expect(await side('335')).toBe('credit');
    expect(await side('3387')).toBeNull();
    expect(await side('244')).toBe('credit');
  },
  down: async ({ connection }) => {
    const knex = await connection.client<Knex>();
    const side = async (number: string): Promise<unknown> =>
      ((await knex('accounts').where('id', `bmb-${number}`).first()) as { balance_must_be: unknown }).balance_must_be;
    expect(await side('141')).toBeNull();
    expect(await side('335')).toBeNull();
    expect(await side('244')).toBe('credit');
  },
});
