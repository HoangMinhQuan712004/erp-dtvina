import type { DatabaseConnection } from '@nocobase/db';

import { numberOf, roundTo } from '../accounting/posting-math.js';
import { dateText, flag, text } from '../accounting/records.js';
import type {
  DocumentCaller,
  DocumentListQuery,
  DocumentService,
} from '../documents/service.js';
import { DocumentError } from '../documents/values.js';
import {
  OPEN_QUOTING_STATES,
  quotedTakings,
  RECEIVED_STATES,
} from './quote-links.js';
import { REQUEST_FOR_QUOTATION, SUPPLIER_QUOTATION } from './quote-types.js';
import { today, type Row } from './shared.js';

/** What the screens of requests for quotation and of quotations read, so the screens compute nothing (dot-3, 3 and 4). */

async function names(
  tx: DatabaseConnection,
  table: string,
  ids: readonly unknown[],
): Promise<Map<string, string>> {
  const wanted = [...new Set(ids.flatMap((id) => text(id) ?? []))];
  if (!wanted.length) return new Map();
  const rows = await tx.query
    .selectFrom(table)
    .select(['id', 'name'])
    .where('id', 'in', wanted)
    .execute<Row>();
  return new Map(rows.map((row) => [String(row.id), String(row.name)]));
}

const named = (map: ReadonlyMap<string, string>, id: unknown) => {
  const key = text(id);
  return key ? { id: key, name: map.get(key) ?? key } : null;
};

const EARLY = ['draft', 'review', 'returned', 'cancelled', 'closed', 'paused'];

/** The words are `purchasingDocs.rfq.stages`. */
export function rfqStage(row: Row): string {
  const status = String(row.status);
  if (EARLY.includes(status)) return status;
  return numberOf(row.progressQuoted) >= 100 ? 'received' : 'waiting';
}

const expiredOn = (row: Row, day: string): boolean =>
  RECEIVED_STATES.includes(String(row.status)) &&
  numberOf(row.progressOrdered) < 100 &&
  (dateText(row.validThrough) ?? '9999-12-31') < day;

/** The words are `purchasingDocs.quotation.stages`. */
export function quotationStage(row: Row, day = today()): string {
  const status = String(row.status);
  if (EARLY.includes(status)) return status;
  const ordered = numberOf(row.progressOrdered);
  if (ordered >= 100) return 'ordered';
  if (expiredOn(row, day)) return 'expired';
  return ordered > 0 ? 'partly' : 'valid';
}

export type MailState = 'notConfigured' | 'switchedOff' | null;

export type SendLock =
  | 'notApproved'
  | 'closed'
  | 'noPermission'
  | 'mailNotConfigured'
  | 'mailSwitchedOff';

export interface QuoteAccess {
  /** Whether the person may submit requests for quotation: what sending and the supplier files ask. */
  readonly send: boolean;
  /** Whether the person may create quotations. */
  readonly quote: boolean;
  /** Whether the person may view quotations. */
  readonly compare: boolean;
}

export interface QuoteViewDeps {
  readonly mail: () => Promise<MailState>;
  readonly defaultSubject: (number: string) => Promise<string>;
  readonly closed: (
    tx: DatabaseConnection,
  ) => Promise<{ has(key: 'stock' | 'materialRequests'): boolean }>;
}

