import type { AppClientRouteDefinition } from '@nocobase/app-client/plugins';
import { ArrowLeftRight, CalendarCheck, FileUp, Landmark } from 'lucide-react';

const title = 'accountingBank.recon.title';

/**
 * "Đối chiếu ngân hàng" under the accounting module (docs/design/accounting-fields/gd2-ngan-hang.md 4): a tool page; a transaction
 * opens as the page's drawer. The grant is the bank transaction type's (the server checks update on each write).
 */
export const BANK_RECONCILIATION_ROUTE: AppClientRouteDefinition = {
  name: 'accountingBankReconciliation',
  path: 'bank-reconciliation',
  auth: 'required',
  authz: {
    resource: { type: 'composite', id: 'doc.bankTransaction' },
    action: 'view',
  },
  navigation: { title, icon: Landmark },
  breadcrumb: { title },
  componentLoader: () =>
    import('./reconcile-page.js').then((page) => ({
      default: page.BankReconciliationPage,
    })),
  children: [
    {
      name: 'accountingBankReconciliationRecord',
      path: ':id',
      presentation: { kind: 'drawer', title: 'accountingBank.drawer.title' },
      componentLoader: () =>
        import('./transaction-drawer.js').then((page) => ({
          default: page.BankTransactionDrawer,
        })),
    },
  ],
};

/** "Nhập sao kê": the statement import; the grants are the bank transaction type's (create, import). */
export const BANK_STATEMENT_ROUTE: AppClientRouteDefinition = {
  name: 'accountingBankStatements',
  path: 'bank-statements',
  auth: 'required',
  authz: {
    resource: { type: 'composite', id: 'doc.bankTransaction' },
    action: 'create',
  },
  navigation: { title: 'accountingBank.statement.title', icon: FileUp },
  breadcrumb: { title: 'accountingBank.statement.title' },
  componentLoader: () =>
    import('./statement-page.js').then((page) => ({
      default: page.BankStatementPage,
    })),
};

/** "Ngày tiền về": the clearance tool; the settings item `accounting.bankClearance` (clear), which the server checks again. */
export const BANK_CLEARANCE_ROUTE: AppClientRouteDefinition = {
  name: 'accountingBankClearance',
  path: 'bank-clearance',
  auth: 'required',
  authz: {
    resource: { type: 'settings', id: 'accounting.bankClearance' },
    action: 'clear',
  },
  navigation: { title: 'accountingBank.clearance.title', icon: CalendarCheck },
  breadcrumb: { title: 'accountingBank.clearance.title' },
  componentLoader: () =>
    import('./clearance-page.js').then((page) => ({
      default: page.BankClearancePage,
    })),
};

/** The report "Đối chiếu ngân hàng" under the Báo cáo heading: the settings item `accounting.reports` (view). */
export const BANK_REPORT_ROUTE: AppClientRouteDefinition = {
  name: 'accountingBankReconciliationStatement',
  path: 'reports/bank-reconciliation',
  auth: 'required',
  authz: {
    resource: { type: 'settings', id: 'accounting.reports' },
    action: 'view',
  },
  navigation: { title: 'accountingBank.report.title', icon: Landmark },
  breadcrumb: { title: 'accountingBank.report.title' },
  componentLoader: () =>
    import('./report-page.js').then((page) => ({
      default: page.BankReconciliationReportPage,
    })),
};

/**
 * "Giao dịch ngân hàng" (ERPNext's Bank Transaction list), first in the Banking group: every transaction, matched or not. A row opens
 * the drawer the reconciliation tool uses; the grant is the bank transaction type's view.
 */
export const BANK_TRANSACTIONS_ROUTE: AppClientRouteDefinition = {
  name: 'accountingBankTransactions',
  path: 'bank-transactions',
  auth: 'required',
  authz: {
    resource: { type: 'composite', id: 'doc.bankTransaction' },
    action: 'view',
  },
  navigation: { title: 'accountingBank.transactions.title', icon: ArrowLeftRight },
  breadcrumb: { title: 'accountingBank.transactions.title' },
  componentLoader: () =>
    import('./transaction-list-page.js').then((page) => ({
      default: page.BankTransactionListPage,
    })),
  children: [
    {
      name: 'accountingBankTransactionsRecord',
      path: ':id',
      presentation: { kind: 'drawer', title: 'accountingBank.drawer.title' },
      componentLoader: () =>
        import('./transaction-drawer.js').then((page) => ({
          default: page.BankTransactionDrawer,
        })),
    },
  ],
};
