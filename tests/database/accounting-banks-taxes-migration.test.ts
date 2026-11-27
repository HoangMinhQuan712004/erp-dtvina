import path from 'node:path';
import type { MigrationSource } from '@nocobase/db';
import { describeMigration } from '@nocobase/app-testing/server';
import { expect } from 'vitest';

const sources: readonly MigrationSource[] = [
  {
    packageName: 'accounting-banks-taxes-test',
    directory: path.resolve(
      import.meta.dirname,
      '../../database/main/migrations',
    ),
  },
];

const now = new Date();
const term = (id: string, modeOfPayment: string | null) => ({
  id,
  code: id,
  name: `Điều khoản ${id}`,
  searchText: `||${id}|`,
  createdAt: now,
  updatedAt: now,
  modeOfPayment,
});

const NEW_TABLES = [
  'banks',
  'modeOfPayments',
  'modeOfPaymentAccounts',
  'bankAccounts',
  'salesTaxesAndChargesTemplates',
  'salesTaxesAndCharges',
  'purchaseTaxesAndChargesTemplates',
  'purchaseTaxesAndCharges',
  'itemTaxTemplates',
  'itemTaxTemplateDetails',
  'itemDefaultRows',
  'itemGroupDefaultRows',
  'itemTaxRows',
  'itemGroupTaxRows',
] as const;

// The banks and the taxes (accounting-plan.md, B3b): the new catalogs and line tables, the new item columns, and the move of the
// old free-text `modeOfPayment` of a payment term into a Mode of Payment record. `down` puts the names back and takes it away.
describeMigration('202611271200_accounting_banks_taxes', {
  sources,
  before: async ({ connection }) => {
    for (const row of [
      term('t-cash', 'Tiền mặt'),
      term('t-cash2', 'Tiền mặt'),
      term('t-bank', 'Chuyển khoản'),
      term('t-none', null),
      term('t-blank', '   '),
    ])
      await connection.query.insertInto('paymentTerms').values(row).execute();
  },
  up: async ({ connection, expectCollection }) => {
    for (const table of NEW_TABLES) await expectCollection(table).toExist();
    await expectCollection('banks').toHaveIndex(['name'], { unique: true });
    await expectCollection('modeOfPayments').toHaveIndex(['name'], {
      unique: true,
    });
    await expectCollection('bankAccounts').toHaveIndex(['name', 'bank'], {
      unique: true,
    });
    await expectCollection('bankAccounts').toHaveIndex(['bank']);
    await expectCollection('paymentTerms').toHaveIndex(['modeOfPayment']);
    for (const field of ['isPurchaseItem', 'isSalesItem'])
      await expectCollection('items').toHaveField(field);

    const modes = await connection.query
      .selectFrom('modeOfPayments')
      .select(['id', 'name'])
      .orderBy('name')
      .execute<{ id: string; name: string }>();
    expect(modes.map((row) => row.name)).toEqual(['Chuyển khoản', 'Tiền mặt']);
    const byName = Object.fromEntries(modes.map((row) => [row.name, row.id]));
    const terms = await connection.query
      .selectFrom('paymentTerms')
      .select(['id', 'modeOfPayment'])
      .orderBy('id')
      .execute<{ id: string; modeOfPayment: string | null }>();
    expect(
      Object.fromEntries(terms.map((row) => [row.id, row.modeOfPayment])),
    ).toEqual({
      't-bank': byName['Chuyển khoản'],
      't-blank': null,
      't-cash': byName['Tiền mặt'],
      't-cash2': byName['Tiền mặt'],
      't-none': null,
    });
  },
  down: async ({ connection, expectCollection }) => {
    for (const table of NEW_TABLES) await expectCollection(table).not.toExist();
    for (const field of ['isPurchaseItem', 'isSalesItem'])
      await expectCollection('items').not.toHaveField(field);
    const terms = await connection.query
      .selectFrom('paymentTerms')
      .select(['id', 'modeOfPayment'])
      .orderBy('id')
      .execute<{ id: string; modeOfPayment: string | null }>();
    expect(
      Object.fromEntries(terms.map((row) => [row.id, row.modeOfPayment])),
    ).toEqual({
      't-bank': 'Chuyển khoản',
      't-blank': null,
      't-cash': 'Tiền mặt',
      't-cash2': 'Tiền mặt',
      't-none': null,
    });
  },
});
