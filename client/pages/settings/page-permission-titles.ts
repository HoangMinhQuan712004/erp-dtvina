import { CATALOG_PLACES } from '../catalogs/modules.js';
import type { PagePermissionTitles } from './page-permissions.js';

/** Permission labels for application pages without navigation/breadcrumb titles (including overlays).
 * Keys are existing route names; values are application translation keys.
 * Do not add navigation/breadcrumbs or change authorization ids just to name a permission.
 */
export const pagePermissionTitles: PagePermissionTitles = {
  // A template's drawer shares the templates tab's grant (`erp.print` manage).
  printTemplate: 'print.admin.templatesTab',
  printTemplateUpload: 'print.admin.templatesTab',
  printTemplateReplace: 'print.admin.templatesTab',
  // A notification's drawer shares the delivery history's grant (`page:notification.logs`).
  notificationLog: 'notificationSettings.history.tab',
  // The add forms and drawers of the stock entry and the count share their list's grant.
  stockEntriesNew: 'stockScreens.entry.title',
  stockEntriesRecord: 'stockScreens.entry.title',
  stockCountsNew: 'stockScreens.count.title',
  stockCountsRecord: 'stockScreens.count.title',
  stockQualityInspectionsNew: 'stockQuality.screens.title',
  stockQualityInspectionsRecord: 'stockQuality.screens.title',
  // A journal entry's add form and drawer share their list's grant.
  accountingJournalEntriesNew: 'accountingDocument.journal.title',
  accountingJournalEntriesRecord: 'accountingDocument.journal.title',
  accountingPeriodClosingsNew: 'accountingClosing.title',
  accountingPeriodClosingsRecord: 'accountingClosing.title',
  // The add form and the drawer of the allocation, the two reposts and the ledger merge share their list's grant.
  accountingCostCenterAllocationsNew: 'accounting.costCenterAllocation.title',
  accountingCostCenterAllocationsRecord:
    'accounting.costCenterAllocation.title',
  accountingRepostAccountingLedgersNew:
    'accounting.repostAccountingLedger.title',
  accountingRepostAccountingLedgersRecord:
    'accounting.repostAccountingLedger.title',
  accountingRepostPaymentLedgersNew: 'accounting.repostPaymentLedger.title',
  accountingRepostPaymentLedgersRecord: 'accounting.repostPaymentLedger.title',
  accountingUnreconcilePaymentsNew: 'accounting.unreconcilePayment.title',
  accountingUnreconcilePaymentsRecord: 'accounting.unreconcilePayment.title',
  accountingLedgerMergesNew: 'catalogs.types.ledgerMerge',
  accountingLedgerMergesRecord: 'catalogs.types.ledgerMerge',
  // The add forms and drawers of the dunning, the payment request and the automatic reconciliation share their list's grant.
  accountingDunningsNew: 'accounting.dunning.title',
  accountingDunningsRecord: 'accounting.dunning.title',
  accountingPaymentRequestsNew: 'accounting.paymentRequest.title',
  accountingPaymentRequestsRecord: 'accounting.paymentRequest.title',
  // The add forms and drawers of the asset card and the asset movement share their list's grant.
  accountingAssetsNew: 'accounting.asset.title',
  accountingAssetsRecord: 'accounting.asset.title',
  accountingAssetMovementsNew: 'accounting.assetMovement.title',
  accountingAssetMovementsRecord: 'accounting.assetMovement.title',
  accountingAssetValueAdjustmentsNew: 'accounting.assetValueAdjustment.title',
  accountingAssetValueAdjustmentsRecord:
    'accounting.assetValueAdjustment.title',
  accountingAssetRepairsNew: 'accounting.assetRepair.title',
  accountingAssetRepairsRecord: 'accounting.assetRepair.title',
  accountingAssetCapitalizationsNew: 'accounting.assetCapitalization.title',
  accountingAssetCapitalizationsRecord: 'accounting.assetCapitalization.title',
  accountingAssetShiftsNew: 'accounting.assetShiftAllocation.title',
  accountingAssetShiftsRecord: 'accounting.assetShiftAllocation.title',
  accountingMaintenanceLogsNew: 'accounting.assetMaintenanceLog.title',
  accountingMaintenanceLogsRecord: 'accounting.assetMaintenanceLog.title',
  accountingRevaluationsNew: 'accounting.exchangeRateRevaluation.title',
  accountingRevaluationsRecord: 'accounting.exchangeRateRevaluation.title',
  // The add form and drawer of Chạy phân bổ share their list's grant.
  accountingProcessDeferredNew: 'accounting.processDeferred.title',
  accountingProcessDeferredRecord: 'accounting.processDeferred.title',
  // The add form and drawer of Chạy thuê bao share their list's grant.
  accountingProcessSubscriptionsNew: 'accounting.processSubscription.title',
  accountingProcessSubscriptionsRecord: 'accounting.processSubscription.title',
  accountingBankGuaranteesNew: 'accounting.bankGuarantee.title',
  accountingBankGuaranteesRecord: 'accounting.bankGuarantee.title',
  accountingBudgetsNew: 'accounting.budget.title',
  accountingBudgetsRecord: 'accounting.budget.title',
  accountingAutoReconciliationsNew:
    'accounting.processPaymentReconciliation.title',
  accountingAutoReconciliationsRecord:
    'accounting.processPaymentReconciliation.title',
  // A bank transaction's drawer over the reconciliation shares its grant.
  accountingBankReconciliationRecord: 'accountingBank.recon.title',
  // A payment entry's add form and drawer share their list's grant.
  accountingPaymentEntriesNew: 'accountingPayment.title',
  accountingPaymentEntriesRecord: 'accountingPayment.title',
  salesReceiptsNew: 'accountingPayment.title',
  salesReceiptsRecord: 'accountingPayment.title',
  // The invoices the opening tool made open as drawers over it and share its grant (`accounting.openingInvoices`).
  accountingOpeningInvoicesSalesInvoice: 'accountingOpening.title',
  accountingOpeningInvoicesPurchaseInvoice: 'accountingOpening.title',
  salesInvoicesNew: 'accountingInvoice.sales.title',
  salesInvoicesRecord: 'accountingInvoice.sales.title',
  materialRequestsNew: 'purchasingScreens.request.title',
  materialRequestsRecord: 'purchasingScreens.request.title',
  manufacturingBomsNew: 'manufacturingScreens.bom.title',
  manufacturingBomsRecord: 'manufacturingScreens.bom.title',
  manufacturingWorkOrdersNew: 'manufacturingScreens.workOrder.title',
  manufacturingWorkOrdersRecord: 'manufacturingScreens.workOrder.title',
  manufacturingJobCardsRecord: 'manufacturingScreens.jobCard.title',
  manufacturingCostingsNew: 'manufacturingScreens.costing.title',
  manufacturingCostingsRecord: 'manufacturingScreens.costing.title',
  manufacturingTransfersNew: 'manufacturingScreens.paper.title.manufactureTransfer',
  manufacturingTransfersRecord: 'manufacturingScreens.paper.title.manufactureTransfer',
  manufacturingEntriesNew: 'manufacturingScreens.paper.title.manufactureEntry',
  manufacturingEntriesRecord: 'manufacturingScreens.paper.title.manufactureEntry',
  manufacturingJobCardsNew: 'manufacturingScreens.jobCard.title',
  manufacturingConsumptionsNew: 'manufacturingScreens.paper.title.manufactureConsumption',
  manufacturingConsumptionsRecord: 'manufacturingScreens.paper.title.manufactureConsumption',
  purchasingRfqsNew: 'purchasingQuotes.rfq.title',
  purchasingRfqsRecord: 'purchasingQuotes.rfq.title',
  purchasingQuotationsNew: 'purchasingQuotes.quotation.title',
  purchasingQuotationsRecord: 'purchasingQuotes.quotation.title',
  salesQuotationsNew: 'sales.screens.quotation.title',
  salesQuotationsRecord: 'sales.screens.quotation.title',
  salesOrdersNew: 'sales.screens.order.title',
  salesOrdersRecord: 'sales.screens.order.title',
  salesDeliveryNotesNew: 'sales.screens.delivery.title',
  salesDeliveryNotesRecord: 'sales.screens.delivery.title',
  salesReturnsNew: 'sales.returns.newTitle',
  purchaseOrdersNew: 'purchasingScreens.order.title',
  purchaseOrdersRecord: 'purchasingScreens.order.title',
  purchaseReceiptsNew: 'purchasingScreens.receipt.title',
  purchaseReceiptsRecord: 'purchasingScreens.receipt.title',
  purchasingLandedNew: 'purchasingLanded.title',
  purchasingLandedRecord: 'purchasingLanded.title',
  purchaseInvoicesNew: 'accountingInvoice.purchase.title',
  purchaseInvoicesRecord: 'accountingInvoice.purchase.title',
  // A report's voucher drawers share the report's grant (`accounting.reports`).
  ...Object.fromEntries(
    [
      ['accountingGeneralLedger', 'accountingReports.generalLedger.title'],
      ['accountingPartyLedger', 'accountingReports.partyLedger.title'],
      ['accountingAgingReceivable', 'accountingReports.agingReceivable.title'],
      ['accountingAgingPayable', 'accountingReports.agingPayable.title'],
      ['salesAgingReceivable', 'accountingReports.agingReceivable.title'],
      ['salesPartyLedger', 'accountingReports.partyLedger.title'],
      ['salesPartySummary', 'analysis.partySummary.menu'],
      ['accountingTaxStatement', 'accountingReports.taxStatement.title'],
      ['accountingVatReturn', 'vatReturn.menu'],
      ['accountingDayBook', 'auditBooks.dayBook.menu'],
      ['accountingForeignPartyBook', 'fxBooks.party.menu'],
      ['accountingForeignPaymentBook', 'fxBooks.payment.menu'],
      ['accountingAuditBooks', 'auditBooks.audit.menu'],
    ].flatMap(([name, title]) =>
      ['SalesInvoice', 'PurchaseInvoice', 'JournalEntry'].map((voucher) => [
        `${name}${voucher}`,
        title,
      ]),
    ),
  ),
  // The asset reports (B20-R): their card drawers (and the ledger's journal drawer) share the report's grant.
  accountingAssetRegisterAsset: 'assetReports.register.title',
  accountingAssetDepreciationLedgerAsset: 'assetReports.ledger.title',
  accountingAssetDepreciationLedgerJournalEntry: 'assetReports.ledger.title',
  accountingAssetBalancesAsset: 'assetReports.balances.title',
  // The equipment reports (TS0) have no drawer of their own: their rows link to the card page.
  // A saved report run's drawer shares the list's grant (`accounting.reports`).
  accountingReportRunsRecord: 'financial.runs.title',
  // A catalog's add form and record drawer share their list's grant.
  ...Object.fromEntries(
    CATALOG_PLACES.flatMap((place) =>
      ['New', 'Record'].map((child) => [
        `${place.name}${child}`,
        `catalogs.${place.key}.title`,
      ]),
    ),
  ),
};
