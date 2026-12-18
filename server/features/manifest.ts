/**
 * The one list of what a project can switch off (docs/design/tat-phan-he.md, .agents/rules/features.md). A subsystem or
 * small item that is not declared here cannot be switched off. Pure data: no import of services.
 */
export const FEATURE_KEYS = [
  'accounting',
  'purchasing',
  'purchaseOrdering',
  'materialRequests',
  'quotations',
  'purchaseReturns',
  'landedCosts',
  'buyingLists',
  'sales',
  'stock',
  'fixedAssets',
  'itemGroup',
  'foreignCurrency',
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
  /**
   * Types that close as well when another part is off, with its own on: by type, the keys it needs (a purchase receipt
   * moves stock). Declare a type here when it is registered.
   */
  readonly typesNeeding?: Readonly<Record<string, readonly FeatureKey[]>>;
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
  /** Client route names that close with it, where neither a type nor a settings item guards the page. */
  readonly routes?: readonly string[];
  /**
   * Its `hiddenFields` are currencies and exchange rates: a write that names one with the value it would have anyway (the
   * company's currency, a rate of 1, nothing) is taken, any other is refused `FOREIGN_CURRENCY_OFF` (features/currency.ts).
   */
  readonly baseCurrencyWrites?: boolean;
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
  'bankAccountBalance',
  'bankTransaction',
  'bankTransactionRule',
  'bankGuarantee',
  'salesTaxesAndChargesTemplate',
  'taxRule',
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
    apiPaths: ['accounting', 'stock/reports/comparison'],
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
      materialRequest: {
        lines: { items: ['expenseAccount', 'costCenter', 'project'] },
      },
      supplierQuotation: {
        lines: { taxes: ['accountHead', 'costCenter', 'accountCurrency'] },
      },
      // The order and the receipt name no cost centre or project without the books.
      purchaseOrder: {
        fields: ['costCenter', 'project'],
        lines: {
          items: ['expenseAccount', 'costCenter', 'project'],
          taxes: ['accountHead', 'costCenter', 'accountCurrency'],
        },
      },
      purchaseReceipt: {
        fields: ['costCenter', 'project'],
        lines: {
          items: ['expenseAccount', 'costCenter', 'project', 'taxShares'],
          charges: ['creditAccount'],
        },
      },
      landedCostVoucher: {
        fields: ['booking'],
        lines: { charges: ['creditAccount', 'costCenter'] },
      },
      // Mua hàng without the books (mua-hang-fields/dot-0-nen.md 2.5): the machine fills every account.
      purchaseInvoice: {
        fields: [
          'creditTo',
          'partyAccountCurrency',
          'cashBankAccount',
          'writeOffAccount',
          'writeOffCostCenter',
          'costCenter',
          'project',
          'isOpening',
          'againstExpenseAccount',
          'useCompanyRoundoffCostCenter',
        ],
        lines: {
          items: [
            // What the server keeps of the entries, account by account.
            'taxShares',
            'stockSpread',
            'expenseAccount',
            'costCenter',
            'project',
            'financeBook',
            'enableDeferredExpense',
            'deferredExpenseAccount',
            'serviceStartDate',
            'serviceEndDate',
            'serviceStopDate',
            'isFixedAsset',
            'assetLocation',
            'assetCategory',
            'wipCompositeAsset',
          ],
          taxes: ['accountHead', 'costCenter', 'project', 'accountCurrency'],
        },
      },
      paymentEntry: {
        fields: [
          'paidFrom',
          'paidTo',
          'paidFromAccountCurrency',
          'paidToAccountCurrency',
          'paidFromAccountType',
          'paidToAccountType',
          'costCenter',
          'project',
          'isOpening',
          'bookAdvancePaymentsInSeparatePartyAccount',
          'reconcileOnAdvancePaymentDate',
          'salesTaxesAndChargesTemplate',
        ],
        lines: {
          references: ['account', 'accountType'],
          deductions: '*',
          taxes: '*',
        },
      },
      paymentRequest: {
        fields: ['costCenter', 'project', 'partyAccountCurrency', 'account'],
      },
      purchaseTaxesAndChargesTemplate: {
        lines: {
          taxes: ['accountHead', 'costCenter', 'project'],
        },
      },
      itemTaxTemplate: { lines: { taxes: ['taxType'] } },
      supplier: { lines: { accounts: '*' } },
      supplierGroup: { lines: { accounts: '*' } },
      bankAccount: { fields: ['companyAccount'] },
      modeOfPayment: { lines: { accounts: '*' } },
    },
    hiddenSettings: {
      stock: ['stockCountShortageAccount', 'stockCountSurplusAccount'],
    },
  },
  {
    key: 'purchasing',
    kind: 'subsystem',
    // The books post underneath when Kế toán is off (dot-0-nen.md 2.1).
    needs: [],
    types: [
      'supplier',
      'supplierGroup',
      'buyingPlace',
      'purchaseOrder',
      'purchaseReceipt',
      'purchaseInvoice',
      'materialRequest',
      'requestForQuotation',
      'supplierQuotation',
      'landedCostVoucher',
    ],
    // A receipt moves stock: with Kho off, goods come in by the invoice alone.
    typesNeeding: {
      materialRequest: ['materialRequests'],
      requestForQuotation: ['quotations'],
      supplierQuotation: ['quotations'],
      purchaseOrder: ['purchaseOrdering'],
      purchaseReceipt: ['stock'],
      landedCostVoucher: ['landedCosts', 'stock'],
      buyingPlace: ['buyingLists'],
    },
    apiPaths: ['purchasing'],
    permissions: [
      'purchasing.reports',
      'purchasing.reconciliation',
      'purchasing.settings',
    ],
    settingsGroups: ['buying'],
    jobs: [],
    aiTools: [],
    printReports: [],
    hiddenFields: { item: { fields: ['isPurchaseItem', 'purchaseUom'] } },
  },
  // "Đặt hàng trước khi nhận": off, goods are received without an order.
  {
    key: 'purchaseOrdering',
    kind: 'item',
    parent: 'purchasing',
    needs: [],
    types: [],
    apiPaths: ['purchasing/orders', 'purchasing/itemFacts'],
    permissions: [],
    settingsGroups: [],
    jobs: [],
    aiTools: [],
    printReports: [],
    hiddenFields: {
      purchaseReceipt: {
        fields: ['orderNumbers'],
        lines: { items: ['purchaseOrder', 'purchaseOrderItem'] },
      },
    },
    // Settings that only compare with an order (docs/design/mua-hang.md).
    hiddenSettings: {
      buying: [
        'poRequired',
        'maintainSameRate',
        'maintainSameRateAction',
        'overrideRateRole',
        'overReceiptAllowance',
        'overReceiptRole',
      ],
    },
  },
  // "Yêu cầu vật tư" with the reorder levels and the nightly reminder. With Kho off it is left for buying only
  // (request.ts) and nothing is reordered (stock feature below).
  {
    key: 'materialRequests',
    kind: 'item',
    parent: 'purchasing',
    needs: ['purchasing'],
    types: [],
    apiPaths: ['purchasing/requests'],
    permissions: [],
    settingsGroups: [],
    jobs: ['reorder'],
    aiTools: [],
    printReports: [],
    hiddenFields: {
      item: { fields: ['leadTimeDays'], lines: { itemReorders: '*' } },
      purchaseOrder: {
        lines: { items: ['materialRequest', 'materialRequestItem'] },
      },
      stockEntry: {
        lines: { items: ['materialRequest', 'materialRequestItem'] },
      },
      requestForQuotation: {
        lines: { items: ['materialRequest', 'materialRequestItem'] },
      },
      supplierQuotation: {
        lines: { items: ['materialRequest', 'materialRequestItem'] },
      },
    },
    hiddenSettings: {
      stock: ['autoReorder', 'reorderTime', 'reorderNotifyRole'],
      buying: ['overOrderAllowance'],
    },
  },
  // "Hỏi và so sánh giá": the request for quotation, the quotations and their comparison.
  {
    key: 'quotations',
    kind: 'item',
    parent: 'purchasing',
    needs: ['purchasing'],
    types: [],
    apiPaths: [
      'purchasing/rfqs',
      'purchasing/quotations',
      'purchasing/requests/*/createRfq',
    ],
    permissions: [],
    settingsGroups: [],
    jobs: [],
    aiTools: [],
    printReports: [],
    hiddenFields: {
      purchaseOrder: {
        lines: { items: ['supplierQuotation', 'supplierQuotationItem'] },
      },
    },
  },
  // "Chi phí mua hàng": cước, bốc xếp, hải quan shared into the goods. What was shared before stays in their value.
  {
    key: 'landedCosts',
    kind: 'item',
    parent: 'purchasing',
    needs: ['purchasing'],
    types: [],
    apiPaths: ['purchasing/landedCosts'],
    routes: ['purchasingLanded', 'purchasingLandedNew', 'purchasingLandedRecord'],
    permissions: [],
    settingsGroups: [],
    jobs: [],
    aiTools: [],
    printReports: [],
    hiddenFields: {
      purchaseReceipt: {
        fields: ['chargeDistributeBy', 'cashConfirmed'],
        lines: { items: ['landedCharge', 'chargeShares'], charges: '*' },
      },
    },
  },
  // "Bảng kê thu mua": buying from people with no invoice (a purchase invoice of kind `buyingList`, with its places, sheets and
  // reports). What was entered before stays; the sheets of an invoice are the purchase invoice's own.
  {
    key: 'buyingLists',
    kind: 'item',
    parent: 'purchasing',
    needs: ['purchasing'],
    types: [],
    apiPaths: ['purchasing/buyingLists'],
    permissions: [],
    settingsGroups: [],
    jobs: [],
    aiTools: [],
    printReports: ['buyingList'],
    hiddenFields: {
      purchaseInvoice: {
        fields: [
          'purchaseKind',
          'sellerName',
          'sellerAddress',
          'sellerIdNumber',
          'sellerPhone',
          'buyingPlace',
          'buyerName',
          'signerName',
          'cashWarning',
        ],
        lines: { items: ['lineNote'] },
      },
      supplier: { fields: ['buyingPlace'] },
    },
  },
  // "Trả hàng cho nhà cung cấp": returning from a receipt or an invoice. What was returned before stays.
  {
    key: 'purchaseReturns',
    kind: 'item',
    parent: 'purchasing',
    needs: ['purchasing'],
    types: [],
    apiPaths: ['purchasing/returns'],
    routes: [
      'purchasingReturns',
      'purchasingReturnsNew',
      'purchasingReturnsRecord',
    ],
    permissions: [],
    settingsGroups: [],
    jobs: [],
    aiTools: [],
    printReports: [],
    hiddenFields: {
      purchaseReceipt: {
        fields: [
          'returnAgainst',
          'returnDocumentNo',
          'collectedBy',
          'progressReturned',
        ],
        lines: {
          items: ['returnAgainstItem', 'returnReason', 'returnedQty'],
        },
      },
      purchaseInvoice: {
        fields: [
          'returnDocumentNo',
          'collectedBy',
          'adjustmentBy',
          'adjustmentReceivedDate',
          'offsetAmount',
          'returnLostVat',
        ],
        lines: { items: ['returnAgainstItem', 'returnReason'] },
      },
    },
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
      'stock.periodClosing',
      'stock.settings',
    ],
    settingsGroups: ['stock'],
    jobs: [],
    aiTools: [],
    printReports: [],
    // Nothing is reordered without stock.
    hiddenFields: {
      requestForQuotation: {
        fields: ['deliveryWarehouse'],
        lines: { items: ['warehouse'] },
      },
      item: { fields: ['leadTimeDays'], lines: { itemReorders: '*' } },
      purchaseInvoice: {
        fields: ['updateStock', 'setWarehouse', 'progressReceived'],
        lines: {
          items: [
            'warehouse',
            'batchNo',
            'purchaseReceipt',
            'purchaseReceiptItem',
          ],
        },
      },
    },
    // Both speak of the goods receipt, which needs Kho.
    hiddenSettings: {
      buying: ['prRequired', 'overReceiptAllowance', 'overReceiptRole'],
      stock: ['autoReorder', 'reorderTime', 'reorderNotifyRole'],
    },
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
  // "Có mua bán bằng ngoại tệ" (docs/design/ngoai-te.md, job 1): used by every subsystem, so it has no parent. It is
  // refused while a foreign account, balance or voucher exists (FeaturesService.blockers).
  {
    key: 'foreignCurrency',
    kind: 'item',
    needs: [],
    types: [],
    // Both are declared elsewhere. `currency` stays readable (every amount asks for the company's own), its page closes by
    // name and the document service refuses its writes.
    typesNeeding: {
      currencyExchange: ['foreignCurrency'],
      exchangeRateRevaluation: ['foreignCurrency'],
    },
    apiPaths: [
      'accounting/exchangeRate',
      'accounting/exchangeRateSource',
      'accounting/exchangeRateRevaluation',
      'accounting/reports/foreignBooks',
      'purchasing/exchangeRate',
    ],
    permissions: [],
    settingsGroups: [],
    jobs: ['revaluation', 'fxRates'],
    aiTools: [],
    printReports: [],
    routes: [
      'accountingExchangeRates',
      'accountingCurrencies',
      'accountingCurrenciesNew',
      'accountingCurrenciesRecord',
      'accountingForeignPartyBook',
      'accountingForeignPaymentBook',
    ],
    baseCurrencyWrites: true,
    hiddenFields: {
      supplierQuotation: {
        fields: ['currency', 'conversionRate'],
        lines: { taxes: ['accountCurrency'] },
      },
      purchaseInvoice: {
        fields: [
          'currency',
          'conversionRate',
          'partyAccountCurrency',
          'priceListCurrency',
          'plcConversionRate',
          'customsExchangeRate',
        ],
        lines: { taxes: ['accountCurrency'] },
      },
      salesInvoice: {
        fields: [
          'currency',
          'conversionRate',
          'partyAccountCurrency',
          'priceListCurrency',
          'plcConversionRate',
        ],
        lines: { taxes: ['accountCurrency'] },
      },
      purchaseOrder: {
        fields: [
          'currency',
          'conversionRate',
          'partyAccountCurrency',
          'priceListCurrency',
          'plcConversionRate',
        ],
        lines: { taxes: ['accountCurrency'] },
      },
      purchaseReceipt: {
        fields: ['currency', 'conversionRate', 'partyAccountCurrency'],
      },
      paymentEntry: {
        fields: [
          'partyCurrency',
          'sourceExchangeRate',
          'targetExchangeRate',
          'paidFromAccountCurrency',
          'paidToAccountCurrency',
        ],
        lines: { references: ['exchangeRate'] },
      },
      journalEntry: {
        fields: ['multiCurrency'],
        lines: { accounts: ['accountCurrency', 'exchangeRate'] },
      },
      journalEntryTemplate: { fields: ['multiCurrency'] },
      paymentRequest: { fields: ['currency', 'partyAccountCurrency'] },
      dunning: { fields: ['currency', 'conversionRate'] },
      bankTransaction: { fields: ['currency'] },
      subscriptionPlan: { fields: ['currency'] },
      customer: { fields: ['defaultCurrency'] },
      supplier: { fields: ['defaultCurrency'] },
      account: { fields: ['accountCurrency'] },
      bankAccount: { fields: ['currency'] },
    },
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
    ((ACCOUNTING_TYPES as readonly string[]).includes(asking) ||
      MONEY_TYPES.includes(asking))
  );
}

/**
 * Payments, terms, banks, purchase tax templates and currencies: Kế toán and Mua hàng both use them, so they close only
 * when both are off.
 */
const MONEY_TYPES: readonly string[] = [
  'paymentEntry',
  'paymentRequest',
  'paymentTerm',
  'paymentTermsTemplate',
  'modeOfPayment',
  'bank',
  'bankAccount',
  'bankAccountType',
  'bankAccountSubtype',
  'purchaseTaxesAndChargesTemplate',
  'itemTaxTemplate',
  'taxCategory',
  'currency',
  'currencyExchange',
];

/** Closed only when every subsystem that uses them is off. */
export const SHARED_TYPES: Readonly<Record<string, readonly FeatureKey[]>> = {
  item: ['stock', 'purchasing', 'sales'],
  uom: ['stock', 'purchasing', 'sales'],
  uomCategory: ['stock', 'purchasing', 'sales'],
  priceList: ['purchasing', 'sales'],
  ...Object.fromEntries(
    MONEY_TYPES.map((key): [string, readonly FeatureKey[]] => [
      key,
      ['accounting', 'purchasing'],
    ]),
  ),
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
