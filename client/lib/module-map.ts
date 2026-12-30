import type {
  AppClientRegisteredRoute,
  AppClientRouteIcon,
} from '@nocobase/app-client/plugins';
import {
  ArrowLeftRight,
  BookOpen,
  Building2,
  Calculator,
  ChartColumn,
  Factory,
  Landmark,
  Package,
  Percent,
  Repeat,
  Settings2,
  Target,
  TrendingUp,
  Wrench,
  ShoppingBasket,
  ShoppingCart,
  Warehouse,
} from 'lucide-react';

import type { Tone } from '#components/tone';

import { CRM_ROWS, QUALITY_ROWS, SLIP_ROWS } from '../project/dtvina/menu.js';
import type { RouteNavigationItem } from '../routing/route-navigation.js';

/**
 * Application change (docs/design/quy-hoach-erp.md, quy-hoach-erp-dung.md): the five subsystems of the menu and the
 * column of each, the one place that says where a business page shows. It names routes only: the route tree, the paths,
 * the route ids and the permissions are untouched.
 *
 * A column is flat daily rows, then one row per group, which opens a panel of the group's pages (owner, 2026-12-11:
 * neither a fold with a count nor every page listed in the column). Every business page has exactly one owner
 * subsystem (`page`, or `reportPages` for a report listed only on "Tất cả báo cáo"); it may also have entries in other
 * subsystems (`also`, `view`). A page opened from a menu stays in that subsystem; opened any other way it shows in its
 * owner (`#lib/subsystem`). `tests/client/module-map.test.ts` fails when a menu page has no owner or two.
 */
export type ModuleKey =
  | 'accounting'
  | 'purchasing'
  | 'sales'
  | 'stock'
  | 'manufacturing'
  | 'fixedAssets';

type Query = Readonly<Record<string, string>>;

export interface PageRow {
  readonly kind: 'page';
  /** The route name the row opens. */
  readonly page: string;
  /** Another subsystem owns the page; this is a way in. */
  readonly guest?: boolean;
  /** A key of its own, for a row that opens a page already narrowed. */
  readonly key?: string;
  /** A translation key, when the row is not called by the page's name. */
  readonly title?: string;
  /** The query the row opens the page with. */
  readonly query?: Query;
  /** The part of the query that says the page on screen is this row's; the whole query by default. */
  readonly match?: Query;
  readonly icon?: AppClientRouteIcon;
}

/** One row over the tabs of a settings module: it opens the first tab the viewer may open. */
export interface TabsRow {
  readonly kind: 'tabs';
  readonly key: string;
  readonly title: string;
  readonly tabs: readonly string[];
}

/** A caption above the rows that follow it inside a group. */
export interface HeadingRow {
  readonly kind: 'heading';
  readonly title: string;
}

export type MenuRow = PageRow | TabsRow | HeadingRow;

export interface GroupDefinition {
  readonly kind: 'group';
  readonly key: string;
  /** Translation key. */
  readonly title: string;
  readonly rows: readonly MenuRow[];
}

export type ColumnEntry = PageRow | TabsRow | GroupDefinition;

export interface ModuleDefinition {
  readonly key: ModuleKey;
  /** Translation key of the name. */
  readonly title: string;
  readonly icon: AppClientRouteIcon;
  readonly tone: Tone;
  /** The route name of the subsystem's own home page ("Tổng quan"). */
  readonly home: string;
  readonly column: readonly ColumnEntry[];
  /** Reports it owns that have no row in the column: "Tất cả báo cáo" lists them. */
  readonly reportPages?: readonly string[];
  /** Pages it owns that no menu lists (docs/design/cai-dat-gon.md, "Kế toán"). */
  readonly unlisted?: readonly UnlistedPage[];
}

/** A page opened from another page or from a notice: Ctrl+K still finds it, and the column marks the row it sits under. */
export interface UnlistedPage {
  readonly page: string;
  /** Translation key of its name in Ctrl+K. */
  readonly title: string;
  /** The page whose row is marked while it is open. */
  readonly under: string;
}

