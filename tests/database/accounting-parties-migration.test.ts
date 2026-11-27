import path from 'node:path';
import type { MigrationSource } from '@nocobase/db';
import { describeMigration } from '@nocobase/app-testing/server';
import { expect } from 'vitest';

const sources: readonly MigrationSource[] = [
  {
    packageName: 'accounting-parties-test',
    directory: path.resolve(
      import.meta.dirname,
      '../../database/main/migrations',
    ),
  },
];

const now = new Date();
const customer = (
  id: string,
  extra: { creditLimit?: number | null; creditDays?: number | null },
) => ({
  id,
  code: id,
  name: `Khách ${id}`,
  searchText: `||${id}|`,
  customerType: 'company',
  createdAt: now,
  updatedAt: now,
  ...extra,
});

const NEW_TABLES = [
  'paymentTerms',
  'paymentTermsTemplates',
  'paymentTermsTemplateDetails',
  'supplierGroups',
  'suppliers',
  'customerAccounts',
  'customerCreditLimits',
  'customerGroupAccounts',
  'customerGroupCreditLimits',
  'supplierAccounts',
  'supplierGroupAccounts',
] as const;

// The parties and payment terms (accounting-plan.md, B3a): the new catalogs and line tables, the new columns, and the move of
// the old `creditLimit` and `creditDays` of a customer into a credit limit row and a payment terms template "Công nợ N ngày".
// `down` moves them back and takes everything away.
describeMigration('202611271100_accounting_parties', {
  sources,
  before: async ({ connection }) => {
    for (const row of [
      customer('c-both', { creditLimit: 5000000, creditDays: 30 }),
      customer('c-days', { creditLimit: null, creditDays: 30 }),
      customer('c-limit', { creditLimit: 250, creditDays: null }),
      customer('c-none', { creditLimit: null, creditDays: null }),
      customer('c-seven', { creditLimit: null, creditDays: 7 }),
    ])
      await connection.query.insertInto('customers').values(row).execute();
  },
  up: async ({ connection, expectCollection }) => {
    for (const table of NEW_TABLES) await expectCollection(table).toExist();
    await expectCollection('paymentTermsTemplates').toHaveIndex(['name'], {
      unique: true,
    });
    await expectCollection('paymentTerms').toHaveIndex(['name'], {
      unique: true,
    });
    await expectCollection('suppliers').toHaveIndex(['supplierGroup']);
    await expectCollection('suppliers').toHaveIndex(['paymentTerms']);
    await expectCollection('customers').toHaveIndex(['paymentTerms']);
    for (const field of ['paymentTerms', 'releaseDate', 'isFrozen'])
      await expectCollection('customers').toHaveField(field);
    for (const field of ['creditLimit', 'creditDays'])
      await expectCollection('customers').not.toHaveField(field);
    for (const field of ['buying', 'selling'])
      await expectCollection('priceLists').toHaveField(field);
    await expectCollection('companies').toHaveField('defaultExpenseAccount');

    // A supplier group tree starts with its root.
    const roots = await connection.query
      .selectFrom('supplierGroups')
      .select(['name', 'lft', 'rgt', 'isGroup'])
      .execute<Record<string, unknown>>();
    expect(roots).toHaveLength(1);
    expect(roots[0]).toMatchObject({
      name: 'Tất cả nhóm nhà cung cấp',
      lft: 1,
      rgt: 2,
    });

    // The limit became one credit limit row.
    const limits = await connection.query
      .selectFrom('customerCreditLimits')
      .select(['documentId', 'creditLimit'])
      .orderBy('documentId')
      .execute<{ documentId: string; creditLimit: string | number }>();
    expect(
      limits.map((row) => [row.documentId, Number(row.creditLimit)]),
    ).toEqual([
      ['c-both', 5000000],
      ['c-limit', 250],
    ]);

    // The days became a template with one 100 % row, one template for each number of days.
    const templates = await connection.query
      .selectFrom('paymentTermsTemplates')
      .select(['id', 'name'])
      .orderBy('name')
      .execute<{ id: string; name: string }>();
    expect(templates.map((row) => row.name)).toEqual([
      'Công nợ 30 ngày',
      'Công nợ 7 ngày',
    ]);
    const thirty = templates[0]!.id;
    const customers = await connection.query
      .selectFrom('customers')
      .select(['id', 'paymentTerms'])
      .orderBy('id')
      .execute<{ id: string; paymentTerms: string | null }>();
    expect(
      Object.fromEntries(customers.map((row) => [row.id, row.paymentTerms])),
    ).toEqual({
      'c-both': thirty,
      'c-days': thirty,
      'c-limit': null,
      'c-none': null,
      'c-seven': templates[1]!.id,
    });
    const rows = await connection.query
      .selectFrom('paymentTermsTemplateDetails')
      .select(['documentId', 'invoicePortion', 'dueDateBasedOn', 'creditDays'])
      .where('documentId', '=', thirty)
      .execute<Record<string, unknown>>();
    expect(rows).toHaveLength(1);
    expect(Number(rows[0]!.invoicePortion)).toBe(100);
    expect(rows[0]).toMatchObject({
      dueDateBasedOn: 'daysAfterInvoiceDate',
      creditDays: 30,
    });
  },
  down: async ({ connection, expectCollection }) => {
    for (const table of NEW_TABLES) await expectCollection(table).not.toExist();
    for (const field of ['paymentTerms', 'releaseDate', 'isFrozen'])
      await expectCollection('customers').not.toHaveField(field);
    for (const field of ['buying', 'selling'])
      await expectCollection('priceLists').not.toHaveField(field);
    await expectCollection('companies').not.toHaveField(
      'defaultExpenseAccount',
    );
    // The limits and the days are back on the customers, as they were.
    const rows = await connection.query
      .selectFrom('customers')
      .select(['id', 'creditLimit', 'creditDays'])
      .orderBy('id')
      .execute<{
        id: string;
        creditLimit: string | number | null;
        creditDays: number | null;
      }>();
    expect(
      Object.fromEntries(
        rows.map((row) => [
          row.id,
          [
            row.creditLimit === null ? null : Number(row.creditLimit),
            row.creditDays,
          ],
        ]),
      ),
    ).toEqual({
      'c-both': [5000000, 30],
      'c-days': [null, 30],
      'c-limit': [250, null],
      'c-none': [null, null],
      'c-seven': [null, 7],
    });
  },
});
