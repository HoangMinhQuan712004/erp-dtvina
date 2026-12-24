import { authenticationToken } from '@nocobase/app-plugin-authentication';
import {
  authorizationToken,
  type AuthorizationContext,
} from '@nocobase/app-plugin-authorization/server';
import type { Application } from '@nocobase/app-server/application';
import {
  apiErrorResponse,
  apiValidator,
  dataResponse,
  defineApiRoutes,
  describeRoute,
  type AppApiRouteContribution,
} from '@nocobase/app-server/router';
import { databaseManagerToken, type DatabaseConnection } from '@nocobase/db';
import { Hono } from 'hono';
import { z } from 'zod';

import { numberOf, roundTo } from '../accounting/posting-math.js';
import { dateText, flag, text } from '../accounting/records.js';
import { documentRegistryToken } from '../documents/registry.js';
import { excelServiceToken } from '../excel/service.js';
import {
  listSalesReturns,
  salesReturnAccess,
  SALES_RETURN_FILTERS,
  SALES_RETURN_OPS,
  SALES_RETURN_TABS,
  type SalesReturnCondition,
} from '../sales/return-list.js';
import { excelTranslate } from './excel.js';
import {
  documentServiceToken,
  type DocumentCaller,
} from '../documents/service.js';
import { DocumentError } from '../documents/values.js';
import {
  lotsOfVoucher,
  type Lot,
  readReturnSource,
  returnableNoteLines,
  SOURCE_STATUSES,
} from '../sales/return-note.js';
import { listReturnSources } from '../sales/return-sources.js';
import { takenOfInvoice } from '../sales/return-invoice.js';
import { returnSummary } from '../sales/return-summary.js';
import type { Row } from '../sales/shared.js';
import {
  markReplayed,
  operationReceipt,
  RECEIPT_NOTE,
} from '../shared/operation-receipt.js';
import { callerOf, translate } from './documents.js';

const tags = ['Sales'];
const errors = {
  '400': apiErrorResponse(400),
  '401': apiErrorResponse(401),
  '403': apiErrorResponse(403),
  '404': apiErrorResponse(404),
  '409': apiErrorResponse(409),
};
const id = z.string().min(1).max(64);
const Data = z.record(z.string(), z.unknown());
const Type = z.enum(['deliveryNote', 'salesInvoice']);
const SourceQuery = z.object({ type: Type, id }).strict();
const ViewParams = z.object({ type: Type, id });
const TABS = SALES_RETURN_TABS;
const ListQuery = z
  .object({
    tab: z.enum(TABS).optional(),
    search: z.string().max(140).optional(),
    includeCancelled: z.enum(['true', 'false']).optional(),
    of: id.optional(),
    filter: z.string().max(4000).optional(),
    page: z.coerce.number().int().min(1).max(100_000).optional(),
    pageSize: z.coerce.number().int().min(1).max(200).optional(),
  })
  .strict();

const Conditions = z
  .array(
    z
      .object({
        field: z.enum(SALES_RETURN_FILTERS),
        op: z.enum(SALES_RETURN_OPS),
        value: z.string().max(140).optional(),
      })
      .strict(),
  )
  .max(20);
const ExportBody = z
  .object({
    tab: z.enum(TABS).optional(),
    search: z.string().max(140).optional(),
    conditions: Conditions.optional(),
    includeCancelled: z.boolean().optional(),
    ids: z.array(id).min(1).max(1000).optional(),
    language: z.enum(['vi-VN', 'en-US', 'zh-CN']),
  })
  .strict();

/** The conditions of the address; anything else is a bad request, not an ignored filter. */
function conditionsOf(raw: string | undefined): SalesReturnCondition[] {
  if (!raw) return [];
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    parsed = undefined;
  }
  const result = Conditions.safeParse(parsed);
  if (!result.success)
    throw new DocumentError('INVALID_VALUE', 'The filter is not valid.');
  return result.data;
}

const KEYS = ['deliveryNote', 'salesInvoice'] as const;
const PreviewBody = z
  .object({
    values: Data,
    lines: z
      .object({
        items: z
          .array(z.object({ values: Data }).strict())
          .min(1)
          .max(500),
      })
      .strict(),
  })
  .strict();