export async function rfqView(
  tx: DatabaseConnection,
  deps: QuoteViewDeps,
  id: string,
  access: QuoteAccess,
  /** The quotations the caller may view. */
  visible: ReadonlySet<string>,
): Promise<Record<string, unknown>> {
  const header = await tx.query
    .selectFrom('requestForQuotations')
    .selectAll()
    .where('id', '=', id)
    .executeTakeFirst<Row>();
  if (!header)
    throw new DocumentError('DOC_NOT_FOUND', 'The document does not exist.');
  const [lines, suppliers, quotations, closed] = await Promise.all([
    tx.query
      .selectFrom('requestForQuotationItems')
      .selectAll()
      .where('documentId', '=', id)
      .orderBy('sort')
      .execute<Row>(),
    tx.query
      .selectFrom('requestForQuotationSuppliers')
      .selectAll()
      .where('documentId', '=', id)
      .orderBy('sort')
      .execute<Row>(),
    tx.query
      .selectFrom('supplierQuotations')
      .select([
        'id',
        'number',
        'supplier',
        'status',
        'transactionDate',
        'validThrough',
        'progressOrdered',
      ])
      .where('requestForQuotation', '=', id)
      .where('status', '!=', 'cancelled')
      .execute<Row>(),
    deps.closed(tx),
  ]);
  const requestsOn = !closed.has('materialRequests');
  const [items, uoms, warehouses, codes, held, requests] = await Promise.all([
    names(
      tx,
      'items',
      lines.map((line) => line.itemCode),
    ),
    names(
      tx,
      'uoms',
      lines.map((line) => line.uom),
    ),
    closed.has('stock')
      ? Promise.resolve(new Map<string, string>())
      : names(tx, 'warehouses', [
          header.deliveryWarehouse,
          ...lines.map((line) => line.warehouse),
        ]),
    names(
      tx,
      'suppliers',
      suppliers.map((row) => row.supplier),
    ),
    suppliers.length
      ? tx.query
          .selectFrom('suppliers')
          .select(['id', 'onHold', 'holdType', 'releaseDate', 'email'])
          .where(
            'id',
            'in',
            suppliers.map((row) => String(row.supplier)),
          )
          .execute<Row>()
      : Promise.resolve([] as Row[]),
    requestsOn
      ? tx.query
          .selectFrom('materialRequests')
          .select(['id', 'number'])
          .where(
            'id',
            'in',
            lines.flatMap((line) => text(line.materialRequest) ?? ['']),
          )
          .execute<Row>()
      : Promise.resolve([] as Row[]),
  ]);
  const day = today();
  const bySupplier = new Map(held.map((row) => [String(row.id), row]));
  const requestNumbers = new Map(
    requests.map((row) => [String(row.id), text(row.number)]),
  );
  const status = String(header.status);
  const open = OPEN_QUOTING_STATES.includes(status);
  const locked = !open
    ? status === 'closed'
      ? ('closed' as const)
      : ('notApproved' as const)
    : null;
  const mail = await deps.mail();
  const send: SendLock | null =
    locked ??
    (!access.send
      ? 'noPermission'
      : mail === 'notConfigured'
        ? 'mailNotConfigured'
        : mail === 'switchedOff'
          ? 'mailSwitchedOff'
          : null);
  const action = (reason: string | null, count?: number) => ({
    shown: true,
    enabled: !reason,
    reason,
    ...(count === undefined ? {} : { count }),
  });
  const rows = suppliers.map((row) => {
    const supplier = bySupplier.get(String(row.supplier));
    const quotation = quotations
      .filter((one) => one.supplier === row.supplier)
      .filter((one) => visible.has(String(one.id)))
      .sort(
        (a, b) =>
          (dateText(b.transactionDate) ?? '').localeCompare(
            dateText(a.transactionDate) ?? '',
          ) || String(b.number).localeCompare(String(a.number)),
      )[0];
    const release = dateText(supplier?.releaseDate);
    return {
      rowId: String(row.id),
      supplier: named(codes, row.supplier),
      contactPerson: text(row.contactPerson),
      /** The address a send would use: the line's, else the supplier's. */
      email: text(row.email) ?? text(supplier?.email),
      sendEmail: flag(row.sendEmail),
      emailSentAt: row.emailSentAt ?? null,
      quoteStatus: text(row.quoteStatus) ?? 'pending',
      /** Held from ordering: asked all the same, with a warning. */
      held: flag(supplier?.onHold) && (!release || release >= day),
      quotation: quotation
        ? {
            id: String(quotation.id),
            number: text(quotation.number),
            status: String(quotation.status),
            stage: quotationStage(quotation, day),
          }
        : null,
    };
  });
  const answered = rows.filter((row) => row.quoteStatus === 'received').length;
  return {
    id,
    number: text(header.number),
    status,
    stage: rfqStage(header),
    transactionDate: dateText(header.transactionDate),
    scheduleDate: dateText(header.scheduleDate),
    deliveryWarehouse: named(warehouses, header.deliveryWarehouse),
    subject:
      text(header.subject) ??
      (await deps.defaultSubject(text(header.number) ?? '')),
    messageToSupplier: text(header.messageToSupplier),
    terms: text(header.terms),
    remarks: text(header.remarks),
    quotedPercent: roundTo(numberOf(header.progressQuoted), 2),
    received: { done: answered, total: rows.length },
    lines: lines.map((line) => {
      const request = text(line.materialRequest);
      return {
        id: String(line.id),
        item: named(items, line.itemCode),
        itemName: text(line.itemName),
        description: text(line.description),
        qty: numberOf(line.qty),
        uom: named(uoms, line.uom),
        warehouse: named(warehouses, line.warehouse),
        scheduleDate: dateText(line.scheduleDate),
        materialRequest:
          request && requestNumbers.has(request)
            ? { id: request, number: requestNumbers.get(request) }
            : null,
      };
    }),
    suppliers: rows,
    actions: {
      send: action(send, rows.filter((row) => row.sendEmail).length),
      pdf: action(locked ?? (access.send ? null : 'noPermission')),
      addQuotation: action(locked ?? (access.quote ? null : 'noPermission')),
      compare: action(
        !access.compare
          ? 'noPermission'
          : rows.some((row) => row.quoteStatus === 'received')
            ? null
            : 'noQuotation',
      ),
    },
  };
}

