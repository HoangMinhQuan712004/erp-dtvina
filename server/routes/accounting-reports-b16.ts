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

import { auditServiceToken } from '../audit/service.js';
import { reportRunServiceToken } from '../accounting/financial/runs.js';
import {
  seedTt99,
  statutoryTemplateName,
} from '../accounting/financial/template.js';
import { documentRegistryToken } from '../documents/registry.js';
import {
  dayBook,
  invalidEntries,
  voucherBalance,
} from '../accounting/reports/audit-books.js';
import {
  dimensionBalance,
  DIMENSION_KEYS,
  financialRatios,
  partySummary,
  profitability,
} from '../accounting/reports/analysis-b16.js';
import {
  REPORT_ACCESS,
  ReportError,
  reportContext,
} from '../accounting/reports/shared.js';
import {
  computeVatReturn,
  finalizeVatReturn,
  readVatReturn,
  type VatInput,
} from '../accounting/reports/vat-return.js';
import { operationReceipt } from '../shared/operation-receipt.js';

const tags = ['Accounting reports B16'];
const DOMAIN = 'accounting';
const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/u);
const id = z.string().min(1).max(64);
const ids = z.array(id).max(200);
const errors = {
  '400': apiErrorResponse(400),
  '401': apiErrorResponse(401),
  '403': apiErrorResponse(403),
  '404': apiErrorResponse(404),
  '413': apiErrorResponse(413),
};
const anyData = z.record(z.string(), z.unknown());

const Manual = z
  .object({
    entries: z.record(z.string(), z.number()).optional(),
    adjustments: z
      .record(
        z.string(),
        z.object({ amount: z.number(), reason: z.string().max(500) }).strict(),
      )
      .optional(),
  })
  .strict();
export const VatBody = z
  .object({
    periodKind: z.enum(['month', 'quarter']).default('month'),
    year: z.number().int().min(2000).max(2100),
    period: z.number().int().min(1).max(12),
    amendment: z.number().int().min(0).max(20).default(0),
    costCenters: ids.optional(),
    manual: Manual.optional(),
  })
  .strict();
export const DayBookBody = z
  .object({
    from: day,
    to: day,
    voucherType: z.string().max(64).optional(),
    voucherNo: z.string().max(64).optional(),
    accounts: ids.optional(),
    partyType: z.string().max(32).optional(),
    party: id.optional(),
    costCenters: ids.optional(),
    withReversal: z.boolean().optional(),
    limit: z.number().int().min(1).max(500).optional(),
    cursor: z.string().max(500).optional(),
    page: z.number().int().min(1).optional(),
  })
  .strict();
export const BalanceBody = z
  .object({
    from: day.optional(),
    to: day.optional(),
    voucherType: z.string().max(64).optional(),
  })
  .strict();
export const InvalidBody = z
  .object({
    from: day,
    to: day,
    accounts: ids.optional(),
    voucherNo: z.string().max(64).optional(),
    voucherType: z.string().max(64).optional(),
  })
  .strict();
const dimension = z.enum(DIMENSION_KEYS as [string, ...string[]]);
export const DimensionBody = z
  .object({
    fiscalYear: id.optional(),
    from: day.optional(),
    to: day.optional(),
    dimension: dimension.default('costCenter'),
    dimensionValues: ids.optional(),
    accountLevel: z.number().int().min(1).max(10).optional(),
    // `dimension_wise_accounts_balance_report.py:115`: the book picked and the lines with no book.
    financeBook: id.optional(),
  })
  .strict();
export const ProfitBody = z
  .object({
    fiscalYear: id.optional(),
    from: day.optional(),
    to: day.optional(),
    basedOn: dimension.default('costCenter'),
    showZeroValues: z.boolean().optional(),
    // `profitability_analysis.py:280` (`get_finance_books`).
    financeBook: id.optional(),
    includeDefaultBookEntries: z.boolean().optional(),
  })
  .strict();
export const RatioBody = z.object({ fromFiscalYear: id, toFiscalYear: id }).strict();
export const PartyBody = z
  .object({
    partyType: z.enum(['customer', 'supplier', 'employee']).default('customer'),
    parties: ids.optional(),
    from: day,
    to: day,
    accounts: ids.optional(),
    costCenters: ids.optional(),
    // B17 (customer_ledger_summary.py:387): a book picked reads that book only.
    financeBook: z.string().min(1).max(64).optional(),
    hideZero: z.boolean().optional(),
    page: z.number().int().min(1).optional(),
    limit: z.number().int().min(1).max(500).optional(),
  })
  .strict();

const authzOf = (context: Context) =>
  (context.var as unknown as { authz: AuthorizationContext }).authz;

