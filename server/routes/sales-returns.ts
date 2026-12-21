import { authenticationToken } from '@nocobase/app-plugin-authentication';
import { authorizationToken } from '@nocobase/app-plugin-authorization/server';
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
import {
  documentServiceToken,
  type DocumentCaller,
} from '../documents/service.js';
import { DocumentError } from '../documents/values.js';
import {
  readReturnSource,
  returnableNoteLines,
  SOURCE_STATUSES,
} from '../sales/return-note.js';
import { returnSummary } from '../sales/return-summary.js';
import type { Row } from '../sales/shared.js';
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
const TABS = ['all', 'draft', 'owed'] as const;
const ListQuery = z
  .object({
    tab: z.enum(TABS).optional(),
    search: z.string().max(140).optional(),
    includeCancelled: z.enum(['true', 'false']).optional(),
    of: id.optional(),
    page: z.coerce.number().int().min(1).max(100_000).optional(),
    pageSize: z.coerce.number().int().min(1).max(200).optional(),
  })
  .strict();

const KEYS = ['deliveryNote', 'salesInvoice'] as const;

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
                return {
                  type: query.type,
                  id: query.id,
                  number: text(head.number),
                  customer: text(head.customer),
                  customerName: text(head.customerName),
                  postingDate: dateText(head.postingDate),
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
              return {
                type: query.type,
                id: query.id,
                number: text(head.number),
                customer: text(head.customer),
                customerName: text(head.customerName),
                postingDate: dateText(head.postingDate),
                updateStock: flag(head.updateStock),
                outstanding: prices ? numberOf(head.outstandingAmount) : undefined,
                reason,
                lines: rows.map((row) => ({
                  sourceLineId: String(row.id),
                  itemCode: text(row.itemCode),
                  itemName: text(row.itemName),
                  uom: text(row.uom),
                  warehouse: text(row.warehouse),
                  sold: numberOf(row.qty),
                  returned: numberOf(row.returnedQty),
                  remaining: roundTo(
                    numberOf(row.qty) - numberOf(row.returnedQty),
                    9,
                  ),
                  ...(prices
                    ? {
                        rate: numberOf(row.rate),
                        netAmount: numberOf(row.netAmount),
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
          return {
            ...found,
            lines: (found.lines as Array<{ uom: string | null }>).map((line) => ({
              ...line,
              uomName: line.uom ? (names.get(line.uom) ?? null) : null,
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
          const may = await readable(caller);
          const page = query.page ?? 1;
          const size = query.pageSize ?? 50;
          const filtered = (table: 'deliveryNotes' | 'salesInvoices') => {
            let q = database()
              .query.selectFrom(table)
              .where('isReturn', '=', true);
            if (query.includeCancelled !== 'true')
              q = q.where('status', '<>', 'cancelled');
            if (query.tab === 'draft') q = q.where('status', '=', 'draft');
            if (query.of) q = q.where('returnAgainst', '=', query.of);
            if (query.search)
              q = q.where((eb) =>
                eb.or([
                  eb('number', 'like', `%${query.search}%`),
                  eb('customerName', 'like', `%${query.search}%`),
                ]),
              );
            if (table === 'salesInvoices' && query.tab === 'owed')
              q = q.where('outstandingAmount', '<', 0);
            return q;
          };
          const none = (table: 'deliveryNotes' | 'salesInvoices'): boolean =>
            table === 'deliveryNotes' && query.tab === 'owed';
          const count = async (
            table: 'deliveryNotes' | 'salesInvoices',
          ): Promise<number> =>
            none(table)
              ? 0
              : numberOf(
                  (
                    await filtered(table)
                      .select((eb) => [eb.fn.countAll().as('n')])
                      .executeTakeFirst<Row>()
                  )?.n,
                );
          const pick = async (
            table: 'deliveryNotes' | 'salesInvoices',
          ): Promise<Row[]> =>
            none(table)
              ? []
              : filtered(table)
                  .selectAll()
                  .orderBy('postingDate', 'desc')
                  .orderBy('id', 'desc')
                  .limit(page * size)
                  .execute<Row>();
          const total =
            (may.deliveryNote ? await count('deliveryNotes') : 0) +
            (may.salesInvoice ? await count('salesInvoices') : 0);
          const notes = may.deliveryNote ? await pick('deliveryNotes') : [];
          const invoices = may.salesInvoice ? await pick('salesInvoices') : [];
          const rows = [
            ...notes.map((row) => ({ row, type: 'deliveryNote' as const })),
            ...invoices.map((row) => ({ row, type: 'salesInvoice' as const })),
          ]
            .sort((a, b) => {
              const draft =
                Number(b.row.status === 'draft') -
                Number(a.row.status === 'draft');
              if (draft) return draft;
              const day = String(dateText(b.row.postingDate) ?? '').localeCompare(
                String(dateText(a.row.postingDate) ?? ''),
              );
              return day || String(b.row.id).localeCompare(String(a.row.id));
            })
            .slice((page - 1) * size, page * size);
          return {
            page,
            pageSize: size,
            total,
            rows: rows.map(({ row, type }) => {
              const prices = row.grandTotal !== undefined && row.grandTotal !== null;
              return {
                id: String(row.id),
                type,
                number: text(row.number),
                status: text(row.status),
                customerName: text(row.customerName),
                date: dateText(row.postingDate),
                returnKind: text(row.returnKind) ?? 'goods',
                returnReason: text(row.returnReason),
                source: text(row.returnAgainst),
                ...(prices
                  ? {
                      grandTotal: numberOf(row.grandTotal),
                      refundDue:
                        type === 'salesInvoice'
                          ? Math.max(-numberOf(row.outstandingAmount), 0)
                          : 0,
                    }
                  : {}),
              };
            }),
          };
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
          return database().transaction((tx: DatabaseConnection) =>
            returnSummary(tx, query.type, query.id, prices),
          );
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
