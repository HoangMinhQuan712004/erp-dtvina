import {
  defineMigration,
  type CollectionDefinitionBuilder,
  type MigrationDefinition,
} from '@nocobase/db';

/**
 * Step B14 of the accounting completion plan, auto repeat (docs/design/accounting-fields/gd2-nhac-no-lap-lai-bao-cao.md, section 4;
 * Frappe `automation/doctype/auto_repeat`).
 *
 * - `autoRepeats` (`auto_repeat`, 19 of its 21 fields; `assignee` and `generate_separate_documents_for_each_assignee` are not made:
 *   they rest on Frappe's assignment, which erp2 does not have). The status is `repeatStatus` (a catalog has no status column of its
 *   own); `name` is optional and filled from the code, as ERPNext's `AUT-AR-{#####}`.
 * - `autoRepeatDays` (`auto_repeat_day`): the week days of a weekly repeat.
 * - `autoRepeatRuns`: one row for each (auto repeat, schedule date) the job has taken, the key that keeps two processes, or a second
 *   run of the same day, from making a second document (unique `autoRepeat` + `scheduleDate`). `documentId` is the document it made.
 * - `journalEntries.autoRepeat` and `paymentEntries.autoRepeat`: the cell of the repeated document that names its auto repeat (the
 *   `auto_repeat` field ERPNext adds to a doctype that allows repeating; only these two do).
 *
 * Nothing has a foreign key (the framework's convention). Self-contained. `down` drops what `up` made.
 */

const catalogColumns = (c: CollectionDefinitionBuilder): void => {
  c.string('id', { length: 64 }).notNull();
  c.string('code', { length: 100 }).nullable();
  c.boolean('active').notNull().defaultTo(true);
  c.string('ownerId', { length: 64 }).nullable();
  c.string('createdById', { length: 64 }).nullable();
  c.string('updatedById', { length: 64 }).nullable();
  c.text('searchText').nullable();
  c.datetime('createdAt').notNull();
  c.datetime('updatedAt').notNull();
  c.string('name', { length: 255 }).nullable();
};

const migration: MigrationDefinition = defineMigration({
  name: '202611292000_accounting_auto_repeat',
  async up({ builder }) {
    await builder.createCollection('autoRepeatDays', (c) => {
      c.string('id', { length: 64 }).notNull();
      c.string('documentId', { length: 64 }).notNull();
      c.integer('sort').nullable();
      c.string('day', { length: 16 }).notNull();
      c.primary('id', { name: 'pk_auto_repeat_days' });
      c.index(['documentId'], { name: 'ix_auto_repeat_days_document' });
    });
    await builder.createCollection('autoRepeats', (c) => {
      catalogColumns(c);
      c.string('referenceDoctype', { length: 32 }).notNull();
      c.string('referenceDocument', { length: 64 }).notNull();
      c.date('startDate').notNull();
      c.date('endDate').nullable();
      c.boolean('disabled').notNull().defaultTo(false);
      c.string('frequency', { length: 16 }).notNull();
      c.integer('repeatOnDay').nullable();
      c.date('nextScheduleDate').nullable();
      c.boolean('notifyByEmail').notNull().defaultTo(false);
      c.text('recipients').nullable();
      c.string('template', { length: 140 }).nullable();
      c.string('subject', { length: 255 }).nullable();
      c.text('message').nullable();
      c.string('printFormat', { length: 140 }).nullable();
      c.string('repeatStatus', { length: 16 }).notNull().defaultTo('active');
      c.boolean('repeatOnLastDay').notNull().defaultTo(false);
      c.boolean('submitOnCreation').notNull().defaultTo(false);
      c.boolean('attachPrint').notNull().defaultTo(true);
      c.text('lastError').nullable();
      c.hasMany('repeatOnDays', 'autoRepeatDays', {
        foreignKey: 'documentId',
        sourceKey: 'id',
        constraints: false,
      });
      c.primary('id', { name: 'pk_auto_repeats' });
      c.index(['createdAt', 'id'], { name: 'ix_auto_repeats_created' });
      c.unique(['code'], { name: 'uq_auto_repeats_code' });
      c.index(['referenceDoctype', 'referenceDocument'], {
        name: 'ix_auto_repeats_reference',
      });
      c.index(['repeatStatus', 'nextScheduleDate'], {
        name: 'ix_auto_repeats_due',
      });
    });
    await builder.createCollection('autoRepeatRuns', (c) => {
      c.string('id', { length: 64 }).notNull();
      c.string('autoRepeat', { length: 64 }).notNull();
      c.date('scheduleDate').notNull();
      // claimed (taken, the document not made yet), created, failed.
      c.string('runStatus', { length: 16 }).notNull().defaultTo('claimed');
      c.string('documentId', { length: 64 }).nullable();
      c.text('error').nullable();
      c.datetime('claimedAt').notNull();
      c.datetime('createdAt').notNull();
      c.primary('id', { name: 'pk_auto_repeat_runs' });
      c.unique(['autoRepeat', 'scheduleDate'], {
        name: 'uq_auto_repeat_runs_date',
      });
    });
    await builder.alterCollection('journalEntries', (c) => {
      c.string('autoRepeat', { length: 64 }).nullable();
    });
    await builder.alterCollection('paymentEntries', (c) => {
      c.string('autoRepeat', { length: 64 }).nullable();
    });
  },
  async down({ builder }) {
    await builder.alterCollection('paymentEntries', (c) => {
      c.dropFields('autoRepeat');
    });
    await builder.alterCollection('journalEntries', (c) => {
      c.dropFields('autoRepeat');
    });
    await builder.dropCollection('autoRepeatRuns');
    await builder.dropCollection('autoRepeats');
    await builder.dropCollection('autoRepeatDays');
  },
});

export default migration;
