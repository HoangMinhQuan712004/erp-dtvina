import { authenticationToken } from '@nocobase/app-plugin-authentication';
import { excelTranslate } from './excel.js';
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

import { postingServiceToken } from '../accounting/posting.js';
import { flag, text } from '../accounting/records.js';
import { readCompany } from '../accounting/company.js';
import { numberOf } from '../accounting/posting-math.js';
import { approvalServiceToken } from '../approval/service.js';
import { documentRegistryToken } from '../documents/registry.js';
import {
  documentServiceToken,
  type DocumentCaller,
} from '../documents/service.js';
import { asSystemWrite } from '../documents/system-write.js';
import { DocumentError } from '../documents/values.js';
import { excelServiceToken } from '../excel/service.js';
import { enterAdjustment } from '../purchasing/invoice-return.js';
import {
  listReturns,
  RETURN_FILTERS,
  RETURN_OPS,
  RETURN_TABS,
  type ReturnCondition,
} from '../purchasing/return-list.js';
import { payableAccess } from '../purchasing/visibility.js';
import { paySources } from '../purchasing/pay.js';
import {
  returnPreview,
  returnSource,
  returnView,
  type ReturnSourceType,
} from '../purchasing/return-views.js';
import { returnSources } from '../purchasing/return-sources.js';
import { refuse } from '../purchasing/shared.js';
import {
  markReplayed,
  operationReceipt,
  receiptCall,
  replayReceipt,
  runReceipt,
  RECEIPT_NOTE,
} from '../shared/operation-receipt.js';
import { callerOf, translate } from './documents.js';

const tags = ['Purchasing'];
const errors = {
  '400': apiErrorResponse(400),
  '401': apiErrorResponse(401),
  '403': apiErrorResponse(403),
  '404': apiErrorResponse(404),
  '409': apiErrorResponse(409),
};
const id = z.string().min(1).max(64);
const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/u);
const Data = z.record(z.string(), z.unknown());
const Type = z.enum(['purchaseReceipt', 'purchaseInvoice']);
const Params = z.object({ id });
const ViewParams = z.object({ type: Type, id });
const SourceQuery = z
  .object({ type: Type, id, postingDate: day.optional() })
  .strict();
const SourcesQuery = z
  .object({
    search: z.string().max(140).optional(),
    supplier: id.optional(),
    after: z
      .string()
      .regex(/^purchase(Receipt|Invoice):[\w-]{1,64}$/u)
      .optional(),
    pageSize: z.coerce.number().int().min(1).max(100).optional(),
  })
  .strict();
const Preview = z
  .object({
    type: Type,
    id,
    postingDate: day.optional(),
    adjustmentBy: z.enum(['supplier', 'buyer']).optional(),
    billNo: z.string().max(140).nullable().optional(),
    lines: z
      .array(
        z
          .object({
            sourceLineId: id,
            qty: z.number().finite().min(0),
            uom: id.optional(),
            returnReason: z.string().max(140).optional(),
          })
          .strict(),
      )
      .max(500),
  })
  .strict();
const Adjustment = z
  .object({
    billNo: z.string().min(1).max(140),
    billDate: day,
    receivedDate: day,
  })
  .strict();
const Refund = z
  .object({
    /** `cash` or a bank account of the company. */
    source: id,
    date: day,
    amount: z.number().finite().positive(),
  })
  .strict();

const PAYMENT = 'paymentEntry';

const Conditions = z
  .array(
    z
      .object({
        field: z.enum(
          Object.keys(RETURN_FILTERS) as [ReturnCondition['field']],
        ),
        op: z.enum(RETURN_OPS),
        value: z.string().max(140).optional(),
      })
      .strict(),
  )
  .max(20);
const ListQuery = z
  .object({
    tab: z.enum(RETURN_TABS).optional(),
    search: z.string().max(140).optional(),
    filter: z.string().max(4000).optional(),
    includeCancelled: z.enum(['true', 'false']).optional(),
    of: id.optional(),
    page: z.coerce.number().int().min(1).max(100_000).optional(),
    pageSize: z.coerce.number().int().min(1).max(200).optional(),
  })
  .strict();
const ExportBody = z
  .object({
    tab: z.enum(RETURN_TABS).optional(),
    search: z.string().max(140).optional(),
    conditions: Conditions.optional(),
    includeCancelled: z.boolean().optional(),
    ids: z.array(id).min(1).max(1000).optional(),
    language: z.enum(['vi-VN', 'en-US', 'zh-CN']),
  })
  .strict();

