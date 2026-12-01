import path from 'node:path';
import type { MigrationSource } from '@nocobase/db';
import { describeMigration } from '@nocobase/app-testing/server';
import { expect } from 'vitest';

const sources: readonly MigrationSource[] = [
  {
    packageName: '@nocobase/app-plugin-authorization',
    directory: path.resolve(
      import.meta.dirname,
      '../../node_modules/@nocobase/app-plugin-authorization/dist/database/migrations',
    ),
  },
  {
    packageName: 'bank-account-names-test',
    directory: path.resolve(import.meta.dirname, '../../database/main/migrations'),
  },
];

const now = () => new Date();
const catalog = (id: string, name: string, code: string) => ({
  id,
  name,
  code,
  active: true,
  searchText: `|${code.toLowerCase()}|${name.toLowerCase()}|`,
  createdAt: now(),
  updatedAt: now(),
});

// bank_account.py:53 (`autoname`): the bank account is named "account name - bank". The accounts that took a series number are renamed
// to it, their search text follows, and `down` leaves the names as they are (a series number was issued, not derived).
describeMigration('202612010400_bank_account_names', {
  sources,
  before: async ({ connection }) => {
    await connection.query
      .insertInto('banks')
      .values(catalog('names-bank', 'Vietcombank', 'Vietcombank'))
      .execute();
    await connection.query
      .insertInto('bankAccounts')
      .values({
        ...catalog('names-a', 'Tài khoản lương', 'TKNH00001'),
        bank: 'names-bank',
      })
      .execute();
    await connection.query
      .insertInto('bankAccounts')
      .values({
        ...catalog('names-b', 'Tài khoản thu', 'Tài khoản thu - Vietcombank'),
        bank: 'names-bank',
      })
      .execute();
  },
  up: async ({ connection }) => {
    const rows = await connection.query
      .selectFrom('bankAccounts')
      .select(['id', 'code', 'searchText'])
      .where('id', 'in', ['names-a', 'names-b'])
      .orderBy('id')
      .execute<{ id: string; code: string; searchText: string }>();
    expect(rows.map((row) => row.code)).toEqual([
      'Tài khoản lương - Vietcombank',
      'Tài khoản thu - Vietcombank',
    ]);
    // The first part of the search text is the normalised code, without accents.
    expect(rows[0]?.searchText.startsWith('|tai khoan luong - vietcombank|')).toBe(true);
  },
  down: async ({ connection }) => {
    const row = await connection.query
      .selectFrom('bankAccounts')
      .select(['code'])
      .where('id', '=', 'names-a')
      .executeTakeFirst<{ code: string }>();
    expect(row?.code).toBe('Tài khoản lương - Vietcombank');
  },
});
