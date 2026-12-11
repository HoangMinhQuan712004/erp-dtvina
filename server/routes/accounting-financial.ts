import { createHash } from 'node:crypto';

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
  INTERIM_FORMS,
  isInterimForm,
} from '../accounting/financial/interim.js';
import { withDimensionFilters } from '../accounting/reports/dimension-filter.js';

import {
  loadTemplate,
  type RunFilters,
} from '../accounting/financial/engine.js';
import {
  reportRunServiceToken,
  RUN_REPORTS,
} from '../accounting/financial/runs.js';
import { reportSourceRegistryToken } from '../accounting/financial/sources.js';
import {
  seedFramework,
  statutoryTemplateName,
} from '../accounting/financial/template.js';
import { readCompany } from '../accounting/company.js';
import {
  accountingFramework,
  basisAllowed,
  STATEMENT_BASES,
  statementForms,
  type AccountingFramework,
} from '../accounting/framework.js';
import { statementBasisOf } from '../accounting/statement-basis.js';
import { validateRows } from '../accounting/financial/validate.js';
import {
  REPORT_ACCESS,
  ReportError,
  reportContext,
} from '../accounting/reports/shared.js';
import { operationReceipt } from '../shared/operation-receipt.js';

const tags = ['Accounting financial statements'];
const DOMAIN = 'accounting';
const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/u);
const id = z.string().min(1).max(64);
const ids = z.array(id).max(200);
const errors = {
  '400': apiErrorResponse(400),
  '401': apiErrorResponse(401),
  '403': apiErrorResponse(403),
  '404': apiErrorResponse(404),
};
const anyData = z.record(z.string(), z.unknown());
const Id = z.object({ id }).strict();

/**
 * What a statement may be asked: the period (ERPNext's `filter_based_on`, fiscal years or dates, `periodicity`, `accumulated_values`),
 * the cost centres, projects and dimensions, and the way to show it. The filters ERPNext has that this application does not
 * (`presentationCurrency`, `groupByDimension`) are served by the three statements (ERPNext `financial_statements.js`), not by a template; the finance book filters (B17) are served.
 */
export const StatementFiltersBase = z
  .object({
    filterBasedOn: z.enum(['fiscalYear', 'dateRange']).optional(),
    fromFiscalYear: id.optional(),
    toFiscalYear: id.optional(),
    periodStartDate: day.optional(),
    periodEndDate: day.optional(),
    periodicity: z
      .enum(['yearly', 'halfYearly', 'quarterly', 'monthly'])
      .optional(),
    accumulatedValues: z.boolean().optional(),
    costCenters: ids.optional(),
    projects: ids.optional(),
    showZeroValues: z.boolean().optional(),
    selectedView: z.enum(['report', 'growth', 'margin']).optional(),
    showOpeningAndClosingBalance: z.boolean().optional(),
    asAt: day.optional(),
    compareWith: z
      .enum(['none', 'openingOfYear', 'priorYear', 'previousPeriod'])
      .optional(),
    showAccountDetails: z.enum(['summary', 'accountBreakdown']).optional(),
    /** An interim statement of Thông tư 99: the form, the quarter and the fiscal year. */
    interim: z
      .object({
        form: z.enum(INTERIM_FORMS),
        quarter: z.number().int().min(1).max(4),
        fiscalYear: id,
      })
      .strict()
      .optional(),
    financeBook: id.optional(),
    includeDefaultBookEntries: z.boolean().optional(),
    presentationCurrency: z.string().trim().min(1).max(16).optional(),
    /** `costCenter`, `project`, or the `fieldname` of a dimension (checked when the report runs). */
    groupByDimension: z
      .string()
      .regex(/^[a-zA-Z][a-zA-Z0-9]{0,39}$/u)
      .optional(),
  })
  .strict();
export const StatementFilters = withDimensionFilters(StatementFiltersBase);
const Filters = StatementFilters;
type FiltersBody = z.infer<typeof Filters>;

const StatementBody = z
  .object({
    template: id.or(z.string().min(1).max(255)),
    filters: Filters.default({}),
  })
  .strict();
const Tt99Body = z
  .object({
    method: z.enum(['indirect', 'direct']).optional(),
    filters: Filters.default({}),
  })
  .strict();
const RunBody = z
  .object({
    report: z.enum(RUN_REPORTS),
    template: z.string().min(1).max(255).optional(),
    filters: Filters.default({}),
  })
  .strict();
