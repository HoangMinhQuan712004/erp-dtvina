/**
 * The one list of what a project can switch off (docs/design/tat-phan-he.md, .agents/rules/features.md). A subsystem or
 * small item that is not declared here cannot be switched off. Pure data: no import of services.
 */
import { activeSwitchedOn } from './project.js';
// Project edition: dtvina, the keys of its own papers.
import { DTV_FEATURES, DTV_KEYS } from '../project/feature-items.js';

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
  'salesQuotes',
  'salesOrdering',
  'salesPos',
  'salesTaxLocations',
  'stock',
  'periodValuation',
  'fixedAssets',
  'assetMaintenance',
  'itemGroup',
  'foreignCurrency',
  'itemBarcodes',
  'itemVariants',
  'serialNumbers',
  'batchExpiry',
  'traceability',
  'qualityInspection',
  'assetStock',
  'manufacturing',
  'fullEntry',
  ...DTV_KEYS,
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
  /**
   * "Mặc định tắt" (docs/design/loai-cong-ty-plan.md, đợt 1): off until an administrator switches it on, on a new installation
   * and on a running one alike. The keys switched on are kept in `featureToggles.enabled`; every other key is kept in
   * `disabled` when it is off. A migration that adds such a key writes `enabled` for an installation that already uses it.
   */
  readonly startsOff?: true;
  /** Only a project's ceiling closes it (`features.disabled`): it has no row on "Phân hệ và tính năng" and no way to switch it back. */
  readonly projectOnly?: true;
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
    // The period costing of Sản xuất (giá thành kỳ 154, its books and the fixed-overhead marks) reads the books: it closes here.
    apiPaths: [
      'accounting',
      'stock/reports/comparison',
      'manufacturing/costings',
      'manufacturing/fixedOverheads',
    ],
    routes: ['manufacturingFixedOverheads'],
    permissions: [
      'manufacturing.fixedOverheads',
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
      'assetBooks',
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
          // Only the purchase invoice makes a card by itself (the fixed-asset flag stays: the card asks for it). The category
          // carries the accounts, so it goes with the books.
          'assetCategory',
          'assetNamingSeries',
          'autoCreateAssets',
          'isGroupedAsset',
        ],
        // Every column of a default row is an account, a cost centre, or a price list or supplier that is closed too.
        lines: { itemDefaults: '*', taxes: '*' },
      },
      // The assets without the books (docs/design/tai-san-khong-ke-toan.md, 4.2 to 4.7): what carries a value, a depreciation
      // or an account. A card keeps its name, place, holder, dates, maintenance and insurance.
      asset: {
        fields: [
          'assetType',
          'costCenter',
          'disposalDate',
          'journalEntryForScrap',
          'calculateDepreciation',
          'isFullyDepreciated',
          'netPurchaseAmount',
          'purchaseAmount',
          'additionalAssetCost',
          'totalAssetCost',
          'valueAdjustmentAmount',
          'valueAfterDepreciation',
          'openingAccumulatedDepreciation',
          'openingNumberOfBookedDepreciations',
          'depreciationMethod',
          'totalNumberOfDepreciations',
          'frequencyOfDepreciation',
          'nextDepreciationDate',
          'defaultFinanceBook',
          'deprEntryPostingStatus',
          'bookedFixedAsset',
          'splitFrom',
          'assetQuantity',
        ],
        lines: { financeBooks: '*' },
      },
      assetCategory: {
        fields: ['enableCwipAccounting', 'nonDepreciableCategory'],
        lines: { financeBooks: '*', accounts: '*' },
      },
      assetRepair: {
        fields: [
          'capitalizeRepairCost',
          'increaseInAssetLife',
          'assetValueUpdated',
          'costCenter',
          'project',
        ],
        lines: { invoices: '*' },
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
      // The delivery note's cost account, centre and project are the books' words (docs/design/ban-hang-fields/dot-2-giao-hang.md 9).
      deliveryNote: {
        lines: { items: ['expenseAccount', 'costCenter', 'project'] },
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
      // The company bank account a payment from the party starts with is the books' own; the payment form names its source itself.
      supplier: { fields: ['defaultBankAccount'], lines: { accounts: '*' } },
      supplierGroup: { lines: { accounts: '*' } },
      customer: { fields: ['defaultBankAccount'], lines: { accounts: '*' } },
      customerGroup: { lines: { accounts: '*' } },
      salesTaxesAndChargesTemplate: {
        lines: { taxes: ['accountHead', 'costCenter', 'project'] },
      },
      // Bán hàng without the books (docs/design/ban-hang-tron-ven.md): the machine fills every account.
      salesInvoice: {
        fields: [
          'debitTo',
          'partyAccountCurrency',
          'costCenter',
          'isOpening',
          'againstIncomeAccount',
          'additionalDiscountAccount',
          'useCompanyRoundoffCostCenter',
        ],
        lines: {
          items: [
            'incomeAccount',
            'costCenter',
            'financeBook',
            'discountAccount',
            'enableDeferredRevenue',
            'deferredRevenueAccount',
            'serviceStartDate',
            'serviceEndDate',
            'serviceStopDate',
            'isFixedAsset',
            'asset',
            'assetGrossValue',
            'assetValueAfterDepreciation',
            // Bán hàng dot 3: the account of the cost of what the invoice takes out.
            'expenseAccount',
          ],
          // The row's description is the machine's too ("Thuế GTGT", invoice-rules.ts): no account is named to be described by.
          taxes: [
            'accountHead',
            'costCenter',
            'accountCurrency',
            'description',
          ],
        },
      },
      bankAccount: { fields: ['companyAccount'] },
      modeOfPayment: { lines: { accounts: '*' } },
      // Sản xuất dot 0 (dot-0-nen.md): the parts of a station's hourly cost split by account, its normal capacity and its cost account.
      workstation: {
        fields: [
          'hourRateElectricity',
          'hourRateConsumable',
          'hourRateRent',
          'hourRateLabour',
          'operatingComponentAccountId',
          'normalCapacityHours',
        ],
      },
      // Sản xuất dot 1 (dot-1-bom.md, decision 7): money of a BOM. Still computed and stored; only read and client writes are cut.
      // The routing's rows carry a station's hourly rate and the cost made from it: money, hidden with the books.
      routing: { lines: { operations: ['hourRate', 'operatingCost'] } },
      // The total ("Giá thành") and the money of a finished goods receipt stay with Kế toán off: the owner's mocks draw them, and the
      // price group "Giá và chi phí" alone decides who reads them.
      bom: {
        fields: ['currency', 'rawMaterialCost', 'operatingCost'],
        lines: {
          items: ['rate', 'amount'],
          operations: ['hourRate', 'operatingCost'],
        },
      },
      // Sản xuất dot 2 (dot-2-lenh-san-xuat.md): the costs of a work order and the rate and hour rate of its rows.
      workOrder: {
        fields: [
          'plannedOperatingCost',
          'actualOperatingCost',
          'additionalOperatingCost',
          'totalOperatingCost',
        ],
        lines: {
          items: ['rate'],
          operations: [
            'hourRate',
            'plannedOperatingCost',
            'actualOperatingCost',
          ],
        },
      },
      // Dots 3 to 6: the money of the papers, of the job card's hour and of the period costing (with Kế toán off the costing is closed).
      // A material issue keeps its cost with Kế toán off: it is the stock's own valuation, and the price group "Giá và chi phí"
      // alone decides who reads it (the owner's mock `xem-xuat-nguyen-lieu`).
      manufactureConsumption: {
        fields: ['totalAmount'],
        lines: { items: ['rate', 'amount'] },
      },
      // The machines' hours and the material already consumed stay, for the price group: the strip under the lines of an
      // entry adds its own material, that consumption, the hours and the extra costs up to the value the stock came in at.
      manufactureEntry: {
        fields: ['rate', 'totalOutgoingValue', 'totalAdditionalCosts'],
        lines: { costs: ['expenseAccountId'] },
      },
      jobCard: { fields: ['hourRate'] },
    },
    hiddenSettings: {
      stock: ['stockCountShortageAccount', 'stockCountSurplusAccount'],
      manufacturing: ['defaultOperatingCostAccountId'],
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
    apiPaths: ['purchasing', 'reports/buying-money', 'reports/buying-incoming', 'reports/buying-requests', 'reports/buying-unbilled', 'reports/buying-prices',],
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
    apiPaths: [
      'purchasing/orders',
      'purchasing/itemFacts',
      'purchasing/lineStock', 'reports/buying-incoming',],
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
    apiPaths: ['purchasing/requests', 'reports/buying-requests',],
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
      'purchasing/reports/quotationComparison',
    ],
    // The report compares nothing while there are no quotations: its page and its row go with them.
    routes: ['purchasingReportComparison'],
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
    routes: [
      'purchasingLanded',
      'purchasingLandedNew',
      'purchasingLandedRecord',
    ],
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
    // The books post underneath when Kế toán is off (docs/design/ban-hang-tron-ven.md, "Đã hẹn với chủ"), as Mua hàng does.
    needs: [],
    types: [
      'customer',
      'customerGroup',
      'territory',
      'quotation',
      'salesOrder',
      'deliveryNote',
      'salesInvoice',
      'dunning',
      'dunningType',
      'subscription',
      'subscriptionPlan',
      'processSubscription',
    ],
    // Dunning letters and subscriptions post and mail through the books: they close with Kế toán too. The quotation and the
    // order close with their own switches, and the delivery note moves stock (docs/design/ban-hang-fields/dot-0-nen.md 1).
    typesNeeding: {
      quotation: ['salesQuotes'],
      salesOrder: ['salesOrdering'],
      deliveryNote: ['stock'],
      dunning: ['accounting'],
      dunningType: ['accounting'],
      subscription: ['accounting'],
      subscriptionPlan: ['accounting'],
      processSubscription: ['accounting'],
    },
    // `accounting/*` closes with Kế toán; dunnings and subscriptions close with Bán hàng as well.
    apiPaths: [
      'sales',
      'sales/quotations',
      'sales/orders',
      'sales/deliveries',
      'sales/invoices',
      'sales/returns',
      'accounting/dunnings',
      'accounting/subscriptions', 'reports/sales-profit', 'reports/sales-orders', 'reports/sales-debt',],
    // The margin off a selling price, which values stock by the Retail method.
    permissions: ['stock.retailMargins', 'sales.reports', 'sales.settings'],
    settingsGroups: ['selling'],
    jobs: ['subscription'],
    aiTools: [],
    printReports: [],
    // The selling price becomes a line of a selling price list as the item is added, and those lists close too.
    hiddenFields: {
      item: { fields: ['isSalesItem', 'standardPrice'] },
    },
  },
  // "Báo giá": off, an order (or a delivery, or an invoice) is made without one. Quotations are the first step of the chain
  // (docs/design/ban-hang.md 2); the key is not `quotations`, which is the buying side's request for quotation.
  {
    key: 'salesQuotes',
    kind: 'item',
    parent: 'sales',
    needs: ['sales'],
    types: [],
    apiPaths: ['sales/quotations'],
    permissions: [],
    settingsGroups: [],
    jobs: ['quotationExpiry'],
    aiTools: [],
    printReports: [],
    // Only the setting that speaks of a quotation.
    hiddenSettings: { selling: ['allowOrderFromExpiredQuotation'] },
  },
  // "Đặt hàng trước khi giao": off, goods are delivered and invoiced without an order.
  {
    key: 'salesOrdering',
    kind: 'item',
    parent: 'sales',
    needs: ['sales'],
    types: [],
    apiPaths: ['sales/orders', 'reports/sales-orders',],
    permissions: [],
    settingsGroups: [],
    jobs: [],
    aiTools: [],
    printReports: [],
    // Settings that only compare with an order.
    hiddenSettings: {
      selling: [
        'soRequired',
        'skipDeliveryNoteForServiceItems',
        'allowAgainstMultiplePo',
      ],
    },
  },
  // "Thu tiền luôn tại quầy" (ERPNext `is_pos`): a sales invoice paid on the spot, with the source of the money. What was entered before
  // stays in the data; the receipt of money later (`salesPaymentEntry`) is not this.
  {
    key: 'salesPos',
    kind: 'item',
    parent: 'sales',
    needs: ['sales'],
    types: [],
    apiPaths: ['sales/invoicePaymentSources'],
    permissions: [],
    settingsGroups: [],
    jobs: [],
    aiTools: [],
    printReports: [],
    hiddenFields: {
      salesInvoice: { fields: ['isPos', 'paymentSource'] },
    },
  },
  // "Nhóm ngành thuế và địa điểm kinh doanh" (Bán hàng đợt 6): the tax industry groups with their rates, the places a sale is made from,
  // the item's and the line's group, the invoice's and the note's place. Switched off, the invoice no longer fills or checks either
  // (`sales/tax-location.ts`, `sales/delivery.ts`). Keep it on for a company that pays VAT by the direct method (`taxMode = plain` needs a group).
  {
    key: 'salesTaxLocations',
    kind: 'item',
    parent: 'sales',
    needs: ['sales'],
    types: ['taxIndustryGroup', 'businessLocation'],
    apiPaths: [],
    permissions: [],
    settingsGroups: [],
    jobs: [],
    aiTools: [],
    printReports: [],
    hiddenFields: {
      item: { fields: ['taxIndustryGroup'] },
      salesInvoice: {
        fields: ['businessLocation'],
        lines: { items: ['taxIndustryGroup'] },
      },
      deliveryNote: { fields: ['businessLocation'] },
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
    ],
    // The delivery note of Bán hàng moves stock.
    apiPaths: ['stock', 'sales/deliveries', 'reports/stock-summary', 'reports/stock-ledger', 'reports/stock-lots', 'reports/stock-low',],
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
      // Bán hàng dot 3: an invoice that takes the goods out needs the warehouse.
      salesInvoice: {
        fields: ['updateStock', 'setWarehouse', 'costOfGoods'],
        lines: {
          items: [
            'warehouse',
            'batchNo',
            'serialNo',
            'incomingRate',
            'deliveredQty',
            'expenseAccount',
          ],
        },
      },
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
      // The delivery note is the stock side of selling.
      selling: [
        'dnRequired',
        'skipDeliveryNoteForServiceItems',
        'overDeliveryAllowance',
        'overDeliveryRole',
      ],
      stock: ['autoReorder', 'reorderTime', 'reorderNotifyRole'],
    },
  },
  // "Chốt giá theo kỳ": the closing of an average price by month, quarter or year (`stockValuationPeriods`, Cuối kỳ kho) and the voucher
  // that carries the counted stock over at the end of a period (`stockPeriodClosing`, a company that keeps stock by `periodic`). Cannot be
  // switched off while the company or an item uses a method that waits for the close (`PERIOD_METHOD_IN_USE`).
  {
    key: 'periodValuation',
    kind: 'item',
    parent: 'stock',
    needs: ['stock'],
    types: ['stockPeriodClosing'],
    apiPaths: ['stock/valuation/periods', 'stock/period-closings'],
    permissions: ['stock.valuationPeriods', 'stock.periodClosing'],
    settingsGroups: [],
    jobs: ['stockPeriod'],
    aiTools: [],
    printReports: [],
    routes: ['stockPeriods'],
  },
  {
    key: 'fixedAssets',
    kind: 'subsystem',
    // Equipment is looked after without the books (docs/design/tai-san-khong-ke-toan.md): cards and movements stay (maintenance and
    // repairs are the small item `assetMaintenance`); what carries a value, a depreciation or an account closes with `accounting` (`typesNeeding`, the
    // accounting entry's `hiddenFields`, `routes` and `jobs`).
    needs: [],
    types: ['asset', 'assetCategory', 'location', 'assetMovement'],
    typesNeeding: {
      assetShiftFactor: ['accounting'],
      assetShiftAllocation: ['accounting'],
      assetValueAdjustment: ['accounting'],
      assetCapitalization: ['accounting'],
    },
    // `assets` holds the cards' own endpoints; the ones that book, value or depreciate stay under `accounting/…`, which closes
    // as a whole, and are listed here too so they close with Tài sản when Kế toán is on.
    apiPaths: [
      'assets',
      'accounting/assets',
      'accounting/assetCapitalizations',
      'accounting/assetSchedule',
      'accounting/reports/assets', 'reports/assets-place',],
    // `assets.reports` stays open without Kế toán, so it is not listed here.
    permissions: [],
    settingsGroups: [],
    // The maintenance job is `assets`, in `assetMaintenance`; the depreciation job is `assetBooks`, in the accounting entry.
    jobs: [],
    aiTools: [],
    printReports: [],
    // Only a fixed-asset item is looked at by Tài sản (the card asks for one); the rest of its columns act in the purchase invoice.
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
  // "Bảo trì và sửa chữa": maintenance teams, the schedules of a card, their logs, repairs, the due-date report and the nightly job that
  // marks a card "in maintenance". What was entered stays in the data.
  {
    key: 'assetMaintenance',
    kind: 'item',
    parent: 'fixedAssets',
    needs: ['fixedAssets'],
    types: [
      'maintenanceTeam',
      'assetMaintenance',
      'assetMaintenanceLog',
      'assetRepair',
    ],
    apiPaths: [
      'accounting/assetRepairs',
      'assets/reports/maintenanceDue',
      'assets/reports/options/maintenanceTeam',
    ],
    permissions: [],
    settingsGroups: [],
    jobs: ['assets'],
    aiTools: [],
    printReports: [],
    routes: ['assetsReportMaintenanceDue'],
    hiddenFields: {
      asset: { fields: ['maintenanceRequired'] },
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
    startsOff: true,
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
  // K57a "Mã vạch" (docs/design/kho-fields/k5-k6-ma-vach-se-ri-bien-the.md part 1): the codes of an item and the scan box of the four
  // vouchers. It starts off. Switching it off hides; the codes stay in the data (owner, 2026-12-18, answer 2 of kho-ui-k57.md).
  {
    key: 'itemBarcodes',
    kind: 'item',
    parent: 'stock',
    startsOff: true,
    needs: ['stock'],
    types: [],
    apiPaths: ['stock/scan'],
    permissions: [],
    settingsGroups: [],
    jobs: [],
    aiTools: [],
    printReports: [],
    hiddenFields: {
      item: { lines: { barcodes: '*' } },
      stockEntry: { lines: { items: ['barcode', 'hasItemScanned'] } },
      stockReconciliation: {
        fields: ['scanMode'],
        lines: { items: ['barcode', 'hasItemScanned'] },
      },
      purchaseReceipt: { lines: { items: ['barcode', 'hasItemScanned'] } },
      purchaseInvoice: { lines: { items: ['barcode', 'hasItemScanned'] } },
    },
    hiddenSettings: { stock: ['showBarcodeField'] },
  },
  // K57a "Biến thể" (part 5): templates, attributes and the variants made from them, by attribute only. It starts off and cannot be
  // switched off while a template still has variants (`VARIANTS_IN_USE`, FeaturesService.blockers).
  {
    key: 'itemVariants',
    kind: 'item',
    parent: 'stock',
    startsOff: true,
    needs: ['stock'],
    types: ['itemAttribute'],
    apiPaths: ['stock/variants'],
    permissions: [],
    settingsGroups: [],
    jobs: [],
    aiTools: [],
    printReports: [],
    routes: ['stockItemVariantReport'],
    hiddenFields: {
      item: {
        fields: ['hasVariants', 'variantOf', 'variantBasedOn'],
        lines: { variantAttributes: '*' },
      },
    },
    hiddenSettings: {
      stock: [
        'doNotUpdateVariants',
        'allowRenameAttributeValue',
        'allowDifferentUom',
      ],
    },
  },
  // K57b "Số sê-ri" (part 2): the serial numbers of an item, the line field that carries them and the Sổ sê-ri report. It starts off and
  // cannot be switched off while serials are in stock or a draft voucher names them (`SERIALS_IN_USE`, FeaturesService.blockers).
  {
    key: 'serialNumbers',
    kind: 'item',
    parent: 'stock',
    startsOff: true,
    needs: ['stock'],
    types: ['serialNo'],
    apiPaths: ['stock/serials', 'stock/trace/serial-ledger'],
    permissions: [],
    settingsGroups: [],
    jobs: [],
    aiTools: [],
    printReports: [],
    routes: [
      'stockSerialLedgerReport',
      'stockSerialNos',
      'stockSerialNosNew',
      'stockSerialNosRecord',
    ],
    hiddenSettings: { stock: ['pickSerialBy'] },
    hiddenFields: {
      item: { fields: ['hasSerialNo', 'warrantyPeriod'] },
      stockEntry: { lines: { items: ['serialNo'] } },
      stockReconciliation: { lines: { items: ['serialNo'] } },
      purchaseReceipt: { lines: { items: ['serialNo'] } },
      purchaseInvoice: { lines: { items: ['serialNo'] } },
      deliveryNote: { lines: { items: ['serialNo'] } },
      salesInvoice: { lines: { items: ['serialNo'] } },
    },
  },
  // K57b "Hạn dùng" (part 3): the dates of a batch, the shelf life of an item, the suggestion of the batch that expires first and the
  // refusal of an expired batch. The batch itself is the core of Kho and stays. It starts off and cannot be switched off while a batch
  // with an expiry date still holds stock (`EXPIRY_IN_USE`).
  {
    key: 'batchExpiry',
    kind: 'item',
    parent: 'stock',
    startsOff: true,
    needs: ['stock'],
    types: [],
    apiPaths: ['stock/batch-expiry', 'stock/trace/expiry', 'reports/stock-lots'],
    permissions: [],
    settingsGroups: [],
    jobs: [],
    aiTools: [],
    printReports: [],
    routes: [
      'stockBatchExpiryReport',
      'reportStockLots',
      'stockBatches',
      'stockBatchesNew',
      'stockBatchesRecord',
    ],
    hiddenSettings: { stock: ['pickBatchBy', 'batchExpiryAlertDays'] },
    hiddenFields: {
      item: {
        fields: ['hasExpiryDate', 'shelfLifeInDays', 'createNewBatch'],
      },
      batch: { fields: ['manufacturingDate', 'expiryDate', 'supplier'] },
      stockEntry: { lines: { items: ['manufacturingDate', 'expiryDate'] } },
      manufactureEntry: { fields: ['manufacturingDate', 'expiryDate'] },
      purchaseReceipt: {
        lines: { items: ['manufacturingDate', 'expiryDate'] },
      },
      purchaseInvoice: {
        lines: { items: ['manufacturingDate', 'expiryDate'] },
      },
    },
  },
  // K57b "Truy vết" (part 4): the trace of a batch or a serial through the vouchers that moved it. Its report needs serials or batches;
  // the batches are always there, so it needs only Kho (`needs` has no "or"; k5-k6 "Điều phối đã chốt" 4).
  {
    key: 'traceability',
    kind: 'item',
    parent: 'stock',
    startsOff: true,
    needs: ['stock'],
    types: [],
    apiPaths: ['stock/trace/trace'],
    permissions: [],
    settingsGroups: [],
    jobs: [],
    aiTools: [],
    printReports: [],
    routes: ['stockTraceReport'],
  },
  // K57c "Kiểm tra chất lượng" (docs/design/kho-fields/k7-chat-luong-chot-ky-tai-san.md, part A): the inspection, the parameters and
  // templates it reads, the report, the flags of an item, the column on the rows of a receipt, an invoice and a stock entry, and the gate
  // that holds a voucher until its rows are inspected. It starts off and posts nothing, so it needs neither Kế toán nor anything beyond
  // Kho. Switched off, the data stays and the gate is open.
  {
    key: 'qualityInspection',
    kind: 'item',
    parent: 'stock',
    startsOff: true,
    needs: ['stock'],
    types: [
      'qualityInspection',
      'qualityInspectionParameterGroup',
      'qualityInspectionParameter',
      'qualityInspectionTemplate',
    ],
    apiPaths: ['stock/quality'],
    permissions: [],
    settingsGroups: [],
    jobs: [],
    aiTools: [],
    printReports: [],
    routes: [
      'stockQualityInspections',
      'stockQualityInspectionsNew',
      'stockQualityInspectionsRecord',
      'stockQualityInspectionTemplates',
      'stockQualityInspectionTemplatesNew',
      'stockQualityInspectionTemplatesRecord',
      'stockQualityInspectionParameters',
      'stockQualityInspectionParametersNew',
      'stockQualityInspectionParametersRecord',
      'stockQualityInspectionParameterGroups',
      'stockQualityInspectionParameterGroupsNew',
      'stockQualityInspectionParameterGroupsRecord',
      'stockQualityReport',
    ],
    hiddenSettings: {
      stock: [
        'actionIfQualityInspectionIsNotSubmitted',
        'actionIfQualityInspectionIsRejected',
        'allowToMakeQualityInspectionAfterPurchaseOrDelivery',
      ],
    },
    hiddenFields: {
      item: {
        fields: [
          'inspectionRequiredBeforePurchase',
          'inspectionRequiredBeforeDelivery',
          'qualityInspectionTemplate',
        ],
      },
      stockEntry: {
        fields: ['inspectionRequired'],
        lines: { items: ['qualityInspection'] },
      },
      purchaseReceipt: { lines: { items: ['qualityInspection'] } },
      purchaseInvoice: { lines: { items: ['qualityInspection'] } },
    },
  },
  // K57d "Nối Kho với Tài sản" (docs/design/kho-fields/k57d-noi-kho-tai-san.md): the material a repair or a capitalisation takes from the
  // stock, and the fixed-asset item a goods receipt takes in with one draft card for each unit. It starts off; it needs Kho and Tài sản and
  // NOT Kế toán (a company without the books keeps the material in the stock, the books post underneath as everywhere else).
  {
    key: 'assetStock',
    kind: 'item',
    parent: 'fixedAssets',
    startsOff: true,
    needs: ['stock', 'fixedAssets'],
    types: [],
    apiPaths: [],
    permissions: [],
    settingsGroups: [],
    jobs: [],
    aiTools: [],
    printReports: [],
    hiddenFields: {
      assetRepair: {
        fields: ['consumedItemsCost'],
        lines: { stockItems: '*' },
      },
      assetCapitalization: {
        fields: ['stockItemsTotal'],
        lines: { stockItems: '*' },
      },
      purchaseReceipt: {
        lines: { items: ['isFixedAsset', 'assetCategory', 'assetLocation'] },
      },
    },
  },
  // Sản xuất (docs/design/san-xuat.md, 6): off until an administrator switches it on, and off with Kho (it moves stock). It runs
  // without Kế toán: the cost of the finished goods is made as the books post underneath; only the costing of a period needs the books.
  {
    key: 'manufacturing',
    kind: 'subsystem',
    startsOff: true,
    needs: ['stock'],
    types: [
      'operation',
      'workstation',
      'routing',
      'bom',
      'workOrder',
      'jobCard',
      'manufactureTransfer',
      'manufactureEntry',
      'manufactureConsumption',
      'productionCosting',
    ],
    typesNeeding: { productionCosting: ['accounting'] },
    // The two read-only quantities Sản xuất writes on the lines of a sales order (dot 2): gone with the switch.
    hiddenFields: {
      salesOrder: { lines: { items: ['workOrderQty', 'producedQty'] } },
    },
    apiPaths: ['manufacturing', 'reports/mfg-open', 'reports/mfg-output', 'reports/mfg-material', 'reports/mfg-machine',],
    permissions: ['manufacturing.settings'],
    settingsGroups: ['manufacturing'],
    jobs: [],
    aiTools: [],
    printReports: [],
  },
  // "Ô nhập đầy đủ" (owner, 2026-12-22: the forms of a workshop asked for far too much). What a company that keeps its books here
  // needs and a workshop does not: a project puts it in its ceiling and the boxes, the catalogs and the settings below do not exist there.
  {
    key: 'fullEntry',
    kind: 'item',
    projectOnly: true,
    needs: [],
    types: [],
    typesNeeding: {
      // Project edition: dtvina, the catalog `territory` and the box of a customer stay open.
      paymentRequest: ['fullEntry'],
      taxCategory: ['fullEntry'],
      // A card names its machine itself, so there is no item to take a category from.
      assetCategory: ['fullEntry'],
    },
    apiPaths: ['stock/valuation/retail-margins'],
    permissions: ['stock.retailMargins'],
    settingsGroups: [],
    jobs: [],
    aiTools: [],
    printReports: [],
    routes: ['stockRetailMargins'],
    hiddenFields: {
      materialRequest: { fields: ['transactionDate'] },
      purchaseOrder: {
        fields: [
          'contactPerson',
          'shippingAddress',
          'orderConfirmationNo',
          'orderConfirmationDate',
          'buyingPriceList',
          'taxCategory',
          'paymentTermsTemplate',
          'tcName',
          'terms',
        ],
        lines: { paymentSchedule: '*' },
      },
      purchaseReceipt: {
        fields: ['deliveredBy', 'transporterName', 'lrNo', 'buyingPriceList'],
      },
      purchaseInvoice: {
        fields: [
          'isImport',
          'customsDeclarationNo',
          'customsDeclarationDate',
          'importVatPaidDate',
          'importTaxReceiptNo',
          'onHold',
          'releaseDate',
          'holdComment',
          // One date on the paper: the day of the invoice is the day it is entered under (`postingDate`).
          'billDate',
          'buyingPriceList',
          'taxCategory',
          'additionalDiscountPercentage',
          'disableRoundedTotal',
          // Not `allocateAdvancesAutomatically`: as on the short sales invoice, what was paid ahead has to come off.
          'onlyIncludeAllocatedPayments',
          'paymentTermsTemplate',
          'ignoreDefaultPaymentTermsTemplate',
          'letterHead',
          'tcName',
          'terms',
        ],
        lines: { paymentSchedule: '*' },
      },
      quotation: {
        fields: [
          'shippingAddress',
          'contactPerson',
          'sellingPriceList',
          'taxCategory',
          'paymentTermsTemplate',
          'tcName',
          'terms',
        ],
        lines: { paymentSchedule: '*' },
      },
      salesOrder: {
        fields: [
          'poDate',
          'contactPerson',
          'contactEmail',
          'sellingPriceList',
          'taxCategory',
          'paymentTermsTemplate',
          'tcName',
          'terms',
        ],
        lines: { paymentSchedule: '*' },
      },
      deliveryNote: {
        fields: [
          'postingTime',
          'setPostingTime',
          'poNo',
          'poDate',
          'transporterName',
          'driverName',
          'lrNo',
          'lrDate',
          'sellingPriceList',
          'taxCategory',
          'tcName',
          'terms',
        ],
      },
      salesInvoice: {
        fields: [
          'poNo',
          'poDate',
          'sellingPriceList',
          'taxCategory',
          'additionalDiscountPercentage',
          'disableRoundedTotal',
          'isCashOrNonTradeDiscount',
          // Not `allocateAdvancesAutomatically`: the short invoice shows what comes off and has to send the choice.
          'onlyIncludeAllocatedPayments',
          'paymentTermsTemplate',
          'ignoreDefaultPaymentTermsTemplate',
          'letterHead',
          'tcName',
          'terms',
          'territory',
          // The electronic invoice is issued elsewhere.
          'einvoiceStatus',
          'einvoiceKind',
          'einvoiceTemplateCode',
          'einvoiceSeries',
          'einvoiceNumber',
          'einvoiceTaxCode',
          'einvoiceIssuedAt',
          'einvoiceSignedAt',
          'einvoiceProvider',
        ],
        lines: { paymentSchedule: '*' },
      },
      customer: {
        fields: [
          'defaultPriceList',
          'paymentTerms',
          'onHold',
          'holdReason',
          'releaseDate',
          'isFrozen',
          'soRequired',
          'dnRequired',
          'relatedParty',
          'taxCategory',
        ],
        lines: {
          creditLimits: ['overdueBillingThreshold', 'bypassCreditLimitCheck'],
        },
      },
      customerGroup: {
        fields: ['defaultPriceList', 'paymentTerms'],
        lines: { creditLimits: '*' },
      },
      // `idNumber` stays: the short supplier form asks it of a person (mau-nha-cung-cap, chủ dự án 2026-12-22).
      supplier: {
        fields: [
          'taxCategory',
          'defaultPriceList',
          'paymentTerms',
          'onHold',
          'holdType',
          'releaseDate',
          'isFrozen',
          'relatedParty',
          'country',
        ],
      },
      supplierGroup: { fields: ['paymentTerms'] },
      item: {
        fields: [
          'description',
          'note',
          'purchaseUom',
          'leadTimeDays',
          'isPurchaseItem',
          'isSalesItem',
          // A card names its machine itself (`assetRules`, a card without an item); `isFixedAsset` stays: it is the short
          // form's "Là máy móc, thiết bị" (receipt of a machine, `assetStock`).
          'assetCategory',
          // Kiểm hàng and the tax industry group belong to the full edition (the features stay).
          'inspectionRequiredBeforePurchase',
          'inspectionRequiredBeforeDelivery',
          'qualityInspectionTemplate',
          'taxIndustryGroup',
        ],
      },
      batch: {
        fields: [
          'unitCost',
          'receiptVoucherType',
          'receiptVoucherNo',
          'supplier',
        ],
      },
      warehouse: {
        fields: [
          'warehouseType',
          'defaultInTransitWarehouse',
          'emailId',
          'phoneNo',
          'city',
        ],
      },
      uom: { fields: ['symbol', 'description'] },
      // Project edition: dtvina, the day a work order starts stays open: the plan of production begins from it.
      workOrder: {
        fields: [
          'wipWarehouseId',
          'transferMaterialAgainst',
          'skipTransfer',
        ],
      },
      asset: {
        fields: [
          'itemCode',
          'itemName',
          'assetCategory',
          'manufacturer',
          // One date: the day it was put to use.
          'purchaseDate',
          'policyNumber',
          'insurer',
          'insuredValue',
          'insuranceStartDate',
          'insuranceEndDate',
          'comprehensiveInsurance',
        ],
      },
    },
    hiddenSettings: {
      buying: [
        'poRequired',
        'prRequired',
        'maintainSameRate',
        'maintainSameRateAction',
        'overrideRateRole',
        'buyingPriceList',
        'overReceiptRole',
        'overBillingAllowance',
        'allowMultipleItems',
        'supplierGroup',
        // Always checked.
        'checkSupplierInvoiceUniqueness',
      ],
      selling: [
        'soRequired',
        'dnRequired',
        'skipDeliveryNoteForServiceItems',
        'allowMultipleItems',
        'allowAgainstMultiplePo',
        'sellingPriceList',
        'fallbackToDefaultPriceList',
        'maintainSameRate',
        'maintainSameRateAction',
        'overrideRateRole',
        'allowNegativeRates',
        'allowOrderFromExpiredQuotation',
        'overBillingAllowance',
        'overDeliveryRole',
        'customerGroup',
        'territory',
        'hideTaxId',
        // Who confirms past a credit limit is the level "Quản lý" of Bán hàng.
        'creditController',
      ],
      stock: [
        'itemGroup',
        'stockUom',
        'stockFrozenUptoDays',
        'stockAuthRole',
        'roleAllowedToCreateEditBackDatedTransactions',
        'reorderTime',
        'reorderNotifyRole',
        'validateMaterialTransferWarehouses',
        'pickBatchBy',
        'doNotUpdateVariants',
        'allowRenameAttributeValue',
        'allowDifferentUom',
        // Always on.
        'showBarcodeField',
        'autoCreateBatch',
        // Kept as it is stored: the setup chose it.
        'valuationMethod',
      ],
      manufacturing: [
        // With the short forms a BOM always has its diagram of operations.
        'enableOperationsAndJobCards',
        'backflushRawMaterialsBasedOn',
        'validateComponentsQuantitiesPerBom',
        // Always on.
        'materialConsumption',
      ],
    },
  },
  ...DTV_FEATURES,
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
 * Payments, terms, banks, tax templates and currencies: Kế toán, Mua hàng and Bán hàng use them, so they close only when
 * all three are off.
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
  // Bán hàng needs the sales template for the tax of its invoice; its account heads are hidden with Kế toán off.
  'salesTaxesAndChargesTemplate',
  'itemTaxTemplate',
  'taxCategory',
  'currency',
  'currencyExchange',
];

/** Closed only when every subsystem that uses them is off. */
export const SHARED_TYPES: Readonly<Record<string, readonly FeatureKey[]>> = {
  item: ['stock', 'purchasing', 'sales'],
  uom: ['stock', 'purchasing', 'sales'],
  priceList: ['purchasing', 'sales'],
  ...Object.fromEntries(
    MONEY_TYPES.map((key): [string, readonly FeatureKey[]] => [
      key,
      ['accounting', 'purchasing', 'sales'],
    ]),
  ),
};

/** Never switched off: printing and the address data every subsystem borrows. */
export const CORE_TYPES: readonly string[] = [
  'language',
  'country',
  'letterHead',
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
  'accounting/homeWork',
  'accounting/homeQuickCreate',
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

/** The keys that start off (`FeatureDefinition.startsOff`), less those a project starts on (features/project.ts; none in the core). */
export const startsOffWithout = (
  switchedOn: readonly FeatureKey[],
): readonly FeatureKey[] =>
  FEATURES.filter(
    (feature) => feature.startsOff && !switchedOn.includes(feature.key),
  ).map((feature) => feature.key);

export const STARTS_OFF: readonly FeatureKey[] = startsOffWithout(
  activeSwitchedOn(),
);
