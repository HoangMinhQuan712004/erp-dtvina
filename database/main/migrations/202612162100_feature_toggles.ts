import { defineMigration, type MigrationDefinition } from '@nocobase/db';

/**
 * Switching parts of the application off (docs/design/tat-phan-he.md). One row (`id = 'main'`): the keys the administrator
 * switched off, as a JSON array, and the version two editors are checked against. No row means nothing is off.
 */
const migration: MigrationDefinition = defineMigration({
  name: '202612162100_feature_toggles',
  async up({ builder }) {
    await builder.createCollection('featureToggles', (c) => {
      c.string('id', { length: 16 }).notNull();
      c.text('disabled').notNull();
      c.integer('version').notNull();
      // How many stock vouchers had posted when the toggles switched Kế toán off: what was posted meanwhile is counted from it.
      c.integer('stockVouchersAtOff').nullable();
      c.datetimeTz('updatedAt').notNull();
      c.string('updatedById', { length: 64 }).nullable();
      c.primary('id', { name: 'pk_feature_toggles' });
    });
  },
  async down({ builder }) {
    await builder.dropCollection('featureToggles');
  },
});

export default migration;