const RunList = z
  .object({
    report: z.string().max(64).optional(),
    mine: z.enum(['true', 'false']).optional(),
    limit: z.coerce.number().int().min(1).max(200).optional(),
    before: id.optional(),
  })
  .strict();
const ValidateBody = z
  .object({
    rows: z
      .array(
        z.object({
          referenceCode: z.string().max(140).default(''),
          displayName: z.string().max(255).default(''),
          indentationLevel: z.number().int().min(0).default(0),
          dataSource: z.string().max(24),
          balanceType: z.string().max(24).optional(),
          boldText: z.boolean().default(false),
          italicText: z.boolean().default(false),
          hiddenCalculation: z.boolean().default(false),
          hideWhenEmpty: z.boolean().default(false),
          reverseSign: z.boolean().default(false),
          calculationFormula: z.string().max(4000).optional(),
        }),
      )
      .max(2000),
  })
  .strict();

/** Without the keys a filter leaves unset (`exactOptionalPropertyTypes`). */
const clean = <T extends Record<string, unknown>>(value: T): T =>
  Object.fromEntries(
    Object.entries(value).filter(([, item]) => item !== undefined),
  ) as T;

const authzOf = (context: Context) =>
  (context.var as unknown as { authz: AuthorizationContext }).authz;

function translate<T>(work: () => Promise<T>): Promise<T> {
  return work().catch((caught: unknown) => {
    if (caught instanceof ReportError)
      throw new ApiError({
        status:
          caught.status === 404
            ? 'NOT_FOUND'
            : caught.status === 409
              ? 'FAILED_PRECONDITION'
              : 'INVALID_ARGUMENT',
        reason: caught.reason,
        domain: DOMAIN,
        message: caught.message,
        ...(caught.status === 409 ? { httpStatus: 409 } : {}),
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

/**
 * `accounting.reports` view. Decision 3 of the coordinator (gd2-bao-cao.md, 2026-11-29): no separate viewing right; every report of
 * stage 2 uses the `view` action that exists, and it is the only action of the item.
 */
async function needs(context: Context): Promise<void> {
  const authz = authzOf(context);
  for (const wanted of ['view']) {
    if (
      !(await authz.can({
        resource: { type: 'settings', id: REPORT_ACCESS.id },
        action: wanted,
      }))
    )
      throw new ApiError({
        status: 'PERMISSION_DENIED',
        reason: 'ACCOUNTING_REPORTS_FORBIDDEN',
        domain: DOMAIN,
        message: `Needs ${REPORT_ACCESS.id} ${wanted}.`,
      });
  }
}

/**
 * `/api/accounting/financial/*` (B16 part 1, gd2-bao-cao.md 2 to 6): the Balance Sheet, Profit and Loss and Cash Flow by the account
 * tree, the report template engine and the three TT99 statements built on it, the prepared reports (runs in the background). Every route needs `accounting.reports` `view` (no separate viewing right, decision 3 of the coordinator). Mounting authenticates nothing: each route installs `auth.required()`.
 */
export const accountingFinancialRoutes: AppApiRouteContribution<Application> =
  defineApiRoutes((app) => {
    const router = new Hono();
    const auth = app.container.resolve(authenticationToken);
    const authz = app.container.resolve(authorizationToken);
    const runs = () => app.container.resolve(reportRunServiceToken);
    const connection = () =>
      app.container.resolve(databaseManagerToken).connection();
    const registry = () => app.container.resolve(reportSourceRegistryToken);
    const userOf = (context: Context): string =>
      authzOf(context).identity.principal.id;
    const filtersOf = (body: FiltersBody): RunFilters => clean(body);
    // `ignore_prepared_report` of `query_report.js:798`: a read that runs the report although it is a prepared one.
    const ignorePrepared = (context: Context): boolean =>
      context.req.query('ignorePrepared') === 'true';
    const nameOf = async (given: string): Promise<string> => {
      const found = await loadTemplate(
        await reportContext(connection()),
        given,
      );
      if (!found)
        throw new ApiError({
          status: 'NOT_FOUND',
          reason: 'ACCOUNTING_REPORT_TEMPLATE_NOT_FOUND',
          domain: DOMAIN,
          message: 'The template was not found.',
        });
      return found.name;
    };
    // The set of a regime is added the first time it is asked for: what exists is never changed.
    const seeded = new Set<AccountingFramework>();
    const ensureSeeded = async (
      framework: AccountingFramework = 'tt99',
    ): Promise<void> => {
      if (seeded.has(framework)) return;
      await connection().transaction((tx) =>
        seedFramework(tx, null, framework),
      );
      seeded.add(framework);
    };
    /** The regime of the company (its chart of accounts): a statement of the other regime is refused, so the two sets never mix. */
    const requireFramework = async (
      wanted: AccountingFramework,
    ): Promise<void> => {
      const company = await readCompany(connection());
      if (accountingFramework(company.chartOfAccounts) !== wanted)
        throw new ApiError({
          status: 'FAILED_PRECONDITION',
          reason: 'ACCOUNTING_REPORT_FRAMEWORK_MISMATCH',
          domain: DOMAIN,
          message: `The company keeps its books under the other accounting regime; this statement is for ${wanted === 'tt133' ? 'Circular 133' : 'Circular 99'}.`,
        });
    };
    /**
     * The statement must be one the basis of its period has (bctc-bo-sung.md 1): a going-concern company reports B01a/B01b, a company
     * of a year that is not a going concern B01-DNNKLT, a micro enterprise B01-DNSN and B02-DNSN, so the sets never mix.
     */
    const requireForm = async (
      framework: AccountingFramework,
      form: string,
      filters: Parameters<typeof statementBasisOf>[1],
    ): Promise<void> => {
      const basis = await statementBasisOf(connection(), filters);
      if (!statementForms(framework, basis).includes(form))
        throw new ApiError({
          status: 'FAILED_PRECONDITION',
          reason: 'ACCOUNTING_REPORT_BASIS_MISMATCH',
          domain: DOMAIN,
          message: `The fiscal year of this period is reported on the basis "${basis}", which has no ${form} statement.`,
          metadata: { basis, form },
        });
    };
    const kick = (): void => {
      // A run is taken at once by this process; any other that sweeps takes the ones left. Not in a test: the test sweeps itself.
      if (process.env.NODE_ENV === 'test') return;
      queueMicrotask(() => {
        runs()
          .sweep(1)
          .catch(() => undefined);
      });
    };

    const statement = (
      path: string,
      report: 'balanceSheet' | 'profitAndLoss' | 'cashFlow' | 'grossNet',
      summary: string,
      description: string,
    ): void => {
      router.post(
        `/accounting/financial/${path}`,
        auth.required(),
        authz.middleware(),
        describeRoute({
          tags,
          summary,
          description: `${description} A read: the body is the filters. Needs \`accounting.reports\` view.`,
          operationId: `run${report.charAt(0).toUpperCase()}${report.slice(1)}`,
          responses: { '200': dataResponse(anyData), ...errors },
        }),
        apiValidator('json', Filters),
        async (context) => {
          await needs(context);
          const body = context.req.valid('json');
          const data = await translate(() =>
            runs().read(
              report,
              undefined,
              filtersOf(body),
              ignorePrepared(context),
            ),
          );
          return context.json({ data });
        },
      );
    };
    statement(
      'balanceSheet',
      'balanceSheet',
      'Balance Sheet by the account tree (R1)',
      'ERPNext `balance_sheet`: assets, liabilities and equity as a tree, one column for each period, accumulated or not, with the provisional profit or loss and the note about an earlier year that was not closed.',
    );
    statement(
      'profitAndLoss',
      'profitAndLoss',
      'Profit and Loss Statement by the account tree (R2)',
      'ERPNext `profit_and_loss_statement`: income and expense as a tree, the lines of a period closing voucher left out, with the profit of the period; `selectedView` growth or margin.',
    );
    statement(
      'cashFlow',
      'cashFlow',
      'Cash Flow by account type (R3)',
      'ERPNext `cash_flow`: the net profit and the movement of the balance sheet accounts by account type in three sections; `showOpeningAndClosingBalance` adds the cash before and after.',
    );

    statement(
      'grossNet',
      'grossNet',
      'Gross and Net Profit by the account tree (R16)',
      'ERPNext `gross_and_net_profit_report`: the income and expense accounts that count in the gross profit ("Include in gross" of the account), the gross profit, the other income and expense, and the net profit; one column for each period.',
    );

    router.post(
      '/accounting/financial/statement',
      auth.required(),
      authz.middleware(),
      describeRoute({
        tags,
        summary: 'Run a report template (R4)',
        description:
          'Runs a financial report template by id or name with the filters. 400 for a template that is not valid (`ACCOUNTING_REPORT_TEMPLATE_*`: a circle in the formulas, a repeated reference code, a source that is not registered), 400 `ACCOUNTING_REPORT_TEMPLATE_DIVIDE_BY_ZERO` naming the row, 404 for a template that does not exist.',
        operationId: 'runFinancialStatement',
        responses: { '200': dataResponse(anyData), ...errors },
      }),
      apiValidator('json', StatementBody),
      async (context) => {
        const body = context.req.valid('json');
        if (body.template.startsWith('TT99')) await ensureSeeded('tt99');
        if (body.template.startsWith('TT133')) await ensureSeeded('tt133');
        const name = await nameOf(body.template);
        await needs(context);
        const data = await translate(() =>
          runs().read(
            'financialStatement',
            name,
            filtersOf(body.filters),
            ignorePrepared(context),
          ),
        );
        return context.json({ data });
      },
    );

    router.post(
      '/accounting/financial/tt99/:report',
      auth.required(),
      authz.middleware(),
      describeRoute({
        tags,
        summary:
          'Run B01-DN, B02-DN or B03-DN, their DNKLT forms or their interim forms',
        description:
          'The Thông tư 99/2025 statements on the engine: `b01` (financial position), `b02` (results), `b03` (cash flow; `method` indirect, the default, or direct), and the set of an enterprise that is not a going concern: `b01klt`, `b02klt`, `b03klt`. The interim statements `b01a`, `b02a`, `b03a` (full) and `b01b`, `b02b`, `b03b` (condensed) take `filters.interim` with the same `form`, the `quarter` (the six-month report ends with quarter 2) and the `fiscalYear`. The statement must belong to the basis of the fiscal year of the period (400 `ACCOUNTING_REPORT_BASIS_MISMATCH` otherwise).',
        operationId: 'runTt99Statement',
        responses: { '200': dataResponse(anyData), ...errors },
      }),
      apiValidator(
        'param',
        z
          .object({
            report: z.enum([
              'b01',
              'b02',
              'b03',
              'b01klt',
              'b02klt',
              'b03klt',
              ...INTERIM_FORMS,
            ]),
          })
          .strict(),
      ),
      apiValidator('json', Tt99Body),
      async (context) => {
        await needs(context);
        const { report } = context.req.valid('param');
        const body = context.req.valid('json');
        await requireFramework('tt99');
        const { interim } = body.filters;
        if (
          isInterimForm(report) !== Boolean(interim) ||
          (interim && interim.form !== report)
        )
          throw new ApiError({
            status: 'INVALID_ARGUMENT',
            reason: 'ACCOUNTING_REPORT_INTERIM_REQUIRED',
            domain: DOMAIN,
            message:
              'An interim statement takes `filters.interim` of the same form, and only an interim statement does.',
          });
        await requireForm(
          'tt99',
          report,
          interim
            ? { toFiscalYear: interim.fiscalYear }
            : {
                toFiscalYear: body.filters.toFiscalYear,
                periodEndDate: body.filters.periodEndDate,
                asAt: body.filters.asAt,
              },
        );
        const name = statutoryTemplateName(report, body.method ?? 'indirect');
        await ensureSeeded('tt99');
        const data = await translate(() =>
          runs().read(
            'financialStatement',
            name,
            filtersOf(body.filters),
            ignorePrepared(context),
          ),
        );
        return context.json({ data });
      },
    );

    router.post(
      '/accounting/financial/tt133/:report',
      auth.required(),
      authz.middleware(),
      describeRoute({
        tags,
        summary: 'Run B01a-DNN, B01b-DNN, B02-DNN or B03-DNN',
        description:
          'The Thông tư 133/2016 statements on the engine: `b01a`, `b01b` (financial position), `b02` (results), `b03` (cash flow; `method` indirect, the default, or direct), and the sets of the other bases: `b01klt` (not a going concern), `b01sn` and `b02sn` (micro enterprise). The statement must belong to the basis of the fiscal year of the period (400 `ACCOUNTING_REPORT_BASIS_MISMATCH` otherwise). Only for a company whose chart of accounts is the Circular 133 one (400 `ACCOUNTING_REPORT_FRAMEWORK_MISMATCH` otherwise).',
        operationId: 'runTt133Statement',
        responses: { '200': dataResponse(anyData), ...errors },
      }),
      apiValidator(
        'param',
        z
          .object({
            report: z.enum([
              'b01a',
              'b01b',
              'b01klt',
              'b01sn',
              'b02',
              'b02sn',
              'b03',
            ]),
          })
          .strict(),
      ),
      apiValidator('json', Tt99Body),
      async (context) => {
        await needs(context);
        const { report } = context.req.valid('param');
        const body = context.req.valid('json');
        await requireFramework('tt133');
        await requireForm('tt133', report, {
          toFiscalYear: body.filters.toFiscalYear,
          periodEndDate: body.filters.periodEndDate,
          asAt: body.filters.asAt,
        });
        const name = statutoryTemplateName(
          report,
          body.method ?? 'indirect',
          'tt133',
        );
        await ensureSeeded('tt133');
        const data = await translate(() =>
          runs().read(
            'financialStatement',
            name,
            filtersOf(body.filters),
            ignorePrepared(context),
          ),
        );
        return context.json({ data });
      },
    );

    router.get(
      '/accounting/financial/framework',
      auth.required(),
      authz.middleware(),
      describeRoute({
        tags,
        summary: 'The accounting regime of the company',
        description:
          'Which circular the company keeps its books under, read from its chart of accounts: `tt99` (Thông tư 99/2025) or `tt133` (Thông tư 133/2016), the statement basis of the fiscal year of `date` (today by default; going concern, not a going concern or micro enterprise) and the statements that basis has. Any signed-in person may read it: it only decides which set of statements the menu shows.',
        operationId: 'getAccountingFramework',
        responses: {
          '200': dataResponse(
            z.object({
              framework: z.enum(['tt99', 'tt133']),
              basis: z.enum(STATEMENT_BASES),
              forms: z.array(z.string()),
            }),
          ),
          ...errors,
        },
      }),
      apiValidator('query', z.object({ date: day.optional() }).strict()),
      async (context) => {
        const company = await readCompany(connection());
        const framework = accountingFramework(company.chartOfAccounts);
        const { date } = context.req.valid('query');
        const read = await statementBasisOf(connection(), {
          periodEndDate: date,
        });
        // A basis the regime has no set for (micro under Circular 99, from data saved before the rule) falls back to going concern.
        const basis = basisAllowed(framework, read) ? read : 'goingConcern';
        return context.json({
          data: { framework, basis, forms: statementForms(framework, basis) },
        });
      },
    );

    router.get(
      '/accounting/financial/sources',
      auth.required(),
      authz.middleware(),
      describeRoute({
        tags,
        summary: 'The custom sources a template row may name',
        description:
          'The names registered in the report source register. Needs `accounting.reports` view.',
        operationId: 'listReportSources',
        responses: { '200': dataResponse(z.array(z.string())), ...errors },
      }),
      async (context) => {
        await needs(context);
        return context.json({ data: registry().names() });
      },
    );

    router.post(
      '/accounting/financial/templates/validate',
      auth.required(),
      authz.middleware(),
      describeRoute({
        tags,
        summary: 'Check the rows of a template without saving',
        description:
          'The same checks the template catalog makes on save: reference codes, required fields, formulas, circles, account filters and sources. Answers the list of problems (empty when the rows are valid). Needs `accounting.reports` view.',
        operationId: 'validateReportTemplate',
        responses: { '200': dataResponse(anyData), ...errors },
      }),
      apiValidator('json', ValidateBody),
      async (context) => {
        await needs(context);
        const body = context.req.valid('json');
        const problems = validateRows(
          body.rows.map((row) => clean(row)) as never,
          registry(),
        );
        return context.json({ data: { problems } });
      },
    );

    // Runs.
    const knownRun = async (context: Context, runId: string) => {
      const run = await runs().get(runId);
      if (!run)
        throw new ApiError({
          status: 'NOT_FOUND',
          reason: 'ACCOUNTING_REPORT_RUN_NOT_FOUND',
          domain: DOMAIN,
          message: 'The run was not found.',
        });
      await needs(context);
      return run;
    };

    router.post(
      '/accounting/financial/runs',
      auth.required(),
      authz.middleware(),
      describeRoute({
        tags,
        summary: 'Run a statement in the background and keep the run',
        description:
          'Prepared Report (ERPNext `make_prepared_report`): queues a run of one of the statements; the answer is the run (status `queued`). A sweep of any process runs it, stores the result, and the run is `done` (or `failed` with the reason). The same `Idempotency-Key` answers the same run. Needs `accounting.reports` view.',
        operationId: 'createReportRun',
        responses: { '200': dataResponse(anyData), ...errors },
      }),
      apiValidator('json', RunBody),
      async (context) => {
        const body = context.req.valid('json');
        const userId = userOf(context);
        const receipt = operationReceipt(context, app.appName, userId);
        let template: string | undefined;
        if (body.report === 'financialStatement') {
          if (!body.template)
            throw new ApiError({
              status: 'INVALID_ARGUMENT',
              reason: 'ACCOUNTING_REPORT_TEMPLATE_NOT_FOUND',
              domain: DOMAIN,
              message: 'Choose a template.',
            });
          template = await nameOf(body.template);
        }
        await needs(context);
        const runId = `run-${createHash('sha256').update(`${receipt.principal}:${receipt.key}`).digest('hex').slice(0, 40)}`;
        const data = await translate(() =>
          runs().enqueue({
            id: runId,
            report: body.report,
            template,
            filters: filtersOf(body.filters),
            userId,
          }),
        );
        kick();
        return context.json({ data });
      },
    );

    router.get(
      '/accounting/financial/runs',
      auth.required(),
      authz.middleware(),
      describeRoute({
        tags,
        summary: 'The runs of statements',
        description:
          'Newest first; `report` narrows by report, `mine` to the runs of the caller, `before` is the id of the last run of the page before. Needs `accounting.reports` view.',
        operationId: 'listReportRuns',
        responses: { '200': dataResponse(z.array(anyData)), ...errors },
      }),
      apiValidator('query', RunList),
      async (context) => {
        await needs(context);
        const query = context.req.valid('query');
        const data = await runs().list({
          report: query.report,
          userId: query.mine === 'true' ? userOf(context) : undefined,
          limit: query.limit ?? 50,
          before: query.before,
        });
        return context.json({ data });
      },
    );

    router.get(
      '/accounting/financial/runs/:id',
      auth.required(),
      authz.middleware(),
      describeRoute({
        tags,
        summary: 'One run, with its stored result',
        description:
          'The run and, when it is done, its stored result (ERPNext `get_prepared_data`). Needs `accounting.reports` view.',
        operationId: 'getReportRun',
        responses: { '200': dataResponse(anyData), ...errors },
      }),
      apiValidator('param', Id),
      async (context) => {
        const { id: runId } = context.req.valid('param');
        await knownRun(context, runId);
        const data = await translate(() => runs().result(runId));
        return context.json({ data });
      },
    );

    router.post(
      '/accounting/financial/runs/:id/rerun',
      auth.required(),
      authz.middleware(),
      describeRoute({
        tags,
        summary: 'Rebuild a run',
        description:
          'Another run with the same parameters; the first is not changed. Requires an `Idempotency-Key`. Needs `accounting.reports` view.',
        operationId: 'rerunReportRun',
        responses: { '200': dataResponse(anyData), ...errors },
      }),
      apiValidator('param', Id),
      async (context) => {
        const { id: runId } = context.req.valid('param');
        const userId = userOf(context);
        const receipt = operationReceipt(context, app.appName, userId);
        await knownRun(context, runId);
        const newId = `run-${createHash('sha256').update(`${receipt.principal}:${receipt.key}`).digest('hex').slice(0, 40)}`;
        const data = await translate(() => runs().rerun(runId, userId, newId));
        kick();
        return context.json({ data });
      },
    );

    router.delete(
      '/accounting/financial/runs/:id',
      auth.required(),
      authz.middleware(),
      describeRoute({
        tags,
        summary: 'Delete a run',
        description: 'Needs `accounting.reports` view.',
        operationId: 'deleteReportRun',
        responses: { '200': dataResponse(anyData), ...errors },
      }),
      apiValidator('param', Id),
      async (context) => {
        const { id: runId } = context.req.valid('param');
        await knownRun(context, runId);
        await translate(() => runs().remove(runId));
        return context.json({ data: { id: runId } });
      },
    );

    return router;
  });
