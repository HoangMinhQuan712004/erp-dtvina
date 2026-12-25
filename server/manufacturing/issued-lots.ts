/**
 * The lots still in the workshop for one work order: what the confirmed issues took there, less what went back and what the
 * confirmed receipts and consumption papers used. A paper of the order starts with these, the earliest issued first, as ERPNext
 * reads the batches of an entry from the transfers of its order; the person may change them.
 */
import type { DatabaseConnection } from '@nocobase/db';

import { roundTo } from '../accounting/posting-math.js';
import { stockQtyOf, text } from './material-common.js';

type Row = Record<string, unknown>;

export interface IssuedLot {
  readonly batchNo: string;
  /** In the stock unit of the material. */
  readonly qty: number;
}

/** By the order's material row; a line that names no row counts for the first row of its item. */
export type IssuedLots = ReadonlyMap<string, readonly IssuedLot[]>;

const PAPERS = [
  ['manufactureTransfers', 'manufactureTransferItems'],
  ['manufactureEntries', 'manufactureEntryItems'],
  ['manufactureConsumptions', 'manufactureConsumptionItems'],
] as const;

const yes = (value: unknown): boolean =>
  value === true || value === 1 || value === 't' || value === '1';

export async function issuedLots(
  tx: DatabaseConnection,
  orderId: string,
  materials: readonly Row[],
): Promise<IssuedLots> {
  const held = new Map<string, Map<string, number>>();
  const add = (line: Row, sign: 1 | -1): void => {
    const batchNo = text(line.batchNo);
    const target =
      materials.find((row) => row.id === text(line.workOrderItemId)) ??
      materials.find((row) => row.itemId === text(line.itemId));
    if (!batchNo || !target) return;
    const id = String(target.id);
    const lots = held.get(id) ?? new Map<string, number>();
    lots.set(batchNo, (lots.get(batchNo) ?? 0) + sign * stockQtyOf(line));
    held.set(id, lots);
  };
  // Issues first: a lot keeps the place of its first issue in the map.
  for (const [papers, lines] of PAPERS) {
    const found = await tx.query
      .selectFrom(papers)
      .select(papers === 'manufactureTransfers' ? ['id', 'isReturn'] : ['id'])
      .where('workOrderId', '=', orderId)
      .where('status', '=', 'approved')
      .orderBy('postingDate', 'asc')
      .orderBy('postingTime', 'asc')
      .orderBy('createdAt', 'asc')
      .execute<Row>();
    for (const paper of found.sort(
      (a, b) => Number(yes(a.isReturn)) - Number(yes(b.isReturn)),
    )) {
      const rows = await tx.query
        .selectFrom(lines)
        .select([
          'workOrderItemId',
          'itemId',
          'batchNo',
          'qty',
          'stockQty',
          'conversionFactor',
        ])
        .where('documentId', '=', String(paper.id))
        .orderBy('sort', 'asc')
        .execute<Row>();
      const sign =
        papers === 'manufactureTransfers' && !yes(paper.isReturn) ? 1 : -1;
      for (const row of rows) add(row, sign);
    }
  }
  return new Map(
    [...held].map(([id, lots]) => [
      id,
      [...lots]
        .map(([batchNo, qty]) => ({ batchNo, qty: roundTo(qty, 9) }))
        .filter((lot) => lot.qty > 0),
    ]),
  );
}

/**
 * Rows of a paper split over the issued lots, one row for each lot taken. What the lots do not cover stays on a row without
 * one, for the person to say. A quantity of a row is in its stock unit, as the default rows are written.
 */
export function splitByLot(rows: readonly Row[], lots: IssuedLots): Row[] {
  const left = new Map(
    [...lots].map(([id, held]) => [id, held.map((lot) => ({ ...lot }))]),
  );
  return rows.flatMap((row) => {
    const held = left.get(String(row.workOrderItemId));
    if (!held?.length || text(row.batchNo)) return [row];
    let rest = Number(row.qty);
    const out: Row[] = [];
    for (const lot of held) {
      if (rest <= 0) break;
      const take = Math.min(lot.qty, rest);
      if (take <= 0) continue;
      out.push({ ...row, qty: take, batchNo: lot.batchNo });
      lot.qty = roundTo(lot.qty - take, 9);
      rest = roundTo(rest - take, 9);
    }
    if (rest > 0) out.push({ ...row, qty: rest });
    return out;
  });
}
