import { authenticationToken } from '@nocobase/app-plugin-authentication';
import { excelTranslate } from './excel.js';
import {
  partyReach,
  reachedLines,
  reportParties,
} from '../documents/party-reach.js';
import { documentServiceToken } from '../documents/service.js';
import { callerOf } from './documents.js';
import { approvalServiceToken } from '../approval/service.js';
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

import { readCompany } from '../accounting/company.js';
import { getDatedExchangeRate } from '../accounting/fx.js';
import { todayOf } from '../accounting/invoice-build.js';
import { partySummary } from '../accounting/reports/analysis-b16.js';
import { accountingReportServiceToken } from '../accounting/reports/service.js';
import { ReportError, reportContext } from '../accounting/reports/shared.js';
import { accountingServiceToken } from '../accounting/service.js';
import { readSettings } from '../accounting/settings.js';
import { getTaxTemplate, partyTaxCategory } from '../accounting/tax-rules.js';
import { documentRegistryToken } from '../documents/registry.js';
import { featuresServiceToken } from '../features/service.js';
import { paySources } from '../purchasing/pay.js';
import { SALES_REPORTS } from '../sales/access.js';
import {
  excelServiceToken,
  SALES_REPORT_KEYS,
  type ExcelActor,
} from '../excel/service.js';
import type { ReportExportRequest } from '../accounting/reports/export.js';
import {
  markReplayed,
  operationReceipt,
  RECEIPT_NOTE,
} from '../shared/operation-receipt.js';
import {
  actorOf,
  clean as cleanBody,
  ColumnsBody,
  ExportBody,
  translate,
} from './accounting-reports.js';
import { withoutBooks } from './purchasing.js';
import { salesTaxRows } from '../sales/tax-rows.js';

const tags = ['Sales'];
const DOMAIN = 'sales';
const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/u);
const id = z.string().min(1).max(64);
const errors = {
  '400': apiErrorResponse(400),
  '401': apiErrorResponse(401),
  '403': apiErrorResponse(403),
  '404': apiErrorResponse(404),
};
const anyData = z.record(z.string(), z.unknown());
const flag = z
  .union([z.boolean(), z.enum(['true', 'false'])])
  .transform((value) => value === true || value === 'true');
const list = z
  .union([z.string(), z.array(z.string())])
  .transform((value) =>
    (Array.isArray(value) ? value : [value])
      .flatMap((item) => item.split(','))
      .map((item) => item.trim())
      .filter(Boolean),
  )
  .pipe(z.array(z.string().max(64)).max(200));
const pageNumber = z.coerce.number().int().min(1).max(100_000);
const pageSize = z.coerce.number().int().min(1).max(1000);

const RateQuery = z
  .object({
    from: z.string().min(1).max(16),
    to: z.string().min(1).max(16),
    date: day.optional(),
  })
  .strict();
const TaxQuery = z
  .object({
    party: id,
    postingDate: day.optional(),
    taxCategory: z.string().max(64).optional(),
  })
  .strict();
/** The ageing filters that are not the books' (no account, cost centre, project, dimension or finance book). */
const AgingQuery = z
  .object({
    accountType: z.literal('receivable').optional(),
    mode: z.enum(['detail', 'summary']).optional(),
    reportDate: day,
    ageingBasedOn: z.enum(['dueDate', 'postingDate']).optional(),
    ageAsOn: z.enum(['reportDate', 'today']).optional(),
    ranges: list
      .transform((values) => values.map(Number))
      .pipe(z.array(z.number().int().min(1).max(100_000)).max(10))
      .optional(),
    parties: list.optional(),
    customerGroup: id.optional(),
    territory: id.optional(),
    paymentTermsTemplate: id.optional(),
    page: pageNumber.optional(),
    slice: z
      .string()
      .regex(/^(notDue|\d{1,2})$/u)
      .transform((value): 'notDue' | number =>
        value === 'notDue' ? value : Number(value),
      )
      .optional(),
    groupBy: z.enum(['party']).optional(),
    limit: pageSize.optional(),
    showFuturePayments: flag.optional(),
    inPartyCurrency: flag.optional(),
  })
  .strict();
const LedgerQuery = z
  .object({
    partyType: z.literal('customer').optional(),
    from: day,
    to: day,
    parties: list.optional(),
    voucher: id.optional(),
    showCancelled: flag.optional(),
    showOpeningEntries: flag.optional(),
    // What the shared ledger screen always sends; the sales ledger has no reversals, closing entries or sort of its own.
    showReversals: flag.optional(),
    excludeClosing: flag.optional(),
    sortBy: z.string().max(40).optional(),
    sortDir: z.enum(['asc', 'desc']).optional(),
    cursor: z.string().max(2000).optional(),
    page: pageNumber.optional(),
    limit: pageSize.optional(),
  })
  .strict();
