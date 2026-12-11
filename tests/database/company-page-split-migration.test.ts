import path from 'node:path';
import type { MigrationSource } from '@nocobase/db';
import { describeMigration } from '@nocobase/app-testing/server';
import type { Knex } from 'knex';
import { expect } from 'vitest';

const sources: readonly MigrationSource[] = [
  {
    packageName: 'company-page-split-test',
    directory: path.resolve(
      import.meta.dirname,
      '../../database/main/migrations',
    ),
  },
];

type Row = Record<string, unknown>;

const company = async (knex: Knex) =>
  (await knex('companies').where('id', 'main').first()) as Row;

/** A row with only what the table demands, plus `values`. */
async function insert(knex: Knex, table: string, values: Row): Promise<void> {
  const columns = await knex(table).columnInfo();
  const row: Row = {};
  for (const [name, info] of Object.entries(columns)) {
    if (info.nullable || info.defaultValue !== null) continue;
    row[name] = /int|decimal|numeric|real|float/iu.test(info.type)
      ? 0
      : /date|time/iu.test(info.type)
        ? '2026-01-01T00:00:00.000Z'
        : /bool/iu.test(info.type)
          ? false
          : `${name}-${String(values.id)}`;
  }
  await knex(table).insert({ ...row, ...values });
}

const account = (knex: Knex, id: string, number: string) =>
  insert(knex, 'accounts', {
    id,
    code: number,
    name: number,
    account_number: number,
    is_group: false,
    active: true,
  });

const printSettings = async (knex: Knex) => {
  const values = {
    address: '12 Nguyễn Huệ',
    phone: '028 1111 1111',
    email: 'in@example.test',
  };
  if (await knex('print_settings').where('id', 'main').first())
    await knex('print_settings').where('id', 'main').update(values);
  else
    await insert(knex, 'print_settings', {
      id: 'main',
      updated_at: '2026-01-01T00:00:00.000Z',
      ...values,
    });
};

/** An empty company takes the print header's lines, 711, 811 and its cost centre; the advance switch goes off. */
describeMigration('202612111400_company_page_split', {
  sources,
  before: async ({ connection }) => {
    const knex = await connection.client<Knex>();
    await printSettings(knex);
    await account(knex, 'a711', '711');
    await account(knex, 'a811', '811');
    await knex('companies').where('id', 'main').update({
      phone_no: null,
      email: '',
      cost_center: 'cc-main',
      depreciation_cost_center: null,
      disposal_gain_account: null,
      disposal_loss_account: null,
      book_advance_payments_in_separate_party_account: true,
    });
  },
  up: async ({ connection, expectCollection }) => {
    await expectCollection('companies').toHaveField('address');
    const knex = await connection.client<Knex>();
    const row = await company(knex);
    expect(row).toMatchObject({
      address: '12 Nguyễn Huệ',
      phone_no: '028 1111 1111',
      email: 'in@example.test',
      disposal_gain_account: 'a711',
      disposal_loss_account: 'a811',
      depreciation_cost_center: 'cc-main',
    });
    expect(Boolean(row.book_advance_payments_in_separate_party_account)).toBe(
      false,
    );
    // The old table is left as it was.
    expect(
      await knex('print_settings').where('id', 'main').first(),
    ).toMatchObject({ address: '12 Nguyễn Huệ' });
  },
  down: async ({ expectCollection }) => {
    await expectCollection('companies').not.toHaveField('address');
    await expectCollection('companies').toHaveField('phoneNo');
  },
});

/** What somebody chose is never changed. */
describeMigration('202612111400_company_page_split', {
  sources,
  before: async ({ connection }) => {
    const knex = await connection.client<Knex>();
    await printSettings(knex);
    await account(knex, 'a711', '711');
    await account(knex, 'a811', '811');
    await knex('companies').where('id', 'main').update({
      phone_no: '0909 000 000',
      email: 'chu@example.test',
      cost_center: 'cc-main',
      depreciation_cost_center: 'cc-own',
      disposal_gain_account: 'own-gain',
      disposal_loss_account: 'own-loss',
    });
  },
  up: async ({ connection }) => {
    expect(await company(await connection.client<Knex>())).toMatchObject({
      address: '12 Nguyễn Huệ',
      phone_no: '0909 000 000',
      email: 'chu@example.test',
      depreciation_cost_center: 'cc-own',
      disposal_gain_account: 'own-gain',
      disposal_loss_account: 'own-loss',
    });
  },
});
