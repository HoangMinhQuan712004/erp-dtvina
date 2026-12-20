import {
  booksOff,
  COMPANY_BUYING_READ,
  COMPANY_BUYING_WRITE,
  COMPANY_OPEN_FIELDS,
  COMPANY_STOCK_READ,
  COMPANY_STOCK_WRITE,
  companySettingsItem,
} from '../features/company-access.js';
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
import { Hono, type Context } from 'hono';
import { createMiddleware } from 'hono/factory';
import { z } from 'zod';

import {
  COMPANY_CHART_BASES,
  COMPANY_RECONCILIATION_OPTIONS,
} from '../accounting/company.js';
import {
  accountingServiceToken,
  type AccountingService,
} from '../accounting/service.js';
import {
  DEFERRED_BASES,
  EXCHANGE_GAIN_LOSS_POSTING_DATES,
} from '../accounting/settings.js';
import { REPORT_ACCESS } from '../accounting/reports/shared.js';
import { documentServiceToken } from '../documents/service.js';
import { ACCOUNTING_SETTINGS } from '../providers/accounting.js';
import { receiveUpload } from '../shared/file-transfer.js';
import {
  markReplayed,
  operationReceipt,
  RECEIPT_NOTE,
} from '../shared/operation-receipt.js';
import { PURCHASING_SETTINGS } from '../purchasing/access.js';
import { translate } from './documents.js';

const SETTINGS = { type: 'settings', id: ACCOUNTING_SETTINGS.id } as const;
const STOCK_SETTINGS = 'stock.settings';
/** What the person holds on the company, set on the request that was let in. */
const COMPANY_RIGHTS = 'companyRights';
interface CompanyRights {
  /** The company's own item: every column (with Kế toán off, every column that is not the books'). */
  readonly whole: boolean;
  readonly stock: boolean;
  readonly buying: boolean;
}
const BASE = '/accounting';
const tags = ['Accounting'];
/** A chart file is a few hundred rows; two megabytes is far above any real one. */
const MAX_CHART_FILE = 2 * 1024 * 1024;

const authzOf = (context: Context) =>
  (context.var as unknown as { authz: AuthorizationContext }).authz;

function userOf(context: Context): string {
  const principal = authzOf(context).identity.principal;
  if (principal.type !== 'user')
    throw new ApiError({
      status: 'PERMISSION_DENIED',
      reason: 'USER_REQUIRED',
      domain: 'accounting',
      message: 'Accounting settings are changed by people.',
    });
  return principal.id;
}

const id = z.string().min(1).max(64);
const account = id.nullable();
const text = (max: number) => z.string().max(max).nullable();
const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/u);

