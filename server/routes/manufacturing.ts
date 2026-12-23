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
import { BOM } from '../manufacturing/bom-types.js';
import {
  makeRawMaterialRequest,
  makeWorkOrders,
  workItemsOf,
} from '../manufacturing/work-order-sales.js';
import { WORK_ORDER } from '../manufacturing/work-order-types.js';
import { featuresServiceToken } from '../features/service.js';
import {
  bomUsage,
  previewWorkOrder,
} from '../manufacturing/work-order-view.js';
import { MATERIAL_REQUEST } from '../purchasing/request-types.js';
import {
  markReplayed,
  operationReceipt,
  RECEIPT_NOTE,
} from '../shared/operation-receipt.js';
import { SALES_ORDER } from '../sales/documents.js';
import { receipted } from '../stock/receipted.js';
import { callerOf, translate } from './documents.js';

const tags = ['Manufacturing'];
const errors = {
  '400': apiErrorResponse(400),
  '401': apiErrorResponse(401),
  '403': apiErrorResponse(403),
  '404': apiErrorResponse(404),
  '409': apiErrorResponse(409),
};
const id = z.string().min(1).max(64);
const Params = z.object({ id });
const Preview = z
  .object({
    bomId: id.optional(),
    itemId: id.optional(),
    qty: z.coerce.number().finite().gt(0).max(1e12),
    sourceWarehouseId: id.optional(),
    plannedStartDate: z
      .string()
      .regex(/^\d{4}-\d{2}-\d{2}$/u)
      .optional(),
    expectedEndDate: z
      .string()
      .regex(/^\d{4}-\d{2}-\d{2}$/u)
      .optional(),
    salesOrderId: id.optional(),
    salesOrderLineId: id.optional(),
    workOrderId: id.optional(),
  })
  .strict();
const WorkItems = z
  .object({ for: z.enum(['workOrder', 'rawMaterial']).default('workOrder') })
  .strict();
const MakeWorkOrders = z
  .object({
    lines: z
      .array(
        z
          .object({
            lineId: id,
            qty: z.number().finite().gt(0).max(1e12).optional(),
          })
          .strict(),
      )
      .min(1)
      .max(200),
  })
  .strict();
const MakeRequest = z.object({ lines: z.array(id).min(1).max(200) }).strict();

const principalOf = (context: Context): string =>
  (context.get('authz' as never) as AuthorizationContext).identity.principal.id;

/**
 * The reads and commands of Lệnh sản xuất that the document routes do not have (docs/design/san-xuat-fields/dot-2-lenh-san-xuat.md): the
 * preview a new order shows, the block "Dùng" of a BOM, and what a sales order asks of Sản xuất. Writing, approving, pausing, closing and
 * cancelling an order go through the document routes. Every path closes with the switch Sản xuất (`apiPaths`, features/manifest.ts).
 */
