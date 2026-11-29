import type { AppClientRouteDefinition } from '@nocobase/app-client/plugins';
import {
  ArrowRightLeftIcon,
  Building2Icon,
  FileTextIcon,
  HistoryIcon,
  TagsIcon,
  TrendingUpIcon,
  type LucideIcon,
} from 'lucide-react';

type Loader = () => Promise<{ default: () => React.ReactElement }>;

/**
 * The financial statements of the Kế toán module, under its "Báo cáo" heading in two groups that follow ERPNext's
 * "Financial Reports" workspace: "Báo cáo tài chính" (Balance Sheet, Profit and Loss, Cash Flow of the account tree) and
 * "Thông tư 99" (B01, B02, B03 of the circular, the saved runs of the reports and the TT99 grouping of the accounts).
 * Every page needs the settings item `accounting.reports` (view); the server checks the same item. Paths are all
 * `reports/<page>` so a page finds its neighbours (the ledger, a run) by replacing its own last segment. The pages that
 * change data ("Gán nhóm theo TT99", locking a run) ask for `accounting.settings` (update) on the action, not on the page.
 *
 * Route names and their page-permission names: `client/pages/settings/page-permission-titles.ts` for the drawer.
 */
const REPORTS_VIEW = {
  resource: { type: 'settings', id: 'accounting.reports' },
  action: 'view',
} as const;

function page(
  name: string,
  path: string,
  key: string,
  icon: LucideIcon,
  load: Loader,
  children?: AppClientRouteDefinition['children'],
): AppClientRouteDefinition {
  const title = `financial.${key}.menu`;
  return {
    name,
    path,
    auth: 'required',
    authz: REPORTS_VIEW,
    navigation: { title, icon },
    breadcrumb: { title },
    componentLoader: load,
    ...(children ? { children } : {}),
  };
}

export const BALANCE_SHEET_ROUTE = page(
  'accountingBalanceSheet',
  'reports/balance-sheet',
  'balanceSheet',
  Building2Icon,
  () => import('./statement-page.js').then((m) => ({ default: m.BalanceSheetPage })),
);
export const PROFIT_AND_LOSS_ROUTE = page(
  'accountingProfitAndLoss',
  'reports/profit-and-loss',
  'profitAndLoss',
  TrendingUpIcon,
  () => import('./statement-page.js').then((m) => ({ default: m.ProfitAndLossPage })),
);
export const CASH_FLOW_ROUTE = page(
  'accountingCashFlow',
  'reports/cash-flow',
  'cashFlow',
  ArrowRightLeftIcon,
  () => import('./statement-page.js').then((m) => ({ default: m.CashFlowPage })),
);
/** R16, "Lãi gộp và lãi ròng": the seeded template of the profit and loss run on the form of B02 (it sits in the group of profits). */
export const GROSS_NET_ROUTE = page(
  'accountingGrossNet',
  'reports/gross-net',
  'grossNet',
  TrendingUpIcon,
  () => import('./tt99-page.js').then((m) => ({ default: m.GrossNetPage })),
);
export const TT99_B01_ROUTE = page(
  'accountingTt99B01',
  'reports/tt99-b01',
  'tt99.b01',
  FileTextIcon,
  () => import('./tt99-page.js').then((m) => ({ default: m.Tt99B01Page })),
);
export const TT99_B02_ROUTE = page(
  'accountingTt99B02',
  'reports/tt99-b02',
  'tt99.b02',
  FileTextIcon,
  () => import('./tt99-page.js').then((m) => ({ default: m.Tt99B02Page })),
);
export const TT99_B03_ROUTE = page(
  'accountingTt99B03',
  'reports/tt99-b03',
  'tt99.b03',
  FileTextIcon,
  () => import('./tt99-page.js').then((m) => ({ default: m.Tt99B03Page })),
);
export const REPORT_RUNS_ROUTE = page(
  'accountingReportRuns',
  'reports/report-runs',
  'runs',
  HistoryIcon,
  () => import('./runs-page.js').then((m) => ({ default: m.ReportRunsPage })),
  [
    {
      name: 'accountingReportRunsRecord',
      path: ':id',
      presentation: { kind: 'drawer', title: 'financial.runs.title' },
      componentLoader: () =>
        import('./run-view.js').then((m) => ({ default: m.ReportRunViewPage })),
    },
  ],
);
export const ASSIGN_TT99_ROUTE = page(
  'accountingAssignTt99',
  'reports/assign-tt99',
  'assign',
  TagsIcon,
  () => import('./assign-page.js').then((m) => ({ default: m.AssignTt99Page })),
);

/** "Báo cáo tài chính" and "Thông tư 99": two folds inside the "Báo cáo" heading. */
export const FINANCIAL_REPORT_GROUPS: readonly AppClientRouteDefinition[] = [
  {
    name: 'accountingFinancialReports',
    navigation: { title: 'financial.groups.statements' },
    children: [BALANCE_SHEET_ROUTE, PROFIT_AND_LOSS_ROUTE, CASH_FLOW_ROUTE],
  },
  {
    name: 'accountingTt99Reports',
    navigation: { title: 'financial.groups.tt99' },
    children: [
      TT99_B01_ROUTE,
      TT99_B02_ROUTE,
      TT99_B03_ROUTE,
      REPORT_RUNS_ROUTE,
      ASSIGN_TT99_ROUTE,
    ],
  },
];
