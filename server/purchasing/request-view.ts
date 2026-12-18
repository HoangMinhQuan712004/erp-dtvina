import type { DatabaseConnection } from '@nocobase/db';

import { numberOf, roundTo } from '../accounting/posting-math.js';
import { dateText, flag, text } from '../accounting/records.js';
import { normalizeSearch } from '../documents/search.js';
import { requestState } from './request-commands.js';
import { counts, PENDING_STATES, type Taking } from './request-links.js';
import { OPEN_REQUEST_STATES } from './request-links.js';
import type { RequestPurpose } from './request-types.js';
import type { Row } from './shared.js';

/** What the screens of Yêu cầu vật tư show, worked out here so the screen computes nothing (dot-3, mục 1.4 and 9). */

const EPSILON = 1e-9;

/** How far an approved request has come; the words depend on the purpose (`purchasingDocs.request.stages`). */
export type RequestStage =
  | 'draft'
  | 'review'
  | 'returned'
  | 'cancelled'
  | 'closed'
  | 'paused'
  | 'waiting'
  | 'partly'
  | 'awaiting'
  | 'done';

export function stageOf(header: Row): RequestStage {
  const status = String(header.status);
  if (
    status === 'draft' ||
    status === 'review' ||
    status === 'returned' ||
    status === 'cancelled' ||
    status === 'closed' ||
    status === 'paused'
  )
    return status;
  const ordered = numberOf(header.progressOrdered);
  const received = numberOf(header.progressReceived);
  if (ordered <= 0) return 'waiting';
  if (ordered < 100) return 'partly';
  return received < 100 ? 'awaiting' : 'done';
}

export interface Named {
  readonly id: string;
  readonly name: string;
}

export interface RequestPermissions {
  readonly order: boolean;
  readonly entry: boolean;
  /** Create on the request for quotation. */
  readonly rfq: boolean;
}

export interface ViewDeps {
  readonly userName: (id: string) => Promise<string | undefined>;
  /** Kho, "Đặt hàng trước khi nhận" and "Hỏi và so sánh giá" switched off change what can be made. */
  readonly closed: (tx: DatabaseConnection) => Promise<{
    has(key: 'stock' | 'purchaseOrdering' | 'quotations'): boolean;
  }>;
}

async function names(
  tx: DatabaseConnection,
  table: string,
  ids: readonly (string | null)[],
): Promise<Map<string, string>> {
  const wanted = [...new Set(ids.filter((id): id is string => !!id))];
  if (!wanted.length) return new Map();
  const rows = await tx.query
    .selectFrom(table)
    .select(['id', 'name'])
    .where('id', 'in', wanted)
    .execute<Row>();
  return new Map(rows.map((row) => [String(row.id), String(row.name)]));
}

const named = (map: ReadonlyMap<string, string>, id: unknown): Named | null => {
  const key = text(id);
  return key ? { id: key, name: map.get(key) ?? '' } : null;
};

/** Why a button is shown locked. The words are `purchasingDocs.request.locks.<reason>`. */
export type LockReason =
  'notApproved' | 'closed' | 'nothingLeft' | 'noSupplier' | 'noPermission';

export interface RequestAction {
  readonly shown: boolean;
  readonly enabled: boolean;
  readonly reason: LockReason | null;
  /** How many documents it would make. */
  readonly count: number;
}

function ordersFor(lines: readonly Row[]): number {
  const seen = new Map<string, number>();
  const orders = new Set<string>();
  for (const line of lines) {
    const supplier = text(line.supplier);
    if (!supplier) continue;
    const pair = `${supplier}|${String(line.itemCode)}`;
    const at = seen.get(pair) ?? 0;
    seen.set(pair, at + 1);
    orders.add(`${supplier}|${at}`);
  }
  return orders.size;
}

