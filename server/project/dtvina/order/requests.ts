import type { DatabaseConnection } from '@nocobase/db';
import type { Knex } from 'knex';

import { numberOf, roundTo } from '../../../accounting/posting-math.js';
import { dateText, text } from '../../../accounting/records.js';
import { upWhole, wholeUnitsOf } from '../../../catalogs/uom.js';
import type {
  DocumentCaller,
  DocumentService,
} from '../../../documents/service.js';
import { DocumentError } from '../../../documents/values.js';
import { explodeBom } from '../../../manufacturing/bom-explode.js';
import { shortOf } from '../../../manufacturing/work-order-needs.js';
import { PRODUCT_ORDERS } from '../../../manufacturing/work-order-products.js';
import {
  assertOrderOpen,
  workItemsOf,
} from '../../../manufacturing/work-order-sales.js';
import { MATERIAL_REQUEST } from '../../../purchasing/request-types.js';
import { usableParts, type UsablePart } from '../../../stock/usable.js';
import { orderLines } from './next.js';
import { COMING, HELD, requestNote, requestsOfOrder, sumOf } from './stock.js';

type Row = Record<string, unknown>;

const today = (): string =>
  new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Ho_Chi_Minh' });
const DEAD_WORK = ['cancelled', 'closed'];

export interface MaterialHolder {
  readonly type: 'workOrder' | 'salesOrder';
  readonly id: string | null;
  readonly number: string | null;
  readonly qty: number;
}
export interface MaterialNeed {
  readonly itemId: string;
  readonly itemName: string;
  readonly uom: string;
  readonly uomId: string;
  readonly need: number;
  readonly onHand: number;
  readonly held: number;
  readonly holders: readonly MaterialHolder[];
  readonly coming: number;
  /** What this very order asked for before, whether it has come or not. */
  readonly asked: number;
  readonly missing: number;
  readonly warehouseId: string | null;
  readonly due: string;
}
export interface OrderMaterials {
  readonly lines: readonly {
    readonly lineId: string;
    readonly itemName: string;
    readonly qty: number;
    readonly uom: string;
  }[];
  /** The short ones first. */
  readonly materials: readonly MaterialNeed[];
  /** The requests this order already has for any of these materials. */
  readonly requests: readonly {
    readonly type: typeof MATERIAL_REQUEST;
    readonly id: string | null;
    readonly number: string | null;
  }[];
}

async function unitNames(
  tx: DatabaseConnection,
  ids: readonly (string | null)[],
): Promise<Map<string, string>> {
  const wanted = [...new Set(ids.filter((id): id is string => Boolean(id)))];
  if (!wanted.length) return new Map();
  const rows = await tx.query
    .selectFrom('uoms')
    .select(['id', 'name'])
    .where('id', 'in', wanted)
    .execute<Row>();
  return new Map(rows.map((row) => [String(row.id), text(row.name) ?? '']));
}

/** The work orders of these lines and the day the first of each line starts. */
async function ownWork(
  tx: DatabaseConnection,
  lineIds: readonly string[],
): Promise<{ ids: Set<string>; starts: Map<string, string> }> {
  const ids = new Set<string>();
  const starts = new Map<string, string>();
  if (!lineIds.length) return { ids, starts };
  const columns = ['w.id', 'w.plannedStartDate', 'w.expectedEndDate'] as const;
  const rows = [
    ...(await tx.query
      .selectFrom('workOrders as w')
      .select([...columns, 'w.salesOrderLineId'])
      .where('w.salesOrderLineId', 'in', [...lineIds])
      .where('w.status', 'not in', DEAD_WORK)
      .execute<Row>()),
    ...(await tx.query
      .selectFrom(`${PRODUCT_ORDERS} as l`)
      .innerJoin('workOrders as w', 'w.id', 'l.documentId')
      .select([...columns, 'l.salesOrderLineId'])
      .where('l.salesOrderLineId', 'in', [...lineIds])
      .where('w.status', 'not in', DEAD_WORK)
      .execute<Row>()),
  ];
  for (const row of rows) {
    ids.add(String(row.id));
    const day = dateText(row.plannedStartDate) ?? dateText(row.expectedEndDate);
    const lineId = String(row.salesOrderLineId);
    const held = starts.get(lineId);
    if (day && (!held || day < held)) starts.set(lineId, day);
  }
  return { ids, starts };
}