const SummaryBody = z
  .object({
    partyType: z.literal('customer').default('customer'),
    parties: z.array(id).max(200).optional(),
    from: day,
    to: day,
    hideZero: z.boolean().optional(),
    page: z.number().int().min(1).optional(),
    limit: z.number().int().min(1).max(500).optional(),
  })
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
const OPTION_KINDS = [
  'customer',
  'customerGroup',
  'territory',
  'paymentTermsTemplate',
] as const;

const clean = <T extends Record<string, unknown>>(value: T): T =>
  Object.fromEntries(
    Object.entries(value).filter(([, item]) => item !== undefined),
  ) as T;

const authzOf = (context: Context) =>
  (context.var as unknown as { authz: AuthorizationContext }).authz;

/**
 * What Bán hàng needs of Kế toán's screens, under `/api/sales/…` so it stays open when Kế toán is switched off
 * (docs/design/ban-hang-tron-ven.md, "Đã hẹn với chủ"): the same twin of each `/api/accounting/…` route that Mua hàng has under
 * `/api/purchasing/…` (`server/routes/purchasing.ts`), for a customer only, behind `sales.reports`, and without an account or
 * cost centre in the answer while the books are off. The advances of a sales invoice are in `payments.ts`. Mounting
 * authenticates nothing: each route installs `auth.required()` and its own check.
 */
/** A receivable report of Bán hàng reads customers and receivables only, whatever the body names (set before the body is checked). */
const forCustomers = (body: unknown): unknown => {
  if (!body || typeof body !== 'object') return body;
  const { report, filters } = body as {
    report?: unknown;
    filters?: unknown;
  };
  if (
    typeof report !== 'string' ||
    !(SALES_REPORT_KEYS as readonly string[]).includes(report) ||
    !filters ||
    typeof filters !== 'object'
  )
    return body;
  return {
    ...body,
    filters: {
      ...filters,
      ...(report === 'agingDetail' || report === 'agingSummary'
        ? { accountType: 'receivable' }
        : { partyType: 'customer' }),
    },
  };
};
const SalesExportBody = z.preprocess(forCustomers, ExportBody);
const SalesColumnsBody = z.preprocess(forCustomers, ColumnsBody);

