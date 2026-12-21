import {
  Calculator,
  Factory,
  ShoppingBasket,
  ShoppingCart,
  Warehouse,
  type LucideIcon,
} from 'lucide-react';

import type { Tone } from '#components/tone';

import {
  CATALOG_CONFIGS,
  CATALOG_SUBSYSTEM,
  type CatalogKey,
  type CatalogModuleKey,
} from './config.js';

/** One catalog as one module's menu opens it; the item and item group have two, over the same data. */
export interface CatalogPlace {
  readonly module: CatalogModuleKey;
  readonly key: CatalogKey;
  /** The list route's name; `<name>New` and `<name>Record` are its children. */
  readonly name: string;
  /** The path under the module's. */
  readonly path: string;
  /**
   * The page sits under a common tab strip (`client/lib/page-tabs.ts`, `headless`): the list draws no head block or
   * description of its own and puts its "Thêm…" button at the right end of the toolbar row.
   */
  readonly headless?: boolean;
}

export interface CatalogGroup {
  /** The navigation group's route name. */
  readonly name: string;
  readonly title: string;
  readonly places: readonly CatalogPlace[];
}

export interface CatalogModule {
  readonly key: CatalogModuleKey;
  readonly icon: LucideIcon;
  readonly tone: Tone;
  readonly groups: readonly CatalogGroup[];
}

const place = (
  module: CatalogModuleKey,
  key: CatalogKey,
  plural: string,
  path: string,
  headless?: boolean,
): CatalogPlace => ({
  module,
  key,
  name: `${module}${plural}`,
  path: `/${path}`,
  ...(headless ? { headless } : {}),
});