export async function requestView(
  tx: DatabaseConnection,
  deps: ViewDeps,
  id: string,
  may: RequestPermissions,
): Promise<Record<string, unknown>> {
  const { header, lines, takings, open } = await requestState(tx, id);
  const closed = await deps.closed(tx);
  const purpose = String(header.purpose) as RequestPurpose;
  const items = lines.map((line) => text(line.itemCode));
  const [uoms, warehouses, suppliers, codes] = await Promise.all([
    names(
      tx,
      'uoms',
      lines.flatMap((line) => [text(line.uom), text(line.stockUom)]),
    ),
    names(tx, 'warehouses', [
      text(header.setWarehouse),
      text(header.setFromWarehouse),
      ...lines.flatMap((line) => [
        text(line.warehouse),
        text(line.fromWarehouse),
      ]),
    ]),
    names(
      tx,
      'suppliers',
      lines.map((line) => text(line.supplier)),
    ),
    names(tx, 'items', items),
  ]);
  const ofLine = new Map<string, Taking[]>();
  for (const taking of takings)
    ofLine.set(taking.requestItem, [
      ...(ofLine.get(taking.requestItem) ?? []),
      taking,
    ]);

  const rows = lines.map((line) => {
    const factor = numberOf(line.conversionFactor) || 1;
    const inUnit = (stock: number) => roundTo(stock / factor, 6);
    const made = ofLine.get(String(line.id)) ?? [];
    const sum = (list: readonly Taking[]) =>
      list.reduce((all, one) => all + one.qty, 0);
    return {
      id: String(line.id),
      item: {
        id: String(line.itemCode),
        name: codes.get(String(line.itemCode)) ?? text(line.itemName) ?? '',
      },
      itemName: text(line.itemName),
      description: text(line.description),
      uom: named(uoms, line.uom),
      stockUom: named(uoms, line.stockUom),
      conversionFactor: factor,
      qty: numberOf(line.qty),
      orderedQty: inUnit(numberOf(line.orderedQty)),
      receivedQty: inUnit(numberOf(line.receivedQty)),
      /** Still to be ordered, sent or issued, the drafts counted as taken. */
      remainingQty: inUnit(open.get(String(line.id)) ?? 0),
      draftQty: inUnit(
        sum(made.filter((one) => PENDING_STATES.includes(one.status))),
      ),
      /** In the stock unit: what was on hand, and the level, when the request was written. */
      onHandQty:
        line.onHandQty === null || line.onHandQty === undefined
          ? null
          : numberOf(line.onHandQty),
      reorderLevel:
        line.reorderLevel === null || line.reorderLevel === undefined
          ? null
          : numberOf(line.reorderLevel),
      scheduleDate: dateText(line.scheduleDate),
      warehouse: named(warehouses, line.warehouse),
      fromWarehouse: named(warehouses, line.fromWarehouse),
      supplier: named(suppliers, line.supplier),
      documents: made
        .filter((one) => counts(one) || PENDING_STATES.includes(one.status))
        .map((one) => ({
          type: one.type,
          id: one.documentId,
          number: one.number,
          status: one.status,
          qty: inUnit(one.qty),
        })),
    };
  });

  const documents = new Map<string, Record<string, unknown>>();
  for (const taking of takings)
    documents.set(taking.documentId, {
      type: taking.type,
      id: taking.documentId,
      number: taking.number,
      status: taking.status,
    });

  const quoting = purpose === 'purchase' && !closed.has('quotations');
  if (quoting)
    for (const row of await tx.query
      .selectFrom('requestForQuotationItems')
      .innerJoin(
        'requestForQuotations',
        'requestForQuotations.id',
        'requestForQuotationItems.documentId',
      )
      .select([
        'requestForQuotations.id as id',
        'requestForQuotations.number as number',
        'requestForQuotations.status as status',
      ])
      .where('requestForQuotationItems.materialRequest', '=', id)
      .where('requestForQuotations.status', '!=', 'cancelled')
      .execute<Row>())
      documents.set(String(row.id), {
        type: 'requestForQuotation',
        id: String(row.id),
        number: text(row.number),
        status: String(row.status),
      });

  const status = String(header.status);
  const openStatus = OPEN_REQUEST_STATES.includes(status);
  const remaining = lines.filter(
    (line) => (open.get(String(line.id)) ?? 0) > EPSILON,
  );
  const action = (
    shown: boolean,
    permitted: boolean,
    count: number,
    missing: LockReason | null,
  ): RequestAction => {
    const reason: LockReason | null =
      status === 'closed'
        ? 'closed'
        : !openStatus
          ? 'notApproved'
          : !remaining.length
            ? 'nothingLeft'
            : !permitted
              ? 'noPermission'
              : missing;
    return { shown, enabled: shown && !reason, reason, count };
  };
  const unsupplied = remaining.filter((line) => !text(line.supplier));
  const creator = text(header.createdById);
  const auto = flag(header.autoReorder);
  return {
    id,
    number: text(header.number),
    status,
    stage: stageOf(header),
    purpose,
    transactionDate: dateText(header.transactionDate),
    scheduleDate: dateText(header.scheduleDate),
    setWarehouse: named(warehouses, header.setWarehouse),
    setFromWarehouse: named(warehouses, header.setFromWarehouse),
    remarks: text(header.remarks),
    requester:
      auto || !creator
        ? null
        : { id: creator, name: (await deps.userName(creator)) ?? '' },
    /** Set for a request the nightly reorder made: when, and for how many items. */
    auto: auto
      ? { madeAt: header.createdAt, itemCount: new Set(items).size }
      : null,
    progressOrdered: numberOf(header.progressOrdered),
    progressReceived: numberOf(header.progressReceived),
    /** "Đặt đủ n trên m". */
    orderedLines: {
      done: lines.filter(
        (line) =>
          numberOf(line.orderedQty) >= numberOf(line.stockQty) - EPSILON,
      ).length,
      total: lines.length,
    },
    anyReceived: lines.some((line) => numberOf(line.receivedQty) > 0),
    viaTransit: takings.some((taking) => taking.viaTransit),
    lines: rows,
    documents: [...documents.values()],
    actions: {
      createOrders: action(
        purpose === 'purchase' && !closed.has('purchaseOrdering'),
        may.order,
        // The orders the button makes: of the lines with a supplier, one a supplier, a second when an item comes twice.
        ordersFor(remaining),
        unsupplied.length === remaining.length ? 'noSupplier' : null,
      ),
      createRfq: action(quoting, may.rfq, 1, null),
      createEntry: action(
        purpose !== 'purchase' && !closed.has('stock'),
        may.entry,
        1,
        null,
      ),
    },
  };
}

