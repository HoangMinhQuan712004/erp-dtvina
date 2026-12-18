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
import { Hono, type Context } from 'hono';
import { z } from 'zod';

import { readCompany } from '../accounting/company.js';
import { dateText, text } from '../accounting/records.js';
import { documentRegistryToken } from '../documents/registry.js';
import {
  documentServiceToken,
  type DocumentCaller,
} from '../documents/service.js';
import { DocumentError } from '../documents/values.js';
import { featuresServiceToken } from '../features/service.js';
import { MIME } from '../print/renderer.js';
import { printServiceToken } from '../print/service.js';
import {
  manualOf,
  returnsSince,
  sourcesOf,
  storedRows,
} from '../purchasing/landed.js';
import { computeLanded } from '../purchasing/landed-compute.js';
import type { Source } from '../purchasing/landed-goods.js';
import {
  DISTRIBUTE_BY,
  LANDED_COST,
  RECEIVING_TYPES,
  type DistributeBy,
} from '../purchasing/landed-types.js';
import {
  invoiceCostChoices,
  previewLanded,
  remindersOf,
  slipOf,
  sourceChoices,
  takesCosts,
  vouchersOn,
} from '../purchasing/landed-view.js';
import { paySources } from '../purchasing/pay.js';
import { today, type Row } from '../purchasing/shared.js';
import { stockLedgerServiceToken } from '../stock/ledger.js';
import { voucherLedger } from '../stock/voucher-figures.js';
import { purchasingDocs } from '../../client/locales/purchasing-documents/vi-VN.js';
import { callerOf, translate } from './documents.js';
import { actorOf } from './excel.js';

const tags = ['Purchasing'];
const errors = {
  '400': apiErrorResponse(400),
  '401': apiErrorResponse(401),
  '403': apiErrorResponse(403),
  '404': apiErrorResponse(404),
};
const id = z.string().min(1).max(64);
const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/u);
const Data = z.record(z.string(), z.unknown());
const Type = z.enum(RECEIVING_TYPES);
const Params = z.object({ id });
const SlipParams = z.object({ id, chargeId: id });
const Search = z.object({ q: z.string().max(100).optional() }).strict();
const CostSearch = z
  .object({ q: z.string().max(100).optional(), voucher: id.optional() })
  .strict();
const Entry = z.object({ type: Type, id }).strict();
const Preview = z
  .object({
    id: id.optional(),
    postingDate: day.optional(),
    distributeBy: z.enum(DISTRIBUTE_BY).optional(),
    receipts: z
      .array(z.object({ receiptType: Type, receiptId: id }).strict())
      .max(100),
    charges: z
      .array(
        z
          .object({
            chargeType: z.string().max(32).nullable().optional(),
            description: z.string().max(255).nullable().optional(),
            sourceKind: z.enum(['invoice', 'manual']),
            purchaseInvoiceItem: id.nullable().optional(),
            supplier: id.nullable().optional(),
            payeeName: z.string().max(255).nullable().optional(),
            paymentSource: id.nullable().optional(),
            amount: z.number().finite().min(0).nullable().optional(),
          })
          .strict(),
      )
      .max(100),
    items: z
      .array(
        z
          .object({ receiptItemId: id, manualAmount: z.number().finite() })
          .strict(),
      )
      .max(2000)
      .optional(),
  })
  .strict();

const PAYMENT = 'paymentEntry';

