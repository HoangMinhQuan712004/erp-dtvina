import { defineMigration, type MigrationDefinition } from '@nocobase/db';

/**
 * Cờ "Bên liên quan" của khách hàng và nhà cung cấp: Thuyết minh BCTC (B09, TT133 V.9 và V.2) tách các khoản phải thu, phải trả với bên liên quan.
 * Self-contained; `down` bỏ đúng cột và chỉ mục này.
 */
const migration: MigrationDefinition = defineMigration({
  name: '202612101200_related_party',
  async up({ builder }) {
    await builder.alterCollection('customers', (c) => {
      c.boolean('relatedParty').notNull().defaultTo(false);
      c.index(['relatedParty'], { name: 'ix_customers_related_party' });
    });
    await builder.alterCollection('suppliers', (c) => {
      c.boolean('relatedParty').notNull().defaultTo(false);
      c.index(['relatedParty'], { name: 'ix_suppliers_related_party' });
    });
  },
  async down({ builder }) {
    await builder.alterCollection('customers', (c) => {
      c.dropIndex('ix_customers_related_party');
      c.dropFields('relatedParty');
    });
    await builder.alterCollection('suppliers', (c) => {
      c.dropIndex('ix_suppliers_related_party');
      c.dropFields('relatedParty');
    });
  },
});

export default migration;