function translate<T>(work: () => Promise<T>): Promise<T> {
  return work().catch((caught: unknown) => {
    if (caught instanceof ReportError)
      throw new ApiError({
        status: caught.status === 404 ? 'NOT_FOUND' : 'INVALID_ARGUMENT',
        reason: caught.reason,
        domain: DOMAIN,
        message: caught.message,
        ...(caught.status === 413 ? { httpStatus: 413 } : {}),
        ...(caught.field
          ? {
              fieldViolations: [
                { field: caught.field, description: caught.message },
              ],
            }
          : {}),
        ...(caught.metadata ? { metadata: caught.metadata } : {}),
      });
    throw caught;
  });
}

async function needs(context: Context, action: string): Promise<void> {
  if (
    !(await authzOf(context).can({
      resource: { type: 'settings', id: REPORT_ACCESS.id },
      action,
    }))
  )
    throw new ApiError({
      status: 'PERMISSION_DENIED',
      reason:
        action === 'view'
          ? 'ACCOUNTING_REPORTS_FORBIDDEN'
          : 'ACCOUNTING_TAX_RETURN_FORBIDDEN',
      domain: DOMAIN,
      message: `Needs ${REPORT_ACCESS.id} ${action}.`,
    });
}

const clean = <T extends Record<string, unknown>>(value: T): T =>
  Object.fromEntries(
    Object.entries(value).filter(([, item]) => item !== undefined),
  ) as T;

/**
 * `/api/accounting/reports/*` of B16 part 2 (gd2-bao-cao.md 7 to 9): the VAT return 01/GTGT, the Day Book, the two audit reports,
 * the balances by dimension, profitability, the financial ratios and the summary of the parties. Every route installs
 * `auth.required()` and needs `accounting.reports` `view` (decision 3 of the coordinator); finalizing a return needs
 * `finalizeTaxReturn`. The reports are reads, sent as POST because their filters hold lists.
 */
