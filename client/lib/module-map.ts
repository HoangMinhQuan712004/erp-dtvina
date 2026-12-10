import type {
  AppClientRegisteredRoute,
  AppClientRouteIcon,
} from '@nocobase/app-client/plugins';
import {
  Calculator,
  ChartColumn,
  Landmark,
  Library,
  PiggyBank,
  Receipt,
  ShoppingBasket,
  ShoppingCart,
  Truck,
  Warehouse,
} from 'lucide-react';

import type { Tone } from '#components/tone';

import type { RouteNavigationItem } from '../routing/route-navigation.js';

/**
 * Application change (docs/design/dieu-huong-phan-he.md): the subsystems of the menu, the one place that says which
 * subsystem and which group a business page belongs to. It names routes only: the route tree, the paths, the route ids and
 * the permissions are untouched, so the rail, the module sidebar, the flyout, the phone sheet, the breadcrumb and Ctrl+K all
 * rearrange from here (`organizeNavigation`).
 *
 * Every page with a menu entry under a business module must be listed exactly once
 * (`tests/client/module-map.test.ts`). A page left out still shows, at the end of Tổng hợp, so it is never lost.
 */
export type ModuleKey =
  | 'funds'
  | 'purchasing'
  | 'sales'
  | 'stock'
  | 'fixedAssets'
  | 'tax'
  | 'accounting'
  | 'budget'
  | 'reports'
  | 'catalogs';

export interface ModuleGroupDefinition {
  readonly key: string;
  /** Translation key. */
  readonly title: string;
  /** Route names, in menu order. */
  readonly pages: readonly string[];
}

export interface ModuleDefinition {
  readonly key: ModuleKey;
  /** Translation key of the name. */
  readonly title: string;
  readonly icon: AppClientRouteIcon;
  readonly tone: Tone;
  /** The route name of the subsystem's own home page. */
  readonly home: string;
  /** A rail hairline above it: the shared catalogs stand apart from the work. */
  readonly startGroup?: boolean;
  readonly groups: readonly ModuleGroupDefinition[];
}

const words = (names: string): string[] => names.trim().split(/\s+/);
/** The route names that start with `accounting`, written without it. */
const acc = (names: string): string[] =>
  words(names).map((name) => `accounting${name}`);

const documents = (pages: string[]): ModuleGroupDefinition => ({
  key: 'documents',
  title: 'moduleMap.groups.documents',
  pages,
});
const tools = (pages: string[]): ModuleGroupDefinition => ({
  key: 'tools',
  title: 'moduleMap.groups.tools',
  pages,
});
const reports = (pages: string[]): ModuleGroupDefinition => ({
  key: 'reports',
  title: 'moduleMap.groups.reports',
  pages,
});
const catalogs = (pages: string[]): ModuleGroupDefinition => ({
  key: 'catalogs',
  title: 'moduleMap.groups.catalogs',
  pages,
});
const group = (key: string, pages: string[]): ModuleGroupDefinition => ({
  key,
  title: `moduleMap.groups.${key}`,
  pages,
});