export const salesRoutes: AppApiRouteContribution<Application> =
  defineApiRoutes((app) => {
    const router = new Hono();
    const auth = app.container.resolve(authenticationToken);
    const authz = app.container.resolve(authorizationToken);
    const connection = (): DatabaseConnection =>
      app.container.resolve(databaseManagerToken).connection();
    const booksOff = async () =>
      (await app.container.resolve(featuresServiceToken).closed()).has(
        'accounting',
      );
    const answer = async <T>(data: T): Promise<T> =>
      (await booksOff()) ? withoutBooks(data) : data;
    const reports = () => app.container.resolve(accountingReportServiceToken);

    /** Whose debts the person reads: the report is run for those customers and lists their documents in scope. */
    const reachOf = (context: Context) =>
      partyReach(
        connection(),
        app.container.resolve(documentServiceToken),
        callerOf(context),
        'customer',
      );

    const need = async (context: Context): Promise<void> => {
      if (
        !(await authzOf(context).can({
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

    async function report<T>(work: () => Promise<T>): Promise<T> {
      try {
        return await work();
      } catch (caught) {
        if (caught instanceof ReportError)
          throw new ApiError({
            status: caught.status === 404 ? 'NOT_FOUND' : 'INVALID_ARGUMENT',
            reason: caught.reason,
            domain: DOMAIN,
            message: caught.message,
          });
        throw caught;
      }
    }

    router.get(
      '/sales/formSettings',
      auth.required(),
      authz.middleware(),
      describeRoute({
        tags,
        summary: 'What the sales forms read of the settings and the company',
        description:
          'The rounding method, the two discount switches, whether a stale exchange rate is allowed, the company currency and, while Kế toán is on, its default receivable account, and whether a new sales invoice is submitted or confirmed. Needs a signed-in person.',
        operationId: 'getSalesFormSettings',
        responses: { '200': dataResponse(anyData), ...errors },
      }),
      async (context) => {
        const tx = connection();
        const settings = await readSettings(tx);
        const company = await readCompany(tx);
        const off = await booksOff();
        const submitLabel = await app.container
          .resolve(approvalServiceToken)
          .submitLabel('salesInvoice');
        return context.json({
          data: {
            submitLabel,
            settings: {
              roundingMethod: settings.roundingMethod,
              allowStale: settings.allowStale,
              enableDiscountsAndMargin: settings.enableDiscountsAndMargin,
              addTaxesFromItemTaxTemplate: settings.addTaxesFromItemTaxTemplate,
              enableDiscountAccounting:
                !off && settings.enableDiscountAccounting,
              previewMode: settings.previewMode,
              unlinkPaymentOnCancellationOfInvoice:
                settings.unlinkPaymentOnCancellationOfInvoice,
            },
            company: {
              defaultCurrency: company.defaultCurrency,
              defaultWarehouse: company.defaultWarehouse,
              // Bán hàng dot 6: a company on the direct method states tax plainly, so a new invoice asks each row for its tax-industry group.
              vatMethod: company.vatMethod,
              ...(off
                ? {}
                : {
                    defaultReceivableAccount: company.defaultReceivableAccount,
                  }),
            },
          },
        });
      },
    );

    router.get(
      '/sales/taxRows',
      auth.required(),
      authz.middleware(),
      describeRoute({
        tags,
        summary: 'Tax rows the quotation form works its totals out with',
        description:
          'The rows of the sales tax template `template` and of the item tax templates `itemTemplates` (comma-separated, at most 100). Accounts are opaque marks, equal for equal accounts. Needs view on the quotation or the sales order.',
        operationId: 'getSalesTaxRows',
        responses: {
          '200': dataResponse(z.record(z.string(), z.unknown())),
          ...errors,
        },
      }),
      apiValidator(
        'query',
        z.object({
          template: z.string().max(100).optional(),
          itemTemplates: z.string().max(6500).optional(),
        }),
      ),
      async (context) => {
        // The short quotation and the short order read these rows.
        let allowed = false;
        for (const key of ['quotation', 'salesOrder']) {
          const registered = app.container
            .resolve(documentRegistryToken)
            .get(key);
          const decision = registered
            ? await authzOf(context).authorize({
                resource: { type: 'composite', id: registered.compositeId },
                action: 'view',
              })
            : undefined;
          allowed ||= Boolean(decision && decision.effect !== 'deny');
        }
        if (!allowed)
          throw new ApiError({
            status: 'PERMISSION_DENIED',
            reason: 'ACTION_DENIED',
            domain: DOMAIN,
            message: 'You may not view quotations or sales orders.',
          });
        const query = context.req.valid('query');
        const data = await salesTaxRows(
          connection(),
          query.template,
          (query.itemTemplates ?? '').split(',').filter(Boolean).slice(0, 100),
        );
        return context.json({ data });
      },
    );

    router.get(
      '/sales/exchangeRate',
      auth.required(),
      authz.middleware(),
      describeRoute({
        tags,
        summary: 'The selling exchange rate of a day',
        description:
          'As `GET /api/accounting/exchangeRate` with the selling side: the rate of the pair on `date` (today when left out), 0 when none is found. `rateDate` is the day of the rate used (null with no rate). Needs a signed-in person.',
        operationId: 'getSalesExchangeRate',
        responses: {
          '200': dataResponse(
            z.object({ rate: z.number(), rateDate: z.string().nullable() }),
          ),
          ...errors,
        },
      }),
      apiValidator('query', RateQuery),
      async (context) => {
        const query = context.req.valid('query');
        const found = await getDatedExchangeRate(
          connection(),
          query.from,
          query.to,
          query.date ?? todayOf(),
          'forSelling',
        );
        return context.json({ data: found });
      },
    );

    router.get(
      '/sales/taxTemplate',
      auth.required(),
      authz.middleware(),
      describeRoute({
        tags,
        summary: 'The sales tax template a tax rule picks for a customer',
        description:
          'As `GET /api/accounting/taxTemplate` for a customer. Needs view on the sales invoice.',
        operationId: 'getSalesTaxTemplate',
        responses: {
          '200': dataResponse(
            z.object({
              taxesAndCharges: z.string().nullable(),
              taxCategory: z.string().nullable(),
              rule: z.string().nullable(),
              keysMatched: z.number(),
            }),
          ),
          ...errors,
        },
      }),
      apiValidator('query', TaxQuery),
      async (context) => {
        const registered = app.container
          .resolve(documentRegistryToken)
          .get('salesInvoice');
        const decision = registered
          ? await authzOf(context).authorize({
              resource: { type: 'composite', id: registered.compositeId },
              action: 'view',
            })
          : undefined;
        if (!decision || decision.effect === 'deny')
          throw new ApiError({
            status: 'PERMISSION_DENIED',
            reason: 'ACTION_DENIED',
            domain: DOMAIN,
            message: 'You may not view salesInvoice.',
          });
        const query = context.req.valid('query');
        const party = await partyTaxCategory(
          connection(),
          'sales',
          query.party,
        );
        if (!party.found)
          throw new ApiError({
            status: 'INVALID_ARGUMENT',
            reason: 'ACCOUNTING_TAX_PARTY_NOT_FOUND',
            domain: DOMAIN,
            message: 'The customer does not exist.',
            fieldViolations: [
              { field: 'party', description: 'No such customer.' },
            ],
          });
        const taxCategory =
          query.taxCategory === undefined
            ? party.taxCategory
            : query.taxCategory || null;
        const choice = await getTaxTemplate(connection(), {
          type: 'sales',
          party: query.party,
          partyGroup: party.group,
          taxCategory,
          postingDate: query.postingDate ?? null,
        });
        return context.json({
          data: {
            taxesAndCharges: choice.template,
            taxCategory,
            rule: choice.rule,
            keysMatched: choice.keysMatched,
          },
        });
      },
    );

    router.get(
      '/sales/paymentSources',
      auth.required(),
      authz.middleware(),
      describeRoute({
        tags,
        summary: 'Where money from a customer can go',
        description:
          'Cash and the company’s bank accounts by name, for a receipt that names no ledger account. Needs view on the payment entry.',
        operationId: 'listSalesPaymentSources',
        responses: { '200': dataResponse(z.array(anyData)), ...errors },
      }),
      async (context) => {
        const registered = app.container
          .resolve(documentRegistryToken)
          .get('paymentEntry');
        const decision = registered
          ? await authzOf(context).authorize({
              resource: { type: 'composite', id: registered.compositeId },
              action: 'view',
            })
          : undefined;
        if (!decision || decision.effect === 'deny')
          throw new ApiError({
            status: 'PERMISSION_DENIED',
            reason: 'ACTION_DENIED',
            domain: DOMAIN,
            message: 'You may not view paymentEntry.',
          });
        const tx = connection();
        return context.json({
          data: await paySources(tx, (await readCompany(tx)).defaultCurrency),
        });
      },
    );

    router.get(
      '/sales/reports/aging',
      auth.required(),
      authz.middleware(),
      describeRoute({
        tags,
        summary: 'Customer debt by age',
        description:
          'The receivable side of the accounting aging report (`mode` detail or summary). Needs `sales.reports` view.',
        operationId: 'getSalesAging',
        responses: { '200': dataResponse(anyData), ...errors },
      }),
      apiValidator('query', AgingQuery),
      async (context) => {
        await need(context);
        const { mode, page, slice, groupBy, limit, ...query } =
          context.req.valid('query');
        const reach = await reachOf(context);
        const parties = reportParties(reach, query.parties);
        const filters = clean({
          ...query,
          parties: parties ? [...parties] : undefined,
          accountType: 'receivable' as const,
        });
        const paging = clean({ page, slice, groupBy, limit });
        const data = await report<unknown>(() =>
          mode === 'summary'
            ? reports().agingSummary(filters, paging)
            : reports().agingDetail(filters, paging),
        );
        return context.json({
          data: await answer(
            mode === 'summary' ? data : reachedLines(reach, data),
          ),
        });
      },
    );

    router.get(
      '/sales/reports/partyLedger',
      auth.required(),
      authz.middleware(),
      describeRoute({
        tags,
        summary: 'The ledger of each customer',
        description:
          'The customer side of the accounting party ledger, grouped by customer. Needs `sales.reports` view.',
        operationId: 'getSalesPartyLedger',
        responses: { '200': dataResponse(anyData), ...errors },
      }),
      apiValidator('query', LedgerQuery),
      async (context) => {
        await need(context);
        const {
          cursor,
          page,
          limit,
          sortBy: _sortBy,
          sortDir: _sortDir,
          ...query
        } = context.req.valid('query');
        const reach = await reachOf(context);
        const parties = reportParties(reach, query.parties);
        const data = await report(() =>
          reports().partyLedger(
            clean({
              ...query,
              parties: parties ? [...parties] : undefined,
              partyType: 'customer' as const,
            }),
            { cursor, page, limit },
          ),
        );
        return context.json({
          data: await answer(reachedLines(reach, data)),
        });
      },
    );

    router.post(
      '/sales/reports/partySummary',
      auth.required(),
      authz.middleware(),
      describeRoute({
        tags,
        summary: 'Summary of the customers',
        description:
          'A row for each customer with the opening, debit, credit and closing balance and the invoiced, paid and returned amounts (`partySummary` of Kế toán, customers only). Needs `sales.reports` view.',
        operationId: 'runSalesPartySummary',
        responses: { '200': dataResponse(anyData), ...errors },
      }),
      apiValidator('json', SummaryBody),
      async (context) => {
        await need(context);
        const body = context.req.valid('json');
        const parties = reportParties(await reachOf(context), body.parties);
        const data = await report(async () =>
          partySummary(
            await reportContext(connection()),
            clean({
              ...body,
              parties: parties ? [...parties] : undefined,
            }) as never,
          ),
        );
        return context.json({ data: await answer(data) });
      },
    );

    router.get(
      '/sales/options/:kind',
      auth.required(),
      authz.middleware(),
      describeRoute({
        tags,
        summary:
          'Customers, customer groups, territories or payment terms for the report filters',
        description:
          'The shape of `GET /api/accounting/options/:kind`, for the four kinds a receivable report filters by. Needs `sales.reports` view.',
        operationId: 'listSalesOptions',
        responses: { '200': dataResponse(z.array(anyData)), ...errors },
      }),
      apiValidator('param', z.object({ kind: z.enum(OPTION_KINDS) }).strict()),
      apiValidator('query', OptionsQuery),
      async (context) => {
        await need(context);
        const { kind } = context.req.valid('param');
        const { search, ids } = context.req.valid('query');
        return context.json({
          data: await app.container
            .resolve(accountingServiceToken)
            .options(kind, { search, ids }),
        });
      },
    );

    const salesReport = (report: string): void => {
      if (!(SALES_REPORT_KEYS as readonly string[]).includes(report))
        throw new ApiError({
          status: 'INVALID_ARGUMENT',
          reason: 'REPORT_NOT_OF_SALES',
          domain: DOMAIN,
          message: 'This report is not one of Bán hàng.',
        });
    };

    router.post(
      '/sales/reports/export',
      auth.required(),
      authz.middleware(),
      describeRoute({
        tags,
        summary: 'Export a receivable report to Excel, CSV or PDF',
        description:
          'The shape of `POST /api/accounting/reports/export` for `aging`, `partyLedger` and `partySummary`, narrowed to customers. Queues the file and answers 202 with the Excel task; poll `GET /api/excel/tasks/:id`. Needs `sales.reports` view, read again when the task runs.' +
          RECEIPT_NOTE,
        operationId: 'startSalesReportExport',
        responses: { '202': dataResponse(anyData), ...errors },
      }),
      apiValidator('json', SalesExportBody),
      async (context) => {
        await need(context);
        const input = context.req.valid('json');
        salesReport(input.report);
        const actor: ExcelActor = actorOf(context);
        const receipt = operationReceipt(context, app.appName, actor.userId);
        const body = cleanBody(input) as unknown as ReportExportRequest;
        // The file holds what the screen shows: the customers in reach. A list of vouchers cannot be cut to the view
        // scope in the file, so only a person who reads every voucher takes it out.
        const reach = await reachOf(context);
        if (
          reach.vouchers !== true &&
          (body.report === 'agingDetail' || body.report === 'partyLedger')
        )
          throw new ApiError({
            status: 'PERMISSION_DENIED',
            reason: 'ACTION_DENIED',
            domain: DOMAIN,
            message: 'You may not export the vouchers of every customer.',
          });
        const filters = body.filters as { parties?: readonly string[] };
        const parties = reportParties(reach, filters.parties);
        const task = await excelTranslate(() =>
          app.container.resolve(excelServiceToken).startSalesReportExport(
            actor,
            {
              ...body,
              filters: parties
                ? { ...body.filters, parties: [...parties] }
                : body.filters,
            },
            receipt,
          ),
        );
        markReplayed(context, receipt);
        return context.json({ data: task }, 202);
      },
    );

    router.post(
      '/sales/reports/columns',
      auth.required(),
      authz.middleware(),
      describeRoute({
        tags,
        summary:
          'The columns of a receivable report as a file or a print shows them',
        description:
          'The shape of `POST /api/accounting/reports/columns` for the three receivable reports, for "Pick columns" of the print view. Needs `sales.reports` view.',
        operationId: 'getSalesReportColumns',
        responses: { '200': dataResponse(anyData), ...errors },
      }),
      apiValidator('json', SalesColumnsBody),
      async (context) => {
        await need(context);
        const input = context.req.valid('json');
        salesReport(input.report);
        const data = await translate(() =>
          app.container.resolve(excelServiceToken).reportColumns(
            actorOf(context),
            {
              ...cleanBody(input),
              format: 'pdf',
            } as unknown as ReportExportRequest,
            SALES_REPORTS.id,
          ),
        );
        return context.json({ data });
      },
    );

    return router;
  });
