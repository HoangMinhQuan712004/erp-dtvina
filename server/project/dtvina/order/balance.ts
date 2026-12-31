import type { DatabaseConnection } from '@nocobase/db';

import { numberOf, roundTo } from '../../../accounting/posting-math.js';
import { dateText, flag, text } from '../../../accounting/records.js';
import { upWhole, wholeUnitsOf } from '../../../catalogs/uom.js';
import {
  ANY_ORDER,
  PRODUCT_ORDERS,
  PRODUCTS,
  workOfLines,
  type LineWork,
} from '../../../manufacturing/work-order-products.js';
import { usableParts } from '../../../stock/usable.js';
import {
  shareOut,
  type Demand,
  type Reserved,
  type Share,
  type Supply,
} from './share.js';

type Row = Record<string, unknown>;

/** What the core writes on a request it makes from an order or a work order; by it the request is known again. */
export const ORDER_NOTE = 'Từ đơn bán hàng ';
export const WORK_NOTE = 'Cho lệnh sản xuất ';

const EPSILON = 1e-6;
/** As the core: an order on hold is owed to nobody. */
const OPEN_ORDERS = ['approved', 'active'];
/** Not confirmed yet, a work order takes nothing and makes nothing for the core; here it is work somebody planned. */
const UNCONFIRMED = ['draft', 'returned', 'review'];
const LIVE_WORK = [...UNCONFIRMED, 'approved', 'active', 'paused'];
const DROPPED_REQUESTS = ['cancelled', 'rejected'];

export interface OrderLine {
  readonly id: string;
  readonly orderId: string;
  readonly orderNumber: string | null;
  readonly itemId: string;
  readonly itemName: string;
  readonly warehouse: string | null;
  /** Stock units in one unit of the line. */
  readonly factor: number;
  /** In the stock unit, as `left` is. */
  readonly ordered: number;
  readonly delivered: number;
  /** Still to be delivered, in the stock unit. */
  readonly left: number;
  readonly due: string | null;
  /** A service is no goods: nothing is looked for in the warehouse. */
  readonly goods: boolean;
  readonly hasBom: boolean;
}
export interface WorkOrder {
  readonly id: string;
  readonly number: string | null;
  readonly status: string;
  readonly confirmed: boolean;
  /** When it starts, as far as anybody said: its material is wanted then. */
  readonly due: string | null;
  readonly end: string | null;
  /** What it still makes, by the line of the sales order it is for. */
  readonly makes: ReadonlyMap<string, number>;
  readonly orderIds: ReadonlySet<string>;
}
export interface Request {
  readonly id: string;
  readonly number: string | null;
  readonly status: string;
  readonly tags: ReadonlySet<string>;
  readonly items: ReadonlySet<string>;
}
export interface Item {
  readonly id: string;
  readonly name: string;
  readonly uomId: string;
  readonly uom: string;
  readonly whole: boolean;
  /** Where it is kept, said on the item. */
  readonly home: string | null;
}
export interface Balance {
  /** The undelivered lines of every open order. */
  readonly lines: readonly OrderLine[];
  readonly work: ReadonlyMap<string, WorkOrder>;
  readonly requests: readonly Request[];
  readonly items: ReadonlyMap<string, Item>;
  /** Who gets what, by item. */
  readonly shares: ReadonlyMap<string, readonly Share[]>;
  /** What there is and what is coming, by item. */
  readonly supplies: ReadonlyMap<string, readonly Supply[]>;
  /** What the lines with a BOM still need made that no work order makes, in the stock unit. */
  readonly toMake: ReadonlyMap<string, number>;
  /** By line, what the work orders not cancelled bring for it, those done as well: the core's own count. */
  readonly worked: ReadonlyMap<string, LineWork>;
}

export const orderTag = (id: string): string => `salesOrder:${id}`;
export const workTag = (id: string): string => `workOrder:${id}`;
const lineTag = (id: string): string => `line:${id}`;

const unique = (values: readonly (string | null)[]): string[] => [
  ...new Set(values.filter((value): value is string => Boolean(value))),
];

async function rowsIn(
  tx: DatabaseConnection,
  table: string,
  columns: readonly string[],
  column: string,
  values: readonly string[],
): Promise<Row[]> {
  if (!values.length) return [];
  return tx.query
    .selectFrom(table)
    .select([...columns])
    .where(column, 'in', [...values])
    .execute<Row>();
}
const byId = (rows: readonly Row[]): Map<string, Row> =>
  new Map(rows.map((row) => [String(row.id), row]));