/** The page "Tất cả báo cáo", every subsystem's way to its reports. */
export const ALL_REPORTS_ROUTE = 'reportsHome';

/**
 * The business pages shown with System settings' menu instead of a subsystem's, beside the settings page each belongs to
 * (`settingsSidebar`).
 */
export const SETTINGS_REGION: Readonly<Record<string, readonly string[]>> = {
  printAdmin: [
    'accountingLetterHeads',
    'accountingLanguages',
    'accountingTermsAndConditions',
  ],
  generalSystemSettings: ['accountingCountries'],
};

const words = (names: string): string[] => names.trim().split(/\s+/);
/** The route names that start with `accounting`, written without it. */
const acc = (names: string): string[] =>
  words(names).map((name) => `accounting${name}`);

const page = (name: string, title?: string): PageRow => ({
  kind: 'page',
  page: name,
  ...(title ? { title } : {}),
});
const also = (name: string): PageRow => ({
  kind: 'page',
  page: name,
  guest: true,
});
const pages = (names: readonly string[]): PageRow[] =>
  names.map((name) => page(name));

const heading = (key: string): HeadingRow => ({
  kind: 'heading',
  title: `moduleMap.headings.${key}`,
});
/** The icon of a group's row in the column. */
const GROUP_ICONS: Readonly<Record<string, AppClientRouteIcon>> = {
  banking: Landmark,
  tax: Percent,
  general: ArrowLeftRight,
  budget: Target,
  reports: ChartColumn,
  setup: Settings2,
  items: Package,
  subscriptions: Repeat,
  valueChanges: TrendingUp,
  maintenance: Wrench,
};

const group = (key: string, rows: readonly MenuRow[]): GroupDefinition => ({
  kind: 'group',
  key,
  title: `moduleMap.groups.${key}`,
  rows,
});

function allReports(module: ModuleKey, category?: string): PageRow {
  return {
    kind: 'page',
    page: ALL_REPORTS_ROUTE,
    guest: true,
    key: 'allReports',
    title: 'moduleMap.entries.allReports',
    icon: ChartColumn,
    // Accounting owns the page: its address needs no word about the subsystem.
    ...(module === 'accounting'
      ? {}
      : {
          query: { module, ...(category ? { category } : {}) },
          match: { module },
        }),
  };
}

