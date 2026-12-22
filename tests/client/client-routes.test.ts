import {
  resolveAppClientContributions,
  type AppClientRegisteredRoute,
  type AppClientRouteComponentLoader,
} from '@nocobase/app-client/plugins';
import { describe, expect, it } from 'vitest';

import applicationRoutes, {
  createApplicationRoutes,
} from '../../client/routes.ts';

const byName = (a: { name: string }, b: { name: string }): number =>
  a.name.localeCompare(b.name);

/** The page authorization of every signed-in page, in registration order (a stored page grant records `authorizedAs`). */
const PAGE_AUTHORIZATIONS: { name: string; authorizedAs: string | null }[] = [
  { name: 'home', authorizedAs: null },
  { name: 'inbox', authorizedAs: null },
  { name: 'manufacturing', authorizedAs: null },
  { name: 'manufacturingBoms', authorizedAs: 'composite:doc.bom' },
  { name: 'manufacturingBomsNew', authorizedAs: 'composite:doc.bom' },
  { name: 'manufacturingBomsRecord', authorizedAs: 'composite:doc.bom' },
  { name: 'manufacturingOperations', authorizedAs: 'composite:doc.operation' },
  {
    name: 'manufacturingOperationsNew',
    authorizedAs: 'composite:doc.operation',
  },
  {
    name: 'manufacturingOperationsRecord',
    authorizedAs: 'composite:doc.operation',
  },
  { name: 'manufacturingRoutings', authorizedAs: 'composite:doc.routing' },
  { name: 'manufacturingRoutingsNew', authorizedAs: 'composite:doc.routing' },
  {
    name: 'manufacturingRoutingsRecord',
    authorizedAs: 'composite:doc.routing',
  },
  {
    name: 'manufacturingWorkstations',
    authorizedAs: 'composite:doc.workstation',
  },
  {
    name: 'manufacturingWorkstationsNew',
    authorizedAs: 'composite:doc.workstation',
  },
  {
    name: 'manufacturingWorkstationsRecord',
    authorizedAs: 'composite:doc.workstation',
  },
  {
    name: 'manufacturingCostings',
    authorizedAs: 'composite:doc.productionCosting',
  },
  {
    name: 'manufacturingCostingsNew',
    authorizedAs: 'composite:doc.productionCosting',
  },
  {
    name: 'manufacturingCostingsRecord',
    authorizedAs: 'composite:doc.productionCosting',
  },
  {
    name: 'manufacturingEntries',
    authorizedAs: 'composite:doc.manufactureEntry',
  },
  {
    name: 'manufacturingEntriesNew',
    authorizedAs: 'composite:doc.manufactureEntry',
  },
  {
    name: 'manufacturingEntriesRecord',
    authorizedAs: 'composite:doc.manufactureEntry',
  },
  {
    name: 'manufacturingConsumptions',
    authorizedAs: 'composite:doc.manufactureConsumption',
  },
  {
    name: 'manufacturingConsumptionsNew',
    authorizedAs: 'composite:doc.manufactureConsumption',
  },
  {
    name: 'manufacturingConsumptionsRecord',
    authorizedAs: 'composite:doc.manufactureConsumption',
  },
  { name: 'manufacturingJobCards', authorizedAs: 'composite:doc.jobCard' },
  { name: 'manufacturingJobCardsNew', authorizedAs: 'composite:doc.jobCard' },
  {
    name: 'manufacturingJobCardsRecord',
    authorizedAs: 'composite:doc.jobCard',
  },
  {
    name: 'manufacturingTransfers',
    authorizedAs: 'composite:doc.manufactureTransfer',
  },
  {
    name: 'manufacturingTransfersNew',
    authorizedAs: 'composite:doc.manufactureTransfer',
  },
  {
    name: 'manufacturingTransfersRecord',
    authorizedAs: 'composite:doc.manufactureTransfer',
  },
  { name: 'manufacturingWorkOrders', authorizedAs: 'composite:doc.workOrder' },
  {
    name: 'manufacturingWorkOrdersNew',
    authorizedAs: 'composite:doc.workOrder',
  },
  {
    name: 'manufacturingWorkOrdersRecord',
    authorizedAs: 'composite:doc.workOrder',
  },
  { name: 'taxHome', authorizedAs: null },
  { name: 'todos', authorizedAs: null },
  { name: 'pushDevices', authorizedAs: null },
  // Template 2.0.0-beta.11 personal settings (/me), open to every signed-in person.
  { name: 'personalSettingsHome', authorizedAs: null },
  { name: 'personalProfile', authorizedAs: null },
  { name: 'personalAppearance', authorizedAs: null },
  { name: 'personalSecurity', authorizedAs: null },
  { name: 'personalDevices', authorizedAs: null },
  { name: 'personalPushDevices', authorizedAs: null },
  { name: 'search', authorizedAs: null },
  { name: 'recordForward', authorizedAs: null },
  { name: 'reportsHome', authorizedAs: null },
  { name: 'sales', authorizedAs: null },
  { name: 'salesReceipts', authorizedAs: 'composite:doc.paymentEntry' },
  { name: 'salesReceiptsNew', authorizedAs: 'composite:doc.paymentEntry' },
  { name: 'salesReceiptsRecord', authorizedAs: 'composite:doc.paymentEntry' },
  { name: 'salesReceivables', authorizedAs: 'settings:sales.reports' },
  { name: 'salesOpeningDebts', authorizedAs: 'settings:sales.settings' },
  { name: 'salesOpeningDebtsInvoice', authorizedAs: 'settings:sales.settings' },
  { name: 'salesAgingReceivable', authorizedAs: 'settings:sales.reports' },
  {
    name: 'salesAgingReceivableJournalEntry',
    authorizedAs: 'settings:sales.reports',
  },
  {
    name: 'salesAgingReceivablePurchaseInvoice',
    authorizedAs: 'settings:sales.reports',
  },
  {
    name: 'salesAgingReceivableSalesInvoice',
    authorizedAs: 'settings:sales.reports',
  },
  { name: 'salesPartyLedger', authorizedAs: 'settings:sales.reports' },
  {
    name: 'salesPartyLedgerJournalEntry',
    authorizedAs: 'settings:sales.reports',
  },
  {
    name: 'salesPartyLedgerPurchaseInvoice',
    authorizedAs: 'settings:sales.reports',
  },
  {
    name: 'salesPartyLedgerSalesInvoice',
    authorizedAs: 'settings:sales.reports',
  },
  { name: 'salesPartySummary', authorizedAs: 'settings:sales.reports' },
  {
    name: 'salesPartySummaryJournalEntry',
    authorizedAs: 'settings:sales.reports',
  },
  {
    name: 'salesPartySummaryPurchaseInvoice',
    authorizedAs: 'settings:sales.reports',
  },
  {
    name: 'salesPartySummarySalesInvoice',
    authorizedAs: 'settings:sales.reports',
  },
  { name: 'salesInvoices', authorizedAs: 'composite:doc.salesInvoice' },
  { name: 'salesInvoicesNew', authorizedAs: 'composite:doc.salesInvoice' },
  { name: 'salesInvoicesRecord', authorizedAs: 'composite:doc.salesInvoice' },
  { name: 'salesItems', authorizedAs: 'composite:doc.item' },
  { name: 'salesItemsNew', authorizedAs: 'composite:doc.item' },
  { name: 'salesItemsRecord', authorizedAs: 'composite:doc.item' },
  { name: 'salesItemGroups', authorizedAs: 'composite:doc.itemGroup' },
  { name: 'salesItemGroupsNew', authorizedAs: 'composite:doc.itemGroup' },
  { name: 'salesItemGroupsRecord', authorizedAs: 'composite:doc.itemGroup' },
  { name: 'salesPriceLists', authorizedAs: 'composite:doc.priceList' },
  { name: 'salesPriceListsNew', authorizedAs: 'composite:doc.priceList' },
  { name: 'salesPriceListsRecord', authorizedAs: 'composite:doc.priceList' },
  { name: 'salesCustomers', authorizedAs: 'composite:doc.customer' },
  { name: 'salesCustomersNew', authorizedAs: 'composite:doc.customer' },
  { name: 'salesCustomersRecord', authorizedAs: 'composite:doc.customer' },
  { name: 'salesDeliveryNotes', authorizedAs: 'composite:doc.deliveryNote' },
  { name: 'salesReturns', authorizedAs: 'composite:doc.deliveryNote' },
  { name: 'salesReturnsNew', authorizedAs: 'composite:doc.deliveryNote' },
  { name: 'salesDeliveryNotesNew', authorizedAs: 'composite:doc.deliveryNote' },
  {
    name: 'salesDeliveryNotesRecord',
    authorizedAs: 'composite:doc.deliveryNote',
  },
  { name: 'salesCustomerGroups', authorizedAs: 'composite:doc.customerGroup' },
  {
    name: 'salesCustomerGroupsNew',
    authorizedAs: 'composite:doc.customerGroup',
  },
  {
    name: 'salesCustomerGroupsRecord',
    authorizedAs: 'composite:doc.customerGroup',
  },
  { name: 'salesTerritories', authorizedAs: 'composite:doc.territory' },
  { name: 'salesTerritoriesNew', authorizedAs: 'composite:doc.territory' },
  { name: 'salesTerritoriesRecord', authorizedAs: 'composite:doc.territory' },
  { name: 'salesMarketSegments', authorizedAs: 'composite:doc.marketSegment' },
  {
    name: 'salesMarketSegmentsNew',
    authorizedAs: 'composite:doc.marketSegment',
  },
  {
    name: 'salesMarketSegmentsRecord',
    authorizedAs: 'composite:doc.marketSegment',
  },
  { name: 'salesIndustryTypes', authorizedAs: 'composite:doc.industryType' },
  {
    name: 'salesTaxIndustryGroups',
    authorizedAs: 'composite:doc.taxIndustryGroup',
  },
  {
    name: 'salesTaxIndustryGroupsNew',
    authorizedAs: 'composite:doc.taxIndustryGroup',
  },
  {
    name: 'salesTaxIndustryGroupsRecord',
    authorizedAs: 'composite:doc.taxIndustryGroup',
  },
  {
    name: 'salesBusinessLocations',
    authorizedAs: 'composite:doc.businessLocation',
  },
  {
    name: 'salesBusinessLocationsNew',
    authorizedAs: 'composite:doc.businessLocation',
  },
  {
    name: 'salesBusinessLocationsRecord',
    authorizedAs: 'composite:doc.businessLocation',
  },
  { name: 'salesIndustryTypesNew', authorizedAs: 'composite:doc.industryType' },
  {
    name: 'salesIndustryTypesRecord',
    authorizedAs: 'composite:doc.industryType',
  },
  { name: 'stock', authorizedAs: null },
  { name: 'stockItems', authorizedAs: 'composite:doc.item' },
  { name: 'stockItemsNew', authorizedAs: 'composite:doc.item' },
  { name: 'stockItemsRecord', authorizedAs: 'composite:doc.item' },
  { name: 'stockItemAttributes', authorizedAs: 'composite:doc.itemAttribute' },
  {
    name: 'stockItemAttributesNew',
    authorizedAs: 'composite:doc.itemAttribute',
  },
  {
    name: 'stockItemAttributesRecord',
    authorizedAs: 'composite:doc.itemAttribute',
  },
  { name: 'stockItemVariantReport', authorizedAs: 'composite:doc.item' },
  { name: 'stockItemGroups', authorizedAs: 'composite:doc.itemGroup' },
  { name: 'stockItemGroupsNew', authorizedAs: 'composite:doc.itemGroup' },
  { name: 'stockItemGroupsRecord', authorizedAs: 'composite:doc.itemGroup' },
  { name: 'stockBalance', authorizedAs: 'settings:stock.ledger' },
  { name: 'stockBook', authorizedAs: 'settings:stock.ledger' },
  { name: 'stockComparison', authorizedAs: 'settings:stock.comparison' },
  { name: 'stockCounts', authorizedAs: 'composite:doc.stockReconciliation' },
  { name: 'stockCountsNew', authorizedAs: 'composite:doc.stockReconciliation' },
  {
    name: 'stockCountsRecord',
    authorizedAs: 'composite:doc.stockReconciliation',
  },
  { name: 'stockEntries', authorizedAs: 'composite:doc.stockEntry' },
  { name: 'salesOrders', authorizedAs: 'composite:doc.salesOrder' },
  { name: 'salesOrdersNew', authorizedAs: 'composite:doc.salesOrder' },
  { name: 'salesOrdersRecord', authorizedAs: 'composite:doc.salesOrder' },
  { name: 'salesQuotations', authorizedAs: 'composite:doc.quotation' },
  { name: 'salesQuotationsNew', authorizedAs: 'composite:doc.quotation' },
  { name: 'salesQuotationsRecord', authorizedAs: 'composite:doc.quotation' },
  { name: 'stockSerialNos', authorizedAs: 'composite:doc.serialNo' },
  { name: 'stockSerialNosNew', authorizedAs: 'composite:doc.serialNo' },
  { name: 'stockSerialNosRecord', authorizedAs: 'composite:doc.serialNo' },
  {
    name: 'stockQualityInspections',
    authorizedAs: 'composite:doc.qualityInspection',
  },
  {
    name: 'stockQualityInspectionsNew',
    authorizedAs: 'composite:doc.qualityInspection',
  },
  {
    name: 'stockQualityInspectionsRecord',
    authorizedAs: 'composite:doc.qualityInspection',
  },
  {
    name: 'stockQualityReport',
    authorizedAs: 'composite:doc.qualityInspection',
  },
  {
    name: 'stockQualityInspectionTemplates',
    authorizedAs: 'composite:doc.qualityInspectionTemplate',
  },
  {
    name: 'stockQualityInspectionTemplatesNew',
    authorizedAs: 'composite:doc.qualityInspectionTemplate',
  },
  {
    name: 'stockQualityInspectionTemplatesRecord',
    authorizedAs: 'composite:doc.qualityInspectionTemplate',
  },
  {
    name: 'stockQualityInspectionParameters',
    authorizedAs: 'composite:doc.qualityInspectionParameter',
  },
  {
    name: 'stockQualityInspectionParametersNew',
    authorizedAs: 'composite:doc.qualityInspectionParameter',
  },
  {
    name: 'stockQualityInspectionParametersRecord',
    authorizedAs: 'composite:doc.qualityInspectionParameter',
  },
  {
    name: 'stockQualityInspectionParameterGroups',
    authorizedAs: 'composite:doc.qualityInspectionParameterGroup',
  },
  {
    name: 'stockQualityInspectionParameterGroupsNew',
    authorizedAs: 'composite:doc.qualityInspectionParameterGroup',
  },
  {
    name: 'stockQualityInspectionParameterGroupsRecord',
    authorizedAs: 'composite:doc.qualityInspectionParameterGroup',
  },
  { name: 'stockTraceReport', authorizedAs: 'settings:stock.ledger' },
  { name: 'stockSerialLedgerReport', authorizedAs: 'settings:stock.ledger' },
  { name: 'stockBatchBalance', authorizedAs: 'settings:stock.ledger' },
  { name: 'stockBatchExpiryReport', authorizedAs: 'settings:stock.ledger' },
  { name: 'stockEntriesNew', authorizedAs: 'composite:doc.stockEntry' },
  { name: 'stockEntriesRecord', authorizedAs: 'composite:doc.stockEntry' },
  { name: 'stockLedger', authorizedAs: 'settings:stock.ledger' },
  { name: 'stockPeriods', authorizedAs: 'settings:stock.valuationPeriods' },
  { name: 'stockRetailMargins', authorizedAs: 'settings:stock.retailMargins' },
  { name: 'stockSummary', authorizedAs: 'settings:stock.ledger' },
  { name: 'stockBatches', authorizedAs: 'composite:doc.batch' },
  { name: 'stockBatchesNew', authorizedAs: 'composite:doc.batch' },
  { name: 'stockBatchesRecord', authorizedAs: 'composite:doc.batch' },
  { name: 'stockWarehouses', authorizedAs: 'composite:doc.warehouse' },
  { name: 'stockWarehousesNew', authorizedAs: 'composite:doc.warehouse' },
  { name: 'stockWarehousesRecord', authorizedAs: 'composite:doc.warehouse' },
  { name: 'stockUoms', authorizedAs: 'composite:doc.uom' },
  { name: 'stockUomsNew', authorizedAs: 'composite:doc.uom' },
  { name: 'stockUomsRecord', authorizedAs: 'composite:doc.uom' },
  { name: 'stockUomCategories', authorizedAs: 'composite:doc.uomCategory' },
  { name: 'stockUomCategoriesNew', authorizedAs: 'composite:doc.uomCategory' },
  {
    name: 'stockUomCategoriesRecord',
    authorizedAs: 'composite:doc.uomCategory',
  },
  { name: 'accounting', authorizedAs: null },
  {
    name: 'accountingJournalEntries',
    authorizedAs: 'composite:doc.journalEntry',
  },
  {
    name: 'accountingJournalEntriesNew',
    authorizedAs: 'composite:doc.journalEntry',
  },
  {
    name: 'accountingJournalEntriesRecord',
    authorizedAs: 'composite:doc.journalEntry',
  },
  {
    name: 'accountingPaymentEntries',
    authorizedAs: 'composite:doc.paymentEntry',
  },
  {
    name: 'accountingPaymentEntriesNew',
    authorizedAs: 'composite:doc.paymentEntry',
  },
  {
    name: 'accountingPaymentEntriesRecord',
    authorizedAs: 'composite:doc.paymentEntry',
  },
  { name: 'accountingDunnings', authorizedAs: 'composite:doc.dunning' },
  { name: 'accountingDunningsNew', authorizedAs: 'composite:doc.dunning' },
  { name: 'accountingDunningsRecord', authorizedAs: 'composite:doc.dunning' },
  {
    name: 'accountingPaymentRequests',
    authorizedAs: 'composite:doc.paymentRequest',
  },
  {
    name: 'accountingPaymentRequestsNew',
    authorizedAs: 'composite:doc.paymentRequest',
  },
  {
    name: 'accountingPaymentRequestsRecord',
    authorizedAs: 'composite:doc.paymentRequest',
  },
  {
    name: 'accountingRevaluations',
    authorizedAs: 'composite:doc.exchangeRateRevaluation',
  },
  {
    name: 'accountingRevaluationsNew',
    authorizedAs: 'composite:doc.exchangeRateRevaluation',
  },
  {
    name: 'accountingRevaluationsRecord',
    authorizedAs: 'composite:doc.exchangeRateRevaluation',
  },
  {
    name: 'accountingBankGuarantees',
    authorizedAs: 'composite:doc.bankGuarantee',
  },
  {
    name: 'accountingBankGuaranteesNew',
    authorizedAs: 'composite:doc.bankGuarantee',
  },
  {
    name: 'accountingBankGuaranteesRecord',
    authorizedAs: 'composite:doc.bankGuarantee',
  },
  {
    name: 'accountingSubscriptions',
    authorizedAs: 'composite:doc.subscription',
  },
  {
    name: 'accountingSubscriptionsNew',
    authorizedAs: 'composite:doc.subscription',
  },
  {
    name: 'accountingSubscriptionsRecord',
    authorizedAs: 'composite:doc.subscription',
  },
  {
    name: 'accountingBankTransactions',
    authorizedAs: 'composite:doc.bankTransaction',
  },
  {
    name: 'accountingBankTransactionsRecord',
    authorizedAs: 'composite:doc.bankTransaction',
  },
  {
    name: 'accountingBankReconciliation',
    authorizedAs: 'composite:doc.bankTransaction',
  },
  {
    name: 'accountingBankReconciliationRecord',
    authorizedAs: 'composite:doc.bankTransaction',
  },
  {
    name: 'accountingBankStatements',
    authorizedAs: 'composite:doc.bankTransaction',
  },
  {
    name: 'accountingBankClearance',
    authorizedAs: 'settings:accounting.bankClearance',
  },
  {
    name: 'accountingBankReconciliationStatement',
    authorizedAs: 'settings:accounting.reports',
  },
  {
    name: 'accountingReconciliation',
    authorizedAs: 'settings:accounting.reconciliation',
  },
  {
    name: 'accountingUnreconcilePayments',
    authorizedAs: 'composite:doc.unreconcilePayment',
  },
  {
    name: 'accountingUnreconcilePaymentsNew',
    authorizedAs: 'composite:doc.unreconcilePayment',
  },
  {
    name: 'accountingUnreconcilePaymentsRecord',
    authorizedAs: 'composite:doc.unreconcilePayment',
  },
  {
    name: 'accountingAutoReconciliations',
    authorizedAs: 'composite:doc.processPaymentReconciliation',
  },
  {
    name: 'accountingAutoReconciliationsNew',
    authorizedAs: 'composite:doc.processPaymentReconciliation',
  },
  {
    name: 'accountingAutoReconciliationsRecord',
    authorizedAs: 'composite:doc.processPaymentReconciliation',
  },
  {
    name: 'accountingRepostAccountingLedgers',
    authorizedAs: 'composite:doc.repostAccountingLedger',
  },
  {
    name: 'accountingRepostAccountingLedgersNew',
    authorizedAs: 'composite:doc.repostAccountingLedger',
  },
  {
    name: 'accountingRepostAccountingLedgersRecord',
    authorizedAs: 'composite:doc.repostAccountingLedger',
  },
  {
    name: 'accountingRepostPaymentLedgers',
    authorizedAs: 'composite:doc.repostPaymentLedger',
  },
  {
    name: 'accountingRepostPaymentLedgersNew',
    authorizedAs: 'composite:doc.repostPaymentLedger',
  },
  {
    name: 'accountingRepostPaymentLedgersRecord',
    authorizedAs: 'composite:doc.repostPaymentLedger',
  },
  {
    name: 'accountingOpeningInvoices',
    authorizedAs: 'settings:accounting.openingInvoices',
  },
  {
    name: 'accountingOpeningInvoicesSalesInvoice',
    authorizedAs: 'settings:accounting.openingInvoices',
  },
  {
    name: 'accountingOpeningInvoicesPurchaseInvoice',
    authorizedAs: 'settings:accounting.openingInvoices',
  },
  {
    name: 'accountingPeriodClosings',
    authorizedAs: 'composite:doc.periodClosingVoucher',
  },
  {
    name: 'accountingPeriodClosingsNew',
    authorizedAs: 'composite:doc.periodClosingVoucher',
  },
  {
    name: 'accountingPeriodClosingsRecord',
    authorizedAs: 'composite:doc.periodClosingVoucher',
  },
  { name: 'accountingAutoRepeats', authorizedAs: 'composite:doc.autoRepeat' },
  {
    name: 'accountingAutoRepeatsNew',
    authorizedAs: 'composite:doc.autoRepeat',
  },
  {
    name: 'accountingAutoRepeatsRecord',
    authorizedAs: 'composite:doc.autoRepeat',
  },
  {
    name: 'accountingProcessSubscriptions',
    authorizedAs: 'composite:doc.processSubscription',
  },
  {
    name: 'accountingProcessSubscriptionsNew',
    authorizedAs: 'composite:doc.processSubscription',
  },
  {
    name: 'accountingProcessSubscriptionsRecord',
    authorizedAs: 'composite:doc.processSubscription',
  },
  {
    name: 'accountingProcessDeferred',
    authorizedAs: 'composite:doc.processDeferredAccounting',
  },
  {
    name: 'accountingProcessDeferredNew',
    authorizedAs: 'composite:doc.processDeferredAccounting',
  },
  {
    name: 'accountingProcessDeferredRecord',
    authorizedAs: 'composite:doc.processDeferredAccounting',
  },
  { name: 'accountingBudgets', authorizedAs: 'composite:doc.budget' },
  { name: 'accountingBudgetsNew', authorizedAs: 'composite:doc.budget' },
  { name: 'accountingBudgetsRecord', authorizedAs: 'composite:doc.budget' },
  {
    name: 'accountingBudgetVariance',
    authorizedAs: 'settings:accounting.reports',
  },
  { name: 'assetsReportByLocation', authorizedAs: 'settings:assets.reports' },
  {
    name: 'assetsReportMaintenanceDue',
    authorizedAs: 'settings:assets.reports',
  },
  { name: 'movedassetcapitalizations', authorizedAs: null },
  { name: 'movedassetcapitalizationsRecord', authorizedAs: null },
  { name: 'movedassetcategories', authorizedAs: null },
  { name: 'movedassetcategoriesRecord', authorizedAs: null },
  { name: 'movedassetmaintenances', authorizedAs: null },
  { name: 'movedassetmaintenancesRecord', authorizedAs: null },
  { name: 'movedassetmovements', authorizedAs: null },
  { name: 'movedassetmovementsRecord', authorizedAs: null },
  { name: 'movedassetrepairs', authorizedAs: null },
  { name: 'movedassetrepairsRecord', authorizedAs: null },
  { name: 'movedassets', authorizedAs: null },
  { name: 'movedassetshiftfactors', authorizedAs: null },
  { name: 'movedassetshiftfactorsRecord', authorizedAs: null },
  { name: 'movedassetshifts', authorizedAs: null },
  { name: 'movedassetshiftsRecord', authorizedAs: null },
  { name: 'movedassetsRecord', authorizedAs: null },
  { name: 'movedassetvalueadjustments', authorizedAs: null },
  { name: 'movedassetvalueadjustmentsRecord', authorizedAs: null },
  { name: 'movedlocations', authorizedAs: null },
  { name: 'movedlocationsRecord', authorizedAs: null },
  { name: 'movedmaintenancelogs', authorizedAs: null },
  { name: 'movedmaintenancelogsRecord', authorizedAs: null },
  { name: 'movedmaintenanceteams', authorizedAs: null },
  { name: 'movedmaintenanceteamsRecord', authorizedAs: null },
  { name: 'movedreportsassetbalances', authorizedAs: null },
  { name: 'movedreportsassetbalancesRecord', authorizedAs: null },
  { name: 'movedreportsassetdepreciationledger', authorizedAs: null },
  { name: 'movedreportsassetdepreciationledgerRecord', authorizedAs: null },
  { name: 'movedreportsassetregister', authorizedAs: null },
  { name: 'movedreportsassetregisterRecord', authorizedAs: null },
  { name: 'accountingAssets', authorizedAs: 'composite:doc.asset' },
  { name: 'accountingAssetsNew', authorizedAs: 'composite:doc.asset' },
  { name: 'accountingAssetsRecord', authorizedAs: 'composite:doc.asset' },
  {
    name: 'accountingAssetMovements',
    authorizedAs: 'composite:doc.assetMovement',
  },
  {
    name: 'accountingAssetMovementsNew',
    authorizedAs: 'composite:doc.assetMovement',
  },
  {
    name: 'accountingAssetMovementsRecord',
    authorizedAs: 'composite:doc.assetMovement',
  },
  {
    name: 'accountingAssetValueAdjustments',
    authorizedAs: 'composite:doc.assetValueAdjustment',
  },
  {
    name: 'accountingAssetValueAdjustmentsNew',
    authorizedAs: 'composite:doc.assetValueAdjustment',
  },
  {
    name: 'accountingAssetValueAdjustmentsRecord',
    authorizedAs: 'composite:doc.assetValueAdjustment',
  },
  { name: 'accountingAssetRepairs', authorizedAs: 'composite:doc.assetRepair' },
  {
    name: 'accountingAssetRepairsNew',
    authorizedAs: 'composite:doc.assetRepair',
  },
  {
    name: 'accountingAssetRepairsRecord',
    authorizedAs: 'composite:doc.assetRepair',
  },
  {
    name: 'accountingAssetCapitalizations',
    authorizedAs: 'composite:doc.assetCapitalization',
  },
  {
    name: 'accountingAssetCapitalizationsNew',
    authorizedAs: 'composite:doc.assetCapitalization',
  },
  {
    name: 'accountingAssetCapitalizationsRecord',
    authorizedAs: 'composite:doc.assetCapitalization',
  },
  {
    name: 'accountingAssetShifts',
    authorizedAs: 'composite:doc.assetShiftAllocation',
  },
  {
    name: 'accountingAssetShiftsNew',
    authorizedAs: 'composite:doc.assetShiftAllocation',
  },
  {
    name: 'accountingAssetShiftsRecord',
    authorizedAs: 'composite:doc.assetShiftAllocation',
  },
  {
    name: 'accountingMaintenanceTeams',
    authorizedAs: 'composite:doc.maintenanceTeam',
  },
  {
    name: 'accountingMaintenanceTeamsNew',
    authorizedAs: 'composite:doc.maintenanceTeam',
  },
  {
    name: 'accountingMaintenanceTeamsRecord',
    authorizedAs: 'composite:doc.maintenanceTeam',
  },
  {
    name: 'accountingAssetMaintenances',
    authorizedAs: 'composite:doc.assetMaintenance',
  },
  {
    name: 'accountingAssetMaintenancesNew',
    authorizedAs: 'composite:doc.assetMaintenance',
  },
  {
    name: 'accountingAssetMaintenancesRecord',
    authorizedAs: 'composite:doc.assetMaintenance',
  },
  {
    name: 'accountingMaintenanceLogs',
    authorizedAs: 'composite:doc.assetMaintenanceLog',
  },
  {
    name: 'accountingMaintenanceLogsNew',
    authorizedAs: 'composite:doc.assetMaintenanceLog',
  },
  {
    name: 'accountingMaintenanceLogsRecord',
    authorizedAs: 'composite:doc.assetMaintenanceLog',
  },
  {
    name: 'accountingGeneralLedger',
    authorizedAs: 'settings:accounting.reports',
  },
  {
    name: 'accountingGeneralLedgerSalesInvoice',
    authorizedAs: 'settings:accounting.reports',
  },
  {
    name: 'accountingGeneralLedgerPurchaseInvoice',
    authorizedAs: 'settings:accounting.reports',
  },
  {
    name: 'accountingGeneralLedgerJournalEntry',
    authorizedAs: 'settings:accounting.reports',
  },
  {
    name: 'accountingTrialBalance',
    authorizedAs: 'settings:accounting.reports',
  },
  { name: 'accountingTt133B01a', authorizedAs: 'settings:accounting.reports' },
  { name: 'accountingTt133B01b', authorizedAs: 'settings:accounting.reports' },
  {
    name: 'accountingTt133B01Klt',
    authorizedAs: 'settings:accounting.reports',
  },
  { name: 'accountingTt133B01Sn', authorizedAs: 'settings:accounting.reports' },
  { name: 'accountingTt133B02Sn', authorizedAs: 'settings:accounting.reports' },
  { name: 'accountingTt133B02', authorizedAs: 'settings:accounting.reports' },
  { name: 'accountingTt133B03', authorizedAs: 'settings:accounting.reports' },
  { name: 'accountingTt133F01', authorizedAs: 'settings:accounting.reports' },
  { name: 'accountingDayBook', authorizedAs: 'settings:accounting.reports' },
  {
    name: 'accountingDayBookSalesInvoice',
    authorizedAs: 'settings:accounting.reports',
  },
  {
    name: 'accountingDayBookPurchaseInvoice',
    authorizedAs: 'settings:accounting.reports',
  },
  {
    name: 'accountingDayBookJournalEntry',
    authorizedAs: 'settings:accounting.reports',
  },
  { name: 'accountingAuditBooks', authorizedAs: 'settings:accounting.reports' },
  {
    name: 'accountingAuditBooksSalesInvoice',
    authorizedAs: 'settings:accounting.reports',
  },
  {
    name: 'accountingAuditBooksPurchaseInvoice',
    authorizedAs: 'settings:accounting.reports',
  },
  {
    name: 'accountingAuditBooksJournalEntry',
    authorizedAs: 'settings:accounting.reports',
  },
  {
    name: 'accountingAgingReceivable',
    authorizedAs: 'settings:accounting.reports',
  },
  {
    name: 'accountingAgingReceivableSalesInvoice',
    authorizedAs: 'settings:accounting.reports',
  },
  {
    name: 'accountingAgingReceivablePurchaseInvoice',
    authorizedAs: 'settings:accounting.reports',
  },
  {
    name: 'accountingAgingReceivableJournalEntry',
    authorizedAs: 'settings:accounting.reports',
  },
  {
    name: 'accountingAgingPayable',
    authorizedAs: 'settings:accounting.reports',
  },
  {
    name: 'accountingAgingPayableSalesInvoice',
    authorizedAs: 'settings:accounting.reports',
  },
  {
    name: 'accountingAgingPayablePurchaseInvoice',
    authorizedAs: 'settings:accounting.reports',
  },
  {
    name: 'accountingAgingPayableJournalEntry',
    authorizedAs: 'settings:accounting.reports',
  },
  {
    name: 'accountingPartyLedger',
    authorizedAs: 'settings:accounting.reports',
  },
  {
    name: 'accountingPartyLedgerSalesInvoice',
    authorizedAs: 'settings:accounting.reports',
  },
  {
    name: 'accountingPartyLedgerPurchaseInvoice',
    authorizedAs: 'settings:accounting.reports',
  },
  {
    name: 'accountingPartyLedgerJournalEntry',
    authorizedAs: 'settings:accounting.reports',
  },
  {
    name: 'accountingPartySummary',
    authorizedAs: 'settings:accounting.reports',
  },
  {
    name: 'accountingTaxStatement',
    authorizedAs: 'settings:accounting.reports',
  },
  {
    name: 'accountingTaxStatementSalesInvoice',
    authorizedAs: 'settings:accounting.reports',
  },
  {
    name: 'accountingTaxStatementPurchaseInvoice',
    authorizedAs: 'settings:accounting.reports',
  },
  {
    name: 'accountingTaxStatementJournalEntry',
    authorizedAs: 'settings:accounting.reports',
  },
  { name: 'accountingVatReturn', authorizedAs: 'settings:accounting.reports' },
  {
    name: 'accountingVatReturnSalesInvoice',
    authorizedAs: 'settings:accounting.reports',
  },
  {
    name: 'accountingVatReturnPurchaseInvoice',
    authorizedAs: 'settings:accounting.reports',
  },
  {
    name: 'accountingVatReturnJournalEntry',
    authorizedAs: 'settings:accounting.reports',
  },
  {
    name: 'accountingBalanceSheet',
    authorizedAs: 'settings:accounting.reports',
  },
  {
    name: 'accountingProfitAndLoss',
    authorizedAs: 'settings:accounting.reports',
  },
  { name: 'accountingCashFlow', authorizedAs: 'settings:accounting.reports' },
  { name: 'accountingRatios', authorizedAs: 'settings:accounting.reports' },
  { name: 'accountingTt99B01', authorizedAs: 'settings:accounting.reports' },
  { name: 'accountingTt99B02', authorizedAs: 'settings:accounting.reports' },
  { name: 'accountingTt99B03', authorizedAs: 'settings:accounting.reports' },
  { name: 'accountingTt99B01a', authorizedAs: 'settings:accounting.reports' },
  { name: 'accountingTt99B01b', authorizedAs: 'settings:accounting.reports' },
  { name: 'accountingTt99B02a', authorizedAs: 'settings:accounting.reports' },
  { name: 'accountingTt99B02b', authorizedAs: 'settings:accounting.reports' },
  { name: 'accountingTt99B03a', authorizedAs: 'settings:accounting.reports' },
  { name: 'accountingTt99B03b', authorizedAs: 'settings:accounting.reports' },
  {
    name: 'accountingTt99B01Klt',
    authorizedAs: 'settings:accounting.reports',
  },
  {
    name: 'accountingTt99B02Klt',
    authorizedAs: 'settings:accounting.reports',
  },
  {
    name: 'accountingTt99B03Klt',
    authorizedAs: 'settings:accounting.reports',
  },
  { name: 'accountingReportRuns', authorizedAs: 'settings:accounting.reports' },
  {
    name: 'accountingReportRunsRecord',
    authorizedAs: 'settings:accounting.reports',
  },
  { name: 'accountingGrossNet', authorizedAs: 'settings:accounting.reports' },
  {
    name: 'accountingProfitability',
    authorizedAs: 'settings:accounting.reports',
  },
  {
    name: 'accountingDimensionBalance',
    authorizedAs: 'settings:accounting.reports',
  },
  {
    name: 'accountingAssetRegister',
    authorizedAs: 'settings:accounting.reports',
  },
  {
    name: 'accountingAssetRegisterAsset',
    authorizedAs: 'settings:accounting.reports',
  },
  {
    name: 'accountingAssetDepreciationLedger',
    authorizedAs: 'settings:accounting.reports',
  },
  {
    name: 'accountingAssetDepreciationLedgerAsset',
    authorizedAs: 'settings:accounting.reports',
  },
  {
    name: 'accountingAssetDepreciationLedgerJournalEntry',
    authorizedAs: 'settings:accounting.reports',
  },
  {
    name: 'accountingAssetBalances',
    authorizedAs: 'settings:accounting.reports',
  },
  {
    name: 'accountingAssetBalancesAsset',
    authorizedAs: 'settings:accounting.reports',
  },
  { name: 'accountingAccounts', authorizedAs: 'composite:doc.account' },
  { name: 'accountingAccountsNew', authorizedAs: 'composite:doc.account' },
  { name: 'accountingAccountsRecord', authorizedAs: 'composite:doc.account' },
  { name: 'accountingCostCenters', authorizedAs: 'composite:doc.costCenter' },
  {
    name: 'accountingCostCentersNew',
    authorizedAs: 'composite:doc.costCenter',
  },
  {
    name: 'accountingCostCentersRecord',
    authorizedAs: 'composite:doc.costCenter',
  },
  {
    name: 'accountingAccountCategories',
    authorizedAs: 'composite:doc.accountCategory',
  },
  {
    name: 'accountingAccountCategoriesNew',
    authorizedAs: 'composite:doc.accountCategory',
  },
  {
    name: 'accountingAccountCategoriesRecord',
    authorizedAs: 'composite:doc.accountCategory',
  },
  { name: 'accountingFiscalYears', authorizedAs: 'composite:doc.fiscalYear' },
  {
    name: 'accountingFiscalYearsNew',
    authorizedAs: 'composite:doc.fiscalYear',
  },
  {
    name: 'accountingFiscalYearsRecord',
    authorizedAs: 'composite:doc.fiscalYear',
  },
  {
    name: 'accountingAccountingPeriods',
    authorizedAs: 'composite:doc.accountingPeriod',
  },
  {
    name: 'accountingAccountingPeriodsNew',
    authorizedAs: 'composite:doc.accountingPeriod',
  },
  {
    name: 'accountingAccountingPeriodsRecord',
    authorizedAs: 'composite:doc.accountingPeriod',
  },
  { name: 'accountingCurrencies', authorizedAs: 'composite:doc.currency' },
  { name: 'accountingCurrenciesNew', authorizedAs: 'composite:doc.currency' },
  {
    name: 'accountingCurrenciesRecord',
    authorizedAs: 'composite:doc.currency',
  },
  {
    name: 'accountingCurrencyExchanges',
    authorizedAs: 'composite:doc.currencyExchange',
  },
  {
    name: 'accountingCurrencyExchangesNew',
    authorizedAs: 'composite:doc.currencyExchange',
  },
  {
    name: 'accountingCurrencyExchangesRecord',
    authorizedAs: 'composite:doc.currencyExchange',
  },
  { name: 'accountingFinanceBooks', authorizedAs: 'composite:doc.financeBook' },
  {
    name: 'accountingFinanceBooksNew',
    authorizedAs: 'composite:doc.financeBook',
  },
  {
    name: 'accountingFinanceBooksRecord',
    authorizedAs: 'composite:doc.financeBook',
  },
  {
    name: 'accountingFinancialNotes',
    authorizedAs: 'composite:doc.financialNote',
  },
  {
    name: 'accountingFinancialNotesNew',
    authorizedAs: 'composite:doc.financialNote',
  },
  {
    name: 'accountingFinancialNotesRecord',
    authorizedAs: 'composite:doc.financialNote',
  },
  {
    name: 'accountingAccountingDimensions',
    authorizedAs: 'composite:doc.accountingDimension',
  },
  {
    name: 'accountingAccountingDimensionsNew',
    authorizedAs: 'composite:doc.accountingDimension',
  },
  {
    name: 'accountingAccountingDimensionsRecord',
    authorizedAs: 'composite:doc.accountingDimension',
  },
  {
    name: 'accountingAccountingDimensionFilters',
    authorizedAs: 'composite:doc.accountingDimensionFilter',
  },
  {
    name: 'accountingAccountingDimensionFiltersNew',
    authorizedAs: 'composite:doc.accountingDimensionFilter',
  },
  {
    name: 'accountingAccountingDimensionFiltersRecord',
    authorizedAs: 'composite:doc.accountingDimensionFilter',
  },
  { name: 'accountingProjects', authorizedAs: 'composite:doc.project' },
  { name: 'accountingProjectsNew', authorizedAs: 'composite:doc.project' },
  { name: 'accountingProjectsRecord', authorizedAs: 'composite:doc.project' },
  {
    name: 'accountingAssetCategories',
    authorizedAs: 'composite:doc.assetCategory',
  },
  {
    name: 'accountingAssetCategoriesNew',
    authorizedAs: 'composite:doc.assetCategory',
  },
  {
    name: 'accountingAssetCategoriesRecord',
    authorizedAs: 'composite:doc.assetCategory',
  },
  { name: 'accountingLocations', authorizedAs: 'composite:doc.location' },
  { name: 'accountingLocationsNew', authorizedAs: 'composite:doc.location' },
  { name: 'accountingLocationsRecord', authorizedAs: 'composite:doc.location' },
  {
    name: 'accountingAssetShiftFactors',
    authorizedAs: 'composite:doc.assetShiftFactor',
  },
  {
    name: 'accountingAssetShiftFactorsNew',
    authorizedAs: 'composite:doc.assetShiftFactor',
  },
  {
    name: 'accountingAssetShiftFactorsRecord',
    authorizedAs: 'composite:doc.assetShiftFactor',
  },
  {
    name: 'accountingPaymentTermsTemplates',
    authorizedAs: 'composite:doc.paymentTermsTemplate',
  },
  {
    name: 'accountingPaymentTermsTemplatesNew',
    authorizedAs: 'composite:doc.paymentTermsTemplate',
  },
  {
    name: 'accountingPaymentTermsTemplatesRecord',
    authorizedAs: 'composite:doc.paymentTermsTemplate',
  },
  { name: 'accountingPaymentTerms', authorizedAs: 'composite:doc.paymentTerm' },
  {
    name: 'accountingPaymentTermsNew',
    authorizedAs: 'composite:doc.paymentTerm',
  },
  {
    name: 'accountingPaymentTermsRecord',
    authorizedAs: 'composite:doc.paymentTerm',
  },
  { name: 'accountingDunningTypes', authorizedAs: 'composite:doc.dunningType' },
  {
    name: 'accountingDunningTypesNew',
    authorizedAs: 'composite:doc.dunningType',
  },
  {
    name: 'accountingDunningTypesRecord',
    authorizedAs: 'composite:doc.dunningType',
  },
  { name: 'accountingBanks', authorizedAs: 'composite:doc.bank' },
  { name: 'accountingBanksNew', authorizedAs: 'composite:doc.bank' },
  { name: 'accountingBanksRecord', authorizedAs: 'composite:doc.bank' },
  { name: 'accountingBankAccounts', authorizedAs: 'composite:doc.bankAccount' },
  {
    name: 'accountingBankAccountsNew',
    authorizedAs: 'composite:doc.bankAccount',
  },
  {
    name: 'accountingBankAccountsRecord',
    authorizedAs: 'composite:doc.bankAccount',
  },
  {
    name: 'accountingBankAccountTypes',
    authorizedAs: 'composite:doc.bankAccountType',
  },
  {
    name: 'accountingBankAccountTypesNew',
    authorizedAs: 'composite:doc.bankAccountType',
  },
  {
    name: 'accountingBankAccountTypesRecord',
    authorizedAs: 'composite:doc.bankAccountType',
  },
  {
    name: 'accountingBankAccountSubtypes',
    authorizedAs: 'composite:doc.bankAccountSubtype',
  },
  {
    name: 'accountingBankAccountSubtypesNew',
    authorizedAs: 'composite:doc.bankAccountSubtype',
  },
  {
    name: 'accountingBankAccountSubtypesRecord',
    authorizedAs: 'composite:doc.bankAccountSubtype',
  },
  {
    name: 'accountingBankAccountBalances',
    authorizedAs: 'composite:doc.bankAccountBalance',
  },
  {
    name: 'accountingBankAccountBalancesNew',
    authorizedAs: 'composite:doc.bankAccountBalance',
  },
  {
    name: 'accountingBankAccountBalancesRecord',
    authorizedAs: 'composite:doc.bankAccountBalance',
  },
  {
    name: 'accountingBankTransactionRules',
    authorizedAs: 'composite:doc.bankTransactionRule',
  },
  {
    name: 'accountingBankTransactionRulesNew',
    authorizedAs: 'composite:doc.bankTransactionRule',
  },
  {
    name: 'accountingBankTransactionRulesRecord',
    authorizedAs: 'composite:doc.bankTransactionRule',
  },
  {
    name: 'accountingModeOfPayments',
    authorizedAs: 'composite:doc.modeOfPayment',
  },
  {
    name: 'accountingModeOfPaymentsNew',
    authorizedAs: 'composite:doc.modeOfPayment',
  },
  {
    name: 'accountingModeOfPaymentsRecord',
    authorizedAs: 'composite:doc.modeOfPayment',
  },
  {
    name: 'accountingSalesTaxTemplates',
    authorizedAs: 'composite:doc.salesTaxesAndChargesTemplate',
  },
  {
    name: 'accountingSalesTaxTemplatesNew',
    authorizedAs: 'composite:doc.salesTaxesAndChargesTemplate',
  },
  {
    name: 'accountingSalesTaxTemplatesRecord',
    authorizedAs: 'composite:doc.salesTaxesAndChargesTemplate',
  },
  {
    name: 'accountingPurchaseTaxTemplates',
    authorizedAs: 'composite:doc.purchaseTaxesAndChargesTemplate',
  },
  {
    name: 'accountingPurchaseTaxTemplatesNew',
    authorizedAs: 'composite:doc.purchaseTaxesAndChargesTemplate',
  },
  {
    name: 'accountingPurchaseTaxTemplatesRecord',
    authorizedAs: 'composite:doc.purchaseTaxesAndChargesTemplate',
  },
  {
    name: 'accountingItemTaxTemplates',
    authorizedAs: 'composite:doc.itemTaxTemplate',
  },
  {
    name: 'accountingItemTaxTemplatesNew',
    authorizedAs: 'composite:doc.itemTaxTemplate',
  },
  {
    name: 'accountingItemTaxTemplatesRecord',
    authorizedAs: 'composite:doc.itemTaxTemplate',
  },
  {
    name: 'accountingTaxCategories',
    authorizedAs: 'composite:doc.taxCategory',
  },
  {
    name: 'accountingTaxCategoriesNew',
    authorizedAs: 'composite:doc.taxCategory',
  },
  {
    name: 'accountingTaxCategoriesRecord',
    authorizedAs: 'composite:doc.taxCategory',
  },
  { name: 'accountingTaxRules', authorizedAs: 'composite:doc.taxRule' },
  { name: 'accountingTaxRulesNew', authorizedAs: 'composite:doc.taxRule' },
  { name: 'accountingTaxRulesRecord', authorizedAs: 'composite:doc.taxRule' },
  {
    name: 'accountingTermsAndConditions',
    authorizedAs: 'composite:doc.termsAndConditions',
  },
  {
    name: 'accountingTermsAndConditionsNew',
    authorizedAs: 'composite:doc.termsAndConditions',
  },
  {
    name: 'accountingTermsAndConditionsRecord',
    authorizedAs: 'composite:doc.termsAndConditions',
  },
  { name: 'accountingLetterHeads', authorizedAs: 'composite:doc.letterHead' },
  {
    name: 'accountingLetterHeadsNew',
    authorizedAs: 'composite:doc.letterHead',
  },
  {
    name: 'accountingLetterHeadsRecord',
    authorizedAs: 'composite:doc.letterHead',
  },
  {
    name: 'accountingPrintHeadings',
    authorizedAs: 'composite:doc.printHeading',
  },
  {
    name: 'accountingPrintHeadingsNew',
    authorizedAs: 'composite:doc.printHeading',
  },
  {
    name: 'accountingPrintHeadingsRecord',
    authorizedAs: 'composite:doc.printHeading',
  },
  { name: 'accountingLanguages', authorizedAs: 'composite:doc.language' },
  { name: 'accountingLanguagesNew', authorizedAs: 'composite:doc.language' },
  { name: 'accountingLanguagesRecord', authorizedAs: 'composite:doc.language' },
  { name: 'accountingCountries', authorizedAs: 'composite:doc.country' },
  { name: 'accountingCountriesNew', authorizedAs: 'composite:doc.country' },
  { name: 'accountingCountriesRecord', authorizedAs: 'composite:doc.country' },
  {
    name: 'accountingJournalEntryTemplates',
    authorizedAs: 'composite:doc.journalEntryTemplate',
  },
  {
    name: 'accountingJournalEntryTemplatesNew',
    authorizedAs: 'composite:doc.journalEntryTemplate',
  },
  {
    name: 'accountingJournalEntryTemplatesRecord',
    authorizedAs: 'composite:doc.journalEntryTemplate',
  },
  {
    name: 'accountingFinancialReportTemplates',
    authorizedAs: 'composite:doc.financialReportTemplate',
  },
  {
    name: 'accountingFinancialReportTemplatesNew',
    authorizedAs: 'composite:doc.financialReportTemplate',
  },
  {
    name: 'accountingFinancialReportTemplatesRecord',
    authorizedAs: 'composite:doc.financialReportTemplate',
  },
  {
    name: 'accountingSubscriptionPlans',
    authorizedAs: 'composite:doc.subscriptionPlan',
  },
  {
    name: 'accountingSubscriptionPlansNew',
    authorizedAs: 'composite:doc.subscriptionPlan',
  },
  {
    name: 'accountingSubscriptionPlansRecord',
    authorizedAs: 'composite:doc.subscriptionPlan',
  },
  {
    name: 'accountingCostCenterAllocations',
    authorizedAs: 'composite:doc.costCenterAllocation',
  },
  {
    name: 'accountingCostCenterAllocationsNew',
    authorizedAs: 'composite:doc.costCenterAllocation',
  },
  {
    name: 'accountingCostCenterAllocationsRecord',
    authorizedAs: 'composite:doc.costCenterAllocation',
  },
  { name: 'accountingLedgerMerges', authorizedAs: 'composite:doc.ledgerMerge' },
  {
    name: 'accountingLedgerMergesNew',
    authorizedAs: 'composite:doc.ledgerMerge',
  },
  {
    name: 'accountingLedgerMergesRecord',
    authorizedAs: 'composite:doc.ledgerMerge',
  },
  // The two books of settlements in a foreign currency and the documents they open in place.
  {
    name: 'accountingForeignPartyBook',
    authorizedAs: 'settings:accounting.reports',
  },
  {
    name: 'accountingForeignPartyBookJournalEntry',
    authorizedAs: 'settings:accounting.reports',
  },
  {
    name: 'accountingForeignPartyBookPurchaseInvoice',
    authorizedAs: 'settings:accounting.reports',
  },
  {
    name: 'accountingForeignPartyBookSalesInvoice',
    authorizedAs: 'settings:accounting.reports',
  },
  {
    name: 'accountingForeignPaymentBook',
    authorizedAs: 'settings:accounting.reports',
  },
  {
    name: 'accountingForeignPaymentBookJournalEntry',
    authorizedAs: 'settings:accounting.reports',
  },
  {
    name: 'accountingForeignPaymentBookPurchaseInvoice',
    authorizedAs: 'settings:accounting.reports',
  },
  {
    name: 'accountingForeignPaymentBookSalesInvoice',
    authorizedAs: 'settings:accounting.reports',
  },
  { name: 'purchasing', authorizedAs: null },
  { name: 'purchaseInvoices', authorizedAs: 'composite:doc.purchaseInvoice' },
  {
    name: 'purchaseInvoicesNew',
    authorizedAs: 'composite:doc.purchaseInvoice',
  },
  {
    name: 'purchaseInvoicesRecord',
    authorizedAs: 'composite:doc.purchaseInvoice',
  },
  // Yêu cầu vật tư.
  {
    name: 'materialRequests',
    authorizedAs: 'composite:doc.materialRequest',
  },
  {
    name: 'materialRequestsNew',
    authorizedAs: 'composite:doc.materialRequest',
  },
  {
    name: 'materialRequestsRecord',
    authorizedAs: 'composite:doc.materialRequest',
  },
  // Hỏi giá, Báo giá nhà cung cấp và So sánh báo giá.
  {
    name: 'purchasingRfqs',
    authorizedAs: 'composite:doc.requestForQuotation',
  },
  {
    name: 'purchasingRfqsNew',
    authorizedAs: 'composite:doc.requestForQuotation',
  },
  {
    name: 'purchasingRfqsRecord',
    authorizedAs: 'composite:doc.requestForQuotation',
  },
  {
    name: 'purchasingRfqComparison',
    authorizedAs: 'composite:doc.supplierQuotation',
  },
  {
    name: 'purchasingQuotations',
    authorizedAs: 'composite:doc.supplierQuotation',
  },
  {
    name: 'purchasingQuotationsNew',
    authorizedAs: 'composite:doc.supplierQuotation',
  },
  {
    name: 'purchasingQuotationsRecord',
    authorizedAs: 'composite:doc.supplierQuotation',
  },
  // Purchase orders and receipts (edc7119b).
  {
    name: 'purchaseOrders',
    authorizedAs: 'composite:doc.purchaseOrder',
  },
  {
    name: 'purchaseOrdersNew',
    authorizedAs: 'composite:doc.purchaseOrder',
  },
  {
    name: 'purchaseOrdersRecord',
    authorizedAs: 'composite:doc.purchaseOrder',
  },
  {
    name: 'purchaseReceipts',
    authorizedAs: 'composite:doc.purchaseReceipt',
  },
  {
    name: 'purchaseReceiptsNew',
    authorizedAs: 'composite:doc.purchaseReceipt',
  },
  {
    name: 'purchaseReceiptsRecord',
    authorizedAs: 'composite:doc.purchaseReceipt',
  },
  {
    name: 'purchasingReturns',
    authorizedAs: 'composite:doc.purchaseReceipt',
  },
  {
    name: 'purchasingReturnsNew',
    authorizedAs: 'composite:doc.purchaseReceipt',
  },
  {
    name: 'purchasingReturnsRecord',
    authorizedAs: 'composite:doc.purchaseReceipt',
  },
  {
    name: 'purchasingLanded',
    authorizedAs: 'composite:doc.landedCostVoucher',
  },
  {
    name: 'purchasingLandedNew',
    authorizedAs: 'composite:doc.landedCostVoucher',
  },
  {
    name: 'purchasingLandedRecord',
    authorizedAs: 'composite:doc.landedCostVoucher',
  },
  {
    name: 'purchasingOpeningDebts',
    authorizedAs: 'settings:purchasing.settings',
  },
  {
    name: 'purchasingOpeningDebtsInvoice',
    authorizedAs: 'settings:purchasing.settings',
  },
  { name: 'purchasingPayables', authorizedAs: 'settings:purchasing.reports' },
  { name: 'purchasingPayments', authorizedAs: 'composite:doc.paymentEntry' },
  { name: 'purchasingPaymentsNew', authorizedAs: 'composite:doc.paymentEntry' },
  {
    name: 'purchasingPaymentsRecord',
    authorizedAs: 'composite:doc.paymentEntry',
  },
  {
    name: 'purchasingPaymentRequests',
    authorizedAs: 'composite:doc.paymentRequest',
  },
  {
    name: 'purchasingPaymentRequestsNew',
    authorizedAs: 'composite:doc.paymentRequest',
  },
  {
    name: 'purchasingPaymentRequestsRecord',
    authorizedAs: 'composite:doc.paymentRequest',
  },
  { name: 'purchasingReports', authorizedAs: 'settings:purchasing.reports' },
  {
    name: 'purchasingReportOpenOrders',
    authorizedAs: 'settings:purchasing.reports',
  },
  {
    name: 'purchasingReportOpenRequests',
    authorizedAs: 'settings:purchasing.reports',
  },
  {
    name: 'purchasingReportUnbilled',
    authorizedAs: 'settings:purchasing.reports',
  },
  {
    name: 'purchasingReportItemHistory',
    authorizedAs: 'settings:purchasing.reports',
  },
  {
    name: 'purchasingReportItemPurchases',
    authorizedAs: 'settings:purchasing.reports',
  },
  {
    name: 'purchasingReportAnalysis',
    authorizedAs: 'settings:purchasing.reports',
  },
  {
    name: 'purchasingReportComparison',
    authorizedAs: 'settings:purchasing.reports',
  },
  {
    name: 'purchasingReportJournal',
    authorizedAs: 'settings:accounting.reports',
  },
  { name: 'purchasingSuppliers', authorizedAs: 'composite:doc.supplier' },
  { name: 'purchasingSuppliersNew', authorizedAs: 'composite:doc.supplier' },
  { name: 'purchasingSuppliersRecord', authorizedAs: 'composite:doc.supplier' },
  {
    name: 'purchasingSupplierGroups',
    authorizedAs: 'composite:doc.supplierGroup',
  },
  {
    name: 'purchasingSupplierGroupsNew',
    authorizedAs: 'composite:doc.supplierGroup',
  },
  {
    name: 'purchasingSupplierGroupsRecord',
    authorizedAs: 'composite:doc.supplierGroup',
  },
  {
    name: 'purchasingBuyingPlaces',
    authorizedAs: 'composite:doc.buyingPlace',
  },
  {
    name: 'purchasingBuyingPlacesNew',
    authorizedAs: 'composite:doc.buyingPlace',
  },
  {
    name: 'purchasingBuyingPlacesRecord',
    authorizedAs: 'composite:doc.buyingPlace',
  },
  { name: 'excel', authorizedAs: null },
  { name: 'excelTask', authorizedAs: null },
  { name: 'excelImport', authorizedAs: null },
  { name: 'settingsHome', authorizedAs: null },
  { name: 'settingsUsers', authorizedAs: 'user:*' },
  { name: 'settingsUserCreate', authorizedAs: 'user:*' },
  { name: 'settingsUserInvitations', authorizedAs: 'user:*' },
  { name: 'settingsUser', authorizedAs: 'user:*' },
  { name: 'settingsUserEdit', authorizedAs: 'user:*' },
  {
    name: 'settingsPermissions',
    authorizedAs: 'settings:authorization.permission-sets',
  },
  {
    name: 'settingsRoleNew',
    authorizedAs: 'settings:authorization.permission-sets',
  },
  { name: 'settingsPermissionUser', authorizedAs: 'user:*' },
  {
    name: 'settingsPermissionAuditEvent',
    authorizedAs: 'settings:audit.events',
  },
  { name: 'settingsOrganization', authorizedAs: 'settings:org.units' },
  { name: 'settingsOrganizationUnitNew', authorizedAs: 'settings:org.units' },
  { name: 'settingsOrganizationUnitEdit', authorizedAs: 'settings:org.units' },
  {
    name: 'settingsOrganizationAuditEvent',
    authorizedAs: 'settings:audit.events',
  },
  { name: 'settingsOrganizationUnit', authorizedAs: 'settings:org.units' },
  {
    name: 'settingsOrganizationUnitDrawerEdit',
    authorizedAs: 'settings:org.units',
  },
  { name: 'settingsOrganizationUser', authorizedAs: 'user:*' },
  { name: 'accountingCompany', authorizedAs: 'settings:accounting.settings' },
  {
    name: 'accountingDefaultAccounts',
    authorizedAs: 'settings:accounting.settings',
  },
  {
    name: 'accountingAccountsSettings',
    authorizedAs: 'settings:accounting.settings',
  },
  {
    name: 'accountingExchangeRates',
    authorizedAs: 'settings:accounting.settings',
  },
  {
    name: 'accountingChartLoader',
    authorizedAs: 'settings:accounting.settings',
  },
  { name: 'accountingClosing', authorizedAs: 'settings:accounting.settings' },
  { name: 'accountingAutoEmail', authorizedAs: 'settings:accounting.reports' },
  {
    name: 'accountingSubmissionQueue',
    authorizedAs: 'settings:accounting.reports',
  },
  {
    name: 'accountingSubmissionQueueRequest',
    authorizedAs: 'settings:accounting.reports',
  },
  {
    name: 'generalSystemSettings',
    authorizedAs: 'settings:erp.systemSettings',
  },
  {
    name: 'generalSellingSettings',
    // Bán hàng's own item (migration 202612230200): it works with Kế toán off.
    authorizedAs: 'settings:sales.settings',
  },
  { name: 'fixedAssetsHome', authorizedAs: null },
  { name: 'fundsHome', authorizedAs: null },
  {
    name: 'generalBuyingSettings',
    // Mua hàng's own item since edc7119b (migration 202612170200): it works with Kế toán off.
    authorizedAs: 'settings:purchasing.settings',
  },
  {
    name: 'generalStockSettings',
    authorizedAs: 'settings:stock.settings',
  },
  {
    name: 'generalManufacturingSettings',
    authorizedAs: 'settings:manufacturing.settings',
  },
  {
    name: 'manufacturingFixedOverheads',
    authorizedAs: 'settings:manufacturing.fixedOverheads',
  },
  { name: 'auditEvents', authorizedAs: 'settings:audit.events' },
  { name: 'auditEvent', authorizedAs: 'settings:audit.events' },
  { name: 'auditRetention', authorizedAs: 'settings:audit.retention' },
  { name: 'settingsFeatures', authorizedAs: 'settings:erp.features' },
  { name: 'numberingSettings', authorizedAs: 'settings:numbering.series' },
  { name: 'numberingSeriesNew', authorizedAs: 'settings:numbering.series' },
  { name: 'numberingSeriesEdit', authorizedAs: 'settings:numbering.series' },
  { name: 'numberingSeriesNext', authorizedAs: 'settings:numbering.series' },
  { name: 'numberingHistory', authorizedAs: 'settings:numbering.series' },
  { name: 'processDefinitions', authorizedAs: 'settings:process' },
  { name: 'processDefinition', authorizedAs: 'settings:process' },
  { name: 'processDiagram', authorizedAs: 'settings:process' },
  { name: 'processParameters', authorizedAs: 'settings:process' },
  { name: 'processLogEvent', authorizedAs: 'settings:audit.events' },
  { name: 'processDelegations', authorizedAs: 'settings:process' },
  { name: 'processReplaceApprover', authorizedAs: 'settings:process' },
  { name: 'processRuns', authorizedAs: 'settings:process' },
  { name: 'processRun', authorizedAs: 'settings:process' },
  { name: 'notificationTypes', authorizedAs: 'settings:notification.settings' },
  { name: 'notificationType', authorizedAs: 'settings:notification.settings' },
  {
    name: 'notificationChannels',
    authorizedAs: 'settings:notification.settings',
  },
  { name: 'notificationHistory', authorizedAs: 'notification.logs' },
  { name: 'notificationLog', authorizedAs: 'notification.logs' },
  {
    name: 'notificationLegacy',
    authorizedAs: 'settings:notification.settings',
  },
  {
    name: 'notificationLegacyTemplate',
    authorizedAs: 'settings:notification.settings',
  },
  { name: 'excelAdminHistory', authorizedAs: 'settings:erp.excel' },
  { name: 'excelAdminTask', authorizedAs: 'settings:erp.excel' },
  { name: 'excelAdminSettings', authorizedAs: 'settings:erp.excel' },
  { name: 'printTemplates', authorizedAs: 'settings:erp.print' },
  { name: 'printTemplate', authorizedAs: 'settings:erp.print' },
  { name: 'printTemplateUpload', authorizedAs: 'settings:erp.print' },
  { name: 'printTemplateReplace', authorizedAs: 'settings:erp.print' },
  { name: 'printTags', authorizedAs: 'settings:erp.print' },
  { name: 'printLog', authorizedAs: 'settings:audit.events' },
  { name: 'backgroundJobs', authorizedAs: 'settings:jobs.backend' },
  { name: 'backgroundJobsFailed', authorizedAs: 'settings:jobs.backend' },
  { name: 'systemStatus', authorizedAs: 'settings:jobs.backend' },
  { name: 'budgetingHome', authorizedAs: null },
  { name: 'catalogsHome', authorizedAs: null },
  { name: 'databaseExplorer', authorizedAs: 'database-explorer' },
];