/** The two modules and their menu column (docs/design/catalogs.md, "Menu phân hệ"). */
export const CATALOG_MODULES: readonly CatalogModule[] = [
  {
    key: 'sales',
    icon: ShoppingCart,
    tone: 'orange',
    groups: [
      {
        name: 'salesGoods',
        title: 'catalogs.groups.salesGoods',
        places: [
          place('sales', 'item', 'Items', 'items'),
          place('sales', 'itemGroup', 'ItemGroups', 'item-groups'),
          place('sales', 'priceList', 'PriceLists', 'price-lists'),
        ],
      },
      {
        name: 'salesCustomersGroup',
        title: 'catalogs.groups.salesCustomers',
        places: [
          place('sales', 'customer', 'Customers', 'customers'),
          place('sales', 'customerGroup', 'CustomerGroups', 'customer-groups'),
          place('sales', 'territory', 'Territories', 'territories'),
          place('sales', 'marketSegment', 'MarketSegments', 'market-segments'),
          place('sales', 'industryType', 'IndustryTypes', 'industry-types'),
        ],
      },
      // Bán hàng đợt 6: the groups the law rates a direct-method sale by, and the places a sale is made from.
      {
        name: 'salesSetup',
        title: 'catalogs.groups.salesSetup',
        places: [
          place(
            'sales',
            'taxIndustryGroup',
            'TaxIndustryGroups',
            'tax-industry-groups',
          ),
          place(
            'sales',
            'businessLocation',
            'BusinessLocations',
            'business-locations',
          ),
        ],
      },
    ],
  },
  {
    key: 'stock',
    icon: Warehouse,
    tone: 'teal',
    groups: [
      {
        name: 'stockGoods',
        title: 'catalogs.groups.stockGoods',
        places: [
          place('stock', 'item', 'Items', 'items'),
          place('stock', 'itemGroup', 'ItemGroups', 'item-groups'),
          place('stock', 'batch', 'Batches', 'batches'),
          place('stock', 'serialNo', 'SerialNos', 'serial-nos'),
        ],
      },
      {
        name: 'stockSetup',
        title: 'catalogs.groups.stockSetup',
        places: [
          place('stock', 'warehouse', 'Warehouses', 'warehouses'),
          place('stock', 'uom', 'Uoms', 'uoms'),
          place('stock', 'uomCategory', 'UomCategories', 'uom-categories'),
          place(
            'stock',
            'itemAttribute',
            'ItemAttributes',
            'item-attributes',
          ),
          // K57c: the templates and parameters of the quality inspections (closed with the `qualityInspection` switch).
          place(
            'stock',
            'qualityInspectionTemplate',
            'QualityInspectionTemplates',
            'quality-inspection-templates',
          ),
          place(
            'stock',
            'qualityInspectionParameter',
            'QualityInspectionParameters',
            'quality-inspection-parameters',
          ),
          place(
            'stock',
            'qualityInspectionParameterGroup',
            'QualityInspectionParameterGroups',
            'quality-inspection-parameter-groups',
          ),
        ],
      },
    ],
  },
  {
    key: 'accounting',
    icon: Calculator,
    tone: 'green',
    groups: [
      {
        name: 'accountingChart',
        title: 'catalogs.groups.accountingChart',
        places: [
          place('accounting', 'account', 'Accounts', 'accounts'),
          place('accounting', 'costCenter', 'CostCenters', 'cost-centers'),
          place(
            'accounting',
            'accountCategory',
            'AccountCategories',
            'account-categories',
          ),
        ],
      },
      {
        name: 'accountingPeriods',
        title: 'catalogs.groups.accountingPeriods',
        places: [
          place('accounting', 'fiscalYear', 'FiscalYears', 'fiscal-years'),
          place(
            'accounting',
            'accountingPeriod',
            'AccountingPeriods',
            'accounting-periods',
          ),
        ],
      },
      {
        name: 'accountingCurrency',
        title: 'catalogs.groups.accountingCurrency',
        places: [
          place('accounting', 'currency', 'Currencies', 'currencies'),
          place(
            'accounting',
            'currencyExchange',
            'CurrencyExchanges',
            'currency-exchanges',
          ),
          place('accounting', 'financeBook', 'FinanceBooks', 'finance-books'),
        ],
      },
      {
        name: 'accountingDimensions',
        title: 'catalogs.groups.accountingDimensions',
        places: [
          place(
            'accounting',
            'accountingDimension',
            'AccountingDimensions',
            'accounting-dimensions',
          ),
          place(
            'accounting',
            'accountingDimensionFilter',
            'AccountingDimensionFilters',
            'accounting-dimension-filters',
          ),
          place('accounting', 'project', 'Projects', 'projects'),
        ],
      },
      {
        name: 'accountingAssets',
        title: 'catalogs.groups.accountingAssets',
        places: [
          place(
            'accounting',
            'assetCategory',
            'AssetCategories',
            'asset-categories',
          ),
          place('accounting', 'location', 'Locations', 'locations'),
          place(
            'accounting',
            'assetShiftFactor',
            'AssetShiftFactors',
            'asset-shift-factors',
          ),
        ],
      },
      {
        name: 'accountingTerms',
        title: 'catalogs.groups.accountingTerms',
        places: [
          place(
            'accounting',
            'paymentTermsTemplate',
            'PaymentTermsTemplates',
            'payment-terms-templates',
          ),
          place('accounting', 'paymentTerm', 'PaymentTerms', 'payment-terms'),
          place('accounting', 'dunningType', 'DunningTypes', 'dunning-types'),
        ],
      },
      {
        name: 'accountingBanking',
        title: 'catalogs.groups.accountingBanking',
        places: [
          place('accounting', 'bank', 'Banks', 'banks'),
          place('accounting', 'bankAccount', 'BankAccounts', 'bank-accounts'),
          place(
            'accounting',
            'bankAccountType',
            'BankAccountTypes',
            'bank-account-types',
          ),
          place(
            'accounting',
            'bankAccountSubtype',
            'BankAccountSubtypes',
            'bank-account-subtypes',
          ),
          place(
            'accounting',
            'bankAccountBalance',
            'BankAccountBalances',
            'bank-account-balances',
          ),
          place(
            'accounting',
            'bankTransactionRule',
            'BankTransactionRules',
            'bank-transaction-rules',
          ),
          place(
            'accounting',
            'modeOfPayment',
            'ModeOfPayments',
            'modes-of-payment',
          ),
        ],
      },
      {
        name: 'accountingTaxes',
        title: 'catalogs.groups.accountingTaxes',
        places: [
          place(
            'accounting',
            'salesTaxesAndChargesTemplate',
            'SalesTaxTemplates',
            'sales-tax-templates',
          ),
          place(
            'accounting',
            'purchaseTaxesAndChargesTemplate',
            'PurchaseTaxTemplates',
            'purchase-tax-templates',
          ),
          place(
            'accounting',
            'itemTaxTemplate',
            'ItemTaxTemplates',
            'item-tax-templates',
          ),
          place('accounting', 'taxCategory', 'TaxCategories', 'tax-categories'),
          place('accounting', 'taxRule', 'TaxRules', 'tax-rules'),
        ],
      },
      {
        name: 'accountingLocale',
        title: 'catalogs.groups.accountingLocale',
        places: [
          place(
            'accounting',
            'termsAndConditions',
            'TermsAndConditions',
            'terms-and-conditions',
            true,
          ),
          place(
            'accounting',
            'letterHead',
            'LetterHeads',
            'letter-heads',
            true,
          ),
          place(
            'accounting',
            'printHeading',
            'PrintHeadings',
            'print-headings',
            true,
          ),
          place('accounting', 'language', 'Languages', 'languages'),
          place('accounting', 'country', 'Countries', 'countries'),
        ],
      },
      {
        name: 'accountingTemplates',
        title: 'catalogs.groups.accountingTemplates',
        places: [
          place(
            'accounting',
            'journalEntryTemplate',
            'JournalEntryTemplates',
            'journal-entry-templates',
          ),
          place(
            'accounting',
            'financialReportTemplate',
            'FinancialReportTemplates',
            'financial-report-templates',
          ),
          place(
            'accounting',
            'subscriptionPlan',
            'SubscriptionPlans',
            'subscription-plans',
          ),
        ],
      },
    ],
  },
  {
    key: 'purchasing',
    icon: ShoppingBasket,
    tone: 'blue',
    groups: [
      {
        name: 'purchasingParties',
        title: 'catalogs.groups.purchasingSuppliers',
        places: [
          place('purchasing', 'supplier', 'Suppliers', 'suppliers'),
          place(
            'purchasing',
            'supplierGroup',
            'SupplierGroups',
            'supplier-groups',
          ),
          place('purchasing', 'buyingPlace', 'BuyingPlaces', 'buying-places'),
        ],
      },
    ],
  },
  // Sản xuất, dot 0: the two catalogs of the set-up. The documents (dots 1 to 6) have their own routes.
  {
    key: 'manufacturing',
    icon: Factory,
    tone: 'amber',
    groups: [
      {
        name: 'manufacturingSetup',
        title: 'catalogs.groups.manufacturingSetup',
        places: [
          place(
            'manufacturing',
            'operation',
            'Operations',
            'operations',
          ),
          place(
            'manufacturing',
            'workstation',
            'Workstations',
            'workstations',
          ),
          place('manufacturing', 'routing', 'Routings', 'routings'),
        ],
      },
    ],
  },
];

