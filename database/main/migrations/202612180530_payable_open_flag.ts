import { defineMigration, type MigrationDefinition } from '@nocobase/db';
import type { Knex } from 'knex';

/**
 * `payableOpenItems.isOpen`: a column of its own, so the planner knows how few vouchers are open and reads the ledger by
 * voucher instead of scanning it (with the expression of 202612180520 it guessed one in three: 200 ms instead of 60 ms on
 * 95,000 ledger rows).
 */
const migration: MigrationDefinition = defineMigration({
  name: '202612180530_payable_open_flag',
  async up({ builder, connection }) {
    await builder.alterCollection('payableOpenItems', (c) => {
      c.boolean('isOpen').notNull().defaultTo(true);
    });
    const knex = await connection.client<Knex>();
    await knex.raw(
      'UPDATE payable_open_items SET is_open = (ABS(doc) > 0.004 OR ABS(base) > 0.004)',
    );
    await knex.raw('DROP INDEX IF EXISTS ix_payable_open_items_open');
    await knex.raw(
      'CREATE INDEX IF NOT EXISTS ix_payable_open_items_party ON payable_open_items (party) WHERE is_open = true',
    );
  },
  async down({ builder, connection }) {
    const knex = await connection.client<Knex>();
    await knex.raw('DROP INDEX IF EXISTS ix_payable_open_items_party');
    await builder.alterCollection('payableOpenItems', (c) => {
      c.dropFields('isOpen');
    });
    await knex.raw(
      'CREATE INDEX IF NOT EXISTS ix_payable_open_items_open ON payable_open_items (party) WHERE ABS(doc) > 0.004 OR ABS(base) > 0.004',
    );
  },
});

export default migration;
