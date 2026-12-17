import type {
  AppClientRouteDefinition,
  AppClientRouteContribution,
} from '@nocobase/app-client/plugins';
import {
  BookOpenText,
  Hourglass,
  Layers3,
  Percent,
  ShieldAlert,
  FileCheck2,
  ListOrdered,
  TrendingUp,
  ReceiptText,
  Scale,
  UsersRound,
  type LucideIcon,
} from 'lucide-react';

import {
  FINANCIAL_REPORT_GROUPS,
  GROSS_NET_ROUTE,
} from '../financial/routes.js';
import { ASSET_REPORT_GROUP } from '../asset-reports/routes.js';

type Loader = () => Promise<{ default: () => React.ReactElement }>;

/**
 * The accounting reports under the Kế toán module's "Báo cáo" heading (docs/design/accounting-ui.md sections 8 and 9).
 * Each page needs the settings item `accounting.reports` (view) and nothing else; the server checks the same item on
 * every request. The ledgers open a voucher as a drawer over the report: the drawer is a child route of the report, so
 * closing it returns to the report with its filters (they are on the URL) and its place. Each drawer shows the very
 * page the voucher's own list shows, so what the viewer may do there is that page's own business.
 *
 * Route names: `<report>` and `<report><Voucher>` for the drawers (their page-permission names are in
 * `client/pages/settings/page-permission-titles.ts`).
 */

const REPORTS_VIEW = {
  resource: { type: 'settings', id: 'accounting.reports' },
  action: 'view',
} as const;

export const REPORT_ROUTE_NAMES = {
  generalLedger: 'accountingGeneralLedger',
  partyLedger: 'accountingPartyLedger',
  trialBalance: 'accountingTrialBalance',
  agingReceivable: 'accountingAgingReceivable',
  agingPayable: 'accountingAgingPayable',
  taxStatement: 'accountingTaxStatement',
} as const;

export const vouchers = (
  name: string,
): readonly {
  name: string;
  path: string;
  titleKey: string;
  load: Loader;
}[] => [
  {
    name: `${name}SalesInvoice`,
    path: 'sales-invoices/:id',
    titleKey: 'accountingInvoice.sales.title',
    load: () =>
      import('../invoices/record-drawer.js').then((page) => ({
        default: page.SalesInvoiceRecordPage,
      })),
  },
  {
    name: `${name}PurchaseInvoice`,
    path: 'purchase-invoices/:id',
    titleKey: 'accountingInvoice.purchase.title',
    load: () =>
      import('../invoices/record-drawer.js').then((page) => ({
        default: page.PurchaseInvoiceRecordPage,
      })),
  },
  {
    name: `${name}JournalEntry`,
    path: 'journal-entries/:id',
    titleKey: 'accountingDocument.journal.title',
    load: () =>
      import('../journal/record-drawer.js').then((page) => ({
        default: page.JournalRecordPage,
      })),
  },
];

function report(
  name: string,
  path: string,
  key: string,
  icon: LucideIcon,
  load: Loader,
  withVouchers: boolean,
): AppClientRouteDefinition {
  const title = `accountingReports.${key}.title`;
  return {
    name,
    path,
    auth: 'required',
    authz: REPORTS_VIEW,
    navigation: { title, icon },
    breadcrumb: { title },
    componentLoader: load,
    ...(withVouchers
      ? {
          children: vouchers(name).map((voucher) => ({
            name: voucher.name,
            path: voucher.path,
            presentation: { kind: 'drawer' as const, title: voucher.titleKey },
            componentLoader: voucher.load,
          })),
        }
      : {}),
  };
}

export const GENERAL_LEDGER_ROUTE = report(
  REPORT_ROUTE_NAMES.generalLedger,
  'reports/general-ledger',
  'generalLedger',
  BookOpenText,
  () =>
    import('./ledger-page.js').then((page) => ({
      default: page.GeneralLedgerPage,
    })),
  true,
);