/**
 * The materials the workshop still needs for these lines (all of them when none is named), and why so much is to be bought. The
 * sum is the core's (`makeRawMaterialRequest`): what is held and coming, less what every other order and work order is to have.
 * Two things differ: goods already made or delivered need no more material, and what is asked for but not ordered yet counts as
 * coming, a draft of this very order included. What this order asked for is taken off its own need first: were it to fill the
 * shortage of others, each press would ask for that much again.
 */
export async function orderMaterials(
  tx: DatabaseConnection,
  orderId: string,
  chosen: readonly string[] | null,
): Promise<OrderMaterials> {
  const order = await assertOrderOpen(tx, orderId);
  const lines = new Map(
    (
      await tx.query
        .selectFrom('salesOrderItems')
        .select([
          'id',
          'deliveredQty',
          'producedQty',
          'conversionFactor',
          'deliveryDate',
        ])
        .where('documentId', '=', orderId)
        .execute<Row>()
    ).map((row) => [String(row.id), row]),
  );
  const head = await tx.query
    .selectFrom('salesOrders')
    .select(['deliveryDate'])
    .where('id', '=', orderId)
    .executeTakeFirst<Row>();
  const items = (await workItemsOf(tx, orderId, true)).flatMap((item) => {
    const line = lines.get(item.lineId);
    const done = Math.max(
      numberOf(line?.deliveredQty) * (numberOf(line?.conversionFactor) || 1),
      numberOf(line?.producedQty),
    );
    const left = roundTo(item.orderedQty - done, 6);
    return left > 0 ? [{ ...item, left }] : [];
  });
  for (const [index, lineId] of (chosen ?? []).entries())
    if (!items.some((item) => item.lineId === lineId))
      throw new DocumentError(
        'ACCOUNTING_MFG_WO_PICK_NOTHING',
        `Row ${index + 1}: this line has no material to buy.`,
        `lines.${index}`,
      );
  const picked = chosen
    ? items.filter((item) => chosen.includes(item.lineId))
    : items;
  const work = await ownWork(
    tx,
    picked.map((item) => item.lineId),
  );
  const now = today();
  const need = new Map<
    string,
    {
      itemName: string;
      uomId: string;
      qty: number;
      warehouse: string | null;
      due: string;
    }
  >();
  for (const item of picked) {
    const line = lines.get(item.lineId);
    const wanted =
      work.starts.get(item.lineId) ??
      dateText(line?.deliveryDate) ??
      dateText(head?.deliveryDate) ??
      now;
    const due = wanted > now ? wanted : now;
    for (const row of (await explodeBom(tx, item.bomId, item.left)).materials) {
      if (!row.includeItemInManufacturing) continue;
      const held = need.get(row.itemId);
      need.set(row.itemId, {
        itemName: row.itemName,
        uomId: row.stockUomId,
        qty: roundTo((held?.qty ?? 0) + row.stockQty, 9),
        warehouse: held?.warehouse ?? row.sourceWarehouseId ?? item.warehouseId,
        due: held && held.due < due ? held.due : due,
      });
    }
  }
  const requests = await requestsOfOrder(tx, text(order.number));
  const all: readonly UsablePart[] = [
    ...(await usableParts(tx, [...need.keys()])),
    ...requests.drafts,
  ].filter(
    (part) =>
      part.documentId !== orderId &&
      !(part.documentId && work.ids.has(part.documentId)) &&
      // Goods between two warehouses are on hand already.
      part.kind !== 'transit',
  );
  const uomIds = [
    ...[...need.values()].map((row) => row.uomId),
    ...items.map((item) => item.uomId),
  ];
  const [uoms, whole] = [
    await unitNames(tx, uomIds),
    await wholeUnitsOf(tx, uomIds),
  ];
  return {
    lines: items.map((item) => ({
      lineId: item.lineId,
      itemName: item.itemName,
      qty: item.left,
      uom: uoms.get(item.uomId ?? '') ?? '',
    })),
    requests: requests.requests
      .filter(({ items: wanted }) => [...wanted].some((id) => need.has(id)))
      .map(({ id, number }) => ({ type: MATERIAL_REQUEST, id, number })),
    materials: [...need]
      .map(([itemId, row]): MaterialNeed => {
        const own = all.filter((part) => part.item === itemId);
        const holders = own.filter((part) => HELD.has(part.kind));
        const onHand = sumOf(own.filter((part) => part.kind === 'onHand'));
        const held = sumOf(holders);
        const coming = sumOf(
          own.filter((part) => COMING.has(part.kind) || part.kind === 'making'),
        );
        const asked = requests.asked.get(itemId) ?? 0;
        const wanted = roundTo(row.qty, 6);
        const byPaper = new Map<string, MaterialHolder>();
        for (const part of holders) {
          const key = `${part.documentType}:${part.documentId}`;
          byPaper.set(key, {
            type: part.kind === 'reserved' ? 'workOrder' : 'salesOrder',
            id: part.documentId,
            number: part.number,
            qty: roundTo((byPaper.get(key)?.qty ?? 0) + part.qty, 6),
          });
        }
        return {
          itemId,
          itemName: row.itemName,
          uomId: row.uomId,
          uom: uoms.get(row.uomId) ?? '',
          need: wanted,
          onHand,
          held,
          holders: [...byPaper.values()].sort((a, b) => b.qty - a.qty),
          coming,
          asked,
          missing: upWhole(
            shortOf(
              wanted - Math.min(asked, wanted),
              onHand + coming - held - asked,
            ),
            whole.has(row.uomId),
          ),
          warehouseId: row.warehouse,
          due: row.due,
        };
      })
      .sort((a, b) => Number(b.missing > 0) - Number(a.missing > 0)),
  };
}

