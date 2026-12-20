import type { DatabaseConnection } from '@nocobase/db';
import type { Knex } from 'knex';

import { flag, text } from '../accounting/records.js';
import { buildBom } from './bom.js';

/**
 * The default BOM of an item (bom.py `manage_default_bom`, 789-827), kept in one place for the three moments ERPNext calls it:
 * `on_submit` (the approval), `on_update_after_submit` (the person turned `isActive` or `isDefault`) and `on_cancel`.
 *
 * ERPNext's rule, kept as it is:
 * - an active BOM marked default becomes the item's only default (the others are unmarked);
 * - an active BOM, not marked, when the item has no default BOM at all, becomes the default;
 * - otherwise (turned off, or not default) it is not the default; when that leaves the item with none, the newest other active BOM
 *   takes over.
 * `isDefault` on a draft is only the wish to be the default: it takes effect when the BOM is approved. Every write holds the row of the
 * item `FOR UPDATE`, so two approvals of BOMs of one item run one after the other (SQLite has one writer).
 */
interface BomRow {
  id: string;
  item_id: string | null;
  is_default: unknown;
  is_active: unknown;
  status: string;
  created_at: unknown;
}

export async function manageDefaultBom(
  tx: DatabaseConnection,
  id: string,
): Promise<void> {
  const knex = await tx.client<Knex>();
  const boms = () => knex<BomRow>('boms');
  const bom = await boms()
    .where('id', id)
    .first('item_id', 'is_default', 'is_active', 'status');
  const itemId = text(bom?.item_id);
  if (!bom || !itemId) return;
  await knex('items').where('id', itemId).forUpdate().first('id');
  const live = () =>
    boms().where({ item_id: itemId, status: 'approved', is_active: true });
  const otherDefaults = () =>
    live().where('is_default', true).whereNot('id', id);

  if (flag(bom.is_default) && flag(bom.is_active)) {
    await otherDefaults().update({ is_default: false });
    return;
  }
  const anyDefault = await live().where('is_default', true).first('id');
  if (flag(bom.is_active) && !anyDefault) {
    await boms().where('id', id).update({ is_default: true });
    return;
  }
  await boms().where('id', id).update({ is_default: false });
  const stillDefault = await live().where('is_default', true).first('id');
  if (stillDefault) return;
  const next = await live()
    .whereNot('id', id)
    .orderBy([
      { column: 'created_at', order: 'desc' },
      { column: 'id', order: 'desc' },
    ])
    .first('id');
  if (next) await boms().where('id', next.id).update({ is_default: true });
}

/**
 * What a step of a BOM does in its transaction (bom.py `on_submit`, `on_cancel`): approving puts it in the item's default order;
 * cancelling turns it off and takes it out of the default (`db_set("is_active", 0)`, `db_set("is_default", 0)`).
 */
export async function bomStep(
  tx: DatabaseConnection,
  step: {
    readonly id: string;
    readonly transition: string;
    readonly to: string;
    readonly actorId?: string;
  },
): Promise<void> {
  if (step.to === 'approved') {
    // Who approved it and when: the side column "Dùng" of the record.
    await (
      await tx.client<Knex>()
    )('boms')
      .where('id', step.id)
      .update({
        approved_by_id: step.actorId ?? null,
        approved_at: new Date(),
      });
    await manageDefaultBom(tx, step.id);
    return;
  }
  if (step.to !== 'cancelled') return;
  const knex = await tx.client<Knex>();
  await knex('boms')
    .where('id', step.id)
    .update({ is_active: false, is_default: false });
  await manageDefaultBom(tx, step.id);
}

/** `on_update_after_submit` (bom.py:635): turning a BOM on or off, or marking it default, goes through the same rule. */
export async function bomAfterApproval(
  tx: DatabaseConnection,
  change: { readonly id: string; readonly changed: readonly string[] },
): Promise<void> {
  if (
    change.changed.some((name) => name === 'isActive' || name === 'isDefault')
  )
    await manageDefaultBom(tx, change.id);
  if (change.changed.includes('costUpdatedAt'))
    await updateBomCost(tx, change.id);
}

type Row = Record<string, unknown>;

/**
 * "Update Cost" (bom.js:369-376, bom.py:1416 `update_cost`): the rates of the materials are today's averages again and the hour rates
 * those of the workstations now; the rows and the head keep the new figures. The moment is the server's, never the sent one.
 */
export async function updateBomCost(
  tx: DatabaseConnection,
  id: string,
): Promise<void> {
  const head = await tx.query
    .selectFrom('boms')
    .selectAll()
    .where('id', '=', id)
    .executeTakeFirst<Row>();
  if (!head) return;
  const rows = (collection: 'bomItems' | 'bomOperations') =>
    tx.query
      .selectFrom(collection)
      .selectAll()
      .where('documentId', '=', id)
      .orderBy('sort')
      .execute<Row>();
  const items = await rows('bomItems');
  const operations = await rows('bomOperations');
  const built = await buildBom(tx, head, items, operations);
  const knex = await tx.client<Knex>();
  for (const [index, row] of built.items.entries())
    await knex('bom_items')
      .where('id', String(items[index].id))
      .update({ rate: row.rate, amount: row.amount });
  for (const [index, row] of built.operations.entries())
    await knex('bom_operations')
      .where('id', String(operations[index].id))
      .update({ hour_rate: row.hourRate, operating_cost: row.operatingCost });
  await knex('boms').where('id', id).update({
    currency: built.header.currency,
    raw_material_cost: built.header.rawMaterialCost,
    operating_cost: built.header.operatingCost,
    total_cost: built.header.totalCost,
    cost_updated_at: new Date(),
  });
}
