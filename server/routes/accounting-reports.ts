import { authenticationToken } from '@nocobase/app-plugin-authentication';
import {
  RATE_GROUPS,
  type RateGroup,
} from '../accounting/reports/tax-statement.js';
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
import { Hono, type Context } from 'hono';
import { z } from 'zod';

import { withDimensionFilters } from '../accounting/reports/dimension-filter.js';

import { REPORT_ACCESS, ReportError } from '../accounting/reports/shared.js';
import {
  REPORT_KEYS,
  type ReportExportRequest,
  type ReportKey,
} from '../accounting/reports/export.js';
import {
  StatementFilters,
  StatementFiltersBase,
} from './accounting-financial.js';
import {
  BalanceBody as VoucherBalanceBody,
  DayBookBody,
  DimensionBody,
  InvalidBody,
  PartyBody as PartySummaryBody,
  ProfitBody,
  RatioBody,
  VatBody,
} from './accounting-reports-b16.js';
import {
  BalancesBody as AssetBalancesBody,
  LedgerBody as AssetLedgerBody,
  RegisterBody as AssetRegisterBody,
} from './accounting-reports-assets.js';
import type {
  LedgerSort,
  LedgerSortKey,
} from '../accounting/reports/general-ledger.js';
import { buyingJournal } from '../accounting/reports/buying-journal.js';
import { accountingReportServiceToken } from '../accounting/reports/service.js';
import {
  excelServiceToken,
  ExcelError,
  type ExcelActor,
} from '../excel/service.js';
import {
  markReplayed,
  operationReceipt,
  RECEIPT_NOTE,
} from '../shared/operation-receipt.js';

const tags = ['Accounting reports'];
const DOMAIN = 'accounting';
const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/u);
const flag = z
  .union([z.boolean(), z.enum(['true', 'false'])])
  .transform((value) => value === true || value === 'true');
/** A list as `a,b` or as a repeated parameter. */
const list = z
  .union([z.string(), z.array(z.string())])
  .transform((value) =>
    (Array.isArray(value) ? value : value.split(','))
      .flatMap((item) => item.split(','))
      .map((item) => item.trim())
      .filter(Boolean),
  )
  .pipe(z.array(z.string().max(64)).max(200));
const numbers = z
  .union([z.string(), z.array(z.string())])
  .transform((value) =>
    (Array.isArray(value) ? value : [value])
      .flatMap((item) => item.split(','))
      .map((item) => item.trim())
      .filter(Boolean)
      .map(Number),
  )
  .pipe(z.array(z.number().int().min(1).max(100_000)).max(10));
const id = z.string().min(1).max(64);
const cursor = z.string().max(2000);
const limit = z.coerce.number().int().min(1).max(1000);
const offset = z.coerce.number().int().min(0).max(1_000_000);
const pageNumber = z.coerce.number().int().min(1).max(100_000);
const AgeSlice = z
  .string()
  .regex(/^(notDue|\d{1,2})$/)
  .transform((value): 'notDue' | number =>
    value === 'notDue' ? value : Number(value),
  );
const locale = z.enum(['vi-VN', 'en-US', 'zh-CN']).optional();

const GroupBy = z.enum(['none', 'account', 'party', 'voucher']);
const AgeBasis = z.enum(['dueDate', 'postingDate', 'supplierInvoiceDate']);

const sortFields = {
  sortBy: z
    .enum([
      'date',
      'voucher',
      'remarks',
      'account',
      'party',
      'against',
      'due',
      'debit',
      'credit',
    ])
    .optional(),
  sortDir: z.enum(['asc', 'desc']).optional(),
};
const sortOf = (input: {
  sortBy?: LedgerSortKey | undefined;
  sortDir?: 'asc' | 'desc' | undefined;
}): LedgerSort | undefined =>
  input.sortBy ? { by: input.sortBy, dir: input.sortDir ?? 'asc' } : undefined;

