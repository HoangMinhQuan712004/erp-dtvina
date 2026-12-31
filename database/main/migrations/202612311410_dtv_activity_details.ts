import { defineMigration, type MigrationDefinition } from '@nocobase/db';

/**
 * Lịch làm việc of DT Vina, as the demo keeps it: a number a person can say (`runNo`, read as `LH-0001`), how long the work takes,
 * what comes next and when, the papers it is about, and its files (`dtvActivityFiles`: the files themselves are those of the
 * customer, `recordAttachments`). The work kept before gets its numbers in the order of its days. No foreign keys. `down` drops
 * exactly what `up` made.
 */
const ACTIVITIES = 'dtvActivities';
const UNIQUE = 'uq_dtv_activities_run_no';
const FIELDS = [
  'runNo',
  'minutes',
  'nextStep',
  'nextDay',
  'quotationId',
  'salesOrderId',
  'contractId',
] as const;

const migration: MigrationDefinition = defineMigration({
  name: '202612311410_dtv_activity_details',
  async up({ builder, query }) {
    await builder.alterCollection(ACTIVITIES, (c) => {
      c.integer('runNo').nullable();
      c.integer('minutes').nullable();
      c.text('nextStep').nullable();
      c.date('nextDay').nullable();
      c.string('quotationId', { length: 64 }).nullable();
      c.string('salesOrderId', { length: 64 }).nullable();
      c.string('contractId', { length: 64 }).nullable();
    });
    const held = await query
      .selectFrom(ACTIVITIES)
      .select(['id'])
      .orderBy('day')
      .orderBy('time')
      .orderBy('id')
      .execute<{ id: string }>();
    for (const [at, { id }] of held.entries())
      await query
        .updateTable(ACTIVITIES)
        .set({ runNo: at + 1 })
        .where('id', '=', id)
        .execute();
    await builder.alterCollection(ACTIVITIES, (c) => {
      c.unique(['runNo'], { name: UNIQUE });
    });
    await builder.createCollection('dtvActivityFiles', (c) => {
      // The file.
      c.string('id', { length: 64 }).notNull();
      c.string('activityId', { length: 64 }).notNull();
      c.primary('id', { name: 'pk_dtv_activity_files' });
      c.index(['activityId'], { name: 'ix_dtv_activity_files_activity' });
    });
  },
  async down({ builder }) {
    await builder.dropCollection('dtvActivityFiles');
    // On its own: on SQLite a change that also drops columns rebuilds the table first.
    await builder.alterCollection(ACTIVITIES, (c) => {
      c.dropConstraint(UNIQUE);
    });
    await builder.alterCollection(ACTIVITIES, (c) => {
      c.dropFields(...FIELDS);
    });
  },
});

export default migration;