export const PARTY_LEDGER_ROUTE = report(
  REPORT_ROUTE_NAMES.partyLedger,
  'reports/party-ledger',
  'partyLedger',
  UsersRound,
  () =>
    import('./ledger-page.js').then((page) => ({
      default: page.PartyLedgerPage,
    })),
  true,
);

export const TRIAL_BALANCE_ROUTE = report(
  REPORT_ROUTE_NAMES.trialBalance,
  'reports/trial-balance',
  'trialBalance',
  Scale,
  () =>
    import('./trial-page.js').then((page) => ({
      default: page.TrialBalancePage,
    })),
  false,
);

export const AGING_RECEIVABLE_ROUTE = report(
  REPORT_ROUTE_NAMES.agingReceivable,
  'reports/aging-receivable',
  'agingReceivable',
  Hourglass,
  () =>
    import('./aging-page.js').then((page) => ({
      default: page.AgingReceivablePage,
    })),
  true,
);

export const AGING_PAYABLE_ROUTE = report(
  REPORT_ROUTE_NAMES.agingPayable,
  'reports/aging-payable',
  'agingPayable',
  Hourglass,
  () =>
    import('./aging-page.js').then((page) => ({
      default: page.AgingPayablePage,
    })),
  true,
);

export const TAX_STATEMENT_ROUTE = report(
  REPORT_ROUTE_NAMES.taxStatement,
  'reports/tax-statement',
  'taxStatement',
  ReceiptText,
  () =>
    import('./tax-page.js').then((page) => ({
      default: page.TaxStatementReportPage,
    })),
  true,
);

/**
 * Pages of the second half of B16 (VAT return, day book, ledger check, dimension reports, ratios, party summary). The title of the
 * menu is `<title>` itself; `withVouchers` gives the page the voucher drawers its figures open.
 */
function analysis(
  name: string,
  path: string,
  title: string,
  icon: LucideIcon,
  load: Loader,
  withVouchers: boolean,
): AppClientRouteDefinition {
  return {
    name,
    path,
    auth: 'required',
    authz: REPORTS_VIEW,
    navigation: { title, icon },
    breadcrumb: { title },
    componentLoader: load,
    ...(withVouchers
      ? {
          children: vouchers(name).map((voucher) => ({
            name: voucher.name,
            path: voucher.path,
            presentation: { kind: 'drawer' as const, title: voucher.titleKey },
            componentLoader: voucher.load,
          })),
        }
      : {}),
  };
}

export const VAT_RETURN_ROUTE = analysis(
  'accountingVatReturn',
  'reports/vat-return',
  'vatReturn.menu',
  FileCheck2,
  () =>
    import('../vat-return/vat-return-page.js').then((m) => ({
      default: m.VatReturnPage,
    })),
  true,
);
export const DAY_BOOK_ROUTE = analysis(
  'accountingDayBook',
  'reports/day-book',
  'auditBooks.dayBook.menu',
  ListOrdered,
  () =>
    import('../audit/day-book-page.js').then((m) => ({
      default: m.DayBookPage,
    })),
  true,
);
export const AUDIT_ROUTE = analysis(
  'accountingAuditBooks',
  'reports/audit-books',
  'auditBooks.audit.menu',
  ShieldAlert,
  () =>
    import('../audit/audit-page.js').then((m) => ({ default: m.AuditPage })),
  true,
);
export const DIMENSION_BALANCE_ROUTE = analysis(
  'accountingDimensionBalance',
  'reports/dimension-balance',
  'analysis.dimensionBalance.menu',
  Layers3,
  () =>
    import('../analysis/dimension-balance-page.js').then((m) => ({
      default: m.DimensionBalancePage,
    })),
  false,
);
export const PROFITABILITY_ROUTE = analysis(
  'accountingProfitability',
  'reports/profitability',
  'analysis.profitability.menu',
  TrendingUp,
  () =>
    import('../analysis/profitability-page.js').then((m) => ({
      default: m.ProfitabilityPage,
    })),
  false,
);
export const RATIOS_ROUTE = analysis(
  'accountingRatios',
  'reports/ratios',
  'analysis.ratios.menu',
  Percent,
  () =>
    import('../analysis/ratios-page.js').then((m) => ({
      default: m.RatiosPage,
    })),
  false,
);
export const PARTY_SUMMARY_ROUTE = analysis(
  'accountingPartySummary',
  'reports/party-summary',
  'analysis.partySummary.menu',
  UsersRound,
  () =>
    import('../analysis/party-summary-page.js').then((m) => ({
      default: m.PartySummaryPage,
    })),
  false,
);

