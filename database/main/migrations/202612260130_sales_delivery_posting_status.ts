import { defineMigration, type MigrationDefinition } from '@nocobase/db';

/**
 * The delivery note posts to the books when the company keeps stock by `perpetual` (Nợ 632 / Có 155, 156): the posting path writes
 * `postingStatus` on the head, like the purchase receipt's. The migration 202612260100 left it out. Self-contained; `down` is the reverse.
 */
const INDEX = 'ix_delivery_notes_posting_status';

const migration: MigrationDefinition = defineMigration({
  name: '202612260130_sales_delivery_posting_status',
  async up({ builder }) {
    await builder.alterCollection('deliveryNotes', (c) => {
      c.string('postingStatus', { length: 16 }).nullable();
    });
    await builder.alterCollection('deliveryNotes', (c) => {
      c.index(['postingStatus'], { name: INDEX });
    });
  },
  async down({ builder }) {
    await builder.alterCollection('deliveryNotes', (c) => {
      c.dropIndex(INDEX);
    });
    await builder.alterCollection('deliveryNotes', (c) => {
      c.dropFields('postingStatus');
    });
  },
});

export default migration;