async function openLines(tx: DatabaseConnection): Promise<OrderLine[]> {
  const orders = byId(
    await tx.query
      .selectFrom('salesOrders')
      .select(['id', 'number', 'deliveryDate', 'skipDeliveryNote'])
      .where('status', 'in', OPEN_ORDERS)
      .execute<Row>(),
  );
  const rows = await rowsIn(
    tx,
    'salesOrderItems',
    [
      'id',
      'documentId',
      'itemCode',
      'itemName',
      'warehouse',
      'qty',
      'deliveredQty',
      'invoicedQty',
      'conversionFactor',
      'deliveryDate',
      'sort',
    ],
    'documentId',
    [...orders].flatMap(([id, row]) =>
      flag(row.skipDeliveryNote) ? [] : [id],
    ),
  );
  const itemIds = unique(rows.map((row) => text(row.itemCode)));
  const items = byId(
    await rowsIn(tx, 'items', ['id', 'isStockItem'], 'id', itemIds),
  );
  const boms = new Set(
    itemIds.length
      ? (
          await tx.query
            .selectFrom('boms')
            .select(['itemId'])
            .where('itemId', 'in', itemIds)
            .where('status', '=', 'approved')
            .where('isActive', '=', true)
            .where('isDefault', '=', true)
            .execute<Row>()
        ).map((row) => String(row.itemId))
      : [],
  );
  return rows
    .sort((a, b) => numberOf(a.sort) - numberOf(b.sort))
    .flatMap((row): OrderLine[] => {
      const itemId = text(row.itemCode);
      const order = orders.get(String(row.documentId));
      if (!itemId || !order) return [];
      const goods = flag(items.get(itemId)?.isStockItem);
      const factor = numberOf(row.conversionFactor) || 1;
      // The stock ledger never hears of a service: the invoice behind its slip says it is done.
      const gone = goods
        ? numberOf(row.deliveredQty)
        : Math.max(numberOf(row.deliveredQty), numberOf(row.invoicedQty));
      const left = roundTo((numberOf(row.qty) - gone) * factor, 6);
      if (left <= EPSILON) return [];
      return [
        {
          id: String(row.id),
          orderId: String(row.documentId),
          orderNumber: text(order.number),
          itemId,
          itemName: text(row.itemName) ?? '',
          warehouse: text(row.warehouse),
          factor,
          ordered: roundTo(numberOf(row.qty) * factor, 6),
          delivered: roundTo(gone * factor, 6),
          left,
          due: dateText(row.deliveryDate) ?? dateText(order.deliveryDate),
          goods,
          hasBom: boms.has(itemId),
        },
      ];
    });
}

interface WorkNeed {
  readonly orderId: string;
  readonly itemId: string;
  readonly need: number;
}

