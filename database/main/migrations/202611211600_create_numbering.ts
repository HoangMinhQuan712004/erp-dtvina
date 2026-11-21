import { defineMigration, type MigrationDefinition } from '@nocobase/db';

/**
 * Document numbering (docs/design/numbering.md; build-plan.md, phase 7): the patterns of each type, one counter per
 * pattern, period and unit, and per-type settings. The registry of documents gets the last guard, a unique
 * (type, number); numbers were never issued before this, so existing rows hold null and need no check.
 */
const migration: MigrationDefinition = defineMigration({
  name: '202611211600_create_numbering',
  async up({ builder }) {
    await builder.createCollection('numberingSeries', (c) => {
      c.string('id', { length: 64 }).notNull();
      c.string('type', { length: 48 }).notNull();
      c.string('pattern', { length: 100 }).notNull();
      // `[{ field, op: eq | ne | in, value }]`, all must hold; null on the default pattern.
      c.json('conditions').nullable();
      c.integer('sortOrder').notNull().defaultTo(0);
      // never, year, month or day.
      c.string('reset', { length: 8 }).notNull().defaultTo('never');
      c.boolean('active').notNull().defaultTo(true);
      // The pattern without conditions, always last; it cannot be removed, stopped or given conditions.
      c.boolean('isDefault').notNull().defaultTo(false);
      // Set with the first number; a used pattern is never deleted and its text and reset never change.
      c.boolean('used').notNull().defaultTo(false);
      c.datetime('createdAt').notNull();
      c.datetime('updatedAt').notNull();
      c.primary('id', { name: 'pk_numbering_series' });
      c.index(['type', 'sortOrder'], { name: 'ix_numbering_series_type' });
    });
    await builder.createCollection('numberingCounters', (c) => {
      c.string('seriesId', { length: 64 }).notNull();
      // '' when the pattern never resets.
      c.string('periodKey', { length: 16 }).notNull().defaultTo('');
      // '' when the pattern has no {DV}.
      c.string('unitKey', { length: 64 }).notNull().defaultTo('');
      c.integer('lastValue').notNull().defaultTo(0);
      c.datetime('updatedAt').nullable();
      c.primary(['seriesId', 'periodKey', 'unitKey'], {
        name: 'pk_numbering_counters',
      });
    });
    await builder.createCollection('numberingSettings', (c) => {
      c.string('type', { length: 48 }).notNull();
      // Typing a number by hand; null follows the default (documents off, catalogs on).
      c.boolean('manualNumber').nullable();
      // A number was ever typed by hand, so a generated one checks it is free before it is used.
      c.boolean('manualUsed').notNull().defaultTo(false);
      c.datetime('updatedAt').nullable();
      c.primary('type', { name: 'pk_numbering_settings' });
    });
    await builder.alterCollection('docRegistry', (c) => {
      c.dropIndex('ix_doc_registry_number');
      c.unique(['type', 'number'], { name: 'uq_doc_registry_number' });
    });
  },
  async down({ builder }) {
    // The plain index back where 202611211300 put it: before `ix_doc_registry_number_any`, so that one is made again
    // after it.
    await builder.alterCollection('docRegistry', (c) => {
      c.dropConstraint('uq_doc_registry_number');
      c.dropIndex('ix_doc_registry_number_any');
    });
    await builder.alterCollection('docRegistry', (c) => {
      c.index(['type', 'number'], { name: 'ix_doc_registry_number' });
      c.index(['number'], { name: 'ix_doc_registry_number_any' });
    });
    await builder.dropCollection('numberingSettings');
    await builder.dropCollection('numberingCounters');
    await builder.dropCollection('numberingSeries');
  },
});
export default migration;
