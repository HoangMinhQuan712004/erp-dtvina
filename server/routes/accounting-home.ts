import { authenticationToken } from '@nocobase/app-plugin-authentication';
import { authorizationToken } from '@nocobase/app-plugin-authorization/server';
import type { Application } from '@nocobase/app-server/application';
import {
  apiErrorResponse,
  dataResponse,
  defineApiRoutes,
  describeRoute,
  type AppApiRouteContribution,
} from '@nocobase/app-server/router';
import { Hono } from 'hono';
import { z } from 'zod';

import { documentServiceToken } from '../documents/service.js';
import type { DocumentFilterCondition } from '../documents/service.js';
import { DocumentError } from '../documents/values.js';
import { callerOf } from './documents.js';

const tags = ['Accounting'];
const errors = {
  '401': apiErrorResponse(401),
};

/** How many records, counted up to the cap every list counts to; `capped` says the real number is higher. */
const CountSchema = z.object({ count: z.number(), capped: z.boolean() });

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
});
export type HomeSummary = z.infer<typeof HomeSummarySchema>;

/** A local date as `YYYY-MM-DD`. */
const day = (date: Date): string =>
  `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;

/**
 * `GET /api/accounting/homeSummary`: the counts behind "Cần chú ý" and the module homes, one request for the page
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
          'One answer for the Kế toán, Bán hàng and Mua hàng homes: `overdueSales` (approved sales invoices past due), `draftSales`, `unallocatedPayments` (approved payments with an unallocated amount), `draftVouchers` (journal entries not approved), `purchaseDueSoon` (purchase invoices due in the next 7 days, not yet past due) and `draftPurchase`. Each is `{ count, capped }`, counted up to 1 000 (`capped` when there are more). A key is left out when the caller may not view the document type it counts, and its records follow the caller’s record scope; no permission at all gives `{}`. 401 without a session.',
        operationId: 'getAccountingHomeSummary',
        responses: { '200': dataResponse(HomeSummarySchema), ...errors },
      }),
      async (context) => {
        const caller = callerOf(context);
        const documents = app.container.resolve(documentServiceToken);
        const today = new Date();
        const soon = new Date(today);
        soon.setDate(soon.getDate() + 7);
        const eq = (field: string, value: string): DocumentFilterCondition => ({
          field,
          op: 'eq',
          value,
        });
        const inValues = (
          field: string,
          value: string[],
        ): DocumentFilterCondition => ({ field, op: 'in', value });
        const count = async (
          type: string,
          filter: readonly DocumentFilterCondition[],
        ) => {
          try {
            await documents.assertCanView(caller, type);
            const page = await documents.list(caller, type, {
              filter,
              limit: 1,
              count: true,
              includeCancelled: false,
            });
            return { count: page.total ?? 0, capped: page.totalCapped === true };
          } catch (error) {
            // No right to view the type: its figure is not in the answer. Anything else is a failure.
            if (error instanceof DocumentError && error.reason === 'ACTION_DENIED')
              return undefined;
            throw error;
          }
        };
        const [
          overdueSales,
          draftSales,
          unallocatedPayments,
          draftVouchers,
          purchaseDueSoon,
          draftPurchase,
        ] = await Promise.all([
          count('salesInvoice', [inValues('paymentStatus', ['overdue'])]),
          count('salesInvoice', [eq('status', 'draft')]),
          count('paymentEntry', [
            eq('status', 'approved'),
            { field: 'unallocatedAmount', op: 'gt', value: 0 },
          ]),
          count('journalEntry', [eq('status', 'draft')]),
          count('purchaseInvoice', [
            inValues('paymentStatus', ['unpaid', 'partlyPaid']),
            { field: 'dueDate', op: 'gte', value: day(today) },
            { field: 'dueDate', op: 'lte', value: day(soon) },
          ]),
          count('purchaseInvoice', [eq('status', 'draft')]),
        ]);
        const data: HomeSummary = {
          ...(overdueSales ? { overdueSales } : {}),
          ...(draftSales ? { draftSales } : {}),
          ...(unallocatedPayments ? { unallocatedPayments } : {}),
          ...(draftVouchers ? { draftVouchers } : {}),
          ...(purchaseDueSoon ? { purchaseDueSoon } : {}),
          ...(draftPurchase ? { draftPurchase } : {}),
        };
        return context.json({ data });
      },
    );

    return router;
  });