/** The work orders not finished: what each makes for which line, and the material it still has to take. */
async function openWork(tx: DatabaseConnection): Promise<{
  readonly orders: Map<string, WorkOrder>;
  readonly needs: readonly WorkNeed[];
  readonly shops: ReadonlySet<string>;
}> {
  const heads = await tx.query
    .selectFrom('workOrders')
    .select([
      'id',
      'number',
      'status',
      'qty',
      'producedQty',
      'processLossQty',
      'salesOrderId',
      'salesOrderLineId',
      'skipTransfer',
      'plannedStartDate',
      'expectedEndDate',
      'wipWarehouseId',
    ])
    .where('status', 'in', LIVE_WORK)
    .execute<Row>();
  const ids = heads.map((head) => String(head.id));
  const links = await rowsIn(
    tx,
    PRODUCT_ORDERS,
    ['documentId', 'productId', 'salesOrderLineId', 'qty', 'sort'],
    'documentId',
    ids,
  );
  const products = byId(
    await rowsIn(
      tx,
      PRODUCTS,
      ['id', 'producedQty', 'processLossQty'],
      'id',
      unique(links.map((link) => text(link.productId))),
    ),
  );
  const linkLines = byId(
    await rowsIn(
      tx,
      'salesOrderItems',
      ['id', 'documentId', 'deliveryDate'],
      'id',
      unique(links.map((link) => text(link.salesOrderLineId))),
    ),
  );
  const linkDays = byId(
    await rowsIn(
      tx,
      'salesOrders',
      ['id', 'deliveryDate'],
      'id',
      unique([...linkLines.values()].map((row) => text(row.documentId))),
    ),
  );
  const linkDue = (link: Row): string => {
    const line = linkLines.get(String(link.salesOrderLineId));
    return (
      dateText(line?.deliveryDate) ??
      dateText(linkDays.get(String(line?.documentId))?.deliveryDate) ??
      '9999-12-31'
    );
  };
  // One finished good is made for several lines: what came out of it is theirs once, the first due first, as the core shares it.
  const left = new Map<Row, number>();
  const gone = new Map(
    [...products].map(([id, row]) => [
      id,
      numberOf(row.producedQty) + numberOf(row.processLossQty),
    ]),
  );
  for (const link of [...links].sort(
    (a, b) =>
      linkDue(a).localeCompare(linkDue(b)) ||
      numberOf(a.sort) - numberOf(b.sort),
  )) {
    const key = String(link.productId);
    const took = Math.min(gone.get(key) ?? 0, numberOf(link.qty));
    gone.set(key, (gone.get(key) ?? 0) - took);
    left.set(link, Math.max(roundTo(numberOf(link.qty) - took, 6), 0));
  }
  const orders = new Map(
    heads.map((head): [string, WorkOrder] => {
      const id = String(head.id);
      const makes = new Map<string, number>();
      const own = text(head.salesOrderLineId);
      if (own)
        makes.set(
          own,
          Math.max(
            roundTo(
              numberOf(head.qty) -
                numberOf(head.producedQty) -
                numberOf(head.processLossQty),
              6,
            ),
            0,
          ),
        );
      const orderIds = new Set(unique([text(head.salesOrderId)]));
      for (const link of links) {
        const lineId = text(link.salesOrderLineId);
        if (link.documentId !== head.id || !lineId) continue;
        makes.set(lineId, (makes.get(lineId) ?? 0) + (left.get(link) ?? 0));
        const orderId = text(linkLines.get(lineId)?.documentId);
        if (orderId) orderIds.add(orderId);
      }
      const status = String(head.status);
      return [
        id,
        {
          id,
          number: text(head.number),
          status,
          confirmed: !UNCONFIRMED.includes(status),
          due:
            dateText(head.plannedStartDate) ?? dateText(head.expectedEndDate),
          end: dateText(head.expectedEndDate),
          makes,
          orderIds,
        },
      ];
    }),
  );
  const skips = new Set(
    heads
      .filter((head) => flag(head.skipTransfer))
      .map((head) => String(head.id)),
  );
  const rows = await rowsIn(
    tx,
    'workOrderItems',
    [
      'documentId',
      'itemId',
      'requiredStockQty',
      'transferredQty',
      'consumedQty',
      'includeItemInManufacturing',
    ],
    'documentId',
    // As the core: one on hold reserves nothing.
    [...orders.values()].flatMap(({ id, status }) =>
      status === 'paused' ? [] : [id],
    ),
  );
  const needs = rows.flatMap((row): WorkNeed[] => {
    const orderId = String(row.documentId);
    const itemId = text(row.itemId);
    const need = roundTo(
      numberOf(row.requiredStockQty) -
        numberOf(skips.has(orderId) ? row.consumedQty : row.transferredQty),
      6,
    );
    // Left unsaid, a material is used; only a plain no leaves it out.
    const used =
      row.includeItemInManufacturing === null ||
      row.includeItemInManufacturing === undefined ||
      flag(row.includeItemInManufacturing);
    return itemId && used && need > EPSILON ? [{ orderId, itemId, need }] : [];
  });
  return {
    orders,
    needs,
    shops: new Set(unique(heads.map((head) => text(head.wipWarehouseId)))),
  };
}

