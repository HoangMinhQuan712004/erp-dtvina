import type { DatabaseConnection } from '@nocobase/db';

import type { RelatedHook } from '../documents/service.js';
import {
  ASSET_CAPITALIZATION,
  ASSET_CAPITALIZATION_ASSET_ITEMS_COLLECTION,
  ASSET_CAPITALIZATION_COLLECTION,
  ASSET_REPAIR,
  ASSET_REPAIR_COLLECTION,
  ASSET_VALUE_ADJUSTMENT,
  ASSET_VALUE_ADJUSTMENT_COLLECTION,
} from './asset-adjust-names.js';

type Row = Record<string, unknown>;
type Ref = { type: string; id: string };

const text = (value: unknown): string | null =>
  typeof value === 'string' && value ? value : null;

/**
 * "Liên quan" of a fixed-asset card, the part of U-B20-3 (record-page.md): the value adjustments and the repairs that name it and the
 * capitalisations that take it as their target or consume it. Each is linked by a field of the document, not by a chain link, so they are
 * shown only and never stop the card being cancelled (the documents have their own rules for that). A cancelled document is left out.
 */
export function assetAdjustmentsRelated(): RelatedHook {
  return async (tx: DatabaseConnection, id: string) => {
    const descendants: Ref[] = [];
    const adjustments = await tx.query
      .selectFrom(ASSET_VALUE_ADJUSTMENT_COLLECTION)
      .select(['id'])
      .where('asset', '=', id)
      .where('status', '!=', 'cancelled')
      .orderBy('createdAt')
      .limit(100)
      .execute<Row>();
    for (const row of adjustments)
      descendants.push({ type: ASSET_VALUE_ADJUSTMENT, id: String(row.id) });
    const repairs = await tx.query
      .selectFrom(ASSET_REPAIR_COLLECTION)
      .select(['id'])
      .where('asset', '=', id)
      .where('status', '!=', 'cancelled')
      .orderBy('createdAt')
      .limit(100)
      .execute<Row>();
    for (const row of repairs)
      descendants.push({ type: ASSET_REPAIR, id: String(row.id) });
    const targeted = await tx.query
      .selectFrom(ASSET_CAPITALIZATION_COLLECTION)
      .select(['id'])
      .where('targetAsset', '=', id)
      .where('status', '!=', 'cancelled')
      .orderBy('createdAt')
      .limit(100)
      .execute<Row>();
    const consumed = await tx.query
      .selectFrom(ASSET_CAPITALIZATION_ASSET_ITEMS_COLLECTION)
      .innerJoin(
        ASSET_CAPITALIZATION_COLLECTION,
        `${ASSET_CAPITALIZATION_COLLECTION}.id`,
        `${ASSET_CAPITALIZATION_ASSET_ITEMS_COLLECTION}.documentId`,
      )
      .select([`${ASSET_CAPITALIZATION_COLLECTION}.id as id`])
      .where(`${ASSET_CAPITALIZATION_ASSET_ITEMS_COLLECTION}.asset`, '=', id)
      .where(`${ASSET_CAPITALIZATION_COLLECTION}.status`, '!=', 'cancelled')
      .execute<Row>();
    for (const found of new Set(
      [...targeted, ...consumed].map((row) => String(row.id)),
    ))
      descendants.push({ type: ASSET_CAPITALIZATION, id: found });
    return { descendants };
  };
}

/** "Liên quan" of a value adjustment or a repair: the card it is for (`asset`), above it. */
export function adjustmentCard(table: string): RelatedHook {
  return async (tx: DatabaseConnection, id: string) => {
    const row = await tx.query
      .selectFrom(table)
      .select(['asset'])
      .where('id', '=', id)
      .executeTakeFirst<Row>();
    const asset = text(row?.asset);
    return { ancestors: asset ? [{ type: 'asset', id: asset }] : [] };
  };
}

/** "Liên quan" of a capitalisation: the composite card that takes the cost, and the cards it consumes. */
export function capitalizationCards(): RelatedHook {
  return async (tx: DatabaseConnection, id: string) => {
    const head = await tx.query
      .selectFrom(ASSET_CAPITALIZATION_COLLECTION)
      .select(['targetAsset'])
      .where('id', '=', id)
      .executeTakeFirst<Row>();
    const rows = await tx.query
      .selectFrom(ASSET_CAPITALIZATION_ASSET_ITEMS_COLLECTION)
      .select(['asset'])
      .where('documentId', '=', id)
      .execute<Row>();
    const assets = [
      text(head?.targetAsset),
      ...rows.map((row) => text(row.asset)),
    ].filter((asset): asset is string => Boolean(asset));
    return {
      ancestors: [...new Set(assets)].map((asset) => ({ type: 'asset', id: asset })),
    };
  };
}