const CompanyInput = z
  .object({
    companyName: z.string().min(1).max(255),
    taxId: text(32),
    defaultCurrency: z.string().regex(/^[A-Z]{3,8}$/u),
    createChartOfAccountsBasedOn: z.enum(COMPANY_CHART_BASES).nullable(),
    chartOfAccounts: text(100),
    defaultBankAccount: account,
    defaultCashAccount: account,
    defaultReceivableAccount: account,
    roundOffAccount: account,
    writeOffAccount: account,
    bankChargesAccount: account,
    defaultPayableAccount: account,
    defaultIncomeAccount: account,
    defaultExpenseAccount: account,
    defaultDiscountAccount: account,
    purchaseDiscountAccount: account,
    defaultAdvanceReceivedAccount: account,
    defaultAdvancePaidAccount: account,
    // B17 (gd3-ngoai-te.md 3, 6): the exchange gain and loss accounts, the revaluation and the default finance book.
    exchangeGainLossAccount: account,
    exchangeGainAccount: account,
    exchangeLossAccount: account,
    unrealizedExchangeGainLossAccount: account,
    defaultDeferredRevenueAccount: account,
    defaultDeferredExpenseAccount: account,
    // B20-1 (gd3-tai-san.md 12): the accounts of the fixed assets, the depreciation cost centre.
    accumulatedDepreciationAccount: account,
    depreciationExpenseAccount: account,
    capitalWorkInProgressAccount: account,
    assetReceivedButNotBilled: account,
    disposalGainAccount: account,
    disposalLossAccount: account,
    importDutyAccount: account,
    importExciseAccount: account,
    importEnvironmentTaxAccount: account,
    importVatAccount: account,
    importVatDeductibleAccount: account,
    importVatAssetAccount: account,
    depreciationCostCenter: account,
    seriesForDepreciationEntry: text(64),
    defaultFinanceBook: account,
    // K2u-b: the stock accounts and warehouses of the company (Thiết lập kho); the inventory method is chosen once at setup: it saves until the stock ledger has a row, then 400 ACCOUNTING_STOCK_METHOD_LOCKED.
    inventoryAccountingMethod: z.enum(['perpetual', 'periodic']),
    // Loại công ty, đợt 3: the period the average price is closed over; chosen once, 400 ACCOUNTING_STOCK_PERIOD_KIND_LOCKED after the first close.
    valuationPeriodKind: z.enum(['month', 'quarter', 'year']),
    defaultInventoryAccount: account,
    stockAdjustmentAccount: account,
    enableItemWiseInventoryAccount: z.boolean(),
    defaultInTransitWarehouse: account,
    defaultWarehouse: account,
    vatMethod: z.enum(['deduction', 'direct']),
    autoExchangeRateRevaluation: z.boolean(),
    autoErrFrequency: z.enum(['daily', 'weekly', 'monthly']).nullable(),
    submitErrJv: z.boolean(),
    roundOffForOpening: account,
    roundOffCostCenter: account,
    costCenter: account,
    creditLimit: z.number().min(0).max(1e15).nullable(),
    paymentTerms: text(64),
    bookAdvancePaymentsInSeparatePartyAccount: z.boolean(),
    reconcileOnAdvancePaymentDate: z.boolean(),
    reconciliationTakesEffectOn: z.enum(COMPANY_RECONCILIATION_OPTIONS),
    accountsFrozenTillDate: date.nullable(),
    roleAllowedForFrozenEntries: text(64),
    exceptionBudgetApproverRole: text(64),
    country: z.string().trim().min(1).max(64),
    defaultLetterHead: text(64),
    defaultLetterHeadReport: text(64),
    defaultSellingTerms: text(64),
    defaultBuyingTerms: text(64),
    dateOfEstablishment: date.nullable(),
    address: text(500),
    phoneNo: text(140),
    email: text(255),
    website: text(255),
    registrationDetails: text(5000),
    companyDescription: text(5000),
    companyLogo: text(420_000),
  })
  .partial()
  .strict();