const LedgerQuery = withDimensionFilters(
  z
    .object({
      financeBook: id.optional(),
      includeDefaultBookEntries: flag.optional(),
      from: day,
      to: day,
      accounts: list.optional(),
      partyType: z.enum(['customer', 'supplier']).optional(),
      parties: list.optional(),
      voucher: id.optional(),
      againstVoucher: id.optional(),
      costCenters: list.optional(),
      projects: list.optional(),
      groupBy: GroupBy.optional(),
      showCancelled: flag.optional(),
      showOpeningEntries: flag.optional(),
      showReversals: flag.optional(),
      excludeClosing: flag.optional(),
      includeDimensions: flag.optional(),
      cursor: cursor.optional(),
      page: pageNumber.optional(),
      limit: limit.optional(),
      ...sortFields,
    })
    .strict(),
);

const PartyLedgerQuery = withDimensionFilters(
  z
    .object({
      financeBook: id.optional(),
      includeDefaultBookEntries: flag.optional(),
      partyType: z.enum(['customer', 'supplier']),
      from: day,
      to: day,
      parties: list.optional(),
      accounts: list.optional(),
      costCenters: list.optional(),
      projects: list.optional(),
      voucher: id.optional(),
      showCancelled: flag.optional(),
      showOpeningEntries: flag.optional(),
      cursor: cursor.optional(),
      page: pageNumber.optional(),
      limit: limit.optional(),
      ...sortFields,
    })
    .strict(),
);

const TrialBalanceQuery = withDimensionFilters(
  z
    .object({
      financeBook: id.optional(),
      includeDefaultBookEntries: flag.optional(),
      fiscalYear: id.optional(),
      from: day.optional(),
      to: day.optional(),
      costCenters: list.optional(),
      projects: list.optional(),
      showZeroValues: flag.optional(),
      showNetValues: flag.optional(),
      showGroupAccounts: flag.optional(),
      showOpeningEntries: flag.optional(),
      showUnclosedProfitLoss: flag.optional(),
      withPeriodClosingEntryForOpening: flag.optional(),
      withPeriodClosingEntryForCurrentPeriod: flag.optional(),
    })
    .strict(),
);

const AgingQuery = withDimensionFilters(
  z
    .object({
      financeBook: id.optional(),
      includeDefaultBookEntries: flag.optional(),
      accountType: z.enum(['receivable', 'payable']),
      mode: z.enum(['detail', 'summary']).optional(),
      reportDate: day,
      ageingBasedOn: AgeBasis.optional(),
      ageAsOn: z.enum(['reportDate', 'today']).optional(),
      ranges: numbers.optional(),
      parties: list.optional(),
      partyAccount: id.optional(),
      costCenters: list.optional(),
      projects: list.optional(),
      customerGroup: id.optional(),
      territory: id.optional(),
      supplierGroup: id.optional(),
      paymentTermsTemplate: id.optional(),
      page: pageNumber.optional(),
      slice: AgeSlice.optional(),
      groupBy: z.enum(['party']).optional(),
      limit: limit.optional(),
      ignoreAccounts: flag.optional(),
      showFuturePayments: flag.optional(),
      forRevaluationJournals: flag.optional(),
      inPartyCurrency: flag.optional(),
    })
    .strict(),
);

const TaxQuery = withDimensionFilters(
  z
    .object({
      kind: z.enum(['sales', 'purchase']),
      from: day,
      to: day,
      parties: list.optional(),
      costCenters: list.optional(),
      projects: list.optional(),
      // The rate groups to list (the 01/GTGT drills into the ones of an indicator); empty or absent lists every group.
      groups: list
        .refine((items) =>
          items.every((item) =>
            (RATE_GROUPS as readonly string[]).includes(item),
          ),
        )
        .transform((items) => items as RateGroup[])
        .optional(),
      // Purchase only: the lines whose tax may be deducted (the 01/GTGT opens [25] with it).
      deductibleOnly: flag.optional(),
      page: pageNumber.optional(),
      limit: limit.optional(),
    })
    .strict(),
);

const CheckQuery = z
  .object({
    from: day.optional(),
    to: day.optional(),
    partyType: z.enum(['customer', 'supplier']).optional(),
    parties: list.optional(),
    accounts: list.optional(),
    voucher: id.optional(),
    offset: offset.optional(),
    limit: limit.optional(),
  })
  .strict();