export async function quotationView(
  tx: DatabaseConnection,
  id: string,
): Promise<Record<string, unknown>> {
  const header = await tx.query
    .selectFrom('supplierQuotations')
    .selectAll()
    .where('id', '=', id)
    .executeTakeFirst<Row>();
  if (!header)
    throw new DocumentError('DOC_NOT_FOUND', 'The document does not exist.');
  const lines = await tx.query
    .selectFrom('supplierQuotationItems')
    .selectAll()
    .where('documentId', '=', id)
    .orderBy('sort')
    .execute<Row>();
  const takings = await quotedTakings(tx, [id]);
  const uoms = await names(
    tx,
    'uoms',
    lines.map((line) => line.uom),
  );
  const orders = new Map(
    takings.map((taking) => [
      taking.orderId,
      {
        id: taking.orderId,
        number: taking.number,
        status: taking.status,
      },
    ]),
  );
  const day = today();
  return {
    id,
    number: text(header.number),
    status: String(header.status),
    stage: quotationStage(header, day),
    expired: expiredOn(header, day),
    validTill: dateText(header.validTill),
    orderedPercent: roundTo(numberOf(header.progressOrdered), 2),
    requestForQuotation: text(header.requestForQuotation)
      ? {
          id: String(header.requestForQuotation),
          number: text(header.rfqNumber),
        }
      : null,
    lines: lines.map((line) => {
      const factor = numberOf(line.conversionFactor) || 1;
      const ordered = numberOf(line.orderedQty);
      return {
        id: String(line.id),
        uom: named(uoms, line.uom),
        qty: numberOf(line.qty),
        orderedQty: roundTo(ordered / factor, 6),
        remainingQty: roundTo(
          Math.max(numberOf(line.stockQty) - ordered, 0) / factor,
          6,
        ),
      };
    }),
    orders: [...orders.values()],
  };
}

// ------------------------------------------------------------------- the lists

export const RFQ_TABS = ['all', 'draft', 'waiting', 'closed'] as const;
export const QUOTATION_TABS = [
  'all',
  'draft',
  'valid',
  'expired',
  'ordered',
] as const;
export type RfqTab = (typeof RFQ_TABS)[number];
export type QuotationTab = (typeof QUOTATION_TABS)[number];

