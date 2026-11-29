import type { AppClientRouteDefinition } from '@nocobase/app-client/plugins';
import { Scale } from 'lucide-react';
import { createElement } from 'react';

import { screenRoute } from '../doc-screen/routes.js';
import { BUDGET_COLUMNS, BUDGET_COMMON, BUDGET_STATIC } from './config.js';

/** Ngân sách, in its own group of the Kế toán module: the list, the add form and the record's drawer. */
export const BUDGET_ROUTE = screenRoute(
  BUDGET_STATIC,
  () =>
    Promise.all([
      import('../doc-screen/list-page.js'),
      import('./screens.js'),
    ]).then(([page, screens]) => ({
      default: () =>
        createElement(page.ScreenListPage, {
          config: screens.BUDGET_SCREEN,
          columns: BUDGET_COLUMNS,
          common: BUDGET_COMMON,
        }),
    })),
  () =>
    Promise.all([
      import('../doc-screen/record-screen.js'),
      import('./screens.js'),
    ]).then(([page, screens]) => ({
      default: () =>
        createElement(page.DocRecordScreen, {
          config: screens.BUDGET_SCREEN,
        }),
    })),
  () =>
    Promise.all([
      import('../doc-screen/create-screen.js'),
      import('./screens.js'),
    ]).then(([page, screens]) => ({
      default: () =>
        createElement(page.DocCreateScreen, {
          config: screens.BUDGET_SCREEN,
        }),
    })),
);

/**
 * "Ngân sách và thực tế" (ERPNext Budget Variance Report). It lives in the group of the budget, as ERPNext sets Budget and Budget
 * Variance side by side under Budgeting, and keeps the `reports/<page>` path every report has. Like the other reports it needs the
 * settings item `accounting.reports` (view); the server asks for the same on every request.
 */
export const BUDGET_VARIANCE_ROUTE: AppClientRouteDefinition = {
  name: 'accountingBudgetVariance',
  path: 'reports/budget-variance',
  auth: 'required',
  authz: {
    resource: { type: 'settings', id: 'accounting.reports' },
    action: 'view',
  },
  navigation: { title: 'accounting.budgetReport.menu', icon: Scale },
  breadcrumb: { title: 'accounting.budgetReport.title' },
  componentLoader: () =>
    import('./report-page.js').then((page) => ({
      default: page.BudgetVariancePage,
    })),
};