/** The conditions of the address; anything else is a bad request, not an ignored filter. */
function conditionsOf(raw: string | undefined): ReturnCondition[] {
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

/** Trả hàng cho nhà cung cấp: what the screens read and the commands beyond the document routes (dot-4 1). */
export const purchasingReturnRoutes: AppApiRouteContribution<Application> =
  defineApiRoutes((app) => {
    const router = new Hono();
    const auth = app.container.resolve(authenticationToken);
    const authz = app.container.resolve(authorizationToken);
    const database = () =>
      app.container.resolve(databaseManagerToken).connection();
    const documents = () => app.container.resolve(documentServiceToken);
    const typeOf = (key: string) =>
      app.container.resolve(documentRegistryToken).get(key);

    router.use('/purchasing/returns/*', auth.required(), authz.middleware());

    /** The record as the caller may see it; prices are theirs only when the total is. */
    const seen = async (
      caller: DocumentCaller,
      type: ReturnSourceType,
      recordId: string,
    ) => {
      const record = await documents().get(caller, type, recordId);
      return { record, prices: record.grandTotal !== undefined };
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
    const mayCreate = async (
      caller: DocumentCaller,
      key: string,
    ): Promise<boolean> => {
      const type = typeOf(key);
      return Boolean(
        type && (await documents().roleScope(caller, type, 'create')) !== false,
      );
    };

    /** What the person may read of the two types a return is one of; refused when neither. */
    const readable = async (caller: DocumentCaller) => {
      const access = await payableAccess(
        documents(),
        app.container.resolve(documentRegistryToken),
        caller,
      );
      const none = (one: ReadonlySet<string> | true | undefined) =>
        one === undefined || (one !== true && one.size === 0);
      const roles = await Promise.all(
        (['purchaseReceipt', 'purchaseInvoice'] as const).map(async (key) => {
          const type = typeOf(key);
          return Boolean(
            type &&
            (await documents().roleScope(caller, type, 'view')) !== false,
          );
        }),
      );
      if (!roles.some(Boolean) && none(access.visible.purchaseReceipt))
        throw new DocumentError(
          'ACTION_DENIED',
          'You may not view purchase returns.',
        );
      return access;
    };

    router.get(
      '/purchasing/returns',
      describeRoute({
        tags,
        summary: 'Returns to suppliers',
        description:
          'Returns of receipts and of invoices together, drafts first then newest, with the counts of the tabs (`awaiting`: the adjustment invoice; `owed`: the supplier still owes). `filter` holds conditions on supplier name, date, number and return slip number; cancelled returns are left out unless `includeCancelled`. Money is left out without the price fields. Needs view on the purchase receipt or invoice.',
        operationId: 'listPurchaseReturns',
        responses: { '200': dataResponse(Data), ...errors },
      }),
      apiValidator('query', ListQuery),
      async (context) => {
        const caller = callerOf(context);
        const query = context.req.valid('query');
        const data = await translate(async () =>
          listReturns(database(), {
            ...(await readable(caller)),
            tab: query.tab ?? 'all',
            search: query.search,
            conditions: conditionsOf(query.filter),
            includeCancelled: query.includeCancelled === 'true',
            of: query.of,
            page: query.page ?? 1,
            pageSize: query.pageSize ?? 50,
          }),
        );
        return context.json({ data });
      },
    );

    router.post(
      '/purchasing/returns/export',
      describeRoute({
        tags,
        summary: 'Export the returns to Excel',
        description:
          'Queues an export task (follow it under /excel/tasks) of the list under its tab, search and filters, or of the `ids` ticked, with what the person may read when it runs. Needs view on the purchase receipt or invoice.' +
          RECEIPT_NOTE,
        operationId: 'exportPurchaseReturns',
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
            .startReturnsExport(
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
      '/purchasing/returns/source',
      describeRoute({
        tags,
        summary: 'What a receipt or an invoice can still give back',
        description:
          'Line by line what was received, what can be returned now and what is short on the order after it, with what is still owed (left out without the price fields). `reason` says why nothing can be returned. Needs view on the document.',
        operationId: 'readPurchaseReturnSource',
        responses: { '200': dataResponse(Data), ...errors },
      }),
      apiValidator('query', SourceQuery),
      async (context) => {
        const caller = callerOf(context);
        const query = context.req.valid('query');
        const data = await translate(async () => {
          const { prices } = await seen(caller, query.type, query.id);
          const found = await database().transaction((tx: DatabaseConnection) =>
            returnSource(tx, query.type, query.id, {
              prices,
              postingDate: query.postingDate,
            }),
          );
          return {
            ...found,
            canCreate: await mayCreate(caller, query.type),
            // What the head button of the new return reads: "Gửi duyệt" while a flow takes it.
            submitLabel: await app.container
              .resolve(approvalServiceToken)
              .submitLabel(query.type),
          };
        });
        return context.json({ data });
      },
    );

    router.get(
      '/purchasing/returns/sources',
      describeRoute({
        tags,
        summary: 'Receipts and invoices that can still give goods back',
        description:
          'What a new return is picked from, newest first, by cursor (`after` = the `next` of the page before): only records that `purchasing/returns/source` would accept, of the types the caller may create and within their view scope. No money. `search` matches the number, the supplier invoice number, an item name and a batch. Needs create on the purchase receipt or invoice.',
        operationId: 'listPurchaseReturnSources',
        responses: { '200': dataResponse(Data), ...errors },
      }),
      apiValidator('query', SourcesQuery),
      async (context) => {
        const caller = callerOf(context);
        const query = context.req.valid('query');
        const data = await translate(async () => {
          const access = await payableAccess(
            documents(),
            app.container.resolve(documentRegistryToken),
            caller,
          );
          const types: Partial<
            Record<ReturnSourceType, ReadonlySet<string> | true>
          > = {};
          let creates = false;
          for (const key of ['purchaseReceipt', 'purchaseInvoice'] as const) {
            if (!(await mayCreate(caller, key))) continue;
            creates = true;
            const visible = access.visible[key];
            if (visible === true || (visible && visible.size > 0))
              types[key] = visible;
          }
          if (!creates)
            throw new DocumentError(
              'ACTION_DENIED',
              'You may not return purchased goods.',
            );
          return database().transaction((tx: DatabaseConnection) =>
            returnSources(tx, {
              types,
              search: query.search,
              supplier: query.supplier,
              after: query.after,
              pageSize: query.pageSize ?? 20,
            }),
          );
        });
        return context.json({ data });
      },
    );

    router.post(
      '/purchasing/returns/preview',
      describeRoute({
        tags,
        summary: 'Work out a return being typed',
        description:
          'The money, the tax and what the order is short of for the quantities typed, and the first reason it cannot be saved. Writes nothing. Needs view on the document returned.',
        operationId: 'previewPurchaseReturn',
        responses: { '200': dataResponse(Data), ...errors },
      }),
      apiValidator('json', Preview),
      async (context) => {
        const caller = callerOf(context);
        const body = context.req.valid('json');
        const data = await translate(async () => {
          const { prices } = await seen(caller, body.type, body.id);
          return database().transaction((tx: DatabaseConnection) =>
            returnPreview(tx, body, prices),
          );
        });
        return context.json({ data });
      },
    );

    router.get(
      '/purchasing/returns/:type/:id',
      describeRoute({
        tags,
        summary: 'One return as its page shows it',
        description:
          'Status, lines, money, stock rows, the orders that may now be closed, and which commands the caller may press with why one is locked. Needs view on the document.',
        operationId: 'readPurchaseReturn',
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
          const view = await database().transaction((tx: DatabaseConnection) =>
            returnView(tx, type, recordId, prices),
          );
          const closeOrders = [];
          for (const one of view.closeOrders)
            if (await may(caller, 'purchaseOrder', one.id, 'close'))
              closeOrders.push(one);
          const draft = view.status === 'draft';
          return {
            ...view,
            closeOrders,
            buttons: {
              submit: {
                shown: draft,
                enabled: draft && (await may(caller, type, recordId, 'submit')),
              },
              adjustment: {
                shown: view.status === 'awaitingAdjustment',
                enabled:
                  view.status === 'awaitingAdjustment' &&
                  (await may(caller, type, recordId, 'submit')),
              },
              cancel: {
                shown: ['confirmed', 'awaitingAdjustment'].includes(
                  view.status,
                ),
                enabled:
                  !view.creditUsed &&
                  (await may(caller, type, recordId, 'cancel')),
                reason: view.creditUsed
                  ? 'PURCHASING_RETURN_CREDIT_USED'
                  : null,
                list: view.creditUsedIn,
              },
              refund: {
                shown: numberOf(view.money?.owedBack) > 0,
                enabled:
                  numberOf(view.money?.owedBack) > 0 &&
                  (await mayCreate(caller, PAYMENT)),
              },
              print: { shown: view.status !== 'draft' },
            },
          };
        });
        return context.json({ data });
      },
    );

    router.post(
      '/purchasing/returns/:id/adjustment',
      describeRoute({
        tags,
        summary: 'Enter the supplier’s adjustment invoice of a return',
        description:
          'Takes the tax of the returned goods off the debt on the day the adjustment invoice arrived. Only for a return that waits for it. Needs submit on the purchase invoice. Sending the same `Idempotency-Key` again answers the first outcome.' +
          RECEIPT_NOTE,
        operationId: 'enterPurchaseReturnAdjustment',
        responses: { '200': dataResponse(Data), ...errors },
      }),
      apiValidator('param', Params),
      apiValidator('json', Adjustment),
      async (context) => {
        const caller = callerOf(context);
        const { id: recordId } = context.req.valid('param');
        const body = context.req.valid('json');
        const receipt = operationReceipt(context, app.appName, caller.userId);
        const authorize = async () => {
          await seen(caller, 'purchaseInvoice', recordId);
          if (!(await may(caller, 'purchaseInvoice', recordId, 'submit')))
            throw new DocumentError('ACTION_DENIED', 'You may not do this.');
        };
        const call = receiptCall(receipt, {
          operation: 'purchasing.returns.adjustment',
          input: { id: recordId, ...body },
          authorize,
        });
        const data = await translate(async () => {
          await authorize();
          const prior = await replayReceipt<unknown>(database(), call);
          if (prior) return prior.data;
          return asSystemWrite(['purchaseInvoice'], () =>
            runReceipt(database(), call, async (tx) => {
              const lines = await enterAdjustment(tx, recordId, body);
              await app.container
                .resolve(postingServiceToken)
                .postDeferredEntries(tx, {
                  type: 'purchaseInvoice',
                  id: recordId,
                  bookingDate: body.receivedDate,
                  lines,
                  actorId: caller.userId,
                });
              return { id: recordId };
            }),
          );
        });
        markReplayed(context, receipt);
        return context.json({ data });
      },
    );

    router.post(
      '/purchasing/returns/:id/refund',
      describeRoute({
        tags,
        summary: 'Receive back what the supplier owes for a return',
        description:
          'Writes and approves the money received from the supplier against the return invoice. Needs create and submit on the payment entry.' +
          RECEIPT_NOTE,
        operationId: 'refundPurchaseReturn',
        responses: { '200': dataResponse(Data), ...errors },
      }),
      apiValidator('param', Params),
      apiValidator('json', Refund),
      async (context) => {
        const caller = callerOf(context);
        const { id: recordId } = context.req.valid('param');
        const body = context.req.valid('json');
        const receipt = operationReceipt(context, app.appName, caller.userId);
        const authorize = async () => {
          await seen(caller, 'purchaseInvoice', recordId);
          if (!(await mayCreate(caller, PAYMENT)))
            throw new DocumentError('ACTION_DENIED', 'You may not do this.');
        };
        const call = receiptCall(receipt, {
          operation: 'purchasing.returns.refund',
          input: { id: recordId, ...body },
          authorize,
        });
        const data = await translate(async () => {
          await authorize();
          const prior = await replayReceipt<unknown>(database(), call);
          if (prior) return prior.data;
          const { record } = await seen(caller, 'purchaseInvoice', recordId);
          const company = (await readCompany(database())).defaultCurrency;
          const source = (await paySources(database(), company)).find(
            (one) => one.id === body.source,
          );
          if (!source)
            refuse(
              'PURCHASING_PAY_SOURCE',
              'Choose cash or a bank account of the company.',
              'source',
            );
          if (
            !flag(record.isReturn) ||
            body.amount > -numberOf(record.outstandingAmount) + 1e-9
          )
            refuse(
              'PURCHASING_PAY_OVER',
              'More than the supplier owes back.',
              'amount',
              { context: 'total' },
            );
          return runReceipt(database(), call, (tx) =>
            documents().join(tx, async () => {
              const made = await documents().create(caller, PAYMENT, {
                values: {
                  paymentType: 'receive',
                  partyType: 'supplier',
                  party: text(record.supplier),
                  postingDate: body.date,
                  paymentSource: body.source,
                  paidAmount: body.amount,
                  receivedAmount: body.amount,
                },
                lines: {
                  references: [
                    {
                      values: {
                        referenceDoctype: 'purchaseInvoice',
                        referenceName: recordId,
                        allocatedAmount: -body.amount,
                      },
                    },
                  ],
                },
              });
              const paymentId = String(made.id);
              await documents().transition(
                caller,
                PAYMENT,
                paymentId,
                'submit',
              );
              return { id: paymentId };
            }),
          );
        });
        markReplayed(context, receipt);
        return context.json({ data });
      },
    );

    return router;
  });
