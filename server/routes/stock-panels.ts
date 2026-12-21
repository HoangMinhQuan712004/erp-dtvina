import { withoutAccounts } from '../features/stock-views.js';
import { PERIOD_METHODS } from '../stock/methods.js';
import { featuresServiceToken } from '../features/service.js';
import { authenticationToken } from '@nocobase/app-plugin-authentication';
import {
  authorizationToken,
  type AuthorizationContext,
} from '@nocobase/app-plugin-authorization/server';
import type { Application } from '@nocobase/app-server/application';
import {
  ApiError,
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
import { documentServiceToken } from '../documents/service.js';
import {
  itemLayers,
  itemPanel,
  unpricedItemPanel,
  unpricedLayers,
  unpricedWarehousePanel,
  warehousePanel,
} from '../stock/panels.js';
import { callerOf } from './documents.js';

/**
 * `/api/stock/items/:id/panel`, `/api/stock/items/:id/layers` and `/api/stock/warehouses/:id/panel`: what the Tồn kho tab of an item and of a
 * warehouse shows (docs/design/kho-ui.md, mục 6 và 7), one call each. Each path owns its check: `view` of the item or the warehouse.
 * Nothing here writes.
 */
const tags = ['Stock'];
const errors = {
  '401': apiErrorResponse(401),
  '403': apiErrorResponse(403),
  '404': apiErrorResponse(404),
};
const authzOf = (context: Context) =>
  (context.var as unknown as { authz: AuthorizationContext }).authz;

const Any = z.record(z.string(), z.unknown());
const Id = z.string().min(1).max(64);
const IdParams = z.object({ id: Id }).strict();
const LayerQuery = z.object({ warehouse: Id }).strict();

export const stockPanelRoutes: AppApiRouteContribution<Application> = defineApiRoutes((app) => {
  const router = new Hono();
  const auth = app.container.resolve(authenticationToken);
  const authz = app.container.resolve(authorizationToken);
  const database = () => app.container.resolve(databaseManagerToken).connection();

  const mayView = async (context: Context, type: string): Promise<void> => {
    const registered = app.container.resolve(documentRegistryToken).get(type);
    if (!registered)
      throw new ApiError({
        status: 'NOT_FOUND',
        reason: 'TYPE_NOT_FOUND',
        domain: 'accounting',
        message: `The type ${type} is not registered.`,
      });
    const decision = await authzOf(context).authorize({
      resource: { type: 'composite', id: registered.compositeId },
      action: 'view',
    });
    if (decision.effect === 'deny')
      throw new ApiError({
        status: 'PERMISSION_DENIED',
        reason: 'ACTION_DENIED',
        domain: 'accounting',
        message: `You may not view ${type}.`,
      });
  };
  /** Whether the caller holds the group `price` of the item (valuation rates, stock values): without it no money leaves these panels. */
  const priced = async (context: Context): Promise<boolean> => {
    const type = app.container.resolve(documentRegistryToken).get('item');
    if (!type) return false;
    const levels = await app.container
      .resolve(documentServiceToken)
      .groupLevels(callerOf(context), type);
    return (levels.get('price') ?? 'edit') !== 'hidden';
  };
  const notFound = (what: string): ApiError =>
    new ApiError({
      status: 'NOT_FOUND',
      reason: 'NOT_FOUND',
      domain: 'accounting',
      message: `The ${what} does not exist.`,
    });

  router.use('/stock/items/*', auth.required(), authz.middleware());
  router.use('/stock/warehouses/*', auth.required(), authz.middleware());

  router.get(
    '/stock/items/:id/panel',
    describeRoute({
      tags,
      summary: 'The stock figures of an item',
      description:
        'Quantity, value and unit price in each warehouse with the last voucher that moved it, the stock account the item posts to and which place gave it, how many ledger rows lock its method, the methods the circular lets it take, and the factors of the closed months.',
      operationId: 'stockItemPanel',
      responses: { '200': dataResponse(Any), ...errors },
    }),
    apiValidator('param', IdParams),
    async (context) => {
      await mayView(context, 'item');
      const { id } = context.req.valid('param');
      const panel = await itemPanel(database(), id);
      if (!panel) throw notFound('item');
      const off = (await app.container.resolve(featuresServiceToken).closed());
      const shown = (await priced(context)) ? panel : unpricedItemPanel(panel);
      return context.json({
        data: {
          ...(off.has('accounting') ? withoutAccounts(shown) : shown),
          ...(off.has('itemGroup') ? { groupName: null } : {}),
          // `periodValuation` off: the methods that wait for the close of a period are not offered, and there are no factors of closed months.
          ...(off.has('periodValuation')
            ? {
                allowedMethods: shown.allowedMethods.filter(
                  (method) => !PERIOD_METHODS.includes(method),
                ),
                factors: [],
              }
            : {}),
        },
      });
    },
  );

  router.get(
    '/stock/items/:id/layers',
    describeRoute({
      tags,
      summary: 'The layers an item still holds in a warehouse',
      description: 'The receipts not yet issued, oldest first; the first is the one the next issue takes (first in, first out).',
      operationId: 'stockItemLayers',
      responses: { '200': dataResponse(Any), ...errors },
    }),
    apiValidator('param', IdParams),
    apiValidator('query', LayerQuery),
    async (context) => {
      await mayView(context, 'item');
      const { id } = context.req.valid('param');
      const { warehouse } = context.req.valid('query');
      const layers = await itemLayers(database(), id, warehouse);
      return context.json({
        data: (await priced(context)) ? layers : unpricedLayers(layers),
      });
    },
  );

  router.get(
    '/stock/warehouses/:id/panel',
    describeRoute({
      tags,
      summary: 'The stock figures of a warehouse',
      description:
        'What the warehouse (and the warehouses under it) holds item by item, its total value, the stock account it posts to and which place gave it, and how many ledger rows it has.',
      operationId: 'stockWarehousePanel',
      responses: { '200': dataResponse(Any), ...errors },
    }),
    apiValidator('param', IdParams),
    async (context) => {
      await mayView(context, 'warehouse');
      const { id } = context.req.valid('param');
      const panel = await warehousePanel(database(), id);
      if (!panel) throw notFound('warehouse');
      const off = (await app.container.resolve(featuresServiceToken).closed());
      const shown = (await priced(context))
        ? panel
        : unpricedWarehousePanel(panel);
      return context.json({
        data: off.has('accounting') ? withoutAccounts(shown) : shown,
      });
    },
  );

  return router;
});
