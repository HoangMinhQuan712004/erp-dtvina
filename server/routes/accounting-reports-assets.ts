import type { Knex } from 'knex';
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

import {
  assetBalances,
  assetDepreciationLedger,
  assetRegister,
} from '../accounting/reports/assets.js';
import {
  REPORT_ACCESS,
  ReportError,
  reportContext,
} from '../accounting/reports/shared.js';

const tags = ['Accounting reports, assets'];
const DOMAIN = 'accounting';
const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/u);
const id = z.string().min(1).max(64);
const ids = z.array(id).max(200);
const errors = {
  '400': apiErrorResponse(400),
  '401': apiErrorResponse(401),
  '403': apiErrorResponse(403),
  '413': apiErrorResponse(413),
};
const anyData = z.record(z.string(), z.unknown());
const paging = {
  page: z.number().int().min(1).optional(),
  limit: z.number().int().min(1).max(1000).optional(),
};

export const RegisterBody = z
  .object({
    status: z.enum(['inLocation', 'disposed', '']).optional(),
    assetCategory: id.optional(),
    costCenters: ids.optional(),
    groupBy: z.enum(['', 'assetCategory', 'location']).optional(),
    onlyExistingAssets: z.boolean().optional(),
    financeBook: id.optional(),
    includeDefaultBookAssets: z.boolean().optional(),
    filterBasedOn: z.enum(['', 'fiscalYear', 'dateRange']).optional(),
    fromDate: day.optional(),
    toDate: day.optional(),
    fromFiscalYear: id.optional(),
    toFiscalYear: id.optional(),
    dateBasedOn: z.enum(['purchaseDate', 'availableForUseDate']).optional(),
    ...paging,
  })
  .strict();
export const LedgerBody = z
  .object({
    from: day,
    to: day,
    asset: id.optional(),
    assetCategory: id.optional(),
    costCenters: ids.optional(),
    financeBook: id.optional(),
    includeDefaultBookAssets: z.boolean().optional(),
    ...paging,
  })
  .strict();
export const BalancesBody = z
  .object({
    from: day.optional(),
    to: day.optional(),
    groupBy: z.enum(['assetCategory', 'asset']).optional(),
    assetCategory: id.optional(),
    asset: id.optional(),
    financeBook: id.optional(),
    ...paging,
  })
  .strict();

const authzOf = (context: Context) =>
  (context.var as unknown as { authz: AuthorizationContext }).authz;

const clean = <T extends Record<string, unknown>>(value: T): T =>
  Object.fromEntries(
    Object.entries(value).filter(([, item]) => item !== undefined),
  ) as T;

function translate<T>(work: () => Promise<T>): Promise<T> {
  return work().catch((caught: unknown) => {
    if (caught instanceof ReportError)
      throw new ApiError({
        status: 'INVALID_ARGUMENT',
        reason: caught.reason,
        domain: DOMAIN,
        message: caught.message,
        ...(caught.status === 413 ? { httpStatus: 413 } : {}),
        ...(caught.field
          ? { fieldViolations: [{ field: caught.field, description: caught.message }] }
          : {}),
      });
    throw caught;
  });
}

/**
 * `/api/accounting/reports/assets/*`: the three asset reports of ERPNext, the register of the fixed assets, the depreciation ledger
 * and the depreciations and balances (gd3-tai-san.md 13, B20-R). They read the cards, the schedules and the general ledger and write
 * nothing. Every route installs `auth.required()` and needs `accounting.reports` view; the filters hold lists, so they are POST.
 */
