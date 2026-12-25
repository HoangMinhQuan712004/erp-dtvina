import type { Application } from '@nocobase/app-server/application';
import type { AppRouteContribution } from '@nocobase/app-server/router';

import { accountingRoutes } from './accounting.js';
import { erpSettingsRoutes } from './erp-settings.js';
import { erpSetupRoutes } from './erp-setup.js';
import { accountingFxRoutes } from './accounting-fx.js';
import { accountingBudgetRoutes } from './accounting-budget.js';
import { accountingDeferredRoutes } from './accounting-deferred.js';
import { accountingAssetRoutes } from './accounting-assets.js';
import { assetsRoutes } from './assets.js';
import { accountingAssetActionRoutes } from './accounting-asset-actions.js';
import { accountingAssetAdjustRoutes } from './accounting-asset-adjust.js';
import { accountingDepreciationRoutes } from './accounting-depreciation.js';
import { accountingHintRoutes } from './accounting-hints.js';
import { accountingHomeRoutes } from './accounting-home.js';
import { accountingDimensionRoutes } from './accounting-dimensions.js';
import { accountingPeriodRoutes } from './accounting-periods.js';
import { approvalRoutes } from './approval.js';
import { featureRoutes } from './features.js';
import { companyTypeRoutes } from './company-type.js';
import { assignmentRoutes } from './assignment.js';
import { auditRoutes } from './audit.js';
import { journalEntryRoutes } from './journal-entry.js';
import { accountingReportRoutes } from './accounting-reports.js';
import { aiAssistantRoutes } from './ai-assistant.js';
import { aiApprovalRoutes } from './ai-approval.js';
import { aiReportRoutes } from './ai-reports.js';
import { accountingCustomReportRoutes } from './accounting-custom-reports.js';
import { accountingFinancialRoutes } from './accounting-financial.js';
import { accountingReportsB16Routes } from './accounting-reports-b16.js';
import { accountingReportsAssetsRoutes } from './accounting-reports-assets.js';
import { accountingAutoReconcileRoutes } from './accounting-auto-reconcile.js';
import { accountingBankRoutes } from './accounting-bank.js';
import { accountingRepostRoutes } from './accounting-repost.js';
import { stockClosingRoutes } from './stock-closing.js';
import { stockPanelRoutes } from './stock-panels.js';
import { stockTraceabilityRoutes } from './stock-traceability.js';
import { stockQualityRoutes } from './stock-quality.js';
import { stockVariantRoutes } from './stock-variants.js';
import { stockReportRoutes } from './stock-reports.js';
import { stockValuationRoutes } from './stock-valuation.js';
import { stockVoucherRoutes } from './stock-vouchers.js';
import { uomRoutes } from './uoms.js';
import { accountingLetterRoutes } from './accounting-letters.js';
import { accountingNoteRoutes } from './accounting-notes.js';
import { accountingAutoEmailRoutes } from './accounting-auto-email.js';
import { submissionQueueRoutes } from './submission-queue.js';
import { accountingRecurringRoutes } from './accounting-recurring.js';
import { accountingRequestRoutes } from './accounting-requests.js';
import { accountingTaxRoutes } from './accounting-tax.js';
import { ledgerRoutes } from './ledger.js';
import { openingInvoiceRoutes } from './opening-invoices.js';
import { paymentRoutes } from './payments.js';
import { reconciliationRoutes } from './reconciliation.js';
import { clientErrorRoutes } from './client-errors.js';
import { dimensionSyncRoutes } from './dimension-sync.js';
import { codeRoutes } from './codes.js';
import { documentRoutes } from './documents.js';
import { excelRoutes } from './excel.js';
import { printRoutes } from './print.js';
import { notificationSettingsRoutes } from './notification-settings.js';
import { numberingRoutes } from './numbering.js';
import { organizationRoutes } from './organization.js';
import { orgGridRoutes } from './org-grid.js';
import { permissionModuleRoutes } from './permission-modules.js';
import { permissionRoutes } from './permissions.js';
import { processRoutes } from './process.js';
import { itemImageRoutes } from './item-image.js';
import { priceBoardRoutes } from './price-board.js';
import { commentFileRoutes } from './comment-files.js';
import { recordPageRoutes } from './record-page.js';
import { todoRoutes } from './todo.js';
import { inboxRoutes } from './inbox.js';
import { searchRoutes } from './search.js';
import { tableSettingsRoutes } from './table-settings.js';
import { meSessionsRoutes } from './me-sessions.js';
import { meProfileEditRoutes } from './me-profile-edit.js';
import { meProfileRoutes } from './me-profile.js';
import { apiKeyUsageRoutes } from './api-key-usage.js';
import { meFiguresRoutes } from './me-figures.js';
import { userAdminRoutes } from './user-admin.js';
import { authSupportRoutes } from './auth-support.js';
import { usersListRoutes } from './users-list.js';
import { backgroundJobsRoutes } from './background-jobs.js';
import { systemStatusRoutes } from './system-status.js';
import { schedulerRecentRunsRoutes } from './scheduler-recent-runs.js';
import { technicalFiguresRoutes } from './technical-figures.js';
import { settingsFiguresRoutes } from './settings-figures.js';
import { settingsFrontRoutes } from './settings-front.js';
import { publicBrandRoutes } from './public-brand.js';
import { purchasingRoutes } from './purchasing.js';
import { salesRoutes } from './sales.js';
import { salesInvoiceRoutes } from './sales-invoices.js';
import { salesSellingRoutes } from './sales-selling.js';
import { salesCollectRoutes } from './sales-collect.js';
import { salesReceivableRoutes } from './sales-receivables.js';
import { salesOpeningDebtRoutes } from './sales-opening-debts.js';
import { manufacturingRoutes } from './manufacturing.js';
import { manufacturingProductionRoutes } from './manufacturing-production.js';
import { stockUsableRoutes } from './stock-usable.js';
import { purchasingOrderRoutes } from './purchasing-orders.js';
import { purchasingDebtRoutes } from './purchasing-debts.js';
import { purchasingInvoiceRoutes } from './purchasing-invoices.js';
import { purchasingPayRoutes } from './purchasing-pay.js';
import { purchasingRequestRoutes } from './purchasing-requests.js';
import { purchasingQuoteRoutes } from './purchasing-quotes.js';
import { purchasingBuyingListRoutes } from './purchasing-buying-lists.js';
import { purchasingBuyingReportRoutes } from './purchasing-buying-reports.js';
import { reportRoutes } from './reports.js';
import { purchasingReturnRoutes } from './purchasing-returns.js';
import { purchasingLandedRoutes } from './purchasing-landed.js';
import { salesReturnRoutes } from './sales-returns.js';

