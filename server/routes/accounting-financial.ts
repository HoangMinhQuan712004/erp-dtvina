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

import { listChartTemplates } from '../accounting/chart.js';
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
  assignTt99,
  seedTt99,
  STATUTORY_TEMPLATE_NAMES,
  statutoryTemplateName,
} from '../accounting/financial/template.js';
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
  '413': apiErrorResponse(413),
};
const anyData = z.record(z.string(), z.unknown());
const Id = z.object({ id }).strict();
const Compare = z.object({ id, other: id }).strict();

/**
 * What a statement may be asked: the period (ERPNext's `filter_based_on`, fiscal years or dates, `periodicity`, `accumulated_values`),
 * the cost centres, projects and dimensions, and the way to show it. The filters ERPNext has that this application does not
 * (`financeBook`, `includeDefaultBookEntries`, `presentationCurrency`, `groupByDimension`) are accepted and answered in `unsupported`.
 */
const Filters = z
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
    dimension1: ids.optional(),
    dimension2: ids.optional(),
    dimension3: ids.optional(),
    dimension4: ids.optional(),
    dimension5: ids.optional(),
    showZeroValues: z.boolean().optional(),
    selectedView: z.enum(['report', 'growth', 'margin']).optional(),
    showOpeningAndClosingBalance: z.boolean().optional(),
    asAt: day.optional(),
    compareWith: z
      .enum(['none', 'openingOfYear', 'priorYear', 'previousPeriod'])
      .optional(),
    showAccountDetails: z.enum(['summary', 'accountBreakdown']).optional(),
    financeBook: z.unknown().optional(),
    includeDefaultBookEntries: z.unknown().optional(),
    presentationCurrency: z.unknown().optional(),
    groupByDimension: z.unknown().optional(),
  })
  .strict();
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
    manual: z.unknown().optional(),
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

