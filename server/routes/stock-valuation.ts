import { withoutPeriodEntries } from '../features/stock-views.js';
import { featuresServiceToken } from '../features/service.js';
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
  emptyResponse,
  type AppApiRouteContribution,
} from '@nocobase/app-server/router';
import { databaseManagerToken } from '@nocobase/db';
import { Hono, type Context } from 'hono';
import { createMiddleware } from 'hono/factory';
import type { Knex } from 'knex';
import { z } from 'zod';

import { userDirectoryToken } from '../users/directory.js';
import {
  markReplayed,
  operationReceipt,
  RECEIPT_NOTE,
} from '../shared/operation-receipt.js';
import {
  stockPeriodServiceToken,
  stockRatesServiceToken,
} from '../stock/services.js';
import { periodKindLocked } from '../stock/period-calendar.js';
import { translate } from './documents.js';

/**
 * `/api/stock`: the valuation methods of the circulars (docs/design/kho-fields/k1-phuong-phap.md, .agents/rules/stock.md): the end-of-period
 * close, the retail margins, the standard costs and book rates. There is no change of method: the choices are made once at setup and lock with the first ledger row (`method-lock`). Each
 * path owns its check: `stock.valuationPeriods`, `stock.retailMargins`, `stock.standardCosts` (none is given to a role
 * here). Every change takes an `Idempotency-Key`.
 */
const tags = ['Stock'];
const errors = {
  '400': apiErrorResponse(400),
  '401': apiErrorResponse(401),
  '403': apiErrorResponse(403),
  '404': apiErrorResponse(404),
  '409': apiErrorResponse(409),
};
const authzOf = (context: Context) =>
  (context.var as unknown as { authz: AuthorizationContext }).authz;
const actorOf = (context: Context): string =>
  authzOf(context).identity.principal.id;

const Any = z.record(z.string(), z.unknown());
const Rows = z.array(Any);
const Day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/u);
const Period = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/u);
const Id = z.string().min(1).max(64);
const Note = z.string().max(500).nullable().optional();
const Rate = z.number().positive().max(1e12);

const PeriodParams = z.object({ period: Period }).strict();
const IdParams = z.object({ id: Id }).strict();

const MarginInput = z
  .object({
    warehouse: Id,
    itemGroup: z.string().max(64).nullable().optional(),
    marginPercent: z.number().min(0).max(100),
    priceList: z.string().max(64).nullable().optional(),
    effectiveFrom: Day,
    note: Note,
  })
  .strict();
const MarginChange = z
  .object({
    marginPercent: z.number().min(0).max(100).optional(),
    priceList: z.string().max(64).nullable().optional(),
    note: Note,
  })
  .strict();
const CostInput = z
  .object({
    itemCode: Id,
    kind: z.enum(['standard', 'book']),
    rate: Rate,
    effectiveDate: Day,
    note: Note,
  })
  .strict();
const CostChange = z.object({ rate: Rate.optional(), note: Note }).strict();

