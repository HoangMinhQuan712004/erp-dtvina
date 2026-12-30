import { defineMigration, type MigrationDefinition } from '@nocobase/db';

/**
 * Lịch làm việc of DT Vina: one row for each visit, call or other work with a customer. `status` goes from `planned` to `done`
 * (with a `result`) or to `cancelled`. No foreign keys. `down` drops exactly what `up` made.
 */
const migration: MigrationDefinition = defineMigration({
  name: '202612311101_dtv_activities',
  async up({ builder }) {
    await builder.createCollection('dtvActivities', (c) => {
      c.string('id', { length: 64 }).notNull();
      c.string('customerId', { length: 64 }).notNull();
      c.string('salesUserId', { length: 64 }).notNull();
      c.string('kind', { length: 32 }).notNull();
      c.date('day').notNull();
      // The company's clock, `HH:MM`.
      c.string('time', { length: 5 }).notNull();
      c.string('place', { length: 255 }).nullable();
      c.text('content').notNull();
      c.string('status', { length: 16 }).notNull().defaultTo('planned');
      c.text('result').nullable();
      c.string('createdById', { length: 64 }).nullable();
      c.string('updatedById', { length: 64 }).nullable();
      c.datetime('createdAt').notNull();
      c.datetime('updatedAt').notNull();
      c.primary('id', { name: 'pk_dtv_activities' });
      c.index(['day', 'time'], { name: 'ix_dtv_activities_day' });
      c.index(['customerId', 'day'], { name: 'ix_dtv_activities_customer' });
      c.index(['salesUserId', 'day'], { name: 'ix_dtv_activities_person' });
    });
  },
  async down({ builder }) {
    await builder.dropCollection('dtvActivities');
  },
});

export default migration;
