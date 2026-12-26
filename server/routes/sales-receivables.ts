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
import { databaseManagerToken, type DatabaseConnection } from '@nocobase/db';
import { Hono, type Context } from 'hono';
import { z } from 'zod';

import { partyReach } from '../documents/party-reach.js';
import { readCompany } from '../accounting/company.js';
import { creditLimitOf } from '../accounting/credit-limit.js';
import { todayOf } from '../accounting/invoice-build.js';
import { precisionOf, roundTo } from '../accounting/posting-math.js';
import { documentRegistryToken } from '../documents/registry.js';
import { documentServiceToken } from '../documents/service.js';
import { excelServiceToken } from '../excel/service.js';
import { weekEndOf } from '../purchasing/payables.js';
import { SALES_REPORTS } from '../sales/access.js';
import { cursorAt } from '../sales/receivables.js';
import {
  receivableRows,
  receivableSummary,
  type ReceivableFilters,
} from '../sales/receivables-view.js';
import {
  markReplayed,
  operationReceipt,
  RECEIPT_NOTE,
} from '../shared/operation-receipt.js';
import { callerOf } from './documents.js';

const tags = ['Sales'];
const DOMAIN = 'sales';
const id = z.string().min(1).max(64);
const errors = {
  '400': apiErrorResponse(400),
  '401': apiErrorResponse(401),
  '403': apiErrorResponse(403),
};
const anyData = z.record(z.string(), z.unknown());

const ExportBody = z
  .object({
    customer: id.optional(),
    customerGroup: id.optional(),
    territory: id.optional(),
    currency: z.string().max(16).optional(),
    due: z.enum(['overdue', 'week']).optional(),
    search: z.string().max(140).optional(),
    language: z.enum(['vi-VN', 'en-US', 'zh-CN']),
  })
  .strict();
const ReceivablesQuery = z
  .object({
    /** `customer` is a line for each customer and currency, `invoice` a line for each voucher. */
    view: z.enum(['customer', 'invoice']).optional(),
    customer: id.optional(),
    customerGroup: id.optional(),
    territory: id.optional(),
    currency: z.string().max(16).optional(),
    /** What falls due: overdue ones only, or those due by Sunday (late ones too). */
    due: z.enum(['all', 'overdue', 'week']).optional(),
    search: z.string().max(140).optional(),
    cursor: z.string().max(200).optional(),
    limit: z.coerce.number().int().min(1).max(200).optional(),
    /** A numbered page of `limit` lines, in place of a cursor. */
    page: z.coerce.number().int().min(1).max(100_000).optional(),
    /** `view=customer`: only who still owes (`debt`), or only who is still owed for returns (`refund`). */
    owing: z.enum(['debt', 'refund']).optional(),
  })
  .strict();

