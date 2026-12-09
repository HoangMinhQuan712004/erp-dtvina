import path from 'node:path';
import type { MigrationSource } from '@nocobase/db';
import { describeMigration } from '@nocobase/app-testing/server';
import type { Knex } from 'knex';
import { expect } from 'vitest';

const sources: readonly MigrationSource[] = [
  {
    packageName: 'accounting-tt99-balance-must-be-344-test',
    directory: path.resolve(import.meta.dirname, '../../database/main/migrations'),
  },
];
const now = new Date();

// 344 has only "Số dư bên Có" in the circular; 3387 (Tài khoản 338 "có thể có số dư bên Nợ") is left alone.
const ACCOUNTS: readonly [string, string | null][] = [
  ['344', null],
  ['3387', null],
];

describeMigration('202612100900_tt99_balance_must_be_344', {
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
    let at = 100;
    for (const [number, side] of ACCOUNTS) {
      await knex('accounts').insert({
        id: `bmb344-${number}`,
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
      ((await knex('accounts').where('id', `bmb344-${number}`).first()) as { balance_must_be: unknown }).balance_must_be;
    expect(await side('344')).toBe('credit');
    expect(await side('3387')).toBeNull();
  },
  down: async ({ connection }) => {
    const knex = await connection.client<Knex>();
    const side = async (number: string): Promise<unknown> =>
      ((await knex('accounts').where('id', `bmb344-${number}`).first()) as { balance_must_be: unknown }).balance_must_be;
    expect(await side('344')).toBeNull();
  },
});