export const manufacturingRoutes: AppApiRouteContribution<Application> =
  defineApiRoutes((app) => {
    const router = new Hono();
    const auth = app.container.resolve(authenticationToken);
    const authz = app.container.resolve(authorizationToken);
    const database = () =>
      app.container.resolve(databaseManagerToken).connection();
    const documents = () => app.container.resolve(documentServiceToken);
    const may = async (caller: DocumentCaller, key: string, action: string) => {
      const type = app.container.resolve(documentRegistryToken).get(key);
      return (
        !!type && (await documents().roleScope(caller, type, action)) !== false
      );
    };
    const need = async (
      caller: DocumentCaller,
      key: string,
      action: string,
    ) => {
      if (!(await may(caller, key, action)))
        throw new DocumentError('ACTION_DENIED', 'You may not do this.');
    };

    router.use('/manufacturing/*', auth.required(), authz.middleware());

    router.get(
      '/manufacturing/workOrders/preview',
      describeRoute({
        tags,
        summary: 'What a work order would hold before it is saved',
        description:
          'The materials the BOM asks for `qty` (the default BOM of `itemId` when no `bomId`), what is usable of each where it is taken from (`GET /stock/usable`) and what is short, and the operations with their times. What is due after the start day (else the end day, else the delivery date of `salesOrderId`) does not count. Needs create on the work order.',
        operationId: 'previewWorkOrder',
        responses: {
          '200': dataResponse(z.record(z.string(), z.unknown())),
          ...errors,
        },
      }),
      apiValidator('query', Preview),
      async (context) => {
        const query = context.req.valid('query');
        const caller = callerOf(context);
        const data = await translate(async () => {
          await need(caller, WORK_ORDER, 'create');
          // The delivery date of a sales order is told only to who may open that order.
          const seen =
            query.salesOrderId &&
            (await documents().canView(caller, 'salesOrder', query.salesOrderId));
          return previewWorkOrder(database(), {
            ...query,
            salesOrderId: seen ? query.salesOrderId : undefined,
            shortEntry:
              app.container.has(featuresServiceToken) &&
              (
                await app.container
                  .resolve(featuresServiceToken)
                  .closed(database())
              ).has('fullEntry'),
          });
        });
        return context.json({ data });
      },
    );

    router.get(
      '/manufacturing/boms/:id/usage',
      describeRoute({
        tags,
        summary: 'The work orders made from a BOM',
        description:
          'How many are open (approved, in progress or paused) and how many were completed or closed this month. Needs view on the BOM and on the work order.',
        operationId: 'getBomUsage',
        responses: {
          '200': dataResponse(z.record(z.string(), z.unknown())),
          ...errors,
        },
      }),
      apiValidator('param', Params),
      async (context) => {
        const { id: bomId } = context.req.valid('param');
        const caller = callerOf(context);
        const data = await translate(async () => {
          await need(caller, WORK_ORDER, 'view');
          await documents().get(caller, BOM, bomId);
          return bomUsage(database(), bomId);
        });
        return context.json({ data });
      },
    );

    router.get(
      '/manufacturing/salesOrders/:id/workItems',
      describeRoute({
        tags,
        summary: 'The lines of a sales order Sản xuất can work on',
        description:
          'The lines with a default BOM and something left: for `workOrder` the quantity not yet asked of work orders, for `rawMaterial` the whole line (ERPNext `get_work_order_items`). Needs view on the sales order and create on the work order.',
        operationId: 'getSalesOrderWorkItems',
        responses: {
          '200': dataResponse(z.array(z.record(z.string(), z.unknown()))),
          ...errors,
        },
      }),
      apiValidator('param', Params),
      apiValidator('query', WorkItems),
      async (context) => {
        const { id: orderId } = context.req.valid('param');
        const { for: purpose } = context.req.valid('query');
        const caller = callerOf(context);
        const data = await translate(async () => {
          await documents().get(caller, SALES_ORDER, orderId);
          await need(
            caller,
            purpose === 'workOrder' ? WORK_ORDER : MATERIAL_REQUEST,
            'create',
          );
          return workItemsOf(database(), orderId, purpose === 'rawMaterial');
        });
        return context.json({ data });
      },
    );

    router.post(
      '/manufacturing/salesOrders/:id/workOrders',
      describeRoute({
        tags,
        summary: 'Draft work orders from the chosen lines of a sales order',
        description: `One draft work order a line, from its default BOM, for the quantity given (what is left when none). Needs view on the sales order and create on the work order. Refusals are \`ACCOUNTING_MFG_*\`.${RECEIPT_NOTE}`,
        operationId: 'makeSalesOrderWorkOrders',
        responses: {
          '200': dataResponse(z.array(z.record(z.string(), z.unknown()))),
          ...errors,
        },
      }),
      apiValidator('param', Params),
      apiValidator('json', MakeWorkOrders),
      async (context) => {
        const { id: orderId } = context.req.valid('param');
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
            `manufacturing.salesOrder.workOrders:${orderId}`,
            body,
            (tx) =>
              makeWorkOrders(tx, { documents }, caller, orderId, body.lines),
            async () => {
              await documents().get(caller, SALES_ORDER, orderId);
              await need(caller, WORK_ORDER, 'create');
            },
          ),
        );
        markReplayed(context, receipt);
        return context.json({ data });
      },
    );

    router.post(
      '/manufacturing/salesOrders/:id/rawMaterialRequest',
      describeRoute({
        tags,
        summary: 'A draft request for the raw materials of a sales order',
        description: `The BOMs of the chosen lines taken apart, the stock on hand taken off, and what is missing asked for in a draft request to buy. \`made\` is null when every material is already in stock. Needs view on the sales order and create on the material request.${RECEIPT_NOTE}`,
        operationId: 'makeSalesOrderRawMaterialRequest',
        responses: {
          '200': dataResponse(z.record(z.string(), z.unknown())),
          ...errors,
        },
      }),
      apiValidator('param', Params),
      apiValidator('json', MakeRequest),
      async (context) => {
        const { id: orderId } = context.req.valid('param');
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
            `manufacturing.salesOrder.rawMaterialRequest:${orderId}`,
            body,
            (tx) =>
              makeRawMaterialRequest(
                tx,
                { documents },
                caller,
                orderId,
                body.lines,
              ),
            async () => {
              await documents().get(caller, SALES_ORDER, orderId);
              await need(caller, MATERIAL_REQUEST, 'create');
            },
          ),
        );
        markReplayed(context, receipt);
        return context.json({ data });
      },
    );
    return router;
  });
