import path from 'node:path';
import type { MigrationSource } from '@nocobase/db';
import { describeMigration } from '@nocobase/app-testing/server';
import { expect } from 'vitest';

const sources: readonly MigrationSource[] = [
  {
    packageName: 'accounting-add-e4-test',
    directory: path.resolve(
      import.meta.dirname,
      '../../database/main/migrations',
    ),
  },
];

const now = new Date();
const row = (id: string) => ({
  id,
  code: id,
  name: id,
  createdAt: now,
  updatedAt: now,
});

// add-e4: the warehouses become a tree with one root and the ones that exist go below it; a customer and a supplier get the
// billing currency, the company bank account, the website and the notes; the tax template rows get the project.
describeMigration('202611302500_accounting_add_e4_catalog_fields', {
  sources,
  before: async ({ connection }) => {
    for (const id of ['e4-b', 'e4-a'])
      await connection.query.insertInto('warehouses').values(row(id)).execute();
    await connection.query
      .insertInto('customers')
      .values({ ...row('e4-customer'), customerType: 'company' })
      .execute();
    await connection.query
      .insertInto('suppliers')
      .values({ ...row('e4-supplier'), supplierType: 'company' })
      .execute();
  },
  up: async ({ connection, expectCollection }) => {
    for (const field of ['parentWarehouse', 'oldParent'])
      await expectCollection('warehouses').toHaveField(field, {
        nullable: true,
      });
    for (const field of ['isGroup', 'lft', 'rgt'])
      await expectCollection('warehouses').toHaveField(field);
    const warehouses = await connection.query
      .selectFrom('warehouses')
      .select(['id', 'name', 'isGroup', 'parentWarehouse', 'lft', 'rgt'])
      .orderBy('lft')
      .execute<Record<string, unknown>>();
    const [root, first, second] = warehouses;
    expect(warehouses).toHaveLength(3);
    expect(root).toMatchObject({
      name: 'Tất cả kho',
      parentWarehouse: null,
      lft: 1,
      rgt: 6,
    });
    expect(root?.isGroup).toBeTruthy();
    // In order of name: e4-a then e4-b, below the root, and neither is a group.
    expect(first).toMatchObject({
      id: 'e4-a',
      parentWarehouse: root?.id,
      lft: 2,
      rgt: 3,
    });
    expect(second).toMatchObject({
      id: 'e4-b',
      parentWarehouse: root?.id,
      lft: 4,
      rgt: 5,
    });
    expect(first?.isGroup).toBeFalsy();
    for (const field of [
      'accountManager',
      'defaultCurrency',
      'defaultBankAccount',
      'website',
      'customerDetails',
    ])
      await expectCollection('customers').toHaveField(field, { nullable: true });
    for (const field of [
      'defaultCurrency',
      'defaultBankAccount',
      'website',
      'supplierDetails',
    ])
      await expectCollection('suppliers').toHaveField(field, { nullable: true });
    for (const table of ['salesTaxesAndCharges', 'purchaseTaxesAndCharges'])
      await expectCollection(table).toHaveField('project', { nullable: true });
    const customer = await connection.query
      .selectFrom('customers')
      .select(['defaultCurrency', 'defaultBankAccount', 'website'])
      .where('id', '=', 'e4-customer')
      .executeTakeFirst<Record<string, unknown>>();
    expect(customer).toEqual({
      defaultCurrency: null,
      defaultBankAccount: null,
      website: null,
    });
  },
  down: async ({ connection, expectCollection }) => {
    for (const field of ['isGroup', 'parentWarehouse', 'lft', 'rgt', 'oldParent'])
      await expectCollection('warehouses').not.toHaveField(field);
    for (const field of [
      'accountManager',
      'defaultCurrency',
      'defaultBankAccount',
      'website',
      'customerDetails',
    ])
      await expectCollection('customers').not.toHaveField(field);
    for (const field of [
      'defaultCurrency',
      'defaultBankAccount',
      'website',
      'supplierDetails',
    ])
      await expectCollection('suppliers').not.toHaveField(field);
    for (const table of ['salesTaxesAndCharges', 'purchaseTaxesAndCharges'])
      await expectCollection(table).not.toHaveField('project');
    // The root is gone; the warehouses that existed stay.
    const left = await connection.query
      .selectFrom('warehouses')
      .select(['id'])
      .execute<{ id: string }>();
    expect(left.map((item) => item.id).sort()).toEqual(['e4-a', 'e4-b']);
  },
});