/** The requests to buy that still stand, drafts too: somebody has asked, whether or not it was sent on. */
async function openRequests(
  tx: DatabaseConnection,
  lines: readonly OrderLine[],
  work: ReadonlyMap<string, WorkOrder>,
): Promise<{
  /** The closed ones too: nothing more is coming for them, but what came in is still for whoever asked. */
  readonly requests: Request[];
  readonly drafts: Row[];
}> {
  const heads = (
    await tx.query
      .selectFrom('materialRequests')
      .select(['id', 'number', 'status', 'remarks', 'autoReorder', 'purpose'])
      .where('status', 'not in', DROPPED_REQUESTS)
      .execute<Row>()
  ).filter((head) => head.purpose === 'purchase');
  const rows = await rowsIn(
    tx,
    'materialRequestItems',
    [
      'documentId',
      'itemCode',
      'stockQty',
      'warehouse',
      'scheduleDate',
      'workOrder',
    ],
    'documentId',
    heads.map((head) => String(head.id)),
  );
  const orderOf = new Map(
    lines.map((line) => [`${ORDER_NOTE}${line.orderNumber}`, line.orderId]),
  );
  const workOf = new Map(
    [...work.values()].map((one) => [`${WORK_NOTE}${one.number}`, one.id]),
  );
  const own = new Map<string, Row[]>();
  for (const row of rows)
    own.set(String(row.documentId), [
      ...(own.get(String(row.documentId)) ?? []),
      row,
    ]);
  const requests = heads.map((head): Request => {
    const id = String(head.id);
    const note = text(head.remarks) ?? '';
    const held = own.get(id) ?? [];
    const orderId = orderOf.get(note);
    const works = unique([
      workOf.get(note) ?? null,
      ...held.map((row) => text(row.workOrder)),
    ]);
    return {
      id,
      number: text(head.number),
      status: String(head.status),
      tags: new Set([
        ...(orderId ? [orderTag(orderId)] : []),
        ...works.map(workTag),
      ]),
      items: new Set(held.map((row) => String(row.itemCode))),
    };
  });
  // The core counts a request from "Chờ duyệt" on, and a draft only when the night wrote it (`stock/usable.ts`).
  const drafts = heads
    .filter(
      (head) =>
        ['draft', 'returned'].includes(String(head.status)) &&
        !flag(head.autoReorder),
    )
    .flatMap((head) => own.get(String(head.id)) ?? []);
  return { requests, drafts };
}

/**
 * Everything the open orders and the unfinished work orders need, against what there is and what is coming. `only` leaves the
 * other lines of one order out of what material is counted for. Read anew each time: nothing is stored.
 */
