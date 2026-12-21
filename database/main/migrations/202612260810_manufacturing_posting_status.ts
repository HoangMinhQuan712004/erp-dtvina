import { defineMigration, type MigrationDefinition } from '@nocobase/db';

/**
 * The three papers of Sản xuất (issue, consumption, finished goods) and the period costing post to the books through the posting path,
 * which writes `postingStatus` on the head (like the delivery note's, 202612260130). The migrations 202612260400 and 202612260600 left it
 * out. Self-contained; `down` is the reverse.
 */
const TABLES = [
  ['manufactureTransfers', 'ix_manufacture_transfers_posting_status'],
  ['manufactureConsumptions', 'ix_manufacture_consumptions_posting_status'],
  ['manufactureEntries', 'ix_manufacture_entries_posting_status'],
  ['productionCostings', 'ix_production_costings_posting_status'],
] as const;

const migration: MigrationDefinition = defineMigration({
  name: '202612260810_manufacturing_posting_status',
  async up({ builder }) {
    for (const [collection, index] of TABLES) {
      await builder.alterCollection(collection, (c) => {
        c.string('postingStatus', { length: 16 }).nullable();
      });
      await builder.alterCollection(collection, (c) => {
        c.index(['postingStatus'], { name: index });
      });
    }
  },
  async down({ builder }) {
    for (const [collection, index] of [...TABLES].reverse()) {
      await builder.alterCollection(collection, (c) => {
        c.dropIndex(index);
      });
      await builder.alterCollection(collection, (c) => {
        c.dropFields('postingStatus');
      });
    }
  },
});

export default migration;
