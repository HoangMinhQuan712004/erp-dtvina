import { defineMigration, type MigrationDefinition } from '@nocobase/db';

/**
 * A card of a company that keeps no books here may name its machine itself, with no item behind it (owner, 2026-12-22), so the
 * item of a card is no longer a required column. With Kế toán on the rule of the card still asks for it
 * (`server/accounting/asset-rules.ts`). `down` gives a card without an item an empty one, as the column then demands a value.
 */
const migration: MigrationDefinition = defineMigration({
  name: '202612290300_assets_item_optional',
  async up({ builder }) {
    await builder.alterCollection('assets', (c) => {
      c.alterField('itemCode', { type: 'string', length: 64, nullable: true });
    });
  },
  async down({ builder, query }) {
    await query
      .updateTable('assets')
      .set({ itemCode: '' })
      .where('itemCode', 'is', null)
      .execute();
    await builder.alterCollection('assets', (c) => {
      c.alterField('itemCode', { type: 'string', length: 64, nullable: false });
    });
  },
});
export default migration;