const SettingsInput = z
  .object({
    creditController: text(64),
    checkSupplierInvoiceUniqueness: z.boolean(),
    unlinkPaymentOnCancellationOfInvoice: z.boolean(),
    addTaxesFromItemTaxTemplate: z.boolean(),
    enableOverdueBillingThreshold: z.boolean(),
    roleAllowedToBypassOverdueBilling: text(64),
    roleToNotifyOnDepreciationFailure: text(64),
    bookAssetDepreciationEntryAutomatically: z.boolean(),
    calculateDeprUsingTotalDays: z.boolean(),
    showBalanceInCoa: z.boolean(),
    bookTaxDiscountLoss: z.boolean(),
    mergeSimilarAccountHeads: z.boolean(),
    roundRowWiseTax: z.boolean(),
    ignoreIsOpeningCheckForReporting: z.boolean(),
    confirmBeforeResettingPostingDate: z.boolean(),
    addTaxesFromTaxesAndChargesTemplate: z.boolean(),
    enableDiscountsAndMargin: z.boolean(),
    enableDiscountAccounting: z.boolean(),
    previewMode: z.boolean(),
    enableImmutableLedger: z.boolean(),
    deleteLinkedLedgerEntries: z.boolean(),
    ignoreAccountClosingBalance: z.boolean(),
    enableAccountingDimensions: z.boolean(),
    disableIncludeDimensions: z.boolean(),
    fetchPaymentScheduleInPaymentRequest: z.boolean(),
    createPrInDraftStatus: z.boolean(),
    autoReconcilePayments: z.boolean(),
    enablePartyMatching: z.boolean(),
    enableFuzzyMatching: z.boolean(),
    automaticallyRunRulesOnUnreconciledTransactions: z.boolean(),
    transferMatchDays: z.number().int(),
    subscriptionGracePeriod: z.number().int(),
    subscriptionCancelAfterGrace: z.boolean(),
    subscriptionProrate: z.boolean(),
    // B17: exchange rates (gd3-ngoai-te.md 4).
    allowStale: z.boolean(),
    staleDays: z.number().int(),
    exchangeGainLossPostingDate: z.enum(EXCHANGE_GAIN_LOSS_POSTING_DATES),
    autoReconciliationJobTrigger: z.number().int().min(1).max(59),
    reconciliationQueueSize: z.number().int().min(5).max(100),
    pcvJobTimeout: z.number().int().min(1).max(86_400),
    normalOperatingCycleMonths: z.number().int().min(12).max(120),
    repostAllowedTypes: z.string().max(1000),
    generalLedgerRemarksLength: z.number().int().min(0).max(10_000),
    receivablePayableRemarksLength: z.number().int().min(0).max(10_000),
    defaultAgeingRange: z.string().min(1).max(100),
    // B19 (gd3-ngan-sach-phan-bo.md 3.4).
    automaticallyProcessDeferredAccountingEntry: z.boolean(),
    bookDeferredEntriesViaJournalEntry: z.boolean(),
    submitJournalEntries: z.boolean(),
    bookDeferredEntriesBasedOn: z.enum(DEFERRED_BASES),
  })
  .partial()
  .strict();

const CountryQuery = z.object({
  search: z.string().max(200).optional(),
  ids: z.string().max(7000).optional(),
});
const LoadInput = z
  .object({ template: z.string().regex(/^[A-Za-z0-9_.-]{1,100}$/u) })
  .strict();
const MergeInput = z.object({ from: id, into: id }).strict();

const list = z
  .string()
  .max(400)
  .regex(/^[A-Za-z]+(,[A-Za-z]+)*$/u)
  .transform((value) => value.split(',').slice(0, 20))
  .optional();
const OptionsQuery = z
  .object({
    search: z.string().max(200).optional(),
    ids: z
      .string()
      .max(7_000)
      .transform((value) => value.split(',').filter(Boolean).slice(0, 100))
      .optional(),
    // company.js `setup_queries`: a default account is of one use (`receivable`) and/or under one root (`expense,income`).
    accountType: list,
    rootType: list,
  })
  .strict();
const OPTION_KINDS = [
  'account',
  'costCenter',
  'paymentTermsTemplate',
  'customer',
  'supplier',
  'customerGroup',
  'supplierGroup',
  'territory',
] as const;
const OptionSchema = z.object({
  id: z.string(),
  code: z.string(),
  name: z.string(),
  active: z.boolean(),
  number: z.string().nullable().optional(),
  rootType: z.string().nullable().optional(),
});
const CompanySchema = z.record(z.string(), z.unknown());
const SettingsSchema = z.record(z.string(), z.unknown());
const ChartSchema = z.object({
  key: z.string(),
  name: z.string(),
  countryCode: z.string().nullable(),
  accounts: z.number().int(),
});
const LoadResultSchema = z.object({
  accounts: z.number().int(),
  costCenters: z.number().int(),
  defaultsSet: z.array(z.string()),
  defaultsMissing: z.array(z.string()),
});
const PreviewSchema = z.record(z.string(), z.unknown());
const PreviewInput = z
  .object({ template: z.string().regex(/^[A-Za-z0-9_.-]{1,100}$/u) })
  .strict();
