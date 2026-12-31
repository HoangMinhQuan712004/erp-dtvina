import type { DatabaseConnection } from '@nocobase/db';

import { numberOf, roundTo } from '../../../accounting/posting-math.js';
import { flag, text } from '../../../accounting/records.js';
import { PROJECT_ITEM_GROUPS } from '../../../features/project.js';

type Row = Record<string, unknown>;

/** The groups of what the workshop makes; the others of the project hold what it buys. */
const MADE_GROUPS: readonly string[] = ['Bán thành phẩm', 'Thành phẩm'];
const BOUGHT_GROUPS = new Set(
  PROJECT_ITEM_GROUPS.filter((name) => !MADE_GROUPS.includes(name)),
);

export interface ItemBom {
  readonly id: string;
  readonly number: string | null;
  readonly status: string;
  /** What a work order takes when nobody chooses: approved, in use and marked. */
  readonly standard: boolean;
}

export interface Material {
  /** The line: one BOM may take a material twice. */
  readonly id: string;
  readonly itemId: string;
  readonly itemName: string;
  /** In the stock unit of the material, for one unit of the product. */
  readonly qty: number;
  readonly uom: string;
}

const isStandard = (bom: Row): boolean =>
  ['approved', 'active'].includes(String(bom.status)) &&
  flag(bom.isActive) &&
  flag(bom.isDefault);

const shown = (bom: Row): ItemBom => ({
  id: String(bom.id),
  number: text(bom.number),
  status: String(bom.status),
  standard: isStandard(bom),
});

/**
 * The BOM of each product, and null for one that has none yet. What is bought and what is a service is not here: an item is a
 * product when it has a BOM or stands in a group of products; of the other groups, while nobody bought it or put it in a BOM.
 */
export async function bomsByItem(
  tx: DatabaseConnection,
): Promise<ReadonlyMap<string, ItemBom | null>> {
  const [items, groups, boms, bought, used] = await Promise.all([
    tx.query
      .selectFrom('items')
      .select(['id', 'itemGroup'])
      .where('isStockItem', '=', true)
      .execute<Row>(),
    tx.query.selectFrom('itemGroups').select(['id', 'name']).execute<Row>(),
    tx.query
      .selectFrom('boms')
      .select(['id', 'number', 'itemId', 'status', 'isActive', 'isDefault'])
      .where('status', '!=', 'cancelled')
      .orderBy('createdAt', 'desc')
      .execute<Row>(),
    tx.query
      .selectFrom('purchaseOrderItems')
      .select(['itemCode'])
      .distinct()
      .execute<Row>(),
    tx.query
      .selectFrom('bomItems')
      .select(['itemId'])
      .distinct()
      .execute<Row>(),
  ]);
  const groupOf = new Map(
    groups.map((row) => [String(row.id), text(row.name)]),
  );
  const taken = new Set([
    ...bought.map((row) => String(row.itemCode)),
    ...used.map((row) => String(row.itemId)),
  ]);
  const byItem = new Map<string, Row>();
  for (const bom of boms) {
    const item = String(bom.itemId);
    const held = byItem.get(item);
    // The one in use, else the newest.
    if (!held || (!isStandard(held) && isStandard(bom))) byItem.set(item, bom);
  }
  const found = new Map<string, ItemBom | null>();
  for (const item of items) {
    const id = String(item.id);
    const bom = byItem.get(id);
    if (bom) {
      found.set(id, shown(bom));
      continue;
    }
    const group = groupOf.get(String(item.itemGroup)) ?? '';
    if (
      MADE_GROUPS.includes(group) ||
      (!BOUGHT_GROUPS.has(group) && !taken.has(id))
    )
      found.set(id, null);
  }
  return found;
}

/** The materials of a BOM for one unit of what it makes. */
export async function materialsOf(
  tx: DatabaseConnection,
  bomId: string,
): Promise<Material[]> {
  const bom = await tx.query
    .selectFrom('boms')
    .select(['quantity'])
    .where('id', '=', bomId)
    .executeTakeFirst<Row>();
  const rows = await tx.query
    .selectFrom('bomItems')
    .select([
      'id',
      'itemId',
      'itemName',
      'qty',
      'conversionFactor',
      'stockQty',
      'stockUomId',
      'uomId',
    ])
    .where('documentId', '=', bomId)
    .orderBy('sort')
    .execute<Row>();
  const units = [
    ...new Set(
      rows.flatMap((row) => text(row.stockUomId) ?? text(row.uomId) ?? []),
    ),
  ];
  const uoms = units.length
    ? await tx.query
        .selectFrom('uoms')
        .select(['id', 'name'])
        .where('id', 'in', units)
        .execute<Row>()
    : [];
  const unitOf = new Map(uoms.map((row) => [String(row.id), text(row.name)]));
  const makes = numberOf(bom?.quantity) || 1;
  return rows.map((row) => ({
    id: String(row.id),
    itemId: String(row.itemId),
    itemName: text(row.itemName) ?? '',
    qty: roundTo(
      (numberOf(row.stockQty) ||
        numberOf(row.qty) * (numberOf(row.conversionFactor) || 1)) / makes,
      6,
    ),
    uom: unitOf.get(text(row.stockUomId) ?? text(row.uomId) ?? '') ?? '',
  }));
}