export const MODULE_MAP: readonly ModuleDefinition[] = [
  {
    key: 'accounting',
    title: 'catalogs.modules.accounting.title',
    icon: Calculator,
    tone: 'green',
    home: 'accounting',
    column: [
      page('accountingAccounts'),
      also('salesInvoices'),
      also('purchaseInvoices'),
      page('accountingPaymentEntries'),
      page('accountingJournalEntries'),
      group('banking', [
        ...pages(
          acc(
            'BankTransactions BankStatements BankReconciliation BankClearance PaymentRequests BankGuarantees BankReconciliationStatement',
          ),
        ),
        heading('catalogs'),
        ...pages(
          acc(
            'BankAccounts Banks BankTransactionRules BankAccountTypes BankAccountSubtypes BankAccountBalances',
          ),
        ),
      ]),
      group('tax', [
        ...pages(acc('VatReturn TaxStatement')),
        heading('catalogs'),
        ...pages(
          acc(
            'SalesTaxTemplates PurchaseTaxTemplates ItemTaxTemplates TaxCategories TaxRules',
          ),
        ),
      ]),
      group('general', [
        ...pages(
          acc(
            'Reconciliation UnreconcilePayments AutoReconciliations AutoRepeats',
          ),
        ),
        heading('periodEnd'),
        // In the order the month is closed; closing the books is a page of System settings' address.
        ...pages(acc('ProcessDeferred Revaluations PeriodClosings Closing')),
      ]),
      group(
        'budget',
        pages(acc('Budgets CostCenterAllocations BudgetVariance')),
      ),
      group('reports', [
        // The statements of both regimes are named; a company sees its own only (`accounting-framework-routes`).
        ...pages(
          acc(
            'Tt99B01 Tt99B02 Tt99B03 Tt99B01Klt Tt99B02Klt Tt99B03Klt Tt133B01a Tt133B01b Tt133B01Klt Tt133B01Sn Tt133B02 Tt133B02Sn Tt133B03 FinancialNotes DayBook GeneralLedger TrialBalance',
          ),
        ),
        page('accountingAutoEmail', 'moduleMap.entries.autoEmail'),
        allReports('accounting'),
      ]),
      group('setup', [
        {
          kind: 'tabs',
          key: 'accountingSettings',
          title: 'moduleMap.entries.accountingSettings',
          tabs: acc('DefaultAccounts AccountsSettings'),
        },
        page('accountingOpeningInvoices'),
        heading('catalogs'),
        ...pages(
          acc(
            'FiscalYears AccountingPeriods CostCenters Projects AccountingDimensions AccountingDimensionFilters AccountCategories FinanceBooks JournalEntryTemplates ModeOfPayments PaymentTerms PaymentTermsTemplates Currencies',
          ),
        ),
        // The rates and where they are fetched from are the two tabs of one place (`#lib/page-tabs`).
        {
          kind: 'tabs',
          key: 'exchangeRates',
          title: 'moduleMap.entries.exchangeRates',
          tabs: acc('CurrencyExchanges ExchangeRates'),
        },
        page('accountingFinancialReportTemplates'),
        heading('repair'),
        ...pages(
          acc('RepostAccountingLedgers RepostPaymentLedgers LedgerMerges'),
        ),
      ]),
    ],
    unlisted: [
      {
        page: 'accountingChartLoader',
        title: 'moduleMap.entries.loadChart',
        under: 'accountingAccounts',
      },
      {
        page: 'accountingSubmissionQueue',
        title: 'moduleMap.entries.submissionQueue',
        under: 'accountingJournalEntries',
      },
    ],
    reportPages: acc(
      'AssetRegister AssetDepreciationLedger AssetBalances BalanceSheet ProfitAndLoss CashFlow Ratios ReportRuns Tt99B01a Tt99B02a Tt99B03a Tt99B01b Tt99B02b Tt99B03b Tt133F01 AuditBooks AgingReceivable AgingPayable PartyLedger PartySummary ForeignPartyBook ForeignPaymentBook GrossNet Profitability DimensionBalance',
    ).concat(
      // The books of Mua hàng, Kho and Tài sản that are Kế toán's: they show only with it.
      words(
        'purchasingReportJournal stockBook stockSummary stockComparison stockItemVariantReport',
      ),
    ),
  },
  {
    key: 'purchasing',
    title: 'catalogs.modules.purchasing.title',
    icon: ShoppingBasket,
    tone: 'blue',
    home: 'purchasing',
    column: [
      page('materialRequests'),
      {
        kind: 'tabs',
        key: 'purchasingQuotes',
        title: 'moduleMap.entries.quotes',
        tabs: ['purchasingRfqs', 'purchasingQuotations'],
      },
      page('purchaseOrders'),
      page('purchaseReceipts'),
      page('purchaseInvoices'),
      page('purchasingLanded'),
      page('purchasingPayments'),
      page('purchasingPaymentRequests'),
      page('purchasingPayables'),
      page('purchasingSuppliers'),
      page('purchasingReturns'),
      group('items', [also('stockItems'), also('stockItemGroups')]),
      {
        kind: 'tabs',
        key: 'reports',
        title: 'reportsUi.nav',
        tabs: [
          'reportBuyingMoney',
          'reportBuyingIncoming',
          'reportBuyingRequests',
          'reportBuyingUnbilled',
          'reportBuyingPrices',
        ],
      },
      group('setup', [
        page('generalBuyingSettings'),
        heading('catalogs'),
        page('purchasingSupplierGroups'),
        page('purchasingBuyingPlaces'),
      ]),
    ],
    unlisted: [
      {
        page: 'purchasingReportAnalysis',
        title: 'purchasingReports.analysis.title',
        under: 'reportBuyingMoney',
      },
      {
        page: 'purchasingReportComparison',
        title: 'purchasingReports.quotationComparison.title',
        under: 'purchasingQuotations',
      },
    ],
  },
  {
    key: 'sales',
    title: 'catalogs.modules.sales.title',
    icon: ShoppingCart,
    tone: 'orange',
    home: 'sales',
    column: [
      // Project edition: dtvina, the pages of the CRM.
      ...CRM_ROWS,
      // The order of the approved mock (ban-hang-mau.md, Menu): the flow first, the customers after it.
      page('salesQuotations'),
      page('salesOrders'),
      page('salesDeliveryNotes'),
      page('salesInvoices'),
      // Dot 4: the returns have their own list (notes and invoices together), not the invoices narrowed.
      page('salesReturns'),
      page('salesReceipts', 'moduleMap.entries.collections'),
      // Dot 5: what customers owe, by week and by how late (mock cong-no).
      page('salesReceivables'),
      page('salesCustomers'),
      page('accountingDunnings'),
      group('items', pages(words('salesItems salesPriceLists'))),
      group(
        'subscriptions',
        pages(acc('Subscriptions ProcessSubscriptions SubscriptionPlans')),
      ),
      {
        kind: 'tabs',
        key: 'reports',
        title: 'reportsUi.nav',
        tabs: ['reportSalesProfit', 'reportSalesOrders', 'reportSalesDebt'],
      },
      group('setup', [
        page('generalSellingSettings'),
        heading('catalogs'),
        ...pages(
          words(
            'salesCustomerGroups salesItemGroups salesTerritories salesTaxIndustryGroups salesBusinessLocations accountingDunningTypes',
          ),
        ),
      ]),
    ],
    unlisted: [
      {
        page: 'salesPartyLedger',
        title: 'accountingReports.partyLedger.title',
        under: 'reportSalesDebt',
      },
    ],
  },
  {
    key: 'stock',
    title: 'catalogs.modules.stock.title',
    icon: Warehouse,
    tone: 'teal',
    home: 'stock',
    column: [
      // Project edition: dtvina, the goods slips.
      ...SLIP_ROWS,
      page('stockEntries'),
      page('stockCounts'),
      page('stockQualityInspections'),
      page('stockItems'),
      page('stockBatches'),
      page('stockSerialNos'),
      page('stockWarehouses'),
      page('stockPeriods'),
      {
        kind: 'tabs',
        key: 'reports',
        title: 'reportsUi.nav',
        tabs: [
          'reportStockSummary',
          'reportStockLedger',
          'reportStockLots',
          'reportStockLow',
        ],
      },
      group('setup', [
        page('generalStockSettings'),
        page('stockRetailMargins'),
        heading('catalogs'),
        ...pages(
          words(
            'stockItemGroups stockItemAttributes stockUoms stockQualityInspectionTemplates stockQualityInspectionParameters stockQualityInspectionParameterGroups',
          ),
        ),
      ]),
    ],
    unlisted: [
      {
        page: 'stockTraceReport',
        title: 'k57b.trace.title',
        under: 'reportStockLots',
      },
      {
        page: 'stockSerialLedgerReport',
        title: 'k57b.serialLedger.title',
        under: 'stockSerialNos',
      },
      {
        page: 'stockQualityReport',
        title: 'stockQuality.report.title',
        under: 'stockQualityInspections',
      },
    ],
  },
  {
    // Sản xuất (docs/design/san-xuat-ui.md 1): dot 0 has only the set-up; the work orders, job cards and the rest join the column with
    // their dots. The home is the catalogs' module page at `/manufacturing`.
    key: 'manufacturing',
    title: 'catalogs.modules.manufacturing.title',
    icon: Factory,
    tone: 'amber',
    home: 'manufacturing',
    column: [
      page('manufacturingWorkOrders'),
      page('manufacturingJobCards'),
      page('manufacturingTransfers'),
      page('manufacturingEntries'),
      page('manufacturingConsumptions'),
      page('manufacturingCostings'),
      page('manufacturingBoms'),
      // Project edition: dtvina, the inspections and their defects.
      ...QUALITY_ROWS,
      {
        kind: 'tabs',
        key: 'reports',
        title: 'reportsUi.nav',
        tabs: [
          'reportMfgOpen',
          'reportMfgOutput',
          'reportMfgMaterial',
          'reportMfgMachine',
        ],
      },
      group('setup', [
        page('generalManufacturingSettings'),
        page('manufacturingFixedOverheads'),
        heading('catalogs'),
        ...pages(
          words(
            'manufacturingOperations manufacturingRoutings manufacturingWorkstations',
          ),
        ),
      ]),
    ],
  },
  {
    key: 'fixedAssets',
    title: 'moduleMap.fixedAssets',
    icon: Building2,
    tone: 'violet',
    home: 'fixedAssetsHome',
    column: [
      ...pages(acc('Assets AssetMovements AssetShifts')),
      group(
        'valueChanges',
        pages(acc('AssetValueAdjustments AssetCapitalizations')),
      ),
      group(
        'maintenance',
        pages(
          acc(
            'AssetMaintenances MaintenanceLogs AssetRepairs MaintenanceTeams',
          ),
        ).concat(page('assetsReportMaintenanceDue')),
      ),
      {
        kind: 'tabs',
        key: 'reports',
        title: 'reportsUi.nav',
        tabs: ['reportAssetsPlace'],
      },
      group('setup', pages(acc('AssetCategories Locations AssetShiftFactors'))),
    ],
  },
];

