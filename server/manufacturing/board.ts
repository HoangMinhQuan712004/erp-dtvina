/**
 * The overview of Sản xuất on the short screens (de-bai-tong-quan.md, "Sản xuất"). Most steps cannot be said as one filter
 * of one list, so each is worked out here from the records the person may see (the type's own list, by their view scope)
 * and handed to the shared board as an extra step. A step whose list they may not read is left out. No money at all.
 */
import type { DatabaseConnection } from '@nocobase/db';

import { upWhole, wholeUnitsOf } from '../catalogs/uom.js';
import type { DocumentRegistry } from '../documents/registry.js';
import type { DocumentCaller, DocumentService } from '../documents/service.js';
import { DocumentError } from '../documents/values.js';
import type { WorkGate } from '../process/work.js';
import { viewable, type ExtraStep, type StepRow } from '../home-board/board.js';
import { previousRows } from './job-card.js';
import { numberOf } from './material-common.js';
import { readManufacturingSettings } from './settings.js';
import { materialsOfOrders } from './work-order-papers.js';
import { usableParts } from '../stock/usable.js';
import { workItemsByOrder } from './work-order-sales.js';
import { draftAsk, draftAskRows } from '../purchasing/request-drafts.js';

interface Shortage {
  qty: number;
  date: string | null;
  orders: string[];
  /** The order a row opens for who may not open the draft asking for it. */
  orderId: string;
  uomId?: string;
  /** The warehouses the orders take the item from; none: any. */
  places: Set<string>;
}

interface Supply {
  /** Still short in the workshop, what is coming included. */
  readonly qty: number;
  /** Left to ask for. */
  readonly rest: number;
  readonly supply: NonNullable<StepRow['supply']>;
  /** A draft the person may open already asks for it. */
  readonly draft?: boolean;
  /** A draft the person may not open asks for it. */
  readonly closed?: boolean;
  /** The paper to open when nothing is left to ask for, or the draft. */
  readonly open?: { readonly key: string; readonly to: string };
}

const PAPERS: Readonly<Record<string, string>> = {
  materialRequest: '/purchasing/material-requests',
  purchaseOrder: '/purchasing/purchase-orders',
  purchaseInvoice: '/purchasing/purchase-invoices',
  stockEntry: '/stock/entries',
};

/**
 * Of each shortage, what is already coming and what is asked for and not ordered, as "Hàng sắp hết" counts them (a draft, a
 * refused, a cancelled or a closed paper counts for nothing). The sum of the orders is rounded once for a unit counted whole.
 */
