import { randomUUID } from 'node:crypto';

import {
  defineMigration,
  type CollectionDefinitionBuilder,
  type MigrationDefinition,
  type QueryAdapter,
} from '@nocobase/db';

/**
 * Units of measure conversion (docs/design/mua-hang-fields/dot-0-nen.md, mục 1; MH0a):
 * - `itemUoms`: the conversion table of an item (`UOM Conversion Detail`), 1 `uom` = `conversionFactor` × the stock unit;
 * - `uomConversions`: the common table (`UOM Conversion Factor`), 1 `fromUom` = `factor` × `toUom`, filled here with the pairs
 *   between the measuring units the app installed (storage/ui-workflow/mua-hang/quy-doi-don-vi.md names the source of each);
 *   a pair that exists either way round is left as it is;
 * - `items.purchaseUom`, and `priceListLines.uom` (filled with the item's stock unit) as part of the line's unique key.
 *
 * Self-contained; the pairs are a copy of `UNIT_CONVERSIONS` (server/catalogs/default-masters/data.ts).
 */

/** 1 of the first = factor × the second. */
const PAIRS: readonly (readonly [string, string, number])[] = [
  ['tấn', 'tạ', 10],
  ['tấn', 'kg', 1000],
  ['tấn', 'g', 1000000],
  ['tấn', 'mg', 1000000000],
  ['tạ', 'kg', 100],
  ['tạ', 'g', 100000],
  ['tạ', 'mg', 100000000],
  ['kg', 'g', 1000],
  ['kg', 'mg', 1000000],
  ['g', 'mg', 1000],
  ['lượng', 'chỉ', 10],
  ['lượng', 'kg', 0.0375],
  ['lượng', 'g', 37.5],
  ['lượng', 'mg', 37500],
  ['chỉ', 'kg', 0.00375],
  ['chỉ', 'g', 3.75],
  ['chỉ', 'mg', 3750],
  ['km', 'm', 1000],
  ['km', 'cm', 100000],
  ['km', 'mm', 1000000],
  ['m', 'cm', 100],
  ['m', 'mm', 1000],
  ['cm', 'mm', 10],
  ['km²', 'ha', 100],
  ['km²', 'm²', 1000000],
  ['km²', 'cm²', 10000000000],
  ['ha', 'm²', 10000],
  ['ha', 'cm²', 100000000],
  ['m²', 'cm²', 10000],
  ['m³', 'L', 1000],
  ['m³', 'mL', 1000000],
  ['L', 'mL', 1000],
  ['tuần', 'ngày', 7],
  ['tuần', 'giờ', 168],
  ['tuần', 'phút', 10080],
  ['tuần', 'giây', 604800],
  ['ngày', 'giờ', 24],
  ['ngày', 'phút', 1440],
  ['ngày', 'giây', 86400],
  ['giờ', 'phút', 60],
  ['giờ', 'giây', 3600],
  ['phút', 'giây', 60],
];

async function installPairs(query: QueryAdapter): Promise<void> {
  const units = await query
    .selectFrom('uoms')
    .select(['id', 'name'])
    .execute<{ id: string; name: string }>();
  // Only the units the app installed (fixed ids), found by the name they carry now.
  const byName = new Map(
    units.filter((row) => row.id.startsWith('default-uom-')).map((row) => [row.name, row.id]),
  );
  const have = await query
    .selectFrom('uomConversions')
    .select(['fromUom', 'toUom'])
    .execute<{ fromUom: string; toUom: string }>();
  const taken = new Set(have.flatMap((row) => [`${row.fromUom}|${row.toUom}`, `${row.toUom}|${row.fromUom}`]));
  const now = new Date();
  for (const [fromName, toName, factor] of PAIRS) {
    const fromUom = byName.get(fromName);
    const toUom = byName.get(toName);
    if (!fromUom || !toUom || taken.has(`${fromUom}|${toUom}`)) continue;
    await query
      .insertInto('uomConversions')
      .values({ id: randomUUID(), fromUom, toUom, factor, createdAt: now, updatedAt: now })
      .execute();
  }
}

