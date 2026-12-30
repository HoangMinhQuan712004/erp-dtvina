import { defineMigration, type MigrationDefinition } from '@nocobase/db';

/**
 * What DT Vina keeps of a customer beside the core's record: short name, grade and standing. One row a customer, `id` is the
 * customer's. No foreign key. `down` drops exactly what `up` made.
 */
const migration: MigrationDefinition = defineMigration({
  name: '202612311100_dtv_customer_profiles',
  async up({ builder }) {
    await builder.createCollection('dtvCustomerProfiles', (c) => {
      c.string('id', { length: 64 }).notNull();
      c.string('shortName', { length: 100 }).nullable();
      c.integer('grade').nullable();
      c.string('standing', { length: 16 }).nullable();
      c.string('updatedById', { length: 64 }).nullable();
      c.datetime('createdAt').notNull();
      c.datetime('updatedAt').notNull();
      c.primary('id', { name: 'pk_dtv_customer_profiles' });
    });
  },
  async down({ builder }) {
    await builder.dropCollection('dtvCustomerProfiles');
  },
});

export default migration;