async function supplyOf(
  connection: DatabaseConnection,
  short: ReadonlyMap<string, Shortage>,
  readableOf: (type: string, ids: readonly string[]) => Promise<Row[]>,
): Promise<Map<string, Supply>> {
  const out = new Map<string, Supply>();
  if (!short.size) return out;
  const whole = await wholeUnitsOf(
    connection,
    [...short.values()].map((held) => held.uomId),
  );
  const drafts = await draftAskRows(connection, [...short.keys()]);
  const unsent = new Set(drafts.map((row) => row.id));
  const parts = (await usableParts(connection, [...short.keys()])).filter(
    // A draft the night made counts for the next night, never as "asked for" on a screen (#270).
    (part) => !(part.kind === 'requested' && unsent.has(part.documentId ?? '')),
  );
  const mine = parts.filter((part) => {
    const places = short.get(part.item)?.places;
    return (
      part.qty > 0 &&
      (!part.warehouse || !places?.size || places.has(part.warehouse))
    );
  });
  const readable = new Set<string>();
  for (const type of Object.keys(PAPERS)) {
    const ids = [
      ...new Set(
        mine
          .filter((part) => part.documentType === type && part.documentId)
          .map((part) => part.documentId!),
      ),
    ];
    if (!ids.length) continue;
    for (const record of await readableOf(type, ids))
      readable.add(String(record.id));
  }
  const openable = new Set(
    drafts.length
      ? (await readableOf('materialRequest', [...unsent])).map((row) =>
          String(row.id),
        )
      : [],
  );
  for (const [itemId, held] of short) {
    const counted = whole.has(held.uomId ?? '');
    const qty = upWhole(held.qty, counted);
    let rest = qty;
    const supply: NonNullable<StepRow['supply']>[number][] = [];
    let open: Supply['open'];
    for (const [kind, kinds] of [
      ['coming', ['purchase', 'billed', 'transit']],
      ['asked', ['requested']],
    ] as const) {
      const found = mine.filter(
        (part) =>
          part.item === itemId &&
          (kinds as readonly string[]).includes(part.kind),
      );
      const covered = upWhole(
        Math.min(
          rest,
          found.reduce((sum, part) => sum + part.qty, 0),
        ),
        counted,
      );
      if (!(covered > 0)) continue;
      rest = round(Math.max(rest - covered, 0));
      const papers = new Map(
        found
          .filter((part) => part.number && part.documentType)
          .map((part) => [
            part.documentId,
            {
              number: part.number!,
              ...(readable.has(part.documentId!)
                ? { to: `${PAPERS[part.documentType!]}/${part.documentId}` }
                : {}),
            },
          ]),
      );
      supply.push({ kind, qty: covered, papers: [...papers.values()] });
      const first = [...papers.values()].find((paper) => paper.to);
      // The request still waiting is opened before the order on its way.
      if (first?.to)
        open = {
          key: kind === 'asked' ? 'openRequest' : 'openPurchase',
          to: first.to,
        };
    }
    const draft = draftAsk(
      drafts.filter(
        (row) =>
          row.item === itemId &&
          (!row.warehouse ||
            !held.places.size ||
            held.places.has(row.warehouse)),
      ),
      openable,
    );
    if (draft && rest > 0) {
      const to = draft.id ? `${PAPERS.materialRequest}/${draft.id}` : undefined;
      supply.push({
        kind: 'draft',
        qty: draft.qty,
        papers: [
          { number: draft.number ?? draft.maker ?? '', ...(to ? { to } : {}) },
        ],
      });
      // The draft is opened and added to, never written twice.
      if (to) open = { key: 'openDraft', to };
    }
    out.set(itemId, {
      qty,
      rest: upWhole(rest, counted),
      supply,
      open,
      draft: Boolean(draft?.id) && rest > 0,
      closed: Boolean(draft) && !draft?.id,
    });
  }
  return out;
}

export interface ManufacturingBoardDeps {
  readonly documents: DocumentService;
  readonly registry: DocumentRegistry;
  readonly connection: DatabaseConnection;
  /** Who has each order's issue or receipt; left out, no card names anyone. */
  readonly work?: WorkGate;
}

type Row = Record<string, unknown>;

const ROWS = 5;
/** ponytail: the board reads at most this many records of a list; a workshop with more open orders needs filterable progress fields. */
const READ = 100;

const text = (value: unknown): string =>
  typeof value === 'string' || typeof value === 'number' ? String(value) : '';
const num = (value: unknown): number => Number(value ?? 0) || 0;
const round = (value: number): number => Math.round(value * 1e6) / 1e6;
const day = (value: unknown): string | null =>
  value instanceof Date
    ? value.toISOString().slice(0, 10)
    : text(value).slice(0, 10) || null;

const denied = (error: unknown): boolean =>
  error instanceof DocumentError &&
  (error.reason === 'ACTION_DENIED' || error.reason === 'FIELD_NOT_ALLOWED');

async function names(
  connection: DatabaseConnection,
  table: 'items' | 'uoms' | 'customers' | 'workstations' | 'operations',
  ids: readonly unknown[],
): Promise<Map<string, Row>> {
  const wanted = [...new Set(ids.map(text).filter(Boolean))];
  if (!wanted.length) return new Map();
  const rows = await connection.query
    .selectFrom(table)
    .select(table === 'items' ? ['id', 'name', 'imageFileId'] : ['id', 'name'])
    .where('id', 'in', wanted)
    .execute<Row>();
  return new Map(rows.map((row) => [String(row.id), row]));
}

