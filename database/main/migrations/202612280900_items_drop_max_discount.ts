import { defineMigration, type MigrationDefinition } from '@nocobase/db';

/**
 * The owner dropped an item's "Chiết khấu tối đa" on 2026-12-21: the box goes from the item form and an invoice line no longer
 * checks its discount against it. `up` drops the column `202611251200_catalog_extra_fields` added; `down` adds it back empty,
 * as it was written there (percent, 0 to 100, two decimals, nullable). The values it held are not restored.
 *
 * Self-contained: the field is written out here, never imported from the type declarations.
 */
const migration: MigrationDefinition = defineMigration({
  name: '202612280900_items_drop_max_discount',
  async up({ builder }) {
    await builder.alterCollection('items', (c) => {
      c.dropFields('maxDiscount');
    });
  },
  async down({ builder }) {
    await builder.alterCollection('items', (c) => {
      c.decimal('maxDiscount', { precision: 5, scale: 2 }).nullable();
    });
  },
});

export default migration;
