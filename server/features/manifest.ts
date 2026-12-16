/**
 * The one list of what a project can switch off (docs/design/tat-phan-he.md, .agents/rules/features.md). A subsystem or
 * small item that is not declared here cannot be switched off. Pure data: no import of services.
 */
export const FEATURE_KEYS = [
  'accounting',
  'purchasing',
  'sales',
  'stock',
  'fixedAssets',
  'itemGroup',
] as const;

export type FeatureKey = (typeof FEATURE_KEYS)[number];

/** What of a type that stays open is hidden: header fields, and per child table its fields or `'*'` for the whole table. */
export interface HiddenFields {
  readonly fields: readonly string[];
  readonly lines: Readonly<Record<string, readonly string[] | '*'>>;
}

export interface FeatureDefinition {
  readonly key: FeatureKey;
  readonly kind: 'subsystem' | 'item';
  /** A small item's subsystem, for grouping on screen. */
  readonly parent?: FeatureKey;
  /** Switched off when any of these is off. */
  readonly needs: readonly FeatureKey[];
  /** Document types and catalogs only this one uses. A type several subsystems use is in {@link SHARED_TYPES}. */
  readonly types: readonly string[];
  /** API paths after `/api/`, with everything below; `*` is one segment. */
  readonly apiPaths: readonly string[];
  /**
   * `settings` permission items that mean nothing without it: refused to everyone, hidden on the role page. An item a
   * page that stays still asks for (`accounting.settings`: the company) is not listed.
   */
  readonly permissions: readonly string[];
  /** Groups of `/api/settings/:group`. */
  readonly settingsGroups: readonly string[];
  /** Background work that stops, by the name the code asks with (`FeaturesService.isOff`). */
  readonly jobs: readonly string[];
  /** AI tool groups that stop answering (their permission is in `permissions`). */
  readonly aiTools: readonly string[];
  /** Print targets of kind `report`, by key prefix. Document targets follow `types`. */
  readonly printReports: readonly string[];
  /** Fields of types other parts keep that mean nothing without this one (kiem-ke.md, sections 2 and 4). */
  readonly hiddenFields?: Readonly<Record<string, Partial<HiddenFields>>>;
  /** The same for the fields of `/api/settings/:group`, which are not registry types. */
  readonly hiddenSettings?: Readonly<Record<string, readonly string[]>>;
}

const ACCOUNTING_TYPES = [
  'account',
  'costCenter',
  'fiscalYear',
  'accountingPeriod',
  'accountingDimension',
  'accountingDimensionFilter',
  'project',
  'financeBook',
  'journalEntry',
  'journalEntryTemplate',
  'periodClosingVoucher',
  'autoRepeat',
  'paymentEntry',
  'paymentRequest',
  'paymentTerm',
  'paymentTermsTemplate',
  'modeOfPayment',
  'bank',
  'bankAccount',
  'bankAccountType',
  'bankAccountSubtype',
  'bankAccountBalance',
  'bankTransaction',
  'bankTransactionRule',
  'bankGuarantee',
  'salesTaxesAndChargesTemplate',
  'purchaseTaxesAndChargesTemplate',
  'itemTaxTemplate',
  'taxCategory',
  'taxRule',
  'currency',
  'currencyExchange',
  'exchangeRateRevaluation',
  'budget',
  'costCenterAllocation',
  'accountCategory',
  'financialReportTemplate',
  'financialNote',
  'processPaymentReconciliation',
  'processDeferredAccounting',
  'unreconcilePayment',
  'repostAccountingLedger',
  'repostPaymentLedger',
  'ledgerMerge',
] as const;