/** Thrown to leave the transaction of a preview with its figures, so nothing it wrote stays. */
class Previewed extends Error {
  constructor(readonly figures: Record<string, unknown>) {
    super('previewed');
  }
}
const SourcesQuery = z
  .object({
    search: z.string().max(140).optional(),
    customer: id.optional(),
    page: z.coerce.number().int().min(1).max(100_000).optional(),
    pageSize: z.coerce.number().int().min(1).max(100).optional(),
  })
  .strict();

/** A row's batch when it left with one, or the batches to pick from, in the row's unit. */
function lotsOfLine(
  line: Row,
  lots: ReadonlyMap<string, Lot> | undefined,
): Record<string, unknown> {
  const own = text(line.batchNo);
  if (own) return { batchNo: own };
  if (!lots?.size) return {};
  if (lots.size === 1) return { batchNo: [...lots.keys()][0] };
  const factor = numberOf(line.conversionFactor) || 1;
  return {
    lots: [...lots].map(([batchNo, lot]) => ({
      batchNo,
      delivered: roundTo(lot.delivered / factor, 9),
      returned: roundTo(lot.returned / factor, 9),
    })),
  };
}

/** The rate of a row whose item has its own tax rates; undefined when it follows the invoice's. */
function taxRateOf(value: unknown): number | undefined {
  let rates: unknown = value;
  if (typeof rates === 'string')
    try {
      rates = JSON.parse(rates);
    } catch {
      return undefined;
    }
  const list = Object.values((rates ?? {}) as Record<string, unknown>);
  return list.length
    ? list.reduce<number>((sum, one) => sum + numberOf(one), 0)
    : undefined;
}

/**
 * Trả hàng bán: what the screens read beyond the document routes (docs/design/ban-hang-fields/dot-4-tra-hang.md 6).
 * The return itself is created, approved and cancelled by the document routes of `deliveryNote` / `salesInvoice`.
 */