// What the export carries is the same filters as the screen's, in a body.
const arr = z.array(z.string().max(64)).max(200);
const LedgerBody = withDimensionFilters(
  z
    .object({
      from: day,
      to: day,
      accounts: arr.optional(),
      partyType: z.string().max(32).optional(),
      parties: arr.optional(),
      voucher: id.optional(),
      againstVoucher: id.optional(),
      costCenters: arr.optional(),
      projects: arr.optional(),
      groupBy: GroupBy.optional(),
      showCancelled: z.boolean().optional(),
      showOpeningEntries: z.boolean().optional(),
      showReversals: z.boolean().optional(),
      excludeClosing: z.boolean().optional(),
      includeDimensions: z.boolean().optional(),
    })
    .strict(),
);
const FxBookBody = z
  .object({
    from: day,
    to: day,
    account: id.optional(),
    partyType: z.enum(['customer', 'supplier']).optional(),
    party: id.optional(),
    currency: z.string().max(8).optional(),
  })
  .strict();
const FxBookQuery = FxBookBody.extend({
  kind: z.enum(['party', 'payment']),
  page: pageNumber.optional(),
});
const AgingBody = withDimensionFilters(
  z
    .object({
      accountType: z.enum(['receivable', 'payable']),
      reportDate: day,
      ageingBasedOn: AgeBasis.optional(),
      ageAsOn: z.enum(['reportDate', 'today']).optional(),
      ranges: z.array(z.number().int().min(0).max(100_000)).max(10).optional(),
      parties: arr.optional(),
      partyAccount: id.optional(),
      costCenters: arr.optional(),
      projects: arr.optional(),
      customerGroup: id.optional(),
      territory: id.optional(),
      supplierGroup: id.optional(),
      paymentTermsTemplate: id.optional(),
      slice: AgeSlice.optional(),
      financeBook: id.optional(),
      includeDefaultBookEntries: flag.optional(),
      ignoreAccounts: flag.optional(),
      showFuturePayments: flag.optional(),
      forRevaluationJournals: flag.optional(),
      inPartyCurrency: flag.optional(),
    })
    .strict(),
);
const PartyBody = withDimensionFilters(
  z
    .object({
      partyType: z.enum(['customer', 'supplier']),
      from: day,
      to: day,
      parties: arr.optional(),
      accounts: arr.optional(),
      costCenters: arr.optional(),
      projects: arr.optional(),
      voucher: id.optional(),
      showCancelled: z.boolean().optional(),
      showOpeningEntries: z.boolean().optional(),
    })
    .strict(),
);
const TrialBody = withDimensionFilters(
  z
    .object({
      fiscalYear: id.optional(),
      from: day.optional(),
      to: day.optional(),
      costCenters: arr.optional(),
      projects: arr.optional(),
      showZeroValues: z.boolean().optional(),
      showNetValues: z.boolean().optional(),
      showGroupAccounts: z.boolean().optional(),
      showOpeningEntries: z.boolean().optional(),
      showUnclosedProfitLoss: z.boolean().optional(),
      withPeriodClosingEntryForOpening: z.boolean().optional(),
      withPeriodClosingEntryForCurrentPeriod: z.boolean().optional(),
    })
    .strict(),
);
const TaxBody = withDimensionFilters(
  z
    .object({
      kind: z.enum(['sales', 'purchase']),
      from: day,
      to: day,
      parties: arr.optional(),
      costCenters: arr.optional(),
      projects: arr.optional(),
      showCancelled: z.boolean().optional(),
    })
    .strict(),
);
const CheckBody = z
  .object({
    from: day.optional(),
    to: day.optional(),
    partyType: z.string().max(32).optional(),
    parties: arr.optional(),
    accounts: arr.optional(),
    voucher: id.optional(),
  })
  .strict();

const BudgetBody = z
  .object({
    fromFiscalYear: id,
    toFiscalYear: id,
    period: z.enum(['monthly', 'quarterly', 'halfYearly', 'yearly']),
    budgetAgainst: z.string().min(1).max(64),
    values: arr.optional(),
    cumulative: z.boolean().optional(),
  })
  .strict();