export const stockValuationRoutes: AppApiRouteContribution<Application> =
  defineApiRoutes((app) => {
    const router = new Hono();
    const auth = app.container.resolve(authenticationToken);
    const authz = app.container.resolve(authorizationToken);
    const periods = () => app.container.resolve(stockPeriodServiceToken);
    const rates = () => app.container.resolve(stockRatesServiceToken);
    const allowed = (
      id: string,
      action: 'read' | 'create' | 'update' | 'delete',
    ) =>
      createMiddleware(async (context, next) => {
        await authzOf(context).require({
          resource: { type: 'settings', id },
          action,
        });
        await next();
      });
    const receiptOf = (context: Context) =>
      operationReceipt(context, app.appName, actorOf(context));

    router.use('/stock/valuation/*', auth.required(), authz.middleware());

    // Periods ---------------------------------------------------------------------------------------------------------------
    router.get(
      '/stock/valuation/periods',
      allowed('stock.valuationPeriods', 'read'),
      describeRoute({
        tags,
        summary: 'List the price periods',
        description:
          'Months with stock rows, newest first, each with its status (Open, Queued, Running, Closed, Failed) and what the close did.',
        operationId: 'listStockValuationPeriods',
        responses: { '200': dataResponse(Rows), ...errors },
      }),
      async (context) => {
        const rows = await translate(() => periods().list());
        // The name of whoever closed a month, from the user directory (the table keeps only the id).
        const people = app.container.has(userDirectoryToken)
          ? await app.container.resolve(userDirectoryToken).people()
          : [];
        const names = new Map(people.map((person) => [person.id, person.name]));
        return context.json({
          data: rows.map((row) => ({
            ...row,
            closedByName: row.closedById
              ? (names.get(row.closedById) ?? null)
              : null,
          })),
        });
      },
    );

    router.get(
      '/stock/valuation/periods/:period',
      allowed('stock.valuationPeriods', 'read'),
      describeRoute({
        tags,
        summary: 'Read a price period',
        operationId: 'getStockValuationPeriod',
        responses: { '200': dataResponse(Any), ...errors },
      }),
      apiValidator('param', PeriodParams),
      async (context) => {
        const { period } = context.req.valid('param');
        return context.json({
          data: await translate(() => periods().get(period)),
        });
      },
    );

    router.get(
      '/stock/valuation/periods/:period/preview',
      allowed('stock.valuationPeriods', 'read'),
      describeRoute({
        tags,
        summary: 'Preview the close of a period',
        description:
          'Items, issue rows, provisional value and the value after the close, the items that change most, the factor table, and the entries to be rewritten grouped by the debit account of the issue and the stock account credited. Writes nothing. `notes` lists what the circular does not say and the software decides.',
        operationId: 'previewStockValuationPeriod',
        responses: { '200': dataResponse(Any), ...errors },
      }),
      apiValidator('param', PeriodParams),
      async (context) => {
        const { period } = context.req.valid('param');
        const view = await translate(() => periods().preview(period));
        const off = await app.container.resolve(featuresServiceToken).closed();
        return context.json({
          data: off.has('accounting') ? withoutPeriodEntries(view) : view,
        });
      },
    );

    router.get(
      '/stock/valuation/periods/:period/items',
      allowed('stock.valuationPeriods', 'read'),
      describeRoute({
        tags,
        summary: 'The items a close priced',
        operationId: 'listStockValuationPeriodItems',
        responses: { '200': dataResponse(Rows), ...errors },
      }),
      apiValidator('param', PeriodParams),
      async (context) => {
        const { period } = context.req.valid('param');
        return context.json({
          data: await translate(() => periods().items(period)),
        });
      },
    );

    router.post(
      '/stock/valuation/periods/:period/close',
      allowed('stock.valuationPeriods', 'update'),
      describeRoute({
        tags,
        summary: 'Close the prices of a period',
        description:
          'Queues the close; it runs in the background in clusters of items and may be asked again (an item is done once). The previous month must be closed, no repost may wait up to the month end.' +
          RECEIPT_NOTE,
        operationId: 'closeStockValuationPeriod',
        responses: { '202': dataResponse(Any), ...errors },
      }),
      apiValidator('param', PeriodParams),
      async (context) => {
        const { period } = context.req.valid('param');
        const receipt = receiptOf(context);
        const view = await translate(() =>
          periods().request(period, actorOf(context), receipt),
        );
        markReplayed(context, receipt);
        return context.json({ data: view }, 202);
      },
    );

    router.post(
      '/stock/valuation/periods/:period/reopen',
      allowed('stock.valuationPeriods', 'update'),
      describeRoute({
        tags,
        summary: 'Reopen a closed period',
        description: 'Only while the next period is not closed.' + RECEIPT_NOTE,
        operationId: 'reopenStockValuationPeriod',
        responses: { '200': dataResponse(Any), ...errors },
      }),
      apiValidator('param', PeriodParams),
      async (context) => {
        const { period } = context.req.valid('param');
        const receipt = receiptOf(context);
        const view = await translate(() =>
          periods().reopen(period, actorOf(context), receipt),
        );
        markReplayed(context, receipt);
        return context.json({ data: view });
      },
    );

    // Retail margins --------------------------------------------------------------------------------------------------------
    router.get(
      '/stock/valuation/retail-margins',
      allowed('stock.retailMargins', 'read'),
      describeRoute({
        tags,
        summary: 'List the retail margins',
        operationId: 'listStockRetailMargins',
        responses: { '200': dataResponse(Rows), ...errors },
      }),
      apiValidator('query', z.object({ warehouse: Id.optional() }).strict()),
      async (context) => {
        const { warehouse } = context.req.valid('query');
        return context.json({
          data: await translate(() =>
            rates().listMargins(warehouse ? { warehouse } : {}),
          ),
        });
      },
    );

    router.get(
      '/stock/valuation/retail-margins/example',
      allowed('stock.retailMargins', 'read'),
      describeRoute({
        tags,
        summary: 'A worked example of the retail method',
        description:
          'How many items use the retail method, and the first item and warehouse with a margin and a price today priced the way a posting would (`example`, `null` when there is none).',
        operationId: 'exampleStockRetailMargin',
        responses: { '200': dataResponse(Any), ...errors },
      }),
      async (context) => {
        return context.json({ data: await translate(() => rates().example()) });
      },
    );

    router.post(
      '/stock/valuation/retail-margins',
      allowed('stock.retailMargins', 'create'),
      describeRoute({
        tags,
        summary: 'Add a retail margin',
        description:
          'By warehouse (or its parent), item group (empty = all) and day; the issue rate is the price without tax less this margin.' +
          RECEIPT_NOTE,
        operationId: 'createStockRetailMargin',
        responses: { '201': dataResponse(Any), ...errors },
      }),
      apiValidator('json', MarginInput),
      async (context) => {
        const input = context.req.valid('json');
        const receipt = receiptOf(context);
        const view = await translate(() =>
          rates().createMargin(input, actorOf(context), receipt),
        );
        markReplayed(context, receipt);
        return context.json({ data: view }, 201);
      },
    );

    router.patch(
      '/stock/valuation/retail-margins/:id',
      allowed('stock.retailMargins', 'update'),
      describeRoute({
        tags,
        summary: 'Change a retail margin',
        operationId: 'updateStockRetailMargin',
        responses: { '200': dataResponse(Any), ...errors },
      }),
      apiValidator('param', IdParams),
      apiValidator('json', MarginChange),
      async (context) => {
        const { id } = context.req.valid('param');
        const input = context.req.valid('json');
        const receipt = receiptOf(context);
        const view = await translate(() =>
          rates().updateMargin(id, input, actorOf(context), receipt),
        );
        markReplayed(context, receipt);
        return context.json({ data: view });
      },
    );

    router.delete(
      '/stock/valuation/retail-margins/:id',
      allowed('stock.retailMargins', 'delete'),
      describeRoute({
        tags,
        summary: 'Delete a retail margin',
        operationId: 'deleteStockRetailMargin',
        responses: { '204': emptyResponse('Deleted.'), ...errors },
      }),
      apiValidator('param', IdParams),
      async (context) => {
        const { id } = context.req.valid('param');
        const receipt = receiptOf(context);
        await translate(() => rates().deleteMargin(id, receipt));
        markReplayed(context, receipt);
        return context.body(null, 204);
      },
    );

    // Standard costs and book rates -----------------------------------------------------------------------------------------
    router.get(
      '/stock/valuation/standard-costs',
      allowed('stock.standardCosts', 'read'),
      describeRoute({
        tags,
        summary: 'List the standard costs and book rates',
        operationId: 'listStockStandardCosts',
        responses: { '200': dataResponse(Rows), ...errors },
      }),
      apiValidator(
        'query',
        z
          .object({
            itemCode: Id.optional(),
            kind: z.enum(['standard', 'book']).optional(),
          })
          .strict(),
      ),
      async (context) => {
        const query = context.req.valid('query');
        return context.json({
          data: await translate(() =>
            rates().listCosts({
              ...(query.itemCode ? { itemCode: query.itemCode } : {}),
              ...(query.kind ? { kind: query.kind } : {}),
            }),
          ),
        });
      },
    );

    router.post(
      '/stock/valuation/standard-costs',
      allowed('stock.standardCosts', 'create'),
      describeRoute({
        tags,
        summary: 'Add a standard cost or book rate',
        description:
          'From a day on; the item must be valued by the method of the kind (Standard Cost or Book Rate).' +
          RECEIPT_NOTE,
        operationId: 'createStockStandardCost',
        responses: { '201': dataResponse(Any), ...errors },
      }),
      apiValidator('json', CostInput),
      async (context) => {
        const input = context.req.valid('json');
        const receipt = receiptOf(context);
        const view = await translate(() =>
          rates().createCost(input, actorOf(context), receipt),
        );
        markReplayed(context, receipt);
        return context.json({ data: view }, 201);
      },
    );

    router.patch(
      '/stock/valuation/standard-costs/:id',
      allowed('stock.standardCosts', 'update'),
      describeRoute({
        tags,
        summary: 'Change a standard cost or book rate',
        operationId: 'updateStockStandardCost',
        responses: { '200': dataResponse(Any), ...errors },
      }),
      apiValidator('param', IdParams),
      apiValidator('json', CostChange),
      async (context) => {
        const { id } = context.req.valid('param');
        const input = context.req.valid('json');
        const receipt = receiptOf(context);
        const view = await translate(() =>
          rates().updateCost(id, input, actorOf(context), receipt),
        );
        markReplayed(context, receipt);
        return context.json({ data: view });
      },
    );

    router.delete(
      '/stock/valuation/standard-costs/:id',
      allowed('stock.standardCosts', 'delete'),
      describeRoute({
        tags,
        summary: 'Delete a standard cost or book rate',
        operationId: 'deleteStockStandardCost',
        responses: { '204': emptyResponse('Deleted.'), ...errors },
      }),
      apiValidator('param', IdParams),
      async (context) => {
        const { id } = context.req.valid('param');
        const receipt = receiptOf(context);
        await translate(() => rates().deleteCost(id, receipt));
        markReplayed(context, receipt);
        return context.body(null, 204);
      },
    );

    // The lock on the three valuation choices -------------------------------------------------------------------------------
    // 18/12/2026 owner decision: the choices are made once at setup; there is no command to change them (docs/design/kho-fields/k1-phuong-phap.md 8).
    router.get(
      '/stock/valuation/method-lock',
      // Thiết lập kho and the item screen read whether the ledger locks the choices, so the stock settings item is enough to see it.
      allowed('stock.settings', 'read'),
      describeRoute({
        tags,
        summary: 'Whether the stock ledger locks the valuation choices',
        description:
          '`locked` is true once the stock ledger has a row: the default valuation method, the inventory accounting method and the method of every item then no longer change.',
        operationId: 'getStockMethodLock',
        responses: { '200': dataResponse(Any), ...errors },
      }),
      async (context) => {
        const knex = await app.container
          .resolve(databaseManagerToken)
          .connection()
          .client<Knex>();
        const used: unknown = await knex('stock_ledger_entries').first('id');
        // Loại công ty, đợt 3: the period of the average price locks with the first close, not with the first row; `periodItems` says whether
        // the company has anything it applies to (a default or an item valued by the period, or a company that counts at the end of it).
        const company = await knex<{
          valuation_method?: string;
          inventory_accounting_method?: string;
        }>('companies')
          .where('id', 'main')
          .first('valuation_method', 'inventory_accounting_method');
        const byPeriod: unknown =
          company?.valuation_method === 'Weighted Average (Period)'
            ? true
            : await knex('items')
                .where('valuation_method', 'Weighted Average (Period)')
                .first('id');
        return context.json({
          data: {
            locked: used !== undefined,
            periodKindLocked: await periodKindLocked(knex),
            // What each period would mean for this company today, for the lines under the three choices.
            periodFacts: await translate(() => periods().kindFacts()),
            periodItems:
              company?.inventory_accounting_method === 'periodic' ||
              Boolean(byPeriod),
          },
        });
      },
    );

    return router;
  });
