import { defineMigration, type MigrationDefinition } from '@nocobase/db';

/**
 * The four settings pages of ERPNext/Frappe the owner asked for on 2026-11-30 ("Bám theo erpnext á, chờ tôi chốt làm gì"), each one row
 * `main`, each with the defaults of its `.json`:
 *
 * - `systemSettings` (`frappe/core/doctype/system_settings`): `roundingMethod` (moved here from `accountSettings`, where erp2 kept it
 *   only because it had no System Settings page; the value is copied, then the column goes), `currencyPrecision` (empty, Frappe's own
 *   default, so the number format decides), `floatPrecision` (empty, which is 3), `numberFormat` (`#,###.##`) and
 *   `useNumberFormatFromCurrency` (Frappe's default is off; it starts on here, so the digits every currency has now do not change).
 * - `sellingSettings` (`selling_settings.json`): `custMasterName` (Customer Name), the default `customerGroup` and `territory`, and
 *   `sellingPriceList`. The three links hold ids of catalog rows, no foreign key.
 * - `buyingSettings` (`buying_settings.json`): `suppMasterName` (Supplier Name), `supplierGroup`, `buyingPriceList`.
 * - `stockSettings` (`stock_settings.json`): `itemNamingBy` (Item Code), `itemGroup`, `stockUom`.
 *
 * Self-contained: every column is written out. `down` puts `roundingMethod` back on `accountSettings` from the system row and drops the
 * four tables.
 */
const GROUPS = ['sellingSettings', 'buyingSettings', 'stockSettings'] as const;

const migration: MigrationDefinition = defineMigration({
  name: '202611302900_erp_settings_tables',
  async up({ builder, query }) {
    const now = new Date();
    const old = await query
      .selectFrom('accountSettings')
      .select(['roundingMethod'])
      .where('id', '=', 'main')
      .executeTakeFirst<{ roundingMethod: string | null }>();

    await builder.createCollection('systemSettings', (c) => {
      c.string('id', { length: 64 }).notNull();
      c.string('roundingMethod', { length: 16 }).notNull().defaultTo('bankers');
      c.integer('currencyPrecision').nullable();
      c.integer('floatPrecision').nullable();
      c.string('numberFormat', { length: 32 }).notNull().defaultTo('commaDot2');
      c.boolean('useNumberFormatFromCurrency').notNull().defaultTo(true);
      c.string('updatedById', { length: 64 }).nullable();
      c.datetime('updatedAt').notNull();
      c.primary('id', { name: 'pk_system_settings' });
    });
    await builder.createCollection('sellingSettings', (c) => {
      c.string('id', { length: 64 }).notNull();
      c.string('custMasterName', { length: 16 }).notNull().defaultTo('name');
      c.string('customerGroup', { length: 64 }).nullable();
      c.string('territory', { length: 64 }).nullable();
      c.string('sellingPriceList', { length: 64 }).nullable();
      c.string('updatedById', { length: 64 }).nullable();
      c.datetime('updatedAt').notNull();
      c.primary('id', { name: 'pk_selling_settings' });
    });
    await builder.createCollection('buyingSettings', (c) => {
      c.string('id', { length: 64 }).notNull();
      c.string('suppMasterName', { length: 16 }).notNull().defaultTo('name');
      c.string('supplierGroup', { length: 64 }).nullable();
      c.string('buyingPriceList', { length: 64 }).nullable();
      c.string('updatedById', { length: 64 }).nullable();
      c.datetime('updatedAt').notNull();
      c.primary('id', { name: 'pk_buying_settings' });
    });
    await builder.createCollection('stockSettings', (c) => {
      c.string('id', { length: 64 }).notNull();
      c.string('itemNamingBy', { length: 16 }).notNull().defaultTo('code');
      c.string('itemGroup', { length: 64 }).nullable();
      c.string('stockUom', { length: 64 }).nullable();
      c.string('updatedById', { length: 64 }).nullable();
      c.datetime('updatedAt').notNull();
      c.primary('id', { name: 'pk_stock_settings' });
    });

    await query
      .insertInto('systemSettings')
      .values({
        id: 'main',
        roundingMethod: old?.roundingMethod === 'commercial' ? 'commercial' : 'bankers',
        numberFormat: 'commaDot2',
        useNumberFormatFromCurrency: true,
        updatedAt: now,
      })
      .execute();
    for (const table of GROUPS)
      await query.insertInto(table).values({ id: 'main', updatedAt: now }).execute();

    await builder.alterCollection('accountSettings', (c) => {
      c.dropFields('roundingMethod');
    });
  },
  async down({ builder, query }) {
    const system = await query
      .selectFrom('systemSettings')
      .select(['roundingMethod'])
      .where('id', '=', 'main')
      .executeTakeFirst<{ roundingMethod: string | null }>();
    await builder.alterCollection('accountSettings', (c) => {
      c.string('roundingMethod', { length: 16 }).notNull().defaultTo('bankers');
    });
    await query
      .updateTable('accountSettings')
      .set({ roundingMethod: system?.roundingMethod ?? 'bankers' })
      .where('id', '=', 'main')
      .execute();
    for (const table of ['stockSettings', 'buyingSettings', 'sellingSettings', 'systemSettings'])
      await builder.dropCollection(table);
  },
});

export default migration;