/** `accounting.reports` view, and the action this statement needs. */
async function needs(context: Context, action: string): Promise<void> {
  const authz = authzOf(context);
  for (const wanted of ['view', action]) {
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
 * tree, the report template engine and the three TT99 statements built on it, the saved and locked runs, and the assignment of TT99
 * categories. Every route needs `accounting.reports` `view` and the action of the statement (`viewFinancial`; `viewStatutory` for the TT99
 * statements). Mounting authenticates nothing: each route installs `auth.required()`.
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
    /** The action a template needs: the TT99 set is statutory, any other template is a financial statement. */
    const actionOf = (name: string): string =>
      STATUTORY_TEMPLATE_NAMES.has(name) ? 'viewStatutory' : 'viewFinancial';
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
    // The TT99 set is added the first time it is asked for (and by "Gán nhóm theo TT99"): what exists is never changed.
    let seeded = false;
    const ensureSeeded = async (): Promise<void> => {
      if (seeded) return;
      await connection().transaction((tx) => seedTt99(tx, null));
      seeded = true;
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
      report: 'balanceSheet' | 'profitAndLoss' | 'cashFlow',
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
          description: `${description} A read: the body is the filters. More than the cap of ledger lines (\`FINANCIAL_STATEMENT_GL_ROWS_MAX\`) is 413 \`ACCOUNTING_REPORT_TOO_LARGE\` with \`background: true\` in the metadata: ask \`POST /accounting/financial/runs\` instead. Needs \`accounting.reports\` view and viewFinancial.`,
          operationId: `run${report.charAt(0).toUpperCase()}${report.slice(1)}`,
          responses: { '200': dataResponse(anyData), ...errors },
        }),
        apiValidator('json', Filters),
        async (context) => {
          await needs(context, 'viewFinancial');
          const body = context.req.valid('json');
          const data = await translate(() =>
            runs().compute(report, undefined, filtersOf(body)),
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

    router.post(
      '/accounting/financial/statement',
      auth.required(),
      authz.middleware(),
      describeRoute({
        tags,
        summary: 'Run a report template (R4)',
        description:
          'Runs a financial report template by id or name with the filters. The TT99 templates need viewStatutory, any other viewFinancial. 400 for a template that is not valid (`ACCOUNTING_REPORT_TEMPLATE_*`: a circle in the formulas, a repeated reference code, a source that is not registered), 400 `ACCOUNTING_REPORT_TEMPLATE_DIVIDE_BY_ZERO` naming the row, 404 for a template that does not exist, 413 past the cap on ledger lines.',
        operationId: 'runFinancialStatement',
        responses: { '200': dataResponse(anyData), ...errors },
      }),
      apiValidator('json', StatementBody),
      async (context) => {
        const body = context.req.valid('json');
        if (body.template.startsWith('TT99')) await ensureSeeded();
        const name = await nameOf(body.template);
        await needs(context, actionOf(name));
        const data = await translate(() =>
          runs().compute('financialStatement', name, filtersOf(body.filters)),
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
        summary: 'Run B01-DN, B02-DN or B03-DN (R5, R6, R7)',
        description:
          'The Thông tư 99/2025 statements on the engine: `b01` (financial position), `b02` (results), `b03` (cash flow; `method` indirect, the default, or direct). Needs viewStatutory.',
        operationId: 'runTt99Statement',
        responses: { '200': dataResponse(anyData), ...errors },
      }),
      apiValidator(
        'param',
        z.object({ report: z.enum(['b01', 'b02', 'b03']) }).strict(),
      ),
      apiValidator('json', Tt99Body),
      async (context) => {
        await needs(context, 'viewStatutory');
        const { report } = context.req.valid('param');
        const body = context.req.valid('json');
        const name = statutoryTemplateName(report, body.method ?? 'indirect');
        await ensureSeeded();
        const data = await translate(() =>
          runs().compute('financialStatement', name, filtersOf(body.filters)),
        );
        return context.json({ data });
      },
    );

    router.post(
      '/accounting/financial/tt99Assign',
      auth.required(),
      authz.middleware(),
      describeRoute({
        tags,
        summary: 'Assign the TT99 account categories (Gán nhóm theo TT99)',
        description:
          'Adds the TT99 categories and templates that are missing and fills the report category of the ledger accounts that have none, by account number. An account that has a category keeps it. Needs `accounting.settings` update. Requires an `Idempotency-Key`.',
        operationId: 'assignTt99Categories',
        responses: { '200': dataResponse(anyData), ...errors },
      }),
      async (context) => {
        operationReceipt(context, app.appName, userOf(context));
        if (
          !(await authzOf(context).can({
            resource: { type: 'settings', id: 'accounting.settings' },
            action: 'update',
          }))
        )
          throw new ApiError({
            status: 'PERMISSION_DENIED',
            reason: 'ACTION_DENIED',
            domain: DOMAIN,
            message: 'Needs accounting.settings update.',
          });
        const chart = listChartTemplates().find(
          (entry) => entry.key === 'vn_tt99_2025',
        );
        const assignment: Record<string, string> = {};
        const walk = (
          nodes: readonly import('../accounting/chart.js').ChartNode[],
        ): void => {
          for (const node of nodes) {
            if (node.accountNumber && node.accountCategory)
              assignment[node.accountNumber] = node.accountCategory;
            walk(node.children);
          }
        };
        walk(chart?.tree ?? []);
        const data = await connection().transaction((tx) =>
          assignTt99(tx, userOf(context), assignment),
        );
        return context.json({ data });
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
          'The names registered in the report source register. Needs viewFinancial.',
        operationId: 'listReportSources',
        responses: { '200': dataResponse(z.array(z.string())), ...errors },
      }),
      async (context) => {
        await needs(context, 'viewFinancial');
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
          'The same checks the template catalog makes on save: reference codes, required fields, formulas, circles, account filters and sources. Answers the list of problems (empty when the rows are valid). Needs viewFinancial.',
        operationId: 'validateReportTemplate',
        responses: { '200': dataResponse(anyData), ...errors },
      }),
      apiValidator('json', ValidateBody),
      async (context) => {
        await needs(context, 'viewFinancial');
        const body = context.req.valid('json');
        const problems = validateRows(
          body.rows.map((row) => clean(row)) as never,
          registry(),
        );
        return context.json({ data: { problems } });
      },
    );

    // Runs.
    const runAction = async (
      context: Context,
      run: { report: string; template: string | null },
    ): Promise<void> => {
      const action =
        run.report === 'financialStatement' && run.template
          ? actionOf(await nameOf(run.template).catch(() => run.template!))
          : 'viewFinancial';
      await needs(context, action);
    };
    const knownRun = async (context: Context, runId: string) => {
      const run = await runs().get(runId);
      if (!run)
        throw new ApiError({
          status: 'NOT_FOUND',
          reason: 'ACCOUNTING_REPORT_RUN_NOT_FOUND',
          domain: DOMAIN,
          message: 'The run was not found.',
        });
      await runAction(context, run);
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
          'Queues a run of one of the statements; the answer is the run (status `queued`). A sweep of any process runs it, stores the result and its SHA-256, and the run is `done`. The same `Idempotency-Key` answers the same run. `manual` holds hand entries (a return of part 2). Needs the action of the statement.',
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
          await needs(context, actionOf(template));
        } else await needs(context, 'viewFinancial');
        const runId = `run-${createHash('sha256').update(`${receipt.principal}:${receipt.key}`).digest('hex').slice(0, 40)}`;
        const data = await translate(() =>
          runs().enqueue({
            id: runId,
            report: body.report,
            template,
            filters: filtersOf(body.filters),
            userId,
            manual: body.manual,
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
          'Newest first; `report` narrows by report, `mine` to the runs of the caller, `before` is the id of the last run of the page before. Needs viewFinancial.',
        operationId: 'listReportRuns',
        responses: { '200': dataResponse(z.array(anyData)), ...errors },
      }),
      apiValidator('query', RunList),
      async (context) => {
        await needs(context, 'viewFinancial');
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
          'The run and, when it is done, its result; `verified` says the hash of the stored result is the one recorded. Needs the action of the statement.',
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
      '/accounting/financial/runs/:id/lock',
      auth.required(),
      authz.middleware(),
      describeRoute({
        tags,
        summary: 'Lock a run (chốt)',
        description:
          'Keeps the figures of a finished run: they are read back as they were, whatever the ledger does after. 400 `ACCOUNTING_REPORT_RUN_STATE` for a run that is not done. Needs the action of the statement.',
        operationId: 'lockReportRun',
        responses: { '200': dataResponse(anyData), ...errors },
      }),
      apiValidator('param', Id),
      async (context) => {
        const { id: runId } = context.req.valid('param');
        await knownRun(context, runId);
        const data = await translate(() => runs().setLocked(runId, true));
        return context.json({ data });
      },
    );

    router.post(
      '/accounting/financial/runs/:id/unlock',
      auth.required(),
      authz.middleware(),
      describeRoute({
        tags,
        summary: 'Unlock a run',
        description:
          'Only a person who may update the accounting settings unlocks a run.',
        operationId: 'unlockReportRun',
        responses: { '200': dataResponse(anyData), ...errors },
      }),
      apiValidator('param', Id),
      async (context) => {
        const { id: runId } = context.req.valid('param');
        await knownRun(context, runId);
        if (
          !(await authzOf(context).can({
            resource: { type: 'settings', id: 'accounting.settings' },
            action: 'update',
          }))
        )
          throw new ApiError({
            status: 'PERMISSION_DENIED',
            reason: 'ACTION_DENIED',
            domain: DOMAIN,
            message: 'Needs accounting.settings update.',
          });
        const data = await translate(() => runs().setLocked(runId, false));
        return context.json({ data });
      },
    );

    router.post(
      '/accounting/financial/runs/:id/rerun',
      auth.required(),
      authz.middleware(),
      describeRoute({
        tags,
        summary: 'Run a run again',
        description:
          'Another run with the same parameters; the first is not changed. Requires an `Idempotency-Key`. Needs the action of the statement.',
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
        description:
          '400 `ACCOUNTING_REPORT_RUN_LOCKED` for a locked run. Needs the action of the statement.',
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

    router.get(
      '/accounting/financial/runs/:id/compare/:other',
      auth.required(),
      authz.middleware(),
      describeRoute({
        tags,
        summary: 'Compare two runs',
        description:
          'The lines whose figures differ between two finished runs, by column. Needs the action of the statement.',
        operationId: 'compareReportRuns',
        responses: { '200': dataResponse(anyData), ...errors },
      }),
      apiValidator('param', Compare),
      async (context) => {
        const { id: runId, other } = context.req.valid('param');
        await knownRun(context, runId);
        await knownRun(context, other);
        const data = await translate(() => runs().compare(runId, other));
        return context.json({ data });
      },
    );

    return router;
  });