export const accountingReportsB16Routes: AppApiRouteContribution<Application> =
  defineApiRoutes((app) => {
    const router = new Hono();
    const auth = app.container.resolve(authenticationToken);
    const authz = app.container.resolve(authorizationToken);
    const connection = () =>
      app.container.resolve(databaseManagerToken).connection();
    const context = () => reportContext(connection());
    const userOf = (c: Context): string => authzOf(c).identity.principal.id;

    const read = <S extends z.ZodTypeAny>(
      path: string,
      summary: string,
      description: string,
      operationId: string,
      schema: S,
      work: (body: z.infer<S>) => Promise<unknown>,
    ): void => {
      router.post(
        `/accounting/reports/${path}`,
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
          await needs(c, 'view');
          const body = c.req.valid('json' as never) as z.infer<S>;
          const data = await translate(() => work(body));
          return c.json({ data });
        },
      );
    };

    const vatInput = (body: z.infer<typeof VatBody>): VatInput =>
      clean({
        periodKind: body.periodKind,
        year: body.year,
        period: body.period,
        amendment: body.amendment,
        costCenters: body.costCenters,
        manual: body.manual,
      });

    read(
      'vatReturn',
      'VAT return 01/GTGT of a month or quarter (R8)',
      'Calculates every indicator from the approved invoices (one statement a side) with the typed entries and adjustments of the body (each adjustment of a calculated figure needs a reason), the three ledger checks, and what stops finalizing (`blockers`). Nothing is stored.',
      'runVatReturn',
      VatBody,
      async (body) => computeVatReturn(await context(), vatInput(body)),
    );

    router.post(
      '/accounting/reports/vatReturn/finalize',
      auth.required(),
      authz.middleware(),
      describeRoute({
        tags,
        summary: 'Finalize the VAT return (Chốt tờ khai)',
        description:
          'Stores the return as a locked run (`report = vatReturn`) with its hash; its [43] is the [22] of the next period. 400 `ACCOUNTING_VAT_RETURN_BLOCKED` while invoices are at a rate the return cannot declare, `ACCOUNTING_VAT_RETURN_ALREADY_FINALIZED`, `ACCOUNTING_VAT_RETURN_COST_CENTER` (the cost centres must be empty), `ACCOUNTING_VAT_RETURN_NO_BASE` (an amendment needs the return before it). Needs `accounting.reports` finalizeTaxReturn. Requires an `Idempotency-Key`.',
        operationId: 'finalizeVatReturn',
        responses: { '200': dataResponse(anyData), ...errors },
      }),
      apiValidator('json', VatBody),
      async (c) => {
        operationReceipt(c, app.appName, userOf(c));
        await needs(c, 'finalizeTaxReturn');
        const body = c.req.valid('json');
        const input = vatInput(body);
        const done = await translate(async () =>
          finalizeVatReturn(await context(), input, userOf(c)),
        );
        if (app.container.has(auditServiceToken))
          await app.container.resolve(auditServiceToken).recordStandalone({
            category: 'data',
            action: 'accounting.vatReturn.finalize',
            objectType: 'accounting.vatReturn',
            objectId: done.id,
            objectLabel: `01/GTGT ${body.year}-${String(body.period).padStart(2, '0')}${
              body.periodKind === 'quarter' ? ' Q' : ''
            } #${body.amendment}`,
            changes: {
              details: {
                period: `${done.result.from}..${done.result.to}`,
                amendment: body.amendment,
                hash: done.hash,
                entries: body.manual?.entries ?? {},
                adjustments: body.manual?.adjustments ?? {},
                payable: done.result.indicators.find((i) => i.key === '40')
                  ?.value,
                carried: done.result.indicators.find((i) => i.key === '43')
                  ?.value,
              },
            },
          });
        return c.json({
          data: { id: done.id, hash: done.hash, result: done.result },
        });
      },
    );

    router.get(
      '/accounting/reports/vatReturn/:id',
      auth.required(),
      authz.middleware(),
      describeRoute({
        tags,
        summary: 'A finalized VAT return as it was filed',
        description:
          'The stored result and the entries typed for it; `verified` is false when the stored hash no longer matches. Needs `accounting.reports` view.',
        operationId: 'getVatReturn',
        responses: { '200': dataResponse(anyData), ...errors },
      }),
      apiValidator('param', z.object({ id }).strict()),
      async (c) => {
        await needs(c, 'view');
        const { id: given } = c.req.valid('param');
        const data = await translate(async () =>
          readVatReturn(await context(), given),
        );
        return c.json({ data });
      },
    );

    read(
      'dayBook',
      'Day Book (R9)',
      'The ledger lines by voucher in the order of the day, a page of whole vouchers (`limit`, 100 by default) with the footer total of the whole filter; ask the page by number (`page`, with the `nextCursor` of the page before for a cheap read); `total.vouchers` counts the vouchers of the whole filter. In an immutable ledger `withReversal` shows the reversal lines (marked `reversal`).',
      'runDayBook',
      DayBookBody,
      async (body) => dayBook(await context(), clean(body)),
    );
    read(
      'voucherBalance',
      'Vouchers that do not balance (R10)',
      'ERPNext `voucher_wise_balance`: vouchers whose debit and credit differ by more than half the smallest money unit. At most 10,000 rows (413 past it).',
      'runVoucherBalance',
      BalanceBody,
      async (body) => voucherBalance(await context(), clean(body)),
    );
    read(
      'invalidEntries',
      'Invalid ledger entries (R10)',
      'ERPNext `invalid_ledger_entries`: general and payment ledger lines in force whose voucher is cancelled or does not exist (`reason`). An immutable ledger leaves out a cancelled voucher whose original and reversal lines net to zero. At most 10,000 rows (413 past it).',
      'runInvalidEntries',
      InvalidBody,
      async (body) => {
        const types = app.container
          .resolve(documentRegistryToken)
          .list()
          .filter((type) => type.accounting)
          .map((type) => ({ key: type.key, collection: type.collection }));
        return invalidEntries(await context(), types, clean(body));
      },
    );
    read(
      'dimensionBalance',
      'Balances by dimension (R13)',
      'ERPNext `dimension_wise_accounts_balance_report`: the account tree with a column for each value of the dimension (at most 12) and the total; debit minus credit, `flipSign` shows credit accounts positive.',
      'runDimensionBalance',
      DimensionBody,
      async (body) => dimensionBalance(await context(), clean(body) as never),
    );
    read(
      'profitability',
      'Profitability analysis (R14)',
      'ERPNext `profitability_analysis`: income, expense and profit for each cost centre (rolled up), project or dimension value, with a row for the lines that have none, so the total agrees with the statement of results.',
      'runProfitability',
      ProfitBody,
      async (body) => profitability(await context(), clean(body) as never),
    );
    read(
      'ratios',
      'Financial ratios (R15)',
      'ERPNext `financial_ratios` on the TT99 B01 and B02 of each fiscal year (at most 5 years). Percentages are multiplied by 100; a division by zero is null.',
      'runFinancialRatios',
      RatioBody,
      async (body) => {
        await connection().transaction((tx) => seedTt99(tx, null));
        const ctx = await context();
        const runs = app.container.resolve(reportRunServiceToken);
        return financialRatios(
          ctx,
          (report, filters) =>
            runs.compute(
              'financialStatement',
              statutoryTemplateName(report, 'indirect'),
              filters,
            ) as never,
          body,
        );
      },
    );
    read(
      'partySummary',
      'Summary of the parties (R20)',
      'ERPNext `customer_ledger_summary`, `supplier_ledger_summary` and `trial_balance_for_party`: a row for each party with the opening, debit, credit and closing balance and the invoiced, paid and returned amounts; 500 parties a page and the footer of all of them.',
      'runPartySummary',
      PartyBody,
      async (body) => partySummary(await context(), clean(body) as never),
    );

    return router;
  });
