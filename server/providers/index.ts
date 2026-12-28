import CollectionReadCacheProvider from './collection-read-cache.js';
import AccountingProvider from './accounting.js';
import ApprovalProvider from './approval.js';
import AssignmentProvider from './assignment.js';
import AuditProvider from './audit.js';
import FeaturesProvider from './features.js';
import CompanyTypeProvider from './company-type.js';
import CatalogsProvider from './catalogs.js';
import DocumentsProvider from './documents.js';
import ExcelProvider from './excel.js';
import SubmissionQueueProvider from './submission-queue.js';
import PrintProvider from './print.js';
import NotificationManagementProvider from './notification-management.js';
import NotificationSettingsProvider from './notification-settings.js';
import OrganizationProvider from './organization.js';
import PermissionsProvider from './permissions.js';
import ProcessProvider from './process.js';
import InvoicesProvider from './invoices.js';
import PaymentsProvider from './payments.js';
import BankProvider from './bank.js';
import ForeignCurrencyProvider from './foreign-currency.js';
import BudgetProvider from './budget.js';
import AccountingDeferredProvider from './accounting-deferred.js';
import AssetsProvider from './assets.js';
import AccountingControlsProvider from './accounting-controls.js';
import AccountingReportsProvider from './accounting-reports.js';
import AccountingFinancialProvider from './accounting-financial.js';
import PurchasingProvider from './purchasing.js';
import SalesProvider from './sales.js';
import ManufacturingProvider from './manufacturing.js';
import StockProvider from './stock.js';
import StockVariantsProvider from './stock-variants.js';
import PurchasingDocumentsProvider from './purchasing-documents.js';
import PurchasingRequestsProvider from './purchasing-requests.js';
import PurchasingQuotesProvider from './purchasing-quotes.js';
import RecordAttachmentsProvider from './record-attachments.js';
import RecordPageProvider from './record-page.js';
import TableSettingsProvider from './table-settings.js';
import SubmissionProvider from './submission.js';
import UserAdminProvider from './user-admin.js';
import BackgroundJobsProvider from './background-jobs.js';
import SystemStatusProvider from './system-status.js';
import MeNoticesProvider from './me-notices.js';
import AgentsAccessProvider from '../agents/access-provider.js';
import ApprovalAiProvider from '../agents/approval-provider.js';
import AiReportsProvider from '../agents/reports-provider.js';
import CliActionGateProvider from './cli-action-gate.js';
// Project edition: dtvina.
import DtvinaProvider from '../project/dtvina/providers.js';
import ConversationSharingProvider from './conversation-sharing.js';
import type { ApplicationServiceProviderConstructor } from '@nocobase/app-server/application';

const serviceProviders: readonly ApplicationServiceProviderConstructor[] = [
  // First: every provider after it reads collection definitions.
  CollectionReadCacheProvider,
  SubmissionProvider,
  AuditProvider,
  FeaturesProvider,
  // After the features: it places its permission in their section.
  CompanyTypeProvider,
  TableSettingsProvider,
  OrganizationProvider,
  DocumentsProvider,
  // Accounting before the catalogs: a customer names an account and a payment terms template; the catalogs before purchasing,
  // whose suppliers name a price list.
  AccountingProvider,
  CatalogsProvider,
  PurchasingProvider,
  SalesProvider,
  // The invoices name customers, items and suppliers, so they come after the catalogs and purchasing.
  InvoicesProvider,
  // The payment entry names the invoices, so it comes right after them.
  PaymentsProvider,
  // The frozen date, the credit limit and the opening invoice tool plug into the posting path and the invoices above.
  AccountingControlsProvider,
  // The exchange gain or loss journals of the payments above, and the currency catalogs' rules (B17).
  ForeignCurrencyProvider,
  BudgetProvider,
  AccountingDeferredProvider,
  // Yêu cầu vật tư: before the stock entry and the order that are made from it.
  PurchasingRequestsProvider,
  // Hỏi giá and Báo giá: before the order that is made from a quotation.
  PurchasingQuotesProvider,
  // The stock core (K1a): the ledger, valuation, closing and the repost job; after the posting path it writes to.
  StockProvider,
  // K57a: ten or more new variants, and a template's change that reaches over thirty, run as a job.
  StockVariantsProvider,
  // The order and the receipt: a receipt writes the stock ledger.
  PurchasingDocumentsProvider,
  // Sản xuất (dot 0): after the catalogs, the accounts and the stock it names; its switch `manufacturing` closes it.
  ManufacturingProvider,
  // Project edition: dtvina, after the orders and the invoices its goods slips are made from and write.
  DtvinaProvider,
  // The fixed assets: the card and the movement name items, locations and categories declared above (B20-1).
  AssetsProvider,
  // The bank transactions match the vouchers above and the bank accounts of the accounting catalogs (B15).
  BankProvider,
  // The reports read the ledgers the providers above write.
  AccountingReportsProvider,
  // The financial statements, their report templates and saved runs (B16).
  AccountingFinancialProvider,
  RecordAttachmentsProvider,
  ProcessProvider,
  ApprovalProvider,
  AssignmentProvider,
  RecordPageProvider,
  ExcelProvider,
  // The submit and cancel of an entry of more than 100 lines, run by a job (`journal_entry.py:216-234`).
  SubmissionQueueProvider,
  PrintProvider,
  PermissionsProvider,
  UserAdminProvider,
  NotificationManagementProvider,
  NotificationSettingsProvider,
  BackgroundJobsProvider,
  // Tình trạng hệ thống: after the notification settings, whose switches its notices read.
  SystemStatusProvider,
  // Personal notices (key about to expire, "Báo quản trị"): after the notification settings they register kinds in.
  MeNoticesProvider,
  // The AI assistant (.agents/rules/agents.md): the business-action levels (all `none`) and the directory of people.
  AgentsAccessProvider,
  // The accounting reports as tools of the chat and commands of the command line (`.agents/rules/agents.md`); after the providers it reads.
  AiReportsProvider,
  ApprovalAiProvider,
  ConversationSharingProvider,
  // Which business actions a command-line caller holds (`gate.set`): the report commands are offered by this. It was written with the
  // runner but never listed here until the report commands needed it.
  CliActionGateProvider,
];

export default serviceProviders;