export function moduleByKey(key: ModuleKey): ModuleDefinition {
  return MODULE_MAP.find((module) => module.key === key)!;
}

const rowsOf = (module: ModuleDefinition): (PageRow | TabsRow)[] =>
  module.column
    .flatMap((entry) => (entry.kind === 'group' ? entry.rows : [entry]))
    .filter((row): row is PageRow | TabsRow => row.kind !== 'heading');

/** The pages a subsystem owns, home excluded. */
export function ownedPages(module: ModuleDefinition): string[] {
  return [
    ...rowsOf(module).flatMap((row) =>
      row.kind === 'tabs' ? row.tabs : row.guest ? [] : [row.page],
    ),
    ...(module.reportPages ?? []),
    ...(module.unlisted ?? []).map((entry) => entry.page),
  ];
}

/** The row a page with none of its own is under, by route name. */
export const ROW_OF_UNLISTED: ReadonlyMap<string, string> = new Map(
  MODULE_MAP.flatMap((module) =>
    (module.unlisted ?? []).map((entry) => [entry.page, entry.under] as const),
  ),
);

/** The owner of a page, by route name; a subsystem's home belongs to it, "Tất cả báo cáo" to Accounting. */
export const MODULE_OF_ROUTE: ReadonlyMap<string, ModuleDefinition> = new Map(
  MODULE_MAP.flatMap((module) =>
    [
      module.home,
      ...ownedPages(module),
      ...(module.key === 'accounting' ? [ALL_REPORTS_ROUTE] : []),
    ].map((name) => [name, module] as const),
  ),
);