export const salesReturnRoutes: AppApiRouteContribution<Application> =
  defineApiRoutes((app) => {
    const router = new Hono();
    const auth = app.container.resolve(authenticationToken);
    const authz = app.container.resolve(authorizationToken);
    const database = () =>
      app.container.resolve(databaseManagerToken).connection();
    const documents = () => app.container.resolve(documentServiceToken);
    const typeOf = (key: string) =>
      app.container.resolve(documentRegistryToken).get(key);

    router.use('/sales/returns/*', auth.required(), authz.middleware());
    router.use('/sales/returns', auth.required(), authz.middleware());

    /** The record as the caller may see it; prices are theirs only when the total is. */
    const seen = async (
      caller: DocumentCaller,
      type: (typeof KEYS)[number],
      recordId: string,
    ) => {
      const record = await documents().get(caller, type, recordId);
      return { record, prices: record.grandTotal !== undefined };
    };
    const registry = () => app.container.resolve(documentRegistryToken);
    const mayCreate = async (
      caller: DocumentCaller,
      key: string,
    ): Promise<boolean> => {
      const type = typeOf(key);
      return Boolean(
        type && (await documents().roleScope(caller, type, 'create')) !== false,
      );
    };
    const may = async (
      caller: DocumentCaller,
      key: string,
      recordId: string,
      action: string,
    ): Promise<boolean> => {
      const type = typeOf(key);
      return Boolean(
        type && (await documents().canAct(caller, type, recordId, action)),
      );
    };
    /** Which of the two types the person may read; refused when neither. */
    const readable = async (caller: DocumentCaller) => {
      const out: Record<string, boolean> = {};
      for (const key of KEYS) {
        const type = typeOf(key);
        out[key] = Boolean(
          type && (await documents().roleScope(caller, type, 'view')) !== false,
        );
      }
      if (!out.deliveryNote && !out.salesInvoice)
        throw new DocumentError(
          'ACTION_DENIED',
          'You may not view sales returns.',
        );
      return out;
    };

    /** The summary names only documents the person may open: a link to one they may not is left out. */
    const onlyViewable = async (
      caller: DocumentCaller,
      summary: Record<string, unknown>,
    ): Promise<Record<string, unknown>> => {
      const named: Record<(typeof KEYS)[number], Set<string>> = {
        deliveryNote: new Set(),
        salesInvoice: new Set(),
      };
      const lists = [
        ['source', 'deliveryNote'],
        ['returns', 'deliveryNote'],
        ['notes', 'deliveryNote'],
        ['billedBy', 'salesInvoice'],
        ['returnInvoices', 'salesInvoice'],
        ['original', 'salesInvoice'],
        ['otherDebt', 'salesInvoice'],
      ] as const;
      const idsOf = (value: unknown): string[] =>
        (Array.isArray(value) ? value : value ? [value] : []).map((one) =>
          String((one as { id: unknown }).id),
        );
      for (const [name, key] of lists)
        for (const one of idsOf(summary[name])) named[key].add(one);
      const seenIds = {
        deliveryNote: await documents().viewable(caller, 'deliveryNote', [
          ...named.deliveryNote,
        ]),
        salesInvoice: await documents().viewable(caller, 'salesInvoice', [
          ...named.salesInvoice,
        ]),
      };
      const out = { ...summary };
      for (const [name, key] of lists) {
        const value = summary[name];
        const may = (one: unknown): boolean =>
          seenIds[key].has(String((one as { id: unknown }).id));
        if (Array.isArray(value)) out[name] = value.filter(may);
        else if (value && !may(value)) out[name] = null;
      }
      return out;
    };

    /** Number and day of the documents of one type that the caller may open. */
    const namedOf = async (
      caller: ReturnType<typeof callerOf>,
      type: 'salesOrder' | 'deliveryNote',
      ids: readonly string[],
    ): Promise<{ id: string; number: string; date: string | null }[]> => {
      const open = await documents().viewable(caller, type, [...ids]);
      if (!open.size) return [];
      const rows = await database()
        .query.selectFrom(
          type === 'salesOrder' ? 'salesOrders' : 'deliveryNotes',
        )
        .select(
          type === 'salesOrder'
            ? ['id', 'number', 'transactionDate']
            : ['id', 'number', 'postingDate'],
        )
        .where('id', 'in', [...open])
        .orderBy('number')
        .execute<Row>();
      return rows.map((row) => ({
        id: String(row.id),
        number: String(row.number),
        date: dateText(row.postingDate ?? row.transactionDate) || null,
      }));
    };
    /** The expiry day of the batches the rows name, by "item|batch". */
    const expiryOf = async (
      lines: readonly {
        itemCode: string | null;
        batchNo?: string;
        lots?: readonly { batchNo: string }[];
      }[],
    ): Promise<Map<string, string>> => {
      const named = lines.flatMap((line) =>
        [line.batchNo, ...(line.lots ?? []).map((lot) => lot.batchNo)]
          .filter((batch): batch is string => Boolean(batch))
          .map((batch) => [line.itemCode ?? '', batch] as const),
      );
      if (!named.length) return new Map();
      const rows = await database()
        .query.selectFrom('batches')
        .select(['itemCode', 'name', 'expiryDate'])
        .where('itemCode', 'in', [...new Set(named.map(([item]) => item))])
        .where('name', 'in', [...new Set(named.map(([, batch]) => batch))])
        .execute<Row>();
      return new Map(
        rows.flatMap((row) => {
          const day = dateText(row.expiryDate);
          return day
            ? [[`${String(row.itemCode)}|${String(row.name)}`, day] as const]
            : [];
        }),
      );
    };
    router.get(
      '/sales/returns/source',
      describeRoute({
        tags,
        summary: 'What a delivery note or a sales invoice can still give back',
        description:
          'Line by line what was delivered or invoiced, what came back already and what can still come back (`remaining`); prices are left out without the price fields. `reason` says why nothing can be returned. Needs view on the document.',
        operationId: 'readSalesReturnSource',
        responses: { '200': dataResponse(Data), ...errors },
      }),
      apiValidator('query', SourceQuery),
      async (context) => {
        const caller = callerOf(context);
        const query = context.req.valid('query');
        const data = await translate(async () => {
          const { prices } = await seen(caller, query.type, query.id);
          // Whether one confirmation can bring the goods back too (return-pair.ts).
          const note = typeOf('deliveryNote');
          const returnsGoods = Boolean(
            note &&
            (await documents().roleScope(caller, note, 'create')) !== false &&
            (await documents().roleScope(caller, note, 'submit')) !== false,
          );
          const found = await database().transaction(
            async (tx: DatabaseConnection) => {
              if (query.type === 'deliveryNote') {
                const head = await tx.query
                  .selectFrom('deliveryNotes')
                  .selectAll()
                  .where('id', '=', query.id)
                  .executeTakeFirst<Row>();
                if (!head)
                  throw new DocumentError('DOC_NOT_FOUND', 'Not found.');
                let reason: string | null = null;
                if (flag(head.isReturn)) reason = 'SALES_RETURN_SOURCE';
                else if (!SOURCE_STATUSES.includes(text(head.status) ?? ''))
                  reason = 'SALES_RETURN_SOURCE';
                const source = reason
                  ? null
                  : await readReturnSource(tx, query.id);
                const lines = source
                  ? [...(await returnableNoteLines(tx, source, null)).values()]
                  : [];
                const sold = source
                  ? await lotsOfVoucher(tx, query.id)
                  : new Map<string, never>();
                return {
                  type: query.type,
                  id: query.id,
                  number: text(head.number),
                  customer: text(head.customer),
                  customerName: text(head.customerName),
                  postingDate: dateText(head.postingDate),
                  orderIds: text(head.salesOrder)
                    ? [text(head.salesOrder)]
                    : [],
                  noteIds: [] as string[],
                  reason:
                    reason ??
                    (lines.some((one) => one.remaining > 0)
                      ? null
                      : 'SALES_RETURN_QTY_EXCEEDS'),
                  lines: lines.map((one) => ({
                    sourceLineId: String(one.line.id),
                    itemCode: text(one.line.itemCode),
                    itemName: text(one.line.itemName),
                    uom: text(one.line.uom),
                    warehouse: text(one.line.warehouse),
                    delivered: one.delivered,
                    returned: one.returned,
                    remaining: one.remaining,
                    serials: one.serials,
                    ...lotsOfLine(one.line, sold.get(String(one.line.id))),
                    ...(prices ? { rate: numberOf(one.line.rate) } : {}),
                  })),
                };
              }
              const head = await tx.query
                .selectFrom('salesInvoices')
                .selectAll()
                .where('id', '=', query.id)
                .executeTakeFirst<Row>();
              if (!head) throw new DocumentError('DOC_NOT_FOUND', 'Not found.');
              const reason =
                flag(head.isReturn) ||
                !SOURCE_STATUSES.includes(text(head.status) ?? '')
                  ? 'SALES_RETURN_SOURCE'
                  : null;
              const rows = await tx.query
                .selectFrom('salesInvoiceItems')
                .selectAll()
                .where('documentId', '=', query.id)
                .orderBy('sort')
                .orderBy('id')
                .execute<Row>();
              const taken = prices
                ? await takenOfInvoice(tx, query.id)
                : new Map<string, number>();
              // The batches the goods left with: on the invoice itself, else on the note each row bills.
              const sold = new Map(await lotsOfVoucher(tx, query.id));
              for (const note of new Set(
                rows.flatMap((row) => text(row.deliveryNote) ?? []),
              )) {
                const lots = await lotsOfVoucher(tx, note);
                for (const row of rows) {
                  const found = lots.get(text(row.dnDetail) ?? '');
                  if (found) sold.set(String(row.id), found);
                }
              }
              // Which delivery note each row left with: rows of one item are told apart by it.
              const billed = [
                ...new Set(
                  rows.flatMap((row) => text(row.deliveryNote) ?? []),
                ),
              ];
              const notes = new Map(
                (billed.length
                  ? await tx.query
                      .selectFrom('deliveryNotes')
                      .select(['id', 'number', 'postingDate'])
                      .where('id', 'in', billed)
                      .execute<Row>()
                  : []
                ).map((note) => [String(note.id), note]),
              );
              return {
                type: query.type,
                id: query.id,
                number: text(head.number),
                customer: text(head.customer),
                customerName: text(head.customerName),
                postingDate: dateText(head.postingDate),
                orderIds: [
                  ...new Set(rows.flatMap((row) => text(row.salesOrder) ?? [])),
                ],
                noteIds: [
                  ...new Set(
                    rows.flatMap((row) => text(row.deliveryNote) ?? []),
                  ),
                ],
                updateStock: flag(head.updateStock),
                returnsGoods,
                outstanding: prices
                  ? numberOf(head.outstandingAmount)
                  : undefined,
                reason,
                lines: rows.map((row) => ({
                  sourceLineId: String(row.id),
                  itemCode: text(row.itemCode),
                  itemName: text(row.itemName),
                  uom: text(row.uom),
                  warehouse: text(row.warehouse),
                  sold: numberOf(row.qty),
                  delivery: Boolean(text(row.dnDetail)),
                  noteNumber: text(notes.get(text(row.deliveryNote) ?? '')?.number),
                  noteDate: dateText(
                    notes.get(text(row.deliveryNote) ?? '')?.postingDate,
                  ),
                  ...lotsOfLine(row, sold.get(String(row.id))),
                  returned: numberOf(row.returnedQty),
                  remaining: roundTo(
                    numberOf(row.qty) - numberOf(row.returnedQty),
                    9,
                  ),
                  ...(prices
                    ? {
                        rate: numberOf(row.rate),
                        netAmount: numberOf(row.netAmount),
                        reducible: roundTo(
                          Math.max(
                            numberOf(row.netAmount) -
                              (taken.get(String(row.id)) ?? 0),
                            0,
                          ),
                          6,
                        ),
                      }
                    : {}),
                })),
              };
            },
          );
          // The unit's name for the screen; a row keeps the id.
          const ids = [
            ...new Set(
              (found.lines as Array<{ uom: string | null }>)
                .map((line) => line.uom)
                .filter((one): one is string => Boolean(one)),
            ),
          ];
          const names = new Map<string, string>();
          if (ids.length)
            for (const unit of await database()
              .query.selectFrom('uoms')
              .select(['id', 'name'])
              .where('id', 'in', ids)
              .execute<Row>())
              names.set(String(unit.id), String(unit.name));
          const { orderIds, noteIds, ...rest } = found as typeof found & {
            orderIds: string[];
            noteIds: string[];
          };
          // The documents the sale came from, only those the caller may open.
          const orders = await namedOf(caller, 'salesOrder', orderIds);
          const notes = await namedOf(caller, 'deliveryNote', noteIds);
          // When the goods left: the notes' days; the day of the source itself when it took them out.
          const days =
            query.type === 'deliveryNote' || rest.updateStock
              ? [rest.postingDate]
              : notes.map((one) => one.date);
          const expiry = await expiryOf(rest.lines);
          return {
            ...rest,
            orders,
            notes,
            deliveredOn: [...new Set(days.filter(Boolean))],
            lines: (
              rest.lines as Array<{
                uom: string | null;
                itemCode: string | null;
                batchNo?: string;
                lots?: readonly { batchNo: string }[];
              }>
            ).map((line) => ({
              ...line,
              uomName: line.uom ? (names.get(line.uom) ?? null) : null,
              ...(line.batchNo
                ? {
                    expiryDate: expiry.get(`${line.itemCode}|${line.batchNo}`),
                  }
                : {}),
              ...(line.lots
                ? {
                    lots: line.lots.map((lot) => ({
                      ...lot,
                      expiryDate: expiry.get(`${line.itemCode}|${lot.batchNo}`),
                    })),
                  }
                : {}),
            })),
            canCreate: await mayCreate(caller, query.type),
          };
        });
        return context.json({ data });
      },
    );

    router.get(
      '/sales/returns',
      describeRoute({
        tags,
        summary: 'Sales returns',
        description:
          'Return notes and return invoices together, drafts first then newest. `of` keeps the returns of one source document. `owed` keeps return invoices whose credit the customer is still owed. Money is left out without the price fields. Needs view on the delivery note or the sales invoice.',
        operationId: 'listSalesReturns',
        responses: { '200': dataResponse(Data), ...errors },
      }),
      apiValidator('query', ListQuery),
      async (context) => {
        const caller = callerOf(context);
        const query = context.req.valid('query');
        const data = await translate(async () => {
          await readable(caller);
          const page = query.page ?? 1;
          const size = query.pageSize ?? 50;
          const found = await listSalesReturns(
            database(),
            documents(),
            caller,
            await salesReturnAccess(documents(), registry(), caller),
            {
              tab: query.tab,
              search: query.search,
              conditions: conditionsOf(query.filter),
              includeCancelled: query.includeCancelled === 'true',
              of: query.of,
              page,
              pageSize: size,
            },
          );
          return { page, pageSize: size, ...found };
        });
        return context.json({ data });
      },
    );

    router.post(
      '/sales/returns/export',
      describeRoute({
        tags,
        summary: 'Export the sales returns to Excel',
        description:
          'Queues an export task (follow it under /excel/tasks) of the list under its tab, search and filters, or of the `ids` ticked, with what the person may read when it runs. Needs export on the delivery note or the sales invoice.' +
          RECEIPT_NOTE,
        operationId: 'exportSalesReturns',
        responses: { '200': dataResponse(Data), ...errors },
      }),
      apiValidator('json', ExportBody),
      async (context) => {
        const caller = callerOf(context);
        const body = context.req.valid('json');
        const authorization = (
          context.var as unknown as { authz: AuthorizationContext }
        ).authz;
        const receipt = operationReceipt(context, app.appName, caller.userId);
        const task = await excelTranslate(async () => {
          await readable(caller);
          return app.container
            .resolve(excelServiceToken)
            .startSalesReturnsExport(
              { userId: caller.userId, authz: authorization },
              body,
              receipt,
            );
        });
        markReplayed(context, receipt);
        return context.json({ data: task });
      },
    );

    router.get(
      '/sales/returns/sources',
      describeRoute({
        tags,
        summary: 'Sales a customer may still give goods back from',
        description:
          'Confirmed delivery notes and sales invoices with something left to return, newest first, searched by number, customer, item or batch and paged. Only the types the caller may create a return of, and only documents within their data scope; no money. 403 when they may create neither.',
        operationId: 'listSalesReturnSources',
        responses: { '200': dataResponse(Data), ...errors },
      }),
      apiValidator('query', SourcesQuery),
      async (context) => {
        const caller = callerOf(context);
        const query = context.req.valid('query');
        const data = await translate(async () => {
          const types: (typeof KEYS)[number][] = [];
          for (const key of KEYS)
            if (await mayCreate(caller, key)) types.push(key);
          if (!types.length)
            throw new DocumentError(
              'ACTION_DENIED',
              'You may not create sales returns.',
            );
          return listReturnSources(database(), documents(), caller, types, {
            ...query,
            page: query.page ?? 1,
            pageSize: query.pageSize ?? 30,
          });
        });
        return context.json({ data });
      },
    );

    router.get(
      '/sales/returns/summary',
      describeRoute({
        tags,
        summary: 'What the banners of a return and of its source say',
        description:
          'For a delivery note (the note or one of its returns): the returns with goods, warehouse and reason, the invoice that bills it and the return invoices. For a return invoice: the invoice it returns, the return notes and what the customer still owes. Amounts are left out without the price fields. Needs view on the document.',
        operationId: 'readSalesReturnSummary',
        responses: { '200': dataResponse(Data), ...errors },
      }),
      apiValidator('query', SourceQuery),
      async (context) => {
        const caller = callerOf(context);
        const query = context.req.valid('query');
        const data = await translate(async () => {
          const { prices } = await seen(caller, query.type, query.id);
          const summary = await database().transaction(
            (tx: DatabaseConnection) =>
              returnSummary(tx, query.type, query.id, prices),
          );
          return onlyViewable(caller, summary);
        });
        return context.json({ data });
      },
    );

    router.post(
      '/sales/returns/preview',
      describeRoute({
        tags,
        summary: 'The money a return invoice would have',
        description:
          'Works the return invoice out exactly as saving it does (discount, tax, rounding) and writes nothing. Needs create on sales invoices; the figures are left out without the price fields.',
        operationId: 'previewSalesReturn',
        responses: { '200': dataResponse(Data), ...errors },
      }),
      apiValidator('json', PreviewBody),
      async (context) => {
        const caller = callerOf(context);
        const body = context.req.valid('json');
        const data = await translate(async () => {
          try {
            await database().transaction(async (tx: DatabaseConnection) =>
              documents().join(tx, async () => {
                const made = await documents().create(caller, 'salesInvoice', {
                  values: { ...body.values, isReturn: true },
                  lines: body.lines,
                });
                const record = await documents().get(
                  caller,
                  'salesInvoice',
                  String(made.id),
                );
                if (record.grandTotal === undefined) throw new Previewed({});
                const rows = await tx.query
                  .selectFrom('salesInvoiceItems')
                  .selectAll()
                  .where('documentId', '=', String(made.id))
                  .execute<Row>();
                const taxes = await tx.query
                  .selectFrom('salesInvoiceTaxes')
                  .selectAll()
                  .where('documentId', '=', String(made.id))
                  .execute<Row>();
                const common = taxes.reduce(
                  (sum, row) => sum + numberOf(row.rate),
                  0,
                );
                const total = Math.abs(
                  numberOf(record.roundedTotal) || numberOf(record.grandTotal),
                );
                const net = Math.abs(numberOf(record.netTotal));
                throw new Previewed({
                  total,
                  net,
                  tax: roundTo(total - net, 6),
                  lines: rows.map((row) => ({
                    sourceLineId: text(row.salesInvoiceItem),
                    amount: Math.abs(numberOf(row.amount)),
                    taxRate: taxRateOf(row.itemTaxRate) ?? common,
                  })),
                });
              }),
            );
          } catch (error) {
            if (error instanceof Previewed) return error.figures;
            throw error;
          }
          return {};
        });
        return context.json({ data });
      },
    );

    router.get(
      '/sales/returns/:type/:id',
      describeRoute({
        tags,
        summary: 'One return as its page shows it',
        description:
          'The source document, what is still owed back to the customer (`refundDue`, positive; on a return invoice only) and which commands the caller may press. Needs view on the document.',
        operationId: 'readSalesReturn',
        responses: { '200': dataResponse(Data), ...errors },
      }),
      apiValidator('param', ViewParams),
      async (context) => {
        const caller = callerOf(context);
        const { type, id: recordId } = context.req.valid('param');
        const data = await translate(async () => {
          const { record, prices } = await seen(caller, type, recordId);
          if (!flag(record.isReturn))
            throw new DocumentError('DOC_NOT_FOUND', 'This is not a return.');
          const draft = text(record.status) === 'draft';
          const refundDue =
            type === 'salesInvoice' && prices
              ? Math.max(-numberOf(record.outstandingAmount), 0)
              : 0;
          return {
            id: recordId,
            type,
            status: text(record.status),
            source: text(record.returnAgainst),
            returnKind: text(record.returnKind) ?? 'goods',
            returnReason: text(record.returnReason),
            refundDue: prices ? refundDue : undefined,
            buttons: {
              submit: {
                shown: draft,
                enabled: draft && (await may(caller, type, recordId, 'submit')),
              },
              cancel: {
                shown: !draft && text(record.status) !== 'cancelled',
                enabled: await may(caller, type, recordId, 'cancel'),
              },
              refund: {
                shown: refundDue > 0,
                enabled:
                  refundDue > 0 && (await mayCreate(caller, 'paymentEntry')),
              },
            },
          };
        });
        return context.json({ data });
      },
    );

    return router;
  });