const BankBody = z.object({ account: id, reportDate: day }).strict();

/** A Thuyết minh (B09) is one saved note: the export names it. */
const NoteFilters = z.object({ noteId: z.string().min(1).max(64) }).strict();

/**
 * Each report's filters, as its own screen sends them (the schemas of the read routes). The statements on the account
 * tree and on the templates share `StatementFilters`, and the page sends what its toolbar holds; a filter the report does
 * not know is a 400 here, before anything is queued.
 */
const FILTER_SCHEMAS: Readonly<
  Record<ReportKey, z.ZodType<Record<string, unknown>>>
> = {
  generalLedger: LedgerBody,
  partyLedger: PartyBody,
  trialBalance: TrialBody,
  agingDetail: AgingBody,
  agingSummary: AgingBody,
  taxStatement: TaxBody,
  ledgerCheck: CheckBody,
  balanceSheet: StatementFilters,
  profitAndLoss: StatementFilters,
  cashFlow: StatementFilters,
  tt99b01: StatementFilters,
  tt99b02: StatementFilters,
  tt99b03: StatementFilters,
  tt99b01klt: StatementFilters,
  tt99b02klt: StatementFilters,
  tt99b03klt: StatementFilters,
  tt99b01a: StatementFilters,
  tt99b02a: StatementFilters,
  tt99b03a: StatementFilters,
  tt99b01b: StatementFilters,
  tt99b02b: StatementFilters,
  tt99b03b: StatementFilters,
  tt133b01a: StatementFilters,
  tt133b01b: StatementFilters,
  tt133b01klt: StatementFilters,
  tt133b01sn: StatementFilters,
  tt133b02: StatementFilters,
  tt133b02sn: StatementFilters,
  tt133b03: StatementFilters,
  tt133b09dnn: NoteFilters,
  tt133b09dnnklt: NoteFilters,
  tt133b09dnsn: NoteFilters,
  tt99b09dn: NoteFilters,
  tt99b09dnklt: NoteFilters,
  tt99b09a: NoteFilters,
  grossNet: StatementFilters,
  // ERPNext's `report_template` on a statement: any template of the engine, by id or name, with the statement's filters.
  financialStatement: withDimensionFilters(
    StatementFiltersBase.extend({ template: z.string().min(1).max(255) }),
  ),
  dayBook: DayBookBody,
  voucherBalance: VoucherBalanceBody,
  invalidEntries: InvalidBody,
  partySummary: PartySummaryBody,
  profitability: ProfitBody,
  dimensionBalance: DimensionBody,
  ratios: RatioBody,
  vatReturn: VatBody,
  budgetVariance: BudgetBody,
  bankReconciliation: BankBody,
  assetRegister: AssetRegisterBody,
  assetDepreciationLedger: AssetLedgerBody,
  assetBalances: AssetBalancesBody,
  foreignPartyBook: FxBookBody,
  foreignPaymentBook: FxBookBody,
};

const word = z.string().min(1).max(200);
const exportShape = z
  .object({
    report: z.enum(REPORT_KEYS),
    filters: z.record(z.string(), z.unknown()),
    format: z.enum(['xlsx', 'csv', 'pdf']).default('xlsx'),
    includeFilters: z.boolean().optional(),
    includeIndentation: z.boolean().optional(),
    includeHiddenColumns: z.boolean().optional(),
    appliedFilters: z
      .array(z.object({ label: word, value: z.string().max(2000) }).strict())
      .max(60)
      .optional(),
    csv: z
      .object({
        delimiter: z.string().length(1),
        quoting: z.union([
          z.literal(0),
          z.literal(1),
          z.literal(2),
          z.literal(3),
        ]),
        decimalSep: z.string().min(1).max(1),
      })
      .strict()
      .optional(),
    orientation: z.enum(['portrait', 'landscape']).optional(),
    pick: z.array(z.string().max(80)).max(80).optional(),
    labels: z.record(z.string().max(200), z.string().max(300)).optional(),
    method: z.enum(['indirect', 'direct']).optional(),
    locale,
  })
  .strict();