describe('app client routes', () => {
  it('registers System settings › Thông báo with three tabs, two drawers and the old template address', () => {
    // docs/design/notification-settings.md: the module no longer depends on a configured mailer.
    const built = resolveAppClientContributions([
      {
        packageName: '@nocobase/app-template-default',
        source: 'application',
        routes: createApplicationRoutes({}),
      },
    ]);
    expect(
      pagePaths(built.routes).filter((path) =>
        path.startsWith('/settings/notifications'),
      ),
    ).toEqual([
      '/settings/notifications/types',
      '/settings/notifications/types/:scenarioId',
      '/settings/notifications/channels',
      '/settings/notifications/history',
      '/settings/notifications/history/:logId',
      '/settings/notifications/templates',
      '/settings/notifications/templates/:templateId',
    ]);
    const module = built.routes
      .flatMap((route) => [route, ...(route.children ?? [])])
      .flatMap((route) => [route, ...(route.children ?? [])])
      .find((route) => route.name === 'notificationManagement');
    expect(module?.parent ?? 'settingsSystem').toBe('settingsSystem');
  });

  it('keeps the landing page and the authentication pages', () => {
    // The authentication plugin and this application have to agree on these paths: it sends an unknown visitor to
    // /login, sends a signed-in user who opens a guest page back to /, and mails a reset link to /reset-password,
    // while the sign-in form links to /forgot-password. Only their presence is asserted, so a page the
    // application adds is not a defect. Whether these four are guest pages is not checked here either: app-client
    // refuses any route that claims one of those paths without `auth: 'guest'`.
    expect(pagePaths(resolveRoutes().routes)).toEqual(
      expect.arrayContaining([
        '/',
        '/login',
        '/forgot-password',
        '/reset-password',
        // The page `deviceAuthorization()`'s verificationUri names, where a CLI's sign-in is approved.
        '/device',
      ]),
    );
  });

  it('loads every page component', async () => {
    const resolved = resolveRoutes();
    const loaders = componentLoadersIn(resolved.routes);
    // The tree above is filtered by loader, so an empty list would make the loop below pass without loading
    // anything at all.
    expect(loaders).not.toHaveLength(0);

    for (const componentLoader of loaders) {
      // The registered loader is already the wrapped one, so awaiting it holds every page to the contract that its
      // module default-exports a component. A page that moved or lost its default export fails here.
      await expect(componentLoader()).resolves.toMatchObject({
        default: expect.any(Function),
      });
    }
  });

  it('pins the page authorization of every signed-in page', () => {
    // A stored page grant records the page's `authz` resource id (`authorizedAs`), not its route `name`: changing an
    // id is a data change that has to migrate the grants that reference it, not a refactor — so changing this list
    // deliberately is the point. A new page that requires sign-in adds an entry here, because a page that checks
    // access is a new grant somebody has to be given.
    const resolved = resolveRoutes();

    // The landing page and the inbox opted out of page authorization, so they are reachable by every signed-in user.
    // Template 2.0.0-beta.11 registers the administration pages inside the settings categories, so their position among
    // the others follows the category tree rather than the order the application declares them; the set is what pins
    // the grants, and it is compared by name.
    expect([...pageAuthorizations(resolved.routes)].sort(byName)).toEqual(
      [...PAGE_AUTHORIZATIONS].sort(byName),
    );
  });

  it('does not declare the sign-up page while self-registration is off', () => {
    // docs/design/platform.md: administrators create accounts.
    expect(pagePaths(resolveRoutes().routes)).not.toContain('/register');
  });

  it('includes database browsing and supports business settings registration', async () => {
    // The built-in database browser joins the settings home without enabling business administration.
    // The category tree of template 2.0.0-beta.11 decides where each module sits among the others, so the set of
    // addresses is compared, not their order.
    expect(
      pagePaths(resolveRoutes().routes)
        .filter((path) => path.startsWith('/settings'))
        .sort(),
    ).toEqual(
      [
        '/settings',
        '/settings/users',
        '/settings/users/create',
        '/settings/users/invitations',
        '/settings/users/:userId',
        '/settings/users/:userId/edit',
        '/settings/permissions',
        '/settings/permissions/roles/new',
        '/settings/permissions/users/:userId',
        '/settings/permissions/log/:eventId',
        '/settings/organization',
        '/settings/organization/units/new',
        '/settings/organization/units/edit/:unitId',
        '/settings/organization/log/:eventId',
        '/settings/organization/units/:unitId',
        '/settings/organization/units/:unitId/edit',
        '/settings/organization/users/:userId',
        '/settings/features',
        '/settings/accounting/company',
        '/settings/accounting/default-accounts',
        '/settings/accounting/settings',
        '/settings/accounting/exchange-rates',
        '/settings/accounting/chart',
        '/settings/accounting/closing',
        '/settings/accounting/auto-email',
        '/settings/accounting/submission-queue',
        '/settings/accounting/submission-queue/:queueId',
        '/settings/general/system',
        '/settings/general/selling',
        '/settings/general/buying',
        '/settings/general/stock',
        '/settings/general/manufacturing',
        '/settings/manufacturing/fixedOverheads',
        '/settings/audit/events',
        '/settings/audit/events/:eventId',
        '/settings/audit/retention',
        '/settings/numbering',
        '/settings/numbering/new',
        '/settings/numbering/edit/:seriesId',
        '/settings/numbering/next/:seriesId',
        '/settings/numbering/history',
        '/settings/process/definitions',
        '/settings/process/definitions/:type',
        '/settings/process/definitions/:type/diagram',
        '/settings/process/definitions/:type/parameters',
        '/settings/process/definitions/:type/log/:eventId',
        '/settings/process/delegations',
        '/settings/process/delegations/replace',
        '/settings/process/runs',
        '/settings/process/runs/:id',
        '/settings/system-status',
        '/settings/notifications/types',
        '/settings/notifications/types/:scenarioId',
        '/settings/notifications/channels',
        '/settings/notifications/history',
        '/settings/notifications/history/:logId',
        '/settings/notifications/templates',
        '/settings/notifications/templates/:templateId',
        '/settings/excel',
        '/settings/excel/tasks/:taskId',
        '/settings/excel/settings',
        '/settings/print/templates',
        '/settings/print/templates/:templateId',
        '/settings/print/templates/:templateId/replace',
        '/settings/print/templates/upload',
        '/settings/print/tags',
        '/settings/print/log',
        '/settings/background-jobs',
        '/settings/background-jobs/failed',
        '/settings/database-explorer',
      ].sort(),
    );
    const built = resolveAppClientContributions([
      {
        packageName: '@nocobase/app-template-default',
        routes: applicationRoutes,
        source: 'application',
      },
    ]);
    expect([...pageAuthorizations(built.routes)].sort(byName)).toEqual(
      [...PAGE_AUTHORIZATIONS].sort(byName),
    );
    for (const loader of componentLoadersIn(built.routes))
      await expect(loader()).resolves.toMatchObject({
        default: expect.any(Function),
      });
  });

  it('keeps the inbox out of the application navigation', () => {
    // The inbox is reached from the header's inbox button, so it deliberately declares no menu entry.
    expect(
      applicationRoutes[0].routes.find((route) => route.name === 'inbox'),
    ).not.toHaveProperty('navigation');
  });
});