/** Whether a subsystem may show a page: it owns it or has a way in to it. */
export function offersPage(key: ModuleKey, name: string): boolean {
  const module = moduleByKey(key);
  return (
    module.home === name ||
    ownedPages(module).includes(name) ||
    rowsOf(module).some((row) => row.kind === 'page' && row.page === name)
  );
}

/** The page of the menu a matched route trail is on (a record's drawer is on its list's page). */
export function pageOfTrail(names: readonly string[]): string | undefined {
  for (let index = names.length - 1; index >= 0; index -= 1)
    if (MODULE_OF_ROUTE.has(names[index])) return names[index];
  return undefined;
}

/** Whether a matched route trail is one of the pages listed in System settings' menu (`SETTINGS_REGION`). */
export function inSettingsRegion(names: readonly string[]): boolean {
  const region = Object.values(SETTINGS_REGION).flat();
  return names.some((name) => region.includes(name));
}

/**
 * The owner subsystem of a matched route trail, given its route names from the root down; `undefined` outside the
 * business modules. The URL does not say it: `/settings/general/selling` belongs to Bán hàng.
 */
export function moduleOfTrail(
  names: readonly string[],
): ModuleDefinition | undefined {
  // The pages of System settings' menu live under the Accounting module's address.
  if (inSettingsRegion(names)) return undefined;
  const name = pageOfTrail(names);
  return name === undefined ? undefined : MODULE_OF_ROUTE.get(name);
}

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

