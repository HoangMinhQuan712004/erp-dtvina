import { authenticationToken } from '@nocobase/app-plugin-authentication';
import { authorizationToken } from '@nocobase/app-plugin-authorization/server';
import type { AuthorizationContext } from '@nocobase/app-plugin-authorization/server';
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

import { budgetReport, REPORT_PERIODS } from '../accounting/budget-report.js';
import { budgetServiceToken } from '../accounting/budget-service.js';
import { BUDGET, BUDGET_AGAINST } from '../accounting/budget-types.js';
import { REPORT_ACCESS } from '../accounting/reports/shared.js';
import { documentRegistryToken } from '../documents/registry.js';
import { documentServiceToken } from '../documents/service.js';
import {
  markReplayed,
  operationReceipt,
  RECEIPT_NOTE,
} from '../shared/operation-receipt.js';
import { callerOf, translate } from './documents.js';

const tags = ['Accounting'];
const id = z.string().min(1).max(64);
const errors = {
  '400': apiErrorResponse(400),
  '401': apiErrorResponse(401),
  '403': apiErrorResponse(403),
  '404': apiErrorResponse(404),
};

const authzOf = (context: Context): AuthorizationContext =>
  (context.var as unknown as { authz: AuthorizationContext }).authz;

const Report = z
  .object({
    fromFiscalYear: id,
    toFiscalYear: id,
    period: z.enum(REPORT_PERIODS).default('yearly'),
    budgetAgainst: z.enum(BUDGET_AGAINST).default('costCenter'),
    /** Comma separated values of the dimension (`budget_against_filter`). */
    values: z.string().max(4000).optional(),
    cumulative: z
      .enum(['true', 'false'])
      .transform((value) => value === 'true')
      .optional(),
    limit: z.coerce.number().int().min(1).max(200).default(50),
    offset: z.coerce.number().int().min(0).default(0),
  })
  .strict();
const Amounts = z.object({ budget: z.number(), actual: z.number(), variance: z.number() });
const ReportView = z.object({
  against: z.string(),
  againstLabel: z.string(),
  periods: z.array(z.object({ fiscalYear: z.string(), from: z.string(), to: z.string() })),
  rows: z.array(
    z.object({
      value: z.string(),
      valueLabel: z.string(),
      account: z.string(),
      accountLabel: z.string(),
      periods: z.array(Amounts),
      total: Amounts.nullable(),
    }),
  ),
  total: z.number(),
  chart: z.array(Amounts),
});
const Id = z.object({ id }).strict();
const Voucher = z
  .object({ voucherType: z.string().min(1).max(64), voucherId: id })
  .strict();
const Warnings = z.array(
  z.object({
    id: z.string(),
    kind: z.string(),
    message: z.string(),
    data: z.record(z.string(), z.unknown()).nullable(),
    createdAt: z.string(),
  }),
);

/**
 * What the budget screens need beyond `/api/documents` (B18, gd3-ngan-sach-phan-bo.md): the report "Ngân sách và thực tế" (ERPNext
 * Budget Variance Report), the "Revise" button of an approved budget (`revise_budget`), and what a posting said and let through (a
 * budget set to `Warn`). Mounting authenticates nothing: each route installs `auth.required()` and asks for its own permission.
 */
