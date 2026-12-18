import { authenticationToken } from '@nocobase/app-plugin-authentication';
import {
  authorizationToken,
  type AuthorizationContext,
} from '@nocobase/app-plugin-authorization/server';
import type { Application } from '@nocobase/app-server/application';
import { driveManagerToken } from '@nocobase/app-server/drive';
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

import { accountingMailerToken } from '../accounting/accounting-mail.js';
import { auditServiceToken } from '../audit/service.js';
import { documentRegistryToken } from '../documents/registry.js';
import {
  documentServiceToken,
  type DocumentCaller,
} from '../documents/service.js';
import { DocumentError } from '../documents/values.js';
import { featuresServiceToken } from '../features/service.js';
import { printServiceToken } from '../print/service.js';
import {
  createComparisonOrders,
  createQuotationOrders,
  loadComparison,
  quotationOrdering,
  presentComparison,
  type Pick,
} from '../purchasing/comparison.js';
import { PURCHASE_ORDER } from '../purchasing/documents.js';
import { createQuotation } from '../purchasing/quote-commands.js';
import {
  REQUEST_FOR_QUOTATION,
  SUPPLIER_QUOTATION,
} from '../purchasing/quote-types.js';
import {
  QUOTATION_TABS,
  quotationList,
  quotationView,
  RFQ_TABS,
  rfqList,
  rfqView,
  type QuoteViewDeps,
} from '../purchasing/quote-view.js';
import { renderRfqMail } from '../purchasing/rfq-mail.js';
import {
  RFQ_SCENARIO,
  sendRfq,
  supplierFile,
  type RfqSendDeps,
} from '../purchasing/rfq-send.js';
import {
  markReplayed,
  operationReceipt,
  RECEIPT_NOTE,
} from '../shared/operation-receipt.js';
import { receipted } from '../stock/receipted.js';
import { callerOf, translate } from './documents.js';

const tags = ['Purchasing'];
const errors = {
  '400': apiErrorResponse(400),
  '401': apiErrorResponse(401),
  '403': apiErrorResponse(403),
  '404': apiErrorResponse(404),
  '409': apiErrorResponse(409),
};
const answer = {
  '200': dataResponse(z.record(z.string(), z.unknown())),
  ...errors,
};
const id = z.string().min(1).max(64);
const Params = z.object({ id });
const RowParams = z.object({ id, rowId: id });
const listQuery = <Tabs extends readonly [string, ...string[]]>(tabs: Tabs) =>
  z.object({
    tab: z.enum(tabs).default('all' as never),
    search: z.string().max(200).optional(),
    page: z.coerce.number().int().min(1).max(200).default(1),
    pageSize: z.coerce.number().int().min(1).max(100).default(50),
  });
const Picks = z
  .object({
    picks: z
      .array(z.object({ requestItemId: id, quotationItemId: id }).strict())
      .max(500),
    warehouse: id.optional(),
  })
  .strict();
const Ordering = z.object({ warehouse: id.optional() }).strict();
const Send = z
  .object({
    supplierRows: z.array(id).min(1).max(100),
    subject: z.string().max(255).optional(),
    message: z.string().max(10_000).optional(),
  })
  .strict();
const NewQuotation = z.object({ supplier: id }).strict();

const principalOf = (context: Context): string =>
  (context.get('authz' as never) as AuthorizationContext).identity.principal.id;

/**
 * Hỏi giá, Báo giá nhà cung cấp and So sánh báo giá (dot-3, mục 3 to 5): what the screens read and the commands the
 * document routes do not have. Writing, submitting, closing and cancelling go through the document routes. Both paths
 * close with the item "Hỏi và so sánh giá" and with Mua hàng (features/manifest.ts).
 */