/** For the orders of several items: the first item, how many more, and how far they are, counted in items. */
async function goodsOfOrders(
  connection: DatabaseConnection,
  ids: readonly string[],
): Promise<Map<string, Goods>> {
  const found = new Map<string, Goods>();
  if (!ids.length) return found;
  const rows = await connection.query
    .selectFrom('workOrderProducts')
    .select(['documentId', 'itemId', 'qty', 'producedQty', 'processLossQty'])
    .where('documentId', 'in', [...ids])
    .orderBy('sort')
    .execute<Row>();
  for (const row of rows) {
    const done =
      numberOf(row.producedQty) + numberOf(row.processLossQty) >=
      numberOf(row.qty)
        ? 1
        : 0;
    const held = found.get(String(row.documentId));
    if (held) {
      held.more += 1;
      held.done += done;
    } else
      found.set(String(row.documentId), {
        itemId: String(row.itemId),
        more: 0,
        done,
      });
  }
  return found;
}

interface Goods {
  readonly itemId: string;
  more: number;
  /** Items fully made. */
  done: number;
}

/** What a row says before the names are looked up. */
interface Draft {
  /** Who the card's work is assigned to, when it is not the reader. */
  holder?: string;
  /** The part of the step the row stands in; rows are kept together by it. */
  readonly group?: string;
  readonly id: string;
  readonly number: string;
  readonly date: string | null;
  /** Whether the date is a day to be done by. */
  readonly due?: boolean;
  readonly itemId?: string;
  readonly more?: number;
  readonly qty?: number | null;
  readonly uomId?: string;
  readonly party?: string | null;
  readonly note?: string;
  readonly place?: string;
  readonly received?: { readonly done: number; readonly of: number };
  readonly supply?: StepRow['supply'];
  readonly to: string;
  action: {
    readonly key: string;
    readonly to: string;
    readonly needs?: string;
  } | null;
}

async function rowsOf(
  connection: DatabaseConnection,
  step: string,
  drafts: readonly Draft[],
  today: string,
): Promise<StepRow[]> {
  const shown = [...drafts]
    .sort(
      (a, b) =>
        (a.group ?? '').localeCompare(b.group ?? '') ||
        (a.date ?? '9999').localeCompare(b.date ?? '9999'),
    )
    .slice(0, ROWS);
  const items = await names(
    connection,
    'items',
    shown.map((row) => row.itemId),
  );
  const uoms = await names(
    connection,
    'uoms',
    shown.map((row) => row.uomId),
  );
  return shown.map((row) => {
    const item = row.itemId ? items.get(row.itemId) : undefined;
    return {
      step,
      id: row.id,
      number: row.number,
      date: row.date,
      late:
        row.due && row.date && row.date < today
          ? Math.round((Date.parse(today) - Date.parse(row.date)) / 86_400_000)
          : 0,
      party: row.party ?? null,
      item: item
        ? {
            id: String(item.id),
            name: String(item.name),
            imageFileId: text(item.imageFileId) || null,
            more: row.more ?? 0,
          }
        : null,
      qty: row.qty ?? null,
      uom: row.uomId ? text(uoms.get(row.uomId)?.name) || null : null,
      ...(row.note ? { note: row.note } : {}),
      ...(row.group ? { group: row.group } : {}),
      ...(row.holder ? { holder: row.holder } : {}),
      ...(row.place ? { warehouse: row.place } : {}),
      ...(row.received ? { received: row.received } : {}),
      ...(row.supply?.length ? { supply: row.supply } : {}),
      to: row.to,
      action: row.action,
    };
  });
}

/**
 * The operations some of which is confirmed with no card being worked, that may be carried on with now: the confirmed card that
 * left some stands for each, its page has the button.
 */
async function restOfOperations(
  { connection, documents }: ManufacturingBoardDeps,
  caller: DocumentCaller,
  orders: readonly Row[],
): Promise<Row[]> {
  if (!orders.length) return [];
  const cards = await connection.query
    .selectFrom('jobCards')
    .select([
      'id',
      'number',
      'status',
      'workOrderId',
      'workOrderOperationId',
      'operationId',
      'workstationId',
      'pendingQty',
    ])
    .where(
      'workOrderId',
      'in',
      orders.map((order) => String(order.id)),
    )
    .where('status', '!=', 'cancelled')
    .execute<Row>();
  const left = orders.flatMap((order) => {
    const lines = order.lines as Record<string, Row[]> | undefined;
    const rows = lines?.operations ?? [];
    return rows.flatMap((row) => {
      const mine = cards.filter(
        (card) => text(card.workOrderOperationId) === text(row.id),
      );
      const from = mine.find((card) => numberOf(card.pendingQty) > 0);
      if (
        !from ||
        text(row.status) === 'completed' ||
        mine.some((card) => text(card.status) !== 'approved')
      )
        return [];
      // An order of several items: an operation waits only for those of its own finished good.
      const product = lines?.products?.find(
        (one) => text(one.id) === text(row.workOrderProductId),
      );
      const previous = previousRows(
        {
          operations: rows.filter(
            (one) =>
              text(one.workOrderProductId) === text(row.workOrderProductId),
          ),
        },
        row.sequence === null ? null : numberOf(row.sequence),
      );
      const handed = previous.length
        ? Math.min(...previous.map((one) => numberOf(one.completedQty)))
        : numberOf(product ? product.qty : order.qty);
      return handed > numberOf(row.completedQty) + numberOf(row.processLossQty)
        ? [from]
        : [];
    });
  });
  const seen = await documents.viewable(
    caller,
    'jobCard',
    left.map((card) => String(card.id)),
  );
  return left.filter((card) => seen.has(String(card.id)));
}