type PageIndex = ReadonlyMap<string, AppClientRegisteredRoute>;

/** One row as a menu item, or nothing when the viewer may not open its page. */
function rowItem(
  module: ModuleDefinition,
  row: PageRow | TabsRow,
  index: PageIndex,
): RouteNavigationItem | undefined {
  if (row.kind === 'tabs') {
    const open = row.tabs.flatMap((name) => index.get(name) ?? []);
    const target = open[0];
    if (!target) return undefined;
    return {
      route: {
        ...target,
        id: `menu:${module.key}:${row.key}`,
        navigation: { ...target.navigation, title: row.title },
      },
      children: [],
      subsystem: module.key,
      pages: row.tabs,
    };
  }
  const target = index.get(row.page);
  if (!target) return undefined;
  const base = {
    children: [],
    subsystem: module.key,
    pages: [row.page],
    ...(row.query ? { match: row.match ?? row.query } : {}),
  };
  if (!row.guest && !row.title && !row.query) return { ...base, route: target };
  const search = row.query ? `?${new URLSearchParams(row.query)}` : '';
  return {
    ...base,
    route: {
      ...target,
      // A way in has a key of its own, so only the column on screen marks it.
      id: row.guest ? `menu:${module.key}:${row.key ?? row.page}` : target.id,
      path: `${target.path}${search}`,
      navigation: {
        ...target.navigation,
        title: row.title ?? target.navigation?.title ?? '',
        ...(row.icon ? { icon: row.icon } : {}),
      },
    },
  };
}

/** The rows of a group the viewer may open; a caption moves to the first of its rows that is left. */
function groupItems(
  module: ModuleDefinition,
  rows: readonly MenuRow[],
  index: PageIndex,
): RouteNavigationItem[] {
  const items: RouteNavigationItem[] = [];
  let caption: string | undefined;
  for (const row of rows) {
    if (row.kind === 'heading') {
      caption = row.title;
      continue;
    }
    const item = rowItem(module, row, index);
    if (!item) continue;
    items.push(caption ? { ...item, heading: caption } : item);
    caption = undefined;
  }
  return items;
}

function moduleItem(
  module: ModuleDefinition,
  home: AppClientRegisteredRoute | undefined,
  base: AppClientRegisteredRoute,
  children: readonly RouteNavigationItem[],
): RouteNavigationItem {
  const own = home ?? menuRoute(base, module.key, module.title);
  return {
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
    subsystem: module.key,
  };
}

/**
 * The columns of the five subsystems from the pages the viewer may open (`index`, by route name; `homes` the same for the
 * subsystems' homes). A subsystem with none of its own pages is left out, so is an empty group; a group left with one
 * page shows that page in its place.
 */
export function arrangeModules(
  index: PageIndex,
  base: AppClientRegisteredRoute,
): RouteNavigationItem[] {
  return MODULE_MAP.flatMap((module): RouteNavigationItem[] => {
    if (!ownedPages(module).some((name) => index.has(name))) return [];
    // A subsystem switched off shows nowhere, though another may still list one of its pages (`feature-routes`).
    const home = index.get(module.home);
    if (home && 'featureClosed' in home) return [];
    const children = module.column.flatMap((entry): RouteNavigationItem[] => {
      if (entry.kind !== 'group') {
        const item = rowItem(module, entry, index);
        return item ? [item] : [];
      }
      const items = groupItems(module, entry.rows, index);
      if (items.length === 0) return [];
      if (items.length === 1) return [{ ...items[0], heading: undefined }];
      const route = menuRoute(base, `${module.key}-${entry.key}`, entry.title);
      return [
        {
          route: {
            ...route,
            navigation: {
              title: entry.title,
              icon: GROUP_ICONS[entry.key] ?? BookOpen,
              // Its panel's header takes the subsystem's tone.
              ...({ tone: module.tone } as object),
            },
          },
          children: items,
          panel: true,
          subsystem: module.key,
        },
      ];
    });
    // A line sets the groups' rows apart from the pages above them.
    const first = children.findIndex((child) => child.panel);
    if (first > 0) children[first] = { ...children[first], startGroup: true };
    // Somebody who may open none of the subsystem's papers gets no "Tổng quan": it would have nothing to say. The
    // entry then leads to the first page inside, and the home's address moves on to it (`useHomeAway`).
    const overview =
      home && !hasPapers(module, index)
        ? menuRoute(base, module.home, module.title)
        : home;
    return [moduleItem(module, overview, base, children)];
  });
}