export interface MadeRequest {
  /** Null when nothing is missing and nothing was asked for before. */
  readonly id: string | null;
  readonly number: string | null;
  /** False: the request the order already has, not a new one. */
  readonly made: boolean;
}

interface Wanted {
  readonly itemId: string;
  readonly itemName: string;
  readonly qty: number;
  readonly uomId: string;
  readonly warehouseId: string | null;
  readonly due: string;
}

/** The draft the order already has, so that a second press opens it. */
async function existing(
  tx: DatabaseConnection,
  orderNumber: string | null,
  itemIds: readonly string[],
): Promise<MadeRequest> {
  const found = (await requestsOfOrder(tx, orderNumber)).drafts.find((part) =>
    itemIds.includes(part.item),
  );
  return {
    id: found?.documentId ?? null,
    number: found?.number ?? null,
    made: false,
  };
}

/**
 * A draft request to buy what the order still misses: the materials of the lines the workshop makes, or the goods sold as they
 * are bought. Under a lock on the order, so two presses at once make one request.
 */
export async function requestFor(
  tx: DatabaseConnection,
  documents: () => DocumentService,
  caller: DocumentCaller,
  orderId: string,
  asked:
    | { readonly kind: 'goods' }
    | { readonly kind: 'materials'; readonly lines: readonly string[] },
): Promise<MadeRequest> {
  const knex = await tx.client<Knex>();
  await knex('sales_orders').where({ id: orderId }).forUpdate().first('id');
  const order = await assertOrderOpen(tx, orderId);
  const number = text(order.number);
  let wanted: Wanted[];
  let about: string[];
  if (asked.kind === 'materials') {
    const { materials } = await orderMaterials(tx, orderId, asked.lines);
    about = materials.map((row) => row.itemId);
    wanted = materials.map((row) => ({ ...row, qty: row.missing }));
  } else {
    const lines = (await orderLines(tx, orderId)).lines.filter(
      ({ step }) => step === 'buy' || step === 'buying',
    );
    about = lines.map((line) => line.itemId);
    const units = new Map(
      about.length
        ? (
            await tx.query
              .selectFrom('items')
              .select(['id', 'uom'])
              .where('id', 'in', about)
              .execute<Row>()
          ).map((row) => [String(row.id), text(row.uom) ?? ''])
        : [],
    );
    const now = today();
    wanted = lines.map((line) => ({
      itemId: line.itemId,
      itemName: line.itemName,
      qty: line.uncovered,
      uomId: units.get(line.itemId) ?? '',
      warehouseId: line.warehouseId,
      due: line.due && line.due > now ? line.due : now,
    }));
  }
  const rows = wanted.filter((row) => row.qty > 0);
  if (!rows.length) return existing(tx, number, about);
  const created = await documents().join(tx, () =>
    documents().create(caller, MATERIAL_REQUEST, {
      values: {
        purpose: 'purchase',
        scheduleDate: rows.map((row) => row.due).sort()[0],
        remarks: requestNote(number ?? orderId),
      },
      lines: {
        items: rows.map((row) => ({
          values: {
            itemCode: row.itemId,
            itemName: row.itemName,
            qty: row.qty,
            uom: row.uomId,
            conversionFactor: 1,
            stockUom: row.uomId,
            stockQty: row.qty,
            scheduleDate: row.due,
            ...(row.warehouseId ? { warehouse: row.warehouseId } : {}),
          },
        })),
      },
    }),
  );
  return { id: String(created.id), number: text(created.number), made: true };
}