/** What customers owe, from `sales.reports`: open with Kế toán on or off, the same ledger either way. */
export const salesReceivableRoutes: AppApiRouteContribution<Application> =
  defineApiRoutes((app) => {
    const router = new Hono();
    const auth = app.container.resolve(authenticationToken);
    const authz = app.container.resolve(authorizationToken);
    const connection = (): DatabaseConnection =>
      app.container.resolve(databaseManagerToken).connection();
    const documents = () => app.container.resolve(documentServiceToken);

    const need = async (context: Context): Promise<void> => {
      const authorization = (
        context.var as unknown as { authz: AuthorizationContext }
      ).authz;
      if (
        !(await authorization.can({
          resource: { type: 'settings', id: SALES_REPORTS.id },
          action: 'view',
        }))
      )
        throw new ApiError({
          status: 'PERMISSION_DENIED',
          reason: 'ACTION_DENIED',
          domain: DOMAIN,
          message: `Needs ${SALES_REPORTS.id} view.`,
        });
    };

    /** The invoices the person may read: all, or these. */
    async function visibleInvoices(
      context: Context,
    ): Promise<ReadonlySet<string> | true> {
      const type = app.container
        .resolve(documentRegistryToken)
        .get('salesInvoice');
      if (!type) return new Set();
      const caller = callerOf(context);
      const scope = await documents().roleScope(caller, type, 'view');
      if (typeof scope === 'boolean') return scope ? true : new Set<string>();
      const found = await documents().list(
        caller,
        'salesInvoice',
        {},
        { idsOnly: true },
      );
      return new Set(found.items.map((item) => String(item.id)));
    }

    router.get(
      '/sales/receivables',
      auth.required(),
      authz.middleware(),
      describeRoute({
        tags,
        summary: 'What customers owe',
        description:
          'The open invoices of customers (returns below zero) by due date, grouped by week and by how late; `view=customer` gives a line for each customer and currency with the limit left. `totals` add up the whole filter in the company’s currency, at the book rate of each debt. Pages by `cursor`. Needs `sales.reports` view.',
        operationId: 'getSalesReceivables',
        responses: { '200': dataResponse(anyData), ...errors },
      }),
      apiValidator('query', ReceivablesQuery),
      async (context) => {
        await need(context);
        const query = context.req.valid('query');
        const company = await readCompany(connection());
        const today = todayOf();
        const filters: ReceivableFilters = {
          ...(query.customer ? { customer: query.customer } : {}),
          ...(query.customerGroup
            ? { customerGroup: query.customerGroup }
            : {}),
          ...(query.territory ? { territory: query.territory } : {}),
          ...(query.currency ? { currency: query.currency } : {}),
          ...(query.due && query.due !== 'all' ? { due: query.due } : {}),
          ...(query.search ? { search: query.search } : {}),
        };
        const view = await receivableSummary(connection(), {
          today,
          companyCurrency: company.defaultCurrency,
          visible: await visibleInvoices(context),
          reach: await partyReach(
            connection(),
            documents(),
            callerOf(context),
            'customer',
          ),
          filters,
        });
        const places = precisionOf(company.defaultCurrency);
        const owing = query.owing;
        // Who owes keeps all of what is theirs, so that their total is net of returns and money held.
        const debtors = new Set(
          view.entries
            .filter((entry) => entry.kind === 'debt')
            .map((entry) => `${entry.customer}|${entry.currency}`),
        );
        const shown = owing
          ? {
              ...view,
              entries: view.entries.filter((entry) =>
                owing === 'refund'
                  ? entry.kind === 'return'
                  : debtors.has(`${entry.customer}|${entry.currency}`),
              ),
            }
          : view;
        const page = receivableRows(shown, {
          view: query.view ?? 'customer',
          cursor:
            query.page && query.page > 1
              ? cursorAt((query.page - 1) * (query.limit ?? 50))
              : query.cursor,
          limit: query.limit ?? 50,
          places,
        });
        if (!page)
          throw new ApiError({
            status: 'INVALID_ARGUMENT',
            reason: 'INVALID_CURSOR',
            domain: DOMAIN,
            message: 'The cursor is not one this list gave.',
          });
        // The limit of each customer on the page: set apart from the sums so a page of a few costs a few reads.
        const limits = new Map<string, number>();
        if ((query.view ?? 'customer') === 'customer')
          for (const line of page.customers)
            if (!limits.has(line.customer))
              limits.set(
                line.customer,
                await creditLimitOf(connection(), line.customer),
              );
        return context.json({
          data: {
            asOf: today,
            weekEnd: weekEndOf(today),
            currency: company.defaultCurrency,
            totals: {
              ...view.totals,
              receivable: roundTo(view.totals.receivable, places),
            },
            view: query.view ?? 'customer',
            customers: page.customers.map((line) => {
              const limit = limits.get(line.customer) ?? 0;
              return {
                ...line,
                unbilled: view.unbilled.get(line.customer) ?? 0,
                creditLimit: limit,
                // The limit left once what is owed and what is not yet invoiced are taken off (0 limit: none set).
                creditLeft: limit
                  ? roundTo(
                      limit -
                        (view.byCustomer.get(line.customer)?.total ?? 0) -
                        (view.unbilled.get(line.customer) ?? 0),
                      places,
                    )
                  : null,
              };
            }),
            invoices: page.invoices,
            total: page.total,
            nextCursor: page.next,
          },
        });
      },
    );

    router.post(
      '/sales/receivables/export',
      auth.required(),
      authz.middleware(),
      describeRoute({
        tags,
        summary: 'Export the receivables to Excel',
        description:
          'Queues an export task (follow it under /excel/tasks) with a sheet by customer and a sheet by invoice, under the filters of the screen and the scope of the person when it runs. Needs view on `sales.reports`.' +
          RECEIPT_NOTE,
        operationId: 'exportSalesReceivables',
        responses: { '200': dataResponse(anyData), ...errors },
      }),
      apiValidator('json', ExportBody),
      async (context) => {
        await need(context);
        const authorization = (
          context.var as unknown as { authz: AuthorizationContext }
        ).authz;
        const { userId } = callerOf(context);
        const receipt = operationReceipt(context, app.appName, userId);
        const task = await excelTranslate(() =>
          app.container
          .resolve(excelServiceToken)
          .startReceivablesExport(
            { userId, authz: authorization },
            context.req.valid('json'),
            receipt,
          ),
        );
        markReplayed(context, receipt);
        return context.json({ data: task });
      },
    );

    return router;
  });