/** This application's own contribution, registered the way the client runtime registers it. */
function resolveRoutes() {
  return resolveAppClientContributions([
    {
      packageName: '@nocobase/app-template-default',
      routes: applicationRoutes,
      source: 'application',
    },
  ]);
}

/**
 * The paths of the pages a route tree registers. A menu group names no component, so it carries no path of its own
 * and inherits its parent's — filtering on `componentLoader` is what keeps that inherited path out of the list.
 */
function pagePaths(routes: readonly AppClientRegisteredRoute[]): string[] {
  return routes.flatMap((route) => [
    ...(route.componentLoader ? [route.path] : []),
    ...pagePaths(route.children ?? []),
  ]);
}

/** Every page loader in a tree, at any depth. */
function componentLoadersIn(
  routes: readonly AppClientRegisteredRoute[],
): AppClientRouteComponentLoader[] {
  return routes.flatMap((route) => [
    ...(route.componentLoader ? [route.componentLoader] : []),
    ...componentLoadersIn(route.children ?? []),
  ]);
}

/** Page authorization comes directly from the registered tree. */
function pageAuthorizations(
  routes: readonly AppClientRegisteredRoute[],
): { name: string; authorizedAs: string | null }[] {
  return routes.flatMap((route) => [
    ...(route.componentLoader && route.auth === 'required'
      ? [
          {
            name: route.name,
            authorizedAs:
              route.authz === 'skip'
                ? null
                : route.authz === 'unrestricted'
                  ? 'unrestricted'
                  : route.authz.resource.type === 'page'
                    ? route.authz.resource.id
                    : `${route.authz.resource.type}:${route.authz.resource.id}`,
          },
        ]
      : []),
    ...pageAuthorizations(route.children ?? []),
  ]);
}
