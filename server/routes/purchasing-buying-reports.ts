import { authenticationToken } from '@nocobase/app-plugin-authentication';
import { excelTranslate } from './excel.js';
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
import type { Knex } from 'knex';
import { z } from 'zod';

import { readCompany } from '../accounting/company.js';
import { todayOf } from '../accounting/invoice-build.js';
import { documentRegistryToken } from '../documents/registry.js';
import { documentServiceToken } from '../documents/service.js';
import { excelServiceToken } from '../excel/service.js';
import {
  columnsFor,
  REPORT_TITLES,
} from '../purchasing/buying-report-columns.js';
import {
  REPORT_CAP,
  REPORT_KEYS,
  REPORT_PAGE,
  runReport,
} from '../purchasing/buying-reports.js';
import { PURCHASING_REPORTS } from '../purchasing/access.js';
import { reportOptions } from '../stock/reports-options.js';
import { reachFor } from '../stock/reports-reach.js';
import { EVERYTHING } from '../stock/reports-shared.js';
import { makesPurchases, reportAccess } from '../purchasing/visibility.js';
import {
  markReplayed,
  operationReceipt,
  RECEIPT_NOTE,
} from '../shared/operation-receipt.js';
import { callerOf } from './documents.js';

const tags = ['Purchasing'];
const errors = {
  '400': apiErrorResponse(400),
  '401': apiErrorResponse(401),
  '403': apiErrorResponse(403),
};
const anyData = z.record(z.string(), z.unknown());
const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/u);
const id = z.string().min(1).max(64);
const Filters = {
  from: day.optional(),
  to: day.optional(),
  supplier: id.optional(),
  item: id.optional(),
  itemGroup: id.optional(),
  by: z.enum(['supplier', 'supplierGroup', 'item', 'itemGroup']).optional(),
  period: z.enum(['month', 'quarter', 'year']).optional(),
  docType: z
    .enum(['purchaseOrder', 'purchaseReceipt', 'purchaseInvoice'])
    .optional(),
  measure: z.enum(['value', 'qty']).optional(),
  warehouse: id.optional(),
  purpose: id.optional(),
};
/** A flag in a query string is the word, never a coerced truthy string. */
const flag = z
  .enum(['true', 'false'])
  .transform((value) => value === 'true')
  .optional();
const Params = z.object({ report: z.enum(REPORT_KEYS) });
const ListQuery = z
  .object({
    ...Filters,
    onlyLate: flag,
    detail: flag,
    cursor: z.string().max(500).optional(),
    limit: z.coerce.number().int().min(1).max(500).optional(),
  })
  .strict();
const ExportBody = z
  .object({
    ...Filters,
    onlyLate: z.boolean().optional(),
    detail: z.boolean().optional(),
    language: z.enum(['vi-VN', 'en-US', 'zh-CN']),
  })
  .strict();

const OptionsParams = z
  .object({ kind: z.enum(['supplier', 'item', 'itemGroup', 'warehouse']) })
  .strict();
const OptionsQuery = z
  .object({
    search: z.string().max(200).optional(),
    ids: z
      .string()
      .max(7_000)
      .transform((value) => value.split(',').filter(Boolean).slice(0, 100))
      .optional(),
  })
  .strict();

const forbidden = () =>
  new ApiError({
    status: 'PERMISSION_DENIED',
    reason: 'ACTION_DENIED',
    domain: 'purchasing',
    message: `Needs ${PURCHASING_REPORTS.id} view.`,
  });

/**
 * `/api/purchasing/reports/:report`: the reports of open work and history of Mua hàng (dot-4 4). Records follow the view
 * scope of the document each row comes from, and every price column is `null` for a person without that document's price
 * group. Pages are cursors; counting stops at `REPORT_CAP`.
 */
