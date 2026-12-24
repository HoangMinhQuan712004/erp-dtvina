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
  onHandOf,
  unpricedItemPanel,
  unpricedLayers,
  unpricedWarehousePanel,
  warehousePanel,
  unpricedWarehouseHeld,
  warehouseHeld,
} from '../stock/panels.js';
import { companyToday } from '../accounting/company-today.js';
import { itemOverview } from '../stock/item-overview.js';
import { itemPrices, PRICE_SIDES, setItemPrice } from '../stock/item-prices.js';
import { recordPageServiceToken } from '../record-page/service.js';
import { groupVisibility } from './audit.js';
import { callerOf, translate } from './documents.js';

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
const OnHandQuery = z.object({ ids: z.string().min(1).max(13_000) }).strict();
const Price = z.number().min(0).max(1e15).nullable().optional();
const Prices = z.object({ buying: Price, selling: Price }).strict();

export const stockPanelRoutes: AppApiRouteContribution<Application> =
  defineApiRoutes((app) => {
    const router = new Hono();
    const auth = app.container.resolve(authenticationToken);
    const authz = app.container.resolve(authorizationToken);
    const database = () =>
      app.container.resolve(databaseManagerToken).connection();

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
    /** Whether the caller holds the group `cost` of the item (valuation rates, stock values): without it no money leaves these panels. */
    const priced = async (
      context: Context,
      money: 'price' | 'cost' = 'cost',
    ): Promise<boolean> => {
      const type = app.container.resolve(documentRegistryToken).get('item');
      if (!type) return false;
      const levels = await app.container
        .resolve(documentServiceToken)
        .groupLevels(callerOf(context), type);
      return (levels.get(money) ?? 'edit') !== 'hidden';
    };
    /** The number of a voucher the caller's view scope does not reach is not said (H5); its figures stay. */
    const namedInScope = async <
      T extends {
        readonly balances: readonly {
          readonly lastVoucherType: string | null;
          readonly lastVoucherNo: string | null;
          readonly lastVoucherNumber: string | null;
        }[];
      },
    >(
      context: Context,
      panel: T,
    ): Promise<T> => {
      const documents = app.container.resolve(documentServiceToken);
      const caller = callerOf(context);
      const reached = new Set<string>();
      for (const key of ['stockEntry', 'stockReconciliation']) {
        const ids = panel.balances.flatMap((row) =>
          row.lastVoucherType === key && row.lastVoucherNo
            ? [row.lastVoucherNo]
            : [],
        );
        if (!ids.length) continue;
        const scope = await documents.viewScope(caller, documents.type(key));
        if (scope === true) ids.forEach((id) => reached.add(id));
        else if (scope !== false)
          for (const item of (
            await documents.list(
              caller,
              key,
              { ids, limit: 200 },
              { idsOnly: true },
            )
          ).items)
            reached.add(String(item.id));
      }
      return {
        ...panel,
        balances: panel.balances.map((row) =>
          (row.lastVoucherType === 'stockEntry' ||
            row.lastVoucherType === 'stockReconciliation') &&
          !reached.has(String(row.lastVoucherNo))
            ? { ...row, lastVoucherNo: null, lastVoucherNumber: null }
            : row,
        ),
      };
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

    router.use('/stock/on-hand', auth.required(), authz.middleware());
    router.get(
      '/stock/on-hand',
      describeRoute({
        tags,
        summary: 'What is on hand of several items',
        description:
          'The quantity of each item named in `ids` (comma separated, at most 200), summed over every warehouse, in its stock unit. An item with no stock answers 0. No value and no price.',
        operationId: 'stockOnHand',
        responses: { '200': dataResponse(Any), ...errors },
      }),
      apiValidator('query', OnHandQuery),
      async (context) => {
        await mayView(context, 'item');
        const ids = context.req.valid('query').ids.split(',').slice(0, 200);
        return context.json({ data: await onHandOf(database(), ids) });
      },
    );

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
        const found = await itemPanel(database(), id);
        if (!found) throw notFound('item');
        const panel = await namedInScope(context, found);
        const off = await app.container.resolve(featuresServiceToken).closed();
        const shown = (await priced(context))
          ? panel
          : unpricedItemPanel(panel);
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
      '/stock/items/:id/page',
      describeRoute({
        tags,
        summary: 'Everything the record screen of an item opens with',
        description:
          'One call: the record page of the item (`GET /documents/item/records/:id/page`), the description of the type, the stock figures of the panel, one entry a warehouse that holds the item or has a minimum for it (with what is on the way and what is missing), the ten latest movements, the standard buying and selling prices, the number of entries of the change log and of price lists that name the item. Money is zero or empty without the "cost" group of the item (a selling price: without "price"). 404 outside the view scope.',
        operationId: 'stockItemPage',
        responses: { '200': dataResponse(Any), ...errors },
      }),
      apiValidator('param', IdParams),
      async (context) => {
        await mayView(context, 'item');
        const { id } = context.req.valid('param');
        const caller = callerOf(context);
        const documents = app.container.resolve(documentServiceToken);
        const pages = app.container.resolve(recordPageServiceToken);
        // The record first: outside the view scope nothing else is read.
        const bundle = await translate(() => pages.bundle(caller, 'item', id));
        const found = await itemPanel(database(), id);
        if (!found) throw notFound('item');
        const panel = await namedInScope(context, found);
        const money = await priced(context);
        const sells = await priced(context, 'price');
        const shown = money ? panel : unpricedItemPanel(panel);
        const overview = await itemOverview(database(), panel, companyToday());
        const description = await translate(() =>
          documents.describe(caller, 'item'),
        );
        const activity = await translate(() =>
          pages.activity(caller, 'item', id, groupVisibility(caller.authz), {
            limit: 1,
          }),
        );
        // `null` for someone who may not read price lists, or with both Mua and Bán off.
        const priceLists = await documents
          .list(caller, 'priceList', {
            filter: [{ field: 'items.item', op: 'in', value: [id] }],
            limit: 1,
            count: true,
          })
          .then((page) => ({
            total: page.total ?? 0,
            capped: page.totalCapped === true,
          }))
          .catch(() => null);
        return context.json({
          data: {
            ...bundle,
            description,
            activityCount: activity.counts?.all ?? 0,
            priceLists,
            overview: {
              panel: shown,
              warehouses: money
                ? overview.warehouses
                : overview.warehouses.map((row) => ({
                    ...row,
                    value: 0,
                    rate: 0,
                  })),
              recent: overview.recent,
              // The buying price with "Giá mua, giá vốn", the selling price with "Giá bán".
              prices:
                money || sells
                  ? await translate(() =>
                      itemPrices(database(), documents, caller, id),
                    ).then((found) => {
                      const none = { list: null, price: null, editable: false };
                      return {
                        buying: money ? found.buying : none,
                        selling: sells ? found.selling : none,
                      };
                    })
                  : null,
            },
          },
        });
      },
    );

    router.put(
      '/stock/items/:id/prices',
      describeRoute({
        tags,
        summary: 'Sets the standard prices of an item',
        description:
          'Writes the line of the item, in its stock unit, on the standard buying or selling price list; `null` removes it. The buying price needs the "cost" group of the item, the selling price its "price" group; both need update on the price list.',
        operationId: 'stockItemPrices',
        responses: { '200': dataResponse(Any), ...errors },
      }),
      apiValidator('param', IdParams),
      apiValidator('json', Prices),
      async (context) => {
        await mayView(context, 'item');
        const { id } = context.req.valid('param');
        const body = context.req.valid('json');
        if (
          (body.buying !== undefined && !(await priced(context, 'cost'))) ||
          (body.selling !== undefined && !(await priced(context, 'price')))
        )
          throw new ApiError({
            status: 'PERMISSION_DENIED',
            reason: 'ACTION_DENIED',
            domain: 'accounting',
            message: 'You may not change the prices of this item.',
          });
        const documents = app.container.resolve(documentServiceToken);
        for (const side of PRICE_SIDES) {
          const price = body[side];
          if (price === undefined) continue;
          const written = await translate(() =>
            setItemPrice(
              database(),
              documents,
              callerOf(context),
              id,
              side,
              price,
            ),
          );
          if (!written)
            throw new ApiError({
              status: 'FAILED_PRECONDITION',
              reason: 'NO_PRICE_LIST',
              domain: 'accounting',
              message: 'There is no standard price list to write to.',
            });
        }
        return context.json({ data: {} });
      },
    );

    router.get(
      '/stock/items/:id/layers',
      describeRoute({
        tags,
        summary: 'The layers an item still holds in a warehouse',
        description:
          'The receipts not yet issued, oldest first; the first is the one the next issue takes (first in, first out).',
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
      '/stock/warehouses/:id/held',
      describeRoute({
        tags,
        summary: 'What a warehouse holds, a page at a time',
        description:
          'Item by item, the largest value first: quantity, minimum level, the quantity still to arrive and the quantity promised; beside the page, the figures of the whole warehouse. Money is zero without the "cost" group of the item.',
        operationId: 'stockWarehouseHeld',
        responses: { '200': dataResponse(Any), ...errors },
      }),
      apiValidator('param', IdParams),
      apiValidator(
        'query',
        z.strictObject({
          page: z.coerce.number().int().min(1).default(1),
          pageSize: z.coerce.number().int().min(1).max(100).default(20),
        }),
      ),
      async (context) => {
        await mayView(context, 'warehouse');
        const { id } = context.req.valid('param');
        const { page, pageSize } = context.req.valid('query');
        const found = await warehouseHeld(database(), id, page, pageSize);
        if (!found) throw notFound('warehouse');
        return context.json({
          data: (await priced(context)) ? found : unpricedWarehouseHeld(found),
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
      // `rows=0` for a screen that reads the holdings a page at a time (`/held`) and wants the facts alone.
      apiValidator(
        'query',
        z.strictObject({
          rows: z.coerce.number().int().min(0).max(200).default(200),
        }),
      ),
      async (context) => {
        await mayView(context, 'warehouse');
        const { id } = context.req.valid('param');
        const found = await warehousePanel(
          database(),
          id,
          context.req.valid('query').rows,
        );
        if (!found) throw notFound('warehouse');
        const panel = await namedInScope(context, found);
        const off = await app.container.resolve(featuresServiceToken).closed();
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