export function catalogModule(key: CatalogModuleKey): CatalogModule {
  return CATALOG_MODULES.find((module) => module.key === key)!;
}

/**
 * Catalogs that stand in the module's Chứng từ and Tự động groups, not among the Danh mục (shell.md, "Nhóm Kế toán"): ERPNext
 * keeps the subscription with the invoicing documents and the auto repeat among the automation tools. They have a place so
 * that a link, a notice and a search result can open them.
 */
export const AUTO_REPEAT_PLACE: CatalogPlace = place(
  'accounting',
  'autoRepeat',
  'AutoRepeats',
  'auto-repeats',
);
/** The team and the maintenance of an asset (F100): pages of the group "Tài sản cố định", placed by `routes.ts` like the auto repeat. */
export const MAINTENANCE_TEAM_PLACE: CatalogPlace = place(
  'accounting',
  'maintenanceTeam',
  'MaintenanceTeams',
  'maintenance-teams',
);
export const ASSET_MAINTENANCE_PLACE: CatalogPlace = place(
  'accounting',
  'assetMaintenance',
  'AssetMaintenances',
  'asset-maintenances',
);
export const SUBSCRIPTION_PLACE: CatalogPlace = place(
  'accounting',
  'subscription',
  'Subscriptions',
  'subscriptions',
);

/** The Thuyết minh of a year: its own route sits with the statements of Circular 133 (catalogs/routes.ts), not among the catalogs. */
export const FINANCIAL_NOTE_PLACE: CatalogPlace = place(
  'accounting',
  'financialNote',
  'FinancialNotes',
  'reports/financial-notes',
);

/** The places of the catalogs switched on and usable, in menu order. */
export const CATALOG_PLACES: readonly CatalogPlace[] = [
  ...CATALOG_MODULES.flatMap((module) =>
    module.groups.flatMap((group) => group.places),
  ),
  AUTO_REPEAT_PLACE,
  SUBSCRIPTION_PLACE,
  FINANCIAL_NOTE_PLACE,
  MAINTENANCE_TEAM_PLACE,
  ASSET_MAINTENANCE_PLACE,
].filter((item) => {
  const config = CATALOG_CONFIGS[item.key];
  // A catalog still `pending` has no route, so no menu entry, home card or link.
  return config !== undefined && !config.pending;
});

/** A type's places, its own subsystem's first: the order a link tries them in. */
export function placesOf(key: CatalogKey): readonly CatalogPlace[] {
  const home = CATALOG_SUBSYSTEM[key];
  return CATALOG_PLACES.filter((item) => item.key === key).sort(
    (a, b) => Number(b.module === home) - Number(a.module === home),
  );
}