export const accountingReportsAssetsRoutes: AppApiRouteContribution<Application> =
  defineApiRoutes((app) => {
    const router = new Hono();
    const auth = app.container.resolve(authenticationToken);
    const authz = app.container.resolve(authorizationToken);
    const context = () =>
      reportContext(app.container.resolve(databaseManagerToken).connection());

    const needsView = async (c: Context): Promise<void> => {
      if (
        !(await authzOf(c).can({
          resource: { type: 'settings', id: REPORT_ACCESS.id },
          action: 'view',
        }))
      )
        throw new ApiError({
          status: 'PERMISSION_DENIED',
          reason: 'ACCOUNTING_REPORTS_FORBIDDEN',
          domain: DOMAIN,
          message: `Needs ${REPORT_ACCESS.id} view.`,
        });
    };

    const read = <S extends z.ZodTypeAny>(
      path: string,
      summary: string,
      description: string,
      operationId: string,
      schema: S,
      work: (body: z.infer<S>) => Promise<unknown>,
    ): void => {
      router.post(
        `/accounting/reports/assets/${path}`,
        auth.required(),
        authz.middleware(),
        describeRoute({
          tags,
          summary,
          description: `${description} Needs \`accounting.reports\` view.`,
          operationId,
          responses: { '200': dataResponse(anyData), ...errors },
        }),
        apiValidator('json', schema),
        async (c) => {
          await needsView(c);
          const body = c.req.valid('json' as never) as z.infer<S>;
          return c.json({ data: await translate(() => work(body)) });
        },
      );
    };

    read(
      'register',
      'Fixed asset register',
      'ERPNext `fixed_asset_register`: each approved card (or each category or location with `groupBy`) with its net purchase amount, opening and period depreciation and asset value, and the monthly chart of value and depreciation. `status` is `inLocation` (not sold, scrapped nor capitalized) or `disposed`; `filterBasedOn` is `fiscalYear` or `dateRange` over the purchase date or the available-for-use date (`dateBasedOn`). A book other than the company default needs `includeDefaultBookAssets` off (400 `ACCOUNTING_REPORT_FINANCE_BOOK_DEFAULT`). `page` and `limit` cut the rows; `total` is of all of them; more than 50 000 rows is 413 `ACCOUNTING_REPORT_TOO_LARGE`.',
      'getAssetRegister',
      RegisterBody,
      async ({ page, limit, ...filters }) =>
        assetRegister(await context(), clean(filters), clean({ page, limit })),
    );
    read(
      'depreciationLedger',
      'Asset depreciation ledger',
      'ERPNext `asset_depreciation_ledger`: each depreciation entry of a period with the accumulated depreciation and the value after it, card by card. `from` and `to` are required; `costCenters` are taken as given, with no branch below them.',
      'getAssetDepreciationLedger',
      LedgerBody,
      async ({ page, limit, ...filters }) =>
        assetDepreciationLedger(await context(), clean(filters), clean({ page, limit })),
    );
    read(
      'balances',
      'Asset depreciations and balances',
      'ERPNext `asset_depreciations_and_balances`: by category or by card (`groupBy`), the value and the accumulated depreciation at the start and at the end of the period, with what bought, sold, scrapped, capitalized, adjusted and depreciated in between. `from` and `to` default to the fiscal year that holds today.',
      'getAssetBalances',
      BalancesBody,
      async ({ page, limit, ...filters }) =>
        assetBalances(await context(), clean(filters), clean({ page, limit })),
    );

    router.get(
      '/accounting/reports/assets/options/:kind',
      auth.required(),
      authz.middleware(),
      describeRoute({
        tags,
        summary: 'Asset categories or cards for the filters of the asset reports',
        description:
          'Twenty asset categories (`assetCategory`) or approved cards (`asset`, with the card number as `number`) that match `search`, or the ones `ids` names (comma-separated, at most 100). Needs `accounting.reports` view, which is all a person who only reads the asset reports has.',
        operationId: 'listAssetReportOptions',
        responses: { '200': dataResponse(z.array(anyData)), ...errors },
      }),
      apiValidator('param', z.object({ kind: z.enum(['assetCategory', 'asset']) }).strict()),
      apiValidator(
        'query',
        z
          .object({
            search: z.string().max(100).optional(),
            ids: z.string().max(4000).optional(),
          })
          .strict(),
      ),
      async (c) => {
        await needsView(c);
        const { kind } = c.req.valid('param');
        const { search, ids: wanted } = c.req.valid('query');
        const knex: Knex = (await context()).knex;
        const named = wanted
          ?.split(',')
          .filter(Boolean)
          .slice(0, 100);
        const words = (search ?? '').toLowerCase().split(/\s+/u).filter(Boolean).slice(0, 5);
        const rows: unknown[] =
          kind === 'assetCategory'
            ? await knex('asset_categories')
                .select('id', 'code', 'name', 'active')
                .modify((query) => {
                  if (named?.length) query.whereIn('id', named);
                  else {
                    query.where('active', true).orderBy('name').limit(20);
                    for (const word of words) query.whereRaw('lower(name) like ?', [`%${word}%`]);
                  }
                })
            : await knex('assets')
                .select('id', 'number', 'asset_name')
                .where('status', 'approved')
                .modify((query) => {
                  if (named?.length) query.whereIn('id', named);
                  else {
                    query.orderBy('number').limit(20);
                    for (const word of words)
                      query.whereRaw("lower(coalesce(asset_name, '') || ' ' || coalesce(number, '')) like ?", [
                        `%${word}%`,
                      ]);
                  }
                });
        return c.json({
          data: (rows as Record<string, unknown>[]).map((row) =>
            kind === 'assetCategory'
              ? {
                  id: String(row.id),
                  code: typeof row.code === 'string' ? row.code : '',
                  name: String(row.name),
                  active: Boolean(row.active),
                }
              : {
                  id: String(row.id),
                  code: '',
                  name: String(row.asset_name),
                  number: typeof row.number === 'string' ? row.number : null,
                  active: true,
                },
          ),
        });
      },
    );

    return router;
  });
