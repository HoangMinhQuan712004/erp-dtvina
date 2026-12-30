import type { DatabaseConnection } from '@nocobase/db';

import { numberOf } from '../../../accounting/posting-math.js';
import { text } from '../../../accounting/records.js';
import { rateKey, valuationRates } from '../../../manufacturing/bom-cost.js';
import { defaultBomOf } from '../../../manufacturing/bom-explode.js';
import { readSpecs } from '../item-specs/routes.js';
import { lotOf, suggestLines, type CostLine } from './formula.js';

type Row = Record<string, unknown>;

async function named(
  connection: DatabaseConnection,
  table: string,
  ids: readonly unknown[],
  columns: readonly string[] = ['name'],
): Promise<ReadonlyMap<string, Row>> {
  const wanted = [
    ...new Set(ids.map(text).filter((id): id is string => Boolean(id))),
  ];
  if (!wanted.length) return new Map();
  const rows = await connection.query
    .selectFrom(table)
    .select(['id', ...columns])
    .where('id', 'in', wanted)
    .execute<Row>();
  return new Map(rows.map((row) => [String(row.id), row]));
}

/** The lines of a product from its default bill: the materials at what they cost in stock now, its operations by the hour. */
export async function suggestFor(
  connection: DatabaseConnection,
  itemId: string,
): Promise<{
  readonly bomId: string | null;
  readonly lot: number;
  readonly lines: readonly CostLine[];
}> {
  const kilos = (await readSpecs(connection, itemId)).measure ?? 0;
  const bomId = await defaultBomOf(connection, itemId);
  const rowsOf = (table: string) =>
    bomId
      ? connection.query
          .selectFrom(table)
          .selectAll()
          .where('documentId', '=', bomId)
          .orderBy('sort')
          .execute<Row>()
      : Promise.resolve([]);
  const bom = (await named(connection, 'boms', [bomId], ['quantity'])).get(
    bomId ?? '',
  );
  const batch = numberOf(bom?.quantity) || 1;
  const materials = await rowsOf('bomItems');
  const operations = await rowsOf('bomOperations');
  const items = await named(
    connection,
    'items',
    [itemId, ...materials.map((row) => row.itemId)],
    ['name', 'uom', 'itemGroup'],
  );
  const uoms = await named(
    connection,
    'uoms',
    [...items.values()].map((row) => row.uom),
  );
  const groups = await named(
    connection,
    'itemGroups',
    [...items.values()].map((row) => row.itemGroup),
  );
  const stations = await named(
    connection,
    'workstations',
    operations.map((row) => row.workstationId),
    ['name', 'hourRate', 'assetId'],
  );
  const steps = await named(
    connection,
    'operations',
    operations.map((row) => row.operationId),
  );
  // Whatever warehouse the bill takes it from: the estimate asks what the material costs the workshop.
  const prices = await valuationRates(
    connection,
    materials.map((row) => ({
      itemId: String(row.itemId),
      sourceWarehouseId: null,
    })),
  );
  const unitOf = (id: unknown): string =>
    text(uoms.get(text(items.get(String(id))?.uom) ?? '')?.name) ?? '';
  return {
    bomId,
    lot: lotOf(kilos),
    lines: suggestLines({
      kilos,
      unit: unitOf(itemId) || 'sản phẩm',
      materials: materials.map((row) => {
        const id = String(row.itemId);
        const item = items.get(id);
        return {
          itemId: id,
          name: text(item?.name) ?? '',
          group: text(groups.get(text(item?.itemGroup) ?? '')?.name) ?? '',
          unit: unitOf(id),
          qty: (numberOf(row.stockQty) || numberOf(row.qty)) / batch,
          price: prices.get(rateKey(id, null)) ?? 0,
        };
      }),
      operations: operations.map((row) => {
        const id = text(row.workstationId) ?? '';
        const station = stations.get(id);
        return {
          name: text(steps.get(text(row.operationId) ?? '')?.name) ?? '',
          workstationId: id,
          station: text(station?.name) ?? '',
          hasMachine: Boolean(text(station?.assetId)),
          hourRate: numberOf(station?.hourRate),
          minutes: numberOf(row.timeInMins) / batch,
        };
      }),
    }),
  };
}
