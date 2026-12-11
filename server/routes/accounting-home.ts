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
import { Hono } from 'hono';
import { z } from 'zod';

import { documentServiceToken, TOTAL_CAP } from '../documents/service.js';
import type { DocumentFilterCondition } from '../documents/service.js';
import { DocumentError } from '../documents/values.js';
import { companyToday } from '../accounting/company-today.js';
import { addDays } from '../accounting/date-math.js';
import {
  companyAmount,
  type HomeAmountType,
} from '../accounting/home-amounts.js';
import { homeFinance } from '../accounting/reports/home-finance.js';
import { accountingReportServiceToken } from '../accounting/reports/service.js';
import { REPORT_ACCESS } from '../accounting/reports/shared.js';
import { approvalServiceToken } from '../approval/service.js';
import { databaseManagerToken } from '@nocobase/db';
import { callerOf } from './documents.js';

const tags = ['Accounting'];
const errors = {
  '401': apiErrorResponse(401),
};

/**
 * How many records, counted up to the cap every list counts to; `capped` says the real number is higher. With `detail` the
 * home page's rows also carry `amount` (the total in the company's currency) or `oldest` (since when the oldest one waits).
 */
const CountSchema = z.object({
  count: z.number(),
  capped: z.boolean(),
  amount: z.number().optional(),
  oldest: z.string().nullable().optional(),
});
type Count = z.infer<typeof CountSchema>;

/**
 * What "Cần chú ý" and the figures of the module homes (Kế toán, Bán hàng, Mua hàng) ask for, in one answer. Each key is
 * present only when the caller's roles may view the document type it counts: a figure the person may not see is not in the
 * answer, so a page draws no tile for it.
 */
export const HomeSummarySchema = z.object({
  /** Approved sales invoices past their due day (`paymentStatus` overdue). */
  overdueSales: CountSchema.optional(),
  /** Sales invoices not yet approved. */
  draftSales: CountSchema.optional(),
  /** Approved payments that still have an unallocated amount. */
  unallocatedPayments: CountSchema.optional(),
  /** Journal entries (phiếu kế toán) not yet approved. */
  draftVouchers: CountSchema.optional(),
  /** Purchase invoices that fall due in the next seven days and are not past due. */
  purchaseDueSoon: CountSchema.optional(),
  /** Purchase invoices not yet approved. */
  draftPurchase: CountSchema.optional(),
  /** `detail` only: approved purchase invoices past their due day. */
  overduePurchase: CountSchema.optional(),
  /** `detail` only: the approval tasks that wait for the caller. */
  approvals: CountSchema.optional(),
  /** `detail` only: the company's currency, the one of every `amount`. */
  currency: z.string().optional(),
});
export type HomeSummary = z.infer<typeof HomeSummarySchema>;

const SummaryQuery = z
  .object({ detail: z.enum(['true', 'false']).optional() })
  .strict();

const FinanceBalance = z.object({
  amount: z.number(),
  accounts: z.array(z.string()),
});
const FinanceDebt = z.object({
  outstanding: z.number(),
  overdue: z.number(),
});
export const HomeFinanceSchema = z
  .object({
    currency: z.string(),
    date: z.string(),
    fiscalYear: z.object({
      id: z.string(),
      name: z.string(),
      start: z.string(),
      end: z.string(),
    }),
    cash: FinanceBalance,
    bank: FinanceBalance,
    receivable: FinanceDebt,
    payable: FinanceDebt,
    months: z.array(
      z.object({
        from: z.string(),
        to: z.string(),
        revenue: z.number(),
        expense: z.number(),
      }),
    ),
  })
  .nullable();

/**
 * `GET /api/accounting/homeSummary`: the counts behind "Cần chú ý", the module homes and the home page, one request for the page
 * (architecture.md: one request for one page, counted up to the cap). Mounting authenticates nothing: the route installs
 * `auth.required()` and the document service judges each count with the caller's own roles and record scope, so a count
 * never includes a record the caller could not open from the list.
 */
