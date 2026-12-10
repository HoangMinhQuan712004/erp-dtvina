import type { AppClientRouteDefinition } from '@nocobase/app-client/plugins';
import {
  ArrowRightLeftIcon,
  Building2Icon,
  FileTextIcon,
  HistoryIcon,
  TrendingUpIcon,
  type LucideIcon,
} from 'lucide-react';

type Loader = () => Promise<{ default: () => React.ReactElement }>;

/**
 * The financial statements of the Kế toán module, under its "Báo cáo" heading in two groups that follow ERPNext's
 * "Financial Reports" workspace: "Báo cáo tài chính" (Balance Sheet, Profit and Loss, Cash Flow of the account tree) and
 * "Thông tư 99" (B01, B02, B03 of the circular and the prepared reports, ERPNext's Prepared Report list).
 * Every page needs the settings item `accounting.reports` (view); the server checks the same item. Paths are all
 * `reports/<page>` so a page finds its neighbours (the ledger, a run) by replacing its own last segment.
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
  () =>
    import('./statement-page.js').then((m) => ({
      default: m.BalanceSheetPage,
    })),
);
export const PROFIT_AND_LOSS_ROUTE = page(
  'accountingProfitAndLoss',
  'reports/profit-and-loss',
  'profitAndLoss',
  TrendingUpIcon,
  () =>
    import('./statement-page.js').then((m) => ({
      default: m.ProfitAndLossPage,
    })),
);
export const CASH_FLOW_ROUTE = page(
  'accountingCashFlow',
  'reports/cash-flow',
  'cashFlow',
  ArrowRightLeftIcon,
  () =>
    import('./statement-page.js').then((m) => ({ default: m.CashFlowPage })),
);
/** R16, "Lãi gộp và lãi ròng": ERPNext's gross and net profit report on the account tree (it sits in the group of profits). */
export const GROSS_NET_ROUTE = page(
  'accountingGrossNet',
  'reports/gross-net',
  'grossNet',
  TrendingUpIcon,
  () =>
    import('./statement-page.js').then((m) => ({ default: m.GrossNetPage })),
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
/** The set of an enterprise that is not a going concern: B01-DNKLT, B02-DNKLT, B03-DNKLT. */
export const TT99_B01KLT_ROUTE = page(
  'accountingTt99B01Klt',
  'reports/tt99-b01klt',
  'tt99.b01klt',
  FileTextIcon,
  () => import('./tt99-page.js').then((m) => ({ default: m.Tt99B01KltPage })),
);
export const TT99_B02KLT_ROUTE = page(
  'accountingTt99B02Klt',
  'reports/tt99-b02klt',
  'tt99.b02klt',
  FileTextIcon,
  () => import('./tt99-page.js').then((m) => ({ default: m.Tt99B02KltPage })),
);
export const TT99_B03KLT_ROUTE = page(
  'accountingTt99B03Klt',
  'reports/tt99-b03klt',
  'tt99.b03klt',
  FileTextIcon,
  () => import('./tt99-page.js').then((m) => ({ default: m.Tt99B03KltPage })),
);
/** The interim statements of Thông tư 99: full (B01a, B02a, B03a) and condensed (B01b, B02b, B03b). */
export const TT99_B01A_ROUTE = page(
  'accountingTt99B01a',
  'reports/tt99-b01a',
  'tt99.b01a',
  FileTextIcon,
  () => import('./tt99-page.js').then((m) => ({ default: m.Tt99B01aPage })),
);
export const TT99_B02A_ROUTE = page(
  'accountingTt99B02a',
  'reports/tt99-b02a',
  'tt99.b02a',
  FileTextIcon,
  () => import('./tt99-page.js').then((m) => ({ default: m.Tt99B02aPage })),
);
export const TT99_B03A_ROUTE = page(
  'accountingTt99B03a',
  'reports/tt99-b03a',
  'tt99.b03a',
  FileTextIcon,
  () => import('./tt99-page.js').then((m) => ({ default: m.Tt99B03aPage })),
);
export const TT99_B01B_ROUTE = page(
  'accountingTt99B01b',
  'reports/tt99-b01b',
  'tt99.b01b',
  FileTextIcon,
  () => import('./tt99-page.js').then((m) => ({ default: m.Tt99B01bPage })),
);
export const TT99_B02B_ROUTE = page(
  'accountingTt99B02b',
  'reports/tt99-b02b',
  'tt99.b02b',
  FileTextIcon,
  () => import('./tt99-page.js').then((m) => ({ default: m.Tt99B02bPage })),
);
export const TT99_B03B_ROUTE = page(
  'accountingTt99B03b',
  'reports/tt99-b03b',
  'tt99.b03b',
  FileTextIcon,
  () => import('./tt99-page.js').then((m) => ({ default: m.Tt99B03bPage })),
);
/**
 * Thông tư 133/2016: B01a-DNN, B01b-DNN, B02-DNN and B03-DNN, and the trial balance F01-DNN. A company keeps its books under one
 * circular, so the menu shows one of the two sets (`client/lib/accounting-framework-routes.ts`).
 */
export const TT133_B01A_ROUTE = page(
  'accountingTt133B01a',
  'reports/tt133-b01a',
  'tt133.b01a',
  FileTextIcon,
  () => import('./tt99-page.js').then((m) => ({ default: m.Tt133B01aPage })),
);
export const TT133_B01B_ROUTE = page(
  'accountingTt133B01b',
  'reports/tt133-b01b',
  'tt133.b01b',
  FileTextIcon,
  () => import('./tt99-page.js').then((m) => ({ default: m.Tt133B01bPage })),
);
export const TT133_B01KLT_ROUTE = page(
  'accountingTt133B01Klt',
  'reports/tt133-b01klt',
  'tt133.b01klt',
  FileTextIcon,
  () => import('./tt99-page.js').then((m) => ({ default: m.Tt133B01KltPage })),
);
export const TT133_B01SN_ROUTE = page(
  'accountingTt133B01Sn',
  'reports/tt133-b01sn',
  'tt133.b01sn',
  FileTextIcon,
  () => import('./tt99-page.js').then((m) => ({ default: m.Tt133B01SnPage })),
);
export const TT133_B02SN_ROUTE = page(
  'accountingTt133B02Sn',
  'reports/tt133-b02sn',
  'tt133.b02sn',
  FileTextIcon,
  () => import('./tt99-page.js').then((m) => ({ default: m.Tt133B02SnPage })),
);
export const TT133_B02_ROUTE = page(
  'accountingTt133B02',
  'reports/tt133-b02',
  'tt133.b02',
  FileTextIcon,
  () => import('./tt99-page.js').then((m) => ({ default: m.Tt133B02Page })),
);
export const TT133_B03_ROUTE = page(
  'accountingTt133B03',
  'reports/tt133-b03',
  'tt133.b03',
  FileTextIcon,
  () => import('./tt99-page.js').then((m) => ({ default: m.Tt133B03Page })),
);
export const TT133_F01_ROUTE = page(
  'accountingTt133F01',
  'reports/tt133-f01',
  'tt133.f01',
  FileTextIcon,
  () => import('./f01-page.js').then((m) => ({ default: m.Tt133F01Page })),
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
/**
 * "Báo cáo tài chính" and the folds of the two circulars inside the "Báo cáo" heading; a company sees the fold of its own circular
 * only. The prepared reports (ERPNext's Prepared Report list) serve both, so they sit in the first fold.
 */
export const FINANCIAL_REPORT_GROUPS: readonly AppClientRouteDefinition[] = [
  {
    name: 'accountingFinancialReports',
    navigation: { title: 'financial.groups.statements' },
    children: [
      BALANCE_SHEET_ROUTE,
      PROFIT_AND_LOSS_ROUTE,
      CASH_FLOW_ROUTE,
      REPORT_RUNS_ROUTE,
    ],
  },
  {
    name: 'accountingTt99Reports',
    navigation: { title: 'financial.groups.tt99' },
    children: [
      TT99_B01_ROUTE,
      TT99_B02_ROUTE,
      TT99_B03_ROUTE,
      TT99_B01KLT_ROUTE,
      TT99_B02KLT_ROUTE,
      TT99_B03KLT_ROUTE,
    ],
  },
  {
    name: 'accountingTt99InterimReports',
    navigation: { title: 'financial.groups.tt99Interim' },
    children: [
      TT99_B01A_ROUTE,
      TT99_B02A_ROUTE,
      TT99_B03A_ROUTE,
      TT99_B01B_ROUTE,
      TT99_B02B_ROUTE,
      TT99_B03B_ROUTE,
    ],
  },
  {
    name: 'accountingTt133Reports',
    navigation: { title: 'financial.tt133.group' },
    children: [
      TT133_B01A_ROUTE,
      TT133_B01B_ROUTE,
      TT133_B01KLT_ROUTE,
      TT133_B01SN_ROUTE,
      TT133_B02_ROUTE,
      TT133_B02SN_ROUTE,
      TT133_B03_ROUTE,
      TT133_F01_ROUTE,
    ],
  },
];
