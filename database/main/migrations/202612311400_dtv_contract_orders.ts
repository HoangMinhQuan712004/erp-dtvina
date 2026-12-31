import { defineMigration, type MigrationDefinition } from '@nocobase/db';

/**
 * DT Vina (`.agents/rules/project.md`): which contract a sales order belongs to, once somebody says so. `id` is the order. Without a
 * row an order belongs to the contract of its quotation (`server/project/dtvina/contract/orders.ts`), so the orders of before need
 * none; a row with no contract says that it belongs to none. No foreign keys. `down` drops exactly what `up` made.
 */
const migration: MigrationDefinition = defineMigration({
  name: '202612311400_dtv_contract_orders',
  async up({ builder }) {
    await builder.createCollection('dtvContractOrders', (c) => {
      c.string('id', { length: 64 }).notNull();
      c.string('contractId', { length: 64 }).nullable();
      c.string('updatedById', { length: 64 }).nullable();
      c.datetime('updatedAt').notNull();
      c.primary('id', { name: 'pk_dtv_contract_orders' });
      c.index(['contractId'], { name: 'ix_dtv_contract_orders_contract' });
    });
  },
  async down({ builder }) {
    await builder.dropCollection('dtvContractOrders');
  },
});

export default migration;