export const MODULE_MAP: readonly ModuleDefinition[] = [
  {
    key: 'funds',
    title: 'moduleMap.funds',
    icon: Landmark,
    tone: 'cyan',
    home: 'fundsHome',
    groups: [
      documents(
        acc('PaymentEntries PaymentRequests BankTransactions BankGuarantees'),
      ),
      tools(acc('BankStatements BankReconciliation BankClearance')),
      reports(acc('BankReconciliationStatement')),
      catalogs(
        acc(
          'BankAccounts Banks ModeOfPayments BankTransactionRules BankAccountBalances BankAccountTypes BankAccountSubtypes',
        ),
      ),
    ],
  },
  {
    key: 'purchasing',
    title: 'catalogs.modules.purchasing.title',
    icon: ShoppingBasket,
    tone: 'blue',
    home: 'purchasing',
    groups: [
      documents(['purchaseInvoices']),
      reports(acc('AgingPayable')),
      catalogs(words('purchasingSuppliers purchasingSupplierGroups')),
    ],
  },
  {
    key: 'sales',
    title: 'catalogs.modules.sales.title',
    icon: ShoppingCart,
    tone: 'orange',
    home: 'sales',
    groups: [
      documents(['salesInvoices', ...acc('Dunnings Subscriptions')]),
      tools(acc('ProcessSubscriptions')),
      reports(acc('AgingReceivable')),
      catalogs([
        ...words(
          'salesCustomers salesCustomerGroups salesItems salesItemGroups salesPriceLists salesTerritories salesMarketSegments salesIndustryTypes',
        ),
        ...acc('SubscriptionPlans DunningTypes'),
      ]),
    ],
  },
  {
    key: 'stock',
    title: 'catalogs.modules.stock.title',
    icon: Warehouse,
    tone: 'teal',
    home: 'stock',
    groups: [
      catalogs(
        words(
          'stockItems stockItemGroups stockWarehouses stockUoms stockUomCategories',
        ),
      ),
    ],
  },
  {
    key: 'fixedAssets',
    title: 'moduleMap.fixedAssets',
    icon: Truck,
    tone: 'violet',
    home: 'fixedAssetsHome',
    groups: [
      documents(
        acc(
          'Assets AssetMovements AssetValueAdjustments AssetRepairs AssetCapitalizations AssetShifts AssetMaintenances MaintenanceLogs',
        ),
      ),
      reports(acc('AssetRegister AssetDepreciationLedger AssetBalances')),
      catalogs(
        acc('AssetCategories Locations AssetShiftFactors MaintenanceTeams'),
      ),
    ],
  },
  {
    key: 'tax',
    title: 'moduleMap.tax',
    icon: Receipt,
    tone: 'rose',
    home: 'taxHome',
    groups: [
      reports(acc('VatReturn TaxStatement')),
      catalogs(
        acc(
          'SalesTaxTemplates PurchaseTaxTemplates ItemTaxTemplates TaxCategories TaxRules',
        ),
      ),
    ],
  },
  {
    key: 'accounting',
    title: 'catalogs.modules.accounting.title',
    icon: Calculator,
    tone: 'green',
    home: 'accounting',
    groups: [
      documents(
        acc('JournalEntries Revaluations PeriodClosings OpeningInvoices'),
      ),
      tools(
        acc(
          'Reconciliation UnreconcilePayments AutoReconciliations ProcessDeferred AutoRepeats CostCenterAllocations RepostAccountingLedgers RepostPaymentLedgers LedgerMerges',
        ),
      ),
      catalogs(
        acc(
          'Accounts AccountCategories CostCenters FiscalYears AccountingPeriods AccountingDimensions AccountingDimensionFilters Projects JournalEntryTemplates',
        ),
      ),
    ],
  },
  {
    key: 'budget',
    title: 'moduleMap.budget',
    icon: PiggyBank,
    tone: 'amber',
    home: 'budgetingHome',
    groups: [documents(acc('Budgets')), reports(acc('BudgetVariance'))],
  },
  {
    key: 'reports',
    title: 'moduleMap.reports',
    icon: ChartColumn,
    tone: 'magenta',
    home: 'reportsHome',
    groups: [
      group(
        'financial',
        acc(
          'BalanceSheet ProfitAndLoss CashFlow FinancialNotes Ratios ReportRuns',
        ),
      ),
      group(
        'tt99',
        acc('Tt99B01 Tt99B02 Tt99B03 Tt99B01Klt Tt99B02Klt Tt99B03Klt'),
      ),
      group(
        'tt99Interim',
        acc('Tt99B01a Tt99B02a Tt99B03a Tt99B01b Tt99B02b Tt99B03b'),
      ),
      group(
        'tt133',
        acc(
          'Tt133B01a Tt133B01b Tt133B01Klt Tt133B01Sn Tt133B02 Tt133B02Sn Tt133B03 Tt133F01',
        ),
      ),
      group('books', acc('GeneralLedger TrialBalance DayBook AuditBooks')),
      group('parties', acc('PartyLedger PartySummary')),
      group('analysis', acc('GrossNet Profitability DimensionBalance')),
      group('reportSetup', acc('FinancialReportTemplates')),
    ],
  },
  {
    key: 'catalogs',
    title: 'moduleMap.catalogs',
    icon: Library,
    tone: 'lime',
    home: 'catalogsHome',
    startGroup: true,
    groups: [
      group('currency', acc('Currencies CurrencyExchanges FinanceBooks')),
      group('payment', acc('PaymentTerms PaymentTermsTemplates')),
      group(
        'locale',
        acc('TermsAndConditions LetterHeads PrintHeadings Languages Countries'),
      ),
    ],
  },
];

