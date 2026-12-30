import { defineMigration, type MigrationDefinition } from '@nocobase/db';

/** What DT Vina keeps of a product beside the core's item (`server/project/dtvina/item-specs/`). `id` is the item's. */
const migration: MigrationDefinition = defineMigration({
  name: '202612311000_dtv_item_specs',
  async up({ builder }) {
    await builder.createCollection('dtvItemSpecs', (c) => {
      c.string('id', { length: 64 }).notNull();
      for (const field of [
        'drawing',
        'revision',
        'material',
        'tolerance',
        'roughness',
        'hardness',
        'surface',
      ])
        c.string(field, { length: 140 }).nullable();
      // Kilograms of one piece.
      c.decimal('measure', { precision: 21, scale: 9 }).nullable();
      c.string('updatedById', { length: 64 }).nullable();
      c.datetime('updatedAt').notNull();
      c.primary('id', { name: 'pk_dtv_item_specs' });
    });
  },
  async down({ builder }) {
    await builder.dropCollection('dtvItemSpecs');
  },
});

export default migration;