const migration: MigrationDefinition = defineMigration({
  name: '202612170100_item_uoms',
  async up({ builder, query }) {
    await builder.createCollection('itemUoms', (c: CollectionDefinitionBuilder) => {
      c.string('id', { length: 64 }).notNull();
      c.string('documentId', { length: 64 }).notNull();
      c.integer('sort').nullable();
      c.string('uom', { length: 64 }).notNull();
      c.decimal('conversionFactor', { precision: 21, scale: 9 }).notNull();
      c.primary('id', { name: 'pk_item_uoms' });
      c.unique(['documentId', 'uom'], { name: 'uq_item_uoms_document_uom' });
      c.index(['uom', 'documentId'], { name: 'ix_item_uoms_uom' });
      c.belongsTo('uomRecord', 'uoms', { foreignKey: 'uom', targetKey: 'id', constraints: false });
    });
    await builder.createCollection('uomConversions', (c: CollectionDefinitionBuilder) => {
      c.string('id', { length: 64 }).notNull();
      c.string('fromUom', { length: 64 }).notNull();
      c.string('toUom', { length: 64 }).notNull();
      c.decimal('factor', { precision: 21, scale: 9 }).notNull();
      c.datetime('createdAt').notNull();
      c.datetime('updatedAt').notNull();
      c.primary('id', { name: 'pk_uom_conversions' });
      c.unique(['fromUom', 'toUom'], { name: 'uq_uom_conversions_pair' });
      c.index(['toUom'], { name: 'ix_uom_conversions_to' });
    });
    await builder.alterCollection('items', (c) => {
      c.string('purchaseUom', { length: 64 }).nullable();
      c.belongsTo('purchaseUomRecord', 'uoms', { foreignKey: 'purchaseUom', targetKey: 'id', constraints: false });
      c.index(['purchaseUom'], { name: 'ix_items_purchase_uom' });
      c.hasMany('uoms', 'itemUoms', { foreignKey: 'documentId', sourceKey: 'id', constraints: false });
    });
    await builder.alterCollection('priceListLines', (c) => {
      c.string('uom', { length: 64 }).notNull().defaultTo('');
    });
    const lines = await query
      .selectFrom('priceListLines')
      .select(['item'])
      .execute<{ item: string }>();
    const ids = [...new Set(lines.map((row) => row.item))];
    for (let at = 0; at < ids.length; at += 500) {
      const items = await query
        .selectFrom('items')
        .select(['id', 'uom'])
        .where('id', 'in', ids.slice(at, at + 500))
        .execute<{ id: string; uom: string }>();
      for (const item of items)
        await query.updateTable('priceListLines').set({ uom: item.uom }).where('item', '=', item.id).execute();
    }
    await builder.alterCollection('priceListLines', (c) => {
      c.dropConstraint('uq_price_list_lines_document_item');
      c.unique(['documentId', 'item', 'uom'], { name: 'uq_price_list_lines_document_item_uom' });
    });
    // After the constraint change: SQLite rebuilds the table for it, and an index added in the same step is lost.
    await builder.alterCollection('priceListLines', (c) => {
      c.belongsTo('uomRecord', 'uoms', { foreignKey: 'uom', targetKey: 'id', constraints: false });
      c.index(['uom'], { name: 'ix_price_list_lines_uom' });
    });
    await installPairs(query);
  },
  async down({ builder, query }) {
    // The old key holds one price per item: only the price of the stock unit stays.
    const lines = await query
      .selectFrom('priceListLines')
      .select(['id', 'item', 'uom'])
      .execute<{ id: string; item: string; uom: string }>();
    const units = new Map(
      (await query.selectFrom('items').select(['id', 'uom']).execute<{ id: string; uom: string }>()).map(
        (row) => [row.id, row.uom],
      ),
    );
    const extra = lines.filter((line) => units.get(line.item) !== line.uom).map((line) => line.id);
    for (let at = 0; at < extra.length; at += 500)
      await query.deleteFrom('priceListLines').where('id', 'in', extra.slice(at, at + 500)).execute();
    await builder.alterCollection('priceListLines', (c) => {
      c.dropConstraint('uq_price_list_lines_document_item_uom');
    });
    await builder.alterCollection('priceListLines', (c) => {
      c.dropFields('uomRecord', 'uom');
      c.unique(['documentId', 'item'], { name: 'uq_price_list_lines_document_item' });
    });
    await builder.alterCollection('items', (c) => {
      c.dropFields('uoms', 'purchaseUomRecord', 'purchaseUom');
    });
    await builder.dropCollection('uomConversions');
    await builder.dropCollection('itemUoms');
  },
});

export default migration;