/** The subsystem a page belongs to, by route name; a subsystem's home belongs to it too. */
export const MODULE_OF_ROUTE: ReadonlyMap<string, ModuleDefinition> = new Map(
  MODULE_MAP.flatMap((module) =>
    [module.home, ...module.groups.flatMap((item) => item.pages)].map(
      (name) => [name, module] as const,
    ),
  ),
);

/**
 * The subsystem of a matched route trail, given its route names from the root down; `undefined` outside the business
 * modules. The URL does not say it: `/accounting/payment-entries` belongs to Quỹ và ngân hàng.
 */
export function moduleOfTrail(
  names: readonly string[],
): ModuleDefinition | undefined {
  const root = MODULE_OF_ROUTE.get(names[0] ?? '');
  if (!root || root.home !== names[0]) return undefined;
  for (let index = names.length - 1; index > 0; index -= 1) {
    const found = MODULE_OF_ROUTE.get(names[index]);
    if (found) return found;
  }
  return root;
}

/** Where a page the map does not name goes. */
const FALLBACK: ModuleKey = 'accounting';

/** The "Danh mục" group starts closed once it is longer than this. */
const OPEN_CATALOGS = 5;

/** The prefix of the synthetic routes the menu builds for subsystems and groups; they are not pages. */
const MENU_PATH = '/-menu';

function menuRoute(
  base: AppClientRegisteredRoute,
  name: string,
  title: string,
): AppClientRegisteredRoute {
  return {
    name,
    id: `menu:${name}`,
    path: `${MENU_PATH}/${name}`,
    auth: 'required',
    // Never rendered and never checked: only the pages inside have a permission.
    authz: 'skip',
    packageName: base.packageName,
    source: base.source,
    navigation: { title },
  };
}

/** Every page below an item, in menu order. */
function pagesBelow(item: RouteNavigationItem): RouteNavigationItem[] {
  return item.children.flatMap((child) =>
    child.route.componentLoader ? [child] : pagesBelow(child),
  );
}

/**
 * The application's business modules, as the permission-filtered route tree gives them, rearranged into the subsystems
 * of `MODULE_MAP`. A subsystem with no page the viewer may open is left out, a group likewise.
 */
export function arrangeModules(
  roots: readonly RouteNavigationItem[],
): RouteNavigationItem[] {
  const base = roots[0]?.route;
  if (!base) return [];
  const pages = new Map(
    roots.flatMap(pagesBelow).map((item) => [item.route.name, item]),
  );
  const homes = new Map(roots.map((item) => [item.route.name, item.route]));
  const unmapped = [...pages.values()].filter(
    (item) => !MODULE_OF_ROUTE.has(item.route.name),
  );
  return MODULE_MAP.flatMap((module): RouteNavigationItem[] => {
    const groups = module.groups
      .map((definition) => ({
        definition,
        items: [
          ...definition.pages.flatMap((name) => pages.get(name) ?? []),
          ...(module.key === FALLBACK && definition.key === 'tools'
            ? unmapped
            : []),
        ],
      }))
      .filter((entry) => entry.items.length > 0);
    if (groups.length === 0) return [];
    // A subsystem that is only catalogs (Kho) is a flat list with no heading.
    const flat =
      module.groups.length === 1 && module.groups[0]?.key === 'catalogs';
    const children = flat
      ? groups[0].items
      : groups.map(({ definition, items }, index): RouteNavigationItem => {
          const route = menuRoute(
            base,
            `${module.key}-${definition.key}`,
            definition.title,
          );
          // "Chứng từ" is a heading, always open; the others fold.
          if (definition.key === 'documents')
            return { route, children: items, section: true };
          return {
            route,
            children: items,
            collapsedByDefault:
              module.key === 'reports'
                ? index > 0
                : definition.key === 'catalogs' && items.length > OPEN_CATALOGS,
          };
        });
    const home = homes.get(module.home);
    const own = home ?? menuRoute(base, module.key, module.title);
    return [
      {
        route: {
          ...own,
          navigation: {
            ...own.navigation,
            title: module.title,
            icon: module.icon,
            // The framework's navigation type has no tone (`#lib/module-tone`); the field travels with the object.
            ...({ tone: module.tone } as object),
          },
        },
        children,
        startGroup: module.startGroup,
      },
    ];
  });
}
