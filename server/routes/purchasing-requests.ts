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
import { databaseManagerToken } from '@nocobase/db';
import { Hono, type Context } from 'hono';
import { z } from 'zod';

import { documentRegistryToken } from '../documents/registry.js';
import {
  documentServiceToken,
  type DocumentCaller,
} from '../documents/service.js';
import { DocumentError } from '../documents/values.js';
import { featuresServiceToken } from '../features/service.js';
import { PURCHASE_ORDER } from '../purchasing/documents.js';
import {
  createEntry,
  createOrders,
  setLineSuppliers,
} from '../purchasing/request-commands.js';
import { createRfq } from '../purchasing/quote-commands.js';
import { REQUEST_FOR_QUOTATION } from '../purchasing/quote-types.js';
import { MATERIAL_REQUEST } from '../purchasing/request-types.js';
import {
  REQUEST_TABS,
  requestList,
  requestView,
  type ViewDeps,
} from '../purchasing/request-view.js';
import {
  markReplayed,
  operationReceipt,
  RECEIPT_NOTE,
} from '../shared/operation-receipt.js';
import { STOCK_ENTRY } from '../stock/documents.js';
import { receipted } from '../stock/receipted.js';
import { userDirectoryToken } from '../users/directory.js';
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
const Params = z.object({ id });
const ListQuery = z.object({
  tab: z.enum(REQUEST_TABS).default('all'),
  search: z.string().max(200).optional(),
  page: z.coerce.number().int().min(1).max(10_000).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(50),
});
const Orders = z
  .object({
    lines: z
      .array(
        z
          .object({
            lineId: id,
            supplier: id.nullable().optional(),
            qty: z.number().finite().min(0).max(1e12).optional(),
          })
          .strict(),
      )
      .min(1)
      .max(500),
  })
  .strict();
const Rfq = z.object({ suppliers: z.array(id).max(100).optional() }).strict();
const Suppliers = z
  .object({
    lines: z
      .array(z.object({ lineId: id, supplier: id.nullable() }).strict())
      .min(1)
      .max(500),
  })
  .strict();

const principalOf = (context: Context): string =>
  (context.get('authz' as never) as AuthorizationContext).identity.principal.id;

/**
 * Yêu cầu vật tư (dot-3, mục 1): what the screens read and the commands the document routes do not have. Writing,
 * submitting, closing and cancelling a request go through the document routes. `purchasing/requests` closes with the
 * item "Yêu cầu vật tư" and with Mua hàng (features/manifest.ts).
 */