/** S32-DN and S13-DNN, S33-DN and S14-DNN: the books of settlements in a foreign currency. */
export const FOREIGN_PARTY_BOOK_ROUTE = analysis(
  'accountingForeignPartyBook',
  'reports/foreign-party-book',
  'fxBooks.party.menu',
  BookOpenText,
  () =>
    import('../fx-books/page.js').then((m) => ({
      default: m.ForeignPartyBookPage,
    })),
  true,
);
export const FOREIGN_PAYMENT_BOOK_ROUTE = analysis(
  'accountingForeignPaymentBook',
  'reports/foreign-payment-book',
  'fxBooks.payment.menu',
  BookOpenText,
  () =>
    import('../fx-books/page.js').then((m) => ({
      default: m.ForeignPaymentBookPage,
    })),
  true,
);

/**
 * The reports of the Kế toán module: sibling groups of the module's menu, each one tier of entries (group, then entry), the way ERPNext's
 * Accounting workspace sets its report cards side by side. They used to sit in a "Báo cáo" heading with folds inside it, three tiers
 * deep and mixed (some entries straight under the heading, some inside a fold); `shell.md`, "Báo cáo: các nhóm ngang hàng".
 */
export const ACCOUNTING_REPORT_GROUPS: readonly AppClientRouteDefinition[] = [
  // ERPNext "Financial Statements" card: the ledger and the trial balance with the checks of the books.
  {
    name: 'accountingBookReports',
    navigation: { title: 'analysis.groups.books' },
    children: [
      GENERAL_LEDGER_ROUTE,
      TRIAL_BALANCE_ROUTE,
      DAY_BOOK_ROUTE,
      AUDIT_ROUTE,
    ],
  },
  // "Receivables & Payables".
  {
    name: 'accountingPartyReports',
    navigation: { title: 'analysis.groups.party' },
    children: [
      AGING_RECEIVABLE_ROUTE,
      AGING_PAYABLE_ROUTE,
      PARTY_LEDGER_ROUTE,
      PARTY_SUMMARY_ROUTE,
      FOREIGN_PARTY_BOOK_ROUTE,
      FOREIGN_PAYMENT_BOOK_ROUTE,
    ],
  },
  // "Tax & Compliance".
  {
    name: 'accountingTaxReports',
    navigation: { title: 'analysis.groups.tax' },
    children: [TAX_STATEMENT_ROUTE, VAT_RETURN_ROUTE],
  },
  // The statements of the account tree, with the ratios (R15), as ERPNext's "Financial Statements".
  ...FINANCIAL_REPORT_GROUPS.map((group) =>
    group.name === 'accountingFinancialReports'
      ? { ...group, children: [...(group.children ?? []), RATIOS_ROUTE] }
      : group,
  ),
  // "Registers & Profitability": the gross and net profit (R16), the profitability (R14) and the balances by dimension (R13).
  {
    name: 'accountingAnalysisReports',
    navigation: { title: 'analysis.groups.analysis' },
    children: [GROSS_NET_ROUTE, PROFITABILITY_ROUTE, DIMENSION_BALANCE_ROUTE],
  },
  // "Assets" (B20-R): the register of cards, the depreciation ledger and the depreciations and balances.
  ASSET_REPORT_GROUP,
];

export type { AppClientRouteContribution };
