import { defineMigration, type MigrationDefinition } from '@nocobase/db';

/**
 * DT Vina (`.agents/rules/project.md`): the goods receipt slip a stock entry was written for, the other end of
 * `dtvGoodsReceipts.hiddenId`. The scope of what a person sees may name a column of the record only, not a relation, so the
 * lists of stock entries leave those of the slips out by this one. No type declares it, so no person writes it.
 */
const migration: MigrationDefinition = defineMigration({
  name: '202612310910_dtv_stock_entry_slip',
  async up({ builder }) {
    await builder.alterCollection('stockEntries', (c) => {
      c.string('dtvSlipId', { length: 64 }).nullable();
    });
  },
  async down({ builder }) {
    await builder.alterCollection('stockEntries', (c) => {
      c.dropFields('dtvSlipId');
    });
  },
});

export default migration;