/** The importer's own template (chart_of_accounts_importer.py `get_template`, "Blank Template"): the header and the five roots. */
const SAMPLE_CSV = [
  [
    'Account Name',
    'Parent Account',
    'Account Number',
    'Parent Account Number',
    'Is Group',
    'Account Type',
    'Root Type',
    'Account Currency',
  ],
  ...['Asset', 'Liability', 'Equity', 'Income', 'Expense'].map((root) => [
    root,
    '',
    '',
    '',
    '1',
    '',
    root,
    '',
  ]),
]
  .map((row) => row.join(','))
  .join('\r\n');
const errors = {
  '400': apiErrorResponse(400),
  '401': apiErrorResponse(401),
  '403': apiErrorResponse(403),
  '409': apiErrorResponse(409),
};

/**
 * `/api/accounting`: the company, Accounts Settings and the chart loader of System settings › Kế toán, under the settings
 * item `accounting.settings` (read, update). Mounting authenticates nothing: every route here installs `auth.required()` and
 * its own check of the item. The accounts, cost centres and fiscal years themselves are catalogs, served by `/api/documents`.
 */
export const accountingRoutes: AppApiRouteContribution<Application> =
  defineApiRoutes((app) => {
    const router = new Hono();
    const auth = app.container.resolve(authenticationToken);
    const authz = app.container.resolve(authorizationToken);
    const accounting = (): AccountingService =>
      app.container.resolve(accountingServiceToken);
    const allowed = (action: 'read' | 'update') =>
      createMiddleware(async (context, next) => {
        if (!(await authzOf(context).can({ resource: SETTINGS, action })))
          throw new ApiError({
            status: 'PERMISSION_DENIED',
            reason: 'ACCOUNTING_SETTINGS_FORBIDDEN',
            domain: 'accounting',
            message: `Needs ${ACCOUNTING_SETTINGS.id} ${action}.`,
          });
        await next();
      });

    /** The company itself stays with Kế toán off, under the System settings item, with the fields of the books left out. */
    const allowedCompany = (action: 'read' | 'update') =>
      createMiddleware(async (context, next) => {
        const item = await companySettingsItem(app);
        const may = (id: string) =>
          authzOf(context).can({ resource: { type: 'settings', id }, action });
        const rights: CompanyRights = {
          whole: await may(item),
          stock: await may(STOCK_SETTINGS),
          buying: await may(PURCHASING_SETTINGS.id),
        };
        if (!rights.whole && !rights.stock && !rights.buying)
          throw new ApiError({
            status: 'PERMISSION_DENIED',
            reason: 'ACCOUNTING_SETTINGS_FORBIDDEN',
            domain: 'accounting',
            message: `Needs ${item} ${action}.`,
          });
        context.set(COMPANY_RIGHTS as never, rights as never);
        await next();
      });
    /** The columns this person reads or saves; `undefined` is every one. */
    const companyColumns = async (
      context: Context,
      use: 'read' | 'write',
    ): Promise<ReadonlySet<string> | undefined> => {
      const rights = context.get(COMPANY_RIGHTS as never) as CompanyRights;
      const off = await booksOff(app);
      if (rights.whole && !off) return undefined;
      const buying = rights.buying
        ? use === 'read'
          ? COMPANY_BUYING_READ
          : COMPANY_BUYING_WRITE
        : [];
      const stock =
        rights.stock && !rights.whole
          ? use === 'read'
            ? COMPANY_STOCK_READ
            : COMPANY_STOCK_WRITE
          : [];
      const narrow = [...stock, ...buying];
      if (rights.whole) return new Set([...COMPANY_OPEN_FIELDS, ...buying]);
      return new Set(
        off
          ? narrow.filter(
              (name) =>
                COMPANY_OPEN_FIELDS.includes(name) || buying.includes(name),
            )
          : narrow,
      );
    };
    /** The currency stays readable: amounts are printed with it. */
    const shownCompany = async (context: Context, company: object) => {
      const columns = await companyColumns(context, 'read');
      return columns
        ? Object.fromEntries(
            Object.entries(company).filter(
              ([name]) => name === 'defaultCurrency' || columns.has(name),
            ),
          )
        : company;
    };

    /**
     * The read-only choice lists a report's filter bar uses are open to whoever may view the reports as well as to whoever may
     * read the settings: a person who only reads reports must be able to pick the account, party or cost centre to filter by.
     * Both checks are the viewer's own; nothing is granted to anyone, and the lists hold only what the settings screens show.
     */
    const readOrReport = createMiddleware(async (context, next) => {
      const authz = authzOf(context);
      const reads =
        (await authz.can({ resource: SETTINGS, action: 'read' })) ||
        (await authz.can({
          resource: { type: 'settings', id: REPORT_ACCESS.id },
          action: 'view',
        })) ||
        // Thiết lập kho picks the inventory and count accounts.
        (context.req.param('kind') === 'account' &&
          (await authz.can({
            resource: { type: 'settings', id: STOCK_SETTINGS },
            action: 'read',
          })));
      if (!reads)
        throw new ApiError({
          status: 'PERMISSION_DENIED',
          reason: 'ACCOUNTING_SETTINGS_FORBIDDEN',
          domain: 'accounting',
          message: `Needs ${ACCOUNTING_SETTINGS.id} read or ${REPORT_ACCESS.id} view.`,
        });
      await next();
    });

    router.use(`${BASE}/*`, auth.required(), authz.middleware());

    router.get(
      `${BASE}/company`,
      allowedCompany('read'),
      describeRoute({
        tags,
        summary: 'The company',
        description:
          'The one company: its name, currency, default accounts and the accounting options of its form. Dates are `YYYY-MM-DD`. Needs `accounting.settings` read; with only `stock.settings` or `purchasing.settings` read it answers the columns Thiết lập kho or Thiết lập mua hàng shows.',
        operationId: 'getAccountingCompany',
        responses: { '200': dataResponse(CompanySchema), ...errors },
      }),
      async (context) =>
        context.json({
          data: await shownCompany(context, await accounting().company()),
        }),
    );

    router.get(
      `${BASE}/company/countries`,
      allowedCompany('read'),
      describeRoute({
        tags,
        summary: 'Countries for the company',
        description:
          'Countries in use by name, twenty at a time; `search` narrows them, `ids` (comma-separated, at most 100) names those a company carries. Needs what reading the company needs.',
        operationId: 'listAccountingCompanyCountries',
        responses: {
          '200': dataResponse(
            z.array(z.object({ id: z.string(), name: z.string() })),
          ),
          ...errors,
        },
      }),
      apiValidator('query', CountryQuery),
      async (context) => {
        const { search, ids } = context.req.valid('query');
        const options = await app.container
          .resolve(documentServiceToken)
          .countryOptions(
            search ?? '',
            (ids ?? '')
              .split(',')
              .map((one) => one.trim())
              .filter(Boolean),
          );
        return context.json({ data: options });
      },
    );

    router.put(
      `${BASE}/company`,
      allowedCompany('update'),
      describeRoute({
        tags,
        summary: 'Save the company',
        description:
          'The fields sent change, the rest stay. A default account must be an active ledger account in the company currency (400 `ACCOUNTING_COMPANY_ACCOUNT_INVALID`); the currency cannot change once there are entries (409 `ACCOUNTING_COMPANY_CURRENCY_LOCKED`). The root cost centre follows the name. Written to the audit trail. Needs `accounting.settings` update; `stock.settings` update saves the stock columns only, `purchasing.settings` update the default buying terms.',
        operationId: 'updateAccountingCompany',
        responses: { '200': dataResponse(CompanySchema), ...errors },
      }),
      apiValidator('json', CompanyInput),
      async (context) => {
        const input = context.req.valid('json');
        const columns = await companyColumns(context, 'write');
        const hidden =
          columns && Object.keys(input).find((name) => !columns.has(name));
        if (hidden)
          throw new ApiError({
            status: 'INVALID_ARGUMENT',
            reason: 'FIELD_NOT_ALLOWED',
            domain: 'accounting',
            message: `Unknown field ${hidden}.`,
          });
        const company = await translate(() =>
          accounting().updateCompany(userOf(context), input as never),
        );
        return context.json({ data: await shownCompany(context, company) });
      },
    );

    router.get(
      `${BASE}/settings`,
      allowed('read'),
      describeRoute({
        tags,
        summary: 'Accounts Settings',
        description: 'Needs `accounting.settings` read.',
        operationId: 'getAccountingSettings',
        responses: { '200': dataResponse(SettingsSchema), ...errors },
      }),
      async (context) => context.json({ data: await accounting().settings() }),
    );

    router.get(
      `${BASE}/dimensions`,
      describeRoute({
        tags,
        summary: 'The accounting dimensions',
        description:
          'The dimensions in use, in the order they were made: its `fieldname` (the cell of a voucher and the column of the ledger), its `label`, the catalog its values come from (`documentType`), `active`, and the company defaults (`defaultDimension`, `mandatoryForBs`, `mandatoryForPl`, `automaticallyPostBalancingAccountingEntry`, `offsettingAccount`). `enabled` is Accounts Settings `enableAccountingDimensions`. Any signed-in person may read it: a voucher screen needs it to show the cells.',
        operationId: 'getAccountingDimensions',
        responses: { '200': dataResponse(SettingsSchema), ...errors },
      }),
      async (context) =>
        context.json({ data: await accounting().dimensions() }),
    );

    router.put(
      `${BASE}/settings`,
      allowed('update'),
      describeRoute({
        tags,
        summary: 'Save Accounts Settings',
        description:
          'The fields sent change, the rest stay. Taxes cannot come from both templates (400 `ACCOUNTING_SETTINGS_TAX_TEMPLATES_BOTH`). Written to the audit trail. Needs `accounting.settings` update.',
        operationId: 'updateAccountingSettings',
        responses: { '200': dataResponse(SettingsSchema), ...errors },
      }),
      apiValidator('json', SettingsInput),
      async (context) => {
        const settings = await translate(() =>
          accounting().updateSettings(
            userOf(context),
            context.req.valid('json') as never,
          ),
        );
        return context.json({ data: settings });
      },
    );

    router.get(
      `${BASE}/options/:kind`,
      readOrReport,
      describeRoute({
        tags,
        summary: 'Accounts or cost centres for the company form',
        description:
          'Ledger accounts (in the company currency or none), cost centres, payment terms templates, customers, suppliers, customer groups, supplier groups or territories in use, searched by number, name or code, twenty at a time; `ids` (comma-separated, at most 100) names the ones the form holds, in use or not. The shape of `GET /api/documents/:type/options/:field`. Needs `accounting.settings` read or `accounting.reports` view (the report filters read these).',
        operationId: 'listAccountingOptions',
        responses: { '200': dataResponse(z.array(OptionSchema)), ...errors },
      }),
      apiValidator(
        'param',
        z
          .object({
            kind: z.enum(OPTION_KINDS),
          })
          .strict(),
      ),
      apiValidator('query', OptionsQuery),
      async (context) => {
        const { kind } = context.req.valid('param');
        const { search, ids, accountType, rootType } =
          context.req.valid('query');
        return context.json({
          data: await accounting().options(kind, {
            search,
            ids,
            accountType,
            rootType,
          }),
        });
      },
    );

    router.get(
      `${BASE}/charts`,
      allowed('read'),
      describeRoute({
        tags,
        summary: 'The charts of accounts shipped with the application',
        description: 'Needs `accounting.settings` read.',
        operationId: 'listAccountingCharts',
        responses: { '200': dataResponse(z.array(ChartSchema)), ...errors },
      }),
      (context) => context.json({ data: accounting().charts() }),
    );

    router.get(
      `${BASE}/charts/status`,
      allowed('read'),
      describeRoute({
        tags,
        summary: 'What loading a chart would replace',
        description:
          'The number of accounts and cost centres now, whether any entry names them (then a chart cannot be loaded) and the chart the company holds. Needs `accounting.settings` read.',
        operationId: 'getAccountingChartStatus',
        responses: { '200': dataResponse(PreviewSchema), ...errors },
      }),
      async (context) =>
        context.json({ data: await accounting().chartStatus() }),
    );

    router.get(
      `${BASE}/charts/sample`,
      allowed('read'),
      describeRoute({
        tags,
        summary: 'The sample file of the chart importer',
        description:
          'A CSV with the eight columns of the importer and the five roots, to fill in and upload. Needs `accounting.settings` read.',
        operationId: 'getAccountingChartSample',
        responses: {
          '200': {
            description: 'A CSV file.',
            content: { 'text/csv': { schema: { type: 'string' } } },
          },
          ...errors,
        },
      }),
      () =>
        new Response(`\uFEFF${SAMPLE_CSV}\r\n`, {
          headers: {
            'content-type': 'text/csv; charset=utf-8',
            'content-disposition':
              'attachment; filename="chart-of-accounts-template.csv"',
          },
        }),
    );

    router.post(
      `${BASE}/charts/preview`,
      allowed('update'),
      describeRoute({
        tags,
        summary: 'Preview loading a shipped chart of accounts',
        description:
          'Reads the chart as the load does and answers the tree it would create, the default accounts it would fill and every problem; writes nothing. Needs `accounting.settings` update.',
        operationId: 'previewAccountingChart',
        responses: { '200': dataResponse(PreviewSchema), ...errors },
      }),
      apiValidator('json', PreviewInput),
      async (context) =>
        context.json({
          data: await translate(async () =>
            accounting().previewTemplate(context.req.valid('json').template),
          ),
        }),
    );

    router.post(
      `${BASE}/charts/preview-upload`,
      allowed('update'),
      describeRoute({
        tags,
        summary: 'Preview loading a chart of accounts from a CSV or Excel file',
        description:
          'A `multipart/form-data` body with one `file` (.csv or .xlsx, eight columns of the importer). Answers the tree, the default accounts and every problem with its line of the file; writes nothing. Needs `accounting.settings` update.',
        operationId: 'previewUploadAccountingChart',
        responses: { '200': dataResponse(PreviewSchema), ...errors },
      }),
      async (context) => {
        const upload = await receiveUpload(context, {
          maxFileBytes: MAX_CHART_FILE,
          maxFields: 2,
          tooLarge: () =>
            new ApiError({
              status: 'INVALID_ARGUMENT',
              reason: 'FILE_TOO_LARGE',
              domain: 'file',
              httpStatus: 413,
              message: 'The chart file is larger than 2 MB.',
            }),
        });
        try {
          const file = upload.file;
          if (!file || upload.fileCount !== 1)
            throw new ApiError({
              status: 'INVALID_ARGUMENT',
              reason: 'INVALID_FILE',
              domain: 'file',
              message: 'Exactly one File is required.',
              fieldViolations: [
                { field: 'file', description: 'Exactly one file.' },
              ],
            });
          const content = new Uint8Array(await file.arrayBuffer());
          return context.json({
            data: await translate(() =>
              accounting().previewFile({ name: file.name, content }),
            ),
          });
        } finally {
          await upload.dispose();
        }
      },
    );

    router.post(
      `${BASE}/charts/load`,
      allowed('update'),
      describeRoute({
        tags,
        summary: 'Load a shipped chart of accounts',
        description:
          'Replaces every account and cost centre with the chart, makes the root and "Chính" cost centres and fills the company\'s default accounts. Refused once the company has transactions (409 `ACCOUNTING_CHART_HAS_ENTRIES`), and when the chart lacks one of the five roots or a mandatory account type (400 `ACCOUNTING_CHART_MISSING_ROOT`, `ACCOUNTING_CHART_MISSING_TYPES`).' +
          RECEIPT_NOTE,
        operationId: 'loadAccountingChart',
        responses: { '200': dataResponse(LoadResultSchema), ...errors },
      }),
      apiValidator('json', LoadInput),
      async (context) => {
        const userId = userOf(context);
        const receipt = operationReceipt(context, app.appName, userId);
        const { template } = context.req.valid('json');
        const result = await translate(() =>
          accounting().loadTemplate(userId, template, receipt),
        );
        markReplayed(context, receipt);
        return context.json({ data: result });
      },
    );

    router.post(
      `${BASE}/charts/upload`,
      allowed('update'),
      describeRoute({
        tags,
        summary: 'Load a chart of accounts from a CSV or Excel file',
        description:
          'A `multipart/form-data` body with one `file`: .csv or .xlsx in the eight columns of the importer (Account Name, Parent Account, Account Number, Parent Account Number, Is Group, Account Type, Root Type, Account Currency). The same checks and the same result as loading a shipped chart.' +
          RECEIPT_NOTE,
        operationId: 'uploadAccountingChart',
        responses: { '200': dataResponse(LoadResultSchema), ...errors },
      }),
      async (context) => {
        const userId = userOf(context);
        const receipt = operationReceipt(context, app.appName, userId);
        const upload = await receiveUpload(context, {
          maxFileBytes: MAX_CHART_FILE,
          maxFields: 2,
          tooLarge: () =>
            new ApiError({
              status: 'INVALID_ARGUMENT',
              reason: 'FILE_TOO_LARGE',
              domain: 'file',
              httpStatus: 413,
              message: 'The chart file is larger than 2 MB.',
            }),
        });
        try {
          const file = upload.file;
          if (!file || upload.fileCount !== 1)
            throw new ApiError({
              status: 'INVALID_ARGUMENT',
              reason: 'INVALID_FILE',
              domain: 'file',
              message: 'Exactly one File is required.',
              fieldViolations: [
                { field: 'file', description: 'Exactly one file.' },
              ],
            });
          const content = new Uint8Array(await file.arrayBuffer());
          const result = await translate(() =>
            accounting().loadFile(
              userId,
              { name: file.name, content },
              receipt,
            ),
          );
          markReplayed(context, receipt);
          return context.json({ data: result });
        } finally {
          await upload.dispose();
        }
      },
    );

    router.post(
      `${BASE}/accounts/merge`,
      allowed('update'),
      describeRoute({
        tags,
        summary: 'Merge one account into another',
        description:
          '`from` goes and `into` takes its place: its children and the company columns that named it. Both must have the same group flag, root type, currency and, for a ledger account, account type (409 `ACCOUNTING_ACCOUNT_MERGE`).' +
          RECEIPT_NOTE,
        operationId: 'mergeAccountingAccounts',
        responses: {
          '200': dataResponse(z.object({ id: z.string() })),
          ...errors,
        },
      }),
      apiValidator('json', MergeInput),
      async (context) => {
        const userId = userOf(context);
        const receipt = operationReceipt(context, app.appName, userId);
        const { from, into } = context.req.valid('json');
        const result = await translate(() =>
          accounting().mergeAccounts(from, into, receipt),
        );
        markReplayed(context, receipt);
        return context.json({ data: result });
      },
    );

    return router;
  });
