/**
 * The settings of the purchase order and the goods receipt (docs/design/mua-hang-fields/dot-1-don-va-nhan.md; ERPNext
 * `Buying Settings`), with ERPNext's defaults: nothing required, no allowance.
 */
import { defineMigration, type MigrationDefinition } from '@nocobase/db';

const migration: MigrationDefinition = defineMigration({
  name: '202612170700_buying_settings_purchasing',
  async up({ builder }) {
    await builder.alterCollection('buyingSettings', (c) => {
      c.boolean('poRequired').notNull().defaultTo(false);
      c.boolean('prRequired').notNull().defaultTo(false);
      c.boolean('maintainSameRate').notNull().defaultTo(false);
      c.string('maintainSameRateAction', { length: 16 })
        .notNull()
        .defaultTo('block');
      c.string('overrideRateRole', { length: 64 }).nullable();
      c.decimal('overReceiptAllowance', { precision: 9, scale: 4 })
        .notNull()
        .defaultTo(0);
      c.decimal('overBillingAllowance', { precision: 9, scale: 4 })
        .notNull()
        .defaultTo(0);
      c.string('overReceiptRole', { length: 64 }).nullable();
      c.boolean('allowMultipleItems').notNull().defaultTo(false);
      c.boolean('autoFillLastRate').notNull().defaultTo(true);
    });
  },
  async down({ builder }) {
    await builder.alterCollection('buyingSettings', (c) => {
      c.dropFields(
        'poRequired',
        'prRequired',
        'maintainSameRate',
        'maintainSameRateAction',
        'overrideRateRole',
        'overReceiptAllowance',
        'overBillingAllowance',
        'overReceiptRole',
        'allowMultipleItems',
        'autoFillLastRate',
      );
    });
  },
});

export default migration;