export const purchasingRequestRoutes: AppApiRouteContribution<Application> =
  defineApiRoutes((app) => {
    const router = new Hono();
    const auth = app.container.resolve(authenticationToken);
    const authz = app.container.resolve(authorizationToken);
    const database = () =>
      app.container.resolve(databaseManagerToken).connection();
    const documents = () => app.container.resolve(documentServiceToken);
    const viewDeps: ViewDeps = {
      userName: async (userId) =>
        app.container.has(userDirectoryToken)
          ? (await app.container.resolve(userDirectoryToken).people()).find(
              (person) => person.id === userId,
            )?.name
          : undefined,
      closed: async (tx) =>
        app.container.has(featuresServiceToken)
          ? app.container.resolve(featuresServiceToken).closed(tx)
          : new Set<'stock' | 'purchaseOrdering'>(),
    };
    const may = async (caller: DocumentCaller, key: string, action: string) => {
      const type = app.container.resolve(documentRegistryToken).get(key);
      return (
        !!type && (await documents().roleScope(caller, type, action)) !== false
      );
    };
    /** The person sees the request (else 403 or 404, as a read of it answers) and may make what it asks. */
    const assertMay = async (
      caller: DocumentCaller,
      requestId: string,
      key: string,
    ) => {
      await documents().get(caller, MATERIAL_REQUEST, requestId);
      if (!(await may(caller, key, 'create')))
        throw new DocumentError('ACTION_DENIED', 'You may not do this.');
    };
    const view = async (caller: DocumentCaller, requestId: string) =>
      requestView(database(), viewDeps, requestId, {
        order: await may(caller, PURCHASE_ORDER, 'create'),
        entry: await may(caller, STOCK_ENTRY, 'create'),
        rfq: await may(caller, REQUEST_FOR_QUOTATION, 'create'),
      });

    router.use('/purchasing/requests', auth.required(), authz.middleware());
    router.use('/purchasing/requests/*', auth.required(), authz.middleware());

    router.get(
      '/purchasing/requests',
      describeRoute({
        tags,
        summary: 'Material requests',
        description:
          'The requests the caller may view, with the stage and the percents worked out. `tab`: all, toOrder (approved, not all ordered), waiting (ordered, not all received), draft. `search` looks in the number, the items and the requester. Needs view on the material request.',
        operationId: 'listMaterialRequests',
        responses: {
          '200': dataResponse(z.record(z.string(), z.unknown())),
          ...errors,
        },
      }),
      apiValidator('query', ListQuery),
      async (context) => {
        const query = context.req.valid('query');
        const caller = callerOf(context);
        const data = await translate(async () => {
          const found = await documents().list(
            caller,
            MATERIAL_REQUEST,
            {},
            { idsOnly: true },
          );
          return requestList(
            database(),
            viewDeps,
            found.items.map((item) => String(item.id)),
            query,
          );
        });
        return context.json({ data });
      },
    );

    router.get(
      '/purchasing/requests/:id',
      describeRoute({
        tags,
        summary: 'A material request with its figures and buttons',
        description:
          'Lines with what was ordered, received and is still to order, the documents made from it, and for each button whether it is shown, enabled, why it is locked and how many documents it makes. Needs view on the request.',
        operationId: 'getMaterialRequestView',
        responses: {
          '200': dataResponse(z.record(z.string(), z.unknown())),
          ...errors,
        },
      }),
      apiValidator('param', Params),
      async (context) => {
        const { id: requestId } = context.req.valid('param');
        const caller = callerOf(context);
        const data = await translate(async () => {
          await documents().get(caller, MATERIAL_REQUEST, requestId);
          return view(caller, requestId);
        });
        return context.json({ data });
      },
    );

    router.post(
      '/purchasing/requests/:id/createOrders',
      describeRoute({
        tags,
        summary: 'Draft purchase orders from a material request',
        description: `One draft order a supplier, of what is not yet ordered (drafts counted), or of \`qty\` in the unit of the request line. A supplier sent is kept on the line. Needs view on the request and create on the purchase order. Refusals are \`PURCHASING_MR_*\`.${RECEIPT_NOTE}`,
        operationId: 'materialRequestCreateOrders',
        responses: {
          '200': dataResponse(z.array(z.record(z.string(), z.unknown()))),
          ...errors,
        },
      }),
      apiValidator('param', Params),
      apiValidator('json', Orders),
      async (context) => {
        const { id: requestId } = context.req.valid('param');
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
            `purchasing.request.createOrders:${requestId}`,
            body,
            (tx) =>
              createOrders(tx, { documents }, caller, requestId, body.lines),
            () => assertMay(caller, requestId, PURCHASE_ORDER),
          ),
        );
        markReplayed(context, receipt);
        return context.json({ data });
      },
    );

    router.post(
      '/purchasing/requests/:id/createRfq',
      describeRoute({
        tags,
        summary: 'A draft request for quotation from a material request',
        description: `Of the lines still to order, to \`suppliers\`, else to the usual suppliers of those lines. Needs view on the request and create on the request for quotation.${RECEIPT_NOTE}`,
        operationId: 'materialRequestCreateRfq',
        responses: {
          '200': dataResponse(z.record(z.string(), z.unknown())),
          ...errors,
        },
      }),
      apiValidator('param', Params),
      apiValidator('json', Rfq),
      async (context) => {
        const { id: requestId } = context.req.valid('param');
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
            `purchasing.request.createRfq:${requestId}`,
            body,
            (tx) =>
              createRfq(tx, { documents }, caller, requestId, body.suppliers),
            () => assertMay(caller, requestId, REQUEST_FOR_QUOTATION),
          ),
        );
        markReplayed(context, receipt);
        return context.json({ data });
      },
    );

    router.post(
      '/purchasing/requests/:id/createEntry',
      describeRoute({
        tags,
        summary: 'A draft stock entry from a material request',
        description: `A transfer or issue of what the request still needs. Needs view on the request and create on the stock entry. Refusals are \`PURCHASING_MR_*\`.${RECEIPT_NOTE}`,
        operationId: 'materialRequestCreateEntry',
        responses: {
          '200': dataResponse(z.record(z.string(), z.unknown())),
          ...errors,
        },
      }),
      apiValidator('param', Params),
      async (context) => {
        const { id: requestId } = context.req.valid('param');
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
            `purchasing.request.createEntry:${requestId}`,
            {},
            (tx) => createEntry(tx, { documents }, caller, requestId),
            () => assertMay(caller, requestId, STOCK_ENTRY),
          ),
        );
        markReplayed(context, receipt);
        return context.json({ data });
      },
    );

    router.post(
      '/purchasing/requests/:id/suppliers',
      describeRoute({
        tags,
        summary: 'Choose the supplier of the lines of a material request',
        description: `Also after approval, until the request is closed or cancelled. Needs view on the request and create on the purchase order.${RECEIPT_NOTE}`,
        operationId: 'materialRequestSetSuppliers',
        responses: {
          '200': dataResponse(z.record(z.string(), z.unknown())),
          ...errors,
        },
      }),
      apiValidator('param', Params),
      apiValidator('json', Suppliers),
      async (context) => {
        const { id: requestId } = context.req.valid('param');
        const body = context.req.valid('json');
        const caller = callerOf(context);
        const receipt = operationReceipt(
          context,
          app.appName,
          principalOf(context),
        );
        const data = await translate(async () => {
          await receipted(
            database(),
            receipt,
            `purchasing.request.suppliers:${requestId}`,
            body,
            (tx) => setLineSuppliers(tx, requestId, body.lines),
            () => assertMay(caller, requestId, PURCHASE_ORDER),
          );
          return view(caller, requestId);
        });
        markReplayed(context, receipt);
        return context.json({ data });
      },
    );

    return router;
  });
