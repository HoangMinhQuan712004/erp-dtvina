import { defineMigration } from '@nocobase/db';

/**
 * "Báo giá lại" (server/sales/requote.ts): a new quotation names the one it replaces; the old one is marked once the new
 * one is confirmed, and leaves the open list.
 */
export default defineMigration({
  name: '202612302200_quotation_requote',
  async up({ builder }) {
    await builder.alterCollection('quotations', (c) => {
      c.string('supersedes', { length: 64 }).nullable();
      c.string('supersedesNumber', { length: 140 }).nullable();
      c.boolean('isSuperseded').notNull().defaultTo(false);
      c.string('supersededBy', { length: 64 }).nullable();
      c.string('supersededByNumber', { length: 140 }).nullable();
      c.index(['supersedes'], { name: 'ix_quotations_supersedes' });
    });
  },
  async down({ builder }) {
    await builder.alterCollection('quotations', (c) => {
      c.dropIndex('ix_quotations_supersedes');
    });
    // A second step: SQLite rebuilds the table to drop fields, and the index must be gone before that.
    await builder.alterCollection('quotations', (c) => {
      c.dropField('supersededByNumber');
      c.dropField('supersededBy');
      c.dropField('isSuperseded');
      c.dropField('supersedesNumber');
      c.dropField('supersedes');
    });
  },
});