type Filter = NonNullable<DocumentListQuery['filter']>;

const DRAFT: Filter = [
  { field: 'status', op: 'in', value: ['draft', 'returned'] },
];

export function rfqFilter(tab: RfqTab): Filter {
  if (tab === 'draft') return DRAFT;
  if (tab === 'closed') return [{ field: 'status', op: 'eq', value: 'closed' }];
  if (tab === 'waiting')
    return [
      { field: 'status', op: 'in', value: ['approved', 'active'] },
      { field: 'progressQuoted', op: 'lt', value: 100 },
    ];
  return [];
}

/** "Hết hạn" is worked out as it is read: the last day against today, in the query itself. */
export function quotationFilter(tab: QuotationTab, day = today()): Filter {
  if (tab === 'draft') return DRAFT;
  if (tab === 'ordered')
    return [{ field: 'progressOrdered', op: 'gte', value: 100 }];
  if (tab === 'valid' || tab === 'expired')
    return [
      { field: 'status', op: 'in', value: ['approved', 'active'] },
      { field: 'progressOrdered', op: 'lt', value: 100 },
      {
        field: 'validThrough',
        op: tab === 'valid' ? 'gte' : 'lt',
        value: day,
      },
    ];
  return [];
}

export interface QuoteListQuery {
  readonly tab: string;
  readonly search?: string;
  readonly page: number;
  readonly pageSize: number;
}

async function tabbedList<Tab extends string>(
  documents: DocumentService,
  caller: DocumentCaller,
  type: string,
  tabs: readonly Tab[],
  filterOf: (tab: Tab) => Filter,
  stageOf: (row: Row) => string,
  query: QuoteListQuery,
): Promise<Record<string, unknown>> {
  const search = query.search?.trim();
  const base = search ? { q: search } : {};
  const tab = query.tab as Tab;
  const [page, ...counted] = await Promise.all([
    documents.list(caller, type, {
      ...base,
      filter: filterOf(tab),
      // Newest first by createdAt: sorting a nullable column such as transactionDate cannot use an index
      // (docs/design/perf-database.md), and a list of 50,000 quotations would then sort every row of it.
      sort: ['-createdAt'],
      offset: (query.page - 1) * query.pageSize,
      limit: query.pageSize,
      count: true,
    }),
    ...tabs.map((one) =>
      one === tab
        ? Promise.resolve(null)
        : documents.list(caller, type, {
            ...base,
            filter: filterOf(one),
            limit: 1,
            count: true,
          }),
    ),
  ]);
  return {
    rows: page.items.map((item) => ({ ...item, stage: stageOf(item) })),
    total: page.total ?? 0,
    totalCapped: page.totalCapped ?? false,
    hasMore: page.hasMore,
    counts: Object.fromEntries(
      tabs.map((one, index) => [
        one,
        (one === tab ? page.total : counted[index]?.total) ?? 0,
      ]),
    ),
    /** The conditions of each tab, so the list's own filters and export keep to it. */
    tabs: Object.fromEntries(tabs.map((one) => [one, filterOf(one)])),
    refs: page.refs,
  };
}

export const rfqList = (
  documents: DocumentService,
  caller: DocumentCaller,
  query: QuoteListQuery,
) =>
  tabbedList(
    documents,
    caller,
    REQUEST_FOR_QUOTATION,
    RFQ_TABS,
    rfqFilter,
    rfqStage,
    query,
  );

export function quotationList(
  documents: DocumentService,
  caller: DocumentCaller,
  query: QuoteListQuery,
) {
  const day = today();
  return tabbedList(
    documents,
    caller,
    SUPPLIER_QUOTATION,
    QUOTATION_TABS,
    (tab) => quotationFilter(tab, day),
    (row) => quotationStage(row, day),
    query,
  );
}