export async function manufacturingExtras(
  deps: ManufacturingBoardDeps,
  caller: DocumentCaller,
  today: string,
  closed: {
    readonly has: (
      key: 'sales' | 'salesOrdering' | 'purchasing' | 'fullEntry',
    ) => boolean;
  },
  /**
   * The overview of Kho: only `issue` and `receive` are worked out (the other steps cost most of the time of this board),
   * and an order waiting for material counts as late there; Sản xuất counts it once, under its orders.
   */
  forStore = false,
): Promise<ExtraStep[]> {
  const { documents, connection, registry } = deps;
  const settings = await readManufacturingSettings(connection);

  /** The records of one list the person may see, each as they read it; `null`: the list is not theirs. */
  const listed = async (
    type: string,
    filter: readonly object[],
    read = true,
  ): Promise<{ total: number; records: Row[] } | null> => {
    if (!(await viewable(deps, caller, type))) return null;
    try {
      const page = await documents.list(caller, type, {
        filter: [...filter] as never,
        limit: READ,
        count: true,
      });
      // All at once: one read of the records and one per line table, however many wait.
      const records: Row[] = read
        ? await documents.getMany(
            caller,
            type,
            page.items.map((item) => String(item.id)),
          )
        : page.items;
      return { total: page.total ?? records.length, records };
    } catch (error) {
      if (denied(error)) return null;
      throw error;
    }
  };
  const may = async (type: string): Promise<boolean> => {
    const target = registry.get(type);
    return (
      !!target &&
      (await documents.roleScope(caller, target, 'create')) !== false
    );
  };
  const status = (values: readonly string[]) => [
    { field: 'status', op: 'in', value: values },
  ];
  const listTo = (path: string, filter: readonly object[]): string =>
    `${path}?${new URLSearchParams({ filter: JSON.stringify(filter) }).toString()}`;
  const extras: ExtraStep[] = [];
  const add = async (
    key: string,
    drafts: readonly Draft[],
    list: string,
    {
      counted = true,
      count = drafts.length,
    }: { counted?: boolean; count?: number } = {},
  ): Promise<void> => {
    const late = drafts.filter(
      (row) => row.due && row.date && row.date < today,
    ).length;
    extras.push({
      key,
      counted,
      count,
      late,
      list,
      rows: await rowsOf(connection, key, drafts, today),
    });
  };
  const open = status(['approved', 'active', 'paused']);

  // 1. Sales orders with something to make and no work order for it yet.
  const canMake =
    (await may('workOrder')) && (await viewable(deps, caller, 'workOrder'));
  if (
    !forStore &&
    !closed.has('sales') &&
    !closed.has('salesOrdering') &&
    canMake
  ) {
    const orders = await listed(
      'salesOrder',
      status(['approved', 'active']),
      false,
    );
    if (orders) {
      const drafts: Draft[] = [];
      const customers = await names(
        connection,
        'customers',
        orders.records.map((row) => row.customer),
      );
      const toMake = await workItemsByOrder(
        connection,
        orders.records.map((row) => String(row.id)),
        false,
      );
      for (const order of orders.records) {
        const id = String(order.id);
        const lines = toMake.get(id) ?? [];
        const line = lines[0];
        if (!line) continue;
        const date = day(order.deliveryDate);
        drafts.push({
          id,
          number: text(order.number),
          date,
          due: true,
          party: text(customers.get(text(order.customer))?.name) || null,
          itemId: line.itemId,
          more: lines.length - 1,
          qty: line.pendingQty,
          uomId: line.uomId ?? undefined,
          note: line.bomNumber ?? undefined,
          to: `/sales/orders/${id}`,
          action: {
            key: 'makeOrder',
            // The person ticks what to make in the box of the sales order.
            to: `/manufacturing/work-orders?make=${encodeURIComponent(id)}`,
          },
        });
      }
      await add('sales', drafts, '/sales/orders');
    }
  }

  // 2, 3 and the two side steps under them all come from the open work orders.
  const running = await listed('workOrder', open);
  const [canIssue, canReceive, canBuy] = [
    await may('manufactureTransfer'),
    await may('manufactureEntry'),
    !closed.has('purchasing') && (await may('materialRequest')),
  ];
  if (running) {
    const orders: Draft[] = [];
    const waiting: Draft[] = [];
    const short = new Map<string, Shortage>();
    const materials = await materialsOfOrders(
      connection,
      running.records.map((order) => String(order.id)),
    );
    const goods = await goodsOfOrders(
      connection,
      running.records.map((order) => String(order.id)),
    );
    for (const order of running.records) {
      const id = String(order.id);
      const rows = materials.get(id) ?? [];
      const date = day(order.expectedEndDate);
      const pending = rows.filter((row) => row.pending > 0);
      const missing = rows.filter((row) => row.short > 0);
      for (const row of rows.filter((one) => one.bare > 0)) {
        const held = short.get(row.itemId) ?? {
          qty: 0,
          date: null,
          orders: [],
          orderId: id,
          uomId: row.uomId ?? undefined,
          places: new Set<string>(),
        };
        held.qty = round(held.qty + row.bare);
        if (row.sourceWarehouseId) held.places.add(row.sourceWarehouseId);
        if (!held.orders.includes(text(order.number)))
          held.orders.push(text(order.number));
        if (date && (!held.date || date < held.date)) held.date = date;
        short.set(row.itemId, held);
      }
      const good = goods.get(id);
      const made = num(order.producedQty);
      const qty = num(order.qty);
      const state = !pending.length
        ? 'issued'
        : missing.length
          ? `short:${missing.length}`
          : 'enough';
      // What has been issued is used up: the order waits for material again.
      const waits = pending.length > 0 && made <= 0;
      const action = waits
        ? canIssue && !missing.length
          ? {
              key: 'issue',
              to: `/manufacturing/transfers/new?source=workOrder:${id}`,
            }
          : { key: 'viewOrder', to: `/manufacturing/work-orders/${id}` }
        : canReceive
          ? {
              key: 'receiveMade',
              to: `/manufacturing/entries/new?source=workOrder:${id}`,
            }
          : { key: 'viewOrder', to: `/manufacturing/work-orders/${id}` };
      const row: Draft = {
        id,
        number: text(order.number),
        date,
        due: true,
        itemId: good?.itemId ?? text(order.itemId),
        more: good?.more,
        qty,
        uomId: text(order.uomId),
        note: state,
        group: waits ? 'waiting' : 'running',
        // Items of different units cannot be added up: the items fully made are counted instead.
        received:
          good && !text(order.uomId)
            ? { done: good.done, of: good.more + 1 }
            : { done: made, of: qty },
        to: `/manufacturing/work-orders/${id}`,
        action,
      };
      orders.push(row);
      if (pending.length) waiting.push(row);
    }
    // A card whose work is someone else's names them, and offers its paper only to who may still write it.
    for (const [key, target] of [
      ['issue', 'manufactureTransfer'],
      ['receiveMade', 'manufactureEntry'],
    ] as const) {
      const rows = orders.filter((row) =>
        target === 'manufactureTransfer'
          ? row.group === 'waiting'
          : row.group === 'running',
      );
      const held = await deps.work?.holders?.(
        caller.userId,
        'workOrder',
        rows.map((row) => row.id),
        target,
      );
      for (const row of rows) {
        const one = held?.get(row.id);
        if (!one) continue;
        if (one.holder) row.holder = one.holder;
        if (!one.may && row.action?.key === key)
          row.action = {
            key: 'viewOrder',
            to: `/manufacturing/work-orders/${row.id}`,
          };
      }
    }
    // `waiting` also lists orders already made in part, whose issue is held the same way.
    const issueHeld = await deps.work?.holders?.(
      caller.userId,
      'workOrder',
      waiting.map((row) => row.id),
      'manufactureTransfer',
    );
    if (!forStore)
      await add('orders', orders, listTo('/manufacturing/work-orders', open), {
        count: running.total,
      });
    // Late orders are counted once, under `orders`.
    await add(
      'issue',
      waiting.map((row) => ({
        ...row,
        due: forStore,
        holder: issueHeld?.get(row.id)?.holder,
        action:
          canIssue &&
          issueHeld?.get(row.id)?.may !== false &&
          !row.note?.startsWith('short')
            ? {
                key: 'issue',
                to: `/manufacturing/transfers/new?source=workOrder:${row.id}`,
              }
            : { key: 'open', to: row.to },
      })),
      listTo('/manufacturing/work-orders', open),
    );
    const supplied = forStore
      ? new Map<string, Supply>()
      : await supplyOf(connection, short, async (type, ids) =>
          // A paper the person may not see keeps its number, without a link.
          (await viewable(deps, caller, type))
            ? documents.getMany(caller, type, ids).catch((error: unknown) => {
                if (denied(error)) return [];
                throw error;
              })
            : [],
        );
    // Buying's pages are closed to who may not view requests: the row then opens the work order (#270).
    const asks = await viewable(deps, caller, 'materialRequest');
    if (!forStore)
      await add(
        'short',
        [...short].map(([itemId, held]) => {
          const found = supplied.get(itemId);
          const qty = found?.qty ?? held.qty;
          const rest = found?.rest ?? qty;
          const open = found?.open;
          return {
            id: itemId,
            number: held.orders.slice(0, 3).join(', '),
            date: held.date,
            itemId,
            qty,
            uomId: held.uomId,
            supply: found?.supply,
            to:
              asks && !found?.closed
                ? '/purchasing/material-requests'
                : `/manufacturing/work-orders/${held.orderId}`,
            // All of it asked for or coming: the button opens that paper instead of asking twice.
            action:
              rest > 0 && !found?.draft
                ? canBuy
                  ? {
                      key: 'request',
                      to: `/purchasing/material-requests/new?item=${itemId}&qty=${rest}`,
                    }
                  : null
                : open
                  ? open
                  : null,
          };
        }),
        '/purchasing/material-requests',
        { counted: false },
      );
  }

  // 4. Operations waiting for a worker.
  // With the short forms the operations are always worked on job cards (work-order.ts, `shortEntry`).
  if (
    !forStore &&
    (settings.enableOperationsAndJobCards || closed.has('fullEntry'))
  ) {
    const cards = await listed('jobCard', [
      ...status(['draft']),
      { field: 'workStatus', op: 'in', value: ['open', 'onHold'] },
    ]);
    if (cards) {
      const rest = await restOfOperations(deps, caller, running?.records ?? []);
      const operations = await names(
        connection,
        'operations',
        [...rest, ...cards.records].map((row) => row.operationId),
      );
      const stations = await names(
        connection,
        'workstations',
        [...rest, ...cards.records].map((row) => row.workstationId),
      );
      const orderOf = new Map<string, Row>(
        (running?.records ?? []).map((order) => [String(order.id), order]),
      );
      // Whoever may open the card but not the work order still reads which product it is for and by when: that is on the
      // card's own paper (the name of the item and the day, no money, no way into the order). The link to the order may not
      // come with the card they read, so it is looked up here.
      const orderIdOf = new Map<string, string>(
        cards.records.map((card) => [String(card.id), text(card.workOrderId)]),
      );
      const unknown = cards.records
        .filter((card) => !orderIdOf.get(String(card.id)))
        .map((card) => String(card.id));
      if (unknown.length)
        for (const link of await connection.query
          .selectFrom('jobCards')
          .select(['id', 'workOrderId'])
          .where('id', 'in', unknown)
          .execute<Row>())
          orderIdOf.set(String(link.id), text(link.workOrderId));
      const missing = [
        ...new Set(
          [...orderIdOf.values()].filter((id) => id && !orderOf.has(id)),
        ),
      ];
      if (missing.length)
        for (const order of await connection.query
          .selectFrom('workOrders')
          .select(['id', 'itemId', 'expectedEndDate'])
          .where('id', 'in', missing)
          .execute<Row>())
          orderOf.set(String(order.id), order);
      await add(
        'jobCards',
        [...rest, ...cards.records].map((card) => {
          const id = String(card.id);
          const order = orderOf.get(
            text(card.workOrderId) || orderIdOf.get(String(card.id)) || '',
          );
          return {
            id,
            number: text(card.number),
            date: day(order?.expectedEndDate),
            itemId: text(card.itemId) || text(order?.itemId),
            party: text(operations.get(text(card.operationId))?.name) || null,
            place: text(stations.get(text(card.workstationId))?.name),
            to: `/manufacturing/job-cards/${id}`,
            // A confirmed card stands here for what it left to be made.
            action:
              text(card.status) === 'approved'
                ? {
                    key: 'carryOn',
                    to: `/manufacturing/job-cards/${id}`,
                    needs: 'jobCard:create',
                  }
                : {
                    key: 'start',
                    to: `/manufacturing/job-cards/${id}`,
                    needs: 'jobCard:update',
                  },
          };
        }),
        '/manufacturing/job-cards?tab=open',
        { count: cards.total + rest.length },
      );
    }
  }

  // 5. Finished goods typed and not confirmed.
  const entries = await listed(
    'manufactureEntry',
    status(['draft', 'returned']),
  );
  if (entries)
    await add(
      'receive',
      entries.records.map((entry) => {
        const id = String(entry.id);
        const line = (
          (entry.lines as { items?: Row[] } | undefined)?.items ?? []
        ).find((row) => row.isFinishedItem === true);
        return {
          id,
          number: text(entry.number),
          date: day(entry.postingDate),
          itemId: text(line?.itemCode),
          qty: num(entry.fgCompletedQty),
          uomId: text(line?.uom),
          to: `/manufacturing/entries/${id}`,
          action: {
            key: 'confirm',
            to: `/manufacturing/entries/${id}`,
            needs: 'manufactureEntry:submit',
          },
        };
      }),
      listTo('/manufacturing/entries', status(['draft', 'returned'])),
      { count: entries.total },
    );

  // Side: BOMs not confirmed yet.
  const boms = forStore
    ? null
    : await listed('bom', status(['draft', 'returned']));
  if (boms)
    await add(
      'boms',
      boms.records.map((bom) => {
        const id = String(bom.id);
        return {
          id,
          number: text(bom.number),
          date: day(bom.createdAt),
          itemId: text(bom.itemId),
          qty: (bom.lines as { items?: Row[] } | undefined)?.items?.length ?? 0,
          to: `/manufacturing/boms/${id}`,
          action: { key: 'open', to: `/manufacturing/boms/${id}` },
        };
      }),
      listTo('/manufacturing/boms', status(['draft', 'returned'])),
      { count: boms.total },
    );

  // Side: finished orders that still hold material in the workshop.
  const done = forStore
    ? null
    : await listed('workOrder', status(['completed', 'closed']));
  if (done) {
    const drafts: Draft[] = [];
    for (const order of done.records) {
      const id = String(order.id);
      const left = (
        (order.lines as { items?: Row[] } | undefined)?.items ?? []
      ).flatMap((row) => {
        const qty = round(
          num(row.transferredQty) - num(row.consumedQty) - num(row.returnedQty),
        );
        return qty > 0 ? [{ row, qty }] : [];
      });
      if (!left.length) continue;
      drafts.push({
        id,
        number: text(order.number),
        date: day(order.actualEndDate) ?? day(order.expectedEndDate),
        itemId: text(left[0].row.itemId),
        more: left.length - 1,
        qty: left[0].qty,
        uomId: text(left[0].row.stockUomId) || text(left[0].row.uomId),
        to: `/manufacturing/work-orders/${id}`,
        action: canIssue
          ? {
              key: 'returnLeft',
              to: `/manufacturing/transfers/new?source=workOrder:${id}&kind=return`,
            }
          : { key: 'viewOrder', to: `/manufacturing/work-orders/${id}` },
      });
    }
    await add(
      'leftover',
      drafts,
      listTo('/manufacturing/work-orders', status(['completed', 'closed'])),
    );
  }

  return extras;
}