export const purchasingQuoteRoutes: AppApiRouteContribution<Application> =
  defineApiRoutes((app) => {
    const router = new Hono();
    const auth = app.container.resolve(authenticationToken);
    const authz = app.container.resolve(authorizationToken);
    const database = () =>
      app.container.resolve(databaseManagerToken).connection();
    const documents = () => app.container.resolve(documentServiceToken);
    const typeOf = (key: string) =>
      app.container.resolve(documentRegistryToken).get(key);
    const closed = async (tx: DatabaseConnection) =>
      app.container.resolve(featuresServiceToken).closed(tx);
    const mailer = () =>
      app.container.has(accountingMailerToken)
        ? app.container.resolve(accountingMailerToken)
        : undefined;
    const letter: RfqSendDeps['letter'] = async (values) => {
      const found = mailer();
      return found
        ? renderRfqMail(values, await found.translator())
        : { subject: values.number, body: '' };
    };
    const sendDeps: RfqSendDeps = {
      connection: database,
      print: () => app.container.resolve(printServiceToken),
      mailer,
      disk: () => app.container.resolve(driveManagerToken).use(),
      audit: () =>
        app.container.has(auditServiceToken)
          ? app.container.resolve(auditServiceToken)
          : undefined,
      letter,
      language: () => {
        const locale = mailer()?.locale;
        return locale === 'en-US' || locale === 'zh-CN' ? locale : 'vi-VN';
      },
    };
    const viewDeps: QuoteViewDeps = {
      mail: async () => {
        const found = mailer();
        return found ? found.canSend(RFQ_SCENARIO) : 'notConfigured';
      },
      defaultSubject: async (number) =>
        (await letter({ number, company: '', supplier: '' })).subject,
      closed,
    };

    const may = async (caller: DocumentCaller, key: string, action: string) => {
      const type = typeOf(key);
      return (
        !!type && (await documents().roleScope(caller, type, action)) !== false
      );
    };
    /** The person sees the record (else 403 or 404, as a read of it answers) and may do `action` on it. */
    const assertCan = async (
      caller: DocumentCaller,
      key: string,
      recordId: string,
      action: string,
    ) => {
      await documents().get(caller, key, recordId);
      const type = typeOf(key);
      if (!type || !(await documents().canAct(caller, type, recordId, action)))
        throw new DocumentError('ACTION_DENIED', 'You may not do this.');
    };
    /** The request is seen and the person may create the documents of `key`. */
    const assertMayCreate = async (
      caller: DocumentCaller,
      rfqId: string,
      key: string,
    ) => {
      await documents().get(caller, REQUEST_FOR_QUOTATION, rfqId);
      if (!(await may(caller, key, 'create')))
        throw new DocumentError('ACTION_DENIED', 'You may not do this.');
    };
    /** The quotations of a request the person may view; none when they may view no quotation. */
    const visibleQuotations = async (
      caller: DocumentCaller,
      rfqId: string,
    ): Promise<Set<string>> => {
      const type = typeOf(SUPPLIER_QUOTATION);
      if (!type || (await documents().viewScope(caller, type)) === false)
        return new Set();
      const ids = (
        await database()
          .query.selectFrom('supplierQuotations')
          .select(['id'])
          .where('requestForQuotation', '=', rfqId)
          .execute<{ id: string }>()
      ).map((row) => String(row.id));
      return documents().viewable(caller, SUPPLIER_QUOTATION, ids);
    };
    const priced = async (caller: DocumentCaller) => {
      const type = typeOf(SUPPLIER_QUOTATION);
      if (!type) return false;
      const levels = await documents().groupLevels(caller, type);
      return (levels.get('price') ?? 'edit') !== 'hidden';
    };
    const orderingState = async (connection: DatabaseConnection) => {
      const off = await closed(connection);
      return {
        ordering: !off.types.has(PURCHASE_ORDER),
        stock: !off.has('stock'),
      };
    };
    const comparison = async (
      caller: DocumentCaller,
      rfqId: string,
      picks?: readonly Pick[],
    ) => {
      await documents().get(caller, REQUEST_FOR_QUOTATION, rfqId);
      if (!(await may(caller, SUPPLIER_QUOTATION, 'view')))
        throw new DocumentError(
          'ACTION_DENIED',
          'You may not view quotations.',
        );
      const connection = database();
      const model = await loadComparison(
        connection,
        rfqId,
        await visibleQuotations(caller, rfqId),
      );
      return presentComparison(
        connection,
        model,
        {
          priced: await priced(caller),
          order: await may(caller, PURCHASE_ORDER, 'create'),
          ...(await orderingState(connection)),
        },
        picks,
      );
    };
    for (const path of ['/purchasing/rfqs', '/purchasing/quotations']) {
      router.use(path, auth.required(), authz.middleware());
      router.use(`${path}/*`, auth.required(), authz.middleware());
    }

    router.get(
      '/purchasing/rfqs',
      describeRoute({
        tags,
        summary: 'Requests for quotation',
        description:
          'The requests the caller may view with their stage, newest first, and the count of each tab (up to 10 000). `tab`: all, draft, waiting (quotations still missing), closed. Needs view on the request for quotation.',
        operationId: 'listRequestsForQuotation',
        responses: answer,
      }),
      apiValidator('query', listQuery(RFQ_TABS)),
      async (context) => {
        const query = context.req.valid('query');
        const data = await translate(() =>
          rfqList(documents(), callerOf(context), query),
        );
        return context.json({ data });
      },
    );

    router.get(
      '/purchasing/rfqs/:id',
      describeRoute({
        tags,
        summary: 'A request for quotation with its suppliers and buttons',
        description:
          'Each supplier with whether they have answered, the email that would be used, when it was sent and the latest quotation; for each button whether it is enabled and why it is locked. Needs view on the request.',
        operationId: 'getRequestForQuotationView',
        responses: answer,
      }),
      apiValidator('param', Params),
      async (context) => {
        const { id: rfqId } = context.req.valid('param');
        const caller = callerOf(context);
        const data = await translate(async () => {
          await documents().get(caller, REQUEST_FOR_QUOTATION, rfqId);
          const type = typeOf(REQUEST_FOR_QUOTATION)!;
          return rfqView(
            database(),
            viewDeps,
            rfqId,
            {
              send: await documents().canAct(caller, type, rfqId, 'submit'),
              quote: await may(caller, SUPPLIER_QUOTATION, 'create'),
              compare: await may(caller, SUPPLIER_QUOTATION, 'view'),
            },
            await visibleQuotations(caller, rfqId),
          );
        });
        return context.json({ data });
      },
    );

    router.post(
      '/purchasing/rfqs/:id/send',
      describeRoute({
        tags,
        summary: 'Email a request for quotation to its suppliers',
        description:
          'One email and one PDF for each supplier row, naming that supplier alone. Needs submit on the request, which must be approved. Requires an `Idempotency-Key` header: the same key emails only the rows not yet done. Refusals are `PURCHASING_MAIL_*`, `PURCHASING_RFQ_*`.',
        operationId: 'sendRequestForQuotation',
        responses: answer,
      }),
      apiValidator('param', Params),
      apiValidator('json', Send),
      async (context) => {
        const { id: rfqId } = context.req.valid('param');
        const body = context.req.valid('json');
        const caller = callerOf(context);
        // Refuses a request without the header.
        operationReceipt(context, app.appName, principalOf(context));
        const key = `${principalOf(context)}:${context.req.header('Idempotency-Key')}`;
        const data = await translate(async () => {
          await assertCan(caller, REQUEST_FOR_QUOTATION, rfqId, 'submit');
          return sendRfq(sendDeps, caller, rfqId, body, key);
        });
        return context.json({ data });
      },
    );

    router.get(
      '/purchasing/rfqs/:id/suppliers/:rowId/pdf',
      describeRoute({
        tags,
        summary: 'The PDF of a request for quotation for one supplier',
        description:
          'The file that would be emailed, to print and send by hand. It names that supplier alone. Needs submit on the request, which must be approved.',
        operationId: 'getRequestForQuotationFile',
        responses: {
          '200': {
            description: 'The PDF.',
            content: { 'application/pdf': {} },
          },
          ...errors,
        },
      }),
      apiValidator('param', RowParams),
      async (context) => {
        const { id: rfqId, rowId } = context.req.valid('param');
        const caller = callerOf(context);
        const file = await translate(async () => {
          await assertCan(caller, REQUEST_FOR_QUOTATION, rfqId, 'submit');
          return supplierFile(sendDeps, caller, rfqId, rowId);
        });
        return context.body(new Uint8Array(file.bytes), 200, {
          'Content-Type': 'application/pdf',
          'Content-Disposition': `attachment; filename="${file.fileName}"`,
          'Cache-Control': 'private, no-store',
        });
      },
    );

    router.get(
      '/purchasing/rfqs/:id/comparison',
      describeRoute({
        tags,
        summary: 'The quotations of a request compared',
        description:
          'Lines by supplier with the price a stock unit in the company currency before tax, the lowest of each line, what buying all from one supplier would cost, and the button to make orders. A person without the price group of the quotation gets no money. Needs view on the request and on the quotation.',
        operationId: 'getQuotationComparison',
        responses: answer,
      }),
      apiValidator('param', Params),
      async (context) => {
        const { id: rfqId } = context.req.valid('param');
        const caller = callerOf(context);
        const data = await translate(() => comparison(caller, rfqId));
        return context.json({ data });
      },
    );

    router.post(
      '/purchasing/rfqs/:id/comparison',
      describeRoute({
        tags,
        summary: 'The comparison for the lines a person picked',
        description:
          'The same answer as the GET, with the totals and the number of orders of `picks`. Writes nothing.',
        operationId: 'previewQuotationComparison',
        responses: answer,
      }),
      apiValidator('param', Params),
      apiValidator('json', Picks),
      async (context) => {
        const { id: rfqId } = context.req.valid('param');
        const { picks } = context.req.valid('json');
        const caller = callerOf(context);
        const data = await translate(() => comparison(caller, rfqId, picks));
        return context.json({ data });
      },
    );

    router.post(
      '/purchasing/rfqs/:id/comparison/createOrders',
      describeRoute({
        tags,
        summary: 'Draft purchase orders from the lines picked',
        description: `One draft order a supplier and currency, at the quoted prices, of what the request still needs. Needs view on the request and the quotations, their price group, and create on the purchase order. Refusals are \`PURCHASING_CMP_*\`, \`PURCHASING_SQ_*\`.${RECEIPT_NOTE}`,
        operationId: 'quotationComparisonCreateOrders',
        responses: {
          '200': dataResponse(z.array(z.record(z.string(), z.unknown()))),
          ...errors,
        },
      }),
      apiValidator('param', Params),
      apiValidator('json', Picks),
      async (context) => {
        const { id: rfqId } = context.req.valid('param');
        const body = context.req.valid('json');
        const caller = callerOf(context);
        const receipt = operationReceipt(
          context,
          app.appName,
          principalOf(context),
        );
        const data = await translate(async () => {
          const assert = async () => {
            await assertMayCreate(caller, rfqId, PURCHASE_ORDER);
            if (!(await priced(caller)))
              throw new DocumentError(
                'ACTION_DENIED',
                'You may not see the prices.',
              );
          };
          await assert();
          const visible = await visibleQuotations(caller, rfqId);
          return receipted(
            database(),
            receipt,
            `purchasing.rfq.createOrders:${rfqId}`,
            body,
            (tx) =>
              createComparisonOrders(
                tx,
                { documents, closed },
                caller,
                rfqId,
                body.picks,
                visible,
                body.warehouse,
              ),
            assert,
          );
        });
        markReplayed(context, receipt);
        return context.json({ data });
      },
    );

    router.post(
      '/purchasing/rfqs/:id/createQuotation',
      describeRoute({
        tags,
        summary: 'A draft quotation of a supplier asked',
        description: `The lines and quantities of the request, without prices. Needs view on the request and create on the quotation.${RECEIPT_NOTE}`,
        operationId: 'requestForQuotationCreateQuotation',
        responses: answer,
      }),
      apiValidator('param', Params),
      apiValidator('json', NewQuotation),
      async (context) => {
        const { id: rfqId } = context.req.valid('param');
        const body = context.req.valid('json');
        const caller = callerOf(context);
        const receipt = operationReceipt(
          context,
          app.appName,
          principalOf(context),
        );
        const data = await translate(() =>
          receipted(
            database(),
            receipt,
            `purchasing.rfq.createQuotation:${rfqId}`,
            body,
            (tx) =>
              createQuotation(tx, { documents }, caller, rfqId, body.supplier),
            () => assertMayCreate(caller, rfqId, SUPPLIER_QUOTATION),
          ),
        );
        markReplayed(context, receipt);
        return context.json({ data });
      },
    );

    router.get(
      '/purchasing/quotations',
      describeRoute({
        tags,
        summary: 'Supplier quotations',
        description:
          'The quotations the caller may view with their stage, newest first, and the count of each tab (up to 10 000). `tab`: all, draft, valid, expired (past the last day of the price and not all ordered), ordered. Needs view on the quotation.',
        operationId: 'listSupplierQuotations',
        responses: answer,
      }),
      apiValidator('query', listQuery(QUOTATION_TABS)),
      async (context) => {
        const query = context.req.valid('query');
        const data = await translate(() =>
          quotationList(documents(), callerOf(context), query),
        );
        return context.json({ data });
      },
    );

    router.get(
      '/purchasing/quotations/:id',
      describeRoute({
        tags,
        summary: 'What has been ordered of a quotation',
        description:
          'Its stage, the quantity of each line ordered and still open, the orders made from it and the button to order what is left. No money: that comes with the document itself. Needs view on the quotation.',
        operationId: 'getSupplierQuotationView',
        responses: answer,
      }),
      apiValidator('param', Params),
      async (context) => {
        const { id: quotationId } = context.req.valid('param');
        const caller = callerOf(context);
        const data = await translate(async () => {
          await documents().get(caller, SUPPLIER_QUOTATION, quotationId);
          const connection = database();
          return {
            ...(await quotationView(connection, quotationId)),
            actions: {
              createOrders: await quotationOrdering(connection, quotationId, {
                priced: await priced(caller),
                order: await may(caller, PURCHASE_ORDER, 'create'),
                ...(await orderingState(connection)),
              }),
            },
          };
        });
        return context.json({ data });
      },
    );

    router.post(
      '/purchasing/quotations/:id/createOrders',
      describeRoute({
        tags,
        summary: 'Draft purchase orders of what is left of a quotation',
        description: `The lines not yet ordered, at the quoted prices; the quotation needs no request for quotation. Needs view on the quotation, its price group, and create on the purchase order. Refusals are \`PURCHASING_SQ_*\`, \`PURCHASING_MR_*\`.${RECEIPT_NOTE}`,
        operationId: 'supplierQuotationCreateOrders',
        responses: {
          '200': dataResponse(z.array(z.record(z.string(), z.unknown()))),
          ...errors,
        },
      }),
      apiValidator('param', Params),
      apiValidator('json', Ordering),
      async (context) => {
        const { id: quotationId } = context.req.valid('param');
        const body = context.req.valid('json');
        const caller = callerOf(context);
        const receipt = operationReceipt(
          context,
          app.appName,
          principalOf(context),
        );
        const data = await translate(async () => {
          const assert = async () => {
            await documents().get(caller, SUPPLIER_QUOTATION, quotationId);
            if (
              !(await may(caller, PURCHASE_ORDER, 'create')) ||
              !(await priced(caller))
            )
              throw new DocumentError('ACTION_DENIED', 'You may not do this.');
          };
          await assert();
          return receipted(
            database(),
            receipt,
            `purchasing.quotation.createOrders:${quotationId}`,
            body,
            (tx) =>
              createQuotationOrders(
                tx,
                { documents, closed },
                caller,
                quotationId,
                body.warehouse,
              ),
            assert,
          );
        });
        markReplayed(context, receipt);
        return context.json({ data });
      },
    );

    return router;
  });
