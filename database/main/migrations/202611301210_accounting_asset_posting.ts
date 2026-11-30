import { defineMigration, type MigrationDefinition } from '@nocobase/db';
import type { Knex } from 'knex';

/**
 * B20-3: `assets.postingStatus` (string(16), nullable), the column every posting document keeps. A card bought with a purchase invoice
 * that booked capital work in progress posts the move to the fixed-asset account (asset.py:1060 `make_gl_entries`). New file: the
 * migration of the invoice columns (`202611301200`) is applied on the development database.
 */
const migration: MigrationDefinition = defineMigration({
  name: '202611301210_accounting_asset_posting',
  async up({ builder, connection }) {
    await builder.alterCollection('assets', (c) => {
      c.string('postingStatus', { length: 16 }).nullable();
    });
    const knex = await connection.client<Knex>();
    await knex.raw(
      'CREATE INDEX IF NOT EXISTS ix_assets_posting_status ON assets (posting_status)',
    );
  },
  async down({ builder, connection }) {
    const knex = await connection.client<Knex>();
    await knex.raw('DROP INDEX IF EXISTS ix_assets_posting_status');
    await builder.alterCollection('assets', (c) => {
      c.dropFields('postingStatus');
    });
  },
});

export default migration;
