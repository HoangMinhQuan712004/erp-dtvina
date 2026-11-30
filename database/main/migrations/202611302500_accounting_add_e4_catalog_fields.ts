import { randomUUID } from 'node:crypto';

import { defineMigration, type MigrationDefinition } from '@nocobase/db';

/**
 * add-e4: what ERPNext's warehouse, customer, supplier and tax template rows have and ours lacked (each is the field of that
 * doctype's JSON):
 * - `warehouses` becomes a tree as the item groups did (`202611270900_catalog_trees`): `isGroup` (warehouse.json `is_group`),
 *   `parentWarehouse` (`parent_warehouse`), the nested set `lft` and `rgt`, `oldParent`, the three indexes and the relation the list
 *   sorts the parent through. The one root "Tất cả kho" is made (`validate_one_root`), every warehouse that exists goes below it, and
 *   the tree is numbered as `rebuild_tree` does (the root 1 and 2n + 2, the n records in order of name then id from 2).
 * - `customers`: `accountManager` (a user id), `defaultCurrency` (the billing currency), `defaultBankAccount` (a company bank
 *   account), `website`, `customerDetails`. `suppliers`: `defaultCurrency`, `defaultBankAccount`, `website`, `supplierDetails`.
 * - `salesTaxesAndCharges` and `purchaseTaxesAndCharges` (the rows of the tax templates): `project`.
 * Every new column is null for a row that exists. `defaultBankAccount` is indexed (the list filters on it) and has its relation.
 *
 * `down` drops the columns, their indexes with them, and deletes the root of the warehouses: the shape of a tree built since is lost,
 * the warehouses stay. Self-contained: the fields are written out here, never imported from the declarations.
 */
const migration: MigrationDefinition = defineMigration({
  name: '202611302500_accounting_add_e4_catalog_fields',
  async up({ builder, query }) {
    await builder.alterCollection('warehouses', (c) => {
      c.boolean('isGroup').notNull().defaultTo(false);
      c.string('parentWarehouse', { length: 64 }).nullable();
      c.integer('lft').notNull().defaultTo(0);
      c.integer('rgt').notNull().defaultTo(0);
      c.string('oldParent', { length: 64 }).nullable();
      c.belongsTo('parentWarehouseRecord', 'warehouses', {
        foreignKey: 'parentWarehouse',
        targetKey: 'id',
        constraints: false,
      });
      c.index(['parentWarehouse'], { name: 'ix_warehouses_parent' });
      c.index(['isGroup'], { name: 'ix_warehouses_is_group' });
      c.index(['lft', 'rgt'], { name: 'ix_warehouses_lft_rgt' });
    });
    const rows = await query
      .selectFrom('warehouses')
      .select(['id'])
      .orderBy('name')
      .orderBy('id')
      .execute<{ id: string }>();
    const rootId = randomUUID();
    const now = new Date();
    await query
      .insertInto('warehouses')
      .values({
        id: rootId,
        code: null,
        active: true,
        ownerId: null,
        createdById: null,
        updatedById: null,
        searchText: '||tat ca kho|',
        createdAt: now,
        updatedAt: now,
        name: 'Tất cả kho',
        isGroup: true,
        parentWarehouse: null,
        lft: 1,
        rgt: rows.length * 2 + 2,
        oldParent: null,
      })
      .execute();
    for (const [index, row] of rows.entries())
      await query
        .updateTable('warehouses')
        .set({
          parentWarehouse: rootId,
          oldParent: rootId,
          lft: 2 + index * 2,
          rgt: 3 + index * 2,
        })
        .where('id', '=', row.id)
        .execute();

    await builder.alterCollection('customers', (c) => {
      c.string('accountManager', { length: 64 }).nullable();
      c.string('defaultCurrency', { length: 8 }).nullable();
      c.string('defaultBankAccount', { length: 64 }).nullable();
      c.string('website', { length: 255 }).nullable();
      c.text('customerDetails').nullable();
      c.belongsTo('defaultBankAccountRecord', 'bankAccounts', {
        foreignKey: 'defaultBankAccount',
        targetKey: 'id',
        constraints: false,
      });
      c.index(['defaultBankAccount'], {
        name: 'ix_customers_default_bank_account',
      });
    });
    await builder.alterCollection('suppliers', (c) => {
      c.string('defaultCurrency', { length: 8 }).nullable();
      c.string('defaultBankAccount', { length: 64 }).nullable();
      c.string('website', { length: 255 }).nullable();
      c.text('supplierDetails').nullable();
      c.belongsTo('defaultBankAccountRecord', 'bankAccounts', {
        foreignKey: 'defaultBankAccount',
        targetKey: 'id',
        constraints: false,
      });
      c.index(['defaultBankAccount'], {
        name: 'ix_suppliers_default_bank_account',
      });
    });
    for (const table of ['salesTaxesAndCharges', 'purchaseTaxesAndCharges'])
      await builder.alterCollection(table, (c) => {
        c.string('project', { length: 64 }).nullable();
      });
  },
  async down({ builder, query }) {
    for (const table of ['purchaseTaxesAndCharges', 'salesTaxesAndCharges'])
      await builder.alterCollection(table, (c) => {
        c.dropFields('project');
      });
    await builder.alterCollection('suppliers', (c) => {
      c.dropFields(
        'defaultBankAccountRecord',
        'defaultCurrency',
        'defaultBankAccount',
        'website',
        'supplierDetails',
      );
    });
    await builder.alterCollection('customers', (c) => {
      c.dropFields(
        'defaultBankAccountRecord',
        'accountManager',
        'defaultCurrency',
        'defaultBankAccount',
        'website',
        'customerDetails',
      );
    });
    await query.deleteFrom('warehouses').where('parentWarehouse', 'is', null).execute();
    await builder.alterCollection('warehouses', (c) => {
      c.dropFields(
        'parentWarehouseRecord',
        'parentWarehouse',
        'isGroup',
        'lft',
        'rgt',
        'oldParent',
      );
    });
  },
});

export default migration;