export const FEATURES: readonly FeatureDefinition[] = [
  {
    key: 'accounting',
    kind: 'subsystem',
    needs: [],
    types: ACCOUNTING_TYPES,
    // `/accounting/*` is closed as a whole; see `ACCOUNTING_OPEN_PATHS`.
    apiPaths: [
      'accounting',
      'stock/reports/comparison',
      'stock/valuation/method-changes/company-valuation',
    ],
    permissions: [
      // The company stays, under `erp.systemSettings` (features/company-access.ts).
      'accounting.settings',
      'accounting.reports',
      'accounting.reconciliation',
      'accounting.bankClearance',
      'accounting.openingInvoices',
      'stock.comparison',
    ],
    settingsGroups: [],
    // Work that makes documents or sends mail. Kept: the fiscal year, the ledger repost and what finishes work begun.
    jobs: [
      'autoReconcile',
      'autoRepeat',
      'subscription',
      'autoEmailReport',
      'bank',
      'revaluation',
      'deferred',
    ],
    aiTools: ['accounting.reports'],
    printReports: [''],
    hiddenFields: {
      item: {
        fields: [
          'enableDeferredRevenue',
          'noOfMonths',
          'enableDeferredExpense',
          'noOfMonthsExp',
        ],
        // Every column of a default row is an account, a cost centre, or a price list or supplier that is closed too.
        lines: { itemDefaults: '*', taxes: '*' },
      },
      itemGroup: { lines: { itemGroupDefaults: '*', taxes: '*' } },
      warehouse: { fields: ['account'] },
      stockEntryType: { fields: ['expenseAccount'] },
      stockEntry: {
        fields: ['project', 'costCenter'],
        lines: {
          items: ['expenseAccount', 'costCenter', 'project'],
          additionalCosts: ['expenseAccount', 'costCenter', 'project'],
        },
      },
      stockReconciliation: {
        fields: [
          'expenseAccount',
          'shortageAccount',
          'surplusAccount',
          'costCenter',
        ],
      },
    },
    hiddenSettings: {
      stock: ['stockCountShortageAccount', 'stockCountSurplusAccount'],
    },
  },
  {
    key: 'purchasing',
    kind: 'subsystem',
    needs: ['accounting'],
    types: ['supplier', 'supplierGroup', 'purchaseInvoice'],
    apiPaths: [],
    permissions: [],
    settingsGroups: ['buying'],
    jobs: [],
    aiTools: [],
    printReports: [],
    hiddenFields: { item: { fields: ['isPurchaseItem'] } },
  },
  {
    key: 'sales',
    kind: 'subsystem',
    needs: ['accounting'],
    types: [
      'customer',
      'customerGroup',
      'territory',
      'marketSegment',
      'industryType',
      'salesInvoice',
      'dunning',
      'dunningType',
      'subscription',
      'subscriptionPlan',
      'processSubscription',
    ],
    apiPaths: ['accounting/dunnings', 'accounting/subscriptions'],
    // The margin off a selling price, which values stock by the Retail method.
    permissions: ['stock.retailMargins'],
    settingsGroups: ['selling'],
    jobs: ['subscription'],
    aiTools: [],
    printReports: [],
    // The selling price becomes a line of a selling price list as the item is added, and those lists close too.
    hiddenFields: {
      item: { fields: ['isSalesItem', 'standardPrice', 'maxDiscount'] },
    },
  },
  {
    key: 'stock',
    kind: 'subsystem',
    needs: [],
    types: [
      'warehouse',
      'batch',
      'stockEntryType',
      'stockEntry',
      'stockReconciliation',
      'stockPeriodClosing',
    ],
    apiPaths: ['stock'],
    permissions: [
      'stock.ledger',
      'stock.comparison',
      'stock.repost',
      'stock.closing',
      'stock.warehouseTypes',
      'stock.valuationPeriods',
      'stock.retailMargins',
      'stock.standardCosts',
      'stock.methodChange',
      'stock.periodClosing',
      'stock.settings',
    ],
    settingsGroups: ['stock'],
    jobs: [],
    aiTools: [],
    printReports: [],
  },
  {
    key: 'fixedAssets',
    kind: 'subsystem',
    needs: ['accounting'],
    types: [
      'asset',
      'assetCategory',
      'location',
      'assetMovement',
      'assetShiftFactor',
      'assetShiftAllocation',
      'assetValueAdjustment',
      'assetCapitalization',
      'maintenanceTeam',
      'assetMaintenance',
      'assetMaintenanceLog',
      'assetRepair',
    ],
    apiPaths: [
      'accounting/assets',
      'accounting/assetCapitalizations',
      'accounting/assetRepairs',
      'accounting/assetDefaults',
      'accounting/assetSchedule',
      'accounting/reports/assets',
    ],
    permissions: [],
    settingsGroups: [],
    jobs: ['assets'],
    aiTools: [],
    printReports: [],
    hiddenFields: {
      item: {
        fields: [
          'isFixedAsset',
          'assetCategory',
          'assetNamingSeries',
          'autoCreateAssets',
          'isGroupedAsset',
        ],
      },
    },
  },
  {
    key: 'itemGroup',
    kind: 'item',
    parent: 'stock',
    needs: [],
    types: ['itemGroup'],
    apiPaths: [],
    permissions: [],
    settingsGroups: [],
    jobs: [],
    aiTools: [],
    printReports: [],

    hiddenFields: {
      item: { fields: ['itemGroup'] },
      stockEntry: { lines: { items: ['itemGroup'] } },
      stockReconciliation: { lines: { items: ['itemGroup'] } },
    },
    hiddenSettings: { stock: ['itemGroup'] },
  },
];

/**
 * Catalogs of Bán hàng and Mua hàng that accounting documents name as a party (payment entry, journal entry). Their own
 * pages close with their subsystem; a picker on an accounting document still offers them.
 */
export const LENT_TO_ACCOUNTING: readonly string[] = [
  'customer',
  'customerGroup',
  'territory',
  'supplier',
  'supplierGroup',
];

/** Whether a picker on `asking` may offer records of the closed `target`. */
export function isLent(asking: string, target: string): boolean {
  return (
    LENT_TO_ACCOUNTING.includes(target) &&
    (ACCOUNTING_TYPES as readonly string[]).includes(asking)
  );
}

/** Closed only when every subsystem that uses them is off. */
export const SHARED_TYPES: Readonly<Record<string, readonly FeatureKey[]>> = {
  item: ['stock', 'purchasing', 'sales'],
  uom: ['stock', 'purchasing', 'sales'],
  uomCategory: ['stock', 'purchasing', 'sales'],
  priceList: ['purchasing', 'sales'],
};

/** Never switched off: printing and the address data every subsystem borrows. */
export const CORE_TYPES: readonly string[] = [
  'language',
  'country',
  'letterHead',
  'printHeading',
  'termsAndConditions',
];

/**
 * What stays open of `/api/accounting` when Kế toán is off: the company, and what forms and home pages of other parts
 * read. Exact paths after `/api/`.
 */
export const ACCOUNTING_OPEN_PATHS: readonly string[] = [
  'accounting/company',
  'accounting/company/countries',
  'accounting/inherited',
  'accounting/homeSummary',
  'accounting/homeWelcome',
  'accounting/controls',
];

/** Path patterns that name a document type in one segment (`:type`): the type decides. */
export const TYPE_PATHS: readonly string[] = [
  'documents/:type',
  'excel/types/:type',
  'print/documents/:type',
  'print/labelKeys/:type',
  'approvals/documents/:type',
  'approvals/types/:type',
  'numbering/types/:type',
  'process/types/:type',
  'work/documents/:type',
  'accounting/invoices/:type',
  'accounting/ledger/entries/:type',
  'accounting/ledger/preview/:type',
  'accounting/dimensions/sources/:type',
];