export const purchasingBuyingReportRoutes: AppApiRouteContribution<Application> =
  defineApiRoutes((app) => {
    const router = new Hono();
    const auth = app.container.resolve(authenticationToken);
    const authz = app.container.resolve(authorizationToken);
    const connection = () =>
      app.container.resolve(databaseManagerToken).connection();
    const authzOf = (context: { readonly var: unknown }) =>
      (context.var as { authz: AuthorizationContext }).authz;

    router.use('/purchasing/reports/*', auth.required(), authz.middleware());
    router.use('/purchasing/reports/*', async (context: Context, next) => {
      // The history of one supplier is also read by whoever buys and sees the buying price (the supplier page's tab).
      const supplierHistory =
        context.req.method === 'GET' &&
        context.req.path.endsWith('/purchasing/reports/itemHistory') &&
        !!context.req.query('supplier');
      if (
        !(
          supplierHistory &&
          (await app.container
            .resolve(documentServiceToken)
            .seesMoney(callerOf(context), 'cost')) &&
          (await makesPurchases(
            app.container.resolve(documentServiceToken),
            app.container.resolve(documentRegistryToken),
            callerOf(context),
          ))
        ) &&
        !(await authzOf(context).can({
          resource: { type: 'settings', id: PURCHASING_REPORTS.id },
          action: 'view',
        }))
      )
        throw forbidden();
      await next();
    });

    // Registered before `/:report`, which would take "options" for a report's name.
    router.get(
      '/purchasing/reports/options/:kind',
      describeRoute({
        tags,
        summary: 'The choices of the filters of the buying reports',
        description:
          'Suppliers, items, item groups or warehouses, twenty at a time, searched by name (items also by code); `ids` names the ones a filter holds. The shape of `GET /api/documents/:type/options/:field`. Items and warehouses are the ones the caller may open. Needs `purchasing.reports` view.',
        operationId: 'getPurchasingReportOptions',
        responses: { '200': dataResponse(z.array(anyData)), ...errors },
      }),
      apiValidator('param', OptionsParams),
      apiValidator('query', OptionsQuery),
      async (context) => {
        const { kind } = context.req.valid('param');
        const { search, ids } = context.req.valid('query');
        if (kind === 'supplier') {
          const knex = await connection().client<Knex>();
          const query = knex('suppliers')
            .select('id', 'name')
            .where('active', true);
          if (ids?.length) void query.whereIn('id', ids);
          else {
            const needle = search?.trim().toLocaleLowerCase('vi');
            if (needle)
              void query.whereRaw("lower(name) like ? escape '\\'", [
                `%${needle.replace(/[%_\\]/gu, '\\$&')}%`,
              ]);
            void query.orderBy('name').limit(20);
          }
          const rows = (await query) as { id: string; name: string | null }[];
          return context.json({
            data: rows.map((row) => ({
              id: String(row.id),
              code: String(row.name ?? ''),
              name: String(row.name ?? ''),
              active: true,
            })),
          });
        }
        const reach =
          kind === 'itemGroup'
            ? EVERYTHING
            : ((await reachFor(
                app.container.resolve(documentServiceToken),
                callerOf(context),
              )) ?? {
                items: new Set<string>(),
                warehouses: new Set<string>(),
              });
        return context.json({
          data: await reportOptions(connection(), kind, {
            search,
            ids,
            reach,
          }),
        });
      },
    );

    router.get(
      '/purchasing/reports/:report',
      describeRoute({
        tags,
        summary: 'A report of open work and history in Mua hàng',
        description:
          '`report` is one of openOrders, openRequests, unbilledReceipts, itemHistory, analysis, quotationComparison. Answers `columns` (keys, kinds, which are prices), `rows`, `total` and `capped` (counting stops at 10,000), `totals` and `nextCursor` (pass it as `cursor` for the next page). Prices are null without the price group; records follow the view scope. `unbilledReceipts` adds up to the provisional payable of the debts screen. Needs `purchasing.reports` view.',
        operationId: 'getPurchasingBuyingReport',
        responses: { '200': dataResponse(anyData), ...errors },
      }),
      apiValidator('param', Params),
      apiValidator('query', ListQuery),
      async (context) => {
        const { report } = context.req.valid('param');
        const { cursor, limit, ...filters } = context.req.valid('query');
        const caller = callerOf(context);
        const result = await runReport(connection(), report, {
          access: await reportAccess(
            app.container.resolve(documentServiceToken),
            app.container.resolve(documentRegistryToken),
            caller,
          ),
          filters,
          cursor,
          limit: limit ?? REPORT_PAGE,
          today: todayOf(),
          companyCurrency: (await readCompany(connection())).defaultCurrency,
        });
        return context.json({
          data: {
            report,
            title: REPORT_TITLES[report],
            columns: columnsFor(report, filters),
            cap: REPORT_CAP,
            ...result,
          },
        });
      },
    );

    router.post(
      '/purchasing/reports/:report/export',
      describeRoute({
        tags,
        summary: 'Export a report of Mua hàng to Excel',
        description:
          'Queues a background export task (follow it under /excel/tasks) of the report under the filters, at most 10,000 rows, with what the person may read when it runs. Needs `purchasing.reports` view.' +
          RECEIPT_NOTE,
        operationId: 'exportPurchasingBuyingReport',
        responses: { '200': dataResponse(anyData), ...errors },
      }),
      apiValidator('param', Params),
      apiValidator('json', ExportBody),
      async (context) => {
        const { report } = context.req.valid('param');
        const { language, ...filters } = context.req.valid('json');
        const caller = callerOf(context);
        const receipt = operationReceipt(context, app.appName, caller.userId);
        const task = await excelTranslate(() =>
          app.container
          .resolve(excelServiceToken)
          .startPurchaseReportExport(
            { userId: caller.userId, authz: authzOf(context) },
            { report, filters, language },
            receipt,
          ),
        );
        markReplayed(context, receipt);
        return context.json({ data: task });
      },
    );

    return router;
  });
