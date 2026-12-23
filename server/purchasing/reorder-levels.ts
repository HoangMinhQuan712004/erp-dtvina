import type { DatabaseConnection } from '@nocobase/db';

import { numberOf } from '../accounting/posting-math.js';
import { flag, text } from '../accounting/records.js';
import { refuse, type Row } from './shared.js';

/** The reorder levels of an item (dot-3, mục 2.1), checked when the item is saved. */
export async function checkReorderLevels(
  tx: DatabaseConnection,
  rows: readonly Row[],
): Promise<void> {
  if (!rows.length) return;
  const warehouses = new Map(
    (
      await tx.query
        .selectFrom('warehouses')
        .select(['id', 'name', 'isGroup', 'lft', 'rgt'])
        .execute<Row>()
    ).map((row) => [String(row.id), row]),
  );
  const seen = new Set<string>();
  for (const [index, row] of rows.entries()) {
    const at = (name: string) => `lines.itemReorders.${index}.${name}`;
    const warehouse = warehouses.get(text(row.warehouse) ?? '');
    if (!warehouse || flag(warehouse.isGroup))
      refuse(
        'PURCHASING_REORDER_WAREHOUSE',
        `Row ${index + 1}: choose the warehouse to reorder into.`,
        at('warehouse'),
      );
    const name = text(warehouse.name) ?? '';
    const purpose = text(row.purpose) ?? 'purchase';
    const key = `${String(warehouse.id)}|${purpose}`;
    if (seen.has(key))
      refuse(
        'PURCHASING_REORDER_DUPLICATE',
        `The warehouse ${name} already has a reorder level for this purpose.`,
        at('warehouse'),
        { warehouse: name },
      );
    seen.add(key);
    const max = numberOf(row.maxLevel);
    if (max > 0 && !(max > numberOf(row.reorderLevel)))
      refuse(
        'PURCHASING_REORDER_MAX',
        `Row ${index + 1}: the maximum must be above the minimum.`,
        at('maxLevel'),
      );
    if (
      numberOf(row.reorderLevel) > 0 &&
      !(max > 0) &&
      !(numberOf(row.reorderQty) > 0)
    )
      refuse(
        'PURCHASING_REORDER_QTY_REQUIRED',
        'Enter the quantity to order each time.',
        at('reorderQty'),
      );
    const group = text(row.warehouseGroup);
    if (group) {
      const parent = warehouses.get(group);
      if (
        !parent ||
        !flag(parent.isGroup) ||
        !(
          numberOf(parent.lft) < numberOf(warehouse.lft) &&
          numberOf(parent.rgt) > numberOf(warehouse.rgt)
        )
      )
        refuse(
          'PURCHASING_REORDER_GROUP',
          'The warehouse group must hold the warehouse to reorder into.',
          at('warehouseGroup'),
        );
    }
    if (purpose === 'transfer') {
      const from = text(row.fromWarehouse);
      if (!from || from === String(warehouse.id))
        refuse(
          'PURCHASING_REORDER_FROM',
          'Choose the warehouse to take from, other than the one reordered into.',
          at('fromWarehouse'),
        );
    }
  }
}