export const REQUEST_TABS = ['all', 'toOrder', 'waiting', 'draft'] as const;
export type RequestTab = (typeof REQUEST_TABS)[number];

export interface RequestListQuery {
  readonly tab: RequestTab;
  readonly search?: string;
  readonly page: number;
  readonly pageSize: number;
}

const inTab = (row: Row, tab: RequestTab): boolean => {
  const status = String(row.status);
  if (tab === 'all') return true;
  if (tab === 'draft') return status === 'draft' || status === 'returned';
  if (!OPEN_REQUEST_STATES.includes(status)) return false;
  const ordered = numberOf(row.progressOrdered);
  // Only a purchase is ordered; a transfer or an issue has no order to place.
  if (tab === 'toOrder') return row.purpose === 'purchase' && ordered < 100;
  return ordered > 0 && numberOf(row.progressReceived) < ordered;
};

/**
 * The list, of the requests `ids` (those the caller may view). What still has to be ordered comes first, soonest needed
 * day first; the rest newest first.
 */
export async function requestList(
  tx: DatabaseConnection,
  deps: ViewDeps,
  ids: readonly string[],
  query: RequestListQuery,
): Promise<{
  readonly rows: Record<string, unknown>[];
  readonly total: number;
  readonly counts: Record<RequestTab, number>;
}> {
  const all: Row[] = [];
  for (let at = 0; at < ids.length; at += 400)
    all.push(
      ...(await tx.query
        .selectFrom('materialRequests')
        .select([
          'id',
          'number',
          'status',
          'purpose',
          'itemSummary',
          'createdById',
          'autoReorder',
          'transactionDate',
          'scheduleDate',
          'progressOrdered',
          'progressReceived',
        ])
        .where('id', 'in', ids.slice(at, at + 400))
        .execute<Row>()),
    );
  const requesters = new Map<string, string>();
  for (const creator of new Set(
    all.filter((row) => !flag(row.autoReorder)).map((r) => text(r.createdById)),
  ))
    if (creator) requesters.set(creator, (await deps.userName(creator)) ?? '');

  const wanted = normalizeSearch(query.search ?? '');
  const found = wanted
    ? all.filter((row) =>
        [
          text(row.number),
          text(row.itemSummary),
          flag(row.autoReorder)
            ? null
            : requesters.get(text(row.createdById) ?? ''),
        ].some((value) => value && normalizeSearch(value).includes(wanted)),
      )
    : all;
  const counted = Object.fromEntries(
    REQUEST_TABS.map((tab) => [
      tab,
      found.filter((row) => inTab(row, tab)).length,
    ]),
  ) as Record<RequestTab, number>;
  const due = (row: Row) =>
    inTab(row, 'toOrder') ? (dateText(row.scheduleDate) ?? '') : null;
  const sorted = found
    .filter((row) => inTab(row, query.tab))
    .sort((a, b) => {
      const left = due(a);
      const right = due(b);
      if (left !== null && right !== null && left !== right)
        return left.localeCompare(right);
      if ((left === null) !== (right === null)) return left === null ? 1 : -1;
      return (
        (dateText(b.transactionDate) ?? '').localeCompare(
          dateText(a.transactionDate) ?? '',
        ) || String(b.number).localeCompare(String(a.number))
      );
    });
  const start = (query.page - 1) * query.pageSize;
  return {
    total: sorted.length,
    counts: counted,
    rows: sorted.slice(start, start + query.pageSize).map((row) => ({
      id: String(row.id),
      number: text(row.number),
      status: String(row.status),
      stage: stageOf(row),
      purpose: String(row.purpose),
      itemSummary: text(row.itemSummary),
      requester: flag(row.autoReorder)
        ? null
        : {
            id: text(row.createdById),
            name: requesters.get(text(row.createdById) ?? '') ?? '',
          },
      auto: flag(row.autoReorder),
      transactionDate: dateText(row.transactionDate),
      scheduleDate: dateText(row.scheduleDate),
      progressOrdered: numberOf(row.progressOrdered),
      progressReceived: numberOf(row.progressReceived),
    })),
  };
}

/** The home's figure "Yêu cầu vật tư còn phải đặt", of the requests the person may view; null when there is nothing. */
export async function requestAttention(
  tx: DatabaseConnection,
  visible: ReadonlySet<string> | true,
): Promise<{ count: number; earliest: string | null } | null> {
  const rows = (
    await tx.query
      .selectFrom('materialRequests')
      .select(['id', 'scheduleDate'])
      .where('status', 'in', OPEN_REQUEST_STATES)
      .where('purpose', '=', 'purchase')
      .where('progressOrdered', '<', 100)
      .execute<Row>()
  ).filter((row) => visible === true || visible.has(String(row.id)));
  if (!rows.length) return null;
  const days = rows.flatMap((row) => dateText(row.scheduleDate) ?? []).sort();
  return { count: rows.length, earliest: days[0] ?? null };
}