const routes: readonly AppRouteContribution<Application>[] = [
  publicBrandRoutes,
  featureRoutes,
  companyTypeRoutes,
  dimensionSyncRoutes,
  clientErrorRoutes,
  auditRoutes,
  tableSettingsRoutes,
  meSessionsRoutes,
  meProfileRoutes,
  meProfileEditRoutes,
  apiKeyUsageRoutes,
  meFiguresRoutes,
  organizationRoutes,
  orgGridRoutes,
  documentRoutes,
  excelRoutes,
  printRoutes,
  commentFileRoutes,
  itemImageRoutes,
  priceBoardRoutes,
  recordPageRoutes,
  todoRoutes,
  searchRoutes,
  inboxRoutes,
  numberingRoutes,
  processRoutes,
  approvalRoutes,
  assignmentRoutes,
  permissionRoutes,
  permissionModuleRoutes,
  usersListRoutes,
  userAdminRoutes,
  authSupportRoutes,
  codeRoutes,
  backgroundJobsRoutes,
  systemStatusRoutes,
  schedulerRecentRunsRoutes,
  technicalFiguresRoutes,
  settingsFiguresRoutes,
  settingsFrontRoutes,
  notificationSettingsRoutes,
  accountingRoutes,
  erpSettingsRoutes,
  erpSetupRoutes,
  accountingHintRoutes,
  accountingHomeRoutes,
  accountingPeriodRoutes,
  accountingDimensionRoutes,
  accountingFxRoutes,
  accountingBudgetRoutes,
  accountingDeferredRoutes,
  accountingAssetRoutes,
  assetsRoutes,
  accountingDepreciationRoutes,
  accountingAssetActionRoutes,
  accountingAssetAdjustRoutes,
  ledgerRoutes,
  accountingReportRoutes,
  aiReportRoutes,
  aiApprovalRoutes,
  aiAssistantRoutes,
  accountingFinancialRoutes,
  accountingCustomReportRoutes,
  accountingReportsB16Routes,
  accountingReportsAssetsRoutes,
  accountingRepostRoutes,
  stockClosingRoutes,
  stockPanelRoutes,
  stockVariantRoutes,
  stockTraceabilityRoutes,
  stockQualityRoutes,
  stockReportRoutes,
  stockValuationRoutes,
  stockVoucherRoutes,
  uomRoutes,
  accountingRequestRoutes,
  accountingLetterRoutes,
  accountingNoteRoutes,
  accountingAutoEmailRoutes,
  submissionQueueRoutes,
  accountingRecurringRoutes,
  accountingAutoReconcileRoutes,
  accountingBankRoutes,
  accountingTaxRoutes,
  journalEntryRoutes,
  paymentRoutes,
  reconciliationRoutes,
  openingInvoiceRoutes,
  purchasingRoutes,
  salesRoutes,
  salesSellingRoutes,
  salesInvoiceRoutes,
  salesCollectRoutes,
  salesReceivableRoutes,
  salesOpeningDebtRoutes,
  manufacturingRoutes,
  manufacturingProductionRoutes,
  stockUsableRoutes,
  purchasingOrderRoutes,
  purchasingDebtRoutes,
  purchasingInvoiceRoutes,
  purchasingPayRoutes,
  purchasingRequestRoutes,
  purchasingQuoteRoutes,
  purchasingBuyingListRoutes,
  purchasingBuyingReportRoutes,
  reportRoutes,
  purchasingReturnRoutes,
  purchasingLandedRoutes,
  salesReturnRoutes,
];

export default routes;