const checkFilters = (
  body: { report: ReportKey; filters: Record<string, unknown> },
  ctx: z.RefinementCtx,
): void => {
  const parsed = FILTER_SCHEMAS[body.report].safeParse(body.filters);
  if (!parsed.success)
    for (const issue of parsed.error.issues)
      ctx.addIssue({
        code: 'custom',
        path: ['filters', ...issue.path],
        message: issue.message,
      });
};
export const ExportBody = exportShape.superRefine(checkFilters);

/** The first problem of a report's saved filters, as the export route would refuse them; null when valid (Auto Email Report `validate`). */
export function reportFilterProblem(
  report: ReportKey,
  filters: Record<string, unknown>,
): string | null {
  const parsed = FILTER_SCHEMAS[report].safeParse(filters);
  if (parsed.success) return null;
  const issue = parsed.error.issues[0];
  return `${issue.path.join('.') || 'filters'}: ${issue.message}`;
}
export const ColumnsBody = z
  .object({
    report: z.enum(REPORT_KEYS),
    filters: z.record(z.string(), z.unknown()),
    method: z.enum(['indirect', 'direct']).optional(),
    labels: z.record(z.string().max(200), z.string().max(300)).optional(),
    locale,
  })
  .strict()
  .superRefine(checkFilters);

const errors = {
  '400': apiErrorResponse(400),
  '401': apiErrorResponse(401),
  '403': apiErrorResponse(403),
  '404': apiErrorResponse(404),
  '500': apiErrorResponse(500),
};
const anyData = z.record(z.string(), z.unknown());

const authzOf = (context: Context) =>
  (context.var as unknown as { authz: AuthorizationContext }).authz;

/** Without the keys a filter leaves unset (`exactOptionalPropertyTypes`). */
export const clean = <T extends Record<string, unknown>>(value: T): T =>
  Object.fromEntries(
    Object.entries(value).filter(([, item]) => item !== undefined),
  ) as T;

export function actorOf(context: Context): ExcelActor {
  const authz = authzOf(context);
  const user = (
    context.var as {
      auth?: {
        user?: {
          name?: string;
          username?: string | null;
          email?: string;
        };
      };
    }
  ).auth?.user;
  return {
    authz,
    userId: authz.identity.principal.id,
    ...(user?.name ? { userName: user.name } : {}),
    ...(user?.username || user?.email
      ? { account: (user.username || user.email)! }
      : {}),
  };
}

/** The reports' refusals as API errors whose `reason` the client translates (`accounting.errors.<reason>`). */
export async function translate<T>(work: () => Promise<T>): Promise<T> {
  try {
    return await work();
  } catch (caught) {
    if (caught instanceof ReportError)
      throw new ApiError({
        status: caught.status === 404 ? 'NOT_FOUND' : 'INVALID_ARGUMENT',
        reason: caught.reason,
        domain: DOMAIN,
        message: caught.message,
        ...(caught.field
          ? {
              fieldViolations: [
                { field: caught.field, description: caught.message },
              ],
            }
          : {}),
        ...(caught.metadata ? { metadata: caught.metadata } : {}),
      });
    if (caught instanceof ExcelError)
      throw new ApiError({
        status:
          caught.reason === 'ACTION_DENIED'
            ? 'PERMISSION_DENIED'
            : 'INVALID_ARGUMENT',
        reason: caught.reason,
        domain: 'excel',
        message: caught.message,
      });
    throw caught;
  }
}

/**
 * `/api/accounting/reports/*`: the figures of the stage-1 accounting reports (accounting-plan.md, B9;
 * `.agents/rules/accounting.md`, "B9"). Every route needs `accounting.reports` › `view`; none writes. The Excel export is a
 * background job (`POST .../export`).
 */