/** Pages that list what things are, not what was done. */
const CATALOG_PAGES: ReadonlySet<string> = new Set([
  'stockItems',
  'stockBatches',
  'stockSerialNos',
  'stockWarehouses',
  'salesCustomers',
  'purchasingSuppliers',
]);

/** The groups and tab rows that hold no paper. */
const NO_PAPERS: ReadonlySet<string> = new Set(['items', 'setup', 'reports']);

/** Whether the viewer may open at least one list of papers of a subsystem; Kế toán keeps its overview as it was. */
function hasPapers(module: ModuleDefinition, index: PageIndex): boolean {
  if (module.key === 'accounting') return true;
  const opens = (row: MenuRow): boolean =>
    row.kind === 'tabs'
      ? !NO_PAPERS.has(row.key) && row.tabs.some((name) => index.has(name))
      : row.kind === 'page' &&
        !row.guest &&
        !CATALOG_PAGES.has(row.page) &&
        index.has(row.page);
  return module.column.some((entry) =>
    entry.kind === 'group'
      ? !NO_PAPERS.has(entry.key) && entry.rows.some(opens)
      : opens(entry),
  );
}

/**
 * Every page once, under its owner, grouped as the column groups them: what Ctrl+K and the role editor list. No way in,
 * no narrowed entry and no settings page (System settings lists those).
 */
export function arrangeCatalog(
  index: PageIndex,
  base: AppClientRegisteredRoute,
  settingsPages: ReadonlySet<string>,
): RouteNavigationItem[] {
  const placed = new Set<string>();
  const leaf = (name: string): RouteNavigationItem[] => {
    const route = index.get(name);
    if (!route || settingsPages.has(name) || placed.has(name)) return [];
    placed.add(name);
    return [{ route, children: [] }];
  };
  const owned = new Set(MODULE_MAP.flatMap(ownedPages));
  const region = Object.values(SETTINGS_REGION).flat();
  const unmapped = [...index.keys()].filter(
    (name) =>
      !owned.has(name) &&
      !region.includes(name) &&
      !MODULE_MAP.some((module) => module.home === name) &&
      name !== ALL_REPORTS_ROUTE,
  );
  return MODULE_MAP.flatMap((module): RouteNavigationItem[] => {
    const folder = (
      key: string,
      title: string,
      names: readonly string[],
    ): RouteNavigationItem[] => {
      const items = names.flatMap(leaf);
      return items.length
        ? [
            {
              route: menuRoute(base, `${module.key}-${key}`, title),
              children: items,
            },
          ]
        : [];
    };
    const children = module.column.flatMap((entry) => {
      if (entry.kind === 'tabs') return entry.tabs.flatMap(leaf);
      if (entry.kind === 'page') return entry.guest ? [] : leaf(entry.page);
      const names = entry.rows.flatMap((row) => {
        if (row.kind === 'tabs') return [...row.tabs];
        return row.kind === 'page' && !row.guest ? [row.page] : [];
      });
      if (entry.key === 'reports')
        names.push(
          ...(module.reportPages ?? []),
          ...(module.key === 'accounting' ? [ALL_REPORTS_ROUTE] : []),
        );
      return folder(entry.key, entry.title, names);
    });
    if (module.key === 'accounting')
      children.push(
        ...folder('locale', 'moduleMap.groups.locale', region),
        ...folder('other', 'moduleMap.groups.other', unmapped),
      );
    return children.length
      ? [moduleItem(module, index.get(module.home), base, children)]
      : [];
  });
}