export const accountingBudgetRoutes: AppApiRouteContribution<Application> =
  defineApiRoutes((app) => {
    const router = new Hono();
    const auth = app.container.resolve(authenticationToken);
    const authz = app.container.resolve(authorizationToken);
    const connection = () => app.container.resolve(databaseManagerToken).connection();
    const documents = () => app.container.resolve(documentServiceToken);

    const needReports = async (context: Context): Promise<void> => {
      if (
        !(await authzOf(context).can({
          resource: { type: 'settings', id: REPORT_ACCESS.id },
          action: 'view',
        }))
      )
        throw new ApiError({
          status: 'PERMISSION_DENIED',
          reason: 'ACCOUNTING_REPORTS_FORBIDDEN',
          domain: 'accounting',
          message: `Needs ${REPORT_ACCESS.id} view.`,
        });
    };
    const need = async (context: Context, action: 'update' | 'create'): Promise<void> => {
      const caller = callerOf(context);
      const found = app.container.resolve(documentRegistryToken).get(BUDGET);
      if (!found || (await documents().roleScope(caller, found, action)) === false)
        throw new ApiError({
          status: 'PERMISSION_DENIED',
          reason: 'ACTION_DENIED',
          domain: 'accounting',
          message: `You may not ${action} ${BUDGET}.`,
        });
    };

    router.get(
      '/accounting/budgetVariance',
      auth.required(),
      authz.middleware(),
      describeRoute({
        tags,
        summary: 'Budget against actual (Budget Variance Report)',
        description:
          'ERPNext `budget_variance_report`: for each value of `budgetAgainst` (cost centre, project or an accounting dimension in use) and account with an approved budget over the fiscal years, the budget, the actual expense and the variance (budget less actual) of each period of `period` (monthly, quarterly, halfYearly, yearly), and the totals (not with a yearly period). The budget of a period is the distribution of the budget spread equally over its months; the actual is the account debit less credit at the budget value in the months the budget covers, without period closing vouchers, in no finance book or the default one; a cost centre budget counts the cost centres under it. `values` is a comma separated list of values (a cost centre brings the ones under it); `cumulative` adds each period to the ones before it (not yearly). `chart` is the sum of every row for each period over all pages. Needs `accounting.reports` view. 400 `ACCOUNTING_BUDGET_REPORT_FILTER` for a dimension that is not in use or fiscal years that do not exist.',
        operationId: 'getBudgetVariance',
        responses: { '200': dataResponse(ReportView), ...errors },
      }),
      apiValidator('query', Report),
      async (context) => {
        await needReports(context);
        const query = context.req.valid('query');
        const values = query.values
          ?.split(',')
          .map((value) => value.trim())
          .filter(Boolean);
        const data = await translate(() =>
          connection().transaction((tx) =>
            budgetReport(tx, app.container.resolve(documentRegistryToken), {
              fromFiscalYear: query.fromFiscalYear,
              toFiscalYear: query.toFiscalYear,
              period: query.period,
              budgetAgainst: query.budgetAgainst,
              ...(values?.length ? { values } : {}),
              ...(query.cumulative !== undefined ? { cumulative: query.cumulative } : {}),
              limit: query.limit,
              offset: query.offset,
            }),
          ),
        );
        return context.json({ data });
      },
    );

    router.post(
      '/accounting/budgets/:id/revise',
      auth.required(),
      authz.middleware(),
      describeRoute({
        tags,
        summary: 'Revise a budget',
        description:
          'ERPNext `revise_budget`: the approved budget is cancelled and a copy of it is made as a draft whose `revisionOf` names it. The answer is the id of the draft. A budget that was revised already answers its revision. 400 `ACCOUNTING_BUDGET_REVISE_STATE` for a budget that is neither approved nor cancelled. Needs update and create of budgets. The cancel and the new draft are written to the audit trail by the document service.' +
          RECEIPT_NOTE,
        operationId: 'reviseBudget',
        responses: {
          '200': dataResponse(z.object({ id: z.string(), revisionOf: z.string() })),
          '409': apiErrorResponse(409),
          ...errors,
        },
      }),
      apiValidator('param', Id),
      async (context) => {
        const { id: budget } = context.req.valid('param');
        const caller = callerOf(context);
        await need(context, 'update');
        await need(context, 'create');
        const receipt = operationReceipt(context, app.appName, caller.userId);
        // The caller must be able to see the budget.
        await translate(() => documents().get(caller, BUDGET, budget));
        const made = await translate(() =>
          app.container.resolve(budgetServiceToken).revise(caller, budget, receipt),
        );
        markReplayed(context, receipt);
        return context.json({ data: made });
      },
    );

    router.get(
      '/accounting/postingWarnings',
      auth.required(),
      authz.middleware(),
      describeRoute({
        tags,
        summary: 'What the posting of a voucher let through',
        description:
          'The warnings the posting of a voucher kept: a budget set to `Warn` that the voucher went over, or a budget set to `Stop` that a person with the company exception role went over (`data` has the budget, the account, the dimension value, the budget amount and the excess). Empty for a voucher that was cancelled or never exceeded a budget. Needs view of the voucher type.',
        operationId: 'listPostingWarnings',
        responses: { '200': dataResponse(Warnings), ...errors },
      }),
      apiValidator('query', Voucher),
      async (context) => {
        const query = context.req.valid('query');
        await translate(() => documents().assertCanView(callerOf(context), query.voucherType));
        // The voucher itself must be visible to the caller (data scope).
        await translate(() =>
          documents().get(callerOf(context), query.voucherType, query.voucherId),
        );
        const rows = await connection()
          .query.selectFrom('postingWarnings')
          .selectAll()
          .where('voucherType', '=', query.voucherType)
          .where('voucherId', '=', query.voucherId)
          .orderBy('createdAt')
          .orderBy('id')
          .execute<Record<string, unknown>>();
        return context.json({
          data: rows.map((row) => ({
            id: String(row.id),
            kind: String(row.kind),
            message: String(row.message),
            data: parse(row.data),
            createdAt: new Date(row.createdAt as string).toISOString(),
          })),
        });
      },
    );

    return router;
  });

function parse(value: unknown): Record<string, unknown> | null {
  if (typeof value !== 'string' || !value) return null;
  try {
    const found = JSON.parse(value) as unknown;
    return found && typeof found === 'object' && !Array.isArray(found)
      ? (found as Record<string, unknown>)
      : null;
  } catch {
    return null;
  }
}