export async function balanceOf(
  tx: DatabaseConnection,
  only?: { readonly orderId: string; readonly lineIds: readonly string[] },
): Promise<Balance> {
  const lines = await openLines(tx);
  const { orders: work, needs, shops } = await openWork(tx);
  const { requests: asked, drafts } = await openRequests(tx, lines, work);
  const requests = asked.filter(({ status }) => status !== 'closed');
  const settings = await tx.query
    .selectFrom('manufacturingSettings')
    .select(['defaultWipWarehouseId'])
    .where('id', '=', 'main')
    .executeTakeFirst<Row>();
  const wip = new Set([
    ...shops,
    ...unique([text(settings?.defaultWipWarehouseId)]),
  ]);

  // The BOMs of what the orders sell, one level deep, as the core's own request takes them apart.
  const made = unique(
    lines.map((line) => (line.hasBom && line.goods ? line.itemId : null)),
  );
  const boms = made.length
    ? await tx.query
        .selectFrom('boms')
        .select(['id', 'itemId', 'quantity'])
        .where('itemId', 'in', made)
        .where('status', '=', 'approved')
        .where('isActive', '=', true)
        .where('isDefault', '=', true)
        .execute<Row>()
    : [];
  const bomRows = await rowsIn(
    tx,
    'bomItems',
    ['documentId', 'itemId', 'stockQty', 'includeItemInManufacturing'],
    'documentId',
    boms.map((bom) => String(bom.id)),
  );
  const recipe = new Map(
    boms.map((bom) => [
      String(bom.itemId),
      bomRows
        .filter(
          (row) =>
            row.documentId === bom.id && flag(row.includeItemInManufacturing),
        )
        .map((row) => ({
          itemId: String(row.itemId),
          each: numberOf(row.stockQty) / (numberOf(bom.quantity) || 1),
        })),
    ]),
  );

  const itemIds = unique([
    ...lines.map((line) => line.itemId),
    ...needs.map((need) => need.itemId),
    ...bomRows.map((row) => text(row.itemId)),
  ]);
  const found = await rowsIn(
    tx,
    'items',
    ['id', 'name', 'uom', 'isStockItem', 'defaultWarehouse'],
    'id',
    itemIds,
  );
  const uomIds = unique(found.map((row) => text(row.uom)));
  const uoms = byId(await rowsIn(tx, 'uoms', ['id', 'name'], 'id', uomIds));
  const whole = await wholeUnitsOf(tx, uomIds);
  const items = new Map(
    found.map((row): [string, Item] => {
      const uomId = text(row.uom) ?? '';
      return [
        String(row.id),
        {
          id: String(row.id),
          name: text(row.name) ?? '',
          uomId,
          uom: text(uoms.get(uomId)?.name) ?? '',
          whole: whole.has(uomId),
          home: text(row.defaultWarehouse),
        },
      ];
    }),
  );
  const stocked = found
    .filter((row) => flag(row.isStockItem))
    .map((row) => String(row.id));

  // ---------------------------------------------------------------------------------------------------------- what there is
  const requestTags = new Map(requests.map((one) => [one.id, one.tags]));
  const numbers = new Map(requests.map((one) => [one.id, one.number]));
  const askedTags = new Map(asked.map((one) => [one.id, one.tags]));
  const purchases = new Map<string, Set<string>>();
  const reserved = new Map<string, Map<string, Reserved>>();
  for (const row of await rowsIn(
    tx,
    'purchaseOrderItems',
    [
      'documentId',
      'itemCode',
      'materialRequest',
      'receivedQty',
      'conversionFactor',
    ],
    'materialRequest',
    [...askedTags.keys()],
  )) {
    const item = String(row.itemCode);
    const tags = askedTags.get(String(row.materialRequest)) ?? new Set();
    if (!tags.size) continue;
    const key = `${String(row.documentId)}|${item}`;
    purchases.set(key, new Set([...(purchases.get(key) ?? []), ...tags]));
    // Counted by the slips that took it in, less those cancelled since.
    const came = roundTo(
      numberOf(row.receivedQty) * (numberOf(row.conversionFactor) || 1),
      6,
    );
    if (came <= EPSILON) continue;
    const whose = [...tags].sort().join('|');
    const own = reserved.get(item) ?? new Map<string, Reserved>();
    own.set(whose, { tags, qty: (own.get(whose)?.qty ?? 0) + came });
    reserved.set(item, own);
  }
  // Goods made for a line are that line's until they are delivered, like those bought for it. Nobody writes whether a delivery took
  // them or goods that lay there before: what is there even if it took them is kept first, for everybody, then the rest.
  const worked = await workOfLines(
    tx,
    lines.flatMap((line) => (line.goods ? [line.id] : [])),
    ANY_ORDER,
  );
  const keptOf = (
    qtyOf: (made: number, delivered: number) => number,
  ): Map<string, Reserved[]> => {
    const kept = new Map<string, Reserved[]>();
    for (const line of lines) {
      const made = worked.get(line.id)?.made ?? 0;
      const qty = roundTo(qtyOf(made, line.delivered), 6);
      if (qty > EPSILON)
        kept.set(line.itemId, [
          ...(kept.get(line.itemId) ?? []),
          { tags: new Set([lineTag(line.id)]), qty },
        ]);
    }
    return kept;
  };
  const sure = keptOf((made, delivered) => made - delivered);
  const maybe = keptOf((made, delivered) => Math.min(made, delivered));
  const none: ReadonlySet<string> = new Set();
  const supplies = new Map<string, Supply[]>();
  const put = (item: string, supply: Supply): void => {
    if (supply.qty > EPSILON)
      supplies.set(item, [...(supplies.get(item) ?? []), supply]);
  };
  const forLine = new Set(
    [...work.values()].filter((one) => one.makes.size).map((one) => one.id),
  );
  for (const part of await usableParts(tx, stocked)) {
    const base = {
      warehouse: part.warehouse,
      qty: part.qty,
      date: part.date,
    };
    const id = part.documentId ?? '';
    // What lies in the workshop was issued to a work order, which no longer asks for it.
    if (part.kind === 'onHand' && !wip.has(part.warehouse ?? ''))
      put(part.item, { ...base, kind: 'stock', paper: null, tags: none });
    else if (part.kind === 'purchase' || part.kind === 'billed')
      put(part.item, {
        ...base,
        kind: 'buying',
        paper: { type: 'purchaseOrder', id, number: part.number },
        tags: purchases.get(`${id}|${part.item}`) ?? none,
      });
    // A request to move goods between warehouses, or to issue them, brings nothing in.
    else if (part.kind === 'requested' && requestTags.has(id))
      put(part.item, {
        ...base,
        kind: 'buying',
        paper: { type: 'materialRequest', id, number: part.number },
        tags: requestTags.get(id) ?? none,
      });
    else if (part.kind === 'making' && !forLine.has(id))
      put(part.item, {
        ...base,
        kind: 'making',
        paper: { type: 'workOrder', id, number: part.number },
        tags: none,
      });
  }
  for (const row of drafts)
    put(String(row.itemCode), {
      kind: 'buying',
      warehouse: text(row.warehouse),
      qty: numberOf(row.stockQty),
      date: dateText(row.scheduleDate),
      paper: {
        type: 'materialRequest',
        id: String(row.documentId),
        number: numbers.get(String(row.documentId)) ?? null,
      },
      tags: requestTags.get(String(row.documentId)) ?? none,
    });
  const lineOf = new Map(lines.map((line) => [line.id, line]));
  for (const one of work.values())
    for (const [lineId, qty] of one.makes) {
      const line = lineOf.get(lineId);
      if (line)
        put(line.itemId, {
          kind: 'making',
          warehouse: line.warehouse,
          qty,
          date: one.due,
          paper: { type: 'workOrder', id: one.id, number: one.number },
          tags: new Set([lineTag(lineId)]),
        });
    }

  // -------------------------------------------------------------------------------------------------------- who needs what
  const demands = new Map<string, Demand[]>();
  const ask = (item: string, demand: Demand): void => {
    demands.set(item, [...(demands.get(item) ?? []), demand]);
  };
  const upTo = (item: string, qty: number): number =>
    upWhole(roundTo(qty, 6), items.get(item)?.whole ?? false);
  for (const line of lines)
    if (line.goods)
      ask(line.itemId, {
        key: lineTag(line.id),
        type: 'salesOrder',
        id: line.orderId,
        number: line.orderNumber,
        lineId: line.id,
        warehouse: line.warehouse,
        need: line.left,
        due: line.due,
        tags: new Set([lineTag(line.id), orderTag(line.orderId)]),
      });
  const workNeeds = new Map<string, WorkNeed>();
  for (const need of needs) {
    const key = `${need.orderId}|${need.itemId}`;
    workNeeds.set(key, {
      ...need,
      need: (workNeeds.get(key)?.need ?? 0) + need.need,
    });
  }
  for (const { orderId, itemId, need } of workNeeds.values()) {
    const one = work.get(orderId);
    ask(itemId, {
      key: workTag(orderId),
      type: 'workOrder',
      id: orderId,
      number: one?.number ?? null,
      lineId: null,
      warehouse: null,
      need: upTo(itemId, need),
      due: one?.due ?? null,
      tags: new Set([
        workTag(orderId),
        ...[...(one?.orderIds ?? [])].map(orderTag),
      ]),
    });
  }
  const share = (item: string): Share[] =>
    shareOut(supplies.get(item) ?? [], demands.get(item) ?? [], [
      ...(sure.get(item) ?? []),
      ...(reserved.get(item)?.values() ?? []),
      ...(maybe.get(item) ?? []),
    ]);

  // What no work order makes yet needs its material all the same: said before anybody presses "Lập lệnh sản xuất".
  const toMake = new Map<string, number>();
  const materials = new Map<string, { line: OrderLine; need: number }>();
  for (const itemId of made)
    for (const { demand, missing } of share(itemId)) {
      const line = demand.lineId ? lineOf.get(demand.lineId) : undefined;
      if (!line || missing <= EPSILON) continue;
      toMake.set(line.id, missing);
      if (only?.orderId === line.orderId && !only.lineIds.includes(line.id))
        continue;
      for (const { itemId: material, each } of recipe.get(itemId) ?? []) {
        const key = `${line.orderId}|${material}`;
        const held = materials.get(key);
        materials.set(key, {
          line:
            held && (held.line.due ?? '9999') <= (line.due ?? '9999')
              ? held.line
              : line,
          need: (held?.need ?? 0) + each * missing,
        });
      }
    }
  for (const [key, { line, need }] of materials) {
    const material = key.slice(line.orderId.length + 1);
    ask(material, {
      key: orderTag(line.orderId),
      type: 'salesOrder',
      id: line.orderId,
      number: line.orderNumber,
      lineId: null,
      warehouse: null,
      need: upTo(material, need),
      due: line.due,
      tags: new Set([orderTag(line.orderId)]),
    });
  }
  return {
    lines,
    work,
    requests,
    items,
    toMake,
    worked,
    supplies,
    shares: new Map([...demands.keys()].map((item) => [item, share(item)])),
  };
}
