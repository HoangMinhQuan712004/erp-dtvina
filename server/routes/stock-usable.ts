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
import { databaseManagerToken } from '@nocobase/db';
import { Hono } from 'hono';
import { z } from 'zod';

import { companyToday } from '../accounting/company-today.js';
import { documentRegistryToken } from '../documents/registry.js';
import { documentServiceToken } from '../documents/service.js';
import { DocumentError } from '../documents/values.js';
import { featuresServiceToken } from '../features/service.js';
import { salesOrderDelay, workOrderDelays } from '../stock/delay.js';
import { delayView, usableView } from '../stock/usable-view.js';
import { callerOf, translate } from './documents.js';

const tags = ['Stock'];
const errors = {
  '400': apiErrorResponse(400),
  '401': apiErrorResponse(401),
  '403': apiErrorResponse(403),
};
const id = z.string().min(1).max(64);
const Usable = z
  .object({
    items: z.string().min(1).max(14000),
    warehouse: id.optional(),
    needBy: z
      .string()
      .regex(/^\d{4}-\d{2}-\d{2}$/u)
      .optional(),
    excludeSalesOrder: id.optional(),
    excludeWorkOrder: id.optional(),
  })
  .strict();

/** The documents that read the figure: whoever may open or write one of them may ask for it. */
const READERS = [
  'salesOrder',
  'workOrder',
  'materialRequest',
  'purchaseOrder',
] as const;

/**
 * "Còn dùng được" with its parts, and why an order may be late (`stock/usable.ts`, `stock/delay.ts`). Closed with Kho.
 */
export const stockUsableRoutes: AppApiRouteContribution<Application> =
  defineApiRoutes((app) => {
    const router = new Hono();
    const auth = app.container.resolve(authenticationToken);
    const authz = app.container.resolve(authorizationToken);
    const database = () =>
      app.container.resolve(databaseManagerToken).connection();
    const documents = () => app.container.resolve(documentServiceToken);
    const registry = () => app.container.resolve(documentRegistryToken);
    const denied = () =>
      new DocumentError('ACTION_DENIED', 'You may not see this.');

    router.use('/stock/usable', auth.required(), authz.middleware());
    router.use('/stock/delays/*', auth.required(), authz.middleware());

    router.get(
      '/stock/usable',
      describeRoute({
        tags,
        summary: 'What is usable of some items, and every part of the figure',
        description:
          'For each stock item of `items` (comma-separated, at most 200), in stock units: on hand, on the way, being made, less what confirmed sales orders are owed and confirmed work orders still have to take; each part with its document and day. Without a `warehouse` every warehouse counts. What is due after `needBy` is not counted and is marked `late`. A document the person may not open has no id, number or partner. Needs view or create on a sales order, work order, material request or purchase order.',
        operationId: 'getStockUsable',
        responses: {
          '200': dataResponse(z.record(z.string(), z.unknown())),
          ...errors,
        },
      }),
      apiValidator('query', Usable),
      async (context) => {
        const query = context.req.valid('query');
        const caller = callerOf(context);
        const data = await translate(async () => {
          let allowed = false;
          for (const key of READERS) {
            const type = registry().get(key);
            if (!type) continue;
            for (const action of ['view', 'create'])
              allowed ||=
                (await documents().roleScope(caller, type, action)) !== false;
          }
          if (!allowed) throw denied();
          return usableView(database(), documents(), registry(), caller, {
            items: [...new Set(query.items.split(',').filter(Boolean))].slice(
              0,
              200,
            ),
            warehouse: query.warehouse ?? null,
            needBy: query.needBy ?? null,
            exclude: new Set(
              [query.excludeSalesOrder, query.excludeWorkOrder].filter(
                (value): value is string => !!value,
              ),
            ),
          });
        });
        return context.json({ data });
      },
    );

    for (const [path, key, operationId] of [
      ['salesOrders', 'salesOrder', 'getSalesOrderDelay'],
      ['workOrders', 'workOrder', 'getWorkOrderDelay'],
    ] as const)
      router.get(
        `/stock/delays/${path}/:id`,
        describeRoute({
          tags,
          summary: `Why the ${key} may be late`,
          description:
            '`delay` is the one worst reason (goods promised for after the day wanted, or a work order past its end day), or null. A document the person may not open has no id, number or partner. Needs view on the record itself.',
          operationId,
          responses: {
            '200': dataResponse(z.record(z.string(), z.unknown())),
            ...errors,
          },
        }),
        apiValidator('param', z.object({ id })),
        async (context) => {
          const { id: record } = context.req.valid('param');
          const caller = callerOf(context);
          const data = await translate(async () => {
            if (!(await documents().canView(caller, key, record)))
              throw denied();
            const today = companyToday();
            const closed = app.container.has(featuresServiceToken)
              ? await app.container
                  .resolve(featuresServiceToken)
                  .closed(database())
              : undefined;
            const delay =
              key === 'salesOrder'
                ? await salesOrderDelay(database(), record, today, {
                    manufacturing: !closed?.has('manufacturing'),
                  })
                : ((await workOrderDelays(database(), [record], today)).get(
                    record,
                  ) ?? null);
            return {
              delay: await delayView(documents(), registry(), caller, delay),
            };
          });
          return context.json({ data });
        },
      );
    return router;
  });
