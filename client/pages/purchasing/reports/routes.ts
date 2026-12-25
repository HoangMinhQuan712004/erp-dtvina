import type { AppClientRouteDefinition } from '@nocobase/app-client/plugins';
import {
  BookText,
  ChartColumn,
  Scale,
} from 'lucide-react';

/**
 * What Mua hàng keeps beside its "Báo cáo" page (`pages/reports`): the purchase analysis, the quotation comparison and the journal
 * S03a3 (a book of Kế toán, open only with it). Found by search; none has a row in the menu.
 */
const authz = (id: string) => ({
  resource: { type: 'settings' as const, id },
  action: 'view' as const,
});

function report(
  name: string,
  path: string,
  title: string,
  icon: typeof BookText,
  loader: NonNullable<AppClientRouteDefinition['componentLoader']>,
  id = 'purchasing.reports',
): AppClientRouteDefinition {
  return {
    name,
    path,
    auth: 'required',
    authz: authz(id),
    navigation: { title, icon },
    breadcrumb: { title },
    componentLoader: loader,
  };
}

export const PURCHASE_ANALYSIS_ROUTE = report(
  'purchasingReportAnalysis',
  'reports/analysis',
  'purchasingReports.analysis.title',
  ChartColumn,
  () => import('./analysis-page.js'),
);

export const PURCHASE_COMPARISON_ROUTE = report(
  'purchasingReportComparison',
  'reports/quotation-comparison',
  'purchasingReports.quotationComparison.title',
  Scale,
  () =>
    import('./list-page.js').then((page) => ({
      default: page.QuotationComparisonPage,
    })),
);

/** S03a3-DN / S03a3-DNN: the book of Kế toán, so the right is the accounting reports'. */
export const PURCHASE_JOURNAL_ROUTE = report(
  'purchasingReportJournal',
  'reports/journal',
  'purchasingReports.journal.title',
  BookText,
  () => import('./journal-page.js'),
  'accounting.reports',
);

export const PURCHASE_REPORT_ROUTES: readonly AppClientRouteDefinition[] = [
  PURCHASE_ANALYSIS_ROUTE,
  PURCHASE_COMPARISON_ROUTE,
  PURCHASE_JOURNAL_ROUTE,
];