export const accountingHomeRoutes: AppApiRouteContribution<Application> =
  defineApiRoutes((app) => {
    const router = new Hono();
    const auth = app.container.resolve(authenticationToken);
    const authz = app.container.resolve(authorizationToken);

    router.get(
      '/accounting/homeSummary',
      auth.required(),
      authz.middleware(),
      describeRoute({
        tags,
        summary: 'The counts behind the module homes',
        description:
          'One answer for the Kế toán, Bán hàng and Mua hàng homes and the home page: `overdueSales` (approved sales invoices past due), `draftSales`, `unallocatedPayments` (approved payments with an unallocated amount), `draftVouchers` (journal entries not approved), `purchaseDueSoon` (purchase invoices due in the next 7 days, not yet past due) and `draftPurchase`. Each is `{ count, capped }`, counted up to 1 000 (`capped` when there are more). A key is left out when the caller may not view the document type it counts, and its records follow the caller’s record scope; no permission at all gives `{}`. With `detail=true` (the home page) the answer also has `overduePurchase`, `approvals` (the caller’s waiting approval tasks) and `currency`; the rows about money carry `amount`, their total in the company’s currency, and the drafts and approvals carry `oldest`. 401 without a session.',
        operationId: 'getAccountingHomeSummary',
        responses: { '200': dataResponse(HomeSummarySchema), ...errors },
      }),
      apiValidator('query', SummaryQuery),
      async (context) => {
        const detail = context.req.valid('query').detail === 'true';
        const caller = callerOf(context);
        const documents = app.container.resolve(documentServiceToken);
        const today = companyToday();
        const soon = addDays(today, 7);
        const eq = (field: string, value: string): DocumentFilterCondition => ({
          field,
          op: 'eq',
          value,
        });
        const inValues = (
          field: string,
          value: string[],
        ): DocumentFilterCondition => ({ field, op: 'in', value });
        const currency = detail
          ? (
              await app.container
                .resolve(accountingReportServiceToken)
                .defaults()
            ).currency
          : '';
        /** What a row says under its name, in the home page's answer. */
        type Extra = { amount: HomeAmountType; field: string } | 'oldest';
        const count = async (
          type: string,
          filter: readonly DocumentFilterCondition[],
          extra?: Extra,
        ): Promise<Count | undefined> => {
          try {
            await documents.assertCanView(caller, type);
            const query = { filter, includeCancelled: false };
            if (detail && extra && extra !== 'oldest') {
              // Sorting on the amount makes the service refuse a caller who may not read it.
              const found = await documents.list(
                caller,
                type,
                { ...query, sort: [extra.field] },
                { idsOnly: true },
              );
              const ids = found.items.map((item) => String(item.id));
              return {
                count: Math.min(ids.length, TOTAL_CAP),
                capped: ids.length > TOTAL_CAP,
                amount: await companyAmount(
                  app.container.resolve(databaseManagerToken).connection(),
                  extra.amount,
                  ids,
                  currency,
                ),
              };
            }
            const oldest = detail && extra === 'oldest';
            const page = await documents.list(caller, type, {
              ...query,
              ...(oldest ? { sort: ['createdAt'] } : {}),
              limit: 1,
              count: true,
            });
            const first = page.items[0]?.createdAt;
            return {
              count: page.total ?? 0,
              capped: page.totalCapped === true,
              ...(oldest
                ? {
                    oldest: first
                      ? new Date(first as string | Date).toISOString()
                      : null,
                  }
                : {}),
            };
          } catch (error) {
            // No right to view the type: its figure is not in the answer. Anything else is a failure.
            if (
              error instanceof DocumentError &&
              error.reason === 'ACTION_DENIED'
            )
              return undefined;
            throw error;
          }
        };
        const owed = (type: HomeAmountType): Extra => ({
          amount: type,
          field:
            type === 'paymentEntry' ? 'unallocatedAmount' : 'outstandingAmount',
        });
        const [
          overdueSales,
          draftSales,
          unallocatedPayments,
          draftVouchers,
          purchaseDueSoon,
          draftPurchase,
          overduePurchase,
          approvals,
        ] = await Promise.all([
          count(
            'salesInvoice',
            [inValues('paymentStatus', ['overdue'])],
            owed('salesInvoice'),
          ),
          count('salesInvoice', [eq('status', 'draft')], 'oldest'),
          count(
            'paymentEntry',
            [
              eq('status', 'approved'),
              { field: 'unallocatedAmount', op: 'gt', value: 0 },
            ],
            owed('paymentEntry'),
          ),
          count('journalEntry', [eq('status', 'draft')], 'oldest'),
          count(
            'purchaseInvoice',
            [
              inValues('paymentStatus', ['unpaid', 'partlyPaid']),
              { field: 'dueDate', op: 'gte', value: today },
              { field: 'dueDate', op: 'lte', value: soon },
            ],
            owed('purchaseInvoice'),
          ),
          count('purchaseInvoice', [eq('status', 'draft')], 'oldest'),
          detail
            ? count(
                'purchaseInvoice',
                [inValues('paymentStatus', ['overdue'])],
                owed('purchaseInvoice'),
              )
            : undefined,
          detail
            ? app.container
                .resolve(approvalServiceToken)
                .pendingSince(caller.userId)
            : undefined,
        ]);
        const data: HomeSummary = {
          ...(overdueSales ? { overdueSales } : {}),
          ...(draftSales ? { draftSales } : {}),
          ...(unallocatedPayments ? { unallocatedPayments } : {}),
          ...(draftVouchers ? { draftVouchers } : {}),
          ...(purchaseDueSoon ? { purchaseDueSoon } : {}),
          ...(draftPurchase ? { draftPurchase } : {}),
          ...(overduePurchase ? { overduePurchase } : {}),
          ...(approvals ? { approvals: { ...approvals, capped: false } } : {}),
          ...(detail ? { currency } : {}),
        };
        return context.json({ data });
      },
    );

    router.get(
      '/accounting/homeFinance',
      auth.required(),
      authz.middleware(),
      describeRoute({
        tags,
        summary: 'The money figures of the home page',
        description:
          'Cash and bank balances (the trial balance to today), receivable and payable with what is overdue (the ageing report at today) and revenue and expense by month of the current fiscal year (the profit and loss statement), in the company’s currency. `data` is null while the books hold no entry. May be up to 60 seconds old. Needs `accounting.reports` view.',
        operationId: 'getAccountingHomeFinance',
        responses: {
          '200': dataResponse(HomeFinanceSchema),
          ...errors,
          '403': apiErrorResponse(403),
        },
      }),
      async (context) => {
        const { authz: permissions } = context.var as unknown as {
          authz: AuthorizationContext;
        };
        if (
          !(await permissions.can({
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
        const reports = app.container.resolve(accountingReportServiceToken);
        return context.json({
          data: await homeFinance(await reports.context()),
        });
      },
    );

    return router;
  });