/** Phân bổ chi phí mua: what the screens read beyond the document routes (dot-4 2). Writing goes through those. */
export const purchasingLandedRoutes: AppApiRouteContribution<Application> =
  defineApiRoutes((app) => {
    const router = new Hono();
    const auth = app.container.resolve(authenticationToken);
    const authz = app.container.resolve(authorizationToken);
    const database = () =>
      app.container.resolve(databaseManagerToken).connection();
    const documents = () => app.container.resolve(documentServiceToken);
    const typeOf = (key: string) =>
      app.container.resolve(documentRegistryToken).get(key)!;
    const read = <T>(work: (tx: DatabaseConnection) => Promise<T>) =>
      database().transaction(work);

    router.use(
      '/purchasing/landedCosts/*',
      auth.required(),
      authz.middleware(),
    );

    const mayDo = async (
      caller: DocumentCaller,
      type: string,
      action: string,
    ): Promise<boolean> =>
      (await documents().roleScope(caller, typeOf(type), action)) !== false;
    const requireCreate = async (caller: DocumentCaller): Promise<void> => {
      if (!(await mayDo(caller, LANDED_COST, 'create')))
        throw new DocumentError('ACTION_DENIED', 'You may not do this.');
    };
    const books = async (): Promise<boolean> =>
      !(await read((tx) =>
        app.container.resolve(featuresServiceToken).closed(tx),
      ).then((closed) => closed.has('accounting')));
    const rightsOf = async (caller: DocumentCaller) => ({
      prices:
        (await documents().groupLevels(caller, typeOf(LANDED_COST))).get(
          'price',
        ) !== 'hidden',
      books: await books(),
    });
    /** Only goods the caller may open are shared into. */
    const seeSources = async (
      caller: DocumentCaller,
      sources: readonly Source[],
    ): Promise<void> => {
      for (const type of RECEIVING_TYPES) {
        const ids = sources
          .filter((one) => one.receiptType === type)
          .map((one) => one.receiptId);
        if (!ids.length) continue;
        const seen = await documents().viewable(caller, type, ids);
        if (ids.some((one) => !seen.has(one)))
          throw new DocumentError('DOC_NOT_FOUND', 'No such document.');
      }
    };
    const visibleOf = async <T>(
      caller: DocumentCaller,
      type: string,
      list: readonly T[],
      idOf: (one: T) => string,
    ): Promise<T[]> => {
      const seen = await documents().viewable(caller, type, list.map(idOf));
      return list.filter((one) => seen.has(idOf(one)));
    };

    router.get(
      '/purchasing/landedCosts/sources',
      describeRoute({
        tags,
        summary: 'Receipts and stock invoices a buying cost can be shared into',
        description:
          'Confirmed, newest first, of those the caller may view. Needs create on the voucher.',
        operationId: 'listLandedCostSources',
        responses: { '200': dataResponse(Data), ...errors },
      }),
      apiValidator('query', Search),
      async (context) => {
        const caller = callerOf(context);
        const { q } = context.req.valid('query');
        const data = await translate(async () => {
          await requireCreate(caller);
          const found = await read((tx) => sourceChoices(tx, q ?? '', 50));
          const rows = [];
          for (const type of RECEIVING_TYPES)
            rows.push(
              ...(await visibleOf(
                caller,
                type,
                found.filter((one) => one.receiptType === type),
                (one) => one.receiptId,
              )),
            );
          return {
            rows: rows.sort((a, b) => b.date.localeCompare(a.date)),
          };
        });
        return context.json({ data });
      },
    );

    router.get(
      '/purchasing/landedCosts/invoiceLines',
      describeRoute({
        tags,
        summary: 'Invoice cost lines with something left to share',
        description:
          'Lines of confirmed invoices that are no goods, with what confirmed vouchers have not taken. Needs create on the voucher and view on the invoice.',
        operationId: 'listLandedCostInvoiceLines',
        responses: { '200': dataResponse(Data), ...errors },
      }),
      apiValidator('query', CostSearch),
      async (context) => {
        const caller = callerOf(context);
        const { q, voucher } = context.req.valid('query');
        const data = await translate(async () => {
          await requireCreate(caller);
          const found = await read((tx) =>
            invoiceCostChoices(tx, q ?? '', voucher ?? null),
          );
          return {
            rows: await visibleOf(
              caller,
              'purchaseInvoice',
              found,
              (one) => one.invoiceId,
            ),
          };
        });
        return context.json({ data });
      },
    );

    router.get(
      '/purchasing/landedCosts/paySources',
      describeRoute({
        tags,
        summary: 'Where a charge can be paid from at once',
        description:
          'Cash and the bank accounts in the company currency; empty for who may not make a payment, whose charges stay owed.',
        operationId: 'listLandedCostPaySources',
        responses: { '200': dataResponse(Data), ...errors },
      }),
      async (context) => {
        const caller = callerOf(context);
        const data = await translate(async () => {
          if (!(await mayDo(caller, PAYMENT, 'create'))) return { rows: [] };
          const company = (await readCompany(database())).defaultCurrency;
          return {
            rows: (await paySources(database(), company)).filter(
              (one) => one.currency === company,
            ),
          };
        });
        return context.json({ data });
      },
    );

    router.get(
      '/purchasing/landedCosts/entry',
      describeRoute({
        tags,
        summary: 'Whether "Phân bổ chi phí mua" is offered on a receipt',
        description:
          'For the menu of a receipt or an invoice: shown to who may make a voucher when the document brought goods into stock, with the vouchers already made on it. Needs view on the document.',
        operationId: 'readLandedCostEntry',
        responses: { '200': dataResponse(Data), ...errors },
      }),
      apiValidator('query', Entry),
      async (context) => {
        const caller = callerOf(context);
        const query = context.req.valid('query');
        const data = await translate(async () => {
          await seeSources(caller, [
            { receiptType: query.type, receiptId: query.id },
          ]);
          const found = await read(async (tx) => ({
            takes: await takesCosts(tx, {
              receiptType: query.type,
              receiptId: query.id,
            }),
            vouchers: await vouchersOn(tx, query.type, query.id),
          }));
          const create = await mayDo(caller, LANDED_COST, 'create');
          return {
            shown: create && found.takes,
            enabled: create && found.takes,
            vouchers: await visibleOf(
              caller,
              LANDED_COST,
              found.vouchers,
              (one) => one.id,
            ),
          };
        });
        return context.json({ data });
      },
    );

    router.post(
      '/purchasing/landedCosts/preview',
      describeRoute({
        tags,
        summary: 'Work out a buying cost voucher before confirming it',
        description:
          'Per line what it takes, what goes to the goods still in stock and what to the goods gone, the new price, the entries when Kế toán is on, what to remind of and why it cannot be confirmed. Writes nothing. Money is left out without the price fields. Needs create on the voucher and view on the documents named.',
        operationId: 'previewLandedCost',
        responses: { '200': dataResponse(Data), ...errors },
      }),
      apiValidator('json', Preview),
      async (context) => {
        const caller = callerOf(context);
        const body = context.req.valid('json');
        const data = await translate(async () => {
          await requireCreate(caller);
          if (
            body.id &&
            !(await documents().canView(caller, LANDED_COST, body.id))
          )
            throw new DocumentError('DOC_NOT_FOUND', 'No such voucher.');
          await seeSources(caller, body.receipts);
          const rights = await rightsOf(caller);
          const stock = app.container.resolve(stockLedgerServiceToken);
          // The stock rows the confirmation would write are written and taken back.
          const rollback = new Error('preview');
          let found: unknown;
          try {
            await read(async (tx) => {
              found = await previewLanded(
                tx,
                stock,
                {
                  id: body.id ?? null,
                  postingDate: body.postingDate ?? today(),
                  distributeBy: body.distributeBy ?? 'amount',
                  sources: body.receipts,
                  charges: body.charges,
                  manual: manualOf(body.items ?? []),
                },
                rights,
              );
              throw rollback;
            });
          } catch (error) {
            if (error !== rollback) throw error;
          }
          return found as Record<string, unknown>;
        });
        return context.json({ data });
      },
    );

    router.get(
      '/purchasing/landedCosts/:id/checks',
      describeRoute({
        tags,
        summary: 'The buttons of one voucher and why one is locked',
        description:
          'What the caller may press on the voucher, the first reason it cannot be confirmed or cancelled, what to remind of and which charge lines have a payment slip. Needs view on the voucher.',
        operationId: 'readLandedCostChecks',
        responses: { '200': dataResponse(Data), ...errors },
      }),
      apiValidator('param', Params),
      async (context) => {
        const caller = callerOf(context);
        const { id: recordId } = context.req.valid('param');
        const data = await translate(async () => {
          const record = await documents().get(caller, LANDED_COST, recordId);
          const status = String(record.status);
          const draft = status === 'draft';
          const approved = status === 'approved';
          const found = await read(async (tx) => {
            const charges = await storedRows(tx, 'landedCostCharges', recordId);
            const computed = await computeLanded(tx, {
              id: recordId,
              postingDate: dateText(record.postingDate) ?? today(),
              distributeBy: (text(record.distributeBy) ??
                'amount') as DistributeBy,
              sources: sourcesOf(
                await storedRows(tx, 'landedCostReceipts', recordId),
              ),
              charges,
              manual: manualOf(
                await storedRows(tx, 'landedCostItems', recordId),
              ),
            });
            return {
              problem: draft ? computed.problems[0] : undefined,
              reminders: await remindersOf(
                tx,
                computed.heads,
                computed.charges.map((one) => ({
                  sourceKind: one.row.sourceKind,
                  supplier: one.supplier,
                  payeeName: one.payeeName,
                  amount: one.amount,
                })),
              ),
              returns: approved ? await returnsSince(tx, recordId) : [],
              slips: charges.flatMap((row: Row) =>
                text(row.paymentNumber)
                  ? [
                      {
                        chargeId: String(row.id),
                        number: String(row.paymentNumber),
                      },
                    ]
                  : [],
              ),
            };
          });
          const may = async (action: string) =>
            documents().canAct(caller, typeOf(LANDED_COST), recordId, action);
          return {
            buttons: {
              submit: {
                shown: draft,
                enabled: draft && !found.problem && (await may('submit')),
                reason: found.problem?.code ?? null,
                metadata: found.problem?.metadata ?? null,
              },
              cancel: {
                shown: approved,
                enabled:
                  approved && !found.returns.length && (await may('cancel')),
                reason: found.returns.length
                  ? 'PURCHASING_LC_HAS_RETURN'
                  : null,
                metadata: found.returns.length
                  ? { list: found.returns.join(', ') }
                  : null,
              },
            },
            reminders: found.reminders,
            slips: found.slips,
          };
        });
        return context.json({ data });
      },
    );

    router.get(
      '/purchasing/landedCosts/:id/ledger',
      describeRoute({
        tags,
        summary: 'The stock ledger rows of a buying cost voucher',
        description:
          'The value-only rows the voucher wrote to the stock ledger, empty for a draft. Needs view on the voucher; the money needs the "Giá" group.',
        operationId: 'getLandedCostLedger',
        responses: { '200': dataResponse(Data), ...errors },
      }),
      apiValidator('param', Params),
      async (context) => {
        const caller = callerOf(context);
        const { id: recordId } = context.req.valid('param');
        const data = await translate(async () => {
          if (!(await documents().canView(caller, LANDED_COST, recordId)))
            throw new DocumentError('DOC_NOT_FOUND', 'No such voucher.');
          const priced = (await rightsOf(caller)).prices;
          const found = await voucherLedger(database(), {
            type: LANDED_COST,
            id: recordId,
          });
          return {
            rows: found.rows.map((row) =>
              priced
                ? { ...row }
                : {
                    ...row,
                    stockValueDifference: null,
                    valuationRate: null,
                    stockValue: null,
                  },
            ),
          };
        });
        return context.json({ data });
      },
    );

    const slip = async (
      context: Context,
      kind: 'landedCost' | 'purchaseReceipt',
      recordId: string,
      chargeId: string,
    ): Promise<Response> => {
      const caller = callerOf(context);
      const file = await translate(async () => {
        await documents().get(
          caller,
          kind === 'landedCost' ? LANDED_COST : 'purchaseReceipt',
          recordId,
        );
        const on = await books();
        const found = await read((tx) =>
          slipOf(tx, kind, recordId, chargeId, on),
        );
        const types = purchasingDocs.options.chargeType as Record<
          string,
          string
        >;
        return app.container
          .resolve(printServiceToken)
          .renderPaymentSlip(actorOf(context), {
            ...found,
            reason: found.reason || (types[found.chargeType] ?? ''),
          });
      });
      return new Response(new Uint8Array(file.bytes), {
        headers: {
          'Content-Type': MIME[file.extension],
          'Content-Disposition': `inline; filename="phieu-chi.${file.extension}"`,
          'Cache-Control': 'no-store',
        },
      });
    };
    const slipSpec = (summary: string, operationId: string) =>
      describeRoute({
        tags,
        summary,
        description:
          'The payment slip (02 - TT) of a charge paid at once, as PDF, under the number the confirmation gave it. Needs view on the document.',
        operationId,
        responses: {
          '200': {
            description: 'The PDF.',
            content: {
              'application/pdf': {
                schema: { type: 'string', format: 'binary' },
              },
            },
          },
          ...errors,
        },
      });

    router.get(
      '/purchasing/landedCosts/:id/charges/:chargeId/slip',
      slipSpec('The payment slip of a buying cost line', 'printLandedCostSlip'),
      apiValidator('param', SlipParams),
      (context) => {
        const params = context.req.valid('param');
        return slip(context, 'landedCost', params.id, params.chargeId);
      },
    );

    router.get(
      '/purchasing/landedCosts/receipts/:id/charges/:chargeId/slip',
      slipSpec(
        'The payment slip of a charge typed on a receipt',
        'printReceiptChargeSlip',
      ),
      apiValidator('param', SlipParams),
      (context) => {
        const params = context.req.valid('param');
        return slip(context, 'purchaseReceipt', params.id, params.chargeId);
      },
    );

    return router;
  });