export const accountingReportRoutes: AppApiRouteContribution<Application> =
  defineApiRoutes((app) => {
    const router = new Hono();
    const auth = app.container.resolve(authenticationToken);
    const authz = app.container.resolve(authorizationToken);
    const reports = () => app.container.resolve(accountingReportServiceToken);

    router.use('/accounting/reports/*', auth.required(), authz.middleware());
    router.use('/accounting/reports/*', async (context: Context, next) => {
      if (
        !(await authzOf(context).can({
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
      await next();
    });

    router.get(
      '/accounting/reports/defaults',
      describeRoute({
        tags,
        summary: 'What a report screen shows before anything is chosen',
        description:
          "The ageing ranges of the Accounts Settings, the fiscal year that holds today and the company's currency. Needs `accounting.reports` view.",
        operationId: 'getAccountingReportDefaults',
        responses: { '200': dataResponse(anyData), ...errors },
      }),
      async (context) =>
        context.json({ data: await translate(() => reports().defaults()) }),
    );

    router.get(
      '/accounting/reports/generalLedger',
      describeRoute({
        tags,
        summary: 'General ledger',
        description:
          'The lines of `gl_entries` for a period, paged by number: `page` (from 1; with `cursor`, the `nextCursor` of the page before, it is one indexed statement, without it the server finds that cursor itself); `limit` 1 to 1 000 (200). The answer has `page`, `prevCursor`, `nextCursor`, `total` (counted up to 5 000) and `totalCapped`. `accounts` (a group means its branch), `partyType`, `parties`, `voucher` (id or number), `againstVoucher`, `costCenters` (a group means its branch), `groupBy` (`none`, `account`, `party`, `voucher`), `showCancelled`, `showOpeningEntries`, `showReversals` (default true; with the immutable ledger on, false leaves out the reversal lines of cancelled vouchers), `excludeClosing` (true leaves out the lines of period closing vouchers, in the period and before it), `sortBy` (`date`, `voucher`, `remarks`, `account`, `party`, `against`, `due`, `debit`, `credit`) with `sortDir` (`asc`, `desc`; the cursor keeps the sort, a voucher grouping sorts by `date`, `voucher`, `account`, `debit` or `credit` only). Each line carries `voucherType` and `voucherId`; the running balance restarts for each group and is right across pages, in the date order; under another sort every `balance` is 0 and the `sort` of the answer says so. `summary` is of the whole report, on every page. Needs `accounting.reports` view.',
        operationId: 'getAccountingGeneralLedger',
        responses: { '200': dataResponse(anyData), ...errors },
      }),
      apiValidator('query', LedgerQuery),
      async (context) => {
        const { cursor, page, limit, sortBy, sortDir, ...filters } =
          context.req.valid('query');
        const data = await translate(() =>
          reports().generalLedger({
            filters: clean(filters),
            cursor,
            page,
            limit,
            sort: sortOf({ sortBy, sortDir }),
          }),
        );
        return context.json({ data });
      },
    );

    router.get(
      '/accounting/reports/partyLedger',
      describeRoute({
        tags,
        summary: 'Customer or supplier ledger',
        description:
          'The general ledger of the receivable (`partyType=customer`) or payable (`supplier`) accounts, grouped by party, with the same paging and lines. `accounts` narrows the party accounts. Needs `accounting.reports` view.',
        operationId: 'getAccountingPartyLedger',
        responses: { '200': dataResponse(anyData), ...errors },
      }),
      apiValidator('query', PartyLedgerQuery),
      async (context) => {
        const { cursor, page, limit, sortBy, sortDir, ...filters } =
          context.req.valid('query');
        const data = await translate(() =>
          reports().partyLedger(clean(filters), {
            cursor,
            page,
            limit,
            sort: sortOf({ sortBy, sortDir }),
          }),
        );
        return context.json({ data });
      },
    );

    router.get(
      '/accounting/reports/trialBalance',
      describeRoute({
        tags,
        summary: 'Trial balance',
        description:
          'The account tree with opening, period and closing debit and credit, group accounts summed from the accounts below them. The fiscal year is `fiscalYear`, or the one that holds `from`, or today; `from` and `to` are held inside it. `showZeroValues`, `showNetValues`, `showGroupAccounts`, `showOpeningEntries`, `showUnclosedProfitLoss`, `withPeriodClosingEntryForOpening` and `withPeriodClosingEntryForCurrentPeriod` (both default true; false leaves the period closing entries out of the opening or of the period); `costCenters`. The opening reads the closing balances of the last period closing voucher that ended before `from` (plus the ledger after it) unless Accounts Settings `ignoreAccountClosingBalance` is on. Needs `accounting.reports` view.',
        operationId: 'getAccountingTrialBalance',
        responses: { '200': dataResponse(anyData), ...errors },
      }),
      apiValidator('query', TrialBalanceQuery),
      async (context) => {
        const data = await translate(() =>
          reports().trialBalance(clean(context.req.valid('query'))),
        );
        return context.json({ data });
      },
    );

    router.get(
      '/accounting/reports/buyingJournal',
      describeRoute({
        tags,
        summary: 'Purchase journal S03a3-DN / S03a3-DNN',
        description:
          'One line for each purchase invoice booked on credit in the period (invoices paid at once are not in it): goods (156), materials (152), the other accounts it debits and the payable to the seller (331). `page` (from 1) is cut in pages of 25 lines with the totals carried in and out; `total` is the whole period. The form code follows the regime (S03a3-DN for Thông tư 99, S03a3-DNN for Thông tư 133). Needs `accounting.reports` view.',
        operationId: 'getAccountingBuyingJournal',
        responses: { '200': dataResponse(anyData), ...errors },
      }),
      apiValidator(
        'query',
        z
          .object({
            from: day,
            to: day,
            supplier: id.optional(),
            page: pageNumber.optional(),
          })
          .strict(),
      ),
      async (context) => {
        const { page, ...filters } = context.req.valid('query');
        const data = await translate(async () =>
          buyingJournal(await reports().context(), filters, page),
        );
        return context.json({ data });
      },
    );

    router.get(
      '/accounting/reports/foreignBooks',
      describeRoute({
        tags,
        summary: 'Books of settlements in a foreign currency',
        description:
          'S32-DN and S33-DN (Thông tư 99), S13-DNN and S14-DNN (Thông tư 133): `kind` `party` (131, 331) or `payment` (the other settlement accounts). `books` lists one book for each account, party and currency of the period; `book` is the one at `page` (from 1) with its opening balance, lines, totals and closing balance in both currencies. `from` and `to` are required; `account`, `partyType`, `party`, `currency` narrow the list. Needs `accounting.reports` view.',
        operationId: 'getAccountingForeignBooks',
        responses: { '200': dataResponse(anyData), ...errors },
      }),
      apiValidator('query', FxBookQuery),
      async (context) => {
        const { kind, page, ...filters } = context.req.valid('query');
        const data = await translate(() =>
          reports().foreignBooks(kind, filters, page),
        );
        return context.json({ data });
      },
    );

    router.get(
      '/accounting/reports/aging',
      describeRoute({
        tags,
        summary: 'Receivable or payable ageing',
        description:
          'What is still owed on `reportDate`, by invoice (`mode=detail`, the default) or by party (`mode=summary`), in the ranges of the setting or `ranges` (upper bounds in days), by the due date, the posting date or the supplier invoice date (`ageingBasedOn`). `ageAsOn=today` ages from today. `page` and `limit` cut the rows (`groupBy=party` keeps a party whole on one page, a party larger than 1.5 times `limit` is cut and its head repeated); `slice` (`notDue` or the index of an age range) keeps only the rows with something in that range before the cut; `totals` and `sliceTotals` are those of the whole result, `total` is the rows in the range, `pageCount` the pages. Needs `accounting.reports` view.',
        operationId: 'getAccountingAging',
        responses: { '200': dataResponse(anyData), ...errors },
      }),
      apiValidator('query', AgingQuery),
      async (context) => {
        const {
          mode,
          page: number,
          slice,
          groupBy,
          limit,
          ...filters
        } = context.req.valid('query');
        const page = clean({ page: number, slice, groupBy, limit });
        const data = await translate<unknown>(() =>
          mode === 'summary'
            ? reports().agingSummary(clean(filters), page)
            : reports().agingDetail(clean(filters), page),
        );
        return context.json({ data });
      },
    );

    router.get(
      '/accounting/reports/taxStatement',
      describeRoute({
        tags,
        summary: 'Invoice list by VAT rate',
        description:
          'The approved sales or purchase invoices of a period split by the rate of each line: not taxed, not declared, 0, 5, 8, 10 % and other. A return is negative. With `showCancelled` the cancelled invoices are listed too (marked `cancelled`, left out of every figure). `rows` are the `page` (from 1) of `limit` rows, never cutting a rate group across (a group larger than 1.5 times `limit` is cut into pages, `pageGroups` says which part stands on the page); `groups` and `total` cover everything, `pageCount` is the pages there are. Needs `accounting.reports` view.',
        operationId: 'getAccountingTaxStatement',
        responses: { '200': dataResponse(anyData), ...errors },
      }),
      apiValidator('query', TaxQuery),
      async (context) => {
        const { page, limit, ...filters } = context.req.valid('query');
        const data = await translate(() =>
          reports().taxStatement(clean(filters), clean({ page, limit })),
        );
        return context.json({ data });
      },
    );

    router.get(
      '/accounting/reports/ledgerCheck',
      describeRoute({
        tags,
        summary: 'General ledger against payment ledger',
        description:
          'For each receivable and payable account and party, the balance in the general ledger against the one in the payment ledger; for the parties that differ, the vouchers that differ. `consistent` is true when nothing differs. Needs `accounting.reports` view.',
        operationId: 'getAccountingLedgerCheck',
        responses: { '200': dataResponse(anyData), ...errors },
      }),
      apiValidator('query', CheckQuery),
      async (context) => {
        const { offset, limit, ...filters } = context.req.valid('query');
        const data = await translate(() =>
          reports().ledgerCheck(clean(filters), clean({ offset, limit })),
        );
        return context.json({ data });
      },
    );

    router.post(
      '/accounting/reports/export',
      describeRoute({
        tags,
        summary: 'Export a report to Excel, CSV or PDF',
        description:
          "Queues the file of a report with the same filters as its screen (`report` and `filters`; every row, not a page) and answers 202 with the Excel task; poll `GET /api/excel/tasks/:id`, then download its file. `format` is `xlsx`, `csv` (`csv`: `delimiter`, `quoting` 0 minimal, 1 all, 2 non-numeric, 3 none, `decimalSep`) or `pdf` (`orientation`, `pick` the columns); `includeFilters` writes `appliedFilters` above the table, `includeIndentation` indents a tree report, `labels` carries the screen's words for a statement's rows. Written in the background as the rows are read. Needs `accounting.reports` view. Every file is written to the audit trail (`accounting.reportOutput`)." +
          RECEIPT_NOTE,
        operationId: 'startAccountingReportExport',
        responses: { '202': dataResponse(anyData), ...errors },
      }),
      apiValidator('json', ExportBody),
      async (context) => {
        const input = context.req.valid('json');
        const actor = actorOf(context);
        const receipt = operationReceipt(context, app.appName, actor.userId);
        const task = await translate(() =>
          app.container
            .resolve(excelServiceToken)
            .startReportExport(
              actor,
              clean(input) as unknown as ReportExportRequest,
              receipt,
            ),
        );
        markReplayed(context, receipt);
        return context.json({ data: task }, 202);
      },
    );

    router.post(
      '/accounting/reports/columns',
      describeRoute({
        tags,
        summary: 'The columns of a report as a file or a print shows them',
        description:
          'The titles and keys of the columns of the table a report gives for these filters (`report`, `filters`), for "Pick columns" of the print view (`pick` of the export). Builds the table as an export does; writes nothing. Needs `accounting.reports` view.',
        operationId: 'getAccountingReportColumns',
        responses: { '200': dataResponse(anyData), ...errors },
      }),
      apiValidator('json', ColumnsBody),
      async (context) => {
        const input = context.req.valid('json');
        const data = await translate(() =>
          app.container
            .resolve(excelServiceToken)
            .reportColumns(actorOf(context), {
              ...clean(input),
              format: 'pdf',
            } as unknown as ReportExportRequest),
        );
        return context.json({ data });
      },
    );

    return router;
  });
